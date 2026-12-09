from __future__ import annotations

import json
import math
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator

from .models import HouseModel, Point2D, Polygon2D

_SCHEMA_PATH = Path(__file__).resolve().parent.parent / "housemodel.schema.json"
_SCHEMA = json.loads(_SCHEMA_PATH.read_text(encoding="utf-8"))
_VALIDATOR = Draft202012Validator(_SCHEMA)


@dataclass
class ValidationIssue:
    severity: str
    code: str
    message: str
    element_id: str | None = None


@dataclass
class ValidationResult:
    valid: bool
    errors: list[ValidationIssue]
    warnings: list[ValidationIssue]


def _wall_length(start: Point2D, end: Point2D) -> float:
    return math.hypot(end[0] - start[0], end[1] - start[1])


def _signed_area(poly: Polygon2D) -> float:
    area = 0.0
    n = len(poly)
    for i in range(n):
        a = poly[i]
        b = poly[(i + 1) % n]
        area += a[0] * b[1] - b[0] * a[1]
    return area / 2.0


def _orient(a: Point2D, b: Point2D, c: Point2D) -> float:
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])


def _on_segment(a: Point2D, b: Point2D, p: Point2D, eps: float = 1e-6) -> bool:
    scale = max(1.0, math.hypot(b[0] - a[0], b[1] - a[1]))
    return (
        min(a[0], b[0]) - eps <= p[0] <= max(a[0], b[0]) + eps
        and min(a[1], b[1]) - eps <= p[1] <= max(a[1], b[1]) + eps
        and abs(_orient(a, b, p)) <= eps * scale
    )


def _segments_properly_intersect(a1: Point2D, a2: Point2D, b1: Point2D, b2: Point2D) -> bool:
    o1 = _orient(a1, a2, b1)
    o2 = _orient(a1, a2, b2)
    o3 = _orient(b1, b2, a1)
    o4 = _orient(b1, b2, a2)
    eps = 1e-6
    return ((o1 > eps and o2 < -eps) or (o1 < -eps and o2 > eps)) and (
        (o3 > eps and o4 < -eps) or (o3 < -eps and o4 > eps)
    )


def _is_simple_polygon(poly: Polygon2D) -> bool:
    if len(poly) < 3 or abs(_signed_area(poly)) < 1e-3:
        return False
    n = len(poly)
    for i in range(n):
        a1 = poly[i]
        a2 = poly[(i + 1) % n]
        for j in range(i + 2, n):
            if i == 0 and j == n - 1:
                continue
            b1 = poly[j]
            b2 = poly[(j + 1) % n]
            if _segments_properly_intersect(a1, a2, b1, b2):
                return False
            if _on_segment(a1, a2, b1) or _on_segment(a1, a2, b2):
                return False
    return True


def _point_strictly_in_polygon(pt: Point2D, poly: Polygon2D) -> bool:
    n = len(poly)
    for i in range(n):
        if _on_segment(poly[i], poly[(i + 1) % n], pt, 1e-3):
            return False
    inside = False
    j = n - 1
    for i in range(n):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if (yi > pt[1]) != (yj > pt[1]) and pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def _polygons_overlap(a: Polygon2D, b: Polygon2D) -> bool:
    for i in range(len(a)):
        a1, a2 = a[i], a[(i + 1) % len(a)]
        for j in range(len(b)):
            b1, b2 = b[j], b[(j + 1) % len(b)]
            if _segments_properly_intersect(a1, a2, b1, b2):
                return True
    if any(_point_strictly_in_polygon(pt, b) for pt in a):
        return True
    if any(_point_strictly_in_polygon(pt, a) for pt in b):
        return True
    for i in range(len(a)):
        p1, p2 = a[i], a[(i + 1) % len(a)]
        if _point_strictly_in_polygon(((p1[0] + p2[0]) / 2.0, (p1[1] + p2[1]) / 2.0), b):
            return True
    return False


def validate_house_model(data: dict[str, Any] | HouseModel) -> ValidationResult:
    raw = data.model_dump(mode="json", exclude_none=True) if isinstance(data, HouseModel) else data
    errors: list[ValidationIssue] = []
    warnings: list[ValidationIssue] = []

    schema_errors = sorted(_VALIDATOR.iter_errors(raw), key=lambda e: list(e.path))
    if schema_errors:
        for err in schema_errors:
            path = "/" + "/".join(str(p) for p in err.path)
            errors.append(
                ValidationIssue(
                    severity="error",
                    code="SCHEMA_INVALID",
                    message=f"{path} {err.message}",
                )
            )
        return ValidationResult(valid=False, errors=errors, warnings=warnings)

    hm = data if isinstance(data, HouseModel) else HouseModel.model_validate(raw)

    seen_ids: set[str] = set()

    def register_id(eid: str, kind: str) -> None:
        if eid in seen_ids:
            errors.append(
                ValidationIssue("error", "DUPLICATE_ID", f"Duplicate id '{eid}' ({kind})", eid)
            )
        seen_ids.add(eid)

    for grp, kind in [
        (hm.levels, "level"),
        (hm.walls, "wall"),
        (hm.openings, "opening"),
        (hm.rooms, "room"),
        (hm.stairs, "stair"),
        (hm.columns, "column"),
        (hm.beams, "beam"),
        (hm.slabs, "slab"),
        (hm.roofs, "roof"),
        (hm.balconies, "balcony"),
        (hm.projections, "projection"),
        (hm.dimensions, "dimension"),
        (hm.furniture, "furniture"),
        (hm.cameras, "camera"),
    ]:
        for item in grp:
            register_id(item.id, kind)

    level_map = {lvl.id: lvl for lvl in hm.levels}
    wall_map = {w.id: w for w in hm.walls}

    sorted_levels = sorted(hm.levels, key=lambda lvl: lvl.index)
    for i in range(len(sorted_levels) - 1):
        curr, nxt = sorted_levels[i], sorted_levels[i + 1]
        if nxt.elevation <= curr.elevation:
            errors.append(
                ValidationIssue(
                    "error",
                    "LEVEL_ELEVATION_NOT_INCREASING",
                    f"Level '{nxt.id}' elevation ({nxt.elevation}) must exceed '{curr.id}' ({curr.elevation})",
                    nxt.id,
                )
            )

    for w in hm.walls:
        if w.level not in level_map:
            errors.append(
                ValidationIssue("error", "MISSING_LEVEL_REF", f"Wall '{w.id}' unknown level '{w.level}'", w.id)
            )
    for grp in (hm.columns, hm.beams, hm.slabs, hm.roofs, hm.balconies):
        for item in grp:
            if item.level not in level_map:
                errors.append(
                    ValidationIssue("error", "MISSING_LEVEL_REF", f"Element '{item.id}' unknown level '{item.level}'", item.id)
                )
    for p in hm.projections:
        if p.level not in level_map:
            errors.append(
                ValidationIssue("error", "MISSING_LEVEL_REF", f"Projection '{p.id}' unknown level '{p.level}'", p.id)
            )
        if p.hostWall not in wall_map:
            errors.append(
                ValidationIssue("error", "MISSING_WALL_REF", f"Projection '{p.id}' unknown wall '{p.hostWall}'", p.id)
            )

    openings_by_wall: dict[str, list[tuple[str, float, float]]] = {}
    for o in hm.openings:
        w = wall_map.get(o.wall)
        if not w:
            errors.append(
                ValidationIssue("error", "MISSING_WALL_REF", f"Opening '{o.id}' unknown wall '{o.wall}'", o.id)
            )
            continue
        w_len = _wall_length(w.start, w.end)
        abs_offset = o.offset * w_len if o.offsetMode == "ratio" else o.offset
        if abs_offset < 0 or abs_offset + o.width > w_len - 50:
            errors.append(
                ValidationIssue(
                    "error",
                    "OPENING_OUT_OF_WALL",
                    f"Opening '{o.id}' exceeds wall '{w.id}' length ({w_len:.1f} mm)",
                    o.id,
                )
            )
        lvl = level_map.get(w.level)
        max_h = w.height if w.height is not None else (lvl.floorToFloor - lvl.slabThickness if lvl else math.inf)
        if o.sill + o.height > max_h:
            errors.append(
                ValidationIssue(
                    "error",
                    "OPENING_EXCEEDS_HEIGHT",
                    f"Opening '{o.id}' sill+height ({o.sill + o.height}) exceeds wall height ({max_h})",
                    o.id,
                )
            )
        openings_by_wall.setdefault(w.id, []).append((o.id, abs_offset, abs_offset + o.width))

    for wid, items in openings_by_wall.items():
        items.sort(key=lambda x: x[1])
        for i in range(len(items) - 1):
            a_id, _, a_end = items[i]
            b_id, b_start, _ = items[i + 1]
            if b_start - a_end < 50:
                errors.append(
                    ValidationIssue(
                        "error",
                        "OPENINGS_OVERLAP",
                        f"Openings '{a_id}' and '{b_id}' on wall '{wid}' < 50 mm apart",
                        b_id,
                    )
                )

    rooms_by_level: dict[str, list[Any]] = {}
    for r in hm.rooms:
        if r.level not in level_map:
            errors.append(
                ValidationIssue("error", "MISSING_LEVEL_REF", f"Room '{r.id}' unknown level '{r.level}'", r.id)
            )
        for bw in r.boundaryWalls or []:
            if bw not in wall_map:
                errors.append(
                    ValidationIssue("error", "MISSING_WALL_REF", f"Room '{r.id}' unknown boundaryWall '{bw}'", r.id)
                )
        if not _is_simple_polygon(r.polygon):
            errors.append(
                ValidationIssue("error", "ROOM_POLYGON_INVALID", f"Room '{r.id}' polygon invalid", r.id)
            )
        elif _signed_area(r.polygon) <= 0:
            errors.append(
                ValidationIssue("error", "ROOM_POLYGON_NOT_CCW", f"Room '{r.id}' polygon must be CCW", r.id)
            )
        rooms_by_level.setdefault(r.level, []).append(r)

    for lvl_id, rlist in rooms_by_level.items():
        for i in range(len(rlist)):
            for j in range(i + 1, len(rlist)):
                if _polygons_overlap(rlist[i].polygon, rlist[j].polygon):
                    errors.append(
                        ValidationIssue(
                            "error",
                            "ROOMS_OVERLAP",
                            f"Rooms '{rlist[i].id}' and '{rlist[j].id}' overlap on '{lvl_id}'",
                            rlist[j].id,
                        )
                    )

    for st in hm.stairs:
        if st.fromLevel not in level_map:
            errors.append(
                ValidationIssue("error", "MISSING_LEVEL_REF", f"Stair '{st.id}' unknown fromLevel '{st.fromLevel}'", st.id)
            )
        if st.toLevel not in level_map:
            errors.append(
                ValidationIssue("error", "MISSING_LEVEL_REF", f"Stair '{st.id}' unknown toLevel '{st.toLevel}'", st.id)
            )
        from_l = level_map.get(st.fromLevel)
        to_l = level_map.get(st.toLevel)
        if from_l and to_l:
            rise_total = to_l.elevation - from_l.elevation
            if rise_total <= 0:
                errors.append(
                    ValidationIssue("error", "STAIR_INVALID_LEVELS", f"Stair '{st.id}' toLevel must be above fromLevel", st.id)
                )
            else:
                tread = st.tread or 275.0
                risers = round(rise_total / st.riser) if st.riser else math.ceil(rise_total / 175.0)
                actual_riser = rise_total / max(1, risers)
                if actual_riser > 190.0:
                    warnings.append(
                        ValidationIssue("warning", "STAIR_RISER_TOO_HIGH", f"Stair '{st.id}' riser {actual_riser:.1f} mm > 190 mm", st.id)
                    )
                if tread < 250.0:
                    warnings.append(
                        ValidationIssue("warning", "STAIR_TREAD_TOO_SMALL", f"Stair '{st.id}' tread {tread} mm < 250 mm", st.id)
                    )
                xs = [p[0] for p in st.box]
                ys = [p[1] for p in st.box]
                box_len = max(max(xs) - min(xs), max(ys) - min(ys))
                needed = (risers - 1) * tread if st.kind == "straight" else math.ceil((risers - 1) / 2) * tread + st.width
                if box_len + 1 < needed:
                    warnings.append(
                        ValidationIssue("warning", "STAIR_DOES_NOT_FIT", f"Stair '{st.id}' needs ~{needed:.0f} mm run, box is {box_len:.0f} mm", st.id)
                    )

    return ValidationResult(valid=len(errors) == 0, errors=errors, warnings=warnings)
