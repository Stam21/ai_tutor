import { eq } from 'drizzle-orm';
import type { Db } from '../db';
import { createMedia, storeLocal } from '../content/media';
import { media } from '../content/schema';

export const MAX_IMAGE = 2 * 1024 * 1024;

/**
 * A JPEG without what cameras add: place, time, phone model, thumbnails. Null when it is not a JPEG.
 * The browser has already redrawn the picture; this is for clients that did not.
 */
export function stripJpeg(b: Buffer): Buffer | null {
  if (b.length < 4 || b.readUInt16BE(0) !== 0xffd8) return null;
  const keep = [b.subarray(0, 2)];
  for (let i = 2; i + 4 <= b.length;) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    const end = i + 2 + b.readUInt16BE(i + 2);
    if (marker === 0xda) return Buffer.concat([...keep, b.subarray(i)]); // the picture itself
    if (end > b.length) return null;
    // APP1-APP13, APP15 and comments; APP0 (JFIF) and APP14 (colours) are needed
    const extra = (marker >= 0xe1 && marker <= 0xef && marker !== 0xee) || marker === 0xfe;
    if (!extra) keep.push(b.subarray(i, end));
    i = end;
  }
  return null;
}

/** Width and height from the frame header. */
export function jpegSize(b: Buffer): { width: number; height: number } | null {
  for (let i = 2; i + 9 <= b.length; i += 2 + b.readUInt16BE(i + 2)) {
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m))
      return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    if (m === 0xda) return null;
  }
  return null;
}

/** Goes through the API, never straight to storage, so that nothing with a location in it is ever kept. */
export async function storeImage(db: Db, raw: Buffer) {
  const data = raw.length <= MAX_IMAGE ? stripJpeg(raw) : null;
  const size = data && jpegSize(data);
  if (!data || !size?.width || !size.height) return null;
  const m = await createMedia(db, {
    ...{ mimeType: 'image/jpeg', size: data.length, alt: 'Εικόνα μέλους' },
    ...size,
  });
  if (!m.ok) return null;
  if (process.env.S3_BUCKET) {
    const r = await fetch(m.value.upload.url, { method: 'PUT', body: new Uint8Array(data) });
    if (!r.ok) throw new Error(`storage answered ${r.status}`);
  } else {
    const s = await storeLocal(db, m.value.id, 'image/jpeg', data);
    if (!s.ok) return null;
  }
  return { id: m.value.id };
}

export async function mediaUrl(db: Db, id: string): Promise<string | null> {
  const [m] = await db
    .select({ url: media.url, type: media.mimeType })
    .from(media)
    .where(eq(media.id, id));
  return m?.type === 'image/jpeg' ? m.url : null;
}
