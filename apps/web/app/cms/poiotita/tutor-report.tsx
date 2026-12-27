'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { Rich } from '../../exercise-renderer';

const T = el.tutor;
type Report = {
  texts: number;
  tokensIn: number | null;
  tokensOut: number | null;
  yes: number;
  no: number;
  useless: { id: number; text: string; no: number; exerciseId?: number }[];
};

/** How useful the AI explanations are. Nothing while they are off. */
export function TutorReport() {
  const [d, setD] = useState<Report>();
  useEffect(() => {
    fetch('/api/tutor/state')
      .then(async (r) => r.ok && (await r.json()).on && (await fetch('/api/cms/tutor')).json())
      .then((x) => x && 'texts' in x && setD(x))
      .catch(() => {});
  }, []);
  if (!d) return null;
  return (
    <section className="cms-list" data-testid="tutor-report">
      <h2>{T.desk.title}</h2>
      <p>{T.desk.votes(d.yes, d.no)}</p>
      <p>{T.desk.texts(d.texts, d.tokensIn ?? 0, d.tokensOut ?? 0)}</p>
      {d.useless.length > 0 && <h3>{T.desk.useless}</h3>}
      <ul className="cms-stack grid cms-results">
        {d.useless.map((u) => (
          <li key={u.id} className="card">
            <p>
              <Rich src={u.text} />
            </p>
            <p className="hint">{T.desk.no(u.no)}</p>
            {u.exerciseId && <Link href={`/cms/${u.exerciseId}`}>{T.desk.open}</Link>}
          </li>
        ))}
      </ul>
    </section>
  );
}
