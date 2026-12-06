from datetime import datetime, timezone
from io import BytesIO

import pytest
from PIL import Image
from starlette.testclient import TestClient

from server.adapters.models.demo import DemoModel
from server.adapters.report_email import ReportEmail
from server.agents.care_agent import Agent
from server.identity import BearerMapping, Identity
from server.routers.chat.app import build_chat_app
from server.schemas.care_tools import DESCRIPTIONS, MODELS
from server.services.care import RulesBackend
from server.services.contracts import DomainError
from storage.conversations import Conversations
from storage.pet_photos import PetPhotos
from storage.repository import SQLiteRepository

NOW = datetime(2026, 12, 5, 18, tzinfo=timezone.utc)


@pytest.fixture
def pet_files(tmp_path):
    records = RulesBackend(SQLiteRepository(tmp_path / "care.sqlite3"))
    owner = Identity("owner", "America/Chicago")
    pet = records.execute(
        "add_cat", {"name": "Miso <cat>", "special_care": "<script>slow feeder</script>"}, owner, NOW
    )["cat"]
    records.execute("log_care_event", {
        "cat_id": pet["cat_id"], "event_type": "feeding", "details": {"amount": "40 g"},
        "recorded_by": "Shu", "idempotency_key": "feeding-once",
    }, owner, NOW)

    identities = {"a" * 40: owner, "b" * 40: Identity("other", "UTC")}
    mapping = BearerMapping({
        token: {"household_id": principal.household_id, "timezone": principal.timezone}
        for token, principal in identities.items()
    })

    class Gateway:
        async def tools(self, token):
            return [
                {"name": name, "description": DESCRIPTIONS[name], "inputSchema": model.model_json_schema()}
                for name, model in MODELS.items()
            ]

        async def call(self, token, name, args):
            try:
                content = records.execute(name, args, identities[token], NOW)
            except DomainError as exc:
                return {"name": name, "is_error": True, "structuredContent": {"error": {"code": exc.code}}}
            return {"name": name, "is_error": False, "structuredContent": content}

    def client(token="a" * 40, email=None):
        path = tmp_path / "chat.sqlite3"
        agent = Agent(Conversations(path), DemoModel(), Gateway())
        return TestClient(build_chat_app(
            agent=agent, mapping=mapping, chat_password="test-only", mcp_token=token,
            photos=PetPhotos(path), report_email=email,
        ))

    return f"/api/pets/{pet['cat_id']}", client


def login(client):
    assert client.post("/api/chat/login", json={"password": "test-only"}).status_code == 200


def test_report_download_and_email_share_the_same_attachment(pet_files, monkeypatch):
    pet, client = pet_files
    sent = []

    class FakeSMTP:
        def __init__(self, host, port, **kwargs):
            assert (host, port) == ("smtp.example.test", 465)
            assert kwargs["context"] is not None

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return None

        def login(self, username, password):
            assert (username, password) == ("test-user", "test-password")

        def send_message(self, message):
            sent.append(message)

    monkeypatch.setattr("server.adapters.report_email.smtplib.SMTP_SSL", FakeSMTP)
    mailer = ReportEmail("smtp.example.test", 465, "care@example.test", "test-user", "test-password")
    url = pet + "/report"

    with client(email=mailer) as owner, client("b" * 40, email=mailer) as other:
        assert owner.get(url).status_code == 401
        login(owner)
        login(other)
        assert owner.get("/api/chat/session").json()["report_email_enabled"] is True
        assert owner.get(url + "?days=91").status_code == 400
        assert other.get(url).status_code == 404
        assert other.post(url + "/email", json={"recipient": "vet@example.test"}).status_code == 404
        assert owner.post(url + "/email", json={"recipient": "vet@example.test, other@example.test"}).status_code == 400
        download = owner.get(url + "?days=7")
        assert download.headers["content-disposition"] == 'attachment; filename="vet-report.html"'
        assert "Miso &lt;cat&gt;" in download.text
        assert "&lt;script&gt;slow feeder&lt;/script&gt;" in download.text
        assert "40 g" in download.text and "Recorded by Shu" in download.text
        assert owner.post(url + "/email", json={"recipient": "vet@example.test", "days": 7}).json() == {"status": "accepted"}
        assert len(sent) == 1
        assert str(sent[0]["To"]) == "vet@example.test"
        assert next(sent[0].iter_attachments()).get_payload(decode=True) == download.content

    with client() as owner:
        login(owner)
        assert owner.get("/api/chat/session").json()["report_email_enabled"] is False
        assert owner.get(url).status_code == 200
        assert owner.post(url + "/email", json={"recipient": "vet@example.test"}).status_code == 503


def test_observation_photo_is_linked_to_a_saved_health_record(pet_files):
    pet, client = pet_files
    pet_id = pet.rsplit("/", 1)[-1]
    photo = BytesIO()
    exif = Image.Exif()
    exif[270] = "sensitive description"
    Image.new("RGB", (800, 400)).save(photo, "JPEG", exif=exif)
    data = photo.getvalue()

    with client() as owner, client("b" * 40) as other:
        login(owner)
        login(other)
        result = owner.post("/api/chat", json={
            "request_id": "photo-observation-smoke",
            "message": "My cat vomited",
            "cat_id": pet_id,
            "recorded_by": "Shu",
        })
        assert result.status_code == 200
        reply = result.json()
        event = reply["results"][0]["structuredContent"]["event"]
        session = reply["conversation_id"]
        url = f"/api/chat/sessions/{session}/observations/{event['event_id']}/photo"
        wrong = f"/api/chat/sessions/unknown/observations/{event['event_id']}/photo"
        assert owner.put(wrong, content=data).status_code == 404
        assert other.put(url, content=data).status_code == 404
        assert owner.put(url, content=b"<svg></svg>").status_code == 400
        assert owner.put(url, content=data, headers={"Origin": "https://other.example"}).status_code == 403
        assert owner.put(url, content=b"", headers={"Content-Length": "5242881"}).status_code == 413
        assert owner.put(url, content=(chunk for chunk in [b"x" * 5_242_880, b"!"])).status_code == 413
        assert owner.put(url, content=data).status_code == 200
        saved = owner.get(url)
        assert saved.headers["content-type"] == "image/jpeg"
        assert saved.headers["cache-control"] == "private, no-store"
        with Image.open(BytesIO(saved.content)) as image:
            assert image.size == (640, 320)
            assert not image.getexif()
        assert other.get(url).status_code == 404
        record_url = f"/api/observations/{event['event_id']}/photo"
        assert owner.get(record_url).content == saved.content
        assert other.get(record_url).status_code == 404
        owner.post("/api/chat/logout")
        assert owner.get(record_url).status_code == 401
