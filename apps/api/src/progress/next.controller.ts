import {
  BadRequestException,
  Controller,
  Get,
  Headers as HeadersParam,
  Inject,
  NotFoundException,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { z } from 'zod';
import { DB } from '../db.module';
import type { Db } from '../db';
import type { Auth } from '../identity/auth';
import { AUTH } from '../identity/auth.token';
import { subjectSlugById } from '../curriculum/curriculum';
import { lastSubject } from '../practice/practice';
import { nextExercise } from './next';

const query = z.object({
  subject: z.coerce.number().int().positive().optional(), // left out: the subject practised last
  exclude: z.coerce.number().int().positive().optional(),
}); // curriculum subject id, as in /progress/dashboard

@Controller('progress')
export class NextController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  // GET /progress/next[?subject=<curriculum subject id>]: due review, else weakest objective; with no mastery data the first chapter's easiest exercise, else (no objective links) the easiest unsolved one with reason 'start'.
  @Get('next')
  async next(@Query() raw: unknown, @HeadersParam() headers: Record<string, string>) {
    const q = query.safeParse(raw);
    if (!q.success)
      throw new BadRequestException({
        message: 'Validation failed',
        errors: z.flattenError(q.error),
      });
    const session = await this.auth.api.getSession({ headers: new Headers(headers) });
    if (!session) throw new UnauthorizedException();
    const slug = q.data.subject
      ? await subjectSlugById(this.db, q.data.subject)
      : await lastSubject(this.db, session.user.id);
    if (!slug) throw new NotFoundException(q.data.subject ? 'Unknown subject' : 'No practice yet');
    const next = await nextExercise(this.db, session.user.id, slug, new Date(), q.data.exclude);
    if (!next) throw new NotFoundException('No exercise available');
    return { ...next, subject: slug };
  }
}
