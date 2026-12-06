import { useState, type FormEvent } from 'react';
import { jsonRequest } from '../lib/api';
import type { PetProfile } from '../types/pet';

export function VetReportActions({
  pet,
}: {
  pet: PetProfile;
}) {
  const endpoint = `/api/pets/${encodeURIComponent(pet.cat_id)}/report`;
  const [days, setDays] = useState(30);
  const [recipient, setRecipient] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  async function email(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setStatus('Sending report…');
    try {
      await jsonRequest(`${endpoint}/email`, { days, recipient });
      setStatus('The mail server accepted the report.');
    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : 'Could not confirm that the report was sent.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="pet-files"
      aria-label={`Veterinary report for ${pet.name}`}
    >
      <h3>Email veterinary report</h3>
      <label htmlFor="vet-report-days">Report period</label>
      <select
        id="vet-report-days"
        disabled={busy}
        value={days}
        onChange={(event) => setDays(Number(event.target.value))}
      >
        <option value={7}>Last 7 days</option>
        <option value={30}>Last 30 days</option>
        <option value={90}>Last 90 days</option>
      </select>
      <form onSubmit={email}>
        <label htmlFor="vet-report-email">Recipient email</label>
        <input
          id="vet-report-email"
          type="email"
          maxLength={254}
          required
          value={recipient}
          onChange={(event) => setRecipient(event.target.value)}
          disabled={busy}
        />
        <button className="secondary" type="submit" disabled={busy}>
          Send report
        </button>
      </form>
      {status && (
        <p className="hint pet-files-status" role="status">
          {status}
        </p>
      )}
    </section>
  );
}
