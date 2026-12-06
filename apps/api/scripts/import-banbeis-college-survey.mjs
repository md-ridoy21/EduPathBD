import "dotenv/config";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import { parseCsv } from "../src/import/csv.ts";

const dir = process.argv.find(arg => arg.startsWith("--snapshot="))?.slice(11)
  ?? fileURLToPath(new URL("../../../data/imports/banbeis-2024/", import.meta.url));
const commit = process.argv.includes("--commit");
const manifest = JSON.parse(await readFile(resolve(dir, "manifest.json"), "utf8"));
const csv = await readFile(resolve(dir, "institutions.csv"));
const hash = createHash("sha256").update(csv).digest("hex");
const source = "source_banbeis";
const rows = parseCsv(csv.toString("utf8"), { maxRows: 100000 }).records.map(r => r.values);
if (hash !== manifest.csvSha256 || rows.length !== manifest.expectedRows ||
    new Set(rows.map(r => r.eiin)).size !== rows.length ||
    new Set(rows.map(r => r.district_code)).size !== manifest.expectedDistricts ||
    new URL(manifest.sourcePage).hostname !== "banbeis.gov.bd" ||
    rows.some(r => !/^\d{6}$/.test(r.eiin) || !r.name || !["SCHOOL & COLLEGE", "COLLEGE"].includes(r.survey_type))) {
  throw new Error("Snapshot checksum, source, identity or coverage validation failed.");
}
const norm = name => name.toLowerCase().replace(/government|govt\.?/g, "govt").replace(/[^\p{L}\p{N}]/gu, "");
function add(index, key, value) {
  if (!key) return;
  if (!index.has(key)) index.set(key, new Set());
  index.get(key).add(value);
}
const db = new PrismaClient();
try {
  const result = await db.$transaction(async tx => {
    const districts = new Map((await tx.district.findMany()).map(d => [d.code,d]));
    const schools = await tx.institution.findMany({select:{
      id:true, name:true, slug:true, type:true, officialCode:true, districtId:true,
      dataSourceId:true, sourceRecordId:true
    }});
    const byCode = new Map(), byLocalName = new Map(), additions = [], held = [], nameDifferences = [];
    for (const s of schools) {
      add(byCode,s.officialCode,s);
      if (s.dataSourceId === source) add(byCode,s.sourceRecordId,s);
      add(byCode,s.slug.match(/(?:^|-)eiin-(\d{6})$/)?.[1],s);
      add(byLocalName,s.districtId + "/" + norm(s.name),s);
    }
    let existing = 0;
    for (const r of rows) {
      const district = districts.get(r.district_code);
      if (!district) throw new Error("Unknown district " + r.district_code);
      const matches = [...(byCode.get(r.eiin) ?? [])];
      const s = matches[0];
      if (matches.length) {
        if (matches.length !== 1 || s.type !== "COLLEGE" || s.districtId !== district.id ||
            s.dataSourceId !== source || s.sourceRecordId !== r.eiin || s.officialCode !== r.eiin) {
          held.push({eiin:r.eiin, reason:"existing identifier requires review"}); continue;
        }
        existing++;
        if (norm(s.name) !== norm(r.name)) nameDifferences.push({eiin:r.eiin,survey:r.name,catalog:s.name});
        continue;
      }
      if (byLocalName.has(district.id + "/" + norm(r.name))) {
        held.push({eiin:r.eiin,reason:"existing local name has a different or missing identifier"}); continue;
      }
      additions.push({name:r.name, slug:"banbeis-eiin-"+r.eiin, type:"COLLEGE", officialCode:r.eiin,
        dataSourceId:source,sourceRecordId:r.eiin,sourceUrl:manifest.sourcePage,
        district:district.name,districtId:district.id,divisionId:district.divisionId,verificationStatus:"DRAFT"});
    }
    const report = {surveyYear:manifest.surveyYear,rows:rows.length,districts:manifest.expectedDistricts,
      existing,newDrafts:additions.length,held,nameDifferences};
    if (commit && additions.length) {
      for (let i=0;i<additions.length;i+=400) await tx.institution.createMany({data:additions.slice(i,i+400)});
      await tx.dataImportRun.create({data:{dataSourceId:source,status:"COMMITTED",
        fileName:"banbeis-"+manifest.surveyYear+"/institutions.csv",fileSha256:hash,recordsRead:rows.length,
        recordsAccepted:existing+additions.length,recordsRejected:held.length,completedAt:new Date(),
        validationLog:{...report,originalSha256:manifest.originalSha256}}});
    }
    return report;
  }, {isolationLevel:"Serializable",timeout:180000});
  console.log(JSON.stringify({mode:commit?"commit":"dry-run",...result},null,2));
} finally { await db.$disconnect(); }
