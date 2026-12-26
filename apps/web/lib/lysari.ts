import { notFound } from 'next/navigation';

const API = process.env.API_URL ?? 'http://localhost:4000';

export type Subject = { id: number; slug: string; name: string };
export type Card = {
  id: number;
  title: string;
  subject: string;
  difficulty: number;
  source: string | null;
  tags: string[];
};

/** Server-side GET against the API; 404 -> notFound(), anything else non-2xx throws (caught by error.tsx). */
export async function api<T>(path: string, cookie?: string): Promise<T> {
  const r = await fetch(`${API}/api${path}`, {
    cache: 'no-store',
    headers: cookie ? { cookie } : undefined,
  });
  if (r.status === 404) notFound();
  if (!r.ok) throw new Error(`API ${r.status}`);
  return r.json();
}

/** The user of the session in the request cookie, or null (server-side, so pages never flash the signed-out state). */
export async function sessionUser(cookie: string): Promise<{ name: string } | null> {
  if (!cookie) return null;
  const r = await fetch(`${API}/api/auth/get-session`, { cache: 'no-store', headers: { cookie } });
  return r.ok ? ((await r.json())?.user ?? null) : null;
}
export const signedIn = async (cookie: string) => (await sessionUser(cookie)) !== null;

/** Exercises the student has solved; empty for visitors, and a failure only hides the ticks. */
export const solvedIds = async (cookie: string): Promise<number[]> => {
  if (!cookie) return [];
  const r = await fetch(`${API}/api/practice/solved`, {
    cache: 'no-store',
    headers: { cookie },
  }).catch(() => null);
  return r?.ok ? ((await r.json()) as { exerciseIds: number[] }).exerciseIds : [];
};

export type NextStep = { reason: string; subject: string; exercise: Pick<Card, 'id' | 'title'> };
/** What to solve next in the subject practised last; null before the first attempt, and a failure only hides the card. */
export const nextStep = async (cookie: string): Promise<NextStep | null> => {
  const r = await fetch(`${API}/api/progress/next`, { cache: 'no-store', headers: { cookie } });
  return r.ok ? r.json() : null;
};

export const subjects = () => api<Subject[]>('/subjects');
