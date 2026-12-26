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
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { z } from 'zod';
import { DB } from '../db.module';
import type { Db } from '../db';
import type { Auth } from '../identity/auth';
import { AUTH } from '../identity/auth.token';
import { gameServerUrl, isGameServer } from './config';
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

  @Get('options')
  options() {
    return battleOptions(this.db);
  }

  @Post('token')
  @HttpCode(200)
  async token(@Body() raw: unknown, @HeadersParam() headers: Record<string, string>) {
    const userId = await this.user(headers);
    const url = gameServerUrl();
    const token = await battleToken(this.db, userId, parse(tokenInput, raw));
    if (token === 'no-class' || token === 'no-questions') throw new ConflictException(token);
    return { token, url };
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
