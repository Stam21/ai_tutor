import { createHash, createHmac, randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db';
import { media } from './schema';

export const MAX_BYTES = 5 * 1024 * 1024;
export const EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
};
export const MIME_BY_EXT = Object.fromEntries(Object.entries(EXT).map(([m, e]) => [e, m]));

export const mediaInput = z.object({
  mimeType: z.enum(Object.keys(EXT) as [string, ...string[]]),
  size: z.number().int().positive().max(MAX_BYTES),
  alt: z.string().trim().min(1), // Greek alt text is mandatory (accessibility)
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});

// shortcut: local-disk driver for dev only (no CDN, not shared between instances), set S3_BUCKET in production (AWS virtual-host style, or path-style on S3_ENDPOINT for Supabase Storage).
export const localDir = () => process.env.MEDIA_DIR ?? path.join(process.cwd(), '.media');

const s3Region = () => process.env.S3_REGION ?? process.env.AWS_REGION ?? 'eu-central-1';

// Minimal SigV4 query-presigned PUT (or DELETE) so no AWS SDK dependency; credentials come from the environment only.
export function presignPut(key: string, now = new Date(), method = 'PUT') {
  const bucket = process.env.S3_BUCKET!;
  const region = s3Region();
  const ak = process.env.AWS_ACCESS_KEY_ID ?? '';
  const sk = process.env.AWS_SECRET_ACCESS_KEY ?? '';
  // S3_ENDPOINT => path-style (/<endpoint path>/<bucket>/<key>) on the endpoint host, else AWS virtual-host.
  const ep = process.env.S3_ENDPOINT ? new URL(process.env.S3_ENDPOINT) : null;
  const host = ep ? ep.host : `${bucket}.s3.${region}.amazonaws.com`;
  const uri = ep ? `${ep.pathname.replace(/\/$/, '')}/${bucket}/${key}` : `/${key}`;
  const amz = now.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const day = amz.slice(0, 8);
  const scope = `${day}/${region}/s3/aws4_request`;
  const enc = (s: string) => encodeURIComponent(s);
  const q = Object.entries({
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${ak}/${scope}`,
    'X-Amz-Date': amz,
    'X-Amz-Expires': '600',
    'X-Amz-SignedHeaders': 'host',
  })
    .map(([k, v]) => `${enc(k)}=${enc(v)}`)
    .join('&');
  const canonical = [method, uri, q, `host:${host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const toSign = [
    'AWS4-HMAC-SHA256',
    amz,
    scope,
    createHash('sha256').update(canonical).digest('hex'),
  ].join('\n');
  const h = (k: Buffer | string, d: string) => createHmac('sha256', k).update(d).digest();
  const sig = createHmac('sha256', h(h(h(h('AWS4' + sk, day), region), 's3'), 'aws4_request'))
    .update(toSign)
    .digest('hex');
  return { host, url: `https://${host}${uri}?${q}&X-Amz-Signature=${sig}` };
}

export async function createMedia(db: Db, raw: unknown) {
  const p = mediaInput.safeParse(raw);
  if (!p.success) return { ok: false as const, error: z.flattenError(p.error) };
  const d = p.data;
  const id = randomUUID();
  const file = `${id}.${EXT[d.mimeType]}`;
  const s3 = !!process.env.S3_BUCKET;
  const publicUrl = process.env.S3_PUBLIC_URL?.replace(/\/$/, '');
  if (s3 && process.env.S3_ENDPOINT && !publicUrl)
    throw new Error('S3_PUBLIC_URL is required when S3_ENDPOINT is set');
  const url = s3
    ? publicUrl
      ? `${publicUrl}/${file}`
      : `https://${process.env.S3_BUCKET}.s3.${s3Region()}.amazonaws.com/${file}`
    : `/api/media/${file}`;
  await db
    .insert(media)
    .values({ id, url, mimeType: d.mimeType, alt: d.alt, width: d.width, height: d.height });
  const upload = s3
    ? { method: 'PUT', url: presignPut(file).url, headers: {} }
    : { method: 'PUT', url: `/api/cms/media/${id}/file`, headers: { 'Content-Type': d.mimeType } };
  return { ok: true as const, value: { id, url, upload } };
}

export type StoreResult = { ok: true } | { ok: false; status: 404 | 400; error: string };

// Mime and size are checked against the registered record before anything touches disk.
export async function storeLocal(
  db: Db,
  id: string,
  contentType: string | undefined,
  data: Buffer,
): Promise<StoreResult> {
  const [row] = await db.select().from(media).where(eq(media.id, id));
  if (!row) return { ok: false, status: 404, error: 'unknown media' };
  if (contentType?.split(';')[0] !== row.mimeType)
    return { ok: false, status: 400, error: 'mime mismatch' };
  if (data.length === 0 || data.length > MAX_BYTES)
    return { ok: false, status: 400, error: 'bad size' };
  await mkdir(localDir(), { recursive: true });
  await writeFile(path.join(localDir(), `${id}.${EXT[row.mimeType]}`), data);
  return { ok: true };
}

/** Removes a stored file and its record, by address. */
export async function deleteMedia(db: Db, url: string) {
  const [row] = await db.select().from(media).where(eq(media.url, url));
  if (!row) return;
  const file = `${row.id}.${EXT[row.mimeType]}`;
  if (process.env.S3_BUCKET) {
    const r = await fetch(presignPut(file, new Date(), 'DELETE').url, { method: 'DELETE' });
    if (!r.ok && r.status !== 404) throw new Error(`storage answered ${r.status}`); // the erasure is retried
  } else await rm(path.join(localDir(), file), { force: true });
  await db.delete(media).where(eq(media.id, row.id));
}
