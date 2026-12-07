"""Create and wire the FastAPI chat application."""

import json
import os
from pathlib import Path

from fastapi import APIRouter, Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.security import APIKeyCookie
from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.staticfiles import StaticFiles

import web
from server.adapters.mcp_client import MCPGateway
from server.adapters.models.base import UnconfiguredModel
from server.adapters.models.bedrock import BedrockModel
from server.adapters.models.demo import DemoModel
from server.adapters.models.ollama import OllamaModel
from server.agents.care_agent import Agent
from server.identity import BearerMapping
from server.schemas.chat import (
    AuthenticationResult, ChatBootstrap, ChatResult, ConversationCreated,
    ConversationSnapshot, ErrorResponse, PetSaved, TurnResult,
)
from storage.conversations import Conversations

from .auth import SESSION_COOKIE, ChatAuth, ChatSessions
from .responses import error
from .routes import INVALID_PET_DETAILS, ChatRoutes
import boto3
from botocore.config import Config


async def invalid_request(request: Request, exc: RequestValidationError):
    if request.url.path == "/api/chat/login":
        if any(issue["loc"] == ("body", "password") and issue["type"] == "string_type"
               for issue in exc.errors()):
            return error("unauthorized", "Invalid chat password", 401)
        return error("invalid_arguments", "Supply a chat password")
    if request.url.path == "/api/pets":
        return error("invalid_arguments", INVALID_PET_DETAILS)
    return error("invalid_arguments", "Message does not match the chat schema")


def build_chat_app(
    *, agent, mapping, chat_password, mcp_token, allowed_hosts=None, recorders=None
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
    handlers = ChatRoutes(agent=agent, frontend=frontend, recorders=recorders)
    sessions = ChatSessions(chat_password)

    app = FastAPI(title="Purr Nanny Chat API", strict_content_type=False)
    app.add_exception_handler(RequestValidationError, invalid_request)
    app.add_api_route("/", handlers.homepage, methods=["GET", "HEAD"], include_in_schema=False)
    app.add_api_route(
        "/apps/{view}.html", handlers.card, methods=["GET", "HEAD"], include_in_schema=False
    )
    client_errors = {"4XX": {"model": ErrorResponse, "description": "Chat API error"}}
    app.add_api_route(
        "/api/chat/login", sessions.login, methods=["POST"], tags=["Login"],
        response_model=AuthenticationResult, responses=client_errors,
    )
    cookie = APIKeyCookie(name=SESSION_COOKIE, auto_error=False)
    api = APIRouter(prefix="/api", dependencies=[Depends(cookie)], responses=client_errors)
    api.add_api_route(
        "/chat/logout", sessions.logout, methods=["POST"], tags=["Login"],
        response_model=AuthenticationResult,
    )
    api.add_api_route(
        "/pets", handlers.add_pet, methods=["POST"], tags=["Pets"], response_model=PetSaved,
    )
    api.add_api_route("/chat/session", handlers.bootstrap, tags=["Chat"], response_model=ChatBootstrap)
    api.add_api_route(
        "/chat", handlers.alias_chat, methods=["POST"], tags=["Chat"], response_model=ChatResult,
        responses={503: {"model": ChatResult, "description": "Retry with the same request ID"}},
    )
    api.add_api_route(
        "/chat/sessions", handlers.create_session, methods=["POST"],
        tags=["Conversations"], response_model=ConversationCreated,
    )
    api.add_api_route(
        "/chat/sessions/{conversation}", handlers.get_session,
        tags=["Conversations"], response_model=ConversationSnapshot,
    )
    api.add_api_route(
        "/chat/sessions/{conversation}/messages", handlers.respond, methods=["POST"],
        tags=["Conversations"], response_model=TurnResult,
        responses={503: {"model": TurnResult, "description": "Retry with the same message ID"}},
    )
    # The previous Starlette GET routes also accepted HEAD.
    api.add_api_route("/chat/session", handlers.bootstrap, methods=["HEAD"], include_in_schema=False)
    api.add_api_route(
        "/chat/sessions/{conversation}", handlers.get_session,
        methods=["HEAD"], include_in_schema=False,
    )
    app.include_router(api)
    assets = frontend / "assets"
    if assets.is_dir():
        app.mount("/chat-assets/assets", StaticFiles(directory=assets))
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
        model = OllamaModel(
            os.getenv("CAT_NANNY_OLLAMA_MODEL", "qwen3.5:0.8b"),
            base_url=os.getenv("CAT_NANNY_OLLAMA_URL", "http://127.0.0.1:11434"),
        )
    elif mode in (None, "", "bedrock") and model_id:

        config = Config(
            connect_timeout=3, read_timeout=45, retries={"total_max_attempts": 1}
        )
        model = BedrockModel(boto3.client("bedrock-runtime", config=config), model_id)

    store = Conversations(os.getenv("CAT_NANNY_CHAT_DB", "cat_nanny_chat.sqlite3"))
    gateway = MCPGateway(os.getenv("CAT_NANNY_MCP_URL", "http://127.0.0.1:8000/mcp/"))

    return build_chat_app(
        agent=Agent(store, model, gateway),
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
