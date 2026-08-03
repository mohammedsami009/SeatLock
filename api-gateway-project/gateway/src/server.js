import app from './app.js';
import { config } from './config/index.js';
import { initRedis } from './services/redisClient.js';

const PORT = config.port;

// Phase 5 — Initialize Redis (degrades gracefully if Redis is unavailable)
initRedis();

const server = app.listen(PORT, () => {
  console.log(`[Gateway Service] Running on port ${PORT} in ${config.nodeEnv} mode`);
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (err) => {
  console.error(`Error: ${err.message}`);
  // Close server & exit process
  server.close(() => process.exit(1));
});
