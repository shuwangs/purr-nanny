# Architecture

```mermaid
flowchart LR
    Browser[Chat and Echo preview] --> Chat[Chat service :8001]
    Chat --> Model[Demo / OpenAI / Bedrock]
    Chat --> MCP[Authenticated MCP service :8000]
    MCP --> Rules[Care service]
    Rules --> SQLite[(SQLite care records)]
    Rules --> Signals[Deterministic health and feeding rules]
    Chat --> Sessions[(SQLite conversations)]
    MCP --> SNS[Optional SNS adapter]
```

The server resolves household identity from configured credentials. The agent executes tools through MCP; views format structured results. The browser receives no model key or MCP token.

A browser message enters `server/interfaces/chat/routes.py`. The agent in
`server/agents/care_agent.py` uses `server/adapters/mcp_client.py` to
call `server/interfaces/mcp/app.py` over HTTP. The MCP tool handlers in
`server/tools/care.py` validate the call and dispatch the operation
to `server/services/care.py`, which uses
`storage/` for persistence and `packages/cat-health-signals/` for rules.

The chat UI loads read-only Today and veterinary cards into the left-hand Echo-style screen. The frame bridge validates the source window and initialization handshake. A new conversation or cat selection clears the displayed card.

This is a local prototype with a simulated display. Live Alexa integration, cloud deployment, production authentication, and public visitor isolation have not been completed. SQLite supports one deployed instance with persistent disk; no DynamoDB adapter is included.
