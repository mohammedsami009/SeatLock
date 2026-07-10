import express from 'express';
import cors from 'cors';
import { proxyMiddleware } from './proxy/proxyService.js';
import gatewayRoutes from './routes/gatewayRoutes.js';
import { errorHandler } from './middleware/errorHandler.js';

import { authMiddleware } from './middleware/authMiddleware.js';

const app = express();

// Standard middlewares
app.use(cors());
app.use(express.json());

// JWT Authentication Middleware
app.use(authMiddleware);

// Custom Reverse Proxy Middleware
app.use(proxyMiddleware);

// Routes
app.use('/', gatewayRoutes);

// Error Handler Middleware
app.use(errorHandler);

export default app;
