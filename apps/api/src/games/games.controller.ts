import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Headers as HeadersParam,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { DB } from '../db.module';
import type { Db } from '../db';
import type { Auth } from '../identity/auth';
import { AUTH } from '../identity/auth.token';
import { unwrap } from '../content/exercises.controller';
import { enter } from '../community/members';
import { reportChat } from '../community/moderation';
import { AuthorGuard } from '../identity/author.guard';
import { gameServerUrl, isGameServer } from './config';
import {
  escapeRooms,
  getRoom,
  listRooms,
  moveRoom,
  myEscapes,
  openEscape,
  openInput,
  runInput,
  saveRoom,
  storeRun,
} from './escape';
import {
  battleLeaderboard,
  battleOptions,
  battleToken,
  boardQuery,
  finishMatch,
  heartbeat,
  heartbeatInput,
  matchReview,
  myGames,
  resultInput,
  startInput,
  startMatch,
  tokenInput,
  voidMatch,
} from './games';

function parse<T>(schema: z.ZodType<T>, raw: unknown) {
  const p = schema.safeParse(raw);
  if (!p.success)
    throw new BadRequestException({
      message: 'Validation failed',
      errors: z.flattenError(p.error),
    });
  return p.data;
}

@Controller('games')
export class GamesController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  private async user(headers: Record<string, string>) {
    const session = await this.auth.api.getSession({ headers: new Headers(headers) });
    if (!session) throw new UnauthorizedException();
    if ((session.user as { role?: string }).role === 'parent') throw new ForbiddenException();
    return session.user.id;
  }

  /** The same people who may write private messages. */
  private async mayChat(userId: string) {
    const r = await enter(this.db, userId);
    return r.ok && r.value.student && !r.value.fresh && !r.value.mutedUntil;
  }

  @Get('options')
  options() {
    return battleOptions(this.db);
  }

  @Post('token')
  @HttpCode(200)
  async token(@Body() raw: unknown, @HeadersParam() headers: Record<string, string>) {
    const userId = await this.user(headers);
    const url = gameServerUrl();
    const token = await battleToken(
      this.db,
      userId,
      parse(tokenInput, raw),
      await this.mayChat(userId),
    );
    if (token === 'no-class' || token === 'no-questions') throw new ConflictException(token);
    return { token, url };
  }

  @Get('escape/rooms')
  escapeRooms() {
    return escapeRooms(this.db);
  }

  @Get('escape/me')
  async myEscapes(@HeadersParam() headers: Record<string, string>) {
    return myEscapes(this.db, await this.user(headers));
  }

  @Get('me')
  async me(@HeadersParam() headers: Record<string, string>) {
    return myGames(this.db, await this.user(headers));
  }

  @Get('leaderboard')
  async leaderboard(@Query() raw: unknown, @HeadersParam() headers: Record<string, string>) {
    return battleLeaderboard(this.db, await this.user(headers), parse(boardQuery, raw));
  }

  @Get('matches/:id')
  async match(
    @Param('id', ParseIntPipe) id: number,
    @HeadersParam() headers: Record<string, string>,
  ) {
    const r = await matchReview(this.db, await this.user(headers), id);
    if (!r) throw new NotFoundException();
    return r;
  }
}

/** Only for apps/game-server: every route needs the shared secret. */
@Controller('internal/games')
export class InternalGamesController {
  constructor(@Inject(DB) private readonly db: Db) {}

  private check(authorization: string | undefined) {
    if (!isGameServer(authorization)) throw new UnauthorizedException();
  }

  @Post('heartbeat')
  @HttpCode(204)
  async heartbeat(@Body() raw: unknown, @HeadersParam('authorization') a?: string) {
    this.check(a);
    await heartbeat(this.db, parse(heartbeatInput, raw).serverId);
  }

  @Post('escape/open')
  @HttpCode(200)
  async openEscape(@Body() raw: unknown, @HeadersParam('authorization') a?: string) {
    this.check(a);
    const r = await openEscape(this.db, parse(openInput, raw).room);
    if (!r) throw new NotFoundException();
    return r;
  }

  @Post('escape/runs')
  @HttpCode(204)
  async storeRun(@Body() raw: unknown, @HeadersParam('authorization') a?: string) {
    this.check(a);
    await storeRun(this.db, parse(runInput, raw));
  }

  @Post('escape/chat-reports')
  @HttpCode(204)
  async chatReport(@Body() raw: unknown, @HeadersParam('authorization') a?: string) {
    this.check(a);
    unwrap(await reportChat(this.db, raw));
  }

  @Post('matches')
  async start(@Body() raw: unknown, @HeadersParam('authorization') a?: string) {
    this.check(a);
    const r = await startMatch(this.db, parse(startInput, raw));
    if (!r) throw new ConflictException('not enough questions');
    return r;
  }

  @Post('matches/:id/result')
  @HttpCode(200)
  async result(
    @Param('id', ParseIntPipe) id: number,
    @Body() raw: unknown,
    @HeadersParam('authorization') a?: string,
  ) {
    this.check(a);
    const r = await finishMatch(this.db, id, parse(resultInput, raw));
    if (!r) throw new ConflictException('match is not active');
    return r;
  }

  @Post('matches/:id/void')
  @HttpCode(204)
  async void(@Param('id', ParseIntPipe) id: number, @HeadersParam('authorization') a?: string) {
    this.check(a);
    await voidMatch(this.db, id);
  }
}

@Controller('cms/escape-rooms')
@UseGuards(AuthorGuard)
export class EscapeRoomsController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get()
  list() {
    return listRooms(this.db);
  }

  @Get(':id')
  async get(@Param('id') id: string) {
    return unwrap(await getRoom(this.db, id));
  }

  @Post()
  async create(@Body() raw: unknown, @Req() req: Author) {
    return unwrap(await saveRoom(this.db, null, raw, req.user.id));
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() raw: unknown, @Req() req: Author) {
    return unwrap(await saveRoom(this.db, id, raw, req.user.id));
  }

  @Post(':id/transition')
  @HttpCode(200)
  async move(@Param('id') id: string, @Body() raw: unknown, @Req() req: Author) {
    return unwrap(await moveRoom(this.db, id, raw, req.user.id));
  }
}
type Author = { user: { id: string } };
