'use client';
import { useEffect, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';
import { StarIcon } from '../../../icons';

export function BookmarkToggle({ exerciseId }: { exerciseId: number }) {
  const { data: session } = authClient.useSession();
  const signedIn = !!session;
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!signedIn) return;
    fetch('/api/practice/bookmarks')
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (j: { exerciseIds: number[] } | null) =>
          setOn(j ? j.exerciseIds.includes(exerciseId) : null),
        () => {},
      );
  }, [signedIn, exerciseId]);
  if (!signedIn) return null;

  async function toggle() {
    setBusy(true);
    const r = await fetch(
      on ? `/api/practice/bookmarks/${exerciseId}` : '/api/practice/bookmarks',
      on
        ? { method: 'DELETE' }
        : {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ exerciseId }),
          },
    ).catch(() => null);
    if (r?.ok) setOn(!on);
    setBusy(false);
  }
  return (
    <button
      type="button"
      className="btn secondary"
      data-testid="bookmark-toggle"
      aria-pressed={!!on}
      disabled={on === null || busy}
      onClick={toggle}
    >
      <StarIcon filled={!!on} />
      {el.library.bookmark}
    </button>
  );
}
