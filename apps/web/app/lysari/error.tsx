'use client';
import { useRouter } from 'next/navigation';
import { startTransition } from 'react';
import { el } from '@ai-tutor/i18n';

export default function Err({ reset }: { error: Error; reset: () => void }) {
  const router = useRouter();
  return (
    <>
      <p role="alert" className="error">
        {el.lysari.error}
      </p>
      <button
        type="button"
        className="btn secondary"
        onClick={() =>
          startTransition(() => {
            router.refresh();
            reset();
          })
        }
      >
        {el.lysari.retry}
      </button>
    </>
  );
}
