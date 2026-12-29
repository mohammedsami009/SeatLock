import { config } from '../config/index.js';
import { createRoundRobin } from '../loadBalancer/roundRobin.js';

/**
 * ============================================================
 * Proxy Service — Reverse Proxy Core
 * ============================================================
 *
 * ROUTE TABLE
 * -----------
 * Maps incoming gateway path prefixes to backend microservices.
 *
 * TWO TYPES OF ROUTES:
 *
 *   1. Single-instance route (Auth, Product):
 *        targetBase: () => 'http://...'
 *      → Forwarded directly, no load balancing.
 *
 *   2. Multi-instance route (User Service — Phase 2B):
 *        targets: ['http://...', 'http://...', 'http://...']
 *        balancer: createRoundRobin(targets)
 *      → resolveTarget() calls balancer.getNext() on every request.
 *
 * This discriminator pattern keeps Auth & Product routes completely
 * untouched while enabling load balancing for User Service only.
 * Future services can adopt either pattern with zero changes here.
 *
 * STRIP PREFIX
 * ------------
 *   Client  → GET /auth/login
 *   Gateway → GET http://localhost:5001/login   (strips '/auth')
 *
 *   Client  → GET /users/1
 *   Gateway → GET http://localhost:5002/users/1 (keeps full path)
 * ============================================================
 */

// ── Build the User Service balancer once at startup ──────────────────────────
// The balancer is created here so it persists across all requests.
// currentIndex survives inside the closure — not reset on every request.
const userServiceBalancer = createRoundRobin(config.userServiceUrls);

// Log which instances the gateway will distribute across
console.log('\n[Gateway] User Service Load Balancer Initialized');
console.log(`[Gateway] Pool: ${config.userServiceUrls.join(' | ')}`);
console.log('[Gateway] Algorithm: Round Robin\n');

// ── Route Table ───────────────────────────────────────────────────────────────
const ROUTE_TABLE = [
  // ── Auth Service — single instance ────────────────────────────────────────
  {
    pathPrefix: '/auth',
    serviceName: 'Auth Service',
    // targetBase: function means single-instance — forward directly
    targetBase: () => config.authServiceUrl,
    stripPrefix: '/auth'
  },

  // ── User Service — multiple instances (Round Robin) ───────────────────────
  {
    pathPrefix: '/users',
    serviceName: 'User Service',
    // targets: array signals multi-instance → use the balancer below
    targets: config.userServiceUrls,
    balancer: userServiceBalancer,
    stripPrefix: ''
  },

  // ── Product Service — single instance ─────────────────────────────────────
  {
    pathPrefix: '/products',
    serviceName: 'Product Service',
    targetBase: () => config.productServiceUrl,
    stripPrefix: ''
  }
];

/**
 * Resolves which microservice instance should handle the incoming request.
 *
 * DISCRIMINATOR LOGIC:
 *   - Route has `balancer`  → multi-instance → call balancer.getNext()
 *   - Route has `targetBase` → single instance → call targetBase()
 *
 * @param {string} path - Express req.path (e.g. '/auth/login', '/users/5')
 * @returns {{ serviceName: string, targetUrl: string, instanceLabel: string } | null}
 */
export const resolveTarget = (path) => {
  for (const route of ROUTE_TABLE) {
    if (path.startsWith(route.pathPrefix)) {
      // Rewrite: strip the gateway-level prefix to get the service-level path
      const servicePath = route.stripPrefix
        ? path.slice(route.stripPrefix.length) || '/'
        : path;

      // ── Multi-instance route (Round Robin) ────────────────────────────────
      if (route.balancer) {
        const { url, instanceNumber } = route.balancer.getNext();
        return {
          serviceName: route.serviceName,
          targetUrl: `${url}${servicePath}`,
          instanceLabel: `${route.serviceName} #${instanceNumber}`,
          instanceUrl: url
        };
      }

      // ── Single-instance route (direct forward) ────────────────────────────
      const baseUrl = route.targetBase();
      return {
        serviceName: route.serviceName,
        targetUrl: `${baseUrl}${servicePath}`,
        instanceLabel: route.serviceName,
        instanceUrl: baseUrl
      };
    }
  }

  // No route matched → fall through to Express's own handlers (404, etc.)
  return null;
};

/**
 * Structured terminal log for every proxied request.
 *
 * FORMAT (single instance):
 *   ┌─ Incoming Request ───────────────────────────────
 *   │  Method       : GET
 *   │  Original URL : /products/1
 *   │  Target       : Product Service
 *   │  Forwarding  → http://localhost:5003/products/1
 *   │  Status       : 200 OK
 *   │  Time         : 12 ms
 *   └──────────────────────────────────────────────────
 *
 * FORMAT (round-robin instance — extra "Selected Instance" line):
 *   ┌─ Incoming Request ───────────────────────────────
 *   │  Method          : GET
 *   │  Original URL    : /users
 *   │  Selected        : User Service #2
 *   │  Instance URL    : http://localhost:5004
 *   │  Forwarding     → http://localhost:5004/users
 *   │  Status          : 200 OK
 *   │  Time            : 42 ms
 *   └──────────────────────────────────────────────────
 */
const printLog = ({
  method,
  originalUrl,
  targetService,
  instanceLabel,
  instanceUrl,
  targetUrl,
  responseStatus,
  executionTime,
  isLoadBalanced,
  user
}) => {
  console.log('\n┌─ Incoming Request ───────────────────────────────');
  console.log(`│  Method          : ${method}`);
  console.log(`│  Original URL    : ${originalUrl}`);
  
  if (user) {
    console.log(`│  User            : ${user.email || user.userId} (${user.role || 'user'})`);
  }

  if (isLoadBalanced) {
    // Show the selected instance prominently for load-balanced routes
    console.log(`│`);
    console.log(`│  ⚖  Selected      : ${instanceLabel}`);
    console.log(`│     Instance URL  : ${instanceUrl}`);
    console.log(`│`);
  } else {
    console.log(`│  Target          : ${targetService}`);
  }

  console.log(`│  Forwarding     → ${targetUrl}`);
  console.log(`│  Status          : ${responseStatus}`);
  console.log(`│  Time            : ${executionTime} ms`);
  console.log('└──────────────────────────────────────────────────\n');
};

/**
 * Express middleware — the core of the reverse proxy.
 *
 * Flow for every request:
 *   1. Inspect the incoming path.
 *   2. resolveTarget() picks the right microservice instance.
 *      - Single-instance: direct forward
 *      - Multi-instance: Round Robin selects the next server
 *   3. Copy headers (excluding hop-by-hop), method, and body.
 *   4. Use native fetch() to forward to the selected target.
 *   5. Stream the response (status + body) back to the client.
 *   6. Log the full round-trip to the terminal.
 *
 * The client (browser / frontend) only ever talks to port 5000.
 * It has NO knowledge of ports 5002, 5004, or 5005.
 */
export const proxyMiddleware = async (req, res, next) => {
  // Pass the root health/info route to the local gateway controller
  if (req.path === '/' && req.method === 'GET') {
    return next();
  }

  // Resolve which microservice instance should handle this request
  const target = resolveTarget(req.path);

  // If no route matched, fall through to Express's own handlers (404, etc.)
  if (!target) {
    return next();
  }

  const startTime = Date.now();

  // Preserve any query string parameters (e.g. /users?role=admin)
  const queryString = req.originalUrl.includes('?')
    ? req.originalUrl.slice(req.originalUrl.indexOf('?'))
    : '';
  const finalTargetUrl = `${target.targetUrl}${queryString}`;

  const method      = req.method;
  const originalUrl = req.originalUrl;

  // Determine whether this route used round-robin selection
  const isLoadBalanced = !!target.instanceLabel && target.instanceLabel !== target.serviceName;

  try {
    // ------------------------------------------------------------------
    // Build forwarded headers
    // Drop hop-by-hop headers that must not be forwarded between proxies
    // (RFC 7230 §6.1).
    // ------------------------------------------------------------------
    const HOP_BY_HOP = new Set([
      'host', 'connection', 'content-length', 'keep-alive',
      'proxy-authenticate', 'proxy-authorization', 'te',
      'trailer', 'transfer-encoding', 'upgrade', 'authorization'
    ]);

    const forwardedHeaders = {};
    for (const [key, value] of Object.entries(req.headers)) {
      if (!HOP_BY_HOP.has(key.toLowerCase())) {
        forwardedHeaders[key] = value;
      }
    }

    // Inject user context headers if authenticated
    if (req.user) {
      if (req.user.userId) forwardedHeaders['x-user-id'] = req.user.userId;
      if (req.user.email) forwardedHeaders['x-user-email'] = req.user.email;
      if (req.user.role) forwardedHeaders['x-user-role'] = req.user.role;
    }

    // Build the fetch options — the outgoing request to the microservice
    const fetchOptions = { method, headers: forwardedHeaders };

    // Forward the body for mutating methods (POST / PUT / PATCH)
    if (['POST', 'PUT', 'PATCH'].includes(method) && req.body && Object.keys(req.body).length > 0) {
      fetchOptions.body = JSON.stringify(req.body);
      fetchOptions.headers['content-type'] = 'application/json';
    }

    // ------------------------------------------------------------------
    // Forward the request to the selected microservice instance.
    // Using Node 18+ native fetch — no extra libraries needed.
    // ------------------------------------------------------------------
    const serviceResponse = await fetch(finalTargetUrl, fetchOptions);

    // Read response body based on content type
    const contentType  = serviceResponse.headers.get('content-type') || '';
    const responseBody = contentType.includes('application/json')
      ? await serviceResponse.json()
      : await serviceResponse.text();

    const responseStatus = `${serviceResponse.status} ${serviceResponse.statusText || ''}`.trim();
    const executionTime  = Date.now() - startTime;

    // Log the completed round-trip
    printLog({
      method,
      originalUrl,
      targetService:  target.serviceName,
      instanceLabel:  target.instanceLabel,
      instanceUrl:    target.instanceUrl,
      targetUrl:      finalTargetUrl,
      responseStatus,
      executionTime,
      isLoadBalanced,
      user: req.user
    });

    // ------------------------------------------------------------------
    // Return the microservice response back to the original client.
    // The client sees exactly what the microservice sent — the gateway
    // is completely transparent.
    // ------------------------------------------------------------------
    res.status(serviceResponse.status);
    if (typeof responseBody === 'object') {
      res.json(responseBody);
    } else {
      res.send(responseBody);
    }

  } catch (error) {
    // ------------------------------------------------------------------
    // Network / connection error — the target service is unreachable.
    // Return 503 so the client knows the service is down, not the gateway.
    // The gateway process is NEVER crashed here.
    // ------------------------------------------------------------------
    const executionTime = Date.now() - startTime;
    printLog({
      method,
      originalUrl,
      targetService:  target.serviceName,
      instanceLabel:  target.instanceLabel,
      instanceUrl:    target.instanceUrl,
      targetUrl:      finalTargetUrl,
      responseStatus: `503 Service Unavailable — ${error.message}`,
      executionTime,
      isLoadBalanced,
      user: req.user
    });

    res.status(503).json({
      success: false,
      message: 'Target service unavailable'
    });
  }
};
