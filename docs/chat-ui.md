# Chat and Echo display

The React and TypeScript app lives in `web/chat`.

```text
web/chat/
├── index.html
├── vite.config.ts              # Development server and Python API proxy
├── src/
│   ├── main.tsx                # Mounts React
│   ├── App.tsx                 # Connects the preview, dialogs, and composer
│   ├── components/
│   │   ├── Sidebar.tsx         # Echo preview and household controls
│   │   ├── Conversation.tsx    # Messages, safety signals, and follow-ups
│   │   ├── CareCard.tsx        # Today and Vet cards in the preview
│   │   ├── LoginDialog.tsx
│   │   └── PetDialog.tsx
│   ├── hooks/useChat.ts        # Chat state, sending, and retries
│   ├── lib/                   # API requests and reply formatting
│   ├── styles/chat.css
│   ├── config/                # Species labels and card routes
│   └── types/
│       ├── pet.ts             # Pet profiles and creation requests
│       ├── session.ts         # Chat session and household bootstrap
│       ├── chat.ts            # Messages and chat API requests and replies
│       └── care.ts            # Care tool results, follow-ups, and cards
└── tests/
```

The Python chat service serves the built `dist/` files. Vite's development
server proxies `/api` and `/apps` to the same Python service, preserving
same-origin cookie requests in development.

Desktop: an Echo-style screen and household selectors occupy the left panel; conversation, safety guidance, follow-up prompts, and composer occupy the right. On narrow screens the display stacks above chat.

Today and veterinary tool results load into a sandboxed frame on the Echo screen. Only the latest card is shown. Frame messages require a matching source window and initialization handshake; switching views clears old frame registrations and timers. Card failure leaves the chat reply available. New conversation and cat changes clear the display and visible messages, while saved care data remains intact.

Login uses the separate chat password. MCP and model credentials stay on the server. Retries reuse the request ID to avoid duplicate writes. Health warnings appear before ordinary reply text and follow-up prompts. Recorder selection is self-declared attribution, not individual authentication.

Run both services as described in the README. `npm --prefix web/chat test`
type-checks and builds the frontend, then exercises login, retry, safety
ordering, card routing and handshake, and conversation reset in jsdom.
`tests/ui_renderer.cjs` checks the embedded card renderer.
