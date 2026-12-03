from __future__ import annotations

import io
import math

import ezdxf
from sketchforge_schema.models import HouseModel


def export_house_model_to_dxf(model: HouseModel) -> bytes:
    """Export HouseModel 2D plans to DXF (units = mm) with WALLS, DOORS, WINDOWS, TEXT, DIMS layers."""
    doc = ezdxf.new("R2010")
    doc.units = ezdxf.units.MM
    msp = doc.modelspace()

    for layer_name, color in [
        ("WALLS", 7),
        ("DOORS", 3),
        ("WINDOWS", 4),
        ("TEXT", 2),
        ("DIMS", 1),
    ]:
        if layer_name not in doc.layers:
            doc.layers.add(layer_name, color=color)

    for idx, lvl in enumerate(model.levels):
        x_offset = idx * 25000.0
        level_walls = {w.id: w for w in model.walls if w.level == lvl.id}

        for w in level_walls.values():
            dx = w.end[0] - w.start[0]
            dy = w.end[1] - w.start[1]
            ln = math.hypot(dx, dy)
            if ln < 1e-3:
                continue
            nx, ny = (-dy / ln) * (w.thickness / 2.0), (dx / ln) * (w.thickness / 2.0)
            p1 = (w.start[0] + x_offset + nx, w.start[1] + ny)
            p2 = (w.end[0] + x_offset + nx, w.end[1] + ny)
            p3 = (w.end[0] + x_offset - nx, w.end[1] - ny)
            p4 = (w.start[0] + x_offset - nx, w.start[1] - ny)
            msp.add_lwpolyline([p1, p2, p3, p4, p1], dxfattribs={"layer": "WALLS"})

        for op in model.openings:
            w = level_walls.get(op.wall)
            if not w:
                continue
            dx = w.end[0] - w.start[0]
            dy = w.end[1] - w.start[1]
            ln = math.hypot(dx, dy)
            if ln < 1e-3:
                continue
            ux, uy = dx / ln, dy / ln
            abs_off = op.offset * ln if op.offsetMode == "ratio" else op.offset
            s0 = (w.start[0] + x_offset + ux * abs_off, w.start[1] + uy * abs_off)
            s1 = (w.start[0] + x_offset + ux * (abs_off + op.width), w.start[1] + uy * (abs_off + op.width))
            layer = "DOORS" if "door" in op.kind else "WINDOWS"
            msp.add_line(s0, s1, dxfattribs={"layer": layer})

        for r in model.rooms:
            if r.level != lvl.id or not r.polygon:
                continue
            cx = sum(p[0] for p in r.polygon) / len(r.polygon) + x_offset
            cy = sum(p[1] for p in r.polygon) / len(r.polygon)
            msp.add_text(r.name, height=200, dxfattribs={"layer": "TEXT", "insert": (cx, cy)})

    buf = io.StringIO()
    doc.write(buf)
    return buf.getvalue().encode("utf-8")
