import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Headers as HeadersParam,
  Inject,
  Module,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Db } from '../db';
import { DB } from '../db.module';
import type { Auth } from '../identity/auth';
import { AUTH } from '../identity/auth.token';
import { AuthorGuard } from '../identity/author.guard';
import { IdentityModule } from '../identity/identity.module';
import { numbers, numbersQuery } from './numbers';
import { suggestions } from './suggest';

@Controller()
export class InsightsController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  @Get('progress/suggestions')
  async suggestions(@HeadersParam() headers: Record<string, string>) {
    const session = await this.auth.api.getSession({ headers: new Headers(headers) });
    if (!session) throw new UnauthorizedException();
    return suggestions(this.db, session.user.id);
  }

  @Get('cms/numbers')
  @UseGuards(AuthorGuard)
  numbers(@Query() raw: unknown, @Req() req: { user: { role?: string } }) {
    if (req.user.role !== 'admin') throw new ForbiddenException();
    const q = numbersQuery.safeParse(raw);
    if (!q.success) throw new BadRequestException('days');
    return numbers(this.db, q.data.days);
  }
}

@Module({
  imports: [IdentityModule],
  controllers: [InsightsController],
  providers: [AuthorGuard],
})
export class InsightsModule {}
