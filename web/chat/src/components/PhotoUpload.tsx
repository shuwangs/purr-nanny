import { useEffect, useRef, useState } from 'react';

const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

export function PhotoUpload({
  endpoint,
  label,
  fileId,
}: {
  endpoint: string;
  label: string;
  fileId: string;
}) {
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<string>();
  const [available, setAvailable] = useState(true);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!file) {
      setPreview(undefined);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function save() {
    if (!file || busy) return;
    setBusy(true);
    setStatus('Saving photo…');
    try {
      const response = await fetch(endpoint, {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file,
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error?.message || 'Could not save the photo.');
      }
      setAvailable(true);
      setRevision((value) => value + 1);
      setFile(undefined);
      if (input.current) input.current.value = '';
      setStatus('Photo saved.');
    } catch (error) {
      setStatus(
        error instanceof Error ? error.message : 'Could not save the photo.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="pet-files" aria-label={label}>
      <div className="pet-photo">
        {(preview || available) && (
          <img
            key={preview || revision}
            src={preview || `${endpoint}?v=${revision}`}
            alt={preview ? 'Selected photo preview' : label}
            onError={() => {
              if (!preview) setAvailable(false);
            }}
          />
        )}
        <div>
          <label htmlFor={fileId}>Choose photo</label>
          <input
            id={fileId}
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            onChange={(event) => {
              const selected = event.target.files?.[0];
              if (selected && selected.size > PHOTO_MAX_BYTES) {
                event.target.value = '';
                setFile(undefined);
                setStatus('Choose a photo no larger than 5 MB.');
                return;
              }
              setFile(selected);
              setStatus('');
            }}
          />
        </div>
      </div>
      {file && (
        <button
          className="secondary"
          type="button"
          disabled={busy}
          onClick={() => void save()}
        >
          Upload photo
        </button>
      )}
      {status && (
        <p className="hint pet-files-status" role="status">
          {status}
        </p>
      )}
    </section>
  );
}
