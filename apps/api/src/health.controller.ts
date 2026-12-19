import { Controller, Get, Inject } from '@nestjs/common';
import { DB } from './db.module';
import { ping, type Db } from './db';

@Controller('health')
export class HealthController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get()
  async check() {
    await ping(this.db);
    return { status: 'ok' };
  }
}
