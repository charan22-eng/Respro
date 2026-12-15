
FROM node:24-bookworm-slim AS frontend
WORKDIR /app/client
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

FROM node:24-bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates git \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev
COPY --chown=node:node server/ ./
COPY --from=frontend --chown=node:node /app/client/dist /app/client/dist
RUN mkdir -p /var/lib/respro/repositories && chown -R node:node /var/lib/respro
ENV NODE_ENV=production RESPRO_DATA_DIR=/var/lib/respro/repositories
EXPOSE 3002
USER node
CMD ["node", "index.js"]
