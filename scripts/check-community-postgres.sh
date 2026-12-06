#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export DATABASE_URL="${COMMUNITY_TEST_DATABASE_URL:?Supply a dedicated edupath_community_test database on loopback}"
node --input-type=module -e '
  const db = new URL(process.env.DATABASE_URL);
  if (!["127.0.0.1","localhost"].includes(db.hostname) || db.pathname !== "/edupath_community_test" || db.search) {
    throw new Error("Expected a dedicated local edupath_community_test database");
  }
'
export DEMO_MODE=false PORT=4197 WEB_ORIGINS=http://127.0.0.1:5197 ALLOW_INSECURE_WEB_ORIGINS=true
export FIREBASE_PROJECT_ID=local-community-test SUPABASE_URL=https://unused.invalid SUPABASE_SECRET_KEY=local-test
JWT_SECRET=$(openssl rand -hex 32)
export JWT_SECRET
export VITE_PROXY_TARGET=http://127.0.0.1:4197
node_modules/.bin/prisma migrate deploy --schema apps/api/prisma/schema.prisma
node apps/api/dist/server.js &
api_pid=$!
node node_modules/vite/bin/vite.js preview apps/web --host 127.0.0.1 --port 5197 --strictPort &
web_pid=$!
trap 'kill "$api_pid" "$web_pid" 2>/dev/null || true' EXIT
for attempt in {1..50}; do
  kill -0 "$api_pid" "$web_pid"
  if curl -fsS "$WEB_ORIGINS/api/ready" >/dev/null 2>&1; then break; fi
  sleep .2
done
node scripts/check-community-browsers.mjs
