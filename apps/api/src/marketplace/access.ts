import { and, eq, isNotNull, ne, sql } from 'drizzle-orm';
import type { Db } from '../db';
import { product, purchase, teacher, type ProductBody } from './schema';

// Read by content and practice, so it imports nothing from them.

/** Off in production until someone turns it on: an accountant and a lawyer come first (docs/marketplace.md). */
export const marketplaceOn = (env = process.env) =>
  env.MARKETPLACE ? env.MARKETPLACE === 'on' : env.NODE_ENV !== 'production';

/** Exercises that everyone may open: the first ones of a pack, the first week of a roadmap. */
export const freeIds = (b: ProductBody) =>
  b.kind === 'pack' ? b.sections[0].exercises.slice(0, b.free) : b.sections[0].exercises;

const contains = (exerciseId: number) =>
  sql`${product.live} @> ${JSON.stringify({ sections: [{ exercises: [exerciseId] }] })}::jsonb`;

/** Whether the student has a paid product with this exercise. Holds also when the product is off sale or the marketplace is off. */
export async function hasBought(db: Db, userId: string, exerciseId: number) {
  const [r] = await db
    .select({ id: purchase.id })
    .from(purchase)
    .innerJoin(product, eq(product.id, purchase.productId))
    .where(and(eq(purchase.studentId, userId), eq(purchase.status, 'paid'), contains(exerciseId)))
    .limit(1);
  return !!r;
}

/** Products on sale with this exercise. */
export const onSale = and(
  isNotNull(product.live),
  ne(product.status, 'archived'),
  eq(teacher.status, 'approved'),
)!;

export async function mayOpenSold(
  db: Db,
  userId: string | undefined,
  exerciseId: number,
  ownerId: string,
) {
  if (userId === ownerId || (userId && (await hasBought(db, userId, exerciseId)))) return true;
  if (!marketplaceOn()) return false;
  const rows = await db
    .select({ live: product.live })
    .from(product)
    .innerJoin(teacher, eq(teacher.id, product.teacherId))
    .where(and(onSale, contains(exerciseId)));
  return rows.some((r) => freeIds(r.live!).includes(exerciseId));
}

/** True when buyers or visitors reach this exercise through a product. */
export async function inLiveProduct(db: Db, exerciseId: number) {
  const [r] = await db
    .select({ id: product.id })
    .from(product)
    .where(contains(exerciseId))
    .limit(1);
  return !!r;
}

export async function isTeacher(db: Db, userId: string) {
  if (!marketplaceOn()) return false;
  const [r] = await db
    .select({ id: teacher.id })
    .from(teacher)
    .where(and(eq(teacher.userId, userId), eq(teacher.status, 'approved')));
  return !!r;
}
