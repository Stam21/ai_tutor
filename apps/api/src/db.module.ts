import { Global, Module } from '@nestjs/common';
import { createDb } from './db';
import { seedCurriculum } from './curriculum/seed';
import { seedDevContent } from './content/seed';
import { seedEscapeRooms } from './games/escape';
import { seedDevCommunity } from './community/seed';

export const DB = Symbol('DB');

async function dbFactory() {
  const db = await createDb();
  if (process.env.NODE_ENV !== 'production') {
    await seedCurriculum(db); // elsewhere: npm run seed
    await seedDevContent(db); // dev author + published exercise; never in production
    await seedEscapeRooms(db, 'published');
    await seedDevCommunity(db);
  }
  return db;
}

@Global()
@Module({ providers: [{ provide: DB, useFactory: dbFactory }], exports: [DB] })
export class DbModule {}
