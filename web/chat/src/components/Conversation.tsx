import { useLayoutEffect, useRef } from 'react';
import type { ObservationPhotoPrompt } from '../types/care';
import type { Message } from '../types/chat';

export const todayPrompt = 'What happened today?';
export const vetPrompt = 'Show the veterinary summary for the last 7 days';

const suggestions = [
  { text: 'See today’s health and food', prompt: todayPrompt },
  { text: 'Prepare a vet summary', prompt: vetPrompt },
];

interface Props {
  messages: Message[];
  disabled: boolean;
  onSend: (text: string) => void;
  onAddPhoto: (observation: ObservationPhotoPrompt) => void;
  onSkipPhoto: (eventId: string) => void;
}

export function Conversation({
  messages,
  disabled,
  onSend,
  onAddPhoto,
  onSkipPhoto,
}: Props) {
  const list = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const container = list.current;
    const last = container?.lastElementChild;
    if (!(container && last instanceof HTMLElement)) return;
    container.scrollTop =
      messages.at(-1)?.role === 'assistant'
        ? last.offsetTop - container.offsetTop
        : container.scrollHeight;
  }, [messages]);

  return (
    <section
      ref={list}
      id="messages"
      className="messages"
      aria-label="Conversation"
      aria-live="polite"
      aria-relevant="additions"
    >
      {!messages.length && (
        <div className="welcome" id="welcome">
          <div className="welcome-mark" aria-hidden="true">
            ✳
          </div>
          <h2>How is your pet doing?</h2>
          <p>
            Track meals and water, or describe health observations like peeing,
            bowel movements, vomiting, and coughing.
          </p>
          <div className="suggestions" aria-label="Conversation starters">
            {suggestions.map(({ text, prompt }) => (
              <button
                key={prompt}
                type="button"
                disabled={disabled}
                onClick={() => onSend(prompt)}
              >
                {text} <span aria-hidden="true">↗</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {messages.map((message, index) => {
        const photoOffer =
          message.role === 'assistant' ? message.photoOffer : undefined;
        return (
          <article key={index} className={`message ${message.role}`}>
            {message.role === 'assistant' && (
              <span className="avatar" aria-hidden="true">
                ✳
              </span>
            )}
            <div className="message-body">
              <span className="message-label">
                {message.role === 'user' ? 'You' : 'Purr Nanny'}
              </span>
              {message.role === 'assistant' && message.signals.length > 0 && (
                <section
                  className="safety-signals"
                  aria-label="Priority health signals"
                >
                  <h3>Priority health signals</h3>
                  {message.signals.map((text, i) => (
                    <p key={i}>{text}</p>
                  ))}
                </section>
              )}
              <p className="message-text">{message.text}</p>
              {message.role === 'assistant' && message.notes.length > 0 && (
                <div className="follow-up">
                  {message.notes.map((text, i) => (
                    <p key={i}>{text}</p>
                  ))}
                </div>
              )}
              {photoOffer && (
                <div className="observation-photo-offer">
                  <p>Do you want to add a photo to this observation?</p>
                  <div>
                    <button
                      className="secondary"
                      type="button"
                      disabled={disabled}
                      onClick={() => onAddPhoto(photoOffer)}
                    >
                      Yes, add a photo
                    </button>
                    <button
                      className="secondary"
                      type="button"
                      onClick={() => onSkipPhoto(photoOffer.eventId)}
                    >
                      Not now
                    </button>
                  </div>
                </div>
              )}
            </div>
          </article>
        );
      })}
    </section>
  );
}
