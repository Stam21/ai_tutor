import { BadRequestException, Body, Controller, Inject, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { serializeSignedCookie } from 'better-call';
import { eq, inArray } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { DB } from '../db.module';
import type { Db } from '../db';
import type { Auth } from '../identity/auth';
import { AUTH } from '../identity/auth.token';
import { exercise, exerciseObjective, exerciseVersion } from '../content/schema';
import { learningObjective, subject, topic, section, chapter, book } from '../curriculum/schema';
import { attempt } from '../practice/schema';
import { mastery } from './schema';

const body = z.object({ kind: z.enum(['weak', 'review']) });
export const FIXTURE_OBJECTIVE = 'E2E: Παράγωγος πολυωνύμου';
const LINKED = ['dev-numeric', 'dev-true-false'];

// Dev/e2e only: creates a brand-new student with a session cookie and seeds either a weak objective (mastery 0.2) or a
// wrong attempt two days ago (a due review) on the dev math exercises. Never registered in production (see below).
@Controller('dev')
export class PracticeFixtureController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  @Post('practice-fixture')
  async seed(@Res({ passthrough: true }) res: Response, @Body() raw?: unknown) {
    const parsed = body.safeParse(raw);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues);
    const db = this.db;
    const ctx = await this.auth.$context;
    const u = await ctx.internalAdapter.createUser(
      {
        name: 'E2E',
        email: `e2e-${randomUUID()}@example.com`,
        emailVerified: true,
        birthDate: new Date('2008-01-01'),
        schoolType: 'GEL',
        schoolClass: 'A',
        consentStatus: 'not_required',
      } as never,
      undefined as never,
    );

    const [math] = await db
      .select({ id: subject.id })
      .from(subject)
      .where(eq(subject.slug, 'math'));
    const [tp] = await db
      .select({ id: topic.id })
      .from(topic)
      .innerJoin(section, eq(topic.sectionId, section.id))
      .innerJoin(chapter, eq(section.chapterId, chapter.id))
      .innerJoin(book, eq(chapter.bookId, book.id))
      .where(eq(book.subjectId, math.id))
      .limit(1);
    let [obj] = await db
      .select()
      .from(learningObjective)
      .where(eq(learningObjective.description, FIXTURE_OBJECTIVE));
    if (!obj)
      [obj] = await db
        .insert(learningObjective)
        .values({ topicId: tp.id, description: FIXTURE_OBJECTIVE })
        .returning();
    const exs = await db.select().from(exercise).where(inArray(exercise.slug, LINKED));
    await db
      .insert(exerciseObjective)
      .values(exs.map((e) => ({ exerciseId: e.id, objectiveId: obj.id })))
      .onConflictDoNothing();

    if (parsed.data.kind === 'weak') {
      await db.insert(mastery).values({ userId: u.id, objectiveId: obj.id, pKnown: 0.2 });
    } else {
      const [v] = await db
        .select()
        .from(exerciseVersion)
        .where(
          eq(exerciseVersion.id, exs.find((e) => e.slug === 'dev-numeric')!.currentVersionId!),
        );
      await db.insert(attempt).values({
        userId: u.id,
        exerciseVersionId: v.id,
        idempotencyKey: randomUUID(),
        answer: {},
        correct: false,
        timeSpentMs: 1000,
        createdAt: new Date(Date.now() - 2 * 86_400_000),
      });
    }

    const session = await ctx.internalAdapter.createSession(u.id);
    const { name, attributes } = ctx.authCookies.sessionToken;
    res.append(
      'set-cookie',
      await serializeSignedCookie(name, session.token, ctx.secret, {
        ...attributes,
        maxAge: ctx.sessionConfig.expiresIn,
      }),
    );
    return { ok: true, objective: FIXTURE_OBJECTIVE };
  }
}

export const practiceFixtureControllers = (env = process.env.NODE_ENV) =>
  env === 'production' ? [] : [PracticeFixtureController];
