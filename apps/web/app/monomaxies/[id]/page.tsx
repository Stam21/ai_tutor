'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { el } from '@ai-tutor/i18n';
import type { AnswerPayload } from '@ai-tutor/content-schema';
import { authClient } from '@/lib/auth-client';
import type { Asked, Option, Played, Summary } from '@/lib/battle';
import { ExerciseRenderer, Rich } from '../../exercise-renderer';
import { Breadcrumb } from '../../lysari/breadcrumb';
import { AnswerText, LoadError, opponentName, subjectName, useJson, verdictOf } from '../parts';
import { PageHead } from '../../letters';

const T = el.battle;
type Review = Summary & {
  questions: (Asked & {
    exerciseId: number;
    correct: AnswerPayload | null;
    steps: { markdown: string }[];
    mine: Played | null;
    theirs: Played | null;
  })[];
};

export default function MatchReview() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const signedIn = !!session;
  const valid = /^\d{1,9}$/.test(id);
  const {
    data: m,
    error,
    reload,
  } = useJson<Review>(signedIn && valid ? `/api/games/matches/${id}` : null);
  const { data: options } = useJson<Option[]>('/api/games/options');
  useEffect(() => {
    if (!isPending && !signedIn) router.replace('/syndesi');
  }, [isPending, signedIn, router]);
  if (!signedIn) return null;

  return (
    <div className="battle">
      <Breadcrumb items={[{ label: T.title, href: '/monomaxies' }, { label: T.reviewTitle }]} />
      <PageHead title={T.reviewTitle} tone="coral" letter="sigma" />
      {!valid || error === '404' || error === '403' ? (
        <p className="notice">{T.notFound}</p>
      ) : error ? (
        <LoadError onRetry={reload} />
      ) : !m ? (
        <div className="skeleton-card" aria-busy="true" />
      ) : m.status !== 'finished' ? (
        <p className="notice">{m.status === 'void' ? T.voidBody : T.running}</p>
      ) : (
        <>
          <div className="card" data-testid="review-summary">
            <strong>{m.result && T[m.result]}</strong> {T.versus(opponentName(m))} ·{' '}
            {subjectName(options, m.subject)}
            <p className="pd-big">
              {m.scores[0]} – {m.scores[1]}
            </p>
            <small>{m.delta === null ? T.unrated : T.delta(m.delta)}</small>
          </div>
          {m.questions.map((q, i) => {
            const input = Object.values(q.inputs)[0];
            return (
              <section
                key={i}
                className="card battle-review"
                data-testid="review-question"
                aria-labelledby={`q-${i}`}
              >
                <h2 id={`q-${i}`}>{T.question(i + 1, m.questions.length)}</h2>
                <ExerciseRenderer body={q} />
                <dl>
                  <div>
                    <dt>{T.correctAnswer}</dt>
                    <dd>
                      <AnswerText input={input} answer={q.correct} />
                    </dd>
                  </div>
                  {(
                    [
                      [T.yourAnswer, q.mine],
                      [T.opponentAnswer, q.theirs],
                    ] as const
                  ).map(
                    ([who, a]) =>
                      a && (
                        <div key={who}>
                          <dt>{who}</dt>
                          <dd>
                            {/* a bot has points but no written answer */}
                            {a.answer && (
                              <>
                                «<AnswerText input={input} answer={a.answer} />»{' '}
                              </>
                            )}
                            <span className={a.correct ? 'ok' : 'err'}>
                              {a.correct ? '✓' : '✗'} {verdictOf(a)}
                            </span>
                            {(a.answer || a.correct) && (
                              <small>
                                {' '}
                                · {T.seconds((a.ms / 1000).toFixed(1).replace('.', ','))}
                              </small>
                            )}
                          </dd>
                        </div>
                      ),
                  )}
                </dl>
                <details>
                  <summary>{T.solution}</summary>
                  <ol>
                    {q.steps.map((s, k) => (
                      <li key={k}>
                        <Rich src={s.markdown} />
                      </li>
                    ))}
                  </ol>
                </details>
                <Link href={`/lysari/askisi/${q.exerciseId}`}>{T.openExercise}</Link>
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
