'use client';

import { useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';
import { PageHead } from '../letters';
import { SignInPrompt } from '../lysari/signin-prompt';
import { useJson } from '../monomaxies/parts';

const T = el.invite;
type Data = {
  code: string;
  friends: number;
  rewarded: number;
  xp: number;
  days: number;
  max: number;
};

export function Invitation() {
  const { data: session, isPending } = authClient.useSession();
  const { data, error, reload } = useJson<Data>(session ? '/api/progress/invite' : null);
  const [note, setNote] = useState('');
  const link = data && new URL(`/eggrafi?filos=${data.code}`, location.origin).href;
  return (
    <>
      <PageHead title={T.title} tone="sun" letter="delta" />
      {!isPending && !session && <SignInPrompt message={T.onlyStudents} />}
      {error && (
        <p className="error" role="alert">
          {error === '403' ? T.onlyStudents : el.lysari.error}{' '}
          {error !== '403' && (
            <button type="button" className="btn secondary" onClick={reload}>
              {el.progress.retry}
            </button>
          )}
        </p>
      )}
      {link && (
        <>
          <p>{T.text(data.xp, data.days)}</p>
          <div className="card invite">
            <label>
              {T.link}
              <input readOnly value={link} onFocus={(e) => e.target.select()} />
            </label>
            <div className="row stack-sm">
              <button
                type="button"
                className="btn"
                onClick={() =>
                  navigator.clipboard.writeText(link).then(
                    () => setNote(el.battle.copied),
                    () => setNote(el.battle.copyFailed),
                  )
                }
              >
                {el.battle.copy}
              </button>
              {'share' in navigator && (
                <button
                  type="button"
                  className="btn secondary"
                  onClick={() => navigator.share({ text: T.message, url: link }).catch(() => {})}
                >
                  {el.battle.share}
                </button>
              )}
            </div>
            <p role="status" className="hint">
              {note}
            </p>
            <p>
              {T.friends}: <strong data-testid="invited-friends">{data.friends}</strong>
              <br />
              {T.rewarded}: <strong>{data.rewarded}</strong>
            </p>
            <p className="hint">
              {T.privacy} {T.limit(data.max)}
            </p>
          </div>
        </>
      )}
    </>
  );
}
