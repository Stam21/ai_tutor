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
    return {
      status: 'ok',
      commit: process.env.RENDER_GIT_COMMIT || null, // deploy.yml waits for the new one
      oldestUnrelayedEventAgeSeconds: await this.relay.oldestAgeSeconds(),
    };
  }
}
