"""Render the live Prisma introspection as a one-sheet, vector PostgreSQL ERD."""
from collections import defaultdict
from heapq import heappop, heappush
import re
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from reportlab.lib.colors import HexColor
from reportlab import __file__ as reportlab_file
from reportlab.pdfbase.pdfmetrics import registerFont, stringWidth
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas

ROOT = Path(__file__).resolve().parents[1]
schema = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "apps/api/prisma/schema.prisma"
output = ROOT / "output/pdf/EduPath-BD-ERD.pdf"
models = dict(re.findall(r"^model (\w+)\s*\{(.*?)^\}", schema.read_text(), re.M | re.S))
if not models:
    raise ValueError("No Prisma models found")

domains = [
    ("Institutions & geography", "#116C60", "Institution Division District Upazila"),
    ("Programs & admissions", "#28589B", "Program AdmissionRule Circular Scholarship"),
    ("Students & applications", "#654C93", "User StudentProfile Application ApplicationDocument SavedItem"),
    ("Community", "#9A482F", "DiscussionPost Comment CommentVote Rating"),
    ("Sources & verification", "#80601C", "DataSource DataImportRun SourceEvidence"),
    ("Media & operations", "#3D6274", "Media GuideVideo Notification AiInteraction ContentReport AuditLog"),
]
groups = [(name, color, [n for n in names.split() if n in models]) for name, color, names in domains]
extra = sorted(set(models) - {n for _, _, names in groups for n in names})
if extra:
    groups.append(("Additional entities", "#505D70", extra))
groups = [g for g in groups if g[2]]
palette = {n: color for _, color, names in groups for n in names}
fields, relations, constraints = {}, {}, {}
for name, body in models.items():
    fields[name], relations[name] = [], []
    constraints[name] = re.findall(r"^\s*@@(unique|id)\(\[([^\]]+)\]", body, re.M)
    for key, kind, attrs in re.findall(r"^\s*(\w+)\s+([\w?\[\]]+)([^\n]*)", body, re.M):
        target = kind.rstrip("?[]")
        if target in models:
            rel = re.search(r"fields:\s*\[([^\]]+)\],\s*references:\s*\[([^\]]+)\]", attrs)
            if rel:
                relations[name].append((rel[1], target, rel[2], kind.endswith("?")))
        else:
            native = re.search(r"@db\.(\w+(?:\([^)]*\))?)", attrs)
            fields[name].append((key, kind + (" / " + native[1] if native else ""), attrs))

# Coordinates are grid units. Each lane is wide enough for multiple independent wires.
columns = [
    "Division District Upazila StudentProfile",
    "DataImportRun DataSource Institution SourceEvidence",
    "Scholarship AdmissionRule Program Circular",
    "GuideVideo Media Rating DiscussionPost Comment CommentVote",
    "ApplicationDocument Application User SavedItem",
    "AiInteraction AuditLog Notification ContentReport",
]
columns = [[name for name in col.split() if name in models] for col in columns]
if extra:
    columns.append(extra)
width, gutter, grid = 48, 14, 6
rects, field_y = {}, {}
for col, names in enumerate(columns):
    x, y = 6 + col * (width + gutter), 22
    for name in names:
        height = 6 + 2 * (len(fields[name]) + len(constraints[name]))
        rects[name] = (x, y, width, height)
        for j, (key, _, _) in enumerate(fields[name]):
            field_y[name,key] = y + 6 + 2*j
        y += height + 10
assert set(rects) == set(models)
xmax = max(x+w for x,y,w,h in rects.values())+7
ymax = max(y+h for x,y,w,h in rects.values())+8

# The search graph excludes table interiors and outlines. Individual arrows get
# distinct header ports. A perpendicular crossing is cheaper than sharing a lane.
walls = set()
for x,y,w,h in rects.values():
    walls.update((i,j) for i in range(x,x+w+1) for j in range(y,y+h+1))
incoming = defaultdict(list)
for name, items in relations.items():
    for fk,parent,pk,_ in items:
        incoming[parent].append((name,fk))
ports = {}
for parent, items in incoming.items():
    x,y,w,h = rects[parent]
    for i, item in enumerate(sorted(items, key=lambda e: (rects[e[0]][0],rects[e[0]][1],e[1]))):
        ports[item] = (x+round(w*(i+1)/(len(items)+1)),y)

occupied, segments = defaultdict(set), set()
def route(child, fk, parent):
    x,_,w,_ = rects[child]
    yy = field_y[child,fk.split(",")[0].strip()]
    px,py = ports[child,fk]
    goal = (px,py-1)
    queue, best, back = [], {}, {}
    for edge, step in [(x,-1),(x+w,1)]:
        start = (edge+step,yy,0)
        best[start] = 0
        back[start] = (edge,yy,None)
        heappush(queue,(abs(start[0]-px)+abs(yy-goal[1]),0,start))
    while queue:
        _,cost,state = heappop(queue)
        if cost != best[state]:
            continue
        a,b,axis = state
        if (a,b)==goal:
            points = [(px,py)]
            while state[2] is not None:
                points.append(state[:2])
                state=back[state]
            points.append(state[:2])
            points.reverse()
            for p,q in zip(points,points[1:]):
                axis=int(p[0]==q[0])
                segments.add(tuple(sorted((p,q))))
                occupied[p].add(axis)
                occupied[q].add(axis)
            return points
        for dx,dy in ((1,0),(-1,0),(0,1),(0,-1)):
            pt=(a+dx,b+dy)
            if not (1<=pt[0]<xmax and 16<=pt[1]<ymax) or pt in walls:
                continue
            direction=int(dx==0)
            step=1+11*(axis!=direction)
            if tuple(sorted(((a,b),pt))) in segments:
                step+=180
            if 1-direction in occupied.get(pt,()):
                step+=7
            new_cost=cost+step
            nxt=(*pt,direction)
            if new_cost < best.get(nxt,float("inf")):
                best[nxt]=new_cost
                back[nxt]=state
                heappush(queue,(new_cost+abs(pt[0]-px)+abs(pt[1]-goal[1]),new_cost,nxt))
    raise ValueError(f"No connector route from {child}.{fk} to {parent}")

edges=[(child,fk,parent,pk) for child,items in relations.items() for fk,parent,pk,_ in items]
edges.sort(key=lambda e: abs(rects[e[0]][0]-rects[e[2]][0])+abs(rects[e[0]][1]-rects[e[2]][1]))
routes=[(e,route(*e[:3])) for e in edges]

font_dir=Path(reportlab_file).parent/"fonts"
for name,file,system in [("Diagram","Vera.ttf","DejaVuSans.ttf"),("DiagramBold","VeraBd.ttf","DejaVuSans-Bold.ttf")]:
    font=font_dir/file
    registerFont(TTFont(name,str(font if font.exists() else Path("/usr/share/fonts/truetype/dejavu")/system)))

W,H=xmax*grid,ymax*grid
def label(x,y,value,size,color,bold=False,limit=None):
    font="DiagramBold" if bold else "Diagram"
    if limit:
        size=min(size,size*limit/max(1,stringWidth(value,font,size)))
    c.setFillColor(HexColor(color))
    c.setFont(font,size)
    c.drawString(x,H-y,value)

output.parent.mkdir(parents=True,exist_ok=True)
with TemporaryDirectory(dir=output.parent) as temp:
    draft=Path(temp)/"erd.pdf"
    c=Canvas(str(draft),pagesize=(W,H),invariant=True)
    c.setTitle("EduPath BD | Complete PostgreSQL ERD")
    c.setAuthor("EduPath BD")
    label(36,43,"EduPath BD",34,"#172E39",True)
    label(270,42,"PostgreSQL entity relationships",23,"#465F6A")
    label(36,76,f"{len(models)} entities   /   {len(edges)} foreign keys      |      Dot = foreign key row     Arrow = referenced table     PK = primary key     UQ = unique     ? = optional",16,"#465F6A")
    offset=36
    for title,color,_ in groups:
        c.setFillColor(HexColor(color))
        c.circle(offset+4,H-100,4,fill=1,stroke=0)
        label(offset+16,104,title,13,color,True)
        offset+=stringWidth(title,"DiagramBold",13)+43

    for (child,fk,parent,pk),points in routes:
        # Simplify the grid walk into long horizontal/vertical runs.
        bends=[points[0]]
        for p,q,r in zip(points,points[1:],points[2:]):
            if not (p[0]==q[0]==r[0] or p[1]==q[1]==r[1]):
                bends.append(q)
        bends.append(points[-1])
        path=c.beginPath()
        path.moveTo(bends[0][0]*grid,H-bends[0][1]*grid)
        for a,b in bends[1:]:
            path.lineTo(a*grid,H-b*grid)
        for color,weight in [("#FFFFFF",3.8),(palette[parent],1.35)]:
            c.setStrokeColor(HexColor(color))
            c.setLineWidth(weight)
            c.drawPath(path)
    for name,(x,y,w,h) in rects.items():
        x,y,w,h=[v*grid for v in (x,y,w,h)]
        c.setFillColor(HexColor("#FFFFFF"))
        c.setStrokeColor(HexColor("#A6BABE"))
        c.setLineWidth(.8)
        c.rect(x,H-y-h,w,h,fill=1)
        color=palette[name]
        c.setFillColor(HexColor(color))
        c.rect(x,H-y-24,w,24,fill=1,stroke=0)
        label(x+9,y+17,name,14,"#FFFFFF",True,w-18)
        fks={k for fk,_,_,_ in relations[name] for k in fk.split(", ")}
        for j,(key,kind,attrs) in enumerate(fields[name]):
            row=y+36+j*12
            if j%2==1:
                c.setFillColor(HexColor("#F0F4F4"))
                c.rect(x+1,H-row-6,w-2,12,fill=1,stroke=0)
            tags=" ".join(v for condition,v in [(key in fks,"FK"),("@id" in attrs,"PK"),("@unique" in attrs,"UQ")] if condition)
            label(x+7,row+3,key,9.3,"#172E39",key in fks,124)
            label(x+134,row+3,kind,8.8,"#435B65",limit=118)
            label(x+w-32,row+3,tags,8,color,True,29)
        for j,(kind,cols) in enumerate(constraints[name]):
            label(x+7,y+39+12*(len(fields[name])+j),f"{kind.upper()}  ({cols})",8.5,color,True,w-14)
    for (_,_,parent,_),points in routes:
        (a,b),(x,y)=points[0],points[-1]
        c.setFillColor(HexColor(palette[parent]))
        c.circle(a*grid,H-b*grid,2.4,fill=1,stroke=0)
        tip=c.beginPath()
        tip.moveTo(x*grid,H-y*grid)
        tip.lineTo(x*grid-3,H-y*grid+6)
        tip.lineTo(x*grid+3,H-y*grid+6)
        tip.close()
        c.drawPath(tip,fill=1,stroke=0)
    c.showPage()
    c.save()
    draft.replace(output)
print(f"{len(models)} entities and {len(edges)} foreign keys on one sheet: {output}")
