import 'reflect-metadata';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../db';
import { createExercise, transitionExercise } from '../content/exercises';
import { PracticeController } from './practice.controller';

const body = {
  blocks: [
    { type: 'part', label: 'a', prompt: 'p', answerRef: 'a' },
    { type: 'part', label: 'b', prompt: 'p', answerRef: 'b' },
    { type: 'part', label: 'c', prompt: 'p', answerRef: 'c' },
  ],
  answers: {
    a: { kind: 'expression', expected: 'ZZEXPECTEDZZ' },
    b: { kind: 'mcq', options: ['x', 'y'], correct: 1 },
    c: { kind: 'fill_blank', blanks: [['SECRETWORD']] },
  },
};

describe('practice check', () => {
  let db: Db;
  let ctl: PracticeController;
  let eid: number;
  let grader: Server;
  let hang = false;
  let graderStatus = 200;
  let seenToken: string | string[] | undefined;
  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
    ctl = new PracticeController(db, {
      api: { getSession: async () => ({ user: { id: 'u1' } }) },
    } as never);
    const r = await createExercise(
      db,
      {
        slug: 'c1',
        title: 'T',
        subject: 'math',
        difficulty: 3,
        tags: [],
        objectiveIds: [],
        body,
        solution: { steps: [{ markdown: 's' }] },
      },
      'u1',
    );
    eid = (r as { value: { id: number } }).value.id;
    await transitionExercise(db, eid, { to: 'review' }, 'u1');
    await transitionExercise(db, eid, { to: 'published' }, 'u2');
    grader = createServer((req, res) => {
      seenToken = req.headers['x-grader-token'];
      if (hang) return; // never answers
      res.statusCode = graderStatus;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ equivalent: true }));
    });
    await new Promise<void>((ok) => grader.listen(0, '127.0.0.1', ok));
    process.env.MATH_GRADER_URL = `http://127.0.0.1:${(grader.address() as AddressInfo).port}`;
  });
  afterAll(() => {
    grader.closeAllConnections();
    grader.close();
  });

  it('returns per-sub-question correctness and never the expected answers', async () => {
    const right = await ctl.check(
      {
        exerciseId: eid,
        answers: {
          a: { type: 'math', latex: 'x' },
          b: { type: 'choices', selected: [1] },
          c: { type: 'fill_blank', blanks: [' secretword '] },
        },
      },
      {},
    );
    expect(right).toEqual({ results: { a: true, b: true, c: true } });
    const wrong = await ctl.check(
      {
        exerciseId: eid,
        answers: {
          b: { type: 'choices', selected: [0] },
          c: { type: 'fill_blank', blanks: ['nope'] },
        },
      },
      {},
    );
    expect(wrong).toEqual({ results: { b: false, c: false } });
    const out = JSON.stringify([right, wrong]);
    for (const s of ['ZZEXPECTEDZZ', 'SECRETWORD', 'correct', 'expected'])
      expect(out).not.toContain(s);
  });

  it('sends X-Grader-Token only when MATH_GRADER_TOKEN is set', async () => {
    await ctl.check({ exerciseId: eid, answers: { a: { type: 'math', latex: 'tok1' } } }, {});
    expect(seenToken).toBeUndefined();
    process.env.MATH_GRADER_TOKEN = 's3cret';
    try {
      await ctl.check({ exerciseId: eid, answers: { a: { type: 'math', latex: 'tok2' } } }, {});
      expect(seenToken).toBe('s3cret');
    } finally {
      delete process.env.MATH_GRADER_TOKEN;
    }
  });

  it('rejects unknown sub-question and unknown exercise', async () => {
    await expect(
      ctl.check({ exerciseId: eid, answers: { zz: { type: 'math', latex: 'x' } } }, {}),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      ctl.check({ exerciseId: 9999, answers: { a: { type: 'math', latex: 'x' } } }, {}),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('hanging grader gives retryable 503 within 1 s', async () => {
    hang = true;
    const t = Date.now();
    const err = await ctl
      .check({ exerciseId: eid, answers: { a: { type: 'math', latex: 'x' } } }, {})
      .catch((e) => e);
    expect(Date.now() - t).toBeLessThan(1000);
    expect(err.getStatus()).toBe(503);
    expect(err.getResponse()).toMatchObject({ retryable: true });
  });

  it('prototype keys are unknown sub-questions (400)', async () => {
    for (const k of ['toString', '__proto__', 'constructor', 'hasOwnProperty'])
      await expect(
        ctl.check(
          { exerciseId: eid, answers: JSON.parse(`{"${k}":{"type":"math","latex":"x"}}`) },
          {},
        ),
      ).rejects.toMatchObject({ status: 400 });
  });

  it('latex over 2000 chars is 400', async () => {
    await expect(
      ctl.check({ exerciseId: eid, answers: { a: { type: 'math', latex: 'x'.repeat(2001) } } }, {}),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('grader 4xx is 400, grader 5xx and connection error are retryable 503', async () => {
    hang = false;
    graderStatus = 422;
    await expect(
      ctl.check({ exerciseId: eid, answers: { a: { type: 'math', latex: 'x' } } }, {}),
    ).rejects.toMatchObject({ status: 400 });
    graderStatus = 500;
    await expect(
      ctl.check({ exerciseId: eid, answers: { a: { type: 'math', latex: 'x' } } }, {}),
    ).rejects.toMatchObject({ status: 503 });
    graderStatus = 200;
    const url = process.env.MATH_GRADER_URL;
    process.env.MATH_GRADER_URL = 'http://127.0.0.1:1';
    const err = await ctl
      .check({ exerciseId: eid, answers: { a: { type: 'math', latex: 'x' } } }, {})
      .catch((e) => e);
    process.env.MATH_GRADER_URL = url;
    expect(err.getStatus()).toBe(503);
    expect(err.getResponse()).toMatchObject({ retryable: true });
  });

  it('successful check route is HTTP 200', () => {
    expect(Reflect.getMetadata('__httpCode__', PracticeController.prototype.check)).toBe(200);
  });
});
