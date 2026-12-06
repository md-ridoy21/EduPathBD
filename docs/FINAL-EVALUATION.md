# EduPath BD evaluation update

Base branch: feat/graphql-frontend at 0c06040. The update includes a browser-captured Bengali-captioned admission walkthrough, database video delivery and seeking, local pathway prediction on the eligibility form, a PostgreSQL-derived vector ERD, college district linking, and a Crystal XML export and Windows viewer input.

## Run on the existing Ubuntu checkout

Apply the patch at repository root with git am. Keep the existing apps/api/.env and apps/web/.env. Run npm ci, then npm run qa. To use the PostgreSQL video and reports with your existing app database:

```bash
cd ~/EduPathBD/apps/api
npx prisma migrate status
npm run db:migrate:deploy
node scripts/import-guide.mjs
node --import tsx scripts/import-evaluation-colleges.ts
cd ../..
npm run dev
```

The college importer expects the canonical districts already in your database. It leaves verified colleges in place, checks conflicting records and rolls back the batch on conflict. Existing matching drafts with missing location references receive district and division links. No demo seed is needed on an existing installation. If Prisma reports unbaselined existing tables or divergent migration history, preserve the database and reconcile the migration record before applying changes.

With the API running in another terminal, run curl -fsS http://localhost:4000/api/ready. A PostgreSQL evaluation should report status ready and dataStore.provider postgresql. Demo-memory indicates a separate in-memory demonstration. Check /media, play the guide and seek forward, then inspect the video request /api/media/admission-guide.mp4 in browser Network. The fallback plays a bundled copy when PostgreSQL delivery is unavailable.

## Reconcile imports and refresh the ERD

From the repository root, run `bash scripts/update-local-catalog.sh` on an existing installation with the canonical districts and BUET parent present. The script applies migrations, compares the bundled 42 historical college records, 13 BUET departments, 13 session-specific rules and two circulars against PostgreSQL, then fills missing records. Existing BUET records keep their review status and content. College identity conflicts stop the batch. Review draft or pending material against a current official source before publication.

Use `bash scripts/audit-catalog-erd.sh` for the read-only database checks. The output separates missing records, published status, regulator import runs and evidence. National coverage requires dated source inventories. After integrity checks, the script introspects PostgreSQL and renders `output/pdf/EduPath-BD-ERD.pdf` with Graphviz, then reports any schema difference from the backend. A difference exits with code 2. Historical scholarship storage may exist on an older deployment.

## Short evaluation sequence

1. On /eligibility enter SSC and HSC results. Change the HSC GPA, observe the local TensorFlow.js fit score, then check the rule-based result separately.
2. In two signed-in browser profiles open the same institution on /community. Add a comment, switch like to dislike, and rate the institution. Show the second browser receiving changes. Try an existing username and a new username on registration.
3. On /institutions page through the catalog, open a date picker under deadlines, and compare two results. On /media play and seek the walkthrough, choose a campus and open Google Maps. A working internet connection is needed for external maps.
4. Use Firebase email verification and link a telephone number under Account & privacy. The signed-in email identity receives the phone credential after OTP confirmation. Real delivery needs an enabled Firebase project and an accessible inbox/phone.
5. Upload a small image in /media and verify cloud mode and preview. Open /ai, ask an admission question, and verify the response mode is gemini with your configured account.
6. Download Crystal XML from the admin analytics panel. Follow reports/crystal/WINDOWS-EVALUATION.md for the native report.

The institution CSV contains 42 historical reference rows across five districts. They remain drafts until checked against current sources. The repository's BUET scripts and the instructor's rubric do not certify national data completeness. Item 24 has no announced requirement.

## Live provider checks on Ubuntu

After signing in and linking email and phone on a test account, run from the project root:

```bash
(cd apps/api && NODE_ENV=production DEMO_MODE=false node --import tsx scripts/verify-integrations.ts --exercise-providers)
```

This uses the existing API environment. It checks the most recently updated locally verified account against Firebase, uploads and removes one temporary PNG in the configured Supabase bucket, and requests one Gemini generation using public institution data. A demo or fallback answer fails the live check. This confirms provider behavior; delivery to a physical phone and inbox still requires the account holder.

The community regression uses two independent Chromium sessions, disposable student accounts and a local PostgreSQL database named `edupath_community_test`. CI builds the app before running `bash scripts/check-community-postgres.sh` with `COMMUNITY_TEST_DATABASE_URL` set to that database. Cloud credentials are unnecessary for this regression.
