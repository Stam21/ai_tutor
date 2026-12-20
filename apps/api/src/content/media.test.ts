import { mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../db';
import { createMedia, presignPut, storeLocal } from './media';

const ok = { mimeType: 'image/png', size: 10, alt: 'Γράφημα', width: 4, height: 3 };

describe('media', () => {
  let db: Db;
  beforeAll(async () => {
    process.env.MEDIA_DIR = mkdtempSync(path.join(os.tmpdir(), 'media-'));
    db = await createDb({ url: '', pgliteDir: 'memory://' });
  });

  it('rejects missing alt, disallowed mime, oversize', async () => {
    expect((await createMedia(db, { ...ok, alt: undefined })).ok).toBe(false);
    expect((await createMedia(db, { ...ok, alt: '  ' })).ok).toBe(false);
    expect((await createMedia(db, { ...ok, mimeType: 'image/gif' })).ok).toBe(false);
    expect((await createMedia(db, { ...ok, size: 1e9 })).ok).toBe(false);
  });

  it('local driver stores the file, checking mime first', async () => {
    const r = await createMedia(db, ok);
    if (!r.ok) throw new Error('x');
    expect(r.value.upload.url).toContain(r.value.id);
    expect((await storeLocal(db, r.value.id, 'image/jpeg', Buffer.from('a'))).ok).toBe(false);
    expect((await storeLocal(db, r.value.id, 'image/png', Buffer.from('abc'))).ok).toBe(true);
    expect(readFileSync(path.join(process.env.MEDIA_DIR!, `${r.value.id}.png`)).toString()).toBe(
      'abc',
    );
  });

  it('presigns for S3 when bucket is set', async () => {
    process.env.S3_BUCKET = 'b';
    const r = await createMedia(db, ok);
    delete process.env.S3_BUCKET;
    if (!r.ok) throw new Error('x');
    expect(r.value.upload.url).toMatch(/^https:\/\/b\.s3\..*X-Amz-Signature=[0-9a-f]{64}$/);
    expect(presignPut('k').host).toContain('s3');
  });
});
