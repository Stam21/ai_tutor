import { useCallback, useEffect, useReducer, useRef } from 'react';
import type { Client, Room } from '@colyseus/sdk';
import type { AnswerPayload } from '@ai-tutor/content-schema';
import {
  getJson,
  reduce,
  ROOM_EVENTS,
  type Action,
  type ErrorKey,
  type Summary,
  type View,
} from './battle';

export type Choice = { subject: string; chapter?: number };

const NO_ROOM = 522; // Colyseus ErrorCode.MATCHMAKE_INVALID_ROOM_ID: unknown code, or the battle is full
class Refused extends Error {
  constructor(readonly key: ErrorKey) {
    super(key);
  }
}

/** One battle at a time: connects, turns the room's messages into a View, and finds out how a lost battle ended. */
export function useBattle() {
  const [view, dispatch] = useReducer(reduce, { at: 'setup' } as View);
  const room = useRef<Room | null>(null);
  const attempt = useRef(0);

  const leave = useCallback(() => {
    attempt.current++;
    const r = room.current;
    room.current = null;
    r?.leave().catch(() => {});
  }, []);

  // Leaving the page or closing the tab gives the seat up at once, instead of keeping the opponent waiting.
  // shortcut: a reload ends the battle for this player, keep room.reconnectionToken in sessionStorage if that hurts.
  useEffect(() => {
    const hide = (e: PageTransitionEvent) => !e.persisted && leave();
    window.addEventListener('pagehide', hide);
    return () => {
      window.removeEventListener('pagehide', hide);
      leave();
    };
  }, [leave]);

  const connect = useCallback(
    async (
      choice: Choice | null,
      open: (client: Client, enter: (r: Room) => boolean) => Promise<void>,
    ) => {
      leave();
      const mine = attempt.current;
      const act = (a: Action) => mine === attempt.current && dispatch(a);
      const enter = (r: Room) => {
        if (mine !== attempt.current) {
          r.leave().catch(() => {});
          return false;
        }
        room.current = r;
        const on = (a: Action) => room.current === r && act(a);
        r.reconnection.minUptime = 0;
        for (const type of ROOM_EVENTS) r.onMessage(type, (msg) => on({ type, msg } as Action));
        r.onDrop(() => on({ type: 'dropped' }));
        r.onReconnect(() => on({ type: 'back' }));
        r.onLeave(() => on({ type: 'closed' }));
        return true;
      };
      act({ type: 'connecting' });
      try {
        const res = await fetch('/api/games/token', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(choice ?? {}),
        });
        if (res.status === 409) throw new Refused((await res.json()).message);
        if (res.status === 503) throw new Refused('off');
        if (!res.ok) throw new Refused('generic');
        const { token, url } = await res.json();
        const sdk = await import('@colyseus/sdk');
        const client = new sdk.Client(url);
        client.auth.token = token;
        await open(client, enter);
      } catch (e) {
        const { message, code } = e as { message?: string; code?: number };
        const error =
          e instanceof Refused
            ? e.key
            : message === 'self'
              ? 'self'
              : code === NO_ROOM
                ? 'no-room'
                : 'generic';
        act({ type: 'reset', error });
      }
    },
    [leave],
  );

  const find = (choice: Choice) =>
    connect(choice, async (client, enter) => {
      const queue = await client.joinOrCreate('queue');
      if (!enter(queue)) return;
      queue.reconnection.enabled = false; // the place in the queue is gone anyway
      const mine = attempt.current;
      queue.onMessage('waiting', (m: { botAfter: number }) =>
        dispatch({ type: 'queue', botAfter: m.botAfter }),
      );
      queue.onMessage('seat', async (seat) => {
        try {
          if (enter(await client.consumeSeatReservation(seat))) queue.leave().catch(() => {});
        } catch {
          if (mine !== attempt.current) return;
          leave();
          dispatch({ type: 'reset', error: 'generic' });
        }
      });
    });

  const invite = (choice: Choice) =>
    connect(choice, async (client, enter) => {
      const r = await client.create('friend');
      if (enter(r)) dispatch({ type: 'friend', code: r.roomId });
    });

  const join = (code: string) =>
    connect(null, async (client, enter) => void enter(await client.joinById(code)));

  const answer = (n: number, a: AnswerPayload) => {
    room.current?.send('answer', { n, answer: a });
    dispatch({ type: 'sent' });
  };
  const stop = () => {
    leave();
    dispatch({ type: 'reset' });
  };

  // The server may be gone for good: the API knows whether the match was voided or went on without us.
  const lost = view.at === 'play' && view.dropped ? view.matchId : null;
  useEffect(() => {
    if (lost === null) return;
    const t = setInterval(() => {
      getJson<Summary>(`/api/games/matches/${lost}`).then(
        (match) => dispatch({ type: 'summary', match }),
        () => {}, // offline: ask again
      );
    }, 2000);
    return () => clearInterval(t);
  }, [lost]);
  const over = view.at === 'end' || view.at === 'void';
  useEffect(() => {
    if (over) leave();
  }, [over, leave]);

  return { view, find, invite, join, answer, stop };
}
