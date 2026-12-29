import rateLimit from 'express-rate-limit';
import { config } from '../config/index.js';

/**
 * ============================================================
 * Phase 4 — Centralized Rate Limiting
 * ============================================================
 *
 * WHY AT THE GATEWAY?
 * -------------------
 * Rate limiting is a cross-cutting concern. Applied once at the
 * gateway it protects EVERY downstream microservice without each
 * one needing its own limiter (and its own configuration).
 *
 * WHAT IT DOES
 * ------------
 *   - Limits each client (by IP) to `maxRequests` per `windowMs`.
 *   - Both values are driven by environment variables
 *     (RATE_LIMIT_WINDOW_MINUTES, RATE_LIMIT_MAX_REQUESTS).
 *   - Responds with `429 Too Many Requests` + a JSON body matching
 *     the project's `{ success: false, message }` error convention.
 *   - Emits standard `RateLimit-*` headers so clients can read their
 *     remaining quota.
 *
 * HEALTH ENDPOINTS
 * ----------------
 * Health probes (`/health`, `GET /`) are exempt. Otherwise the
 * frontend's health polling and Docker healthchecks would consume
 * the shared quota and trip the limiter.
 * ============================================================
 */

// Requests that should never count towards a client's quota.
const shouldSkip = (req) => {
  if (req.method === 'GET') {
    if (req.path === '/') return true;                 // Gateway root status
    if (req.path.endsWith('/health')) return true;     // Service health probes
  }
  return false;
};

// HTTP 429 response — JSON so the frontend can parse the failure.
const onLimitExceeded = (req, res) => {
  const resetTime = req.rateLimit?.resetTime;
  const retryAfterSeconds = resetTime
    ? Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000))
    : null;

  console.log(`[RateLimit] 429 — ${req.method} ${req.originalUrl} (limit: ${req.rateLimit?.limit ?? config.rateLimit.maxRequests})`);

  res.status(429).json({
    success: false,
    message: 'Too many requests, please try again later.',
    retryAfterSeconds
  });
};

export const rateLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  limit: config.rateLimit.maxRequests,
  standardHeaders: 'draft-7',   // standardized RateLimit-* headers
  legacyHeaders: false,         // drop the legacy X-RateLimit-* headers
  skip: shouldSkip,
  handler: onLimitExceeded
});
console.log(config.rateLimit);