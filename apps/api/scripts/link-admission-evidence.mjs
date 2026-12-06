import "dotenv/config";
import { PrismaClient } from "@prisma/client";

// Exact source hosts reviewed against the universities' own sites in December 2026.
const names = new Map(Object.entries({
  "bmu.edu.bd": "Bangladesh Maritime University",
  "bou.ac.bd": "Bangladesh Open University",
  "cub.edu.bd": "Canadian University of Bangladesh",
  "hau.ac.bd": "Habiganj Agricultural University",
  "isu.ac.bd": "International Standard University",
  "jkkniu.edu.bd": "Jatiya Kabi Kazi Nazrul Islam University",
  "kuriau.edu.bd": "Kurigram Agricultural University",
  "nstu.edu.bd": "Noakhali Science and Technology University",
  "nwu.ac.bd": "North Western University",
  "pust.ac.bd": "Pabna University of Science and Technology",
  "admission.sust.edu.bd": "Shahjalal University of Science and Technology",
  "sau.ac.bd": "Sylhet Agricultural University",
  "pub.ac.bd": "The People's University of Bangladesh",
  "bu.ac.bd": "University of Barishal"
}));
// Source record IDs are the importer's existing parent keys. Locations refer
// to a listed campus (Narsingdi for People's University, which also lists Dhaka).
const draftParents = new Map(Object.entries({
  "bmu.edu.bd": ["ugc:public:36", "Dhaka"],
  "bou.ac.bd": ["ugc:public:11", "Gazipur"],
  "cub.edu.bd": ["ugc:private:84", "Dhaka"],
  "hau.ac.bd": ["ugc:public:49", "Habiganj"],
  "isu.ac.bd": ["ugc:private:100", "Dhaka"],
  "jkkniu.edu.bd": ["ugc:public:25", "Mymensingh"],
  "kuriau.edu.bd": ["ugc:public:51", "Kurigram"],
  "nstu.edu.bd": ["ugc:public:22", "Noakhali"],
  "nwu.ac.bd": ["ugc:private:61", "Khulna"],
  "pust.ac.bd": ["ugc:public:29", "Pabna"],
  "admission.sust.edu.bd": ["ugc:public:8", "Sylhet"],
  "sau.ac.bd": ["ugc:public:27", "Sylhet"],
  "pub.ac.bd": ["ugc:private:12", "Narsingdi"],
  "bu.ac.bd": ["ugc:public:34", "Barishal"]
}));
function host(url) {
  try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ""); }
  catch { return ""; }
}
const normalize = value => value.toLowerCase().replaceAll("&", "and").replace(/[^a-z0-9]/g, "");
const db = new PrismaClient();
const commit = process.argv.includes("--commit");
try {
  const report = await db.$transaction(async tx => {
    const schools = await tx.institution.findMany({
      select: { id: true, name: true, slug: true, websiteUrl: true, dataSourceId: true, sourceRecordId: true, type: true, verificationStatus: true }
    });
    const where = { dataset: "ADMISSION", verificationStatus: "PENDING", institutionId: null, programId: null };
    const rows = await tx.sourceEvidence.findMany({ where, select: {
      id: true, sourceUrl: true, dataSourceId: true, parentSourceRecordId: true
    } });
    const held = {};
    const drafts = [];
    if (process.argv.includes("--create-reviewed-drafts")) {
      const districts = await tx.district.findMany();
      for (const [domain, [sourceRecordId, district]] of draftParents) {
        const group = rows.filter(row => host(row.sourceUrl) === domain);
        if (!group.length) continue;
        const name = names.get(domain);
        const websiteHost = domain.replace(/^admission\./, "");
        const existing = schools.filter(s => normalize(s.name) === normalize(name));
        const keyed = schools.filter(s => s.dataSourceId === "source_ugc" && s.sourceRecordId === sourceRecordId);
        if (group.some(row => row.dataSourceId !== "source_ugc" || row.parentSourceRecordId !== sourceRecordId) ||
            keyed.some(s => !existing.includes(s)) ||
            schools.some(s => s.websiteUrl && host(s.websiteUrl) === websiteHost && !existing.includes(s))) {
          throw new Error("Conflicting catalog or evidence identity: " + domain);
        }
        if (existing.length) continue;
        const places = districts.filter(d => d.name === district);
        if (places.length !== 1) throw new Error("Unknown or ambiguous district: " + district);
        const data = { name, slug: name.toLowerCase().replace(/'/g, "").replace(/[^a-z0-9]+/g, "-"),
          type: sourceRecordId.includes(":public:") ? "PUBLIC_UNIVERSITY" : "PRIVATE_UNIVERSITY",
          district, districtId: places[0].id, divisionId: places[0].divisionId,
          sourceRecordId, dataSourceId: "source_ugc", websiteUrl: "https://" + websiteHost,
          sourceUrl: "https://" + websiteHost, verificationStatus: "DRAFT" };
        if (schools.some(s => s.slug === data.slug)) throw new Error("Slug already in use: " + data.slug);
        schools.push(commit ? await tx.institution.create({ data }) : { ...data, id: "preview:" + sourceRecordId });
        drafts.push(name);
      }
    }
    let changes = 0;
    for (const row of rows) {
      const domain = host(row.sourceUrl);
      const name = names.get(domain);
      const candidates = name ? schools.filter(s => normalize(s.name) === normalize(name)) : [];
      const target = candidates[0];
      const expectedDomain = domain === "admission.sust.edu.bd" ? "sust.edu.bd" : domain;
      let reason;
      if (!name) reason = "outside reviewed domestic domains";
      else if (candidates.length !== 1) reason = "missing or ambiguous catalog name";
      else if (!["PUBLIC_UNIVERSITY", "PRIVATE_UNIVERSITY"].includes(target.type) ||
          !["DRAFT", "VERIFIED"].includes(target.verificationStatus)) reason = "catalog type or status differs";
      else if (target.websiteUrl && ![domain,expectedDomain].includes(host(target.websiteUrl))) reason = "catalog website differs";
      else if (row.parentSourceRecordId && target.dataSourceId === row.dataSourceId && target.sourceRecordId &&
          target.sourceRecordId !== row.parentSourceRecordId) reason = "parent source ID differs";
      else if (row.parentSourceRecordId && schools.some(s => s.id !== target.id && s.dataSourceId === row.dataSourceId &&
          s.sourceRecordId === row.parentSourceRecordId)) reason = "parent source ID points elsewhere";
      if (reason) {
        const key = domain + " — " + reason;
        held[key] = (held[key] ?? 0) + 1;
        continue;
      }
      if (commit) await tx.sourceEvidence.update({ where: { id: row.id, ...where }, data: { institutionId: target.id } });
      changes++;
    }
    return { mode: commit ? "commit" : "dry-run", checked: rows.length, changes, drafts, held };
  }, { isolationLevel: "Serializable", timeout: 120000 });
  console.log(JSON.stringify(report, null, 2));
} finally { await db.$disconnect(); }
