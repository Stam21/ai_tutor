import { Controller, Get, Inject } from '@nestjs/common';
import { DB } from './db.module';
import { ping, type Db } from './db';
import { ClickhouseRelay } from './events/clickhouse-relay';

@Controller('health')
export class HealthController {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly relay: ClickhouseRelay,
  ) {}

  @Get()
  async check() {
    await ping(this.db);
    return { status: 'ok', oldestUnrelayedEventAgeSeconds: await this.relay.oldestAgeSeconds() };
  }
}
