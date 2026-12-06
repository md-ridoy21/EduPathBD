import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const reviewed = JSON.parse(await readFile(new URL("../../../data/imports/reviewed-waiver-evidence.json", import.meta.url), "utf8"));
const commit = process.argv.includes("--commit");
const db = new PrismaClient();
try {
  const result = await db.$transaction(async tx => {
    const rows = await tx.sourceEvidence.findMany({
      where: { id: { in: reviewed.map(item => item.id) } },
      include: { institution: { select: { name: true } } }
    });
    const byId = new Map(rows.map(row => [row.id, row]));
    const changes = [];
    for (const item of reviewed) {
      const row = byId.get(item.id);
      if (!row || row.sourceUrl !== item.sourceUrl || row.institution?.name !== item.institution ||
          row.candidateType !== "GPA_OR_ELIGIBILITY" || row.programId !== null ||
          createHash("sha256").update(row.sourceCandidateText).digest("hex") !== item.excerptSha256) {
        throw new Error("Evidence differs from the reviewed excerpt: " + item.id);
      }
      if (row.dataset === "SCHOLARSHIP") continue;
      if (row.dataset !== "ADMISSION" || row.verificationStatus !== "PENDING") {
        throw new Error("Evidence was reviewed separately: " + item.id);
      }
      changes.push(item.id);
    }
    if (commit && changes.length) {
      const { count } = await tx.sourceEvidence.updateMany({
        where: { id: { in: changes }, dataset: "ADMISSION", verificationStatus: "PENDING" },
        data: { dataset: "SCHOLARSHIP" }
      });
      if (count !== changes.length) throw new Error("Concurrent evidence update; retry the review.");
    }
    return { mode: commit ? "commit" : "dry-run", reviewed: reviewed.length, changes: changes.length,
      pendingAdmissionEvidence: await tx.sourceEvidence.count({ where: { dataset: "ADMISSION", verificationStatus: "PENDING" } }) };
  }, { isolationLevel: "Serializable", timeout: 120000 });
  console.log(JSON.stringify(result));
} finally { await db.$disconnect(); }
