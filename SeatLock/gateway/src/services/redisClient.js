import Redis from 'ioredis';
import { config } from '../config/index.js';

/**
 * ============================================================
 * Phase 5 — Redis Cache Client
 * ============================================================
 *
 * PURPOSE
 * -------
 * A single, shared Redis client for the gateway. All caching
 * happens INSIDE the gateway — downstream microservices are
 * completely unaware that responses are being cached.
 *
 * GRACEFUL DEGRADATION (REQUIREMENT)
 * ----------------------------------
 * If Redis is down or unreachable, the gateway MUST keep working.
 * Every operation here is wrapped so failures never throw up into
 * the request pipeline:
 *
 *   - `isRedisReady()` → false when Redis is not connected, so the
 *     cache middleware falls straight through to the proxy.
 *   - `cacheGet()` / `cacheSet()` catch their own errors and return
 *     safe defaults (null / no-op).
 *   - The client reconnects in the background using `retryStrategy`.
 *
 * CONNECTION FLAGS
 * ----------------
 *   - `lazyConnect`: we call `connect()` ourselves and swallow the
 *     initial failure instead of crashing the gateway at startup.
 *   - `enableOfflineQueue: false`: commands fail fast when Redis is
 *     disconnected instead of buffering indefinitely.
 *   - `maxRetriesPerRequest: 1`: a single failed command is enough —
 *     no long hangs on an unhealthy server.
 * ============================================================
 */

let redis = null;
let ready = false;

// Throttle repeated error logs while Redis is down (e.g. reconnect spam).
let lastErrorLogAt = 0;

/**
 * Initializes the Redis connection. Safe to call at startup —
 * never blocks, never throws, never crashes the process.
 */
export const initRedis = () => {
  if (!config.redis.enabled) {
    console.log('\n[Gateway] Redis caching is DISABLED (REDIS_ENABLED=false)\n');
    return;
  }

  try {
    redis = new Redis(config.redis.url, {
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      retryStrategy: (times) => Math.min(times * 200, 3000)
    });

    redis.on('ready', () => {
      ready = true;
      console.log(`\n[Gateway] Redis connected — ${config.redis.url}\n`);
    });

    redis.on('close', () => {
      ready = false;
    });

    redis.on('error', (err) => {
      const now = Date.now();
      if (now - lastErrorLogAt > 5000) {
        lastErrorLogAt = now;
        console.error(`[Gateway] Redis error: ${err.message}`);
      }
    });

    redis.connect().catch((err) => {
      console.error(`[Gateway] Redis connection failed: ${err.message} — caching disabled until it reconnects`);
    });
  } catch (err) {
    console.error(`[Gateway] Redis failed to initialize: ${err.message} — caching disabled`);
    redis = null;
  }
};

/**
 * True only while Redis is connected and usable.
 * @returns {boolean}
 */
export const isRedisReady = () => ready && !!redis;

/**
 * Reads a cached value. Returns the parsed object, or null on a
 * miss or any Redis error.
 *
 * @param {string} key
 * @returns {Promise<object | null>}
 */
export const cacheGet = async (key) => {
  if (!isRedisReady()) return null;
  try {
    const raw = await redis.get(key);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    console.error(`[Gateway] Cache read error for "${key}": ${err.message}`);
    return null;
  }
};

/**
 * Stores a value with an expiration (TTL in seconds).
 * Never throws — a failed write simply means the next request
 * re-caches the response.
 *
 * @param {string} key
 * @param {*} value - JSON-serializable value
 * @param {number} ttlSeconds
 */
export const cacheSet = async (key, value, ttlSeconds) => {
  if (!isRedisReady()) return;
  try {
    await redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  } catch (err) {
    console.error(`[Gateway] Cache write error for "${key}": ${err.message}`);
  }
};

/**
 * Deletes every key matching a glob pattern (used for write
 * invalidation, e.g. `gateway:GET:/users*`).
 *
 * @param {string} pattern - Redis glob pattern, e.g. 'gateway:GET:/users*'
 * @returns {Promise<number>} - number of keys deleted
 */
export const invalidateCachePattern = async (pattern) => {
  if (!isRedisReady()) return 0;
  try {
    const keys = [];
    const stream = redis.scanStream({ match: pattern, count: 100 });

    await new Promise((resolve, reject) => {
      stream.on('data', (chunk) => keys.push(...chunk));
      stream.on('end', resolve);
      stream.on('error', reject);
    });

    if (keys.length > 0) {
      await redis.del(...keys);
    }
    return keys.length;
  } catch (err) {
    console.error(`[Gateway] Cache invalidation error for "${pattern}": ${err.message}`);
    return 0;
  }
};
