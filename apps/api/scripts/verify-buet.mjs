// apps/api/verify-buet.mjs  (ব্যবহারের পর মুছে ফেলবে, বা scripts/ ফোল্ডারে রাখবে)
//
// BUET-এর DRAFT/PENDING প্রোগ্রাম, রুল ও সার্কুলার (2026-27) অ্যাডমিন API দিয়ে VERIFIED করে।
// অ্যাডমিন API ব্যবহার করে, তাই কে যাচাই করল তার রেকর্ড থাকে।
//
// ডিফল্টে শুধু তালিকা দেখায় (কিছু বদলায় না)। সত্যিই বদলাতে চাইলে শেষে --yes দাও।
//   TOKEN=... node verify-buet.mjs          (শুধু দেখা)
//   TOKEN=... node verify-buet.mjs --yes    (VERIFIED করা)

import { PrismaClient } from "@prisma/client";

const API = process.env.API_URL ?? "http://localhost:4000";
const TOKEN = process.env.TOKEN;
const APPLY = process.argv.includes("--yes");
const INSTITUTION_ID = "inst_buet";
const SESSION = "2026-27";

if (!TOKEN) throw new Error("TOKEN এনভায়রনমেন্ট ভেরিয়েবল দাওনি (ADMIN অ্যাকাউন্টের টোকেন)");

const prisma = new PrismaClient();
const programs = await prisma.program.findMany({
  where: { institutionId: INSTITUTION_ID, verificationStatus: { not: "VERIFIED" } },
  select: { id: true, name: true, verificationStatus: true },
  orderBy: { name: "asc" }
});
const rules = await prisma.admissionRule.findMany({
  where: { institutionId: INSTITUTION_ID, academicSession: SESSION, verificationStatus: { not: "VERIFIED" } },
  select: { id: true, verificationStatus: true, program: { select: { name: true } } },
  orderBy: { createdAt: "asc" }
});

const circulars = await prisma.circular.findMany({
  where: { institutionId: INSTITUTION_ID, academicSession: SESSION, verificationStatus: { not: "VERIFIED" } },
  select: { id: true, title: true, verificationStatus: true },
  orderBy: { createdAt: "asc" }
});

console.log(`যাচাইয়ের অপেক্ষায়: প্রোগ্রাম ${programs.length}, রুল ${rules.length}, সার্কুলার ${circulars.length}`);
console.table(programs.map((p) => ({ kind: "PROGRAM", name: p.name, status: p.verificationStatus })));
console.table(rules.map((r) => ({ kind: "ADMISSION_RULE", name: r.program?.name, status: r.verificationStatus })));
console.table(circulars.map((c) => ({ kind: "CIRCULAR", name: c.title.slice(0, 70), status: c.verificationStatus })));

if (!APPLY) {
  console.log("\nশুধু দেখানো হলো। VERIFIED করতে শেষে --yes যোগ করো।");
  await prisma.$disconnect();
  process.exit(0);
}

async function verify(kind, id) {
  const response = await fetch(`${API}/api/admin/content/${kind}/${id}/verification`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify({ status: "VERIFIED" })
  });
  if (!response.ok) {
    const body = await response.text();
    console.log(`  ব্যর্থ ${kind} ${id}: HTTP ${response.status} ${body.slice(0, 200)}`);
    return false;
  }
  return true;
}

let ok = 0;
let failed = 0;
// আগে প্রোগ্রাম, তারপর রুল ও সার্কুলার (এগুলো প্রোগ্রামের ওপর নির্ভর করে)
for (const p of programs) (await verify("PROGRAM", p.id)) ? ok++ : failed++;
for (const r of rules) (await verify("ADMISSION_RULE", r.id)) ? ok++ : failed++;
for (const c of circulars) (await verify("CIRCULAR", c.id)) ? ok++ : failed++;
console.log(`\nসফল: ${ok}, ব্যর্থ: ${failed}`);
await prisma.$disconnect();
