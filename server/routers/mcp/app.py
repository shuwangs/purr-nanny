"""Create and wire the MCP transport and resources."""
import json
import os
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from mcp import types
from mcp.server import Server
from mcp.server.streamable_http_manager import StreamableHTTPSessionManager
from mcp.server.transport_security import TransportSecuritySettings
from starlette.applications import Starlette
from starlette.routing import Mount

from server.identity import AuthMiddleware, BearerMapping
from server.adapters.notifications import Notifications
from web.cards.resources import RESOURCES, MIME_TYPE, resource_html

from server.tools.care import register_tools


def build_app(*, backend, mapping, notifications=None, clock=None, allowed_hosts=None, allowed_origins=None):
    clock = clock or (lambda: datetime.now(timezone.utc))
    mcp = Server(
        "cat-nanny",
        version="0.1.0",
        instructions=(
            "Check analysis_status. If unavailable, no health assessment was performed. "
            "Present red_flags before follow-up questions. "
            "Sent notifications mean provider acceptance, not recipient delivery or read receipt."
        ),
    )

    @mcp.list_resources()
    async def list_resources():
        return [types.Resource(uri=uri, name=name, mimeType=MIME_TYPE)
                for name, uri in RESOURCES.items()]

    @mcp.read_resource()
    async def read_resource(uri):
        from mcp.server.lowlevel.helper_types import ReadResourceContents
        return [ReadResourceContents(content=resource_html(str(uri)), mime_type=MIME_TYPE)]

    register_tools(mcp, backend=backend, clock=clock, notifications=notifications)

    security = TransportSecuritySettings(
        enable_dns_rebinding_protection=True,
        allowed_hosts=allowed_hosts or ["127.0.0.1:*", "localhost:*", "testserver"],
        allowed_origins=allowed_origins or ["http://127.0.0.1:*", "http://localhost:*", "http://testserver"],
    )
    manager = StreamableHTTPSessionManager(
        mcp, stateless=True, json_response=True, security_settings=security, max_request_body_size=65536
    )

    @asynccontextmanager
    async def lifespan(app):
        async with manager.run():
            yield

    class Endpoint:
        async def __call__(self, scope, receive, send):
            await manager.handle_request(scope, receive, send)

    app = Starlette(routes=[Mount("/mcp", app=Endpoint())], lifespan=lifespan)
    app.add_middleware(AuthMiddleware, mapping=mapping)
    return app


def create_app():
    if os.getenv("CAT_NANNY_MODE", "local") != "local":
        raise RuntimeError("Production mode requires an OAuth verifier and B's production backend")
    path = os.getenv("CAT_NANNY_DB", "cat_nanny.sqlite3")
    mapping = BearerMapping(json.loads(os.environ.get("CAT_NANNY_TOKEN_MAP", "{}")))
    topics = json.loads(os.getenv("CAT_NANNY_SNS_TOPICS", "{}"))
    sns = None
    if topics:
        import boto3
        from botocore.config import Config
        # Disable automatic retries: SNS standard topics do not provide SMS exactly-once delivery.
        sns = boto3.client("sns", config=Config(retries={"total_max_attempts": 1}, connect_timeout=2, read_timeout=3))
    from server.services.care import RulesBackend
    from storage.repository import SQLiteRepository
    return build_app(backend=RulesBackend(SQLiteRepository(path)), mapping=mapping,
                     notifications=Notifications(path, sns=sns, topics=topics),
                     allowed_hosts=json.loads(os.getenv("CAT_NANNY_ALLOWED_HOSTS", '["127.0.0.1:*", "localhost:*"]')),
                     allowed_origins=json.loads(os.getenv("CAT_NANNY_ALLOWED_ORIGINS", '["http://127.0.0.1:*", "http://localhost:*"]')))
