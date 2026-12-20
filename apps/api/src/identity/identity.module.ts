import { Module, type OnModuleDestroy } from '@nestjs/common';
import { DB } from '../db.module';
import type { Db } from '../db';
import { createAuth } from './auth';
import { closeRedis, secondaryStorageFromEnv } from './redis-storage';
import { AUTH } from './auth.token';
import { ConsentController } from './consent.controller';
import { ProfileController } from './profile.controller';
import { ParentController } from './parent.controller';
import { seedTestUser } from './dev-user';
import { devControllers } from './dev.controller';

export async function authFactory(db: Db) {
  const auth = createAuth(db, undefined, secondaryStorageFromEnv());
  if (process.env.NODE_ENV !== 'production') await seedTestUser(auth); // never in production
  return auth;
}

@Module({
  controllers: [ConsentController, ParentController, ProfileController, ...devControllers()],
  providers: [{ provide: AUTH, inject: [DB], useFactory: authFactory }],
  exports: [AUTH],
})
export class IdentityModule implements OnModuleDestroy {
  onModuleDestroy() {
    return closeRedis();
  }
}
