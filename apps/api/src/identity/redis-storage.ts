import { Logger } from '@nestjs/common';
import Redis from 'ioredis';
import type { SecondaryStorage } from 'better-auth';

let client: Redis | undefined;
/** Closes the connection opened by secondaryStorageFromEnv (called on Nest shutdown). */
export const closeRedis = async () => void (await client?.quit().catch(() => undefined));

/** Better Auth secondaryStorage from REDIS_URL; undefined when unset, throws on a bad scheme. */
export function secondaryStorageFromEnv(url = process.env.REDIS_URL): SecondaryStorage | undefined {
  if (!url) return undefined;
  if (!/^rediss?:\/\//.test(url))
    throw new Error('REDIS_URL must start with redis:// or rediss://');
  // fail fast during an outage instead of ioredis' ~20 retries per command
  const redis = (client = new Redis(url, { lazyConnect: true, maxRetriesPerRequest: 1 }));
  redis.on('error', (e) => new Logger('Redis').warn(e.message)); // message only, never the URL
  return {
    get: (key) => redis.get(key),
    set: async (key, value, ttl) => {
      if (ttl) await redis.set(key, value, 'EX', ttl);
      else await redis.set(key, value);
    },
    getAndDelete: (key) => redis.getdel(key),
    // TTL only on creation, per the SecondaryStorage contract
    increment: async (key, ttl) =>
      Number(
        await redis.eval(
          "local v=redis.call('INCR',KEYS[1]) if v==1 and tonumber(ARGV[1])>0 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end return v",
          1,
          key,
          ttl ?? 0,
        ),
      ),
    delete: async (key) => {
      await redis.del(key);
    },
  };
}
