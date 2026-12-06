// apps/api/buet-circular-import.mjs  (ব্যবহারের পর মুছে ফেলবে, বা scripts/ ফোল্ডারে রাখবে)
//
// সোর্স: BUET "Guidelines for Admission to Undergraduate Program, 2026-2027" (অফিশিয়াল PDF), পৃষ্ঠা ৫-৬।
//   - অনলাইন আবেদন শুরু: ১ ডিসেম্বর ২০২৬ (মঙ্গলবার) সকাল ১০:০০
//   - আবেদন শেষ: ৭ জানুয়ারি ২০২৭ (বৃহস্পতিবার) বিকাল ৩:০০
//   - ভর্তি পরীক্ষা: ১ ফেব্রুয়ারি ২০২৭ (সোমবার) সকাল ৯:০০
//   - মেধাক্রম তালিকা প্রকাশ (সম্ভাব্য): ২৮ ফেব্রুয়ারি ২০২৭
//   - আবেদন ফি: গ্রুপ "ক" (প্রকৌশল + নগর ও অঞ্চল পরিকল্পনা) ৳১৫০০; গ্রুপ "খ" (স্থাপত্যসহ) ৳২০০০
//
// সময় বাংলাদেশ সময় (UTC+6) ধরে রাখা হয়েছে। অবস্থা PENDING (VERIFIED নয়)।
// দুইবার চালালেও ডুপ্লিকেট হবে না।

import { PrismaClient } from "@prisma/client";

import { INSTITUTION_ID, SESSION, CIRCULARS } from "./buet-catalog.mjs";

const db = new PrismaClient();
const fillMissing = process.argv.includes("--missing-only");
try {
  await db.$transaction(async prisma => {
    // রুল যে সোর্স-লিংক দিয়ে ঢুকেছে, সার্কুলারেও সেটাই ব্যবহার হবে
    const anyRule = await prisma.admissionRule.findFirst({
      where: { institutionId: INSTITUTION_ID, academicSession: SESSION },
      select: { sourceUrl: true }
    });
    if (!anyRule) throw new Error("আগে buet-official-import.mjs চালাতে হবে (BUET-এর রুল DB-তে নেই)");
    const SOURCE_URL = anyRule.sourceUrl;

    const architecture = await prisma.program.findFirst({
      where: { institutionId: INSTITUTION_ID, slug: "architecture" },
      select: { id: true }
    });

    const startsAt = new Date("2026-12-01T10:00:00+06:00");
    const endsAt = new Date("2027-01-07T15:00:00+06:00");
    const examAt = new Date("2027-02-01T09:00:00+06:00");
    const resultAt = new Date("2027-02-28T00:00:00+06:00"); // PDF-এ "সম্ভাব্য তারিখ"

    const summary = [];
    for (const item of CIRCULARS) {
      const data = {
        institutionId: INSTITUTION_ID,
        programId: item.architectureOnly ? architecture?.id : undefined,
        title: item.title,
        academicSession: SESSION,
        applicationStartsAt: startsAt,
        applicationEndsAt: endsAt,
        examAt,
        resultAt,
        applicationFee: item.fee,
        sourceUrl: SOURCE_URL
      };
      const existing = await prisma.circular.findFirst({
        where: { institutionId: INSTITUTION_ID, academicSession: SESSION, title: item.title }
      });
      if (existing && fillMissing) continue;
      if (existing) {
        await prisma.circular.update({ where: { id: existing.id }, data });
        summary.push({ circular: item.title.slice(0, 60), fee: item.fee, result: `আপডেট (${existing.verificationStatus})` });
      } else {
        const created = await prisma.circular.create({ data: { ...data, verificationStatus: "PENDING" } });
        summary.push({ circular: item.title.slice(0, 60), fee: item.fee, result: `নতুন (${created.verificationStatus})` });
      }
    }

    console.table(summary);
    console.log(`আবেদন: ${startsAt.toISOString()} → ${endsAt.toISOString()} (UTC)`);
    console.log(`পরীক্ষা: ${examAt.toISOString()} (UTC) = ১ ফেব্রুয়ারি ২০২৭ সকাল ৯:০০ বাংলাদেশ সময়`);
    if (!architecture) console.log("সতর্কতা: Architecture প্রোগ্রাম পাওয়া যায়নি, তাই দ্বিতীয় সার্কুলার প্রোগ্রামের সাথে যুক্ত হয়নি।");
  }, { isolationLevel: "Serializable", timeout: 120000 });
} finally {
  await db.$disconnect();
}
