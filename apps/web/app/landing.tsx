import Link from 'next/link';
import { el } from '@ai-tutor/i18n';
import type { Card, Subject } from '@/lib/lysari';
import { Rich } from './exercise-renderer';
import { CheckIcon } from './icons';
import { Level, Problems } from './lysari/problems';
import './landing.css';

const T = el.landing;

/** A picture of the exercise page: a real problem, half solved. */
const Sample = () => (
  <figure className="sample" aria-label={T.sample.label}>
    <div className="sample-text">
      <p className="sample-title">
        <strong>{T.sample.title}</strong>
        <Level d={5} />
      </p>
      <p>
        <Rich src={T.sample.given} />
      </p>
      <ol>
        {T.sample.parts.map(([question]) => (
          <li key={question}>
            <Rich src={question} />
          </li>
        ))}
      </ol>
    </div>
    <div className="sample-answers">
      {T.sample.parts.map(([question, answer, right], i) => (
        <div key={question} className={right ? 'right' : undefined}>
          <span>{el.player.partLabel('αβγδ'[i])}</span>
          <span className="sample-field">
            <Rich src={answer} />
          </span>
          {right && (
            <span className="sample-ok">
              <CheckIcon /> {el.player.correct}
            </span>
          )}
        </div>
      ))}
    </div>
  </figure>
);

export function Landing({ items, subjects }: { items: Card[]; subjects: Subject[] }) {
  return (
    <div className="landing">
      <section className="hero">
        <h1>{T.title}</h1>
        <p>{T.lead}</p>
        <div className="row">
          <Link className="btn" href="/eggrafi">
            {T.start}
          </Link>
          <Link className="btn secondary" href="/lysari">
            {T.browse}
          </Link>
        </div>
        <Sample />
      </section>

      {items.length > 0 && (
        <section>
          <h2>{T.listTitle}</h2>
          <p>{T.listText}</p>
          <Problems items={items} from="/lysari" />
          <Link href="/lysari">{T.listAll}</Link>
        </section>
      )}

      <section>
        <h2>{T.howTitle}</h2>
        <dl className="how">
          {T.how.map(([title, text]) => (
            <div key={title}>
              <dt>{title}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </section>

      {subjects.length > 0 && (
        <section>
          <h2>{T.subjectsTitle}</h2>
          <ul className="subject-list">
            {subjects.map((s) => (
              <li key={s.id}>
                <Link href={`/lysari/${s.slug}`}>{s.name}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2>{T.parentsTitle}</h2>
        <p>{T.parentsText}</p>
        <ul>
          {T.parentsPoints.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
