import type { MetadataRoute } from 'next';
import { api, subjects, type Card } from '../lib/lysari';
import type { ProductCard } from '../lib/market';

export const dynamic = 'force-dynamic';

const PAGE = 50; // the most the API gives at once

/** The public pages: the exercises of the API's public list, so battle questions and drafts are never in it. */
// shortcut: one file and one request per 50 exercises, split it with generateSitemaps before 50,000 pages.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const paths = ['/', '/lysari', '/monomaxies', '/apodrasi', '/voitheia'];
  for (const s of await subjects()) paths.push(`/lysari/${s.slug}`, `/lysari/${s.slug}/tree`);
  for (let offset = 0, total = 1; offset < total; offset += PAGE) {
    const r = await api<{ items: Card[]; total: number }>(
      `/exercises?limit=${PAGE}&offset=${offset}`,
    );
    total = r.total;
    paths.push(...r.items.map((x) => `/lysari/askisi/${x.id}`));
  }
  if ((await api<{ on: boolean }>('/market-state')).on) {
    const products = await api<ProductCard[]>('/market/products');
    paths.push(
      '/agora',
      '/didasko',
      ...products.map((p) => `/agora/${p.id}`),
      ...new Set(products.map((p) => `/agora/kathigitis/${p.teacher.id}`)),
    );
  }
  const web = process.env.WEB_URL ?? 'http://localhost:3000';
  return paths.map((p) => ({ url: new URL(p, web).href }));
}
