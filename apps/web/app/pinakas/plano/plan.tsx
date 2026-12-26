'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';
import { PageHead } from '../../letters';
import { SignInPrompt } from '../../lysari/signin-prompt';
import { useJson } from '../../monomaxies/parts';
import './plan.css';

const T = el.plan;
const KEY = 'exam-date';
type Subject = { id: number; slug: string; name: string };
type Section = {
  id: number;
  title: string;
  chapterId: number;
  chapter: string;
  mastery: number | null;
  goal: number;
};
type Data = {
  until: string;
  estimated: boolean;
  daysLeft: number;
  done: number;
  weeks: { from: string; sections: Section[] }[];
  revisionFrom: string | null;
};
type Battle = { slug: string; chapters: { id: number }[] };

const day = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString('el-GR', { day: 'numeric', month: 'long' });
const goals = (w: Data['weeks'][number]) => w.sections.reduce((s, x) => s + x.goal, 0);

function Sections({ list, slug, battles }: { list: Section[]; slug: string; battles?: Battle }) {
  return (
    <ul className="plan-list">
      {list.map((s) => (
        <li key={s.id} data-testid="plan-section">
          <span>
            <strong>{s.title}</strong>
            <small>
              {s.chapter} ·{' '}
              {s.mastery === null ? T.newSection : T.known(Math.round(s.mastery * 100))}
            </small>
          </span>
          <span className="plan-acts">
            <Link className="btn secondary" href={`/lysari/${slug}?chapter=${s.chapterId}`}>
              {T.goal(s.goal)}
            </Link>
            {battles?.chapters.some((c) => c.id === s.chapterId) && (
              <Link href={`/monomaxies?mathima=${slug}&kefalaio=${s.chapterId}`}>{T.battle}</Link>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** What to do each week until the exams. The first week is open, the others fold. */
export function Plan({ slug }: { slug?: string }) {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const { data: subjects, error: noSubjects } = useJson<Subject[]>(
    session ? '/api/subjects' : null,
  );
  const [until, setUntil] = useState<string | null>(null); // null: not read yet
  useEffect(() => setUntil(localStorage.getItem(KEY) ?? ''), []);
  const subject = subjects?.find((s) => s.slug === slug) ?? subjects?.[0];
  const {
    data: plan,
    error,
    reload,
  } = useJson<Data>(
    subject && until !== null
      ? `/api/progress/plan?subject=${subject.id}${until && `&until=${until}`}`
      : null,
  );
  const battles = useJson<Battle[]>(session ? '/api/games/options' : null).data?.find(
    (b) => b.slug === subject?.slug,
  );
  const pickDate = (d: string) => {
    if (d) localStorage.setItem(KEY, d);
    else localStorage.removeItem(KEY);
    setUntil(d);
  };
  const [first, ...later] = plan?.weeks ?? [];
  return (
    <>
      <PageHead title={T.title} text={T.intro} tone="sun" letter="delta" />
      {!isPending && !session && <SignInPrompt message={T.signIn} />}
      {session && (
        <div className="plan">
          <div className="card plan-pick">
            <label>
              {T.subject}
              <select
                value={subject?.slug ?? ''}
                onChange={(e) =>
                  router.replace(`/pinakas/plano?subject=${e.target.value}`, { scroll: false })
                }
              >
                {subjects?.map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {T.date}
              <input
                type="date"
                value={until || plan?.until || ''}
                onChange={(e) => pickDate(e.target.value)}
              />
            </label>
            {plan?.estimated && <p className="hint">{T.estimated}</p>}
          </div>
          {(error || noSubjects) && (
            <div role="alert" className="notice">
              <p>{until ? T.badDate : T.error}</p>
              <button
                type="button"
                className="btn secondary"
                onClick={() => (until ? pickDate('') : reload())}
              >
                {until ? T.resetDate : el.progress.retry}
              </button>
            </div>
          )}
          {!plan && !error && !noSubjects && <div className="skeleton-card" aria-busy="true" />}
          {plan && (
            <>
              <p className="plan-sum" data-testid="plan-sum">
                <strong>{T.daysLeft(plan.daysLeft)}</strong> {plan.done > 0 && T.done(plan.done)}
              </p>
              {!first && <p className="notice">{T.empty}</p>}
              {first && (
                <section className="card plan-now">
                  <h2>{T.thisWeek}</h2>
                  <p>{T.exercises(goals(first))}</p>
                  <Sections list={first.sections} slug={subject!.slug} battles={battles} />
                </section>
              )}
              {later.length > 0 && <h2>{T.next}</h2>}
              {later.map((w) => (
                <details key={w.from} className="card plan-week">
                  <summary>
                    <strong>{T.weekOf(day(w.from))}</strong> {T.exercises(goals(w))}
                  </summary>
                  <Sections list={w.sections} slug={subject!.slug} battles={battles} />
                </details>
              ))}
              {plan.revisionFrom && (
                <section className="card plan-week">
                  <h2>{T.revision(day(plan.revisionFrom))}</h2>
                  <p>{T.revisionText}</p>
                  <Link className="btn secondary" href="/lysari/lathi">
                    {el.library.mistakesTitle}
                  </Link>
                </section>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}
