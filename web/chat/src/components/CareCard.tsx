import { useLayoutEffect, useRef, useState } from 'react';
import { cardViews } from '../config/cards';
import type { Card } from '../types/care';

export function CareCard({ card }: { card: Card }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [status, setStatus] = useState('Loading care card…');
  const view = cardViews[card.tool];

  useLayoutEffect(() => {
    const element = frame.current;
    if (!element) return;
    const iframe = element;
    const photoRequests = new AbortController();
    let initializing = false;
    let initialized = false;
    const timer = window.setTimeout(() => {
      if (!initialized)
        setStatus(
          'The care card could not load. The chat response remains available; try the view again.',
        );
    }, 15_000);

    async function sendPhotos(send: (data: object) => void) {
      const events = card.result.timeline ?? card.result.events ?? [];
      for (const { event_id: eventId } of events) {
        if (photoRequests.signal.aborted) return;
        try {
          const response = await fetch(
            `/api/observations/${encodeURIComponent(eventId)}/photo`,
            { credentials: 'same-origin', signal: photoRequests.signal },
          );
          if (!response.ok || response.headers.get('content-type') !== 'image/jpeg') continue;
          const blob = await response.blob();
          const reader = new FileReader();
          reader.onload = () => {
            if (!photoRequests.signal.aborted && typeof reader.result === 'string') {
              send({
                method: 'purr-nanny/observation-photo',
                params: { eventId, source: reader.result },
              });
            }
          };
          reader.readAsDataURL(blob);
        } catch {
          // Records remain readable if a photo cannot be fetched.
        }
      }
    }

    function onMessage(event: MessageEvent) {
      const target = iframe.contentWindow;
      const msg = event.data;
      if (!target || event.source !== target || msg?.jsonrpc !== '2.0') return;
      const send = (data: object) =>
        target.postMessage({ jsonrpc: '2.0', ...data }, '*');

      if (msg.method === 'ui/initialize' && msg.id !== undefined) {
        initializing = true;
        send({
          id: msg.id,
          result: {
            protocolVersion: '2026-01-26',
            hostInfo: { name: 'Purr Nanny web chat', version: '0.1.0' },
            hostCapabilities: {},
            hostContext: { displayMode: 'inline' },
          },
        });
      } else if (
        initializing &&
        !initialized &&
        msg.method === 'ui/notifications/initialized'
      ) {
        initialized = true;
        window.clearTimeout(timer);
        setStatus('');
        send({
          method: 'ui/notifications/tool-input',
          params: { arguments: {} },
        });
        send({
          method: 'ui/notifications/tool-result',
          params: { structuredContent: card.result },
        });
        void sendPhotos(send);
      } else if (
        initialized &&
        msg.method === 'ui/notifications/size-changed'
      ) {
        const height = msg.params?.height;
        if (typeof height === 'number' && Number.isFinite(height)) {
          iframe.style.height = `${Math.max(220, Math.min(10000, Math.ceil(height)))}px`;
        }
      }
    }

    // Listen before navigation so the iframe can initialize as soon as it loads.
    window.addEventListener('message', onMessage);
    iframe.src = view.path;
    return () => {
      photoRequests.abort();
      window.clearTimeout(timer);
      window.removeEventListener('message', onMessage);
    };
  }, [card, view.path]);

  return (
    <section className="card-shell">
      <div className="card-heading">
        <h3>{view.title}</h3>
        <span>Shared care record</span>
      </div>
      {status && <p className="card-status">{status}</p>}
      <iframe
        ref={frame}
        className="care-card"
        title={view.title}
        sandbox="allow-scripts"
      />
    </section>
  );
}
