'use client';

import { useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';
import { call, useCommunityData, useMe, type Face } from '@/lib/community';
import './community.css';

const T = el.community.invite;

/** Sends the code of a waiting game to a friend or a group. Nothing for those who have neither. */
export function Invite({ game, code }: { game: 'battle' | 'escape'; code: string }) {
  const { data } = authClient.useSession();
  const me = useMe(!!data);
  const member = me?.state === 'ok';
  const friends = useCommunityData<{ friends: Face[] }>(member ? '/friends' : null).data?.friends;
  const groups = useCommunityData<{ id: string; name: string }[]>(member ? '/groups' : null).data;
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  if (!friends?.length && !groups?.length) return null;
  async function send(e: React.FormEvent) {
    e.preventDefault();
    const [kind, id] = [to.slice(0, 1), to.slice(2)];
    const r = await call('POST', '/invites', {
      ...{ game, code },
      ...(kind === 'f' ? { friend: id } : { group: id }),
    });
    setNote(r.ok ? T.sent : r.error);
  }
  return (
    <form className="card com-invite" onSubmit={send}>
      <label>
        {T.friend}
        <select value={to} required onChange={(e) => (setTo(e.target.value), setNote(''))}>
          <option value="" />
          {!!friends?.length && (
            <optgroup label={T.friends}>
              {friends.map((f) => (
                <option key={f.nickname} value={`f:${f.nickname}`}>
                  {f.nickname}
                </option>
              ))}
            </optgroup>
          )}
          {!!groups?.length && (
            <optgroup label={T.groups}>
              {groups.map((g) => (
                <option key={g.id} value={`g:${g.id}`}>
                  {g.name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </label>
      <button className="btn secondary">{T.send}</button>
      <p role="status">{note}</p>
    </form>
  );
}
