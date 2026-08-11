# API Gateway — Microservices Monorepo

A production-quality, educational API Gateway project built from scratch using **Node.js**, **Express**, and **React**. This project implements a full reverse proxy without any third-party proxy libraries — and now includes **manual Round Robin Load Balancing** (Phase 2B), **centralized Rate Limiting** (Phase 4), and **Redis Caching** (Phase 5).

---

## Project Structure

```
api-gateway-project/
├── gateway/          → API Gateway / Reverse Proxy  (Port 5000)
│   └── src/
│       ├── config/           → Environment & service URLs
│       ├── loadBalancer/
│       │   └── roundRobin.js → Round Robin algorithm (Phase 2B)
│       ├── proxy/
│       │   └── proxyService.js → Reverse proxy middleware
│       ├── middleware/
│       │   ├── authMiddleware.js → JWT authentication (Phase 3)
│       │   ├── rateLimiter.js    → Centralized rate limiting (Phase 4)
│       │   └── cacheMiddleware.js → Redis GET caching (Phase 5)
│       ├── routes/           → Gateway-level routes
│       ├── controllers/      → Gateway controllers
│       ├── services/
│       │   └── redisClient.js → Redis client w/ graceful fallback (Phase 5)
│       ├── utils/            → Helpers
│       ├── app.js            → Express app setup
│       └── server.js         → Server entry point
├── auth-service/     → Authentication microservice  (Port 5001)
├── user-service/     → User Service Instance #1     (Port 5002)
├── user-service-2/   → User Service Instance #2     (Port 5004)
├── user-service-3/   → User Service Instance #3     (Port 5005)
├── product-service/  → Product catalog microservice (Port 5003)
├── frontend/         → React developer dashboard    (Port 3000)
├── redis/            → Redis 7 cache container      (Port 6379, Phase 5)
├── package.json      → npm workspaces root
├── .env.example      → Environment template
└── README.md
```

---

## Quick Start

```bash
# 1. Install all dependencies (run once from root)
npm install

# 2. Start ALL services concurrently
npm run dev

# 3. Open the developer dashboard
# → http://localhost:3000
```

Run individual services:

| Command                  | Service                    | Port |
|--------------------------|----------------------------|------|
| `npm run dev:gateway`    | Gateway                    | 5000 |
| `npm run dev:auth`       | Auth Service               | 5001 |
| `npm run dev:user`       | User Service Instance #1   | 5002 |
| `npm run dev:user2`      | User Service Instance #2   | 5004 |
| `npm run dev:user3`      | User Service Instance #3   | 5005 |
| `npm run dev:product`    | Product Service            | 5003 |
| `npm run dev:frontend`   | React Frontend             | 3000 |

> **Note:** Redis is **optional** for local dev. If a Redis server is running (e.g. `docker compose up redis`, or a local `redis-server` on `localhost:6379`), Phase 5 caching activates automatically. Without Redis the gateway degrades gracefully and serves every request — just without caching.

---

## Architecture

```
          ┌──────────────┐
          │   Frontend   │
          │  (React App) │
          │  Port 3000   │
          └──────┬───────┘
                 │
                 │  http://localhost:5000
                 │
          ┌──────▼───────┐
          │   Gateway    │
          │  (Express)   │
          │  Port 5000   │
          └──┬───┬───┬───┘
             │   │   │
     ┌───────┘   │   └───────┐
     │           │           │
     ▼           ▼           ▼
 ┌───────┐  ┌────────────────────────────────────┐  ┌───────────┐
 │ Auth  │  │       User Service Pool            │  │ Product   │
 │Service│  │                                    │  │ Service   │
 │ :5001 │  │  Instance #1  #2       #3          │  │  :5003    │
 │       │  │   :5002     :5004    :5005         │  │           │
 └───────┘  └────────────────────────────────────┘  └───────────┘
                        ▲
                        │
                  Round Robin
                  Load Balancer
```

- **Frontend** calls only `http://localhost:5000` — it never knows multiple User Service instances exist.
- **Gateway** inspects the path, resolves the target service, and forwards the request.
- **User Service** runs 3 identical instances. The gateway distributes traffic across them using Round Robin.
- **Auth Service** and **Product Service** remain single-instance (no load balancing).
- **Redis** stores cached GET responses (Phase 5) so the gateway can answer repeated reads without re-contacting the microservices.

---

## Phase 2: Reverse Proxy

### 1. What Is a Reverse Proxy?

A **reverse proxy** is a server that sits in front of one or more backend services and forwards client requests to the appropriate one. From the client's perspective, it is talking to a single server — it has no knowledge of what is behind it.

```
                  ┌─────────────────────────────────┐
 Browser          │         API GATEWAY              │        Backend
 :3000    ──────▶ │   Reverse Proxy  :5000           │──▶  Auth    :5001
                  │                                  │──▶  User    :5002
                  │                                  │──▶  Product :5003
                  └─────────────────────────────────┘
```

A **forward proxy** (like a VPN) hides the *client* from the server.  
A **reverse proxy** hides the *servers* from the client.

---

### 2. How Requests Travel

Below is the full lifecycle of a single request:

```
[Browser]
   │
   │  POST http://localhost:5000/auth/login
   │  { "email": "...", "password": "..." }
   │
   ▼
[Gateway — Port 5000]
   │
   ├─ proxyMiddleware intercepts the request
   ├─ resolveTarget('/auth/login') matches ROUTE_TABLE → Auth Service
   ├─ Strips '/auth' prefix → rewrites path to '/login'
   ├─ Copies HTTP method, headers, and JSON body
   ├─ Calls fetch('http://localhost:5001/login', { method, headers, body })
   │
   ▼
[Auth Service — Port 5001]
   │
   ├─ Processes the /login route
   ├─ Returns: 200 OK { success: true, token: "..." }
   │
   ▼
[Gateway — Port 5000]
   │
   ├─ Receives 200 response from Auth Service
   ├─ Logs the round-trip (method, URL, status, time)
   ├─ Forwards the exact response back to the browser
   │
   ▼
[Browser]
   │
   └─ Receives: 200 OK { success: true, token: "..." }
      (Never knew port 5001 existed)
```

---

### 3. Why Clients Should Never Call Microservices Directly

| Reason | Explanation |
|--------|-------------|
| **Security** | Backend ports should never be exposed to the internet. The gateway is the only public-facing surface. |
| **Decoupling** | Services can be renamed, moved, or replaced without updating every client. |
| **Single Entry Point** | CORS, authentication, rate limiting, and logging are applied once at the gateway, not duplicated in every service. |
| **Observability** | All traffic is logged in one place. You get a complete picture of system activity. |
| **Scalability** | Services can be load-balanced or migrated behind the gateway without any client changes. |

---

### 4. How This Custom Implementation Works Internally

This project implements the reverse proxy using **only Express and Node's native `fetch` API** (available in Node.js v18+). No `http-proxy-middleware`, `nginx`, or any other proxy library is used.

#### Route Resolution — `gateway/src/proxy/proxyService.js`

```js
const ROUTE_TABLE = [
  { pathPrefix: '/auth',     serviceName: 'Auth Service',    stripPrefix: '/auth' },
  { pathPrefix: '/users',    serviceName: 'User Service',    stripPrefix: '' },
  { pathPrefix: '/products', serviceName: 'Product Service', stripPrefix: '' },
];
```

The `resolveTarget()` function iterates the route table and matches the incoming path prefix. For Auth, it strips `/auth` before forwarding (because auth-service mounts routes at `/`, not `/auth`). For User and Product, the path is forwarded as-is.

#### Request Forwarding

```js
// Forward the request using Node 18+ native fetch
const serviceResponse = await fetch(finalTargetUrl, {
  method: req.method,
  headers: forwardedHeaders, // hop-by-hop headers removed (RFC 7230)
  body: JSON.stringify(req.body) // only for POST/PUT/PATCH
});
```

Key details:
- **Hop-by-hop headers** (`host`, `connection`, `transfer-encoding`, etc.) are stripped per RFC 7230 §6.1 before forwarding.
- **Query parameters** are preserved by appending them to the target URL.
- The **exact status code and body** from the microservice is returned to the client.

#### Error Handling

If a microservice is down (`ECONNREFUSED`), `fetch()` throws. The proxy catches this, logs the failure, and returns:

```json
HTTP 503 Service Unavailable
{ "success": false, "message": "Target service unavailable" }
```

The gateway **never crashes** — it continues serving other services normally.

#### Terminal Log Output

Every proxied request prints:

```
--------------------------------
  Incoming Request
  Method      : POST
  Original URL: /auth/login
  Target      : Auth Service
  Forwarding  → http://localhost:5001/login
  Status      : 200 OK
  Time        : 118 ms
--------------------------------
```

---

## Gateway Routing Rules

| Client Request              | Forwards To                                               |
|-----------------------------|-----------------------------------------------------------|
| `POST /auth/register`       | `http://localhost:5001/register`                          |
| `POST /auth/login`          | `http://localhost:5001/login`                             |
| `GET  /auth/health`         | `http://localhost:5001/health`                            |
| `GET  /users`               | `http://localhost:5002 or 5004 or 5005/users` (Round Robin) |
| `GET  /users/:id`           | `http://localhost:5002 or 5004 or 5005/users/:id` (Round Robin) |
| `GET  /users/health`        | `http://localhost:5002 or 5004 or 5005/users/health` (Round Robin) |
| `GET  /products`            | `http://localhost:5003/products`                          |
| `GET  /products/:id`        | `http://localhost:5003/products/:id`                      |
| `GET  /products/health`     | `http://localhost:5003/products/health`                   |
| `GET  /`                    | Handled locally by the gateway                            |

---

## Phase 2B: Round Robin Load Balancing

### 1. What is Load Balancing?

**Load Balancing** is the process of distributing incoming network traffic across multiple servers so that no single server bears too much load.

### 2. Why Do We Need Multiple Service Instances?

Imagine a single User Service handling 10,000 requests per second. Eventually it will:
- Run out of memory
- Respond slowly
- Crash entirely

By running **multiple instances** of the same service, we can:

| Benefit | Explanation |
|---------|------------|
| **Higher throughput** | 3 servers handle 3× the traffic of one server |
| **Fault tolerance** | If one instance crashes, the others keep serving |
| **Horizontal scaling** | Add more instances instead of buying bigger hardware |
| **Zero downtime deploys** | Roll instances out one at a time |

A **load balancer** sits in front of the pool and decides which instance handles each request.

---

### 3. How Round Robin Works

Round Robin is the simplest load-balancing algorithm. It works like dealing cards in a card game:

```
Targets:  [Server A, Server B, Server C]

Request 1  →  Server A
Request 2  →  Server B
Request 3  →  Server C
Request 4  →  Server A   ← wraps back to the start
Request 5  →  Server B
Request 6  →  Server C
Request 7  →  Server A
...
```

Every server gets an **equal share** of traffic. The algorithm cycles through the list indefinitely.

#### The Algorithm (Pseudocode)

```
currentIndex = 0
targets = [A, B, C]

function getNext():
    selected = targets[currentIndex]
    currentIndex = (currentIndex + 1) % targets.length
    return selected
```

The **modulo operator (`%`)** is the key — it wraps the index back to `0` after the last server.

---

### 4. How Our Implementation Selects the Next Server

#### File Structure

```
gateway/
  src/
    loadBalancer/
      roundRobin.js      ← The Round Robin algorithm (factory function)
    config/
      index.js           ← Service URLs (including the User Service pool)
    proxy/
      proxyService.js    ← Reverse proxy middleware (calls the load balancer)
```

#### Factory Function Pattern

The load balancer uses a **factory function** — `createRoundRobin(targets)` — instead of a class or global variable.

```javascript
const balancer = createRoundRobin([
  'http://localhost:5002',
  'http://localhost:5004',
  'http://localhost:5005',
]);

balancer.getNext();  // → { url: 'http://localhost:5002', instanceNumber: 1 }
balancer.getNext();  // → { url: 'http://localhost:5004', instanceNumber: 2 }
balancer.getNext();  // → { url: 'http://localhost:5005', instanceNumber: 3 }
balancer.getNext();  // → { url: 'http://localhost:5002', instanceNumber: 1 } ← wraps
```

Benefits of the factory pattern:
- **Encapsulation**: `currentIndex` is private inside a closure — no one can tamper with it.
- **Reusability**: Each service can have its own independent balancer.
- **Testability**: Easy to create a balancer with test data and assert the rotation.
- **Extensibility**: Future algorithms (Weighted Round Robin, Least Connections) can expose the same `{ getNext, getState, reset }` interface.

#### Proxy Discriminator

In `proxyService.js`, the `ROUTE_TABLE` uses a **discriminator pattern**:

- Routes with a `balancer` property → **multi-instance** → round robin selects the next server.
- Routes with a `targetBase` property → **single-instance** → forwarded directly.

```
Client Request
       ↓
proxyMiddleware
       ↓
resolveTarget()
       ↓
┌──────────────────────────────┐
│ Service has one instance?    │──Yes──→ Forward normally
│ Service has multiple         │
│ instances?                   │──Yes──→ Call Round Robin
└──────────────────────────────┘               ↓
                                        Get next instance
                                               ↓
                                        Forward request
```

#### Step-by-Step Request Flow

```
1. Client sends GET /users to http://localhost:5000

2. Gateway proxyMiddleware intercepts the request

3. resolveTarget('/users') is called
   → Finds the User Service route in ROUTE_TABLE
   → Detects it has a `balancer` (multi-instance)
   → Calls balancer.getNext()

4. Round Robin returns:
   { url: 'http://localhost:5004', instanceNumber: 2 }

5. Gateway forwards the request:
   GET http://localhost:5004/users

6. User Service Instance #2 responds with user data

7. Gateway relays the response back to the client

8. Terminal log shows:
   ┌─ Incoming Request ───────────────────────────────
   │  Method          : GET
   │  Original URL    : /users
   │
   │  ⚖  Selected      : User Service #2
   │     Instance URL  : http://localhost:5004
   │
   │  Forwarding     → http://localhost:5004/users
   │  Status          : 200 OK
   │  Time            : 42 ms
   └──────────────────────────────────────────────────
```

---

### 5. Advantages and Limitations of Round Robin

#### ✅ Advantages

| Advantage | Details |
|-----------|---------|
| **Simple** | Easy to understand, implement, and debug |
| **Fair** | Every instance gets an exactly equal share of requests |
| **Predictable** | The rotation order is deterministic |
| **No state needed** | Only a single integer counter — no databases or shared storage |
| **Fast** | O(1) per request — zero overhead |

#### ⚠️ Limitations

| Limitation | Details |
|------------|---------|
| **Ignores server load** | A busy server and an idle server get the same traffic |
| **Ignores response time** | Slow instances aren't skipped or deprioritized |
| **No health checks** | If one instance crashes, requests still rotate to it (503 errors) |
| **Unequal work** | If requests have very different processing times, some servers will be overloaded |
| **Stateless** | Session affinity (sticky sessions) is not supported |

#### When to use Round Robin

- ✅ All instances have **equal capacity** (same CPU, same memory)
- ✅ Requests are **roughly equal** in processing cost
- ✅ You want the **simplest possible** load balancing
- ❌ NOT suitable when instances have different hardware specs (use Weighted Round Robin)
- ❌ NOT suitable when you need session stickiness (use IP Hash or Cookie-based routing)

---

## Testing Round Robin

Send 6 consecutive GET requests:

```bash
curl http://localhost:5000/users
curl http://localhost:5000/users
curl http://localhost:5000/users
curl http://localhost:5000/users
curl http://localhost:5000/users
curl http://localhost:5000/users
```

Watch the gateway terminal — you'll see the rotation:
1. → User Service #1 (port 5002)
2. → User Service #2 (port 5004)
3. → User Service #3 (port 5005)
4. → User Service #1 (port 5002) ← wraps
5. → User Service #2 (port 5004)
6. → User Service #3 (port 5005)

Each response also includes a `servedBy` field confirming which instance handled it.

> **Phase 5 note:** since Phase 5 caches `GET /users`, repeated *identical* requests within the cache window return the cached response (always the same `servedBy`). To observe Round Robin rotation, hit `/users/health` (never cached) or append a unique query parameter, e.g. `curl "http://localhost:5000/users?t=2"`.

---

## Environment Variables

Each service uses a `.env` file for port configuration.

**`gateway/.env`**
```env
PORT=5000
NODE_ENV=development
AUTH_SERVICE_URL=http://localhost:5001

# User Service — Round Robin pool (Phase 2B)
USER_SERVICE_URL_1=http://localhost:5002
USER_SERVICE_URL_2=http://localhost:5004
USER_SERVICE_URL_3=http://localhost:5005

PRODUCT_SERVICE_URL=http://localhost:5003

# Rate Limiting (Phase 4)
RATE_LIMIT_WINDOW_MINUTES=1
RATE_LIMIT_MAX_REQUESTS=100

# Redis Caching (Phase 5)
REDIS_ENABLED=true
REDIS_URL=redis://localhost:6379
REDIS_CACHE_TTL_SECONDS=60
```

A full table of every environment variable is available in the [Rate Limiting](#phase-4-centralized-rate-limiting) and [Redis Caching](#phase-5-redis-caching) sections below.

---

## Port Map

| Service | Port(s) | Instances |
|---------|---------|-----------|
| Gateway | 5000 | 1 |
| Auth Service | 5001 | 1 |
| User Service | 5002, 5004, 5005 | 3 (Round Robin) |
| Product Service | 5003 | 1 |
| Redis Cache (Phase 5) | 6379 | 1 |
| Frontend (Vite) | 3000 | 1 |

---

## Phases Roadmap

| Phase | Feature | Status |
|-------|---------|--------|
| 1 | Monorepo & Services | ✅ Complete |
| 2A | Reverse Proxy (Express + native Fetch) | ✅ Complete |
| 2B | Round Robin Load Balancing (manual JS) | ✅ Complete |
| **3** | **Centralized JWT Authentication** | **✅ Complete** |
| **4** | **Rate Limiting** | **✅ Complete** |
| **5** | **Redis Caching** | **✅ Complete** |
| 6 | Docker | ✅ Complete |

---

## Phase 3: Centralized JWT Authentication

### 1. Why Authenticate at the API Gateway?

In a microservices architecture, implementing authentication in every single service leads to duplicated code, inconsistent security rules, and tight coupling between services. 

By **centralizing authentication at the API Gateway**, we achieve:
- **Single Point of Entry:** All requests are authenticated before they ever reach a downstream microservice.
- **Simplified Microservices:** Downstream services (like User Service and Product Service) do not need to implement JWT validation, decode tokens, or manage secrets. They can focus purely on business logic.

### 2. The JWT Request Flow

1. **Login:** The client sends `POST /auth/login` to the Gateway. The Gateway forwards this to the Auth Service, which verifies credentials and generates a JWT.
2. **Protected Request:** The client sends a request (e.g., `GET /users`) with the JWT in the `Authorization: Bearer <token>` header.
3. **Gateway Verification:** The Gateway's `authMiddleware` intercepts the request, verifies the JWT signature using a shared secret (`JWT_SECRET`), and decodes the user payload.
4. **Header Stripping & Injection:** The Gateway removes the `Authorization` header and injects `x-user-id`, `x-user-email`, and `x-user-role` headers containing the decoded data.
5. **Forwarding:** The Gateway forwards the request to the target microservice.

### 3. Public vs. Protected Routes

The Gateway enforces a strict "deny-by-default" policy. Every route requires a valid JWT, **except** for a predefined list of public routes:
- `POST /auth/login`
- `POST /auth/register`
- `GET /auth/health`
- `GET /`

### 4. Why Forward x-user-* Headers Instead of the JWT?

Once the Gateway validates the JWT, there is no need for downstream services to repeat the cryptographic verification. Instead, the Gateway acts as a trusted internal authority.

By removing the JWT and passing plain HTTP headers (`x-user-id`, etc.):
- Downstream services don't need the `JWT_SECRET`.
- The network payload between internal services is smaller.
- The JWT is never leaked into internal microservice logs.
- Downstream services can completely trust the Gateway, simplifying their access control logic to just reading `req.headers['x-user-id']`.

### 5. Advantages and Trade-offs

#### ✅ Advantages
- **Security:** The `JWT_SECRET` is only needed by the Auth Service (to sign) and the Gateway (to verify).
- **Maintainability:** Authentication logic exists in exactly one place.
- **Performance:** Cryptographic verification happens only once per request.

#### ⚠️ Trade-offs
- **Internal Trust Requirement:** Downstream services inherently trust any request they receive. If a bad actor gains access to the internal network, they could forge `x-user-id` headers and bypass authentication. In a production environment, this is mitigated by strict internal network rules (VPC, zero-trust overlay) or mutual TLS (mTLS) between the Gateway and microservices.
- **Gateway Overhead:** The Gateway assumes the CPU overhead of verifying every single request.

---

## Phase 4: Centralized Rate Limiting

### 1. Why Rate Limit at the Gateway?

Rate limiting protects your backend from being overwhelmed by a single client firing too many requests too quickly. If every microservice implemented its own limiter, you would end up with duplicated logic, inconsistent limits, and no single place to tune protection.

By applying **centralized rate limiting at the gateway**, every downstream service is protected by exactly one policy, configured in exactly one place — and no downstream microservice needs to change at all.

### 2. How It Works

The gateway uses [`express-rate-limit`](https://www.npmjs.com/package/express-rate-limit). Each client (identified by IP address) is allowed a maximum number of requests within a rolling time window:

```
Client                     Gateway                        Microservice
   │  GET /products            │                              │
   │──────────────────────────▶│   within the limit?          │
   │                           │─────────────────────────────▶│
   │                           │                              │
   │  (over the limit)         │                              │
   │──────────────────────────▶│   429 Too Many Requests      │
   │◀──────────────────────────│   (microservice never called)│
```

When a client exceeds the limit, the gateway responds immediately with HTTP **429** and a JSON error body:

```json
HTTP/1.1 429 Too Many Requests
{
  "success": false,
  "message": "Too many requests, please try again later.",
  "retryAfterSeconds": 12
}
```

The request **never reaches a microservice** — protection is applied at the edge.

### 3. Gateway Request Pipeline

Phase 4 slots into the gateway's middleware pipeline **before authentication**, so even unauthenticated traffic (like login attempts) is throttled:

```
cors → express.json → rateLimiter → authMiddleware → cacheMiddleware → proxyMiddleware
```

| Layer | Phase | Responsibility |
|-------|-------|----------------|
| `rateLimiter`      | 4  | Enforces per-client limits, returns 429 on exceed |
| `authMiddleware`   | 3  | Verifies JWT, injects `x-user-*` headers          |
| `cacheMiddleware`  | 5  | Serves cached GETs, invalidates on writes         |
| `proxyMiddleware`  | 2/2B | Resolves the target service (Round Robin) and forwards |

### 4. Health Endpoints Are Exempt

Health probes — `GET /` and any path ending in `/health` — are **skipped** by the limiter. The frontend's health polling and Docker healthchecks therefore keep working no matter how often they run.

### 5. Configuration

| Environment Variable        | Default | Description                                      |
|-----------------------------|---------|--------------------------------------------------|
| `RATE_LIMIT_WINDOW_MINUTES` | `1`     | Length of the time window (in minutes).          |
| `RATE_LIMIT_MAX_REQUESTS`   | `100`   | Max requests a client may send per window.       |

### 6. Testing Rate Limiting

With default settings the limit is `100` requests/minute — hard to trigger manually. To observe a 429, temporarily lower the limit:

```bash
# Terminal 1 — start the gateway with a limit of 3
RATE_LIMIT_MAX_REQUESTS=3 npm run dev:gateway

# Terminal 2 — fire 6 requests; requests 4-6 return 429
curl -X POST http://localhost:5000/auth/login -H "Content-Type: application/json" -d '{"email":"dev@example.com","password":"securepassword123"}'
curl -X POST http://localhost:5000/auth/login -H "Content-Type: application/json" -d '{"email":"dev@example.com","password":"securepassword123"}'
curl -X POST http://localhost:5000/auth/login -H "Content-Type: application/json" -d '{"email":"dev@example.com","password":"securepassword123"}'
curl -X POST http://localhost:5000/auth/login -H "Content-Type: application/json" -d '{"email":"dev@example.com","password":"securepassword123"}'   # → 429
```

Health checks (`GET /auth/health`) still return `200` even while a client is rate-limited.

---

## Phase 5: Redis Caching

### 1. Why Cache at the Gateway?

Many GET endpoints return the same data over and over (product catalogs, user lists). Re-fetching that data from the microservice on every request wastes CPU and network round-trips. Redis caching stores the response after the first request, so identical follow-ups are answered **instantly by the gateway** without contacting the microservice.

All caching lives **inside the gateway** — the downstream microservices are completely unaware and require zero changes.

### 2. What Gets Cached

| Rule | Detail |
|------|--------|
| Method | `GET` only |
| Paths | `/users` and `/products` (including `/users/:id`, `/products/:id`) |
| Status | Only successful `200` JSON responses |
| Excluded | Health endpoints (`/health`), gateway root (`/`), all write methods |

### 3. Cache Hit / Miss Flow

**First request (MISS):**

```
Client               Gateway                  Redis              Microservice
   │  GET /products     │                       │                     │
   │───────────────────▶│                       │                     │
   │                    │  cacheGet(key)        │  → (empty, MISS)    │
   │                    │──────────────────────▶│                     │
   │                    │                       │                     │
   │                    │  forwards request                       │
   │                    │────────────────────────────────────────▶│
   │                    │  200 + data                            │
   │                    │◀────────────────────────────────────────│
   │                    │  cacheSet(key, data, TTL)               │
   │                    │──────────────────────▶│                  │
   │  ← 200, x-cache: MISS                     │                  │
```

**Second request (HIT) — the microservice is never called:**

```
   │  GET /products     │                       │
   │───────────────────▶│  cacheGet(key)        │  → (HIT!)
   │                    │──────────────────────▶│
   │                    │◀── 200 + cached data  │
   │  ← 200, x-cache: HIT                      │
```

Every request that participates in caching logs the outcome:

```
[Cache] MISS → GET /products
[Cache] HIT  → GET /products
```

Responses also carry an `x-cache: HIT` / `x-cache: MISS` header for easy inspection.

### 4. Configuration

| Environment Variable      | Default                | Description                                      |
|---------------------------|------------------------|--------------------------------------------------|
| `REDIS_ENABLED`           | `true`                 | Set to `false` to disable caching entirely.      |
| `REDIS_URL`               | `redis://localhost:6379` | Redis connection string.                      |
| `REDIS_CACHE_TTL_SECONDS` | `60`                   | How long a cached response stays fresh (seconds).|

### 5. Cache Invalidation

A write to a cached service must never leave stale data behind. The gateway's `cacheMiddleware` watches for **any non-GET request** to `/users` or `/products` and, before forwarding the write, purges every cached key for that service:

```
POST /users    →  invalidate gateway:GET:/users*
POST /products →  invalidate gateway:GET:/products*
```

**Note on the current codebase:** the existing microservices expose **no write endpoints** for `/users` or `/products` (their data is in-memory mock data), and the only existing writes (`POST /auth/register`, `POST /auth/login`) do not modify user or product data. Invalidation therefore cannot be triggered today — the safest alternative is the ready-to-fire hook described above. The moment a write endpoint is added to a cached service, it is invalidated automatically with **zero further gateway changes**.

### 6. Graceful Degradation

If Redis is down or unreachable, the gateway **keeps serving without crashing**:

- `cacheGet` returns a miss → requests fall straight through to the proxy.
- `cacheSet` becomes a no-op → nothing is written.
- The client reconnects in the background → caching resumes when Redis returns.

```
[Gateway] Redis connection failed: ... — caching disabled until it reconnects
```

You can verify this by stopping Redis and confirming `GET /users` and `GET /products` still return `200`.

### 7. Interaction With Round Robin

`GET /users` responses are cached, so repeated identical requests within the cache window return the same `servedBy` instance. To observe Round Robin rotation, use `/users/health` (never cached) or append a unique query parameter (`/users?t=1`). See [Testing Round Robin](#testing-round-robin).

---

## Phase 6: Dockerization

### 1. What is Docker?
Docker is a tool that packages an application and its dependencies into a standardized unit called a **container**. Containers run exactly the same way regardless of the machine they are running on, eliminating the "it works on my machine" problem.

### 2. What is Docker Compose?
Docker Compose is a tool for defining and running multi-container Docker applications. Instead of running `docker run` for each service manually, you define the entire stack (Gateway, Frontend, User Services, etc.) in a single `docker-compose.yml` file and start them all with one command.

### 3. Difference between Images and Containers
- **Image:** A read-only template containing the application code, runtime (Node.js), libraries, and environment variables. It's like a blueprint or a class in OOP.
- **Container:** A running instance of an image. You can run multiple containers from the same image (like our 3 User Service instances!).

### 4. Why containers are useful
- **Isolation:** Each service has its own environment and dependencies.
- **Consistency:** Dev, testing, and production environments are identical.
- **Scalability:** Easily spin up new instances of a service.
- **Ease of Setup:** New developers only need to run `docker compose up` instead of installing Node.js, setting up databases, etc.

### 5. Why `localhost` doesn't work inside Docker
Inside a Docker container, `localhost` refers to the container itself, not your host machine. If the Gateway container tries to reach `http://localhost:5001`, it's looking inside its own container, where Auth Service is not running. 
To fix this, Docker provides internal networking where services communicate using their **container names** (e.g., `http://auth-service:5001`).

### 6. Docker Networking
We created a custom bridge network called `api-gateway-network`. All our services are attached to this network, allowing them to resolve each other's IP addresses automatically via DNS using their service names.

### 7. Docker Volumes
We use **bind mounts** for development. A bind mount links a folder on your host machine (like `./gateway`) to a folder inside the container (`/app`). 
When you edit a file on your computer, the change instantly reflects inside the container, triggering `nodemon` or `vite` to restart the server. We also use an anonymous volume for `/app/node_modules` to prevent conflicts between your host's node modules and the container's linux-based modules.

### 8. Docker Health Checks
A health check is a command Docker runs periodically to verify if the container is actually working, not just whether the process is running. We use `wget` to ping the root `/` endpoint of each service. If it fails, Docker marks the container as `unhealthy`.

### 9. How services communicate
Instead of mapping Gateway to `http://localhost:5001`, we pass environment variables in `docker-compose.yml` like `AUTH_SERVICE_URL=http://auth-service:5001`. The Gateway uses this URL. Docker's internal DNS routes `auth-service` to the correct container IP.

### 10. Build
To build the images for all services:
```bash
docker compose build
```

### 11. Run
To build and start all services in the background (detached mode):
```bash
docker compose up --build -d
```

### 12. Stop
To stop and remove the containers, networks, and volumes:
```bash
docker compose down
```

### 13. View Logs
View logs for all services:
```bash
docker compose logs -f
```
View logs for a specific service:
```bash
docker compose logs -f gateway
docker compose logs -f user-service-1
```

### 14. Rebuild containers
If you add a new npm package, you need to rebuild the image:
```bash
docker compose up --build -d
```

### 15. Common Docker commands
- `docker ps` - List running containers
- `docker exec -it <container_name> sh` - Open a shell inside a container
- `docker images` - List all downloaded/built images
- `docker system prune` - Remove unused data (useful for freeing up disk space)

### 16. Redis Cache Container (Phase 5)

Phase 5 adds a **Redis** container to the stack, attached to the same `api-gateway-network`:

```yaml
redis:
  image: redis:7-alpine
  container_name: redis
  ports:
    - "6379:6379"
  networks:
    - api-gateway-network
  healthcheck:
    test: ["CMD", "redis-cli", "ping"]
```

- The gateway connects to it via `REDIS_URL=redis://redis:6379` (Docker's internal DNS — **not** `localhost`, see §5 above).
- A healthcheck (`redis-cli ping`) ensures Redis is healthy before the gateway starts (`depends_on ... condition: service_healthy`).
- If Redis is ever down, the gateway still runs — caching simply pauses (see Phase 5, §6).

---

## Troubleshooting & Logged Errors

### 1. Frontend Environment Variable Mismatch (`VITE_API_URL`)

- **Symptom:** The React developer dashboard displays microservice statuses stuck on `"Status: Checking"` / `"offline"`, and the Interactive API Sandbox Request Endpoint defaults to a remote address (e.g., `https://gateway-service-server.onrender.com/auth/register`) instead of the local gateway.
- **Root Cause:** `frontend/.env` contained `VITE_API_URL=https://gateway-service-server.onrender.com`. Because `frontend/src/App.jsx` evaluates `import.meta.env.VITE_API_URL` first, all API requests and health checks were sent to the remote host instead of the local API Gateway running on `http://localhost:5000`.
- **Resolution:** Corrected `frontend/.env` to `VITE_API_URL=http://localhost:5000`. The frontend now routes all health checks and sandbox requests exclusively to the local API Gateway on port `5000` as specified by the project architecture.



