import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { DB } from '../db.module';
import type { Db } from '../db';
import { runXpBatch } from './xp-worker';

// shortcut: in-process polling every 2s, one instance assumed (batches are idempotent so duplicates are safe); move to a job runner when scaling out
@Injectable()
export class XpRunner implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(@Inject(DB) private readonly db: Db) {}

  onModuleInit() {
    if (process.env.VITEST) return;
    let busy = false;
    this.timer = setInterval(async () => {
      if (busy) return;
      busy = true;
      try {
        while ((await runXpBatch(this.db)) > 0);
      } catch (e) {
        new Logger('XpRunner').error(e);
      } finally {
        busy = false;
      }
    }, 2000);
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }
}
