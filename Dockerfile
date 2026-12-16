# Use the official Bun image
FROM oven/bun:1.4.5 AS builder

# Set working directory
WORKDIR /app

# Copy package files
COPY package.json .
COPY bun.lock .
COPY client/package.json ./client/
COPY server/package.json ./server/

# Install dependencies
RUN bun install --frozen-lockfile --ignore-scripts

# Copy application source after installing dependencies to preserve layer caching.
COPY . .

# Build server first
WORKDIR /app/server
RUN bun run build

# Build client
WORKDIR /app/client
RUN bun run build

# Production dependencies for the server workspace only (no Vite, React, etc.)
FROM oven/bun:1.4.5 AS deps

WORKDIR /app

COPY package.json .
COPY bun.lock .
COPY client/package.json ./client/
COPY server/package.json ./server/

RUN bun install --frozen-lockfile --production --ignore-scripts --filter server

# Start a new stage for the runtime
FROM oven/bun:1.4.5

WORKDIR /app

ENV NODE_ENV=production

# Copy built artifacts and dependencies
COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/client/dist ./client/dist
COPY --from=deps /app/node_modules ./node_modules
COPY package.json .
COPY server/package.json ./server/

# A single Bun server serves the client, the API under /api and bull-board
# under /dashboard.
EXPOSE 8580

CMD ["bun", "run", "start"]
