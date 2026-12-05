# Purr Nanny frontend

| Directory | What it does |
| --- | --- |
| [`chat/`](chat/) | React and TypeScript app for login, cat and dog selection, conversation, and the Echo display preview. Vite handles development and builds. |
| [`cards/`](cards/) | Shared renderer for Today’s Care and Veterinary Summary. The Python chat service serves these cards under `/apps/`, and the MCP service exposes them as UI resources. |

Inside `chat/src/`, `App.tsx` assembles the page, `components/` contains the UI, `hooks/useChat.ts` manages conversation state and retries, `lib/` handles API requests and reply formatting, and `styles/` contains the CSS.

The React [`CareCard`](chat/src/components/CareCard.tsx) component opens a sandboxed iframe and passes results to the renderer in `cards/`. To change how a care card looks, start in `cards/`. To change where or when the card appears, start in `chat/`.

## Run locally

Start the Python MCP service on port 8000 and the Python chat service on port 8001 using the [project setup instructions](../README.md#run-locally). Then run these commands from the repository root:

```sh
npm --prefix web/chat ci
npm --prefix web/chat run dev
```

Open [the Vite preview](http://127.0.0.1:5173). Vite proxies `/api/` and `/apps/` requests to the Python chat service.

## Build and test

```sh
npm --prefix web/chat run build
npm --prefix web/chat test
```

The build writes to `chat/dist/`, which the Python chat service serves at [port 8001](http://127.0.0.1:8001). The frontend test runs the type check and build, then exercises login, retry behavior, and the card bridge. See the [UI documentation](../docs/chat-ui.md) for the full frontend file map.
