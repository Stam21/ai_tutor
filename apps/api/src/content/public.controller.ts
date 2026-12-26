import {
  BadRequestException,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Headers as HeadersParam,
  Param,
  ParseIntPipe,
  Query,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { DB } from '../db.module';
import type { Db } from '../db';
import type { Auth } from '../identity/auth';
import { AUTH } from '../identity/auth.token';
import { maySee, solvedVersionIds } from '../practice/practice';
import {
  currentSyllabusObjectiveIds,
  objectiveIdsForChapter,
  objectiveIdsForSection,
  subjectTree,
} from '../curriculum/curriculum';
import { subject } from '../curriculum/schema';
import { getPublished, listPublished, publicQuery, searchPublished, searchQuery } from './public';

// shortcut: no paid tier exists yet, so all published content is "free" and cacheable; gate it before adding paid content.
const pub = (res: Response, maxAge: number) =>
  res.setHeader('Cache-Control', `public, max-age=${maxAge}`);

@Controller()
export class PublicContentController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  @Get('subjects') async subjects(@Res({ passthrough: true }) res: Response) {
    pub(res, 300);
    return this.db.select().from(subject).orderBy(subject.id);
  }

  @Get('subjects/:id/tree') async tree(
    @Param('id', ParseIntPipe) id: number,
    @Res({ passthrough: true }) res: Response,
  ) {
    const t = await subjectTree(this.db, id);
    if (!t) throw new NotFoundException();
    pub(res, 300);
    return t;
  }

  @Get('exercises') async list(
    @Query() raw: unknown,
    @HeadersParam() headers: Record<string, string>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const p = publicQuery.safeParse(raw);
    if (!p.success)
      throw new BadRequestException({
        message: 'Validation failed',
        errors: z.flattenError(p.error),
      });
    const chapterIds = p.data.chapter
      ? await objectiveIdsForChapter(this.db, p.data.chapter)
      : undefined;
    const sectionIds = p.data.section
      ? await objectiveIdsForSection(this.db, p.data.section)
      : undefined;
    const syllabusIds = p.data.inSyllabus ? await currentSyllabusObjectiveIds(this.db) : undefined;
    let solved: number[] | undefined;
    if (p.data.unsolved) {
      const session = await this.auth.api.getSession({ headers: new Headers(headers) });
      if (!session) throw new UnauthorizedException();
      solved = await solvedVersionIds(this.db, session.user.id);
      res.setHeader('Cache-Control', 'private, no-store'); // per-user result
    } else pub(res, 60);
    return listPublished(this.db, p.data, chapterIds, syllabusIds, solved, sectionIds);
  }

  @Get('search') async search(@Query() raw: unknown, @Res({ passthrough: true }) res: Response) {
    const p = searchQuery.safeParse(raw);
    if (!p.success)
      throw new BadRequestException({
        message: 'Validation failed',
        errors: z.flattenError(p.error),
      });
    const chapterIds = p.data.chapter
      ? await objectiveIdsForChapter(this.db, p.data.chapter)
      : undefined;
    pub(res, 60);
    return searchPublished(this.db, p.data, chapterIds);
  }

  @Get('exercises/:id') async get(
    @Param('id', ParseIntPipe) id: number,
    @Res({ passthrough: true }) res: Response,
    @HeadersParam() headers: Record<string, string>,
  ) {
    let ex = await getPublished(this.db, id);
    if (!ex) {
      // A battle question: only for a student who has met it, and never in a shared cache.
      const session = await this.auth.api.getSession({ headers: new Headers(headers) });
      if (session && (await maySee(this.db, session.user.id, { id })))
        ex = await getPublished(this.db, id, true);
      if (!ex) throw new NotFoundException();
      res.setHeader('Cache-Control', 'private, no-store');
      return ex;
    }
    // Keyed by version: a new published version changes the ETag, so revalidation fetches it.
    res.setHeader('ETag', `"ex-${ex.id}-v${ex.version}"`);
    pub(res, 300);
    return ex;
  }
}
