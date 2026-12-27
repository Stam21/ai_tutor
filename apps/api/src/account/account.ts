import type { Db } from '../db';
import { eraseUser as eraseCommunity } from '../community/erase';
import { eraseUser as eraseContent } from '../content/erase';
import { eraseUser as eraseEvents } from '../events/erase';
import { eraseUser as eraseGames } from '../games/erase';
import { eraseUser as eraseIdentity } from '../identity/erase';
import { eraseUser as eraseMarketplace } from '../marketplace/erase';
import { eraseUser as erasePractice } from '../practice/erase';
import { eraseUser as eraseProgress } from '../progress/erase';
import { eraseUser as eraseTutor } from '../tutor/erase';

/** GDPR Art. 17 chain; identity goes last so a failed step leaves the user signed in and able to retry. */
export async function eraseAccount(db: Db, userId: string, fetchFn: typeof fetch = fetch) {
  await eraseTutor(db, userId);
  await erasePractice(db, userId);
  await eraseCommunity(db, userId);
  await eraseGames(db, userId);
  await eraseProgress(db, userId);
  await eraseEvents(db, userId, fetchFn);
  await eraseMarketplace(db, userId, fetchFn);
  await eraseContent(db, userId);
  await eraseIdentity(db, userId);
}
