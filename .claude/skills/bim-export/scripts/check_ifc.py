"""Check an IFC file: schema validation plus world-space bounding boxes of a few walls, a space and a window.

    uv run --no-project --with ifcopenshell --with numpy python .claude/skills/bim-export/scripts/check_ifc.py <file.ifc>

A wall whose face count is higher than 12 has had its opening voids cut. Bounding boxes are in metres.
"""

import sys

import ifcopenshell
import ifcopenshell.geom
import ifcopenshell.validate

f = ifcopenshell.open(sys.argv[1])
print("ifcopenshell", ifcopenshell.version, f.schema)

log = ifcopenshell.validate.json_logger()
ifcopenshell.validate.validate(f, log)
print("schema issues:", len(log.statements))
for s in log.statements[:5]:
    print("  ", str(s.get("message", ""))[:160])

st = ifcopenshell.geom.settings()
st.set("use-world-coords", True)
for e in f.by_type("IfcWall")[:3] + f.by_type("IfcSpace")[:1] + f.by_type("IfcWindow")[:1]:
    sh = ifcopenshell.geom.create_shape(st, e)
    v = sh.geometry.verts
    xs, ys, zs = v[0::3], v[1::3], v[2::3]
    lo = [round(min(a), 2) for a in (xs, ys, zs)]
    hi = [round(max(a), 2) for a in (xs, ys, zs)]
    print(e.is_a(), e.Name, "bbox m:", lo, hi, "faces", len(sh.geometry.faces) // 3)
