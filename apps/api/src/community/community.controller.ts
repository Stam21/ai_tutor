import {
  BadRequestException,
  Body,
  Controller,
  createParamDecorator,
  Delete,
  type ExecutionContext,
  Get,
  HttpCode,
  Inject,
  Injectable,
  type CanActivate,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Req,
  SetMetadata,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { IncomingMessage } from 'node:http';
import { DB } from '../db.module';
import type { Db } from '../db';
import type { Auth } from '../identity/auth';
import { AUTH } from '../identity/auth.token';
import { unwrap } from '../content/exercises.controller';
import { MAX_IMAGE, storeImage } from './images';
import {
  befriend,
  conversation,
  enter,
  friends,
  inbox,
  me as whoAmI,
  memberPage,
  notices,
  readNotices,
  saveProfile,
  sendMessage,
  setBlock,
  unfriend,
  type Me,
} from './members';
import { appeal, auditTrail, decide, decisions, pardon, queue, reportContent } from './moderation';
import { addDevice, dropDevice, outsideOf, saveOutside } from './outside';
import {
  accept,
  ask,
  createGroup,
  group,
  groups,
  invite,
  joinGroup,
  leaveGroup,
  removeOwn,
  reply,
  setVote,
  thread,
  threadQuery,
  threads,
} from './posts';

type Req = IncomingMessage & { headers: Record<string, string>; userId: string; me: Me };
const OUTSIDE = 'community:outside';
/** Routes for people who are signed in but not (or no longer) members. */
const Outside = () => SetMetadata(OUTSIDE, true);
const Uid = createParamDecorator(
  (_, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<Req>().userId,
);
const Member = createParamDecorator(
  (_, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<Req>().me,
);

/** Everything here needs a member who may take part, unless the route says otherwise. */
@Injectable()
export class CommunityGuard implements CanActivate {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(Reflector) private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<Req>();
    const session = await this.auth.api.getSession({ headers: new Headers(req.headers) });
    if (!session) throw new UnauthorizedException();
    req.userId = session.user.id;
    if (!this.reflector.get<boolean>(OUTSIDE, ctx.getHandler()))
      req.me = unwrap(await enter(this.db, req.userId));
    return true;
  }
}

async function bytes(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  let n = 0;
  for await (const c of req) {
    n += (c as Buffer).length;
    if (n > MAX_IMAGE) throw new BadRequestException('file too large');
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks);
}

@Controller('community')
@UseGuards(CommunityGuard)
export class CommunityController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get('me') @Outside() whoAmI(@Uid() id: string) {
    return whoAmI(this.db, id);
  }
  @Put('profile') @Outside() async profile(@Uid() id: string, @Body() raw: unknown) {
    unwrap(await saveProfile(this.db, id, raw));
    return whoAmI(this.db, id);
  }
  @Get('decisions') @Outside() decisions(@Uid() id: string) {
    return decisions(this.db, id);
  }
  @Post('appeals') @Outside() async appeal(@Uid() id: string, @Body() raw: unknown) {
    return { ok: unwrap(await appeal(this.db, id, raw)) === null };
  }

  @Get('members/:nick') async member(@Member() me: Me, @Param('nick') nick: string) {
    return unwrap(await memberPage(this.db, me, nick));
  }
  @Get('friends') friends(@Member() me: Me) {
    return friends(this.db, me);
  }
  @Put('friends/:nick') async befriend(@Member() me: Me, @Param('nick') nick: string) {
    return { relation: unwrap(await befriend(this.db, me, nick)) };
  }
  @Delete('friends/:nick')
  @HttpCode(204)
  async unfriend(@Member() me: Me, @Param('nick') nick: string) {
    unwrap(await unfriend(this.db, me, nick));
  }
  @Put('blocks/:nick') @HttpCode(204) async block(@Member() me: Me, @Param('nick') nick: string) {
    unwrap(await setBlock(this.db, me, nick, true));
  }
  @Delete('blocks/:nick')
  @HttpCode(204)
  async unblock(@Member() me: Me, @Param('nick') nick: string) {
    unwrap(await setBlock(this.db, me, nick, false));
  }

  @Get('threads') async threads(@Member() me: Me, @Query() raw: unknown) {
    const q = threadQuery.safeParse(raw);
    if (!q.success) throw new BadRequestException();
    return unwrap(await threads(this.db, me, q.data));
  }
  @Post('threads') async ask(@Member() me: Me, @Body() raw: unknown) {
    return unwrap(await ask(this.db, me, raw));
  }
  @Get('threads/:id') async thread(@Member() me: Me, @Param('id', ParseIntPipe) id: number) {
    return unwrap(await thread(this.db, me, id));
  }
  @Post('threads/:id/replies')
  async reply(@Member() me: Me, @Param('id', ParseIntPipe) id: number, @Body() raw: unknown) {
    return unwrap(await reply(this.db, me, id, raw));
  }
  @Put('posts/:id/vote')
  @HttpCode(204)
  async vote(@Member() me: Me, @Param('id', ParseIntPipe) id: number) {
    unwrap(await setVote(this.db, me, id, true));
  }
  @Delete('posts/:id/vote')
  @HttpCode(204)
  async unvote(@Member() me: Me, @Param('id', ParseIntPipe) id: number) {
    unwrap(await setVote(this.db, me, id, false));
  }
  @Post('posts/:id/accept')
  @HttpCode(204)
  async accept(@Member() me: Me, @Param('id', ParseIntPipe) id: number) {
    unwrap(await accept(this.db, me, id));
  }
  @Delete('posts/:id')
  @HttpCode(204)
  async removeOwn(@Member() me: Me, @Param('id', ParseIntPipe) id: number) {
    unwrap(await removeOwn(this.db, me, id));
  }
  @Post('images') async image(@Member() me: Me, @Req() req: IncomingMessage) {
    if (me.fresh || me.mutedUntil) throw new BadRequestException('not allowed yet');
    const r = await storeImage(this.db, await bytes(req));
    if (!r) throw new BadRequestException('not a JPEG up to 2 MB');
    return r;
  }

  @Get('groups') groups(@Member() me: Me) {
    return groups(this.db, me);
  }
  @Post('groups') async createGroup(@Member() me: Me, @Body() raw: unknown) {
    return unwrap(await createGroup(this.db, me, raw));
  }
  @Post('groups/join') @HttpCode(200) async join(@Member() me: Me, @Body() raw: unknown) {
    return unwrap(await joinGroup(this.db, me, raw));
  }
  @Get('groups/:id') async group(@Member() me: Me, @Param('id') id: string) {
    return unwrap(await group(this.db, me, id));
  }
  @Delete('groups/:id/me') @HttpCode(204) async leave(@Member() me: Me, @Param('id') id: string) {
    unwrap(await leaveGroup(this.db, me, id));
  }
  @Delete('groups/:id/members/:nick')
  @HttpCode(204)
  async kick(@Member() me: Me, @Param('id') id: string, @Param('nick') nick: string) {
    unwrap(await leaveGroup(this.db, me, id, nick));
  }

  @Get('messages') inbox(@Member() me: Me) {
    return inbox(this.db, me);
  }
  @Get('messages/:nick')
  async conversation(
    @Member() me: Me,
    @Param('nick') nick: string,
    @Query('after') after?: string,
  ) {
    return unwrap(await conversation(this.db, me, nick, Number(after) || 0));
  }
  @Post('messages/:nick')
  async send(@Member() me: Me, @Param('nick') nick: string, @Body() raw: unknown) {
    return unwrap(await sendMessage(this.db, me, nick, raw));
  }

  @Post('invites') async invite(@Member() me: Me, @Body() raw: unknown) {
    return unwrap(await invite(this.db, me, raw));
  }
  @Get('notifications') notices(@Member() me: Me) {
    return notices(this.db, me);
  }
  @Post('notifications/read') @HttpCode(204) async readNotices(@Member() me: Me) {
    await readNotices(this.db, me);
  }
  @Get('outside') outside(@Member() me: Me) {
    return outsideOf(this.db, me);
  }
  @Put('outside') @HttpCode(204) async saveOutside(@Member() me: Me, @Body() raw: unknown) {
    unwrap(await saveOutside(this.db, me, raw));
  }
  @Put('devices') @HttpCode(204) async addDevice(@Member() me: Me, @Body() raw: unknown) {
    unwrap(await addDevice(this.db, me, raw));
  }
  @Delete('devices') @HttpCode(204) async dropDevice(@Member() me: Me, @Body() raw: unknown) {
    unwrap(await dropDevice(this.db, me, raw));
  }
  @Post('reports') async report(@Member() me: Me, @Body() raw: unknown) {
    return { ok: unwrap(await reportContent(this.db, me, raw)) === null };
  }

  // moderators only: each function checks the role
  @Get('moderation') async queue(@Member() me: Me) {
    return unwrap(await queue(this.db, me));
  }
  @Get('moderation/log') async log(@Member() me: Me) {
    return unwrap(await auditTrail(this.db, me));
  }
  @Post('moderation/:id')
  @HttpCode(204)
  async decide(@Member() me: Me, @Param('id', ParseIntPipe) id: number, @Body() raw: unknown) {
    unwrap(await decide(this.db, me, id, raw));
  }
  @Delete('moderation/sanctions/:nick')
  @HttpCode(204)
  async pardon(@Member() me: Me, @Param('nick') nick: string) {
    unwrap(await pardon(this.db, me, nick));
  }
}
