import { config } from '../config/index.js';
import { cacheGet, cacheSet, invalidateCachePattern } from '../services/redisClient.js';

/**
 * ============================================================
 * Phase 5 — Redis Caching Middleware
 * ============================================================
 *
 * WHAT IS CACHED
 * --------------
 *   - Only `GET` requests to cacheable services (/users, /products).
 *   - Only successful (HTTP 200) JSON responses.
 *   - Health endpoints (`/health`) and the gateway root are NOT
 *     cached — they must always reflect live service state.
 *
 * REQUEST FLOW
 * ------------
 *   ┌──────────────┐
 *   │  cache GET   │──────────────┐  (Redis hit → respond immediately)
 *   └──────┬───────┘              │
 *          │ cache miss           ▼
 *          ▼            res.json()/res.send() is intercepted,
 *   [proxyMiddleware] →  response stored in Redis, then sent
 *
 * WRITE INVALIDATION
 * ------------------
 *   Any mutating request (POST/PUT/PATCH/DELETE) to a cached
 *   service prefix purges that service's cache keys first, so stale
 *   data is never served after a write.
 *
 *   NOTE: The current microservices expose no write endpoints for
 *   /users or /products (data is in-memory mock data). The hook is
 *   still wired up here so the moment a write endpoint is added it
 *   is invalidated automatically — no gateway change required.
 *
 * GRACEFUL DEGRADATION
 * --------------------
 *   If Redis is down, `cacheGet` returns null and `cacheSet` no-ops,
 *   so every request simply falls through to the proxy (no caching,
 *   no errors).
 *
 * CACHE KEY
 * ---------
 *   `gateway:GET:/users?role=admin` — method + full URL (query
 *   included). User identity is intentionally NOT part of the key:
 *   this gateway caches the shared mock data, which is identical for
 *   every authenticated user. If user-specific data were cached,
 *   the key would need to include the x-user-id header.
 * ============================================================
 */

// Services whose GET responses are safe to cache at the gateway.
const CACHEABLE_SERVICES = [
  { pathPrefix: '/users',    serviceName: 'User Service' },
  { pathPrefix: '/products', serviceName: 'Product Service' }
];

const buildCacheKey = (req) => `gateway:${req.method}:${req.originalUrl}`;

const isHealthRequest = (req) => req.path.endsWith('/health');

export const cacheMiddleware = async (req, res, next) => {
  const service = CACHEABLE_SERVICES.find((s) => req.path.startsWith(s.pathPrefix));

  // ── 1. Write invalidation ─────────────────────────────────────────────
  // Any non-GET request to a cached service purges its keys before the
  // write is forwarded, guaranteeing the next GET re-caches fresh data.
  if (service && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const pattern = `gateway:GET:${service.pathPrefix}*`;
    const deleted = await invalidateCachePattern(pattern);
    if (deleted > 0) {
      console.log(`[Cache] Invalidated ${deleted} key(s) for ${service.serviceName} (${req.method} ${req.originalUrl})`);
    }
    return next();
  }

  // ── 2. Only cacheable GETs reach the cache logic ──────────────────────
  const isCacheable = req.method === 'GET' && !!service && !isHealthRequest(req);
  if (!isCacheable) {
    return next();
  }

  const key = buildCacheKey(req);

  // ── 3. Cache hit — serve straight from Redis, proxy is never called ──
  const cached = await cacheGet(key);
  if (cached && cached.status === 200) {
    console.log(`[Cache] HIT  → ${req.method} ${req.originalUrl}`);
    res.set('x-cache', 'HIT');
    return cached.isJson
      ? res.status(cached.status).json(cached.body)
      : res.status(cached.status).send(cached.body);
  }

  // ── 4. Cache miss — forward to the proxy, capture the response ────────
  console.log(`[Cache] MISS → ${req.method} ${req.originalUrl}`);
  res.set('x-cache', 'MISS');

  let captured = false;
  const originalJson = res.json.bind(res);
  const originalSend = res.send.bind(res);

  // Store the response once, as soon as the proxy writes it.
  const capture = (body) => {
    if (captured || res.statusCode !== 200) return;
    captured = true;
    const isJson = typeof body === 'object' && body !== null;
    cacheSet(key, { status: 200, body, isJson }, config.redis.ttlSeconds);
  };

  res.json = (body) => {
    capture(body);
    return originalJson(body);
  };

  res.send = (body) => {
    capture(body);
    return originalSend(body);
  };

  next();
};
