#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

# Uses the existing API environment and the project's locked dependencies.
python3 scripts/prepare-guide-audio.py
npm run db:generate
npm run qa
npx playwright install chromium
npm run test:e2e
(
  cd apps/api
  npx prisma migrate deploy
  node --import tsx scripts/import-evaluation-colleges.ts
  node scripts/import-guide.mjs
)
npm run db:integrity
printf '%s\n' 'Local build, tests and database import completed. Restart the app to load this build.'
