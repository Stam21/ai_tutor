'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { ChevronIcon } from '../icons';

type Subject = { id: number; slug: string; name: string };
type Chapter = { id: number; title: string; mastery: number | null; attempts: number };
type Weak = { objectiveId: number; description: string; explanation: string; section: string };
type Dash = {
  chapters: Chapter[];
  weakest: Weak[];
  timeStudiedMs: number;
  streakDays: number;
  readiness: { score: number; estimate: true };
};
type Me = { xp: number; level: number };

const p = el.progress;
const STEPS = [
  { key: 'low', label: p.levels.low, range: '0–39' },
  { key: 'mid', label: p.levels.mid, range: '40–69' },
  { key: 'good', label: p.levels.good, range: '70–89' },
  { key: 'high', label: p.levels.high, range: '90–100' },
] as const;
const stepOf = (pct: number) => (pct < 40 ? 0 : pct < 70 ? 1 : pct < 90 ? 2 : 3);

function formatTime(ms: number) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return p.lessThanMinute;
  return m < 60 ? p.minutes(m) : p.hoursMinutes(Math.floor(m / 60), m % 60);
}

function Heatmap({ chapters }: { chapters: Chapter[] }) {
  return (
    <div>
      <h3>{p.heatTitle}</h3>
      <ul className="heat" style={{ marginTop: 'var(--s2)' }}>
        {chapters.map((c, i) => {
          const title = c.title || p.chapterN(i + 1);
          if (c.mastery === null)
            return (
              <li
                key={c.id}
                data-testid="heat-cell"
                data-mastery="none"
                className="heat-cell heat-none"
              >
                <strong>{title}</strong>
                <span className="pd-val" aria-hidden="true">
                  —
                </span>
                <span className="sr">{p.cellAriaNone(title)}</span>
                <small aria-hidden="true">{p.noData}</small>
              </li>
            );
          const pct = Math.round(c.mastery * 100);
          const s = stepOf(pct);
          return (
            <li
              key={c.id}
              data-testid="heat-cell"
              data-mastery={pct}
              className={`heat-cell heat-${s + 1}`}
            >
              <strong aria-hidden="true">{title}</strong>
              <span className="sr">
                {p.cellAria(title, pct, STEPS[s].label, p.attempts(c.attempts))}
              </span>
              <span className="pd-val" aria-hidden="true">
                {pct}%
              </span>
              <small aria-hidden="true">
                {STEPS[s].label} · {p.attempts(c.attempts)}
              </small>
            </li>
          );
        })}
      </ul>
      <ul className="heat-legend" aria-label={p.legend}>
        {STEPS.map((s, i) => (
          <li key={s.key}>
            <i style={{ background: `var(--heat-${i + 1})` }} />
            {s.label} {s.range}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Readiness({ score, hasData }: { score: number; hasData: boolean }) {
  return (
    <div className="card" data-testid="readiness">
      <span className="pd-lbl">{p.readiness}</span>
      <span className="badge">{p.estimate}</span>
      {hasData ? (
        <>
          <p className="pd-big">{score}%</p>
          <div className="bar" aria-hidden="true">
            <span style={{ width: `${score}%` }} />
          </div>
          <span className="sr">{p.readinessAria(score)}</span>
        </>
      ) : (
        <p>{p.readinessNone}</p>
      )}
      <p className="pd-lbl">{p.readinessNote}</p>
    </div>
  );
}

export function ProgressDashboard() {
  const router = useRouter();
  const pathname = usePathname();
  const qs = useSearchParams();
  const [subjects, setSubjects] = useState<Subject[] | null>(null);
  const [dash, setDash] = useState<Dash | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState(false);
  const current = subjects?.find((s) => s.slug === qs.get('subject')) ?? subjects?.[0];

  const loadSubjects = useCallback(() => {
    setError(false);
    fetch('/api/subjects')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setSubjects)
      .catch(() => setError(true));
    fetch('/api/progress/me')
      .then((r) => (r.ok ? r.json() : null))
      .then(setMe)
      .catch(() => setMe(null));
  }, []);
  useEffect(loadSubjects, [loadSubjects]);

  const id = current?.id;
  const loadDash = useCallback(() => {
    if (!id) return;
    setDash(null);
    setError(false);
    fetch(`/api/progress/dashboard?subject=${id}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setDash)
      .catch(() => setError(true));
  }, [id]);
  useEffect(loadDash, [loadDash]);

  const chips = useRef<HTMLDivElement>(null);
  useEffect(() => {
    chips.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({
      inline: 'nearest',
      block: 'nearest',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  }, [id, subjects]);

  const pick = (slug: string) => router.replace(`${pathname}?subject=${slug}`, { scroll: false });
  const noAttempts =
    dash && dash.chapters.every((c) => c.attempts === 0) && dash.weakest.length === 0;

  return (
    <section className="pd" aria-labelledby="pd-h" aria-busy={!dash && !error}>
      <h2 id="pd-h" className="label">
        {p.title}
      </h2>
      {subjects && subjects.length > 1 && (
        <div
          ref={chips}
          data-testid="subject-chips"
          className="chips"
          role="group"
          aria-label={p.subjectSwitch}
        >
          {subjects.map((s) => (
            <button
              key={s.id}
              type="button"
              className="chip"
              aria-pressed={s.id === id}
              onClick={() => pick(s.slug)}
            >
              {s.name}
            </button>
          ))}
        </div>
      )}
      <div aria-live="polite" className="pd-live">
        {error && (
          <div role="alert" className="player-error">
            <span>{p.error}</span>
            <button
              type="button"
              className="btn secondary"
              onClick={() => (subjects ? loadDash() : loadSubjects())}
            >
              {p.retry}
            </button>
          </div>
        )}
        {!dash && !error && (
          <>
            <div className="skeleton-card" />
            <div className="pd-stats">
              {[0, 1, 2].map((i) => (
                <div key={i} className="skeleton-card" />
              ))}
            </div>
          </>
        )}
        {dash && (
          <>
            <div className="pd-top">
              <Readiness score={dash.readiness.score} hasData={!noAttempts} />
              <div className="pd-stats">
                {me && (
                  <div className="card">
                    <span className="pd-num">{p.level(me.level)}</span>
                    <span className="pd-lbl">{p.xp(me.xp)}</span>
                  </div>
                )}
                <div className="card">
                  <span className="pd-num">{dash.streakDays}</span>
                  <span className="pd-lbl">{p.streak(dash.streakDays)}</span>
                </div>
                <div className="card">
                  <span className="pd-num">{formatTime(dash.timeStudiedMs)}</span>
                  <span className="pd-lbl">{p.timeStudied}</span>
                </div>
              </div>
            </div>
            <Link className="card card-link" href={`/pinakas/plano?subject=${current?.slug}`}>
              <strong>{el.plan.cta}</strong>
              <ChevronIcon />
            </Link>
            {noAttempts ? (
              <div className="card">
                <strong>{p.emptyTitle}</strong>
                <p className="hint">{p.emptyBody}</p>
                <Link className="btn" href={`/lysari/${current?.slug}`}>
                  {p.emptyCta}
                </Link>
              </div>
            ) : (
              <>
                <Heatmap chapters={dash.chapters} />
                <div>
                  <h3>{p.weakTitle}</h3>
                  {dash.weakest.length === 0 ? (
                    <p className="hint">{p.weakEmpty}</p>
                  ) : (
                    <ol className="list">
                      {dash.weakest.map((w) => (
                        <li key={w.objectiveId} data-testid="weak-item">
                          {/* shortcut: S04-T19 owns /lysari/gia-mena; if it is not merged the link 404s, nothing to upgrade once it is. */}
                          <Link
                            className="card card-link"
                            href={`/lysari/gia-mena?subject=${current?.slug}`}
                          >
                            <span>
                              <strong>{w.description}</strong>
                              <small>{p.explain(w.explanation, w.section)}</small>
                            </span>
                            <span className="pd-practice">
                              {p.practice}
                              <ChevronIcon />
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
