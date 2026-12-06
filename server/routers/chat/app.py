"""Create and wire the Starlette chat application."""

import json
import os
from pathlib import Path

from starlette.applications import Starlette
from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.routing import Mount, Route
from starlette.staticfiles import StaticFiles

import web
from server.adapters.report_email import ReportEmail
from server.adapters.mcp_client import MCPGateway
from server.adapters.models.base import UnconfiguredModel
from server.adapters.models.bedrock import BedrockModel
from server.adapters.models.demo import DemoModel
from server.adapters.models.ollama import OllamaModel
from server.agents.care_agent import Agent
from server.identity import BearerMapping
from storage.conversations import Conversations
from storage.pet_photos import PetPhotos

from .auth import ChatAuth, ChatSessions
from .routes import ChatRoutes
from .pet_files import PetFilesRoutes
import boto3
from botocore.config import Config


def build_chat_app(
    *, agent, mapping, chat_password, mcp_token, allowed_hosts=None, recorders=None,
    photos=None, report_email=None
):
    recorders = recorders if recorders is not None else ["Shu", "Alex", "Yuan"]
    if (
        not recorders
        or len(recorders) != len(set(recorders))
        or any(
            not isinstance(name, str) or not name.strip() or len(name) > 80
            for name in recorders
        )
    ):
        raise ValueError("Configure nonempty unique household recorder names")
    if not chat_password or chat_password == mcp_token:
        raise ValueError("Configure a separate chat password")
    principal = mapping.resolve("Bearer " + mcp_token)
    if principal is None:
        raise ValueError(
            "Configured chat MCP token must match the server token mapping"
        )

    frontend = Path(web.__file__).resolve().parent / "chat" / "dist"
    handlers = ChatRoutes(agent=agent, frontend=frontend, recorders=recorders, report_email_enabled=report_email is not None)
    files = PetFilesRoutes(agent.gateway, photos, report_email)
    sessions = ChatSessions(chat_password)

    routes = [
        Route("/", handlers.homepage),
        Route("/apps/{view}.html", handlers.card),
        Route("/api/chat/login", sessions.login, methods=["POST"]),
        Route("/api/chat/logout", sessions.logout, methods=["POST"]),
        Route("/api/pets", handlers.add_pet, methods=["POST"]),
        Route("/api/observations/{event_id}/photo", files.record_photo),
        Route("/api/pets/{pet_id}/report", files.download_report, methods=["GET"]),
        Route("/api/pets/{pet_id}/report/email", files.email_report, methods=["POST"]),
        Route("/api/chat/session", handlers.bootstrap),
        Route("/api/chat", handlers.alias_chat, methods=["POST"]),
        Route("/api/chat/sessions", handlers.create_session, methods=["POST"]),
        Route("/api/chat/sessions/{conversation}", handlers.get_session),
        Route(
            "/api/chat/sessions/{conversation}/observations/{event_id}/photo",
            files.observation_photo,
            methods=["GET", "PUT"],
        ),
        Route(
            "/api/chat/sessions/{conversation}/messages",
            handlers.respond,
            methods=["POST"],
        ),
    ]
    assets = frontend / "assets"
    if assets.is_dir():
        routes.append(Mount("/chat-assets/assets", StaticFiles(directory=assets)))

    app = Starlette(routes=routes)
    app.add_middleware(
        ChatAuth, sessions=sessions, principal=principal, mcp_token=mcp_token
    )
    app.add_middleware(
        TrustedHostMiddleware,
        allowed_hosts=allowed_hosts or ["localhost", "127.0.0.1", "testserver"],
    )
    return app


def create_app():
    if os.getenv("CAT_NANNY_MODE", "local") != "local":
        raise RuntimeError(
            "Chat production mode requires production identity and shared session storage"
        )
    mapping = BearerMapping(json.loads(os.environ.get("CAT_NANNY_TOKEN_MAP", "{}")))
    model_id = os.getenv("CAT_NANNY_BEDROCK_MODEL_ID")
    mode = os.getenv("CAT_NANNY_CHAT_MODE")
    model = UnconfiguredModel()
    if mode == "demo":
        model = DemoModel()
    elif mode == "ollama":
        model = OllamaModel(os.getenv("CAT_NANNY_OLLAMA_MODEL", "qwen3.5:4b"))
    elif mode in (None, "", "bedrock") and model_id:

        config = Config(
            connect_timeout=3, read_timeout=45, retries={"total_max_attempts": 1}
        )
        model = BedrockModel(boto3.client("bedrock-runtime", config=config), model_id)

    store = Conversations(os.getenv("CAT_NANNY_CHAT_DB", "cat_nanny_chat.sqlite3"))
    gateway = MCPGateway(os.getenv("CAT_NANNY_MCP_URL", "http://127.0.0.1:8000/mcp/"))

    return build_chat_app(
        agent=Agent(store, model, gateway),
        photos=PetPhotos(store.path),
        report_email=ReportEmail.from_environment(),
        mapping=mapping,
        chat_password=os.environ["CAT_NANNY_CHAT_PASSWORD"],
        mcp_token=os.environ["CAT_NANNY_CHAT_MCP_TOKEN"],
        recorders=json.loads(
            os.getenv("CAT_NANNY_CHAT_RECORDERS", '["Shu","Alex","Yuan"]')
        ),
        allowed_hosts=json.loads(
            os.getenv("CAT_NANNY_CHAT_ALLOWED_HOSTS", '["localhost","127.0.0.1"]')
        ),
    )
