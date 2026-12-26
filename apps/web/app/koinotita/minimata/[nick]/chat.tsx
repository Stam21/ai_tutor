'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { call, memberHref, refreshMe } from '@/lib/community';
import { Failed, Help, Loading, Nothing, Report, Text } from '../../parts';

const T = el.community.chat;
type Message = { id: number; mine: boolean; body: string | null; createdAt: string };
const EVERY = 4000;

// shortcut: asks for new messages every 4 seconds while the page is visible, use a socket when the requests cost too much.
export function Chat({ nickname }: { nickname: string }) {
  const [list, setList] = useState<Message[]>();
  const [failed, setFailed] = useState<{ status: number; error: string }>();
  const [error, setError] = useState<string>();
  const [help, setHelp] = useState(false);
  const [body, setBody] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const last = useRef(0);
  const path = `/messages/${encodeURIComponent(nickname)}`;

  const load = useCallback(async () => {
    const r = await call<Message[]>('GET', `${path}?after=${last.current}`);
    if (!r.ok) return setFailed(r);
    setFailed(undefined);
    const fresh = r.data.filter((m) => m.id > last.current);
    if (fresh.length) last.current = fresh[fresh.length - 1].id;
    setList((old) => {
      const known = new Set(old?.map((m) => m.id));
      const added = fresh.filter((m) => !known.has(m.id));
      return old && !added.length ? old : [...(old ?? []), ...added];
    });
  }, [path]);
  useEffect(() => {
    void load().then(refreshMe); // the messages are read now
    const t = setInterval(() => !document.hidden && void load(), EVERY);
    return () => clearInterval(t);
  }, [load]);
  // braces: new browsers return a promise here, and React would call it as the cleanup
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [list]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const r = await call<{ distress: boolean }>('POST', path, { body });
    if (!r.ok) return setError(r.error);
    setError(undefined);
    setBody('');
    if (r.data.distress) setHelp(true);
    await load();
  }
  if (!list && failed && [403, 404].includes(failed.status)) return <Nothing text={failed.error} />;
  if (!list) return failed ? <Failed onRetry={load} /> : <Loading />;
  return (
    <>
      <h1>
        <Link href={memberHref(nickname)}>{T.title(nickname)}</Link>
      </h1>
      <p className="hint">{T.note}</p>
      <div className="card com-chat" role="log" aria-label={T.log} tabIndex={0}>
        {!list.length && <p>{T.empty}</p>}
        <ul>
          {list.map((m) => (
            <li key={m.id} className={m.mine ? 'mine' : undefined}>
              {m.body === null ? <em>{T.removed}</em> : <Text src={m.body} />}
              <small>
                {new Date(m.createdAt).toLocaleString('el-GR', {
                  dateStyle: 'short',
                  timeStyle: 'short',
                })}
              </small>
              {!m.mine && m.body !== null && <Report kind="message" target={m.id} />}
            </li>
          ))}
        </ul>
        <div ref={end} />
      </div>
      {help && <Help />}
      <form onSubmit={send} className="com-send">
        <label>
          <span className="sr">{T.label}</span>
          <input
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={1000}
            required
            autoComplete="off"
          />
        </label>
        <button className="btn">{T.send}</button>
      </form>
      {(error || failed) && (
        <p role="alert" className="error">
          {error ?? failed?.error}
        </p>
      )}
    </>
  );
}
