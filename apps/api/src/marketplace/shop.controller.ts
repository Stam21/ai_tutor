import {
  BadRequestException,
  Body,
  Controller,
  createParamDecorator,
  Delete,
  type ExecutionContext,
  ForbiddenException,
  Get,
  Headers as HeadersParam,
  HttpCode,
  Inject,
  Injectable,
  type CanActivate,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { DB } from '../db.module';
import type { Db } from '../db';
import { unwrap } from '../content/exercises.controller';
import type { Auth } from '../identity/auth';
import { AUTH } from '../identity/auth.token';
import { AuthorGuard } from '../identity/author.guard';
import { marketplaceOn } from './access';
import { fail } from './billing.controller';
import {
  askParent,
  buy,
  dropRequest,
  myPurchases,
  payoutLink,
  refundPurchase,
  setReceipt,
  yearlyIncome,
} from './sales';
import {
  applyAsTeacher,
  decideProduct,
  decideReview,
  decideTeacher,
  deskOf,
  getOwnProduct,
  moveProduct,
  productPage,
  reportReview,
  review,
  saveProduct,
  shop,
  shopQuery,
  storefront,
  teacherHome,
} from './shop';

/** 404 everywhere while the marketplace is off. */
@Injectable()
export class MarketOnGuard implements CanActivate {
  canActivate() {
    if (!marketplaceOn()) throw new NotFoundException();
    return true;
  }
}

type Req = { headers: Record<string, string>; userId: string };
const Uid = createParamDecorator(
  (_, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<Req>().userId,
);
@Injectable()
export class SignedInGuard implements CanActivate {
  constructor(@Inject(AUTH) private readonly auth: Auth) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<Req>();
    const session = await this.auth.api.getSession({ headers: new Headers(req.headers) });
    if (!session) throw new UnauthorizedException();
    req.userId = session.user.id;
    return true;
  }
}

const parse = <T>(schema: z.ZodType<T>, raw: unknown) => {
  const p = schema.safeParse(raw ?? {});
  if (!p.success) throw new BadRequestException();
  return p.data;
};
const forWhom = z.object({ studentId: z.string().min(1).max(100).optional() });

/** Whether the web app shows the marketplace. Answers also while it is off. */
@Controller('market-state')
export class MarketStateController {
  @Get() state() {
    return { on: marketplaceOn() };
  }
}

/** What visitors see. */
@Controller('market')
@UseGuards(MarketOnGuard)
export class ShopController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  @Get('products') async list(@Query() q: unknown, @Res({ passthrough: true }) res: Response) {
    res.setHeader('Cache-Control', 'public, max-age=60');
    return shop(this.db, parse(shopQuery, q));
  }
  @Get('teachers/:id') async teacher(@Param('id', ParseIntPipe) id: number) {
    const t = await storefront(this.db, id);
    if (!t) throw new NotFoundException();
    return t;
  }
  @Get('products/:id') async product(
    @Param('id', ParseIntPipe) id: number,
    @HeadersParam() headers: Record<string, string>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const session = await this.auth.api.getSession({ headers: new Headers(headers) });
    const p = await productPage(this.db, id, session?.user.id);
    if (!p) throw new NotFoundException();
    res.setHeader('Cache-Control', 'private, no-store');
    return p;
  }
}

/** What needs an account: buying, reviews, the teacher's own area. */
@Controller('market')
@UseGuards(MarketOnGuard, SignedInGuard)
export class MarketController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get('mine') mine(@Uid() me: string) {
    return myPurchases(this.db, me);
  }
  @Post('products/:id/checkout') @HttpCode(200) checkout(
    @Uid() me: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() raw: unknown,
  ) {
    return buy(this.db, me, parse(forWhom, raw).studentId ?? me, id).catch(fail);
  }
  @Post('products/:id/ask') @HttpCode(204) async ask(
    @Uid() me: string,
    @Param('id', ParseIntPipe) id: number,
  ) {
    await askParent(this.db, me, id).catch(fail);
  }
  @Delete('products/:id/ask') @HttpCode(204) async unask(
    @Uid() me: string,
    @Param('id', ParseIntPipe) id: number,
    @Query() q: unknown,
  ) {
    await dropRequest(this.db, me, parse(forWhom, q).studentId ?? me, id).catch(fail);
  }
  @Post('purchases/:id/refund') @HttpCode(204) async refund(
    @Uid() me: string,
    @Param('id') id: string,
  ) {
    await refundPurchase(this.db, me, id).catch(fail);
  }
  @Put('products/:id/review') async review(
    @Uid() me: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() raw: unknown,
  ) {
    return unwrap(await review(this.db, me, id, raw));
  }
  @Post('reviews/:id/report') @HttpCode(204) async report(@Param('id', ParseIntPipe) id: number) {
    unwrap(await reportReview(this.db, id));
  }

  @Get('teacher') teacher(@Uid() me: string) {
    return teacherHome(this.db, me);
  }
  @Put('teacher') @HttpCode(204) async apply(@Uid() me: string, @Body() raw: unknown) {
    unwrap(await applyAsTeacher(this.db, me, raw));
  }
  @Post('teacher/payouts') @HttpCode(200) payouts(@Uid() me: string) {
    return payoutLink(this.db, me).catch(fail);
  }
  @Get('teacher/products/:id') async own(@Uid() me: string, @Param('id', ParseIntPipe) id: number) {
    return unwrap(await getOwnProduct(this.db, me, id));
  }
  @Post('teacher/products') async create(@Uid() me: string, @Body() raw: unknown) {
    return unwrap(await saveProduct(this.db, me, null, raw));
  }
  @Put('teacher/products/:id') async save(
    @Uid() me: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() raw: unknown,
  ) {
    return unwrap(await saveProduct(this.db, me, id, raw));
  }
  @Post('teacher/products/:id/move') @HttpCode(204) async move(
    @Uid() me: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() raw: unknown,
  ) {
    unwrap(await moveProduct(this.db, me, id, raw));
  }
}

type Staff = { user: { id: string; role?: string } };
const admin = (req: Staff) => {
  if (req.user.role !== 'admin') throw new ForbiddenException();
};
const Req = createParamDecorator((_, ctx: ExecutionContext) => ctx.switchToHttp().getRequest());

@Controller('cms/market')
@UseGuards(MarketOnGuard, AuthorGuard)
export class MarketDeskController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get() desk(@Req() req: Staff) {
    return deskOf(this.db, req.user.role === 'admin');
  }
  @Post('teachers/:id') @HttpCode(204) async teacher(
    @Req() req: Staff,
    @Param('id', ParseIntPipe) id: number,
    @Body() raw: unknown,
  ) {
    admin(req);
    unwrap(await decideTeacher(this.db, id, raw));
  }
  @Post('products/:id') @HttpCode(204) async product(
    @Req() req: Staff,
    @Param('id', ParseIntPipe) id: number,
    @Body() raw: unknown,
  ) {
    unwrap(await decideProduct(this.db, req.user.id, id, raw));
  }
  @Post('reviews/:id') @HttpCode(204) async review(
    @Param('id', ParseIntPipe) id: number,
    @Body() raw: unknown,
  ) {
    unwrap(await decideReview(this.db, id, raw));
  }
  @Post('purchases/:id/refund') @HttpCode(204) async refund(
    @Req() req: Staff,
    @Param('id') id: string,
  ) {
    admin(req);
    await refundPurchase(this.db, req.user.id, id, { byStaff: true }).catch(fail);
  }
  @Put('purchases/:id/receipt') @HttpCode(204) async receipt(
    @Req() req: Staff,
    @Param('id') id: string,
    @Body() raw: unknown,
  ) {
    admin(req);
    const { mark } = parse(z.object({ mark: z.string().trim().min(3).max(60) }), raw);
    await setReceipt(this.db, id, mark).catch(fail);
  }
  @Get('income') income(@Req() req: Staff, @Query() q: unknown) {
    admin(req);
    const { year } = parse(z.object({ year: z.coerce.number().int().min(2026).max(2100) }), q);
    return yearlyIncome(this.db, year);
  }
}
