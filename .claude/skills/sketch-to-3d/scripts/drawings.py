# /// script
# requires-python = ">=3.10"
# dependencies = ["ezdxf>=1.4,<2", "reportlab>=4,<6"]
# ///
"""Export one selected Footprint proposal to dimensioned A3 sheets and metric CAD."""

import argparse
import base64
import csv
import hashlib
import json
import math
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape as xml_esc
from ifc_export import export_ifc

import ezdxf
from ezdxf.enums import TextEntityAlignment
from reportlab.lib.units import mm
from reportlab.pdfgen.canvas import Canvas

INK = "#193e34"
RUST = "#a35332"
MUTED = "#596b65"


def load(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def area(poly):
    return (
        abs(sum(x * v - y * u for (x, y), (u, v) in zip(poly, poly[1:] + poly[:1])))
        / 2e6
    )


def openings(wall, model):
    x, y = wall["start"]
    a, b = wall["end"]
    length = math.hypot(a - x, b - y)
    spans = []
    for o in model["openings"]:
        if o["wall"] != wall["id"]:
            continue
        left = o["offset"] * (length if o.get("offsetMode") == "ratio" else 1)
        spans.append((left, left + o["width"], o["kind"]))
    return sorted(spans)


def title(c, x, y, text, size=10, color=INK, font="Helvetica", width=0):
    text = str(text)
    if width:
        size = min(size, width * mm / max(c.stringWidth(text, font, 1), 0.01))
    c.setFillColor(color)
    c.setFont(font, size)
    c.drawString(x * mm, y * mm, text)


def line(c, x, y, a, b, color=INK, weight=0.18):
    c.setStrokeColor(color)
    c.setLineWidth(weight * mm)
    c.line(x * mm, y * mm, a * mm, b * mm)


def sheet(c, folder, number, level, model, brief, concept, layout, services=None):
    walls = [w for w in model["walls"] if w["level"] == level["id"]]
    rooms = [r for r in model["rooms"] if r["level"] == level["id"]]
    points = [w[k] for w in walls for k in ("start", "end")] + [
        p for r in rooms for p in r["polygon"]
    ]
    xs, ys = zip(*points)
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    dx, dy = x1 - x0, y1 - y0
    scale = next(
        s
        for s in (20, 25, 50, 75, 100, 125, 150, 200, 250, 500, 1000)
        if dx / s <= 246 and dy / s <= 214
    )

    def xy(x, y):
        return 156 + (x - (x0 + x1) / 2) / scale, 145 + (y - (y0 + y1) / 2) / scale

    doc = ezdxf.new("R2010", setup=True, units=ezdxf.units.MM)
    ms = doc.modelspace()
    layers = [
        ("WALL", 7),
        ("GLAZ", 4),
        ("DOOR", 3),
        ("FURN", 8),
        ("ROOM", 2),
        ("DIMS", 1),
    ]
    if services:
        layers.extend([("ELEC", 2), ("PLUMB", 5), ("HVAC", 4)])
    for name, color in layers:
        doc.layers.add("A-" + name, color=color)

    def outline(poly, layer, fill, edge):
        ms.add_lwpolyline(poly, close=True, dxfattribs={"layer": "A-" + layer})
        path = c.beginPath()
        for j, p in enumerate(poly):
            u, v = xy(*p)
            (path.lineTo if j else path.moveTo)(u * mm, v * mm)
        path.close()
        c.setFillColor(fill)
        c.setStrokeColor(edge)
        c.setLineWidth(0.45)
        c.drawPath(path, fill=1, stroke=1)

    for r in rooms:
        outline(r["polygon"], "ROOM", "#faf9f6", "#c1c8c2")
    for wall in walls:
        x, y = wall["start"]
        a, b = wall["end"]
        length = math.hypot(a - x, b - y)
        ux, uy = (a - x) / length, (b - y) / length

        def point(t, q, x=x, y=y, ux=ux, uy=uy):
            return x + ux * t - uy * q, y + uy * t + ux * q

        half = wall["thickness"] / 2
        cursor = -half
        for start, end, kind in openings(wall, model) + [
            (length + half, length + half, "end")
        ]:
            if start > cursor:
                outline(
                    [
                        point(cursor, -half),
                        point(start, -half),
                        point(start, half),
                        point(cursor, half),
                    ],
                    "WALL",
                    INK,
                    INK,
                )
            if kind == "window" or "door" in kind:
                layer = "GLAZ" if kind == "window" else "DOOR"
                for q in [-28, 28] if layer == "GLAZ" else [0]:
                    p, r = point(start, q), point(end, q)
                    ms.add_line(p, r, dxfattribs={"layer": "A-" + layer})
                    line(
                        c,
                        *xy(*p),
                        *xy(*r),
                        "#388584" if layer == "GLAZ" else RUST,
                        0.35,
                    )
            cursor = max(cursor, end)
    ids = {r["id"] for r in rooms}
    for item in layout:
        if item["room"] in ids:
            x, y, a, b = item["rect"]
            outline([(x, y), (a, y), (a, b), (x, b)], "FURN", "#e9dfcd", "#a18e74")
            if item["kind"] in ("bed", "sofa", "wardrobe", "counter"):
                side = item.get("side", "N")
                if side in ("N", "S"):
                    v = b - (b - y) * 0.24 if side == "N" else y + (b - y) * 0.24
                    p1, p2 = (x, v), (a, v)
                else:
                    u = a - (a - x) * 0.24 if side == "E" else x + (a - x) * 0.24
                    p1, p2 = (u, y), (u, b)
                line(c, *xy(*p1), *xy(*p2), "#a18e74")
                ms.add_line(p1, p2, dxfattribs={"layer": "A-FURN"})
    for idx, r in enumerate(rooms, 1):
        px, py = zip(*r["polygon"])
        x, y = (min(px) + max(px)) / 2, (min(py) + max(py)) / 2
        u, v = xy(x, y)
        ms.add_text(
            r["name"], height=scale * 2.2, dxfattribs={"layer": "A-ROOM"}
        ).set_placement((x, y), align=TextEntityAlignment.MIDDLE_CENTER)
        c.setFillColor(INK)
        c.circle(u * mm, v * mm, 3.2 * mm, fill=1, stroke=0)
        c.setFillColor("#ffffff")
        c.setFont("Helvetica-Bold", 8)
        c.drawCentredString(u * mm, (v - 1) * mm, str(idx))
    if services:
        for run in services.get("runs", []):
            if run.get("level") != level["id"] or len(run.get("path", [])) < 2:
                continue
            kind = run.get("kind")
            layer = "A-ELEC" if kind == "wire" else "A-HVAC" if kind in ("pipe", "duct") else "A-PLUMB"
            ms.add_lwpolyline(run["path"], dxfattribs={"layer": layer})
        for item in services.get("items", []):
            if item.get("level") != level["id"]:
                continue
            kind = item.get("kind", "")
            layer = (
                "A-ELEC"
                if kind in ("db", "switchboard", "light", "socket6", "socket16", "exhaust", "ev", "bell")
                else "A-HVAC"
                if kind in ("fan", "ac", "ac_out", "cooler")
                else "A-PLUMB"
            )
            ms.add_circle((item["x"], item["y"]), 110, dxfattribs={"layer": layer})
            if item.get("label"):
                ms.add_text(
                    item["label"], height=scale * 1.3, dxfattribs={"layer": layer}
                ).set_placement((item["x"], item["y"] + 160), align=TextEntityAlignment.BOTTOM_CENTER)
    for base, p1, p2, angle in [
        ((x0, y0 - 9 * scale), (x0, y0), (x1, y0), 0),
        ((x0 - 9 * scale, y0), (x0, y0), (x0, y1), 90),
    ]:
        ms.add_linear_dim(
            base=base,
            p1=p1,
            p2=p2,
            angle=angle,
            dimstyle="EZDXF",
            override={"dimscale": scale, "dimtxt": 2.5, "dimasz": 2.5, "dimdec": 0},
            dxfattribs={"layer": "A-DIMS"},
        ).render()
    doc.set_modelspace_vport(
        height=max(dy, dx) * 1.6, center=((x0 + x1) / 2, (y0 + y1) / 2)
    )
    if doc.audit().has_errors:
        raise ValueError("CAD audit failed")
    doc.saveas(folder / f"A{number:03}-floor.dxf")
    a, b = xy(x0, y0)
    e, f = xy(x1, y1)
    line(c, a, b - 9, e, b - 9)
    line(c, a - 9, b, a - 9, f)
    for t in (a, e):
        line(c, t, b - 11, t, b - 3)
    for t in (b, f):
        line(c, a - 11, t, a - 3, t)
    title(c, (a + e) / 2 - 5, b - 14, f"{dx:,.0f}")
    c.saveState()
    c.translate((a - 12) * mm, ((b + f) / 2 - 5) * mm)
    c.rotate(90)
    title(c, 0, 0, f"{dy:,.0f}")
    c.restoreState()
    title(c, 15, 279, brief.get("title", "Footprint"), 23, INK, "Times-Bold", 180)
    title(c, 220, 279, level["name"], 15, INK, "Helvetica-Bold", 70)
    line(c, 15, 272, 405, 272)
    line(c, 293, 26, 293, 272)
    title(c, 302, 260, "ROOM SCHEDULE", 10, RUST, "Helvetica-Bold")
    for xx, label in [(302, "Ref"), (311, "Room"), (351, "Extents (mm)"), (390, "m²")]:
        title(c, xx, 251, label, 9, MUTED)
    step = min(10, 152 / max(1, len(rooms)))
    for idx, r in enumerate(rooms, 1):
        px, py = zip(*r["polygon"])
        at = 248 - idx * step
        for x, text, width in [
            (302, str(idx), 6),
            (311, r["name"], 37),
            (351, f"{max(px) - min(px):.0f} × {max(py) - min(py):.0f}", 34),
            (390, f"{area(r['polygon']):.2f}", 14),
        ]:
            title(c, x, at, text, min(10, step * 2), INK, width=width)
    line(c, 302, 89, 405, 89)
    for k, note in enumerate(brief.get("reviewPoints", [])[:2]):
        title(c, 15, 32 + k * 4, "CHECK   /   " + note, 9, RUST, width=238)
    title(
        c,
        302,
        80,
        f"Modelled area     {sum(area(r['polygon']) for r in rooms):.2f} m²",
        12,
        INK,
        "Helvetica-Bold",
    )
    title(c, 302, 67, concept["name"], 16, INK, "Times-Bold", 102)
    north = model.get("north") or {}
    title(
        c,
        302,
        56,
        "North "
        + ("assumed" if north.get("source", "default") == "default" else "provided")
        + f"   /   {north.get('angle', 0)}° clockwise from up",
        9,
    )
    title(
        c,
        302,
        47,
        "Doors in ochre   /   Windows in teal   /   Furniture in sand",
        9,
        width=103,
    )
    title(c, 302, 38, "Overall extents include room edges and wall axes.", 9)
    title(
        c,
        302,
        30,
        "Room extents are bounding sizes. Areas follow polygons.",
        9,
        width=103,
    )
    line(c, 15, 24, 405, 24)
    title(
        c,
        15,
        14,
        f"FOOTPRINT     /     A{number:03}     /     1:{scale} at A3     /     Print at 100%",
        10,
        INK,
        "Helvetica-Bold",
    )
    title(
        c,
        202,
        14,
        "CONCEPT ONLY     /     Verify dimensions, openings and access before construction.",
        10,
        RUST,
        width=200,
    )
    c.showPage()


def export(root, out, option, images=None):
    model = load(root / "model.json")
    brief = load(root / "brief.json")
    layout = load(root / f"layout-{option}.json")
    interior = load(root / f"interior-{option}.json")
    concept = interior["concept"]
    if images:
        digest = images / "interior.sha256"
        expected = hashlib.sha256(
            (root / f"interior-{option}.json").read_bytes()
        ).hexdigest()
        if not digest.exists() or digest.read_text().strip() != expected:
            raise ValueError(
                "Render the selected interior first. Render metadata does not match this option."
            )
    services_file = root / "services.json"
    services_data = load(services_file) if services_file.exists() else None
    out.mkdir()
    c = Canvas(str(out / "proposal.pdf"), pagesize=(420 * mm, 297 * mm))
    c.setTitle(brief.get("title", "Footprint"))
    for i, level in enumerate(model["levels"], 1):
        if any(w["level"] == level["id"] for w in model["walls"]):
            sheet(c, out, i, level, model, brief, concept, layout, services_data)
    if images:
        for idx, (name, label) in enumerate(load(images / "views.json").items(), 1):
            if name != f"room-{idx}.png":
                raise ValueError("Expected numbered room stills")
            c.drawImage(
                str(images / name),
                15 * mm,
                30 * mm,
                390 * mm,
                249 * mm,
                preserveAspectRatio=True,
            )
            title(c, 15, 15, label, 19, INK, "Times-Bold")
            title(c, 180, 15, concept["name"], 12)
            title(c, 311, 15, "Illustrative styling    /    Cycles", 10, RUST)
            c.showPage()
    c.save()
    with (out / "rooms.csv").open("w", newline="", encoding="utf-8-sig") as f:
        rows = csv.writer(f)
        rows.writerow(
            ["Level", "Room ID", "Room", "Area m2", "Floor finish", "Furniture count"]
        )
        floors = {r["room"]: r["floor"]["name"] for r in concept["rooms"]}
        room_rows = [["Level", "Room ID", "Room", "Area m2", "Floor finish", "Furniture count"]]
        for r in model["rooms"]:
            values = [
                r["level"],
                r["id"],
                r["name"],
                round(area(r["polygon"]), 3),
                floors[r["id"]],
                sum(p["room"] == r["id"] for p in layout),
            ]
            room_rows.append(values)
            rows.writerow(
                [
                    "'" + v
                    if isinstance(v, str)
                    and v.lstrip().startswith(("=", "+", "-", "@"))
                    else v
                    for v in values
                ]
            )
    write_obj(out / "house.obj", model, interior.get("parts", []))
    export_ifc(out / "house.ifc", model, brief.get("title", "Footprint"))
    boq_sheets = [("Rooms", room_rows)]
    budget_file = root / "budget.json"
    if budget_file.exists():
        bdata = load(budget_file)
        boq_rows = [["Category", "Item", "Quantity", "Unit", "Rate (INR)", "Amount (INR)"]]
        for cat in bdata.get("categories", []):
            for it in cat.get("items", []):
                boq_rows.append([cat["name"], it["item"], it["qty"], it["unit"], it["rate"] or "", it["cost"]])
        boq_rows.append(["Total", f"{bdata.get('tierLabel', 'Standard')} ({bdata.get('areaSqft', 0)} sq ft)", "", "", bdata.get("perSqftINR", 0), bdata.get("totalINR", 0)])
        boq_sheets.append(("BOQ", boq_rows))
    services_file = root / "services.json"
    if services_file.exists():
        sdata = load(services_file)
        svc_rows = [["Circuit / System", "MCB (A)", "Wire", "Load (W)"]]
        for cir in sdata.get("circuits", []):
            svc_rows.append([cir["name"], cir["mcb"], cir["wire"], cir["load"]])
        for cl in sdata.get("clashes", []):
            svc_rows.append(["Clash warning", "", "", cl["message"]])
        boq_sheets.append(("Services", svc_rows))
        with (out / "services.csv").open("w", newline="", encoding="utf-8-sig") as sf:
            csv.writer(sf).writerows(svc_rows)
    write_xlsx(out / "boq.xlsx", boq_sheets)
    print(out / "proposal.pdf")


def write_obj(dest: Path, model: dict, parts: list[dict]):
    """Export walls, floor slabs and furniture parts as a metre-scale Wavefront OBJ."""
    lines = ["# Footprint Wavefront OBJ (metres, Y up)"]
    v_idx = 1

    def add_box(name: str, cx: float, cy: float, cz: float, sx: float, sy: float, sz: float, ang: float = 0.0):
        nonlocal v_idx
        lines.append(f"o {name}")
        hx, hy, hz = sx / 2, sy / 2, sz / 2
        ca, sa = math.cos(ang), math.sin(ang)
        local = [
            (-hx, -hy, -hz), (hx, -hy, -hz), (hx, hy, -hz), (-hx, hy, -hz),
            (-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz),
        ]
        for lx, ly, lz in local:
            wx = cx + lx * ca - lz * sa
            wz = cz + lx * sa + lz * ca
            lines.append(f"v {wx:.4f} {cy + ly:.4f} {wz:.4f}")
        faces = [
            (0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1),
            (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0),
        ]
        for a, b, c, d in faces:
            lines.append(f"f {v_idx + a} {v_idx + b} {v_idx + c} {v_idx + d}")
        v_idx += 8

    levels = {lv["id"]: lv for lv in model["levels"]}
    for w in model["walls"]:
        lv = levels[w["level"]]
        x0, y0 = w["start"][0] / 1000, w["start"][1] / 1000
        x1, y1 = w["end"][0] / 1000, w["end"][1] / 1000
        length = math.hypot(x1 - x0, y1 - y0)
        if length < 0.01:
            continue
        h = (lv["floorToFloor"] - lv["slabThickness"]) / 1000
        ey = lv["elevation"] / 1000
        ang = math.atan2(-(y1 - y0), x1 - x0)
        add_box(f"wall_{w['id']}", (x0 + x1) / 2, ey + h / 2, -(y0 + y1) / 2, length, h, w["thickness"] / 1000, ang)
    for i, p in enumerate(parts, 1):
        add_box(
            f"furn_{p.get('kind', 'item')}_{i}",
            (p["x0"] + p["x1"]) / 2,
            p["y0"] + p["h"] / 2,
            (p["z0"] + p["z1"]) / 2,
            max(0.02, p["x1"] - p["x0"]),
            max(0.02, p["h"]),
            max(0.02, p["z1"] - p["z0"]),
        )
    dest.write_text("\n".join(lines) + "\n", encoding="utf8")


def write_xlsx(dest: Path, sheets: list[tuple[str, list[list]]]):
    """Write a minimal valid OOXML .xlsx workbook using Python stdlib zipfile."""
    def col_ref(col_i: int, row_i: int) -> str:
        s = ""
        n = col_i
        while n >= 0:
            s = chr(65 + (n % 26)) + s
            n = n // 26 - 1
        return f"{s}{row_i}"

    def sheet_xml(rows: list[list]) -> str:
        out = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>']
        for r_idx, row in enumerate(rows, 1):
            cells = []
            for c_idx, val in enumerate(row):
                ref = col_ref(c_idx, r_idx)
                if isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(val):
                    cells.append(f'<c r="{ref}"><v>{val}</v></c>')
                else:
                    cells.append(f'<c r="{ref}" t="inlineStr"><is><t>{xml_esc("" if val is None else str(val))}</t></is></c>')
            out.append(f'<row r="{r_idx}">{"".join(cells)}</row>')
        out.append("</sheetData></worksheet>")
        return "".join(out)

    ct_overrides = "".join(
        f'<Override PartName="/xl/worksheets/sheet{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        for i in range(1, len(sheets) + 1)
    )
    wb_sheets = "".join(
        f'<sheet name="{xml_esc(name[:31])}" sheetId="{i}" r:id="rId{i}"/>'
        for i, (name, _) in enumerate(sheets, 1)
    )
    wb_rels = "".join(
        f'<Relationship Id="rId{i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{i}.xml"/>'
        for i in range(1, len(sheets) + 1)
    )
    with zipfile.ZipFile(dest, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>{ct_overrides}</Types>')
        zf.writestr("_rels/.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')
        zf.writestr("xl/workbook.xml", f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>{wb_sheets}</sheets></workbook>')
        zf.writestr("xl/_rels/workbook.xml.rels", f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">{wb_rels}</Relationships>')
        for i, (_, rows) in enumerate(sheets, 1):
            zf.writestr(f"xl/worksheets/sheet{i}.xml", sheet_xml(rows))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("presentation", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--option", type=int, default=1)
    parser.add_argument("--images", type=Path)
    args = parser.parse_args()
    export(args.presentation, args.output, args.option, args.images)
