import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load env variables
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

if (!process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET must be defined in the environment variables');
}

export const config = {
  port: process.env.PORT || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  jwtSecret: process.env.JWT_SECRET,

  // Single-instance services
  authServiceUrl: process.env.AUTH_SERVICE_URL || 'http://localhost:5001',
  productServiceUrl: process.env.PRODUCT_SERVICE_URL || 'http://localhost:5003',

  /**
   * User Service — multiple instances for Round Robin load balancing.
   * Add or remove entries here to scale the pool up or down.
   * The gateway's ROUTE_TABLE reads this array directly.
   */
  userServiceUrls: [
    process.env.USER_SERVICE_URL_1 || 'http://localhost:5002',
    process.env.USER_SERVICE_URL_2 || 'http://localhost:5004',
    process.env.USER_SERVICE_URL_3 || 'http://localhost:5005',
  ],
};
