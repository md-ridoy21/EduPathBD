#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../apps/api"
prisma=../../node_modules/.bin/prisma
"$prisma" migrate status
node --import tsx scripts/audit-catalog-imports.mjs "$@"
node ../../scripts/database-integrity.mjs
snapshot=$(mktemp)
trap 'rm -f "$snapshot"' EXIT
"$prisma" db pull --print > "$snapshot"
python3 ../../scripts/generate_erd_pdf.py "$snapshot"
# Exit 2 and print any remaining difference, without modifying the database.
"$prisma" migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --exit-code
