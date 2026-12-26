'use client';

import { useEffect, useRef, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { ESCAPE_CHAT } from '@ai-tutor/content-schema';
import type { TeamChat as Chat } from '@/lib/use-escape';
import { Help, Report, Text } from '../koinotita/parts';
import '../koinotita/community.css';
import { nameOf } from './names';

const T = el.escape.chat;
const why = (reasons: string[]) =>
  reasons.map((r) => (r === 'limit' ? T.limit : el.community.text[r])).join(' ');

/** Free text between friends. The game server sends lines only to those who may write them. */
export function TeamChat({ chat, me }: { chat: Chat; me: number }) {
  const [text, setText] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const { lines, refused, help } = chat;
  const count = lines.length && lines[lines.length - 1].id;
  useEffect(() => {
    list.current?.scrollTo(0, list.current.scrollHeight);
  }, [count]);
  // what was refused goes back to the field, to be corrected
  useEffect(() => {
    if (refused) setText((now) => now || refused.text);
  }, [refused]);
  return (
    <section className="card com esc-chat" data-testid="team-chat">
      <h2>{T.title}</h2>
      <div ref={list} className="com-chat" role="log" aria-label={T.title} tabIndex={0}>
        {!lines.length && <p className="hint">{T.note}</p>}
        <ul>
          {lines.map((l) => (
            <li key={l.id} className={l.n === me ? 'mine' : undefined}>
              <small>{l.n ? nameOf(l.n, me) : el.escape.gone}</small>
              <Text src={l.text} />
              {l.n !== me && (
                <Report send={async (reason, note) => chat.report({ id: l.id, reason, note })} />
              )}
            </li>
          ))}
        </ul>
      </div>
      {help && <Help />}
      <form
        className="com-send"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          chat.say(text.trim());
          setText('');
        }}
      >
        <label>
          {T.label}
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={ESCAPE_CHAT.max}
            autoComplete="off"
          />
        </label>
        <button className="btn secondary">{el.community.chat.send}</button>
      </form>
      {refused && (
        <p role="alert" className="error">
          {why(refused.reasons)}
        </p>
      )}
    </section>
  );
}
