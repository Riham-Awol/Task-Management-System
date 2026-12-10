#!/bin/sh
# Vercel build: apply migrations, then build.
# Migrations need a direct (non-pooled) connection. If DIRECT_URL is not set,
# fall back to the names the Neon / Vercel Postgres integrations create.
set -e
if [ -z "$DIRECT_URL" ]; then
  for name in DATABASE_URL_UNPOOLED POSTGRES_URL_NON_POOLING DATABASE_URL; do
    value=$(printenv "$name" || true)
    if [ -n "$value" ]; then
      export DIRECT_URL="$value"
      echo "vercel-build: DIRECT_URL not set, using $name"
      break
    fi
  done
fi
if [ -z "$DATABASE_URL" ]; then
  echo "vercel-build: DATABASE_URL is not set. Connect a Postgres database (e.g. Neon) to this Vercel project." >&2
  exit 1
fi
npx prisma generate
npx prisma migrate deploy
npx next build
