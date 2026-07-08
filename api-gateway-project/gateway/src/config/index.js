import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load env variables
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const config = {
  port: process.env.PORT || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  authServiceUrl: process.env.AUTH_SERVICE_URL || 'http://localhost:5001',
  userServiceUrl: process.env.USER_SERVICE_URL || 'http://localhost:5002',
  productServiceUrl: process.env.PRODUCT_SERVICE_URL || 'http://localhost:5003',
};
