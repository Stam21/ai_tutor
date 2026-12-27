import {
  BadRequestException,
  type CanActivate,
  Body,
  Controller,
  Get,
  Headers as HeadersParam,
  HttpCode,
  Inject,
  Injectable,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import type { Db } from '../db';
import { DB } from '../db.module';
import type { Auth } from '../identity/auth';
import { AUTH } from '../identity/auth.token';
import { AuthorGuard } from '../identity/author.guard';
import { sessionOf } from '../marketplace/entitlement.guard';
import { tutorOn } from './ask';
import {
  draftVariant,
  explain,
  explainable,
  explainInput,
  rate,
  rateInput,
  tutorReport,
} from './tutor';

/** 404 while the AI explanations are off. */
@Injectable()
export class TutorOnGuard implements CanActivate {
  canActivate() {
    if (!tutorOn()) throw new NotFoundException();
    return true;
  }
}

function parse<T>(schema: z.ZodType<T>, raw: unknown) {
  const p = schema.safeParse(raw);
  if (!p.success)
    throw new BadRequestException({
      message: 'Validation failed',
      errors: z.flattenError(p.error),
    });
  return p.data;
}

@Controller('tutor')
export class TutorController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  private async userId(headers: Record<string, string>) {
    const session = await sessionOf(this.auth, headers);
    if (!session) throw new UnauthorizedException();
    return session.user.id;
  }

  /** Whether this exercise has explanations; without an exercise, whether the feature is on. */
  @Get('state')
  async state(@Query('exercise') raw?: string) {
    if (!tutorOn()) return { on: false };
    if (raw === undefined) return { on: true };
    return { on: await explainable(this.db, parse(z.coerce.number().int().positive(), raw)) };
  }

  @Post('explain')
  @UseGuards(TutorOnGuard)
  @HttpCode(200)
  async explain(@Body() raw: unknown, @HeadersParam() headers: Record<string, string>) {
    const userId = await this.userId(headers);
    return explain(this.db, userId, parse(explainInput, raw));
  }

  @Post('rate')
  @HttpCode(204)
  async rate(@Body() raw: unknown, @HeadersParam() headers: Record<string, string>) {
    await rate(this.db, await this.userId(headers), parse(rateInput, raw));
  }
}

@Controller('cms/tutor')
@UseGuards(TutorOnGuard, AuthorGuard)
export class TutorDeskController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get() report() {
    return tutorReport(this.db);
  }

  @Post('variants/:exerciseId') variant(
    @Param('exerciseId', ParseIntPipe) id: number,
    @Req() req: { user: { id: string } },
  ) {
    return draftVariant(this.db, id, req.user.id);
  }
}
