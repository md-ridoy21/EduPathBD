"""Render all entities and foreign keys from a Prisma schema, including db pull --print output."""
import html
import re
import subprocess
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
schema = Path(sys.argv[1]) if len(sys.argv) > 1 else root / "apps/api/prisma/schema.prisma"
output = root / "output/pdf/EduPath-BD-ERD.pdf"
models = dict(re.findall(r"^model (\w+)\s*\{(.*?)^\}", schema.read_text(), re.M | re.S))
if not models:
    raise ValueError("Schema contains no models")
dot = ['digraph ERD {', 'graph [rankdir=LR, bgcolor="white", nodesep=.4, ranksep=1, pad=.35, labelloc=t, label="EduPath BD   |   PostgreSQL entity relationships\\nArrows point from foreign key to referenced key", fontsize=24, fontname="Helvetica"];', 'node [shape=plain, fontname="Helvetica"];', 'edge [color="#437b83", arrowsize=.65];']
edges = []
for name, body in models.items():
    rows = []
    for line in body.splitlines():
        field = re.match(r'\s*(\w+)\s+([\w?\[\]]+)(.*)', line)
        if not field:
            continue
        key, kind, attrs = field.groups()
        target = kind.rstrip('?[]')
        if target in models:
            relation = re.search(r'fields:\s*\[([^\]]+)\],\s*references:\s*\[([^\]]+)\]', attrs)
            if relation:
                for fk, pk in zip(*[group.split(',') for group in relation.groups()]):
                    edges.append(f'"{name}":"{fk.strip()}" -> "{target}":"{pk.strip()}";')
        else:
            tags = ' PK' if '@id' in attrs else ' UQ' if '@unique' in attrs else ''
            rows.append(f'<TR><TD PORT="{key}" ALIGN="LEFT">{key}{tags}</TD><TD ALIGN="LEFT">{html.escape(kind)}</TD></TR>')
    for constraint in re.findall(r'^\s*@@(unique|id)\(\[([^\]]+)\]', body, re.M):
        rows.append(f'<TR><TD COLSPAN="2">{constraint[0]} ({constraint[1]})</TD></TR>')
    dot.append(f'"{name}" [label=<<TABLE BORDER="1" CELLBORDER="0" CELLSPACING="0" CELLPADDING="4"><TR><TD COLSPAN="2" BGCOLOR="#064e54"><FONT COLOR="white"><B>{name}</B></FONT></TD></TR>{"".join(rows)}</TABLE>>];')
output.parent.mkdir(parents=True, exist_ok=True)
subprocess.run(["dot", "-Tpdf", "-o", str(output)], input='\n'.join(dot + edges + ['}']), text=True, check=True)
print(f"{len(models)} entities and {len(edges)} foreign keys: {output}")
