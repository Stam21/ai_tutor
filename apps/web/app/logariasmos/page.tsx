'use client';

import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';
import { authError } from '@/lib/auth-error';
import { DeleteAccountDialog } from './delete-dialog';
import { PageHead } from '../letters';

const canRequestParent = (b: unknown) => {
  if (!b) return false;
  const limit = new Date();
  limit.setFullYear(limit.getFullYear() - 15);
  return new Date(b as string) <= limit;
};

function ConfirmEmail({ email }: { email: string }) {
  const T = el.confirmEmail;
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle');
  const [error, setError] = useState('');
  async function again() {
    setState('busy');
    setError('');
    const { error } = await authClient.sendVerificationEmail({ email });
    if (error) setError(authError(error));
    setState(error ? 'idle' : 'sent');
  }
  return (
    <div className="card account-card" data-testid="confirm-email">
      <h2>{T.title}</h2>
      <p>{T.notYet(email)}</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {state === 'sent' ? (
        <p role="status">{T.sent}</p>
      ) : (
        <button type="button" className="btn" disabled={state === 'busy'} onClick={again}>
          {T.again}
        </button>
      )}
    </div>
  );
}

export default function Account() {
  const router = useRouter();
  const { data, isPending } = authClient.useSession();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isPending && !data) router.replace('/syndesi');
  }, [isPending, data, router]);

  if (!data) return null;
  const a = el.account;
  return (
    <>
      <PageHead title={a.title} tone="sky" letter="phi" />
      {!data.user.emailVerified && <ConfirmEmail email={data.user.email} />}
      <div className="card account-card">
        <h2>{a.deleteHeading}</h2>
        <p className="hint">{a.deleteIntro}</p>
        <button
          ref={trigger}
          type="button"
          className="btn danger"
          data-testid="delete-open"
          style={{ minHeight: 48 }}
          onClick={() => setOpen(true)}
        >
          {a.deleteButton}
        </button>
      </div>
      {data.user.role === 'student' && canRequestParent(data.user.birthDate) && (
        <p>
          <Link href="/syndesi-gonea" data-testid="parent-link-row">
            {el.parent.profileLink}
          </Link>
        </p>
      )}
      <p>
        <Link href="/pinakas" className="btn secondary">
          {a.back}
        </Link>
      </p>
      {open && (
        <DeleteAccountDialog
          onClose={() => {
            setOpen(false);
            trigger.current?.focus();
          }}
        />
      )}
    </>
  );
}
