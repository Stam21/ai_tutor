import Link from 'next/link';
import { el } from '@ai-tutor/i18n';
import type { Card, Subject } from '../../lib/lysari';
import { CheckIcon } from '../icons';

const T = el.lysari;

export const Level = ({ d }: { d: number }) => (
  <span className={`lvl lvl-${d}`} data-level={d}>
    {T.level(d)}
  </span>
);

/** The exercises as a table of problems: solved, title, section, topic level, difficulty. */
export function Problems({
  items,
  from,
  solved = [],
  label,
  subjects,
}: {
  items: (Pick<Card, 'id' | 'title' | 'source' | 'difficulty' | 'tags'> & { subject?: string })[];
  from: string; // where the exercise page goes back to
  solved?: number[];
  label?: string;
  subjects?: Subject[]; // for lists that mix subjects: names the subject instead of the section
}) {
  return (
    <div className={solved.length ? 'problems' : 'problems no-state'}>
      <div className="problems-head" aria-hidden="true">
        <span />
        <span>{T.colTitle}</span>
        <span>{T.colTopic}</span>
        <span>{T.difficulty}</span>
      </div>
      <ul aria-label={label}>
        {items.map((x) => (
          <li key={x.id} className="ex-row">
            <Link href={`/lysari/askisi/${x.id}?from=${encodeURIComponent(from)}`}>
              <span className="ex-state">
                {solved.includes(x.id) && (
                  <>
                    <CheckIcon />
                    <span className="sr">{T.statusSolved}</span>
                  </>
                )}
              </span>
              <strong>{x.title}</strong>
              <span className="ex-tags">
                {subjects?.find((s) => s.slug === x.subject)?.name ??
                  (x.tags.map(T.tagName).filter(Boolean).join(' · ') ||
                    (x.source && T.sourceName(x.source)))}
              </span>
              <Level d={x.difficulty} />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SubjectTabs({ list, current }: { list: Subject[]; current?: string }) {
  return (
    <nav className="subject-tabs" aria-label={T.pickSubject}>
      <Link href="/lysari" aria-current={current ? undefined : 'page'}>
        {T.allSubjects}
      </Link>
      {list.map((s) => (
        <Link
          key={s.id}
          href={`/lysari/${s.slug}`}
          aria-current={s.slug === current ? 'page' : undefined}
        >
          {s.name}
        </Link>
      ))}
    </nav>
  );
}

export function Pager({
  page,
  last,
  href,
}: {
  page: number;
  last: number;
  href: (p: number) => string;
}) {
  const step = (to: number, label: string) =>
    to >= 1 && to <= last ? (
      <Link href={href(to)} className="btn secondary">
        {label}
      </Link>
    ) : (
      <span className="btn secondary" aria-disabled="true">
        {label}
      </span>
    );
  return (
    <div className="row pager">
      {step(page - 1, T.prev)}
      <span className="hint">{T.page(page)}</span>
      {step(page + 1, T.next)}
    </div>
  );
}
