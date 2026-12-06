import "./lib/load-api-env.mjs";
import process from "node:process";
import { Prisma, PrismaClient } from "@prisma/client";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
const storageBucket = (process.env.SUPABASE_STORAGE_BUCKET ?? "edupath-media").trim();
if (!/^[a-z0-9][a-z0-9._-]*$/i.test(storageBucket)) throw new Error("SUPABASE_STORAGE_BUCKET is invalid.");
// Reserve at most one database session for this read-only audit.
const auditUrl = new URL(process.env.DATABASE_URL);
auditUrl.searchParams.set("connection_limit", "1");
const prisma = new PrismaClient({ datasourceUrl: auditUrl.href });
const checks = [];

// Older deployments can omit the retired scholarship feature's table.
async function legacyScholarshipCount() {
  try {
    return await prisma.scholarship.count();
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2021" || error.meta?.modelName !== "Scholarship") throw error;
    console.warn("Legacy Scholarship table is absent. Reporting its count as null.");
    return null;
  }
}

async function count(name, severity, sql, message) {
  const rows = await prisma.$queryRawUnsafe(sql);
  const value = Number(rows[0]?.count ?? 0);
  checks.push({ name, severity, passed: value === 0, count: value, message });
}

try {
  await prisma.$queryRaw`SELECT 1`;
  const tableCounts = {
    users: await prisma.user.count(),
    institutions: await prisma.institution.count(),
    programs: await prisma.program.count(),
    circulars: await prisma.circular.count(),
    scholarships: await legacyScholarshipCount(),
    applications: await prisma.application.count(),
    comments: await prisma.comment.count(),
    media: await prisma.media.count(),
    divisions: await prisma.division.count(),
    districts: await prisma.district.count(),
    upazilas: await prisma.upazila.count(),
    dataSources: await prisma.dataSource.count(),
    importRuns: await prisma.dataImportRun.count()
  };

  await count("rating-score-range", "error", 'SELECT COUNT(*)::int AS count FROM "Rating" WHERE "score" < 1 OR "score" > 5', "Ratings must stay between 1 and 5.");
  await count("application-date-order", "error", 'SELECT COUNT(*)::int AS count FROM "Circular" WHERE "applicationStartsAt" IS NOT NULL AND "applicationEndsAt" < "applicationStartsAt"', "Circular closing dates cannot precede opening dates.");
  await count("tuition-range-order", "error", 'SELECT COUNT(*)::int AS count FROM "Program" WHERE "tuitionMin" IS NOT NULL AND "tuitionMax" IS NOT NULL AND "tuitionMax" < "tuitionMin"', "Maximum tuition cannot be lower than minimum tuition.");
  await count("duplicate-casefolded-usernames", "error", 'SELECT COUNT(*)::int AS count FROM (SELECT LOWER("username") FROM "User" GROUP BY LOWER("username") HAVING COUNT(*) > 1) duplicates', "Usernames must remain unique without regard to case.");
  await count("duplicate-casefolded-emails", "error", 'SELECT COUNT(*)::int AS count FROM (SELECT LOWER("email") FROM "User" GROUP BY LOWER("email") HAVING COUNT(*) > 1) duplicates', "Emails must remain unique without regard to case.");
  await count("verified-institution-source", "error", 'SELECT COUNT(*)::int AS count FROM "Institution" WHERE "verificationStatus" = \'VERIFIED\' AND ("sourceUrl" IS NULL OR BTRIM("sourceUrl") = \'\')', "Verified institutions require an official source URL.");
  await count("verified-program-source", "error", 'SELECT COUNT(*)::int AS count FROM "Program" WHERE "verificationStatus" = \'VERIFIED\' AND ("sourceUrl" IS NULL OR BTRIM("sourceUrl") = \'\')', "Verified programs require an official source URL.");
  await count("canonical-division-count", "error", 'SELECT ABS(COUNT(*) - 8)::int AS count FROM "Division"', "Bangladesh location vocabulary must contain exactly 8 divisions.");
  await count("canonical-district-count", "error", 'SELECT ABS(COUNT(*) - 64)::int AS count FROM "District"', "Bangladesh location vocabulary must contain exactly 64 districts.");
  await count("institution-district-division-link", "error", 'SELECT COUNT(*)::int AS count FROM "Institution" i JOIN "District" d ON d."id" = i."districtId" WHERE i."divisionId" IS DISTINCT FROM d."divisionId"', "An institution with a linked district must use that district's division.");
  await count("institution-upazila-district-link", "error", 'SELECT COUNT(*)::int AS count FROM "Institution" i JOIN "Upazila" u ON u."id" = i."upazilaId" WHERE i."districtId" IS NULL OR i."districtId" <> u."districtId"', "Every institution upazila must belong to its selected district.");
  await count("profile-upazila-district-link", "error", 'SELECT COUNT(*)::int AS count FROM "StudentProfile" p JOIN "Upazila" u ON u."id" = p."homeUpazilaId" WHERE p."homeDistrictId" IS NULL OR p."homeDistrictId" <> u."districtId"', "Every student home upazila must belong to the selected district.");
  await count("verified-import-provenance", "warning", 'SELECT COUNT(*)::int AS count FROM "Institution" WHERE "verificationStatus" = \'VERIFIED\' AND "dataSourceId" IS NULL', "Verified institutions should be linked to a registered official data source.");
  await count("local-pathway-location-depth", "warning", 'SELECT COUNT(*)::int AS count FROM "Program" p JOIN "Institution" i ON i."id" = p."institutionId" WHERE p."verificationStatus" = \'VERIFIED\' AND p."entryStage" = \'SSC\' AND p."pathwayCategory" IN (\'GENERAL_COLLEGE\', \'POLYTECHNIC_DIPLOMA\', \'TECHNICAL_VOCATIONAL\', \'MEDICAL_TECHNOLOGY\', \'NURSING_MIDWIFERY\', \'SKILLS_TRAINING\') AND i."upazilaId" IS NULL AND (i."localityType" IS NULL OR i."localityName" IS NULL OR BTRIM(i."localityName") = \'\')', "Local pathways should carry either a verified upazila or a structured urban locality.");
  await count("insecure-media-url", "error", `SELECT COUNT(*)::int AS count FROM "Media" WHERE "verificationStatus" = 'VERIFIED' AND "url" !~ '^https://' AND "url" NOT LIKE 'supabase-storage://${storageBucket}/%'`, "Verified media must use HTTPS or the configured private storage bucket.");
  await count("stale-pending-content", "warning", 'SELECT COUNT(*)::int AS count FROM (SELECT "updatedAt" FROM "Institution" WHERE "verificationStatus" = \'PENDING\' UNION ALL SELECT "updatedAt" FROM "Program" WHERE "verificationStatus" = \'PENDING\' UNION ALL SELECT "updatedAt" FROM "Circular" WHERE "verificationStatus" = \'PENDING\' UNION ALL SELECT "updatedAt" FROM "Media" WHERE "verificationStatus" = \'PENDING\') pending WHERE "updatedAt" < NOW() - INTERVAL \'30 days\'', "Pending content older than 30 days should be reviewed.");

  const errors = checks.filter((item) => item.severity === "error" && !item.passed);
  const warnings = checks.filter((item) => item.severity === "warning" && !item.passed);
  console.log(JSON.stringify({ event: "database_integrity_report", checkedAt: new Date().toISOString(), tableCounts, status: errors.length ? "failed" : warnings.length ? "warning" : "healthy", checks, summary: { passed: checks.filter((item) => item.passed).length, warnings: warnings.length, errors: errors.length } }, null, 2));
  if (errors.length) process.exitCode = 1;
  if (warnings.length && process.argv.includes("--strict")) process.exitCode = 2;
} finally {
  await prisma.$disconnect();
}
