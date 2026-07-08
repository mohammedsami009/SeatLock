# API Gateway — Microservices Monorepo

A production-quality, educational API Gateway project built from scratch using **Node.js**, **Express**, and **React**. This project implements a full reverse proxy without any third-party proxy libraries.

---

## Project Structure

```
api-gateway-project/
├── gateway/          → API Gateway / Reverse Proxy  (Port 5000)
├── auth-service/     → Authentication microservice  (Port 5001)
├── user-service/     → User management microservice (Port 5002)
├── product-service/  → Product catalog microservice (Port 5003)
├── frontend/         → React developer dashboard    (Port 3000)
├── package.json      → npm workspaces root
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

| Command                  | Service         | Port |
|--------------------------|-----------------|------|
| `npm run dev:gateway`    | Gateway         | 5000 |
| `npm run dev:auth`       | Auth Service    | 5001 |
| `npm run dev:user`       | User Service    | 5002 |
| `npm run dev:product`    | Product Service | 5003 |
| `npm run dev:frontend`   | React Frontend  | 3000 |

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

| Client Request              | Forwards To                             |
|-----------------------------|-----------------------------------------|
| `POST /auth/register`       | `http://localhost:5001/register`        |
| `POST /auth/login`          | `http://localhost:5001/login`           |
| `GET  /auth/health`         | `http://localhost:5001/health`          |
| `GET  /users`               | `http://localhost:5002/users`           |
| `GET  /users/:id`           | `http://localhost:5002/users/:id`       |
| `GET  /users/health`        | `http://localhost:5002/users/health`    |
| `GET  /products`            | `http://localhost:5003/products`        |
| `GET  /products/:id`        | `http://localhost:5003/products/:id`    |
| `GET  /products/health`     | `http://localhost:5003/products/health` |
| `GET  /`                    | Handled locally by the gateway          |

---

## Environment Variables

Each service uses a `.env` file for port configuration.

**`gateway/.env`**
```env
PORT=5000
NODE_ENV=development
AUTH_SERVICE_URL=http://localhost:5001
USER_SERVICE_URL=http://localhost:5002
PRODUCT_SERVICE_URL=http://localhost:5003
```

---

## Phases Roadmap

| Phase | Feature              | Status      |
|-------|----------------------|-------------|
| 1     | Monorepo & Services  | ✅ Complete |
| 2     | Reverse Proxy        | ✅ Complete |
| 3     | JWT Authentication   | 🔜 Planned  |
| 4     | Rate Limiting        | 🔜 Planned  |
| 5     | Redis Caching        | 🔜 Planned  |
| 6     | Docker               | 🔜 Planned  |
| 7     | Load Balancing       | 🔜 Planned  |
