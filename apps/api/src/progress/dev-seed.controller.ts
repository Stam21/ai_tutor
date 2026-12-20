import {
  BadRequestException,
  Body,
  Controller,
  Headers as HeadersParam,
  Inject,
  NotFoundException,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { DB } from '../db.module';
import type { Db } from '../db';
import type { Auth } from '../identity/auth';
import { AUTH } from '../identity/auth.token';
import { subjectTree } from '../curriculum/curriculum';
import { learningObjective } from '../curriculum/schema';
import { dailyActivity, mastery, xpLedger } from './schema';

const body = z.object({
  subject: z.number().int().positive(),
  chapterIndex: z.number().int().min(0).default(0),
});

// Dev only (never registered in production): resets the signed-in user's progress, then gives one chapter of the subject
// 20 attempts (12 correct) on its first objective, plus today's activity and some XP. Lets the dashboard e2e see real numbers.
@Controller('dev')
export class DevProgressSeedController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  @Post('progress-seed')
  async seed(@Body() raw: unknown, @HeadersParam() headers: Record<string, string>) {
    const session = await this.auth.api.getSession({ headers: new Headers(headers) });
    if (!session) throw new UnauthorizedException();
    const p = body.safeParse(raw);
    if (!p.success) throw new BadRequestException(p.error.issues);
    const userId = session.user.id;
    const tree = await subjectTree(this.db, p.data.subject);
    const ch = tree?.books.flatMap((b) => b.chapters)[p.data.chapterIndex];
    const topic = ch?.sections[0]?.topics[0];
    if (!ch || !topic) throw new NotFoundException();
    // The dev curriculum seed has topics but no objectives: add one (idempotent) to hang the attempts on.
    const description = `Στόχος: ${topic.title}`;
    const existing = await this.db
      .select()
      .from(learningObjective)
      .where(
        and(
          eq(learningObjective.topicId, topic.id),
          eq(learningObjective.description, description),
        ),
      );
    const objectiveId =
      existing[0]?.id ??
      (
        await this.db
          .insert(learningObjective)
          .values({ topicId: topic.id, description })
          .returning()
      )[0].id;
    await this.db.delete(mastery).where(eq(mastery.userId, userId));
    await this.db.delete(dailyActivity).where(eq(dailyActivity.userId, userId));
    await this.db.delete(xpLedger).where(eq(xpLedger.userId, userId));
    await this.db
      .insert(mastery)
      .values({ userId, objectiveId, pKnown: 0.35, attempts: 20, correct: 12 });
    await this.db.insert(dailyActivity).values({
      userId,
      day: new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Athens' }).format(new Date()),
      ms: 135 * 60_000,
      attempts: 20,
    });
    await this.db.insert(xpLedger).values({ userId, eventId: `dev-seed:${userId}`, xp: 120 });
    return { ok: true, chapterId: ch.id };
  }
}

export const devProgressControllers = (env = process.env.NODE_ENV) =>
  env === 'production' ? [] : [DevProgressSeedController];
