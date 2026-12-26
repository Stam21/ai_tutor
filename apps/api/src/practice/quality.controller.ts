import { Controller, Get, Inject, UseGuards } from '@nestjs/common';
import type { Db } from '../db';
import { DB } from '../db.module';
import { AuthorGuard } from '../identity/author.guard';
import { itemQuality } from './quality';

@Controller('cms/quality')
@UseGuards(AuthorGuard)
export class QualityController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get() list() {
    return itemQuality(this.db);
  }
}
