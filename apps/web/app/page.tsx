'use client';

import Link from 'next/link';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';

const LIVE = { lysari: '/lysari', battles: '/monomaxies', escape: null };
const FEATURES = ['lysari', 'battles', 'escape'] as const;

export default function Home() {
  const { data, isPending } = authClient.useSession();
  if (isPending) return null;
  return (
    <>
      <h1 className="hero">{data ? el.dashboard.hello(data.user.name) : el.home.heroTitle}</h1>
      <p>{el.tagline}</p>
      {data ? (
        <>
          <Link className="card card-link" href="/lysari">
            <h2>{el.home.continue}</h2>
            <small>{el.lysari.intro}</small>
          </Link>
          <Link className="card card-link" href="/monomaxies">
            <h2>{el.battle.title}</h2>
            <small>{el.battle.intro}</small>
          </Link>
        </>
      ) : (
        <>
          <div className="row">
            <Link className="btn" href="/eggrafi">
              {el.nav.signUp}
            </Link>
            <Link className="btn secondary" href="/syndesi">
              {el.nav.signIn}
            </Link>
          </div>
          <div className="grid">
            {FEATURES.map((f) => {
              const inner = (
                <>
                  <h3>{el.features[f]}</h3>
                  {!LIVE[f] && <span className="badge badge-review">{el.features.soon}</span>}
                </>
              );
              return LIVE[f] ? (
                <Link key={f} href={LIVE[f]} className="card card-link">
                  {inner}
                </Link>
              ) : (
                <div key={f} className="card">
                  {inner}
                </div>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
