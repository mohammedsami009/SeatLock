import express from 'express';
import cors from 'cors';
import { proxyMiddleware } from './proxy/proxyService.js';
import gatewayRoutes from './routes/gatewayRoutes.js';
import { errorHandler } from './middleware/errorHandler.js';

import { authMiddleware } from './middleware/authMiddleware.js';
import { rateLimiter } from './middleware/rateLimiter.js';
import { cacheMiddleware } from './middleware/cacheMiddleware.js';

const app = express();

// Standard middlewares
app.use(cors());
app.use(express.json());

// Phase 4 — Centralized Rate Limiting
app.use(rateLimiter);

// Phase 3 — JWT Authentication Middleware
app.use(authMiddleware);

// Phase 5 — Redis Caching (only cacheable GETs; invalidation on writes)
app.use(cacheMiddleware);

// Phase 2 — Custom Reverse Proxy Middleware
app.use(proxyMiddleware);

// Routes
app.use('/', gatewayRoutes);

// Error Handler Middleware
app.use(errorHandler);

export default app;
