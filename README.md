# Purr Nanny

A local care assistant for cats and dogs: record care and health observations, answer follow-up questions, review today's activity, and prepare factual veterinary summaries.

The browser shows an Echo-style display on the left and chat on the right. Today and veterinary cards appear on the display. This is a visual simulation; no live Alexa connection has been verified. Automated health alerts apply to cats only. Dog records are available for review and include descriptive counts and weight trends. The cat health rules are provisional and have not been reviewed by a veterinarian.

## Run locally

Requires Python 3.11+ and Node.js 22.12+.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -e './packages/cat-health-signals' -e '.[test]'
cp -n .env.example .env
npm --prefix web/chat ci
npm --prefix web/chat run build
```

Edit `.env`: uncomment `CAT_NANNY_CHAT_MODE=demo` for a fixed-phrase demo without model charges. Keep only one active chat-mode setting. The MCP token must match in `CAT_NANNY_TOKEN_MAP` and `CAT_NANNY_CHAT_MCP_TOKEN`. Use your own token and chat password; keep `.env` private.

Terminal 1 — care service:

```sh
.venv/bin/uvicorn server.interfaces.mcp.app:create_app --factory --env-file .env --host 127.0.0.1 --port 8000
```

Terminal 2 — web chat:

```sh
.venv/bin/uvicorn server.interfaces.chat.app:create_app --factory --env-file .env --host 127.0.0.1 --port 8001
```

Open http://127.0.0.1:8001 and sign in with `CAT_NANNY_CHAT_PASSWORD`. The example password is `cat-nanny-local-chat-2026`. Select a pet and recorder before writing observations. Use Add pet to create a cat or dog profile. Existing profiles default to cat. Demo mode understands a limited vocabulary; try `今天有哪些记录？`, `最近30天兽医摘要`, or `猫刚吐了`. It writes actual local records, so use a test pet for practice.

For frontend development, leave both Python services running, then run
`npm --prefix web/chat run dev` and open http://127.0.0.1:5173. Vite
reloads frontend changes and proxies API and card requests to the chat service.

For natural-language AI, use one of the existing adapters:

- OpenAI: set `CAT_NANNY_CHAT_MODE=openai`, `OPENAI_API_KEY`, and `CAT_NANNY_OPENAI_MODEL` (default `gpt-4.1-mini`).
- Bedrock: omit the chat-mode setting and configure AWS credentials, region, and `CAT_NANNY_BEDROCK_MODEL_ID` for a tool-capable model.

Restart the chat service after configuration changes. Exported shell variables override `.env`. Keys stay on the server; model inference sends conversation context and tool results to the selected provider and can incur charges. Live provider access is not established by mocked tests.

## Code map

```text
purr-nanny/
├── web/
│   ├── chat/                 # React + TypeScript app and Vite config
│   │   └── src/              # Entry point, components, hooks, utilities, styles
│   └── cards/                # Today/vet cards and MCP UI resources
├── server/
│   ├── interfaces/
│   │   ├── chat/             # Browser-facing HTTP service (:8001)
│   │   └── mcp/              # Care tool service entry point (:8000)
│   ├── agents/               # Conversation, tool selection, and prompts
│   ├── tools/                # MCP tool registration and request handling
│   ├── schemas/              # Chat, care tool, and event schemas
│   ├── services/             # Pet profiles, care records, and summaries
│   ├── adapters/             # MCP client, model providers, and notifications
│   └── identity.py           # Shared authentication and household identity
├── storage/                  # SQLite care records and conversations
├── packages/
│   └── cat-health-signals/   # Deterministic health and feeding rules
├── tests/                    # Domain, API, agent, and embedded card tests
├── docs/                     # Architecture and behavior contracts
└── infra/                    # Container and optional SNS policy
```

RAG and vector search are planned, not implemented. Add their modules when the first retrieval workflow is built; do not treat directory names as implemented capabilities.

SQLite stores care data and conversations locally. A new conversation clears the visible chat, not saved care records. Public visitor isolation and a single-command full-app deployment are not implemented.

## Tests and references

```sh
.venv/bin/python -m pytest -q
npm --prefix web/chat test
```

See [architecture](docs/architecture.md), [tool contracts](docs/contracts.md), [chat API](docs/chat-api.md), [agent](docs/conversation-agent.md), [UI](docs/chat-ui.md), [rules](docs/rules.md), and [deployment](docs/deployment.md).
