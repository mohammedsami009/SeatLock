import jwt from 'jsonwebtoken';
import { config } from '../config/index.js';

// Define public routes that do not require JWT verification
const publicRoutes = [
  { path: '/auth/login', method: 'POST' },
  { path: '/auth/register', method: 'POST' },
  { path: '/auth/health', method: 'GET' },
  { path: '/', method: 'GET' } // Root info endpoint
];

export const authMiddleware = (req, res, next) => {
  // 1. Check if the current request is a public route
  const isPublicRoute = 
    (req.path.endsWith('/health') && req.method === 'GET') ||
    publicRoutes.some((route) => req.path === route.path && req.method === route.method);

  if (isPublicRoute) {
    return next();
  }

  // 2. Read the Authorization header
  const authHeader = req.headers.authorization;

  // 3. Verify Bearer token presence
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'Unauthorized' });
  }

  const token = authHeader.split(' ')[1];

  // 4. Verify the JWT signature
  try {
    const decoded = jwt.verify(token, config.jwtSecret);
    
    // 5. Attach decoded payload to req.user
    req.user = decoded;
    
    // Proceed to proxy middleware
    next();
  } catch (error) {
    // Return standardized 401 response regardless of the exact failure reason
    return res.status(401).json({ success: false, message: 'Unauthorized' });
  }
};
