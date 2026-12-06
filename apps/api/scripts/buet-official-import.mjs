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

const prisma = new PrismaClient();

const INSTITUTION_ID = "inst_buet";
const SESSION = "2026-27";
// PDF যে পেজ/লিংক থেকে পেয়েছ, সেটার ঠিকানা এখানে বসাও (https দিয়ে শুরু)। ভুল হলে পরে বদলানো যাবে।
const SOURCE_URL = "https://ugadmission.buet.ac.bd/";

const BASE_CRITERIA =
  "Eligibility to sit the BUET 2026-27 admission test (Bangladeshi applicants, Science group): SSC GPA of at least 4.00 out of 5.00 " +
  "and HSC GPA of 5.00 with a grade point of 5.00 separately in Higher Mathematics, Physics and Chemistry. " +
  "Passing years: SSC 2023 or 2024 with HSC 2026, or SSC 2023 with HSC 2025 only if the revised HSC result was received after 2 December 2025. " +
  "Test shortlist: top 10,000 applicants (ties at the 10,000th place included) ranked by combined HSC marks in Higher Mathematics, Physics and Chemistry, " +
  "then by marks in Higher Mathematics and Physics. Online application: 1 December 2026 to 7 January 2027. Admission test: 1 February 2027.";

const MODULE_A = " To be admitted, an applicant must score at least 200 out of 600 in the written test (Module A).";
const ARCHITECTURE =
  " For Architecture, a minimum of 160 out of 400 in Module B (freehand drawing and visual-spatial intelligence) is required; " +
  "merit is 30% Module A plus 70% Module B.";
const BIOMEDICAL = MODULE_A + " Biomedical Engineering also requires at least grade point 4.00 in HSC Biology (or grade B in GCE A-level Biology).";

// আসন-সংখ্যা: PDF-এর "৩। আসন সংখ্যা" তালিকা (মোট ১৩০৫ + সংরক্ষিত ৪ = ১৩০৯)
const DEPARTMENTS = [
  { name: "Chemical Engineering", slug: "chemical-engineering", seats: 120, extra: MODULE_A, area: "Engineering" },
  { name: "Materials and Metallurgical Engineering", slug: "materials-and-metallurgical-engineering", seats: 60, extra: MODULE_A, area: "Engineering" },
  { name: "Nanomaterials and Ceramic Engineering", slug: "nanomaterials-and-ceramic-engineering", seats: 30, extra: MODULE_A, area: "Engineering" },
  { name: "Civil Engineering", slug: "civil-engineering", seats: 195, extra: MODULE_A, area: "Engineering", existingId: "prog_buet_civil" },
  { name: "Water Resources Engineering", slug: "water-resources-engineering", seats: 30, extra: MODULE_A, area: "Engineering" },
  { name: "Mechanical Engineering", slug: "mechanical-engineering", seats: 180, extra: MODULE_A, area: "Engineering" },
  { name: "Naval Architecture and Marine Engineering", slug: "naval-architecture-and-marine-engineering", seats: 55, extra: MODULE_A, area: "Engineering" },
  { name: "Industrial and Production Engineering", slug: "industrial-and-production-engineering", seats: 120, extra: MODULE_A, area: "Engineering" },
  { name: "Electrical and Electronic Engineering", slug: "electrical-and-electronic-engineering", seats: 195, extra: MODULE_A, area: "Engineering" },
  { name: "Computer Science and Engineering", slug: "computer-science-and-engineering", seats: 180, extra: MODULE_A, area: "Engineering", existingId: "prog_buet_cse" },
  { name: "Biomedical Engineering", slug: "biomedical-engineering", seats: 50, extra: BIOMEDICAL, area: "Engineering" },
  { name: "Architecture", slug: "architecture", seats: 60, extra: ARCHITECTURE, area: "Architecture", months: 60 },
  { name: "Urban and Regional Planning", slug: "urban-and-regional-planning", seats: 30, extra: MODULE_A, area: "Planning" }
];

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
  let program = dep.existingId
    ? await prisma.program.findUnique({ where: { id: dep.existingId } })
    : await prisma.program.findFirst({ where: { institutionId: INSTITUTION_ID, slug: dep.slug } });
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
  const data = {
    institutionId: INSTITUTION_ID,
    programId: program.id,
    academicSession: SESSION,
    applicantStage: "HSC",
    allowedGroups: ["Science"],
    minimumSscGpa: 4.0,
    minimumHscGpa: 5.0,
    requiredSubjects: ["Physics", "Chemistry", "Higher Mathematics"],
    minimumSubjectGrades: { Physics: 5, Chemistry: 5, "Higher Mathematics": 5 },
    additionalCriteria: criteria,
    sourceUrl: SOURCE_URL
  };
  const existing = await prisma.admissionRule.findFirst({ where: { programId: program.id, academicSession: SESSION } });
  let ruleNote;
  if (existing) {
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
await prisma.$disconnect();
