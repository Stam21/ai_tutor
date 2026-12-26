import 'reflect-metadata';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HealthController } from './health.controller';
import { DB } from './db.module';
import { createDb } from './db';
import { createExercise, transitionExercise } from './content/exercises';
import { seedCurriculum } from './curriculum/seed';
import { seedDevContent } from './content/seed';
import { createAuth } from './identity/auth';
import { AUTH } from './identity/auth.token';
import { seedTestUser } from './identity/dev-user';
import { ConsentController } from './identity/consent.controller';
import { ProfileController } from './identity/profile.controller';
import { DevController } from './identity/dev.controller';
import { PublicContentController } from './content/public.controller';
import { ExercisesController, ImportController } from './content/exercises.controller';
import { MediaController, MediaServeController } from './content/media.controller';
import { ClickhouseRelay } from './events/clickhouse-relay';
import { PracticeController } from './practice/practice.controller';

// Same controllers as the real modules, with in-memory PGlite and a stub grader.
@Module({
  controllers: [
    HealthController,
    ConsentController,
    ProfileController,
    DevController,
    PublicContentController,
    ExercisesController,
    ImportController,
    MediaController,
    MediaServeController,
    PracticeController,
  ],
  providers: [
    ClickhouseRelay,
    {
      provide: DB,
      useFactory: async () => {
        const db = await createDb({ url: '', pgliteDir: 'memory://' });
        await seedCurriculum(db);
        await seedDevContent(db);
        return db;
      },
    },
    {
      provide: AUTH,
      inject: [DB],
      useFactory: async (db: never) => {
        const a = createAuth(db);
        await seedTestUser(a);
        return a;
      },
    },
  ],
})
class TestModule {}

const SECRETS = ['ZZEXPECTEDZZ', 'SECRETWORD'];
const exBody = {
  blocks: [
    { type: 'part', label: 'a', prompt: 'p', answerRef: 'a' },
    { type: 'part', label: 'b', prompt: 'p', answerRef: 'b' },
    { type: 'part', label: 'c', prompt: 'p', answerRef: 'c' },
  ],
  answers: {
    a: { kind: 'expression', expected: SECRETS[0] },
    b: { kind: 'mcq', options: ['x', 'y'], correct: 1 },
    c: { kind: 'fill_blank', blanks: [[SECRETS[1]]] },
  },
};

describe('API contract', () => {
  let app: NestExpressApplication;
  let base: string;
  let grader: Server;
  let author = '';
  let student = '';
  const covered = new Set<string>();

  const call = async (
    method: string,
    route: string,
    o: { cookie?: string; json?: unknown; raw?: BodyInit; type?: string } = {},
  ) => {
    const res = await fetch(base + route, {
      method,
      headers: {
        ...(o.cookie ? { cookie: o.cookie } : {}),
        ...(o.json !== undefined
          ? { 'content-type': 'application/json' }
          : o.type
            ? { 'content-type': o.type }
            : {}),
      },
      body: o.json !== undefined ? JSON.stringify(o.json) : o.raw,
    });
    const text = await res.text();
    let body: unknown = text;
    try {
      body = JSON.parse(text);
    } catch {
      /* not json */
    }
    return { status: res.status, body, text, res };
  };
  // `key` is the route pattern recorded for coverage; `route` the concrete URL.
  const hit = (method: string, key: string, route: string, o?: Parameters<typeof call>[2]) =>
    call(method, route, o).then((r) => {
      covered.add(`${method} ${key}`);
      return r;
    });

  beforeAll(async () => {
    process.env.BETTER_AUTH_SECRET = 'test-secret-test-secret-test-secret';
    process.env.MEDIA_DIR = mkdtempSync(path.join(os.tmpdir(), 'contract-media-'));
    grader = createServer((_q, r) => {
      r.setHeader('content-type', 'application/json');
      r.end(JSON.stringify({ equivalent: true }));
    });
    await new Promise<void>((ok) => grader.listen(0, '127.0.0.1', ok));
    process.env.MATH_GRADER_URL = `http://127.0.0.1:${(grader.address() as AddressInfo).port}`;
    app = await NestFactory.create<NestExpressApplication>(TestModule, { logger: false });
    app.setGlobalPrefix('api');
    await app.listen(0, '127.0.0.1');
    base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api`;
    const auth = app.get(AUTH) as ReturnType<typeof createAuth>;
    const s = await auth.api.signInEmail({
      body: { email: 'test@example.com', password: 'test' },
      returnHeaders: true,
    });
    student = s.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; ');
    const d = await call('POST', '/dev/sign-in');
    author = d.res.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; ');
  });
  afterAll(async () => {
    grader.closeAllConnections();
    grader.close();
    await app.close();
  });

  it('public endpoints', async () => {
    expect((await hit('GET', '/health', '/health')).status).toBe(200);
    expect((await hit('GET', '/subjects', '/subjects')).status).toBe(200);
    expect((await hit('GET', '/subjects/:id/tree', '/subjects/1/tree')).status).toBe(200);
    expect((await call('GET', '/subjects/9999/tree')).status).toBe(404);
    expect((await call('GET', '/subjects/x/tree')).status).toBe(400);
    expect((await hit('GET', '/exercises', '/exercises')).status).toBe(200);
    expect((await hit('GET', '/search', '/search?q=x')).status).toBe(200);
    expect((await call('GET', '/search')).status).toBe(400);
    expect((await call('GET', '/exercises?limit=abc')).status).toBe(400);
    expect((await call('GET', '/exercises?unsolved=true')).status).toBe(401);
    expect((await call('GET', '/exercises?unsolved=true', { cookie: student })).status).toBe(200);
    expect((await hit('GET', '/exercises/:id', '/exercises/1')).status).toBe(200);
    expect((await call('GET', '/exercises/9999')).status).toBe(404);
    expect((await hit('GET', '/media/:file', '/media/nope.png')).status).toBe(404);
  });

  it('identity endpoints', async () => {
    expect((await hit('POST', '/profile/complete', '/profile/complete', { json: {} })).status).toBe(
      401,
    );
    expect((await call('POST', '/profile/complete', { cookie: student, json: {} })).status).toBe(
      400,
    );
    expect((await hit('POST', '/consent/resend', '/consent/resend')).status).toBe(401);
    expect((await call('POST', '/consent/resend', { cookie: student })).status).toBe(400);
    expect(
      (await hit('POST', '/consent/confirm', '/consent/confirm', { json: { token: 'bad' } }))
        .status,
    ).toBe(400);
    expect((await hit('POST', '/dev/sign-in', '/dev/sign-in')).status).toBe(201);
  });

  let eid = 0;
  it('CMS endpoints: 401 anon, 403 student, success as author', async () => {
    for (const [m, r] of [
      ['GET', '/cms/exercises'],
      ['POST', '/cms/exercises'],
      ['POST', '/cms/media'],
      ['POST', '/cms/import?format=tex&subject=x'],
    ] as const) {
      expect((await call(m, r, m === 'POST' ? { json: {} } : {})).status).toBe(401);
      expect(
        (await call(m, r, { cookie: student, ...(m === 'POST' ? { json: {} } : {}) })).status,
      ).toBe(403);
    }
    const created = await hit('POST', '/cms/exercises', '/cms/exercises', {
      cookie: author,
      json: {
        slug: 'c1',
        title: 'T',
        subject: 'math',
        difficulty: 3,
        tags: [],
        objectiveIds: [],
        body: exBody,
        solution: { steps: [{ markdown: 's' }] },
      },
    });
    expect(created.status).toBe(201);
    eid = (created.body as { id: number }).id;
    expect((await call('POST', '/cms/exercises', { cookie: author, json: {} })).status).toBe(400);
    expect((await hit('GET', '/cms/exercises', '/cms/exercises', { cookie: author })).status).toBe(
      200,
    );
    expect(
      (await hit('GET', '/cms/exercises/:id', `/cms/exercises/${eid}`, { cookie: author })).status,
    ).toBe(200);
    expect((await call('GET', '/cms/exercises/9999', { cookie: author })).status).toBe(404);
    expect(
      (
        await hit('PATCH', '/cms/exercises/:id', `/cms/exercises/${eid}`, {
          cookie: author,
          json: { title: 'T2' },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await hit('POST', '/cms/exercises/:id/transition', `/cms/exercises/${eid}/transition`, {
          cookie: author,
          json: { to: 'published' },
        })
      ).status,
    ).toBe(409);
    const v = (await call('GET', `/cms/exercises/${eid}`, { cookie: author })).body as {
      versions?: { id: number }[];
      version?: { id: number };
    };
    const vid = v.versions?.[0]?.id ?? v.version?.id ?? 1;
    expect(
      (
        await hit(
          'POST',
          '/cms/exercises/:id/versions/:versionId/comments',
          `/cms/exercises/${eid}/versions/${vid}/comments`,
          { cookie: author, json: { body: 'ok' } },
        )
      ).status,
    ).toBeLessThan(500);
    expect(
      (
        await hit(
          'GET',
          '/cms/exercises/:id/versions/:versionId/comments',
          `/cms/exercises/${eid}/versions/${vid}/comments`,
          { cookie: author },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await hit('POST', '/cms/import', '/cms/import?format=tex&subject=x', {
          cookie: author,
          raw: readFileSync(path.join(__dirname, 'content/fixtures/two-exercises.tex')),
          type: 'application/octet-stream',
        })
      ).status,
    ).toBeLessThan(500);
    const m = await hit('POST', '/cms/media', '/cms/media', {
      cookie: author,
      json: { mimeType: 'image/png', size: 3, alt: 'Γράφημα', width: 1, height: 1 },
    });
    expect(m.status).toBe(201);
    expect((await call('POST', '/cms/media', { cookie: author, json: {} })).status).toBe(400);
    const mid = (m.body as { id: string }).id;
    expect(
      (
        await hit('PUT', '/cms/media/:id/file', `/cms/media/${mid}/file`, {
          cookie: author,
          raw: 'abc',
          type: 'image/png',
        })
      ).status,
    ).toBe(200);
    expect(
      (await call('PUT', `/cms/media/nope/file`, { cookie: author, raw: 'abc', type: 'image/png' }))
        .status,
    ).toBe(404);
    // second dev author approves; the creator gets 403
    const c2 = await call('POST', '/cms/exercises', {
      cookie: author,
      json: {
        slug: 'c2',
        title: 'T',
        subject: 'math',
        difficulty: 3,
        tags: [],
        objectiveIds: [],
        body: exBody,
        solution: { steps: [{ markdown: 's' }] },
      },
    });
    const rid = (c2.body as { id: number }).id;
    const rv = await call('POST', '/dev/sign-in', { json: { user: 'reviewer' } });
    expect(rv.status).toBe(201);
    const reviewer = rv.res.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; ');
    expect((await call('POST', '/dev/sign-in', { json: { user: 'nope' } })).status).toBe(400);
    expect(
      (
        await call('POST', `/cms/exercises/${rid}/transition`, {
          cookie: author,
          json: { to: 'review' },
        })
      ).status,
    ).toBeLessThan(300);
    expect(
      (
        await call('POST', `/cms/exercises/${rid}/transition`, {
          cookie: author,
          json: { to: 'published' },
        })
      ).status,
    ).toBe(403);
    expect((await call('GET', `/cms/exercises/${rid}`, { cookie: reviewer })).status).toBe(200);
    expect(
      (
        await call('POST', `/cms/exercises/${rid}/transition`, {
          cookie: reviewer,
          json: { to: 'published' },
        })
      ).status,
    ).toBeLessThan(300);
    expect(readdirSync(process.env.MEDIA_DIR!).length).toBe(1);
  });

  it('practice endpoints and no answer leaks', async () => {
    // publish an exercise with secret answers (two other users approve), then read it through every public route
    const db = app.get(DB);
    const r = await createExercise(
      db,
      {
        slug: 'leak',
        title: 'T',
        subject: 'math',
        difficulty: 3,
        tags: [],
        objectiveIds: [],
        body: exBody,
        solution: { steps: [{ markdown: 's' }] },
      },
      'u1',
    );
    const pubId = (r as { value: { id: number } }).value.id;
    await transitionExercise(db, pubId, { to: 'review' }, 'u1');
    await transitionExercise(db, pubId, { to: 'published' }, 'u2');
    const outs = [
      (await call('GET', '/exercises')).text,
      (await call('GET', `/exercises/${pubId}`)).text,
    ];
    expect(outs[1]).toContain('"title":"T"');
    expect((await hit('POST', '/practice/sessions', '/practice/sessions')).status).toBe(401);
    const s = await call('POST', '/practice/sessions', { cookie: student });
    expect(s.status).toBe(201);
    expect(
      (await hit('POST', '/practice/attempts', '/practice/attempts', { json: {} })).status,
    ).toBe(401);
    expect((await call('POST', '/practice/attempts', { cookie: student, json: {} })).status).toBe(
      400,
    );
    expect((await hit('POST', '/practice/check', '/practice/check', { json: {} })).status).toBe(
      401,
    );
    expect((await call('POST', '/practice/check', { cookie: student, json: {} })).status).toBe(400);
    expect(
      (
        await call('POST', '/practice/check', {
          cookie: student,
          json: { exerciseId: 9999, answers: { a: { type: 'math', latex: 'x' } } },
        })
      ).status,
    ).toBe(404);
    const bad = await call('POST', '/practice/check', {
      cookie: student,
      json: { exerciseId: pubId, answers: { zz: { type: 'math', latex: 'x' } } },
    });
    expect(bad.status).toBe(400);
    const ck = await call('POST', '/practice/check', {
      cookie: student,
      json: {
        exerciseId: pubId,
        answers: {
          a: { type: 'math', latex: 'x' },
          c: { type: 'fill_blank', blanks: [SECRETS[1]] },
        },
      },
    });
    expect(ck.status).toBe(200);
    expect(ck.body).toEqual({ results: { a: true, c: true } });
    expect((await hit('POST', '/practice/reveal', '/practice/reveal', { json: {} })).status).toBe(
      401,
    );
    expect((await call('POST', '/practice/reveal', { cookie: student, json: {} })).status).toBe(
      400,
    );
    const sc = { cookie: student };
    expect((await hit('GET', '/practice/bookmarks', '/practice/bookmarks')).status).toBe(401);
    expect(
      (await hit('POST', '/practice/bookmarks', '/practice/bookmarks', { json: {} })).status,
    ).toBe(401);
    expect(
      (await hit('DELETE', '/practice/bookmarks/:exerciseId', '/practice/bookmarks/1')).status,
    ).toBe(401);
    expect((await hit('GET', '/practice/notes/:exerciseId', '/practice/notes/1')).status).toBe(401);
    expect(
      (
        await hit('PUT', '/practice/notes/:exerciseId', '/practice/notes/1', {
          json: { body: 'x' },
        })
      ).status,
    ).toBe(401);
    expect((await hit('GET', '/practice/mistakes', '/practice/mistakes')).status).toBe(401);
    expect((await hit('GET', '/practice/solved', '/practice/solved')).status).toBe(401);
    expect(
      (await call('POST', '/practice/bookmarks', { ...sc, json: { exerciseId: pubId } })).status,
    ).toBe(204);
    expect((await call('GET', '/practice/bookmarks', sc)).body).toEqual({ exerciseIds: [pubId] });
    expect(
      (await call('PUT', `/practice/notes/${pubId}`, { ...sc, json: { body: 'x'.repeat(2001) } }))
        .status,
    ).toBe(400);
    expect(
      (await call('PUT', `/practice/notes/${pubId}`, { ...sc, json: { body: 'hi' } })).status,
    ).toBe(200);
    expect((await call('GET', `/practice/notes/${pubId}`, sc)).body).toMatchObject({ body: 'hi' });
    expect((await call('GET', '/practice/mistakes', sc)).body).toEqual({ exerciseIds: [] });
    expect((await call('GET', '/practice/solved', sc)).body).toEqual({ exerciseIds: [] });
    expect((await hit('GET', '/practice/reviews/due', '/practice/reviews/due')).status).toBe(401);
    expect((await call('GET', '/practice/reviews/due', sc)).body).toEqual({ reviews: [] });
    expect((await call('DELETE', `/practice/bookmarks/${pubId}`, sc)).status).toBe(204);
    outs.push(bad.text, ck.text);
    for (const t of outs) for (const sct of SECRETS) expect(t).not.toContain(sct);
  });

  it('every controller route was exercised', () => {
    const src = [
      'health.controller.ts',
      'identity/consent.controller.ts',
      'identity/profile.controller.ts',
      'identity/dev.controller.ts',
      'content/public.controller.ts',
      'content/exercises.controller.ts',
      'content/media.controller.ts',
      'practice/practice.controller.ts',
    ]
      .map((f) => readFileSync(path.join(__dirname, f), 'utf8'))
      .join('\n');
    const n = (
      src.match(
        /@(Get|Post|Put|Patch|Delete)\(|@(Get|Post|Put|Patch|Delete) async|@(Get|Post|Put|Patch|Delete) \w/g,
      ) ?? []
    ).length;
    expect(covered.size).toBe(n);
  });
});
