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

/** True when the request cookie holds a valid session (server-side, so the unsolved control never flashes enabled). */
export async function signedIn(cookie: string): Promise<boolean> {
  if (!cookie) return false;
  const r = await fetch(`${API}/api/auth/get-session`, { cache: 'no-store', headers: { cookie } });
  return r.ok && (await r.json()) != null;
}

export const subjects = () => api<Subject[]>('/subjects');
