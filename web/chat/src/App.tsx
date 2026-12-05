import { useState } from 'react';
import {
  Conversation,
  todayPrompt,
  vetPrompt,
} from './components/Conversation';
import { LoginDialog } from './components/LoginDialog';
import { PetDialog } from './components/PetDialog';
import { Sidebar } from './components/Sidebar';
import { useChat } from './hooks/useChat';

export default function App() {
  const chat = useChat();
  const [petOpen, setPetOpen] = useState(false);

  return (
    <>
      <LoginDialog
        open={chat.loginOpen}
        onClose={() => chat.setLoginOpen(false)}
        onLogin={chat.login}
      />
      <PetDialog
        open={petOpen && !chat.loginOpen && chat.connection === 'Ready'}
        onClose={() => setPetOpen(false)}
        busy={chat.busy}
        pending={chat.pendingPet}
        onSave={chat.savePet}
      />
      <div className="workspace">
        <Sidebar
          cats={chat.cats}
          catId={chat.catId}
          onChooseCat={chat.chooseCat}
          recorders={chat.recorders}
          recorder={chat.recorder}
          onChooseRecorder={chat.setRecorder}
          preview={chat.preview}
          mode={chat.mode}
          disabled={chat.disabled}
          loading={chat.connection === 'Connecting…'}
          canAddPet={chat.canAddPet}
          canReset={!chat.busy && !chat.pendingPet}
          onAddPet={() => setPetOpen(true)}
          onToday={() => void chat.send(todayPrompt)}
          onVet={() => void chat.send(vetPrompt)}
          onReset={() => chat.resetConversation()}
        />
        <main>
          <header className="chat-header">
            <div>
              <span className="eyebrow">SHARED CARE, LESS GUESSWORK</span>
              <h1>Your pet’s care companion</h1>
            </div>
            <span className="connection" id="connection">
              {chat.connection}
            </span>
          </header>
          <Conversation
            messages={chat.messages}
            disabled={chat.disabled}
            onSend={chat.send}
          />
          <div className="composer-area">
            <p id="request-status" className="request-status" role="status">
              {chat.status}
            </p>
            <div
              className="retry-row"
              id="retry-row"
              hidden={!chat.retryVisible}
            >
              <button
                id="retry-message"
                className="secondary"
                type="button"
                disabled={chat.busy}
                onClick={chat.retry}
              >
                {chat.connection === 'Ready'
                  ? 'Retry the same message'
                  : 'Reconnect'}
              </button>
              {chat.connection === 'Ready' && (
                <p>
                  The same request ID is reused to avoid a duplicate record.
                </p>
              )}
            </div>
            <form
              id="chat-form"
              className="composer"
              onSubmit={(event) => {
                event.preventDefault();
                void chat.send(chat.draft);
              }}
            >
              <label className="sr-only" htmlFor="message-input">
                Message Purr Nanny
              </label>
              <textarea
                id="message-input"
                ref={chat.input}
                rows={2}
                maxLength={4000}
                disabled={chat.disabled}
                placeholder="Tell me what happened, or ask about today’s care…"
                value={chat.draft}
                onChange={(event) => chat.setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.key === 'Enter' &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault();
                    void chat.send(chat.draft);
                  }
                }}
              />
              <button
                id="send-message"
                type="submit"
                aria-label="Send message"
                disabled={chat.disabled}
              >
                <span aria-hidden="true">↑</span>
              </button>
            </form>
            <p className="composer-note">
              Observations, not diagnoses. For urgent concerns, contact a
              veterinarian directly.
              <span>Enter to send · Shift + Enter for a new line</span>
            </p>
          </div>
        </main>
      </div>
    </>
  );
}
