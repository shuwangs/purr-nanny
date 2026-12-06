"""Request handlers for the browser, chat, and pet APIs."""

import hashlib

import anyio
from pydantic import ValidationError
from starlette.responses import FileResponse, HTMLResponse, JSONResponse

from server.adapters.models.base import UnconfiguredModel
from server.adapters.models.bedrock import BedrockModel
from server.adapters.models.demo import DemoModel
from server.adapters.models.ollama import OllamaModel
from server.services.contracts import DomainError
from server.identity import identity
from server.schemas.chat import ChatMessage, Message, NewPet
from server.schemas.care_tools import AddCat
from web.cards.resources import resource_html

from .auth import bearer_context
from .responses import error


def model_label(model):
    if isinstance(model, OllamaModel):
        return "Ollama · " + model.model_id
    if isinstance(model, DemoModel):
        return "DEMO · Fixed rules / No AI model · Saves real local records"
    if isinstance(model, BedrockModel):
        return "Bedrock model"
    if isinstance(model, UnconfiguredModel):
        return "Model not configured"
    return "Configured model adapter"


class ChatRoutes:
    def __init__(self, *, agent, frontend, recorders, report_email_enabled):
        self.agent = agent
        self.frontend = frontend
        self.recorders = recorders
        self.report_email_enabled = report_email_enabled

    async def homepage(self, request):
        path = self.frontend / "index.html"
        if not path.is_file():
            return HTMLResponse(
                "<h1>Purr Nanny</h1><p>Build the frontend with "
                "<code>npm --prefix web/chat ci</code> and "
                "<code>npm --prefix web/chat run build</code>, then restart the chat service.</p>",
                status_code=503,
            )
        return FileResponse(path, headers={"Cache-Control": "no-cache"})

    async def card(self, request):
        try:
            view = request.path_params["view"]
            return HTMLResponse(resource_html(f"ui://cat-nanny/{view}.html"))
        except ValueError:
            return error("not_found", "View not found", 404)

    async def create_session(self, request):
        session = await anyio.to_thread.run_sync(
            self.agent.store.create, identity.get().household_id
        )
        return JSONResponse({"schema_version": "1.0", "conversation_id": session})

    async def get_session(self, request):
        try:
            result = await anyio.to_thread.run_sync(
                self.agent.store.get,
                identity.get().household_id,
                request.path_params["conversation"],
            )
            return JSONResponse(result)
        except DomainError:
            return error("not_found", "Conversation not found", 404)

    async def bootstrap(self, request):
        try:
            result = await self.agent.gateway.call(
                bearer_context.get(), "list_cats", {}
            )
            if result["is_error"]:
                return error("discovery_failed", "Unable to load pets", 503)
            session = await anyio.to_thread.run_sync(
                self.agent.store.create, identity.get().household_id
            )
            return JSONResponse(
                {
                    "cats": result["structuredContent"]["cats"],
                    "conversation_id": session,
                    "session_id": session,
                    "mode_label": model_label(self.agent.model),
                    "recorders": self.recorders,
                    "report_email_enabled": self.report_email_enabled,
                }
            )
        except Exception:
            return error(
                "mcp_unavailable",
                "Start the MCP service and check its configured URL",
                503,
            )

    async def add_pet(self, request):
        try:
            parsed = NewPet.model_validate(await request.json())
            key = "pet-form:" + hashlib.sha256(parsed.request_id.encode()).hexdigest()
            args = AddCat(
                **parsed.model_dump(exclude={"request_id"}, exclude_none=True),
                idempotency_key=key,
            ).model_dump(mode="json", exclude_none=True)
        except (ValueError, ValidationError):
            return error(
                "invalid_arguments",
                "Check the pet details. Age must be zero or greater, special care notes can be up to "
                "500 characters, and meals per day must be 1–12.",
            )
        try:
            result = await self.agent.gateway.call(
                bearer_context.get(), "add_cat", args
            )
            content = result["structuredContent"]
            if result["is_error"]:
                detail = content.get("error", {})
                code = detail.get("code", "save_failed")
                status = {"idempotency_conflict": 409, "internal_error": 503}.get(
                    code, 400
                )
                return error(code, detail.get("message", "Unable to save pet"), status)
            return JSONResponse({"cat": content["cat"]})
        except Exception:
            return error(
                "mcp_unavailable",
                "Could not confirm the save. Retry to check without adding a duplicate pet.",
                503,
            )

    async def respond(self, request, alias=False):
        try:
            raw = await request.json()
            if alias:
                parsed = ChatMessage.model_validate(raw)
                message, text = parsed.request_id, parsed.message
                session = parsed.conversation_id or await anyio.to_thread.run_sync(
                    self.agent.store.session_for_message,
                    identity.get().household_id,
                    message,
                )
            else:
                parsed = Message.model_validate(raw)
                message, text = parsed.message_id, parsed.text
                session = request.path_params["conversation"]
            if (
                parsed.recorded_by is not None
                and parsed.recorded_by not in self.recorders
            ):
                return error(
                    "invalid_recorder", "Select a configured household recording person"
                )
            if not text.strip():
                return error("invalid_arguments", "Enter a message")
            result = await self.agent.chat(
                identity.get(),
                bearer_context.get(),
                session,
                message,
                text,
                parsed.cat_id,
                recorded_by=parsed.recorded_by,
                require_recorder=True,
                recorders=self.recorders,
            )
            if alias:
                result = {
                    **result,
                    "results": [
                        {
                            "tool": item["name"],
                            "structuredContent": item["structuredContent"],
                            "is_error": item["is_error"],
                        }
                        for item in result["tool_results"]
                    ],
                    "follow_up": (
                        result["pending_follow_up"]
                        if result["status"] in ("needs_clarification", "error")
                        else None
                    ),
                }
            return JSONResponse(
                result, status_code=503 if result["status"] == "retry_required" else 200
            )
        except (ValueError, ValidationError):
            return error("invalid_arguments", "Message does not match the chat schema")
        except DomainError as exc:
            return error(exc.code, exc.message, 404 if exc.code == "not_found" else 409)

    async def alias_chat(self, request):
        return await self.respond(request, alias=True)
