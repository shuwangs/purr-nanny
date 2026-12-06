import { useLayoutEffect, useRef, useState } from 'react';
import { cardViews } from '../config/cards';
import { downloadReportPdf } from '../lib/reportPdf';
import type { Card } from '../types/care';
import { CareCard } from './CareCard';
import { VetReportActions } from './VetReportActions';

export function CareReportDialog({ card, emailEnabled, onClose }: {
  card: Card;
  emailEnabled: boolean;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useLayoutEffect(() => dialog.current?.showModal(), []);

  async function download() {
    setBusy(true);
    setError('');
    try {
      await downloadReportPdf(card);
    } catch {
      setError('Could not prepare the PDF. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} className="care-report-dialog" aria-labelledby="care-report-title" onClose={onClose}>
      <header className="care-report-header">
        <h2 id="care-report-title">{cardViews[card.tool].title}</h2>
        <div className="pet-form-actions">
          <button type="button" disabled={busy} onClick={() => void download()}>
            {busy ? 'Preparing PDF…' : 'Download PDF'}
          </button>
          <button type="button" className="secondary" onClick={() => dialog.current?.close()}>Close</button>
        </div>
        {error && <p role="alert">{error}</p>}
      </header>
      <CareCard card={card} />
      {emailEnabled && card.tool === 'get_vet_summary' && card.result.cat && (
        <VetReportActions pet={card.result.cat} />
      )}
    </dialog>
  );
}
