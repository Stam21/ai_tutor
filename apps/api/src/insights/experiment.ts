import { createHash } from 'node:crypto';
import { sql, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';

/**
 * A/B test without a table: the user id decides, so a student always sees the same thing.
 * Add a name here, ask `inTest` where the feature shows, and the numbers page compares the two halves.
 */
export type Experiment = 'suggestions';

/** Off = everybody sees the feature. On = half of the students do not. */
export const experimentsOn = (env = process.env) => env.EXPERIMENTS === 'on';

export const inTest = (name: Experiment, userId: string) =>
  !experimentsOn() || createHash('md5').update(`${name}:${userId}`).digest('hex') < '8';

/** The same split in SQL. */
export const inTestSql = (name: Experiment, userId: PgColumn | SQL) =>
  sql<boolean>`md5(${`${name}:`}::text || ${userId}) < '8'`;
