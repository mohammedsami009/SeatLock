import express from 'express';
import cors from 'cors';
import { proxyMiddleware } from './proxy/proxyService.js';
import gatewayRoutes from './routes/gatewayRoutes.js';
import { errorHandler } from './middleware/errorHandler.js';

const app = express();

// Standard middlewares
app.use(cors());
app.use(express.json());

// Custom Reverse Proxy Middleware
app.use(proxyMiddleware);

// Routes
app.use('/', gatewayRoutes);

// Error Handler Middleware
app.use(errorHandler);

export default app;
