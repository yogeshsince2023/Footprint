"""Pure-Python IFC4 STEP exporter for HouseModel JSON (millimetres, zero external deps)."""

from __future__ import annotations

import math
import uuid
from pathlib import Path

IFC_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$"


def ifc_guid(seed: str) -> str:
    val = uuid.uuid5(uuid.NAMESPACE_URL, seed).int
    out = []
    for _ in range(22):
        out.append(IFC_CHARS[val % 64])
        val //= 64
    return "".join(reversed(out))


def step_str(value: str) -> str:
    return "'" + str(value).replace("'", "''") + "'"


def export_ifc(dest: Path, model: dict, title: str = "Footprint") -> Path:
    lines: list[str] = []
    idx = 0

    def add(entity: str) -> str:
        nonlocal idx
        idx += 1
        lines.append(f"#{idx}={entity};")
        return f"#{idx}"

    def pt3(x: float, y: float, z: float) -> str:
        return add(f"IFCCARTESIANPOINT(({x:.2f},{y:.2f},{z:.2f}))")

    def pt2(x: float, y: float) -> str:
        return add(f"IFCCARTESIANPOINT(({x:.2f},{y:.2f}))")

    def dir3(x: float, y: float, z: float) -> str:
        return add(f"IFCDIRECTION(({x:.6f},{y:.6f},{z:.6f}))")

    def place3(x: float, y: float, z: float, dx: float = 1.0, dy: float = 0.0, parent: str = "$") -> str:
        p = pt3(x, y, z)
        zdir = dir3(0.0, 0.0, 1.0)
        xdir = dir3(dx, dy, 0.0)
        axis = add(f"IFCAXIS2PLACEMENT3D({p},{zdir},{xdir})")
        return add(f"IFCLOCALPLACEMENT({parent},{axis})")

    person = add("IFCPERSON($,'Footprint',$,$,$,$,$,$)")
    org = add("IFCORGANIZATION($,'Footprint',$,$,$)")
    p_org = add(f"IFCPERSONANDORGANIZATION({person},{org},$)")
    app = add(f"IFCAPPLICATION({org},'0.1','Footprint','Footprint')")
    owner = add(f"IFCOWNERHISTORY({p_org},{app},$,.ADDED.,$,{p_org},{app},0)")

    origin = pt3(0, 0, 0)
    z_up = dir3(0, 0, 1)
    x_right = dir3(1, 0, 0)
    wcs = add(f"IFCAXIS2PLACEMENT3D({origin},{z_up},{x_right})")
    ctx = add(f"IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,{wcs},$)")
    body_ctx = add(f"IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,{ctx},$,.MODEL_VIEW.,$)")

    u_len = add("IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)")
    u_area = add("IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)")
    u_vol = add("IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)")
    u_ang = add("IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)")
    units = add(f"IFCUNITASSIGNMENT(({u_len},{u_area},{u_vol},{u_ang}))")

    project = add(f"IFCPROJECT({step_str(ifc_guid('proj:' + model.get('id', title)))},{owner},{step_str(title)},$,$,$,$,({ctx}),{units})")
    site_place = place3(0, 0, 0)
    site = add(f"IFCSITE({step_str(ifc_guid('site:' + model.get('id', title)))},{owner},'Site',$,$,{site_place},$,$,.ELEMENT.,$,$,$,$,$)")
    bld_place = place3(0, 0, 0, parent=site_place)
    bld = add(f"IFCBUILDING({step_str(ifc_guid('bld:' + model.get('id', title)))},{owner},{step_str(title)},$,$,{bld_place},$,$,.ELEMENT.,$,$,$)")
    add(f"IFCRELAGGREGATES({step_str(ifc_guid('rel:ps'))},{owner},$,$,{project},({site}))")
    add(f"IFCRELAGGREGATES({step_str(ifc_guid('rel:sb'))},{owner},$,$,{site},({bld}))")

    storey_refs: list[str] = []
    storey_map: dict[str, tuple[dict, str, str, list[str]]] = {}
    for lv in model["levels"]:
        elev = float(lv.get("elevation", 0))
        sp = place3(0, 0, elev, parent=bld_place)
        st = add(f"IFCBUILDINGSTOREY({step_str(ifc_guid('lv:' + lv['id']))},{owner},{step_str(lv['name'])},$,$,{sp},$,$,.ELEMENT.,{elev:.2f})")
        storey_refs.append(st)
        storey_map[lv["id"]] = (lv, st, sp, [])
    add(f"IFCRELAGGREGATES({step_str(ifc_guid('rel:bs'))},{owner},$,$,{bld},({','.join(storey_refs)}))")

    wall_refs: dict[str, tuple[dict, str, str, str]] = {}
    for w in model["walls"]:
        lv, st, sp, elems = storey_map[w["level"]]
        x0, y0 = map(float, w["start"])
        x1, y1 = map(float, w["end"])
        length = math.hypot(x1 - x0, y1 - y0)
        if length < 1:
            continue
        ux, uy = (x1 - x0) / length, (y1 - y0) / length
        th = float(w.get("thickness", 115))
        h = float(lv.get("floorToFloor", 3000) - lv.get("slabThickness", 150))
        wp = place3(x0, y0, 0, ux, uy, parent=sp)
        rect_center = add(f"IFCAXIS2PLACEMENT2D({pt2(length / 2, 0)},{add('IFCDIRECTION((1.,0.))')})")
        prof = add(f"IFCRECTANGLEPROFILEDEF(.AREA.,$,{rect_center},{length:.2f},{th:.2f})")
        solid_place = add(f"IFCAXIS2PLACEMENT3D({pt3(0, 0, 0)},{z_up},{x_right})")
        solid = add(f"IFCEXTRUDEDAREASOLID({prof},{solid_place},{z_up},{h:.2f})")
        rep = add(f"IFCSHAPEREPRESENTATION({body_ctx},'Body','SweptSolid',({solid}))")
        pdef = add(f"IFCPRODUCTDEFINITIONSHAPE($,$,({rep}))")
        wall_ent = add(f"IFCWALL({step_str(ifc_guid('w:' + w['id']))},{owner},{step_str(w['id'])},$,{step_str(w.get('kind', 'wall'))},{wp},{pdef},$,.STANDARD.)")
        elems.append(wall_ent)
        wall_refs[w["id"]] = (w, wall_ent, wp, st)

    door_kinds = {"door", "french_door", "sliding_door"}
    for o in model.get("openings", []):
        if o["wall"] not in wall_refs:
            continue
        w, wall_ent, wp, _ = wall_refs[o["wall"]]
        x0, y0 = map(float, w["start"])
        x1, y1 = map(float, w["end"])
        wlen = math.hypot(x1 - x0, y1 - y0)
        off = float(o["offset"]) * (wlen if o.get("offsetMode") == "ratio" else 1.0)
        ow = float(o.get("width", 900))
        oh = float(o.get("height", 2100 if o["kind"] in door_kinds else 1200))
        sill = float(o.get("sill", 0 if o["kind"] in door_kinds else 900))
        th = float(w.get("thickness", 115))
        op_place = place3(off, 0, sill, parent=wp)
        rc = add(f"IFCAXIS2PLACEMENT2D({pt2(ow / 2, 0)},{add('IFCDIRECTION((1.,0.))')})")
        prof = add(f"IFCRECTANGLEPROFILEDEF(.AREA.,$,{rc},{ow:.2f},{th + 40:.2f})")
        solid = add(f"IFCEXTRUDEDAREASOLID({prof},{add(f'IFCAXIS2PLACEMENT3D({pt3(0,0,0)},{z_up},{x_right})')},{z_up},{oh:.2f})")
        rep = add(f"IFCSHAPEREPRESENTATION({body_ctx},'Body','SweptSolid',({solid}))")
        pdef = add(f"IFCPRODUCTDEFINITIONSHAPE($,$,({rep}))")
        opening_el = add(f"IFCOPENINGELEMENT({step_str(ifc_guid('void:' + o['id']))},{owner},{step_str(o['id'])},$,$,{op_place},{pdef},$)")
        add(f"IFCRELVOIDSELEMENT({step_str(ifc_guid('relvoid:' + o['id']))},{owner},$,$,{wall_ent},{opening_el})")
        if o["kind"] != "opening":
            fill_place = place3(0, 0, 0, parent=op_place)
            f_prof = add(f"IFCRECTANGLEPROFILEDEF(.AREA.,$,{rc},{ow:.2f},{max(40.0, th * 0.3):.2f})")
            f_solid = add(f"IFCEXTRUDEDAREASOLID({f_prof},{add(f'IFCAXIS2PLACEMENT3D({pt3(0,0,0)},{z_up},{x_right})')},{z_up},{oh:.2f})")
            f_rep = add(f"IFCSHAPEREPRESENTATION({body_ctx},'Body','SweptSolid',({f_solid}))")
            f_pdef = add(f"IFCPRODUCTDEFINITIONSHAPE($,$,({f_rep}))")
            cls = "IFCDOOR" if o["kind"] in door_kinds else "IFCWINDOW"
            fill_el = add(f"{cls}({step_str(ifc_guid('op:' + o['id']))},{owner},{step_str(o['id'])},$,{step_str(o['kind'])},{fill_place},{f_pdef},$,{oh:.2f},{ow:.2f},$,$,$)")
            add(f"IFCRELFILLSELEMENT({step_str(ifc_guid('relfill:' + o['id']))},{owner},$,$,{opening_el},{fill_el})")

    for r in model["rooms"]:
        if r["level"] not in storey_map or len(r.get("polygon", [])) < 3:
            continue
        lv, st, sp, _ = storey_map[r["level"]]
        h = float(lv.get("floorToFloor", 3000) - lv.get("slabThickness", 150))
        pts = [pt2(float(x), float(y)) for x, y in r["polygon"]]
        pts.append(pts[0])
        poly = add(f"IFCPOLYLINE(({','.join(pts)}))")
        prof = add(f"IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,{poly})")
        solid = add(f"IFCEXTRUDEDAREASOLID({prof},{add(f'IFCAXIS2PLACEMENT3D({pt3(0,0,0)},{z_up},{x_right})')},{z_up},{h:.2f})")
        rep = add(f"IFCSHAPEREPRESENTATION({body_ctx},'Body','SweptSolid',({solid}))")
        pdef = add(f"IFCPRODUCTDEFINITIONSHAPE($,$,({rep}))")
        sp_place = place3(0, 0, 0, parent=sp)
        space = add(f"IFCSPACE({step_str(ifc_guid('r:' + r['id']))},{owner},{step_str(r['name'])},$,{step_str(r['type'])},{sp_place},{pdef},$,.ELEMENT.,.INTERNAL.,$)")
        add(f"IFCRELAGGREGATES({step_str(ifc_guid('relspace:' + r['id']))},{owner},$,$,{st},({space}))")

    for rf in model.get("roofs", []):
        if rf["level"] not in storey_map or len(rf.get("polygon", [])) < 3:
            continue
        lv, st, sp, elems = storey_map[rf["level"]]
        h = float(lv.get("floorToFloor", 3000) - lv.get("slabThickness", 150))
        pts = [pt2(float(x), float(y)) for x, y in rf["polygon"]]
        pts.append(pts[0])
        poly = add(f"IFCPOLYLINE(({','.join(pts)}))")
        prof = add(f"IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,{poly})")
        solid = add(f"IFCEXTRUDEDAREASOLID({prof},{add(f'IFCAXIS2PLACEMENT3D({pt3(0,0,h)},{z_up},{x_right})')},{z_up},150.00)")
        rep = add(f"IFCSHAPEREPRESENTATION({body_ctx},'Body','SweptSolid',({solid}))")
        pdef = add(f"IFCPRODUCTDEFINITIONSHAPE($,$,({rep}))")
        slab = add(f"IFCSLAB({step_str(ifc_guid('rf:' + rf['id']))},{owner},{step_str(rf['id'])},$,$,{place3(0,0,0,parent=sp)},{pdef},$,.ROOF.)")
        elems.append(slab)

    for lv_id, (_, st, _, elems) in storey_map.items():
        if elems:
            add(f"IFCRELCONTAINEDINSPATIALSTRUCTURE({step_str(ifc_guid('relcont:' + lv_id))},{owner},$,$,({','.join(elems)}),{st})")

    header = (
        "ISO-10303-21;\n"
        "HEADER;\n"
        "FILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');\n"
        f"FILE_NAME({step_str(dest.name)},'2026-12-15T00:00:00',('Footprint'),('Footprint'),'Footprint','','');\n"
        "FILE_SCHEMA(('IFC4'));\n"
        "ENDSEC;\n"
        "DATA;\n"
    )
    dest.write_text(header + "\n".join(lines) + "\nENDSEC;\nEND-ISO-10303-21;\n", encoding="utf8")
    return dest
