import { useCallback, useEffect, useRef, useState } from 'react';
import type { Client, Room } from '@colyseus/sdk';
import type { EscapeAction, EscapeView } from '@ai-tutor/content-schema';
import { connectError, gameClient } from './game-client';

export type Run = { code: string; state: EscapeView; endsAt: number; dropped: boolean };
export type View = { at: 'setup'; error?: string } | { at: 'connecting' } | ({ at: 'room' } & Run);

/** One escape room at a time: connects, and keeps the last state the server sent to this player. */
export function useEscape() {
  const [view, setView] = useState<View>({ at: 'setup' });
  const room = useRef<Room | null>(null);
  const attempt = useRef(0);

  const leave = useCallback(() => {
    attempt.current++;
    const r = room.current;
    room.current = null;
    r?.leave().catch(() => {});
  }, []);

  // Closing the tab gives the clues to the others at once. The code lets the player back in.
  useEffect(() => {
    const hide = (e: PageTransitionEvent) => !e.persisted && leave();
    window.addEventListener('pagehide', hide);
    return () => {
      window.removeEventListener('pagehide', hide);
      leave();
    };
  }, [leave]);

  const connect = async (open: (client: Client) => Promise<Room>) => {
    leave();
    const mine = attempt.current;
    setView({ at: 'connecting' });
    try {
      const r = await open(await gameClient());
      if (mine !== attempt.current) return void r.leave().catch(() => {});
      room.current = r;
      r.reconnection.minUptime = 0;
      const on = (f: () => void) => () => {
        if (room.current === r) f();
      };
      const drop = (dropped: boolean) =>
        on(() => setView((v) => (v.at === 'room' ? { ...v, dropped } : v)));
      r.onMessage('state', (state: EscapeView) =>
        on(() =>
          setView({
            at: 'room',
            code: r.roomId,
            state,
            endsAt: Date.now() + state.left,
            dropped: false,
          }),
        )(),
      );
      r.onDrop(drop(true));
      r.onReconnect(drop(false));
      r.onLeave(
        on(() =>
          setView((v) =>
            v.at === 'room' && (v.state.phase === 'won' || v.state.phase === 'lost')
              ? v // the result stays on the screen
              : { at: 'setup', error: 'lost' },
          ),
        ),
      );
    } catch (e) {
      if (mine === attempt.current) setView({ at: 'setup', error: connectError(e) });
    }
  };

  return {
    view,
    create: (id: string) => connect((c) => c.create('escape-friends', { room: id })),
    quick: (id: string) => connect((c) => c.joinOrCreate('escape', { room: id })),
    join: (code: string) => connect((c) => c.joinById(code)),
    send: (a: EscapeAction) => room.current?.send('action', a),
    stop: () => {
      leave();
      setView({ at: 'setup' });
    },
  };
}
