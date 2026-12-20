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

  it('presigns path-style on S3_ENDPOINT with a fixed SigV4 vector, public url from S3_PUBLIC_URL', async () => {
    Object.assign(process.env, {
      S3_BUCKET: 'ex',
      S3_ENDPOINT: 'https://p.supabase.co/storage/v1/s3',
      S3_PUBLIC_URL: 'https://p.supabase.co/storage/v1/object/public/ex',
      S3_REGION: 'eu-west-1',
      AWS_ACCESS_KEY_ID: 'AKID',
      AWS_SECRET_ACCESS_KEY: 'SECRET',
    });
    try {
      const p = presignPut('a.png', new Date('2026-01-02T03:04:05Z'));
      expect(p.url.startsWith('https://p.supabase.co/storage/v1/s3/ex/a.png?')).toBe(true);
      expect(p.url).toContain('X-Amz-Credential=AKID%2F20260102%2Feu-west-1%2Fs3%2Faws4_request');
      expect(p.url).toContain(
        'X-Amz-Signature=d03f62e9a7e2e1889b068f60fdf78965dfc057e6edd5e957f8d84e9465f97918',
      );
      const r = await createMedia(db, ok);
      if (!r.ok) throw new Error('x');
      expect(r.value.url.startsWith(process.env.S3_PUBLIC_URL!)).toBe(true);
      expect(r.value.upload.url).toContain('/storage/v1/s3/ex/');
    } finally {
      for (const k of [
        'S3_BUCKET',
        'S3_ENDPOINT',
        'S3_PUBLIC_URL',
        'S3_REGION',
        'AWS_ACCESS_KEY_ID',
        'AWS_SECRET_ACCESS_KEY',
      ])
        delete process.env[k];
    }
  });

  it('throws when S3_ENDPOINT is set without S3_PUBLIC_URL', async () => {
    Object.assign(process.env, {
      S3_BUCKET: 'ex',
      S3_ENDPOINT: 'https://p.supabase.co/storage/v1/s3',
    });
    try {
      await expect(createMedia(db, ok)).rejects.toThrow('S3_PUBLIC_URL is required');
    } finally {
      delete process.env.S3_BUCKET;
      delete process.env.S3_ENDPOINT;
    }
  });
});
