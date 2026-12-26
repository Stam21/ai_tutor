import type {
  AnswerPayload,
  AnswerSpec,
  Block,
  EscapeGame,
  EscapeRoomContent,
} from '@ai-tutor/content-schema';
import { config } from './config.ts';

export type MatchRequest = {
  kind: 'ranked' | 'friend' | 'bot';
  subject: string;
  chapter: number | null;
  players: [string, string | null];
};
export type StartedMatch = {
  matchId: number;
  players: { label: string | null; rating: number | null; bot: boolean }[];
  questions: { blocks: Block[]; spec: Record<string, AnswerSpec>; inputs: unknown }[];
  bot: { ms: number; correct: boolean }[] | null;
};
export type Played = {
  answer: AnswerPayload | null;
  correct: boolean;
  ms: number;
  points: number;
};
export type Result = { scores: number[]; deltas: (number | null)[] };

export type ChatReport = {
  target: string;
  author: string;
  reporter: string | null; // null: the filter
  reason: string;
  note: string;
  quote: string;
};

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`API ${status}`);
    this.status = status;
  }
}

async function post(path: string, body: unknown = {}, tries = 1): Promise<Response> {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(`${config.apiUrl}/api/internal/games/${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${config.secret}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(5000),
      });
      if (r.ok) return r;
      throw new ApiError(r.status);
    } catch (e) {
      // 4xx is an answer, not an outage
      if (i >= tries || (e instanceof ApiError && e.status < 500)) throw e;
      await new Promise((ok) => setTimeout(ok, 500 * i));
    }
  }
}

export const api = {
  heartbeat: (serverId: string) => post('heartbeat', { serverId }),
  start: async (serverId: string, m: MatchRequest) =>
    (await (await post('matches', { serverId, ...m })).json()) as StartedMatch,
  // Safe to repeat: the API stores a result once and answers 409 afterwards.
  result: async (matchId: number, answers: [Played[], Played[]]) =>
    (await (await post(`matches/${matchId}/result`, { answers }, 3)).json()) as Result,
  void: (matchId: number) => post(`matches/${matchId}/void`, {}, 3),
  escape: async (room: string) =>
    (await (await post('escape/open', { room })).json()) as EscapeRoomContent,
  // Safe to repeat: a run is stored once per id.
  escapeRun: (run: { id: string } & ReturnType<EscapeGame['result']>) =>
    post('escape/runs', run, 3),
  // Safe to repeat: one report per reporter and line.
  chatReport: (r: ChatReport) => post('escape/chat-reports', r, 3),
};
