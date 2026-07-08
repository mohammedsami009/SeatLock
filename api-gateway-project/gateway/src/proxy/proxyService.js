import { config } from '../config/index.js';

/**
 * Route table: maps gateway path prefixes to backend microservices.
 *
 * WHY a route table instead of if-else chains?
 *   - Single source of truth for all proxy routes.
 *   - Easy to add new services in future phases (Redis, Kafka, etc.)
 *   - `pathPrefix` is what the frontend/client sends.
 *   - `stripPrefix` tells the proxy to remove that prefix before forwarding.
 *
 * Example:
 *   Client  → GET /auth/login
 *   Gateway → GET http://localhost:5001/login  (strips '/auth')
 *
 *   Client  → GET /users/1
 *   Gateway → GET http://localhost:5002/users/1  (keeps full path)
 */
const ROUTE_TABLE = [
  {
    pathPrefix: '/auth',
    serviceName: 'Auth Service',
    targetBase: () => config.authServiceUrl,
    // The auth service mounts routes at the root level (/login, /register, /health)
    // so we strip /auth before forwarding.
    stripPrefix: '/auth'
  },
  {
    pathPrefix: '/users',
    serviceName: 'User Service',
    targetBase: () => config.userServiceUrl,
    // The user service mounts routes at /users, so we forward the full path as-is.
    stripPrefix: ''
  },
  {
    pathPrefix: '/products',
    serviceName: 'Product Service',
    targetBase: () => config.productServiceUrl,
    // Same pattern as user service.
    stripPrefix: ''
  }
];

/**
 * Resolves which microservice should handle the incoming request path.
 *
 * @param {string} path - Incoming Express req.path (e.g. '/auth/login', '/users/5')
 * @returns {{ serviceName: string, targetUrl: string } | null}
 */
export const resolveTarget = (path) => {
  for (const route of ROUTE_TABLE) {
    if (path.startsWith(route.pathPrefix)) {
      // Rewrite: strip the gateway-level prefix to get the service-level path
      const servicePath = route.stripPrefix
        ? path.slice(route.stripPrefix.length) || '/'
        : path;

      return {
        serviceName: route.serviceName,
        targetUrl: `${route.targetBase()}${servicePath}`
      };
    }
  }
  // No match → let Express continue to its own route handlers (e.g. GET /)
  return null;
};

/**
 * Prints a structured execution log for every proxied request.
 * This gives full visibility into what the gateway is doing on every hop.
 */
const printLog = ({ method, originalUrl, targetService, targetUrl, responseStatus, executionTime }) => {
  console.log('\n--------------------------------');
  console.log('  Incoming Request');
  console.log(`  Method      : ${method}`);
  console.log(`  Original URL: ${originalUrl}`);
  console.log(`  Target      : ${targetService}`);
  console.log(`  Forwarding  → ${targetUrl}`);
  console.log(`  Status      : ${responseStatus}`);
  console.log(`  Time        : ${executionTime} ms`);
  console.log('--------------------------------\n');
};

/**
 * Express middleware — the core of the reverse proxy.
 *
 * Flow for every request:
 *   1. Inspect the incoming path.
 *   2. Resolve which microservice owns that path.
 *   3. Copy headers, method, and body.
 *   4. Use native fetch() to forward the request to the target service.
 *   5. Stream the response (status + body) back to the original client.
 *   6. Log the full round-trip details to the terminal.
 *
 * The client (browser / frontend) only ever talks to port 5000.
 * It has NO knowledge of ports 5001, 5002, or 5003.
 */
export const proxyMiddleware = async (req, res, next) => {
  // Pass the root health/info route to the local gateway controller
  if (req.path === '/' && req.method === 'GET') {
    return next();
  }

  // Resolve which microservice should handle this request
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

  const method     = req.method;
  const originalUrl = req.originalUrl;
  const { serviceName } = target;

  try {
    // ----------------------------------------------------------------
    // Build forwarded headers
    // We copy the client's headers but drop hop-by-hop headers that
    // must not be forwarded between proxies (RFC 7230 §6.1).
    // ----------------------------------------------------------------
    const HOP_BY_HOP = new Set(['host', 'connection', 'content-length', 'keep-alive',
                                 'proxy-authenticate', 'proxy-authorization', 'te',
                                 'trailer', 'transfer-encoding', 'upgrade']);
    const forwardedHeaders = {};
    for (const [key, value] of Object.entries(req.headers)) {
      if (!HOP_BY_HOP.has(key.toLowerCase())) {
        forwardedHeaders[key] = value;
      }
    }

    // Build the fetch options object — this is the outgoing request to the microservice
    const fetchOptions = { method, headers: forwardedHeaders };

    // Forward the request body for mutating methods (POST / PUT / PATCH)
    if (['POST', 'PUT', 'PATCH'].includes(method) && req.body && Object.keys(req.body).length > 0) {
      fetchOptions.body = JSON.stringify(req.body);
      // Ensure downstream service knows to expect JSON
      fetchOptions.headers['content-type'] = 'application/json';
    }

    // ----------------------------------------------------------------
    // Forward the request to the target microservice
    // Using Node 18+ native fetch — no extra libraries needed.
    // ----------------------------------------------------------------
    const serviceResponse = await fetch(finalTargetUrl, fetchOptions);

    // Read response body based on content type
    const contentType = serviceResponse.headers.get('content-type') || '';
    const responseBody = contentType.includes('application/json')
      ? await serviceResponse.json()
      : await serviceResponse.text();

    const responseStatus  = `${serviceResponse.status} ${serviceResponse.statusText || ''}`.trim();
    const executionTime   = Date.now() - startTime;

    // Log the completed round-trip
    printLog({ method, originalUrl, targetService: serviceName, targetUrl: finalTargetUrl, responseStatus, executionTime });

    // ----------------------------------------------------------------
    // Return the microservice response back to the original client.
    // The client sees EXACTLY what the microservice sent — the gateway
    // is completely transparent.
    // ----------------------------------------------------------------
    res.status(serviceResponse.status);
    if (typeof responseBody === 'object') {
      res.json(responseBody);
    } else {
      res.send(responseBody);
    }

  } catch (error) {
    // ----------------------------------------------------------------
    // Network / connection error — the target service is unreachable.
    // Return 503 so the client knows the service is down, not the gateway.
    // We NEVER crash the gateway process here.
    // ----------------------------------------------------------------
    const executionTime = Date.now() - startTime;
    printLog({
      method,
      originalUrl,
      targetService: serviceName,
      targetUrl: finalTargetUrl,
      responseStatus: `503 Service Unavailable — ${error.message}`,
      executionTime
    });

    res.status(503).json({
      success: false,
      message: 'Target service unavailable'
    });
  }
};
