import { Inject, Module, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { Db } from '../db';
import { DB } from '../db.module';
import { defaultEmail } from '../identity/email';
import { IdentityModule } from '../identity/identity.module';
import { CommunityController, CommunityGuard } from './community.controller';
import { sendOutside, webPush } from './outside';
import { communityMode } from './rules';

@Module({
  imports: [IdentityModule],
  controllers: [CommunityController],
  providers: [CommunityGuard],
})
export class CommunityModule implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(@Inject(DB) private readonly db: Db) {}

  onModuleInit() {
    if (communityMode() === 'off') return;
    this.timer = setInterval(
      () =>
        void sendOutside(this.db, { email: defaultEmail, push: webPush }).catch((e: Error) =>
          console.error('[outside]', e.message),
        ),
      60_000,
    );
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
}
