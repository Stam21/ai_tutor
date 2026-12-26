import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { el } from '@ai-tutor/i18n';
import type { LetterName, Tone } from '@/app/letters';

const T = el.community;

export type Face = { nickname: string; avatar: string; staff: boolean };
export type Profile = {
  nickname: string;
  avatar: string;
  subjects: string[];
  showClass: boolean;
  showSubjects: boolean;
  showBadges: boolean;
  showRating: boolean;
};
export type Me =
  | { state: 'off' | 'role' | 'age' | 'consent' }
  | { state: 'join'; beta: boolean }
  | { state: 'banned'; until: string | null; reportId: number | null }
  | {
      state: 'ok';
      student: boolean;
      mod: boolean;
      fresh: boolean;
      mutedUntil: string | null;
      unread: number;
      reports: number;
      profile: Profile;
    };
export type Post = {
  id: number;
  subject: string | null;
  chapterId: number | null;
  exerciseId: number | null;
  title: string;
  body: string;
  image: string | null;
  held: boolean;
  author: Face | null;
  mine: boolean;
  votes: number;
  voted: boolean;
  answers: number;
  acceptedId: number | null;
  createdAt: string;
};

export type Answer<R> =
  | { ok: true; data: R }
  | { ok: false; status: number; error: string; fields: Record<string, string[]> };
/** One request to the community API. A refusal comes back as a sentence for the student. */
export async function call<R = null>(
  method: string,
  path: string,
  body?: unknown,
): Promise<Answer<R>> {
  const r = await fetch(`/api/community${path}`, {
    method,
    cache: 'no-store',
    ...(body instanceof Blob
      ? { body, headers: { 'content-type': body.type } }
      : body !== undefined && {
          body: JSON.stringify(body),
          headers: { 'content-type': 'application/json' },
        }),
  }).catch(() => null);
  if (r?.ok) return { ok: true, data: (r.status === 204 ? null : await r.json()) as R };
  const e = (await r?.json().catch(() => null)) as {
    message?: string;
    errors?: { text?: string[]; fieldErrors?: Record<string, string[]> };
  } | null;
  const text = e?.errors?.text?.map((x) => T.text[x]).filter(Boolean);
  return {
    ok: false,
    status: r?.status ?? 0,
    error: text?.length
      ? text.join(' ')
      : e?.errors
        ? T.errors.invalid
        : (T.errors[e?.message ?? ''] ?? T.errors.generic),
    fields: e?.errors?.fieldErrors ?? {},
  };
}

/** GET with loading and error states. `reload` keeps the old data on the screen meanwhile. */
export function useCommunityData<R>(path: string | null) {
  const [state, set] = useState<{ path: string | null; data?: R; status?: number }>({ path });
  const reload = useCallback(async () => {
    if (!path) return;
    const r = await call<R>('GET', path);
    set(r.ok ? { path, data: r.data } : { path, status: r.status });
  }, [path]);
  useEffect(() => void reload(), [reload]);
  const now = state.path === path ? state : undefined;
  return { data: now?.data, failed: now?.status, reload };
}

// ---- who I am in the community, shared by the header and the pages ----

let me: Me | undefined;
let asked = 0;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
export const setMe = (m: Me) => {
  me = m;
  listeners.forEach((l) => l());
};
export async function refreshMe() {
  asked = Date.now();
  const r = await call<Me>('GET', '/me');
  if (r.ok) setMe(r.data);
  return r.ok;
}
const EVERY = 60_000;
/** undefined while unknown. Asks again every minute while the page is visible. */
export function useMe(signedIn: boolean): Me | undefined {
  useEffect(() => {
    if (!signedIn) return;
    const ask = () => !document.hidden && Date.now() - asked > EVERY - 1000 && void refreshMe();
    ask();
    const t = setInterval(ask, EVERY);
    return () => clearInterval(t);
  }, [signedIn]);
  const value = useSyncExternalStore(
    subscribe,
    () => me,
    () => undefined,
  );
  return signedIn ? value : undefined;
}

// ---- small helpers ----

export const LETTERS: LetterName[] = ['pi', 'sigma', 'omega', 'delta', 'phi'];
export const TONES: Tone[] = ['sun', 'coral', 'mint', 'sky', 'cobalt'];
export const avatarOf = (s: string) => {
  const [letter, tone] = s.split('-') as [LetterName, Tone];
  return LETTERS.includes(letter) && TONES.includes(tone)
    ? { letter, tone }
    : { letter: 'pi' as const, tone: 'sun' as const };
};
export const memberHref = (nickname: string) => `/koinotita/melos/${encodeURIComponent(nickname)}`;
export const chatHref = (nickname: string) => `/koinotita/minimata/${encodeURIComponent(nickname)}`;
export const day = (d: string) =>
  new Date(d).toLocaleDateString('el-GR', { day: 'numeric', month: 'long', year: 'numeric' });

/**
 * A photo as a JPEG of at most 1600 px. Drawing it again also drops the place and time that phones write into photos.
 * Null when the browser cannot read the file.
 */
export async function toJpeg(file: File): Promise<Blob | null> {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!img) return null;
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * k));
  canvas.height = Math.max(1, Math.round(img.height * k));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff'; // transparent drawings
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.82));
}
