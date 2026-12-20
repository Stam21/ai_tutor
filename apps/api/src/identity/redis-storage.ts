import Redis from 'ioredis';
import type { SecondaryStorage } from 'better-auth';

/** Better Auth secondaryStorage from REDIS_URL; undefined when unset, throws on a bad scheme. */
export function secondaryStorageFromEnv(url = process.env.REDIS_URL): SecondaryStorage | undefined {
  if (!url) return undefined;
  if (!/^rediss?:\/\//.test(url)) throw new Error('REDIS_URL must start with redis:// or rediss://');
  const redis = new Redis(url);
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
