import asyncio
import json

import httpx
import pytest

from server.adapters.models.base import ModelUnavailable
from server.adapters.models.ollama import OllamaModel


def test_ollama_replays_tool_request_and_result():
    requests = []
    function = {"name": "get_today", "arguments": {"cat_id": "miso"}}
    tool = {"name": "get_today", "description": "Read care records", "inputSchema": {"type": "object"}}

    def respond(request):
        assert str(request.url) == "http://127.0.0.1:11434/api/chat"
        payload = json.loads(request.content)
        requests.append(payload)
        if len(requests) == 1:
            assert payload["messages"] == [
                {"role": "system", "content": "Use care tools."},
                {"role": "user", "content": "Miso 今天吃了吗？"},
            ]
            assert payload["tools"] == [{
                "type": "function",
                "function": {"name": tool["name"], "description": tool["description"], "parameters": tool["inputSchema"]},
            }]
            return httpx.Response(200, json={
                "done": True,
                "message": {"tool_calls": [{"type": "function", "function": function}]},
            })
        assert payload["messages"][-2]["tool_calls"] == [{"type": "function", "function": function}]
        result = payload["messages"][-1]
        assert result["role"] == "tool"
        assert result["tool_name"] == "get_today"
        assert json.loads(result["content"]) == [{"json": {"feeding_count": 1}}]
        return httpx.Response(200, json={"done": True, "message": {"content": "Miso ate once today."}})

    async def run():
        model = OllamaModel("qwen3.5:0.8b", transport=httpx.MockTransport(respond))
        messages = [{"role": "user", "content": [{"text": "Miso 今天吃了吗？"}]}]
        reply = await model.complete(messages, [tool], "Use care tools.")
        call, = reply.calls
        assert call["name"] == function["name"]
        assert call["arguments"] == function["arguments"]

        messages.extend([
            {"role": "assistant", "content": [{"toolUse": {
                "toolUseId": call["id"], "name": call["name"], "input": call["arguments"],
            }}]},
            {"role": "user", "content": [{"toolResult": {
                "toolUseId": call["id"], "content": [{"json": {"feeding_count": 1}}],
            }}]},
        ])
        answer = await model.complete(messages, [tool], "Use care tools.")
        assert answer.text == "Miso ate once today."
        assert not answer.calls

    asyncio.run(run())


def test_ollama_rejects_incomplete_tool_call():
    response = {"done": True, "done_reason": "length", "message": {"tool_calls": [{
        "function": {"name": "add_cat", "arguments": {"name": "Miso"}},
    }]}}
    model = OllamaModel("qwen3.5:0.8b", transport=httpx.MockTransport(
        lambda request: httpx.Response(200, json=response),
    ))
    with pytest.raises(ModelUnavailable, match="did not complete"):
        asyncio.run(model.complete([], [], "Use care tools."))
