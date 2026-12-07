# Purr Nanny

A local care assistant for cats and dogs: record care and health observations, answer follow-up questions, review today's activity, and prepare factual veterinary summaries.

The browser shows an Echo-style display on the left and chat on the right. Today and veterinary cards appear on the display. This is a visual simulation; no live Alexa connection has been verified. Automated health alerts apply to cats only. Dog records are available for review and include descriptive counts and weight trends. The cat health rules are provisional and have not been reviewed by a veterinarian.

[Docker demo](#docker-demo) · [Local development](#local-development) · [Try the Chat API](#try-the-chat-api) · [Find your way around the repository](#code-map) · [Run tests](#tests-and-references)

## Run locally

### Docker demo

Start Docker Desktop, then run this from the repository root to try the
fixed-phrase demo.

```sh
./demo up
```

Open [Purr Nanny](http://localhost:8001) and sign in with `purr-nanny-demo`.

#### Use Ollama for chat

Start Ollama on your Mac and leave it running. Download the default model once,
then start the demo with Ollama enabled.

```sh
ollama pull qwen3.5:0.8b
./demo up --ollama
```

To use a different model, replace `MODEL_NAME` with the tag of an installed model
that supports tool calling.

```sh
./demo up --ollama MODEL_NAME
```

Run `./demo up` again to return to fixed-phrase mode. Both modes use the same
demo data. To start fresh, run `./demo reset` or `./demo reset --ollama`. Reset
deletes the demo's saved chat and care records before restarting it.

### Local development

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
.venv/bin/uvicorn server.routers.mcp.app:create_app --factory --env-file .env --host 127.0.0.1 --port 8000
```

Terminal 2 — web chat:

```sh
.venv/bin/uvicorn server.routers.chat.app:create_app --factory --env-file .env --host 127.0.0.1 --port 8001
```

Open http://127.0.0.1:8001 and sign in with `CAT_NANNY_CHAT_PASSWORD`. The example password is `cat-nanny-local-chat-2026`. Select a pet and recorder before writing observations. Use Add pet to create a cat or dog profile. Existing profiles default to cat. Demo mode understands a limited vocabulary; try `今天有哪些记录？`, `最近30天兽医摘要`, or `猫刚吐了`. It writes actual local records, so use a test pet for practice.

For frontend development, leave both Python services running, then run
`npm --prefix web/chat run dev` and open http://127.0.0.1:5173. Vite
reloads frontend changes and proxies API and card requests to the chat service.

For natural-language AI, use one of the existing adapters:

- Start Ollama and run `ollama pull qwen3.5:0.8b`. Set `CAT_NANNY_CHAT_MODE=ollama`. Optionally set `CAT_NANNY_OLLAMA_MODEL` to another installed model that supports tool calling. The chat service uses `http://127.0.0.1:11434` by default. Set `CAT_NANNY_OLLAMA_URL` if Ollama is running at a different address.
- Bedrock: omit the chat-mode setting and configure AWS credentials, region, and `CAT_NANNY_BEDROCK_MODEL_ID` for a tool-capable model.

Restart the chat service after configuration changes. Exported shell variables override `.env`. Keys stay on the server; model inference sends conversation context and tool results to the selected provider and can incur charges. Live provider access is not established by mocked tests.

## Try the Chat API

With the Docker demo or both local services running, open the
[interactive FastAPI docs](http://localhost:8001/docs). The machine-readable
schema is available at [`/openapi.json`](http://localhost:8001/openapi.json).

1. In the docs, expand `POST /api/chat/login`, click **Try it out**, and submit
   `{"password":"purr-nanny-demo"}` for the Docker demo. For local development,
   use your `CAT_NANNY_CHAT_PASSWORD` instead.
2. Run `GET /api/chat/session` to see the household's pets, available recorders,
   and conversation ID. The browser sends the login cookie automatically.
3. Run `POST /api/chat` with `message: "What happened today?"`, the returned
   `conversation_id`, and a fresh `request_id` (a UUID works). If the household
   has multiple pets, include the intended `cat_id` from the session response.

## Code map

The [FastAPI chat service](server/routers/chat/app.py) starts on port 8001. It serves
the React app and handles login, chat, conversations, and pet creation. It calls
the [MCP care service](server/routers/mcp/app.py) on port 8000 to read and write
household care records.

```text
purr-nanny/
├── web/
│   ├── chat/                 # React chat, pet forms, and the Echo preview
│   └── cards/                # Shared Today and Vet Summary card renderer
├── server/
│   ├── routers/
│   │   ├── chat/             # FastAPI routes, login, and chat service startup
│   │   └── mcp/              # MCP service startup, transport, and card resources
│   ├── agents/               # Decide which tool to call and track follow-ups
│   ├── tools/                # Register tools and validate and dispatch tool calls
│   ├── schemas/              # Define allowed request, profile, and event fields
│   ├── services/             # Execute care workflows and assemble query results
│   └── adapters/             # Connect to model providers, MCP, and SNS
├── storage/                  # Read and write SQLite records, sessions, and retry state
├── packages/
│   └── cat-health-signals/   # Calculate health patterns and feeding summaries
├── tests/                    # Backend behavior and embedded card tests
├── docs/                     # Architecture and behavior contracts
└── infra/                    # Docker build and optional SNS permissions
```

**Follow one request.** When someone says “Miso weighed 4 kg,” the [chat route](server/routers/chat/routes.py)
passes the message to the [agent](server/agents/care_agent.py). The agent requests
`log_health_event` over MCP. The [tool handler](server/tools/care.py) validates the
arguments and calls the [care service](server/services/care.py), which uses the
[repository](storage/repository.py) to save the observation.

| If you want to change… | Start here |
| --- | --- |
| The Add pet form or chat layout | [React components](web/chat/src/components/) |
| Chat API request and response formats | [Chat schemas](server/schemas/chat.py) |
| Which values a pet profile accepts | [Profile and tool schemas](server/schemas/care_tools.py) |
| How the assistant understands an answer to a follow-up | [Care agent](server/agents/care_agent.py) |
| How the app identifies duplicate feedings | [Feeding rules](packages/cat-health-signals/cat_health_signals/feeding.py) |
| How retries avoid duplicate records | [SQLite repository](storage/repository.py) |

RAG and vector search are planned, not implemented. Add their modules when the first retrieval workflow is built; do not treat directory names as implemented capabilities.

SQLite stores care data and conversations locally. A new conversation clears the visible chat, not saved care records. Public visitor isolation and a single-command full-app deployment are not implemented.

## Tests and references

```sh
.venv/bin/python -m pytest -q
npm --prefix web/chat test
```

See [architecture](docs/architecture.md), [tool contracts](docs/contracts.md), [chat API](docs/chat-api.md), [agent](docs/conversation-agent.md), [UI](docs/chat-ui.md), [rules](docs/rules.md), and [deployment](docs/deployment.md).
