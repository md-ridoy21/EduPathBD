// apps/api/buet-official-import.mjs  (ব্যবহারের পর মুছে ফেলবে)
//
// সোর্স: BUET "Guidelines for Admission to Undergraduate Program, Academic Session 2026-2027"
//        (অফিশিয়াল PDF, Part 1: Bangladeshi Nationals), পৃষ্ঠা ১-৫।
// কী করে:
//   ১) আগের দুটো রুলের (Civil, CSE) টেক্সট অফিশিয়াল তথ্য দিয়ে সংশোধন করে
//   ২) বাকি ১১টা বিভাগের প্রোগ্রাম DRAFT হিসেবে যোগ করে
//   ৩) প্রতিটা বিভাগের রুল PENDING হিসেবে যোগ করে
// কিছুই VERIFIED করে না। দুইবার চালালেও ডুপ্লিকেট হয় না।

import { PrismaClient } from "@prisma/client";

import { INSTITUTION_ID, SESSION, SOURCE_URL, BASE_CRITERIA, DEPARTMENTS } from "./buet-catalog.mjs";

const db = new PrismaClient();
const repairVerified = process.argv.includes("--repair-verified-biomedical");
const fillMissing = process.argv.includes("--missing-only");
try {
  await db.$transaction(async prisma => {
    const total = DEPARTMENTS.reduce((sum, d) => sum + d.seats, 0);
    if (total !== 1305) throw new Error(`আসন-সংখ্যার যোগফল ১৩০৫ হওয়ার কথা, পেলাম ${total}`);

    const institution = await prisma.institution.findUnique({ where: { id: INSTITUTION_ID }, select: { id: true, name: true, verificationStatus: true } });
    if (!institution) throw new Error("inst_buet DB-তে নেই");
    console.log(`প্রতিষ্ঠান: ${institution.name} (${institution.verificationStatus})\n`);

    const summary = [];
    for (const dep of DEPARTMENTS) {
      const criteria = BASE_CRITERIA + dep.extra;
      if (criteria.length > 1200) throw new Error(`${dep.name}: additionalCriteria ${criteria.length} অক্ষর (সীমা ১২০০)`);

      // --- প্রোগ্রাম ---
      let program = await prisma.program.findFirst({ where: { institutionId: INSTITUTION_ID,
        OR: [{ slug: dep.slug }, ...(dep.existingId ? [{ id: dep.existingId }] : [])] } });
      let programNote = "আগে থেকেই আছে";
      if (!program) {
        program = await prisma.program.create({
          data: {
            institutionId: INSTITUTION_ID,
            name: dep.name,
            slug: dep.slug,
            level: "Undergraduate",
            pathwayCategory: "ENGINEERING",
            entryStage: "HSC",
            subjectAreas: [dep.area],
            availableGroups: ["Science"],
            durationMonths: dep.months ?? 48,
            description: `BUET ${SESSION} intake: ${dep.seats} seats.`,
            careerOutcomes: [],
            verificationStatus: "DRAFT",
            sourceUrl: SOURCE_URL
          }
        });
        programNote = "নতুন (DRAFT)";
      }

      // --- রুল ---
      const coreGrades = { Physics: 5, Chemistry: 5, "Higher Mathematics": 5 };
      const grades = dep.slug === "biomedical-engineering" ? { ...coreGrades, Biology: 4 } : coreGrades;
      const data = {
        institutionId: INSTITUTION_ID,
        programId: program.id,
        academicSession: SESSION,
        applicantStage: "HSC",
        allowedGroups: ["Science"],
        minimumSscGpa: 4.0,
        minimumHscGpa: 5.0,
        requiredSubjects: Object.keys(grades),
        minimumSubjectGrades: grades,
        additionalCriteria: criteria,
        sourceUrl: SOURCE_URL
      };
      const existing = await prisma.admissionRule.findFirst({ where: { programId: program.id, academicSession: SESSION } });
      if (existing && dep.slug === "biomedical-engineering") {
        const subjects = existing.requiredSubjects ?? [];
        const storedGrades = existing.minimumSubjectGrades ?? {};
        const legacyPending = existing.verificationStatus === "PENDING" &&
          existing.sourceUrl === SOURCE_URL && existing.additionalCriteria === criteria &&
          Array.isArray(subjects) && subjects.length === 3 && Object.keys(coreGrades).every(s => subjects.includes(s)) &&
          Object.keys(storedGrades).length === 3 && Object.entries(coreGrades).every(([s, grade]) => storedGrades[s] === grade);
        const targetedRepair = repairVerified && existing.verificationStatus === "VERIFIED";
        if (legacyPending || targetedRepair) {
          const matches = await prisma.admissionRule.count({ where: { programId: program.id, academicSession: SESSION } });
          if (matches !== 1 || existing.institutionId !== INSTITUTION_ID ||
              !Array.isArray(subjects) || !subjects.every(s => typeof s === "string") ||
              typeof storedGrades !== "object" || Array.isArray(storedGrades)) {
            throw new Error("Biomedical repair stopped: ambiguous rule identity or unexpected subject data.");
          }
          if (!subjects.includes("Biology") || storedGrades.Biology !== 4) {
            await prisma.admissionRule.update({ where: { id: existing.id }, data: {
              requiredSubjects: subjects.includes("Biology") ? subjects : [...subjects, "Biology"],
              minimumSubjectGrades: { ...storedGrades, Biology: 4 }
            } });
            console.log("Updated the Biomedical Biology requirement.");
          }
        }
      }
      let ruleNote;
      if (existing && fillMissing) {
        ruleNote = existing.verificationStatus;
      } else if (existing) {
        await prisma.admissionRule.update({ where: { id: existing.id }, data: { additionalCriteria: criteria, sourceUrl: SOURCE_URL } });
        ruleNote = `আপডেট (${existing.verificationStatus})`;
      } else {
        const created = await prisma.admissionRule.create({ data: { ...data, verificationStatus: "PENDING" } });
        ruleNote = `নতুন (${created.verificationStatus})`;
      }
      summary.push({ department: dep.name, seats: dep.seats, program: programNote, rule: ruleNote, criteriaChars: criteria.length });
    }

    console.table(summary);
    console.log(`মোট আসন (PDF-এর সাথে মিলিয়ে নাও): ${total} + সংরক্ষিত ৪ = ${total + 4}`);
  }, { isolationLevel: "Serializable", timeout: 120000 });
} finally {
  await db.$disconnect();
}
