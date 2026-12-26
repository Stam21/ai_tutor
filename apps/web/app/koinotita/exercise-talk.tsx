'use client';

import Link from 'next/link';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';
import { useMe } from '@/lib/community';
import { Feed } from './feed';
import './community.css';

const T = el.community.question;

/** The questions about one exercise, under the exercise. Members only. */
export function ExerciseTalk({ exerciseId }: { exerciseId: number }) {
  const { data } = authClient.useSession();
  if (useMe(!!data)?.state !== 'ok') return null;
  return (
    <section className="com com-talk" data-testid="exercise-talk">
      <h2>{T.exerciseTitle}</h2>
      <Feed query={`exercise=${exerciseId}`} empty={T.exerciseIntro} />
      <Link href={`/koinotita/erotisi/neo?askisi=${exerciseId}`} className="btn secondary">
        {T.ask}
      </Link>
    </section>
  );
}
