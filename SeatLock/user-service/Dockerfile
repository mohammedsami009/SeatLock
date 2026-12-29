FROM node:18-alpine

WORKDIR /app

COPY package*.json ./

RUN npm install

COPY . .

# Default port but it can be overridden by docker-compose environment variable PORT
EXPOSE 5002

# Health check runs on the port specified by the PORT env var (or 5002 if not set)
# We use a shell form here to let the shell substitute $PORT
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:${PORT:-5002}/health || exit 1

CMD ["npm", "run", "dev"]
