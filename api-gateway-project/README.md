# API Gateway Monorepo Project - Phase 1

This project demonstrates a production-quality, decoupled microservices monorepo architecture built with Node.js, Express, React, and MongoDB (to be integrated in a later phase).

## Project Structure

```
api-gateway-project/
├── gateway/          # API Gateway (Port 5000)
├── auth-service/     # Authentication microservice (Port 5001)
├── user-service/     # User details microservice (Port 5002)
├── product-service/  # Product details microservice (Port 5003)
├── frontend/         # Frontend React client
├── package.json      # Monorepo Workspace configuration
└── README.md         # Instructions
```

## Getting Started

### Prerequisites
- Node.js (v16.0.0 or higher)
- npm (v7.0.0 or higher)

### Setup

1. Install dependencies for the entire monorepo from the root directory:
   ```bash
   npm install
   ```

2. Set up environment variables in each service directory. Copy `.env.example` in each service to `.env` (or configure ports accordingly).

### Running the Services

#### Option 1: Run All Services Concurrently (Recommended for Dev)
From the root directory:
```bash
npm run dev
```

#### Option 2: Run Services Individually
You can run any specific service individually from the root directory using the npm workspace script:

- **Gateway**: `npm run dev:gateway` (Runs on port 5000)
- **Auth Service**: `npm run dev:auth` (Runs on port 5001)
- **User Service**: `npm run dev:user` (Runs on port 5002)
- **Product Service**: `npm run dev:product` (Runs on port 5003)
- **Frontend**: `npm run dev:frontend` (Runs on default React / Vite port)

Alternatively, navigate into the service folder and run:
```bash
npm install
npm run dev
```
