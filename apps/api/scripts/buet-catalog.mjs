export const INSTITUTION_ID = "inst_buet";
export const SESSION = "2026-27";
// PDF যে পেজ/লিংক থেকে পেয়েছ, সেটার ঠিকানা এখানে বসাও (https দিয়ে শুরু)। ভুল হলে পরে বদলানো যাবে।
export const SOURCE_URL = "https://ugadmission.buet.ac.bd/";

export const BASE_CRITERIA =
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
export const DEPARTMENTS = [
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

export const CIRCULARS = [
  {
    title: "BUET Undergraduate Admission 2026-27: Engineering and Urban & Regional Planning (Group A)",
    fee: 1500,
    architectureOnly: false
  },
  {
    title: "BUET Undergraduate Admission 2026-27: Architecture included (Group B)",
    fee: 2000,
    architectureOnly: true
  }
];
