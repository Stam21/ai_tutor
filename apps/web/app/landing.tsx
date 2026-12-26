'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import type { Subject } from '@/lib/lysari';
import { Rich } from './exercise-renderer';
import { Letter, SubjectTile, type LetterName, type Tone } from './letters';
import './landing.css';

const T = el.landing;
const CURVE = 'M-20 470C70 470 90 300 180 300S290 420 360 420 430 130 520 130H660';

/** A function graph as a climb: the letters on its extrema, the 20 on the plateau. */
const Climb = () => (
  <svg className="climb" viewBox="0 -50 640 570" role="img" aria-label={T.pictureAlt}>
    <path className="climb-back" d="M-20 380C120 380 150 210 280 230S430 60 660 40V520H-20Z" />
    <path className="climb-hill" d={`${CURVE}V520H-20Z`} />
    <path className="climb-line" d={CURVE} pathLength={1} />
    <path className="climb-tangent" d="M96 300H264M286 420H434" />
    <g className="flag">
      <path d="M612 130V-46" />
      <path className="flag-cloth" d="M612 -44H532l16 25-16 25h80Z" />
      <text x="584" y="-8">
        20
      </text>
    </g>
    <g className="note note-1">
      <rect x="60" y="80" width="96" height="70" rx="16" />
      <text x="108" y="125">
        x²
      </text>
    </g>
    <g className="note note-2">
      <rect x="300" y="60" width="84" height="84" rx="16" />
      <text x="342" y="118">
        ∫
      </text>
    </g>
    <Letter name="omega" tone="mint" x="308" y="319" width="104" height="104" className="bob b2" />
    <Letter name="sigma" tone="coral" x="126" y="197" width="106" height="106" className="bob b1" />
    <Letter name="pi" tone="sun" x="466" y="12" width="124" height="124" className="bob b3" />
  </svg>
);

/** One real question, answered on the page. */
function TryOne() {
  const [picked, setPicked] = useState<number | null>(null);
  const right = picked === T.try.correct;
  return (
    <div className="try card">
      <p className="try-q" id="try-q">
        <Rich src={T.try.question} />
      </p>
      <div className="try-opts" role="group" aria-labelledby="try-q">
        {T.try.options.map((o, i) => (
          <button
            key={o}
            type="button"
            aria-label={o.replace(/[${}]/g, '').replace('\\neq', '≠')} // browsers take no name for a button from MathML
            aria-pressed={picked === i}
            className={picked === i ? (right ? 'yes' : 'no') : undefined}
            onClick={() => setPicked(i)}
          >
            <Rich src={o} />
          </button>
        ))}
      </div>
      <div role="status">
        {picked === null ? (
          <div className="try-out try-hint">
            <Letter name="phi" tone="sky" className="bob" />
            <span>
              <Rich src={T.try.hint} />
            </span>
          </div>
        ) : (
          <div key={picked} className={`try-out pop ${right ? 'yes' : 'no'}`}>
            <strong>
              <Rich src={right ? T.try.right : T.try.wrong} />
            </strong>
            {right && (
              <ol>
                {T.try.steps.map((s) => (
                  <li key={s}>
                    <Rich src={s} />
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** Three players, each with one part of the same problem. */
const TEAM: [LetterName, Tone, string][] = [
  ['omega', 'mint', '$x<2$: $g(x)=x^2+\\kappa x$'],
  ['pi', 'sun', '$x\\geq2$: $g(x)=3x+\\lambda$'],
  ['phi', 'coral', '$\\kappa\\cdot\\lambda=\\,$;'],
];
const SAMPLE = [82, 55, 31];

export function Landing() {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  useEffect(() => {
    fetch('/api/subjects')
      .then((r) => (r.ok ? r.json() : []))
      .then(setSubjects, () => {}); // the section is left out
  }, []);

  return (
    <div className="landing">
      <section className="band hero-band graph">
        <div className="wrap hero-grid">
          <div className="hero-text">
            <h1>{T.title}</h1>
            <p>{T.lead}</p>
            <div className="row">
              <Link className="btn sun" href="/eggrafi">
                {T.start}
              </Link>
              <Link className="btn ghost" href="/lysari">
                {T.browse}
              </Link>
            </div>
          </div>
          <Climb />
        </div>
      </section>

      <section className="band">
        <div className="wrap split">
          <div>
            <h2>{T.lysariTitle}</h2>
            <p>{T.lysariText}</p>
            <ul className="ticks">
              {T.lysariPoints.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </div>
          <TryOne />
        </div>
      </section>

      <section className="band duel-band graph">
        <div className="wrap split">
          <div className="duel" aria-hidden="true">
            <div className="duel-side">
              <Letter name="pi" tone="sun" className="bob b1" />
              <strong>840</strong>
            </div>
            <span className="duel-vs">vs</span>
            <div className="duel-side">
              <Letter name="sigma" tone="sky" className="bob b2" />
              <strong>790</strong>
            </div>
            <div className="duel-time">
              <span />
            </div>
          </div>
          <div>
            <p className="game-tag">{T.battleTag}</p>
            <h2>{T.battleTitle}</h2>
            <p>{T.battleText}</p>
            <Link className="btn ink" href="/monomaxies">
              {T.battleCta}
            </Link>
          </div>
        </div>
      </section>

      <section className="band team-band graph">
        <div className="wrap split">
          <div>
            <p className="game-tag">{T.escapeTag}</p>
            <h2>{T.escapeTitle}</h2>
            <p>{T.escapeText}</p>
            <Link className="btn ink" href="/apodrasi">
              {T.escapeCta}
            </Link>
          </div>
          <div className="team" aria-hidden="true">
            {TEAM.map(([name, tone, clue], i) => (
              <div key={name} className="team-side">
                <span className="team-clue">
                  <span>
                    <Rich src={clue} />
                  </span>
                </span>
                <Letter name={name} tone={tone} className={`bob b${i + 1}`} />
              </div>
            ))}
            <div className="team-code">
              {['2', '4', '9', '?', '?'].map((d, i) => (
                <span key={i}>{d}</span>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="band">
        <div className="wrap split">
          <div>
            <h2>{T.progressTitle}</h2>
            <p>{T.progressText}</p>
          </div>
          <figure className="card sample">
            <ul>
              {SAMPLE.map((v, i) => (
                <li key={v}>
                  <span>{T.sampleChapters[i]}</span>
                  <strong>{v}%</strong>
                  <div className="bar">
                    <span className={`fill-${i}`} style={{ width: `${v}%` }} />
                  </div>
                </li>
              ))}
            </ul>
            <figcaption>{T.sampleNote}</figcaption>
          </figure>
        </div>
      </section>

      {subjects.length > 0 && (
        <section className="band subjects-band">
          <div className="wrap">
            <h2>{T.subjectsTitle}</h2>
            <ul>
              {subjects.map((s) => (
                <li key={s.id}>
                  <Link href={`/lysari/${s.slug}`}>
                    <SubjectTile slug={s.slug} name={s.name} />
                    {s.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section className="band parents-band">
        <div className="wrap split">
          <div>
            <h2>{T.parentsTitle}</h2>
            <p>{T.parentsText}</p>
          </div>
          <ul className="ticks">
            {T.parentsPoints.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
      </section>

      <section className="band end-band graph">
        <div className="wrap">
          <Letter name="pi" tone="cobalt" className="bob b1" />
          <h2>{T.endTitle}</h2>
          <Link className="btn ink" href="/eggrafi">
            {T.start}
          </Link>
        </div>
      </section>
    </div>
  );
}
