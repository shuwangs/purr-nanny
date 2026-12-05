"""Shared model replies, errors, and unconfigured behavior."""

from dataclasses import dataclass, field


@dataclass
class ModelReply:
    text: str = ''
    calls: list[dict] = field(default_factory=list)


class ModelUnavailable(Exception):
    pass


class UnconfiguredModel:
    async def complete(self, messages, tools, system):
        raise ModelUnavailable('Configure Ollama or Bedrock to enable natural-language chat')
