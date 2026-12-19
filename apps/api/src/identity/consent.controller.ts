import { BadRequestException, Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { z } from 'zod';
import { DB } from '../db.module';
import type { Db } from '../db';
import { confirmConsent } from './consent';

const body = z.object({ token: z.string().min(20).max(100) });

@Controller('consent')
export class ConsentController {
  constructor(@Inject(DB) private readonly db: Db) {}

  // POST, not GET: email link scanners prefetch GET links and would confirm on the parent's behalf.
  @Post('confirm')
  @HttpCode(200)
  async confirm(@Body() raw: unknown) {
    const parsed = body.safeParse(raw);
    if (!parsed.success || !(await confirmConsent(this.db, parsed.data.token))) {
      throw new BadRequestException('Ο σύνδεσμος δεν είναι έγκυρος ή έχει λήξει.');
    }
    return { ok: true };
  }
}
