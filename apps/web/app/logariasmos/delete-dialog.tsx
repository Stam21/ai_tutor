'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';

// The native `close` event (Esc, button, backdrop) is the single path to onClose.
export function DeleteAccountDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const a = el.account;

  async function confirm() {
    setBusy(true);
    setFailed(false);
    const ok = await fetch('/api/account/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ confirm: true }),
    })
      .then((r) => r.ok)
      .catch(() => false);
    if (!ok) {
      setBusy(false);
      setFailed(true);
      return;
    }
    await authClient.signOut().catch(() => undefined); // session is already gone server-side
    router.replace('/');
    router.refresh();
  }

  return (
    <dialog
      ref={ref}
      className="limit-dialog"
      data-testid="delete-dialog"
      aria-labelledby="delete-title"
      aria-describedby="delete-body"
      aria-busy={busy}
      onClose={onClose}
      onCancel={(e) => busy && e.preventDefault()}
      onClick={(e) => e.target === ref.current && !busy && ref.current.close()}
    >
      <h2 id="delete-title">{a.dialogTitle}</h2>
      <div id="delete-body" style={{ display: 'grid', gap: 'var(--s3)' }}>
        <p>{a.dialogLead}</p>
        <ul>
          <li>{a.dialogItemProfile}</li>
          <li>{a.dialogItemProgress}</li>
          <li>{a.dialogItemSessions}</li>
        </ul>
        <p>
          <strong>{a.dialogIrreversible}</strong>
        </p>
        <p className="hint">{a.dialogBilling}</p>
      </div>
      {failed && (
        <p role="alert" className="error">
          {a.error}
        </p>
      )}
      <div className="limit-btns">
        <button
          type="button"
          className="btn secondary"
          data-testid="delete-cancel"
          autoFocus
          disabled={busy}
          onClick={() => ref.current?.close()}
        >
          {a.cancel}
        </button>
        <button
          type="button"
          className="btn danger"
          data-testid="delete-confirm"
          disabled={busy}
          onClick={confirm}
        >
          {busy ? a.confirming : a.confirm}
        </button>
      </div>
    </dialog>
  );
}
