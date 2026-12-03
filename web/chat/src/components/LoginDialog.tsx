import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';

interface Props {
  open: boolean;
  onClose: () => void;
  onLogin: (password: string) => Promise<void>;
}

export function LoginDialog({ open, onClose, onLogin }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const password = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  useLayoutEffect(() => {
    if (!dialog.current) return;
    if (open && !dialog.current.open) {
      dialog.current.showModal();
      password.current?.focus();
    } else if (!open && dialog.current.open) {
      dialog.current.close();
    }
  }, [open]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!password.current || busy) return;
    const value = password.current.value;
    password.current.value = '';
    setBusy(true);
    setStatus('Connecting…');
    try {
      await onLogin(value);
      setStatus('');
    } catch {
      setStatus(
        'Unable to sign in. Check your chat password and service configuration.',
      );
      password.current.focus();
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      id="login-dialog"
      ref={dialog}
      aria-labelledby="login-title"
      onClose={onClose}
    >
      <form id="login-form" className="login-form" onSubmit={submit}>
        <span className="eyebrow">LOCAL DEVELOPMENT SESSION</span>
        <h2 id="login-title">Connect to your household</h2>
        <p>
          Use the separate chat password configured for your household. Service
          credentials stay on the server.
        </p>
        <label htmlFor="login-password">Chat password</label>
        <input
          id="login-password"
          ref={password}
          type="password"
          autoComplete="current-password"
          required
          placeholder="Enter your chat password"
        />
        <p id="login-status" role="status">
          {status}
        </p>
        <button id="login-submit" disabled={busy} type="submit">
          Connect securely
        </button>
      </form>
    </dialog>
  );
}
