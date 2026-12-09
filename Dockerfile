# TaskFlow production image.
#   docker build -t taskflow .
#   docker run --env-file .env -p 3000:3000 taskflow
# The container applies pending database migrations, then starts the server.

FROM node:22-bookworm-slim AS deps
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

FROM deps AS build
WORKDIR /app
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim AS run
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/* \
  && groupadd --system taskflow && useradd --system --gid taskflow --home /app taskflow
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 STORAGE_LOCAL_DIR=/app/storage/uploads
COPY --from=build --chown=taskflow:taskflow /app/package.json /app/next.config.mjs /app/jsconfig.json ./
COPY --from=build --chown=taskflow:taskflow /app/node_modules ./node_modules
COPY --from=build --chown=taskflow:taskflow /app/.next ./.next
COPY --from=build --chown=taskflow:taskflow /app/prisma ./prisma
COPY --from=build --chown=taskflow:taskflow /app/scripts ./scripts
COPY --from=build --chown=taskflow:taskflow /app/src ./src
RUN mkdir -p /app/storage/uploads && chown -R taskflow:taskflow /app/storage
USER taskflow
EXPOSE 3000
VOLUME ["/app/storage"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["sh", "-c", "npx prisma migrate deploy && npx next start -p ${PORT}"]
