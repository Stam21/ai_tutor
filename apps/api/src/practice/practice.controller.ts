import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Put,
  Headers as HeadersParam,
  Inject,
  Post,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { EntitlementGuard, sessionOf } from '../marketplace/entitlement.guard';
import { z } from 'zod';
import { DB } from '../db.module';
import type { Db } from '../db';
import type { Auth } from '../identity/auth';
import { AUTH } from '../identity/auth.token';
import { getPublished, getPublishedAnswers } from '../content/public';
import { checkAnswers, checkInput } from './check';
import {
  addBookmark,
  bookmarkInput,
  exerciseIdParam,
  getNote,
  listBookmarks,
  mistakes,
  noteInput,
  putNote,
  removeBookmark,
  solved,
} from './library';
import { dueReviews } from './reviews';
import {
  attemptInput,
  maySee,
  recordAttempt,
  revealFor,
  revealInput,
  startSession,
} from './practice';

@Controller('practice')
export class PracticeController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  private async userId(headers: Record<string, string>) {
    const session = await sessionOf(this.auth, headers);
    if (!session) throw new UnauthorizedException();
    return session.user.id;
  }

  @Post('sessions')
  async start(@HeadersParam() headers: Record<string, string>) {
    return { id: (await startSession(this.db, await this.userId(headers))).id };
  }

  @Post('attempts')
  async attempt(@Body() raw: unknown, @HeadersParam() headers: Record<string, string>) {
    const userId = await this.userId(headers);
    const p = attemptInput.safeParse(raw);
    if (!p.success)
      throw new BadRequestException({
        message: 'Validation failed',
        errors: z.flattenError(p.error),
      });
    const id = await recordAttempt(this.db, userId, p.data);
    if (id === null) throw new BadRequestException('Unknown session');
    return { id };
  }

  @Post('check')
  @UseGuards(EntitlementGuard)
  @HttpCode(200)
  async check(@Body() raw: unknown, @HeadersParam() headers: Record<string, string>) {
    const userId = await this.userId(headers);
    const p = checkInput.safeParse(raw);
    if (!p.success)
      throw new BadRequestException({
        message: 'Validation failed',
        errors: z.flattenError(p.error),
      });
    const id = p.data.exerciseId;
    const specs =
      (await maySee(this.db, userId, { id })) && (await getPublishedAnswers(this.db, id, true));
    if (!specs) throw new NotFoundException();
    const results = await checkAnswers(specs, p.data.answers);
    if (!results) throw new BadRequestException('Unknown sub-question');
    return { results };
  }

  @Post('reveal')
  @UseGuards(EntitlementGuard)
  @HttpCode(200)
  async reveal(@Body() raw: unknown, @HeadersParam() headers: Record<string, string>) {
    const userId = await this.userId(headers);
    // Any extra key (e.g. a step index) is an attempt to choose a step: refuse.
    if (
      raw &&
      typeof raw === 'object' &&
      Object.keys(raw).some((k) => k !== 'attemptId' && k !== 'level')
    )
      throw new ConflictException('Steps are revealed in order only');
    const p = revealInput.safeParse(raw);
    if (!p.success)
      throw new BadRequestException({
        message: 'Validation failed',
        errors: z.flattenError(p.error),
      });
    const r = await revealFor(this.db, userId, p.data);
    if (r.status === 200) return r.body;
    throw new (
      r.status === 403
        ? ForbiddenException
        : r.status === 404
          ? NotFoundException
          : ConflictException
    )(r.message);
  }

  private parse<T>(schema: z.ZodType<T>, raw: unknown) {
    const p = schema.safeParse(raw);
    if (!p.success)
      throw new BadRequestException({
        message: 'Validation failed',
        errors: z.flattenError(p.error),
      });
    return p.data;
  }

  private async published(raw: unknown, userId: string) {
    const id = this.parse(exerciseIdParam, raw);
    if (!(await maySee(this.db, userId, { id })) || !(await getPublished(this.db, id, true)))
      throw new NotFoundException();
    return id;
  }

  @Post('bookmarks')
  @HttpCode(204)
  async addBookmark(@Body() raw: unknown, @HeadersParam() headers: Record<string, string>) {
    const userId = await this.userId(headers);
    await addBookmark(
      this.db,
      userId,
      await this.published(this.parse(bookmarkInput, raw).exerciseId, userId),
    );
  }

  @Delete('bookmarks/:exerciseId')
  @HttpCode(204)
  async removeBookmark(
    @Param('exerciseId') id: string,
    @HeadersParam() headers: Record<string, string>,
  ) {
    const userId = await this.userId(headers);
    await removeBookmark(this.db, userId, this.parse(exerciseIdParam, id));
  }

  @Get('bookmarks')
  async bookmarks(@HeadersParam() headers: Record<string, string>) {
    return { exerciseIds: await listBookmarks(this.db, await this.userId(headers)) };
  }

  // Notes are keyed by (caller's user id, exercise): another user's note is never addressable.
  @Get('notes/:exerciseId')
  async getNote(@Param('exerciseId') id: string, @HeadersParam() headers: Record<string, string>) {
    const userId = await this.userId(headers);
    const n = await getNote(this.db, userId, this.parse(exerciseIdParam, id));
    if (!n) throw new NotFoundException();
    return n;
  }

  @Put('notes/:exerciseId')
  async putNote(
    @Param('exerciseId') id: string,
    @Body() raw: unknown,
    @HeadersParam() headers: Record<string, string>,
  ) {
    const userId = await this.userId(headers);
    const { body } = this.parse(noteInput, raw);
    await putNote(this.db, userId, await this.published(id, userId), body);
    return { body };
  }

  @Get('reviews/due')
  async reviewsDue(@HeadersParam() headers: Record<string, string>) {
    return { reviews: await dueReviews(this.db, await this.userId(headers), new Date()) };
  }

  @Get('mistakes')
  async mistakes(@HeadersParam() headers: Record<string, string>) {
    return { exerciseIds: await mistakes(this.db, await this.userId(headers)) };
  }

  @Get('solved')
  async solved(@HeadersParam() headers: Record<string, string>) {
    return { exerciseIds: await solved(this.db, await this.userId(headers)) };
  }
}
