'use client';

import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';
import { DeleteAccountDialog } from './delete-dialog';
import { PageHead } from '../letters';

const canRequestParent = (b: unknown) => {
  if (!b) return false;
  const limit = new Date();
  limit.setFullYear(limit.getFullYear() - 15);
  return new Date(b as string) <= limit;
};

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
