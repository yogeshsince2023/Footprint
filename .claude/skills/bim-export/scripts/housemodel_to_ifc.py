"""Prototype: HouseModel JSON -> IFC4 (walls with real opening voids, doors, windows, storeys, spaces).

Tested with IfcOpenShell 0.9.0 (`ifcopenshell.api.<module>.<function>` calls; 0.7 used different argument names). Run without adding it to the project:
    uv run --with ifcopenshell python .claude/skills/bim-export/scripts/housemodel_to_ifc.py <model.json> <out.ifc>

shortcut: straight walls only (arcs become their chord), wall ends are not joined at corners
(no IfcRelConnectsPathElements), no roofs/stairs/slabs/materials yet; move into
workers/sketchforge_workers/ifc_export.py with tests when IFC export becomes a product feature.
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import ifcopenshell
import ifcopenshell.api.aggregate
import ifcopenshell.api.context
import ifcopenshell.api.feature
import ifcopenshell.api.geometry
import ifcopenshell.api.project
import ifcopenshell.api.root
import ifcopenshell.api.spatial
import ifcopenshell.api.unit
import numpy as np

M = 0.001  # HouseModel is mm; the geometry API takes SI metres and converts to project units

IFC_CLASS = {
    "door": "IfcDoor",
    "french_door": "IfcDoor",
    "sliding_door": "IfcDoor",
    "window": "IfcWindow",
    "ventilator": "IfcWindow",
    "opening": None,  # a plain hole: void only, no filling
}


def placement(x_mm: float, y_mm: float, z_mm: float, angle: float = 0.0, across_mm: float = 0.0) -> np.ndarray:
    """Local X along `angle`; `across_mm` shifts along local Y (used to centre boxes on the wall centre-line)."""
    m = np.eye(4)
    c, s = math.cos(angle), math.sin(angle)
    m[0, 0], m[0, 1], m[1, 0], m[1, 1] = c, -s, s, c
    m[:3, 3] = ((x_mm - s * across_mm) * M, (y_mm + c * across_mm) * M, z_mm * M)
    return m


def box(f, body, product, length_mm: float, height_mm: float, thick_mm: float) -> None:
    """Wall-like box: local X along the length, Y from 0 to the thickness, Z up (place it with across=-thick/2)."""
    rep = ifcopenshell.api.geometry.add_wall_representation(
        f, context=body, length=length_mm * M, height=height_mm * M, thickness=thick_mm * M
    )
    ifcopenshell.api.geometry.assign_representation(f, product=product, representation=rep)


def convert(hm: dict) -> ifcopenshell.file:
    f = ifcopenshell.api.project.create_file(version="IFC4")
    project = ifcopenshell.api.root.create_entity(f, ifc_class="IfcProject", name=hm.get("id", "SketchForge"))
    ifcopenshell.api.unit.assign_unit(f)  # millimetres, like the HouseModel
    model_ctx = ifcopenshell.api.context.add_context(f, context_type="Model")
    body = ifcopenshell.api.context.add_context(
        f, context_type="Model", context_identifier="Body", target_view="MODEL_VIEW", parent=model_ctx
    )

    site = ifcopenshell.api.root.create_entity(f, ifc_class="IfcSite", name="Site")
    building = ifcopenshell.api.root.create_entity(f, ifc_class="IfcBuilding", name="Building")
    ifcopenshell.api.aggregate.assign_object(f, products=[site], relating_object=project)
    ifcopenshell.api.aggregate.assign_object(f, products=[building], relating_object=site)

    for level in hm["levels"]:
        if level.get("isRoof"):
            continue
        storey = ifcopenshell.api.root.create_entity(f, ifc_class="IfcBuildingStorey", name=level["name"])
        storey.Elevation = level["elevation"]
        ifcopenshell.api.aggregate.assign_object(f, products=[storey], relating_object=building)
        ifcopenshell.api.geometry.edit_object_placement(f, product=storey, matrix=placement(0, 0, level["elevation"]))
        base = level["elevation"]
        default_h = level["floorToFloor"] - level.get("slabThickness", 0)

        contained = []
        for w in (w for w in hm["walls"] if w["level"] == level["id"]):
            (x1, y1), (x2, y2) = w["start"], w["end"]
            length = math.hypot(x2 - x1, y2 - y1)
            if length < 1:
                continue
            angle = math.atan2(y2 - y1, x2 - x1)
            z0 = base + w.get("baseOffset", 0)
            wall = ifcopenshell.api.root.create_entity(f, ifc_class="IfcWall", name=w["id"])
            ifcopenshell.api.geometry.edit_object_placement(f, product=wall, matrix=placement(x1, y1, z0, angle, -w["thickness"] / 2))
            box(f, body, wall, length, w.get("height") or default_h, w["thickness"])
            contained.append(wall)

            for o in (o for o in hm["openings"] if o["wall"] == w["id"]):
                start = o["offset"] * length if o.get("offsetMode") == "ratio" else o["offset"]
                # The void is wider than the wall so it cuts cleanly through both faces.
                void = ifcopenshell.api.root.create_entity(f, ifc_class="IfcOpeningElement", name=f"{o['id']}_void")
                ifcopenshell.api.geometry.edit_object_placement(
                    f, product=void, matrix=placement(
                        x1 + math.cos(angle) * start, y1 + math.sin(angle) * start, z0 + o["sill"], angle, -(w["thickness"] + 20) / 2)
                )
                box(f, body, void, o["width"], o["height"], w["thickness"] + 20)
                ifcopenshell.api.feature.add_feature(f, feature=void, element=wall)

                cls = IFC_CLASS.get(o["kind"])
                if cls:
                    fill = ifcopenshell.api.root.create_entity(f, ifc_class=cls, name=o["id"])
                    fill.OverallWidth, fill.OverallHeight = o["width"], o["height"]
                    ifcopenshell.api.geometry.edit_object_placement(
                        f, product=fill, matrix=placement(
                            x1 + math.cos(angle) * start, y1 + math.sin(angle) * start, z0 + o["sill"], angle, -25)
                    )
                    box(f, body, fill, o["width"], o["height"], 50)
                    ifcopenshell.api.feature.add_filling(f, opening=void, element=fill)
                    contained.append(fill)

        for r in (r for r in hm["rooms"] if r["level"] == level["id"]):
            space = ifcopenshell.api.root.create_entity(f, ifc_class="IfcSpace", name=r["name"])
            space.LongName = r["type"]
            ifcopenshell.api.aggregate.assign_object(f, products=[space], relating_object=storey)
            ifcopenshell.api.geometry.edit_object_placement(f, product=space, matrix=placement(0, 0, base))
            rep = ifcopenshell.api.geometry.add_slab_representation(
                f, context=body, depth=(r.get("ceilingHeight") or default_h) * M,
                polyline=[(x * M, y * M) for x, y in r["polygon"]],
            )
            ifcopenshell.api.geometry.assign_representation(f, product=space, representation=rep)

        if contained:
            ifcopenshell.api.spatial.assign_container(f, products=contained, relating_structure=storey)

    return f


def main() -> None:
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    hm = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    f = convert(hm)
    f.write(sys.argv[2])
    print(
        f"wrote {sys.argv[2]}: {len(f.by_type('IfcBuildingStorey'))} storeys, {len(f.by_type('IfcWall'))} walls, "
        f"{len(f.by_type('IfcOpeningElement'))} voids, {len(f.by_type('IfcDoor'))} doors, "
        f"{len(f.by_type('IfcWindow'))} windows, {len(f.by_type('IfcSpace'))} spaces"
    )


if __name__ == "__main__":
    main()
