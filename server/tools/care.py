"""MCP tool discovery and request handling."""
import json
import logging
import time
import uuid

import anyio
from mcp import types
from pydantic import ValidationError

from server.identity import identity
from server.schemas.care_tools import DESCRIPTIONS, MODELS, envelope
from server.services.contracts import DomainError
from web.cards.resources import RESOURCES

log = logging.getLogger("cat_nanny.platform")


def register_tools(mcp, *, backend, clock, notifications):
    @mcp.list_tools()
    async def list_tools():
        return [
            types.Tool(
                name=name,
                description=DESCRIPTIONS[name],
                inputSchema=model.model_json_schema(),
                annotations=types.ToolAnnotations(
                    readOnlyHint=name.startswith("get_") or name == "list_cats",
                    destructiveHint=False,
                    idempotentHint=True,
                    openWorldHint=name.startswith("log_"),
                ),
                **({"_meta": {"ui": {"resourceUri": RESOURCES[name]}}} if name in RESOURCES else {}),
            )
            for name, model in MODELS.items()
        ]

    @mcp.call_tool(validate_input=False)
    async def call_tool(name, arguments):
        request_id, start = str(uuid.uuid4()), time.monotonic()
        code = "ok"
        try:
            if name not in MODELS:
                raise DomainError("unknown_tool", "Unknown tool")
            try:
                args = MODELS[name].model_validate(arguments).model_dump(mode="json", exclude_none=True)
            except ValidationError as error:
                if any(issue['loc'] == ('occurred_at',) for issue in error.errors()):
                    raise DomainError(
                        "invalid_time",
                        "occurred_at must be an ISO 8601 date-time with a timezone, "
                        "for example 2026-10-12T13:00:00-05:00. Leave it blank to use the recording time.",
                    ) from None
                raise DomainError("invalid_arguments", "Arguments do not match the tool schema") from None
            principal = identity.get()
            result = await anyio.to_thread.run_sync(backend.execute, name, args, principal, clock())
            result["display_timezone"] = principal.timezone
            if result.get("analysis_status") == "evaluated":
                result.setdefault("limitations", []).append(
                    "Prototype health rules have not been reviewed by a veterinarian; this is not a diagnosis."
                )
            flags = result.get("red_flags", [])
            flags.sort(key=lambda f: {"emergency": 0, "urgent": 1, "warning": 2}.get(f.get("level"), 2))
            if notifications and name.startswith("log_") and result.get("analysis_status") != "unavailable":
                try:
                    result["notification_status"] = await anyio.to_thread.run_sync(
                        notifications.send, principal.household_id, result.get("event_id"), flags
                    )
                except Exception:
                    # Notification ledger/provider failure must never hide a health warning.
                    result["notification_status"] = {"state": "failed"}
            return result
        except DomainError as error:
            code, message = error.code, error.message
        except Exception:
            code, message = "internal_error", "Request failed; retry with the same idempotency key"
        finally:
            # No bearer tokens, household identifiers, event details, or contact info.
            log.info(json.dumps({
                "request_id": request_id,
                "tool": name if name in MODELS else "unknown",
                "code": code,
                "duration_ms": round((time.monotonic() - start) * 1000),
            }))
        result = envelope(error={"code": code, "message": message, "request_id": request_id})
        return types.CallToolResult(
            isError=True,
            structuredContent=result,
            content=[types.TextContent(type="text", text=json.dumps(result))],
        )
