import { useEffect, useState } from 'react';
import { el } from '@ai-tutor/i18n';

const T = el.market;

export type Kind = 'pack' | 'roadmap';
export type ProductCard = {
  id: number;
  kind: Kind;
  subject: string;
  title: string;
  priceCents: number;
  exercises: number;
  weeks: number;
  teacher: { id: number; name: string };
  rating: number | null;
  reviews: number;
};
export type ProductPage = ProductCard & {
  description: string;
  onSale: boolean;
  sections: {
    title: string;
    goal: string;
    exercises: { id: number; title: string; difficulty: number; open: boolean; done: boolean }[];
  }[];
  comments: { id: number; rating: number; text: string; at: string }[];
  me: {
    bought: boolean;
    own: boolean;
    parent: boolean;
    minor: boolean;
    asked: boolean;
    children: { id: string; name: string; bought: boolean }[];
    review: { rating: number; text: string; status: string } | null;
  } | null;
};
export type ProductBody = {
  kind: Kind;
  subject: string;
  title: string;
  description: string;
  priceCents: number;
  free: number;
  sections: { title: string; goal: string; exercises: number[] }[];
};

type Answer<R> =
  | { ok: true; data: R }
  // `issues` are the fields that the API refused
  | { ok: false; status: number; error: string; issues: string[] };
/** One request to the marketplace API. A refusal comes back as a sentence. */
export async function send<R = null>(
  method: string,
  path: string,
  body?: unknown,
): Promise<Answer<R>> {
  const r = await fetch(`/api${path}`, {
    method,
    ...(body !== undefined && {
      body: JSON.stringify(body),
      headers: { 'content-type': 'application/json' },
    }),
  }).catch(() => null);
  if (r?.ok) return { ok: true, data: (r.status === 204 ? null : await r.json()) as R };
  const e = (await r?.json().catch(() => null)) as {
    code?: string;
    errors?: { path: string[] }[] | { text?: true };
  } | null;
  return {
    ok: false,
    status: r?.status ?? 0,
    error: T.errors[e?.code ?? ''] ?? T.errors.generic,
    issues: Array.isArray(e?.errors)
      ? e.errors.map((i) => String(i.path[0]))
      : e?.errors?.text
        ? ['text']
        : [],
  };
}

let state: Promise<boolean> | undefined;
/** Whether the marketplace is open; false until known. Asked once per visit. */
export function useMarketOn() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    state ??= fetch('/api/market-state')
      .then(async (r) => r.ok && (await r.json()).on === true)
      .catch(() => ((state = undefined), false));
    void state.then(setOn);
  }, []);
  return on;
}

export const day = (d: string) =>
  new Date(d).toLocaleDateString('el-GR', { day: 'numeric', month: 'long', year: 'numeric' });
