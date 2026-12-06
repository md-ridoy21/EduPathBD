#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../apps/api"
prisma=../../node_modules/.bin/prisma
"$prisma" migrate deploy
"$prisma" generate
node --import tsx scripts/audit-catalog-imports.mjs
node --import tsx scripts/import-evaluation-colleges.ts
node scripts/buet-official-import.mjs --missing-only
node scripts/buet-circular-import.mjs --missing-only
bash ../../scripts/audit-catalog-erd.sh --require-bundled
