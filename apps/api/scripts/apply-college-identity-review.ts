import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { parseCsv } from "../src/import/csv.js";

const fileName = "college-identity-review.csv";
const bytes = await readFile(new URL("../../../data/imports/" + fileName, import.meta.url));
const rows = parseCsv(bytes.toString("utf8")).records.map(record => record.values);
const approved = new Set(["survey-name-match", "survey-alias-match", "board-name-match", "official-name-match"]);
const commit = process.argv.includes("--commit");
const source = "source_banbeis";
const db = new PrismaClient();
try {
  await db.$transaction(async tx => {
    let changed = 0;
    for (const row of rows.filter(r => approved.has(r.decision))) {
      const matches = await tx.institution.findMany({ where: { OR: [
        { slug: row.slug }, { officialCode: row.eiin }, { dataSourceId: source, sourceRecordId: row.eiin }
      ] }, include: { districtRef: true } });
      const inst = matches[0];
      if (matches.length !== 1 || inst.slug !== row.slug || inst.name !== row.name ||
          inst.type !== "COLLEGE" || inst.district !== row.district || inst.districtRef?.name !== row.district ||
          inst.divisionId !== inst.districtRef.divisionId ||
          (inst.officialCode && inst.officialCode !== row.eiin) ||
          (inst.dataSourceId && inst.dataSourceId !== source) ||
          (inst.sourceRecordId && inst.sourceRecordId !== row.eiin)) {
        throw new Error("Identity conflict for EIIN " + row.eiin);
      }
      if (inst.verificationStatus === "VERIFIED" && inst.officialCode === row.eiin &&
          inst.dataSourceId === source && inst.sourceRecordId === row.eiin) continue;
      if (inst.verificationStatus !== "DRAFT") throw new Error("Unexpected review status for " + row.eiin);
      changed++;
      if (commit) await tx.institution.update({ where: { id: inst.id }, data: {
        officialCode: row.eiin, dataSourceId: source, sourceRecordId: row.eiin,
        sourceUrl: row.evidenceUrl, verificationStatus: "VERIFIED", verifiedAt: new Date()
      } });
    }
    if (commit && changed) await tx.dataImportRun.create({ data: {
      dataSourceId: source, fileName, fileSha256: createHash("sha256").update(bytes).digest("hex"),
      status: "COMMITTED", completedAt: new Date(), recordsRead: rows.length, recordsAccepted: changed,
      validationLog: { scope: "college identity and district", held: rows.filter(r => !approved.has(r.decision)).map(r => r.eiin) }
    } });
    console.log(JSON.stringify({ mode: commit ? "commit" : "dry-run", changes: changed,
      held: rows.filter(r => !approved.has(r.decision)).map(r => r.eiin) }));
  }, { isolationLevel: "Serializable", timeout: 120000 });
} finally { await db.$disconnect(); }
