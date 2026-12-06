"""Normalize the BANBEIS college e-survey workbook. Requires openpyxl."""
import argparse
import csv
import hashlib
import json
import re
from pathlib import Path

from openpyxl import load_workbook

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("workbook", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("--year", type=int, required=True)
parser.add_argument("--source-page", required=True)
parser.add_argument("--original-url", required=True)
args = parser.parse_args()
schema = Path(__file__).resolve().parents[1] / "apps/api/src/data/bangladesh-locations.ts"
districts = {name: code for code, name in re.findall(
    r'district\("([^"]+)", "[^"]+", "([^"]+)"', schema.read_text()
)}
aliases = {"Norail": "Narail", "Maulvibazar": "Moulvibazar", "Brahamanbaria": "Brahmanbaria",
           "Netrakona": "Netrokona", "Coxs Bazar": "Cox's Bazar", "Nawabganj": "Chapainawabganj",
           "Jhalokati": "Jhalakathi"}
workbook = load_workbook(args.workbook, read_only=True, data_only=True)
rows = iter(workbook.active.values)
title = str(next(rows)[0])
if str(args.year) not in title:
    raise ValueError("Survey year differs from workbook title")
headers = next(rows)
records = []
seen = set()
for values in rows:
    if not any(values):
        continue
    row = dict(zip(headers, values))
    eiin = str(row["EIIN_NO"])
    district = row["DISTRICT_NAME"]
    kind = row["INSTITUTE_TYPE_NAME"]
    if not re.fullmatch(r"\d{6}", eiin) or eiin in seen or kind not in {"COLLEGE", "SCHOOL & COLLEGE"} or not row["INSTITUTE_NAME"]:
        raise ValueError(f"Invalid or duplicate institution: {eiin}")
    seen.add(eiin)
    records.append((eiin, row["INSTITUTE_NAME"], kind, districts[aliases.get(district, district)], district, row["THANA_NAME"]))
if len({r[3] for r in records}) != 64:
    raise ValueError("Expected all 64 districts")
args.output.mkdir(parents=True, exist_ok=False)
out = args.output / "institutions.csv"
with out.open("w", newline="", encoding="utf-8") as f:
    writer = csv.writer(f, lineterminator="\n")
    writer.writerow(["eiin", "name", "survey_type", "district_code", "survey_district", "survey_thana"])
    writer.writerows(records)
def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()
manifest = dict(surveyYear=args.year, sourcePage=args.source_page, originalUrl=args.original_url,
                originalSha256=digest(args.workbook), csvSha256=digest(out), expectedRows=len(records),
                expectedDistricts=64)
(args.output / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
