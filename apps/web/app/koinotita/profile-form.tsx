'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { avatarOf, call, LETTERS, setMe, TONES, type Me, type Profile } from '@/lib/community';
import { PageHead } from '../letters';
import { Avatar } from './parts';

const T = el.community.profile;
const SHOW = ['showClass', 'showSubjects', 'showBadges', 'showRating'] as const;
const EMPTY: Profile = {
  ...{ nickname: '', avatar: 'pi-sun', subjects: [], showClass: false },
  ...{ showSubjects: true, showBadges: true, showRating: true },
};

export function ProfileForm({
  join,
  beta,
  was = EMPTY,
}: {
  join?: boolean;
  beta?: boolean;
  was?: Profile;
}) {
  const [p, setP] = useState(was);
  const [subjects, setSubjects] = useState<{ slug: string; name: string }[]>([]);
  const [accept, setAccept] = useState(false);
  const [code, setCode] = useState('');
  const [note, setNote] = useState<{ ok?: boolean; error?: string; nickname?: string }>({});
  const [busy, setBusy] = useState(false);
  const { letter, tone } = avatarOf(p.avatar);
  useEffect(() => {
    fetch('/api/subjects')
      .then((r) => (r.ok ? r.json() : []))
      .then(setSubjects)
      .catch(() => {});
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNote({});
    const r = await call<Me>('PUT', '/profile', {
      ...p,
      ...(join && { acceptRules: accept || undefined, betaCode: code }),
    });
    setBusy(false);
    if (r.ok) {
      setNote({ ok: true });
      return setMe(r.data);
    }
    const E = T.errors as Record<string, string>;
    const [nick] = r.fields.nickname ?? [];
    if (nick) setNote({ nickname: E[nick] ?? T.errors.format });
    else if (r.fields.betaCode) setNote({ error: T.errors.betaCode });
    else if (r.fields.acceptRules) setNote({ error: T.errors.acceptRules });
    else setNote({ error: r.error });
  }

  return (
    <>
      <PageHead
        title={join ? T.joinTitle : T.editTitle}
        text={T.joinText}
        tone={tone === 'mint' ? 'sky' : 'mint'}
        letter={letter}
      />
      <form onSubmit={save} className="card com-stack com-form">
        <label>
          {T.nickname}
          <input
            value={p.nickname}
            onChange={(e) => setP({ ...p, nickname: e.target.value })}
            required
            minLength={3}
            maxLength={20}
            autoComplete="off"
            aria-invalid={!!note.nickname}
            aria-describedby="nick-hint nick-error"
          />
          <small id="nick-hint" className="hint">
            {T.nicknameHint}
          </small>
        </label>
        <p id="nick-error" role="alert" className="error">
          {note.nickname}
        </p>
        <div className="com-avatar">
          <Avatar avatar={p.avatar} big />
          <div>
            <fieldset>
              <legend>{T.letter}</legend>
              <div className="com-picks">
                {LETTERS.map((l) => (
                  <label key={l}>
                    <input
                      type="radio"
                      name="letter"
                      checked={l === letter}
                      onChange={() => setP({ ...p, avatar: `${l}-${tone}` })}
                    />
                    <Avatar avatar={`${l}-${tone}`} />
                    <span className="sr">{T.letters[l]}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend>{T.tone}</legend>
              <div className="com-picks">
                {TONES.map((t) => (
                  <label key={t}>
                    <input
                      type="radio"
                      name="tone"
                      checked={t === tone}
                      onChange={() => setP({ ...p, avatar: `${letter}-${t}` })}
                    />
                    <span className={`dot tone-${t}`} />
                    <span className="sr">{T.tones[t]}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        </div>
        {subjects.length > 0 && (
          <fieldset>
            <legend>{T.subjects}</legend>
            <div className="com-checks">
              {subjects.map((s) => (
                <label key={s.slug} className="check">
                  <input
                    type="checkbox"
                    checked={p.subjects.includes(s.slug)}
                    onChange={(e) =>
                      setP({
                        ...p,
                        subjects: e.target.checked
                          ? [...p.subjects, s.slug]
                          : p.subjects.filter((x) => x !== s.slug),
                      })
                    }
                  />
                  <span>{s.name}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <fieldset>
          <legend>{T.visible}</legend>
          <div className="com-checks">
            {SHOW.map((k) => (
              <label key={k} className="check">
                <input
                  type="checkbox"
                  checked={p[k]}
                  onChange={(e) => setP({ ...p, [k]: e.target.checked })}
                />
                <span>{T[k]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {join && beta && (
          <label>
            {T.betaCode}
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
              autoComplete="off"
            />
          </label>
        )}
        {join && (
          <div>
            <label className="check">
              <input
                type="checkbox"
                checked={accept}
                required
                onChange={(e) => setAccept(e.target.checked)}
              />
              <span>{T.accept}</span>
            </label>
            <Link href="/koinotita/kanones" className="com-link">
              {T.readRules}
            </Link>
          </div>
        )}
        {note.error && (
          <p role="alert" className="error">
            {note.error}
          </p>
        )}
        <button className="btn" disabled={busy}>
          {join ? T.join : T.save}
        </button>
        <p role="status">{note.ok && T.saved}</p>
      </form>
    </>
  );
}
