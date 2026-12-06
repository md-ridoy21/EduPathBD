import "dotenv/config";
import { readFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import { parseCsv } from "../src/import/csv.ts";
import { INSTITUTION_ID, SESSION, DEPARTMENTS, CIRCULARS } from "./buet-catalog.mjs";

const csv = await readFile(new URL("../../../data/imports/institutions-5districts-draft.csv", import.meta.url), "utf8");
const colleges = parseCsv(csv).records.map(row => row.values);
if (new Set(colleges.map(c => c.slug)).size !== colleges.length) throw new Error("Duplicate college slug in CSV");
const db = new PrismaClient();
try {
  const report = await db.$transaction(async tx => {
    const rows = await tx.institution.findMany({
      where: { slug: { in: colleges.map(c => c.slug) } },
      include: { districtRef: { select: { name: true, divisionId: true } } }
    });
    const bySlug = new Map(rows.map(c => [c.slug, c]));
    const missing = colleges.filter(c => !bySlug.has(c.slug)).map(c => c.slug);
    const conflicts = colleges.filter(c => {
      const row = bySlug.get(c.slug);
      return row && (row.type !== c.type || row.name !== c.name || row.district !== c.district ||
        row.districtRef?.name !== c.district || row.divisionId !== row.districtRef?.divisionId);
    }).map(c => c.slug);
    const programs = await tx.program.findMany({ where: { institutionId: INSTITUTION_ID },
      include: { admissionRules: { where: { institutionId: INSTITUTION_ID, academicSession: SESSION } } } });
    const circulars = await tx.circular.findMany({ where: { institutionId: INSTITUTION_ID, academicSession: SESSION } });
    const missingPrograms = [], missingRules = [], duplicateRules = [];
    for (const dep of DEPARTMENTS) {
      const program = programs.find(p => p.id === dep.existingId || p.slug === dep.slug);
      if (!program) missingPrograms.push(dep.slug);
      if (!program?.admissionRules.length) missingRules.push(dep.slug);
      if (program?.admissionRules.length > 1) duplicateRules.push(dep.slug);
    }
    const biomedicalRules = programs.find(p => p.slug === "biomedical-engineering")?.admissionRules ?? [];
    const biomedicalBiologyMatches = biomedicalRules.length === 1 &&
      Array.isArray(biomedicalRules[0].requiredSubjects) && biomedicalRules[0].requiredSubjects.includes("Biology") &&
      biomedicalRules[0].minimumSubjectGrades?.Biology === 4;
    const missingCirculars = CIRCULARS.filter(c => !circulars.some(row => row.title === c.title)).map(c => c.title);
    const byStatus = { by: ["verificationStatus"], _count: { _all: true } };
    return {
      bundledRecordsPresent: ![missing, conflicts, missingPrograms, missingRules, duplicateRules, missingCirculars].some(list => list.length),
      colleges: { expected: colleges.length, found: rows.length, missing, conflicts,
        withSourceUrl: rows.filter(row => row.sourceUrl?.trim()).length,
        draft: rows.filter(row => row.verificationStatus === "DRAFT").length,
        verified: rows.filter(row => row.verificationStatus === "VERIFIED").length },
      buet: { session: SESSION, expectedPrograms: DEPARTMENTS.length, expectedRules: DEPARTMENTS.length,
        biomedicalBiologyMatches, expectedCirculars: CIRCULARS.length, missingPrograms, missingRules, duplicateRules, missingCirculars },
      institutions: await tx.institution.groupBy(byStatus), programs: await tx.program.groupBy(byStatus),
      rules: await tx.admissionRule.groupBy(byStatus), circulars: await tx.circular.groupBy(byStatus),
      evidence: await tx.sourceEvidence.groupBy({ by: ["dataset","verificationStatus"], _count: { _all: true } }),
      runs: await tx.dataImportRun.groupBy({ by: ["dataSourceId","status"], _count: { _all: true },
        _sum: { recordsRead: true, recordsAccepted: true, recordsRejected: true } }),
      nationwideCoverage: "Unconfirmed without reconciled, dated regulator exports."
    };
  }, { isolationLevel: "RepeatableRead", timeout: 120000 });
  console.log(JSON.stringify(report, null, 2));
  if ((!report.bundledRecordsPresent || !report.buet.biomedicalBiologyMatches) && process.argv.includes("--require-bundled")) process.exitCode = 1;
} finally {
  await db.$disconnect();
}
