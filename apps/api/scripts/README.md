# Data scripts (`apps/api/scripts`)

Small, idempotent scripts that load **sourced** admission data into the database.
Nothing here marks data as `VERIFIED` on its own: imports create `DRAFT` / `PENDING` rows, and
a human verifies them (through the admin dashboard or `verify-buet.mjs`).

Run every script from `apps/api` so Prisma picks up `apps/api/.env`.

| Script | What it does |
|---|---|
| `buet-official-import.mjs` | Adds the 13 BUET undergraduate departments (programs `DRAFT`) and their 2026-27 admission rules (`PENDING`), taken from the official BUET admission guidelines for 2026-27 (eligibility, passing years, shortlist rule, minimum test marks, seats). |
| `buet-circular-import.mjs` | Adds the two BUET 2026-27 circulars (`PENDING`): application window, test date, fee (Group A BDT 1500, Group B BDT 2000). Dates are stored from Bangladesh time (UTC+6). |
| `verify-buet.mjs` | Lists BUET programs, rules and circulars that are not yet verified. With `--yes` it calls the admin API (`PATCH /api/admin/content/:kind/:id/verification`) so the verifier is recorded. |

## Usage

```bash
cd apps/api
node scripts/buet-official-import.mjs
node scripts/buet-circular-import.mjs
TOKEN=<admin token> node scripts/verify-buet.mjs          # dry run, lists pending items
TOKEN=<admin token> node scripts/verify-buet.mjs --yes    # verifies them
```

Compare the printed tables with the official PDF before running the last command.

## College list (`data/imports/institutions-5districts-draft.csv`)

42 government colleges in Dhaka, Chattogram, Rajshahi, Khulna and Sylhet, derived from the BANBEIS
institution list. **That list comes from a 2015 survey and is reference data only**, so every row is
imported as `DRAFT` and must be checked against a current official source before it is verified.
Columns match the admin import route: `name, slug, type, district, websiteUrl, sourceUrl`.

```bash
# TOKEN: admin session token
python3 - <<'EOF' > /tmp/payload.json
import json
print(json.dumps({"csv": open("data/imports/institutions-5districts-draft.csv", encoding="utf-8").read()}))
EOF
curl -s -X POST http://localhost:4000/api/admin/import/institutions \
  -H "Authorization: Bearer $TOKEN" -H "content-type: application/json" --data @/tmp/payload.json
```

All imported slugs contain `-eiin-<number>`, which makes it easy to find (and remove) them.

The 42 historical college rows now include an institution, education board or government source URL for identity review. Review the EIIN and the current official name before publication. For example, EIIN 117393 appears as Rupsha Government College in the Jashore Board 2026 HSC centre list, and its slug preserves the historical identifier. EIIN 108211 is listed as Pallabi Govt. College on the Dhaka Board portal. Source links alone do not verify admission dates, eligibility or fees. The importer corrects these two names only on known matching drafts, fills missing links on matching drafts and preserves existing review decisions.
