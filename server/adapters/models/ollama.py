"""Use Ollama's local Chat API for model replies and tool calls."""

import json
from uuid import uuid4

import httpx

from server.adapters.models.base import ModelReply, ModelUnavailable


def ollama_messages(messages, system):
    history = [{"role": "system", "content": system}]
    tool_names = {}

    for message in messages:
        text = []
        calls = []
        results = []
        for block in message["content"]:
            if "text" in block:
                text.append(block["text"])
            elif "toolUse" in block:
                call = block["toolUse"]
                tool_names[call["toolUseId"]] = call["name"]
                calls.append({
                    "type": "function",
                    "function": {"name": call["name"], "arguments": call["input"]},
                })
            elif "toolResult" in block:
                result = block["toolResult"]
                results.append({
                    "role": "tool",
                    "tool_name": tool_names[result["toolUseId"]],
                    "content": json.dumps(result["content"], ensure_ascii=False),
                })

        if text or calls:
            item = {"role": message["role"], "content": "\n".join(text)}
            if calls:
                item["tool_calls"] = calls
            history.append(item)
        history.extend(results)

    return history


class OllamaModel:
    def __init__(self, model_id, transport=None, *, base_url="http://127.0.0.1:11434"):
        if not model_id:
            raise ValueError("Set CAT_NANNY_OLLAMA_MODEL")
        self.model_id = model_id
        self.transport = transport
        self.base_url = base_url.rstrip("/")

    async def complete(self, messages, tools, system):
        try:
            payload = {
                "model": self.model_id,
                "messages": ollama_messages(messages, system),
                "tools": [
                    {
                        "type": "function",
                        "function": {
                            "name": tool["name"],
                            "description": tool["description"],
                            "parameters": tool["inputSchema"],
                        },
                    }
                    for tool in tools
                ],
                "stream": False,
                "think": False,
            }

            async with httpx.AsyncClient(
                timeout=55, transport=self.transport, trust_env=False
            ) as client:
                response = await client.post(f"{self.base_url}/api/chat", json=payload)
                response.raise_for_status()

            data = response.json()
            if not isinstance(data, dict):
                raise ValueError("Invalid Ollama response")
            if data.get("done") is not True or data.get("done_reason") == "length":
                raise ModelUnavailable("Ollama did not complete its response. Retry the same message.")
            message = data["message"]
            if not isinstance(message, dict):
                raise ValueError("Invalid Ollama message")
            text = message.get("content") or ""
            if not isinstance(text, str):
                raise ValueError("Invalid Ollama reply text")
            calls = []
            for item in message.get("tool_calls") or []:
                function = item["function"]
                if not isinstance(function["arguments"], dict):
                    raise ValueError("Invalid tool arguments")
                calls.append({
                    "id": uuid4().hex,
                    "name": function["name"],
                    "arguments": function["arguments"],
                })
            return ModelReply(text=text, calls=calls)
        except (httpx.HTTPError, KeyError, TypeError, ValueError) as exc:
            if isinstance(exc, httpx.HTTPStatusError) and exc.response.status_code == 404:
                raise ModelUnavailable(
                    f"Ollama model {self.model_id} is unavailable. Check the model name and run ollama pull."
                ) from None
            raise ModelUnavailable(
                "Ollama request failed. Check that Ollama is running and the selected model is installed."
            ) from None
