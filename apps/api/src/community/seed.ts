import { eq } from 'drizzle-orm';
import type { Db } from '../db';
import { user } from '../identity/schema';
import { normalizeGreek } from '../text/greek';
import { friendship, post, profile } from './schema';

const old = new Date(Date.now() - 30 * 864e5); // past the first days
/** Dev only: two students who are friends, a moderator, and a first question. Idempotent. */
export async function seedDevCommunity(db: Db) {
  const people = [
    { id: 'dev-maria', name: 'Μαρία Δοκιμαστική', nickname: 'Μαίρη_Κ', avatar: 'omega-coral' },
    { id: 'dev-nikos', name: 'Νίκος Δοκιμαστικός', nickname: 'nikos.k', avatar: 'delta-mint' },
    { id: 'dev-moderator', name: 'Dev Moderator', nickname: 'Συντονιστής', avatar: 'pi-sun' },
  ];
  for (const { id, name, nickname, avatar } of people) {
    const student = id !== 'dev-moderator';
    await db
      .insert(user)
      .values({
        ...{ id, name, email: `${id}@example.com`, emailVerified: true },
        ...(student
          ? {
              role: 'student',
              birthDate: new Date(Date.now() - 16.5 * 365.25 * 864e5), // stays under 18
              schoolType: 'GEL',
              schoolClass: 'C',
            }
          : { role: 'moderator' }),
      })
      .onConflictDoNothing();
    await db
      .insert(profile)
      .values({
        ...{ userId: id, nickname, nicknameKey: normalizeGreek(nickname), avatar },
        createdAt: old,
      })
      .onConflictDoNothing();
  }
  await db
    .insert(friendship)
    .values({ fromId: 'dev-maria', toId: 'dev-nikos', accepted: true })
    .onConflictDoNothing();
  const [any] = await db.select().from(post).where(eq(post.authorId, 'dev-maria')).limit(1);
  if (any) return;
  const title = 'Πότε εφαρμόζω το θεώρημα Rolle και πότε το Μέσης Τιμής;';
  const body =
    "Σε ασκήσεις ύπαρξης μπερδεύομαι. Αν μου ζητούν $f'(\\xi)=0$ πάω με Rolle, αλλά αν δεν ισχύει $f(\\alpha)=f(\\beta)$;";
  const [q] = await db
    .insert(post)
    .values({
      ...{ authorId: 'dev-maria', subject: 'math', title, body, createdAt: old },
      search: normalizeGreek(`${title} ${body}`),
    })
    .returning({ id: post.id });
  await db.insert(post).values({
    ...{ authorId: 'dev-nikos', threadId: q.id, createdAt: old },
    body: 'Ψάξε πρώτα βοηθητική συνάρτηση $g$ με $g(\\alpha)=g(\\beta)$. Αν δεν βγαίνει, πήγαινε με Μέσης Τιμής σε δύο διαστήματα.',
  });
}
