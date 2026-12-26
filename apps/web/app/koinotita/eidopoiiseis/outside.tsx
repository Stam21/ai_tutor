'use client';

import { useEffect, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { call, useCommunityData } from '@/lib/community';
import { pushSupported, turnPushOff, turnPushOn } from '@/lib/push';
import { Failed, Loading } from '../parts';

const T = el.community.outside;
const TOPICS = ['messages', 'friends', 'answers', 'invites', 'moderation'] as const;
type Prefs = { push: string[]; email: string[]; quietFrom: number; quietTo: number };

/** Which news reach the member outside the app. Everything starts off. */
export function Outside() {
  const { data, failed, reload } = useCommunityData<Prefs & { key: string | null }>('/outside');
  const [edited, setEdited] = useState<Prefs>();
  const [note, setNote] = useState<{ ok?: boolean; error?: string }>({});
  const [busy, setBusy] = useState(false);
  const [supported, setSupported] = useState(false);
  useEffect(() => setSupported(pushSupported()), []);
  if (failed) return <Failed onRetry={reload} />;
  if (!data) return <Loading />;
  const p = edited ?? data;
  const canPush = !!data.key && supported;
  const channels = canPush ? (['push', 'email'] as const) : (['email'] as const);
  const change = (to: Partial<Prefs>) => (setEdited({ ...p, ...to }), setNote({}));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const asked = canPush && p.push.length > 0;
    if (canPush && !asked) await turnPushOff().catch(() => {});
    const on = !asked || (await turnPushOn(data!.key!));
    const { push, email, quietFrom, quietTo } = p;
    const r = await call('PUT', '/outside', { push, email, quietFrom, quietTo });
    setBusy(false);
    setNote(!r.ok ? { error: r.error } : on ? { ok: true } : { error: T.denied });
  }
  const hours = (name: 'quietFrom' | 'quietTo') => (
    <label>
      {T[name]}
      <select value={p[name]} onChange={(e) => change({ [name]: Number(e.target.value) })}>
        {Array.from({ length: 24 }, (_, h) => (
          <option key={h} value={h}>
            {String(h).padStart(2, '0')}:00
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <form onSubmit={save} className="card com-stack com-form" data-testid="outside">
      <div>
        <h2>{T.title}</h2>
        <p className="hint">{T.intro}</p>
      </div>
      {channels.map((ch) => (
        <fieldset key={ch}>
          <legend>{T[ch]}</legend>
          <div className="com-checks">
            {TOPICS.map((t) => (
              <label key={t} className="check">
                <input
                  type="checkbox"
                  checked={p[ch].includes(t)}
                  onChange={(e) =>
                    change({
                      [ch]: e.target.checked ? [...p[ch], t] : p[ch].filter((x) => x !== t),
                    })
                  }
                />
                <span>{T.topics[t]}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      {data.key && !supported && <p className="hint">{T.unsupported}</p>}
      <fieldset>
        <legend>{T.quiet}</legend>
        <div className="com-hours">
          {hours('quietFrom')}
          {hours('quietTo')}
        </div>
      </fieldset>
      {note.error && (
        <p role="alert" className="error">
          {note.error}
        </p>
      )}
      <button className="btn" disabled={busy}>
        {el.community.profile.save}
      </button>
      <p role="status">{note.ok && el.community.profile.saved}</p>
    </form>
  );
}
