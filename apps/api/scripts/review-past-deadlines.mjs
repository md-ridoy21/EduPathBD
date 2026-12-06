import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const reviewed = JSON.parse(await readFile(new URL("../../../data/imports/reviewed-past-deadlines.json", import.meta.url), "utf8"));
const commit = process.argv.includes("--commit");
const db = new PrismaClient();
try {
  const result = await db.$transaction(async tx => {
    const changes = [];
    for (const item of reviewed) {
      const row = await tx.sourceEvidence.findUniqueOrThrow({
        where: { id: item.id }, include: { institution: { select: { name: true } } }
      });
      if (row.dataset !== "ADMISSION" || row.candidateType !== "DATE_OR_DEADLINE" ||
          row.sourceUrl !== item.sourceUrl || row.institution?.name !== item.institution || row.programId !== null ||
          createHash("sha256").update(row.sourceCandidateText).digest("hex") !== item.excerptSha256 ||
          !(new Date((item.deadline ?? item.archiveAfter) + "T23:59:59.999+06:00").getTime() < Date.now())) {
        throw new Error("Evidence differs from the reviewed deadline: " + item.id);
      }
      if (row.verificationStatus === "OUTDATED") continue;
      if (row.verificationStatus !== "PENDING") throw new Error("Review status changed: " + item.id);
      changes.push(row.id);
    }
    if (commit && changes.length) {
      const { count } = await tx.sourceEvidence.updateMany({
        where: { id: { in: changes }, verificationStatus: "PENDING" }, data: { verificationStatus: "OUTDATED" }
      });
      if (count !== changes.length) throw new Error("Concurrent evidence update; retry the review.");
    }
    return { mode: commit ? "commit" : "dry-run", reviewed: reviewed.length, changes: changes.length,
      pendingAdmissionEvidence: await tx.sourceEvidence.count({ where: { dataset: "ADMISSION", verificationStatus: "PENDING" } }) };
  }, { isolationLevel: "Serializable", timeout: 120000 });
  console.log(JSON.stringify(result));
} finally { await db.$disconnect(); }
