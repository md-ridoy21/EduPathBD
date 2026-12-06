import { campusLocalities } from "../src/data/campus-localities.js";
import "dotenv/config";
import { readFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import { parseCsv } from "../src/import/csv.js";

const historicalNames: Record<string, string> = {
  "agargaon-taltala-govt-colony-high-school-mohila-college-eiin-108262": "Agargaon Taltala Govt. Colony High School & Mohila College",
  "govt-bangabandhu-college-pallabi-eiin-108211": "Govt. Bangabandhu College (Pallabi)",
  "govt-bangabandhu-college-rupsa-eiin-117393": "Govt. Bangabandhu College (Rupsa)"
};

const prisma = new PrismaClient();
try {
  const file = new URL("../../../data/imports/institutions-5districts-draft.csv", import.meta.url);
  const { records } = parseCsv(await readFile(file, "utf8"));
  const districts = await prisma.district.findMany({ select: { id: true, name: true, divisionId: true } });
  const byName = new Map(districts.map(d => [d.name, d]));
  let added = 0;
  let linked = 0;
  let sourced = 0;
  let renamed = 0;
  await prisma.$transaction(async tx => {
    for (const { id, slug, district, localityName } of campusLocalities) {
      await tx.institution.updateMany({
        where: { id, slug, district, localityType: null, localityName: null, upazilaId: null },
        data: { localityType: "CITY_AREA", localityName }
      });
    }
    for (const { values, row } of records) {
      const { name, slug, type, district, sourceUrl } = values;
      const place = byName.get(district);
      if (!place || type !== "COLLEGE" || !slug || !name) throw new Error(`Check district or college identity on row ${row}`);
      const location = { districtId: place.id, divisionId: place.divisionId };
      const existing = await tx.institution.findUnique({ where: { slug } });
      const renameDraft = existing?.verificationStatus === "DRAFT" && existing.name === historicalNames[slug];
      if (!existing) {
        await tx.institution.create({ data: { name, slug, type, district, sourceUrl, ...location, verificationStatus: "DRAFT" } });
        added++;
      } else if ((existing.name !== name && !renameDraft) || existing.type !== type || existing.district !== district ||
          (existing.districtId && existing.districtId !== place.id) || (existing.divisionId && existing.divisionId !== place.divisionId)) {
        throw new Error(`Existing college conflicts with CSV row ${row}: ${slug}`);
      } else if (existing.verificationStatus === "DRAFT") {
        const needsLocation = !existing.districtId || !existing.divisionId;
        const needsSource = !existing.sourceUrl && Boolean(sourceUrl);
        if (needsLocation || needsSource || renameDraft) {
          await tx.institution.update({ where: { slug, verificationStatus: "DRAFT", name: existing.name }, data: { ...location, ...(renameDraft && { name }), ...(needsSource && { sourceUrl }) } });
          if (renameDraft) renamed++;
          if (needsLocation) linked++;
          if (needsSource) sourced++;
        }
      }
    }
  }, {timeout: 120000});
  console.log(`Checked ${records.length} colleges. Added ${added} drafts and linked ${linked} existing drafts to their districts. Filled ${sourced} missing draft source links. Updated ${renamed} historical draft names.`);
} finally {
  await prisma.$disconnect();
}
