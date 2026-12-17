"""Design-rule checks on a HouseModel (mm). Idea from the concept-design skill; code is ours.

Each finding is advice for the architect, never an automatic edit (product rules 3 and 4).
"""
from __future__ import annotations

import math
from typing import Literal

from pydantic import BaseModel, Field
from sketchforge_schema.models import HouseModel, Opening, Room, Wall

Severity = Literal["error", "warning"]

HABITABLE = {"bedroom", "living", "kitchen", "dining", "study"}
MIN_AREA_M2 = {"bedroom": 7.5, "living": 9.0, "kitchen": 4.5, "dining": 6.0, "study": 5.0,
               "toilet": 1.2, "bath": 2.0}
MIN_SIDE_MM = {"bedroom": 2100, "living": 2400, "kitchen": 1500, "toilet": 900, "bath": 1200}
MIN_DOOR_MM = 700
TOUCH_MM = 150  # a door counts as opening into a room when its centre is this close to the room edge


class Finding(BaseModel):
    code: str
    severity: Severity
    message: str
    targets: list[str] = Field(default_factory=list)


def _area_mm2(poly: list[tuple[float, float]]) -> float:
    s = sum(poly[i][0] * poly[(i + 1) % len(poly)][1] - poly[(i + 1) % len(poly)][0] * poly[i][1]
            for i in range(len(poly)))
    return abs(s) / 2.0


def _wall_len(w: Wall) -> float:
    return math.dist(w.start, w.end)


def _span(op: Opening, w: Wall) -> tuple[float, float]:
    start = op.offset * _wall_len(w) if op.offsetMode == "ratio" else op.offset
    return start, start + op.width


def _centre(op: Opening, w: Wall) -> tuple[float, float]:
    ln = _wall_len(w) or 1.0
    a, b = _span(op, w)
    t = ((a + b) / 2) / ln
    return (w.start[0] + (w.end[0] - w.start[0]) * t, w.start[1] + (w.end[1] - w.start[1]) * t)


def _dist_to_poly_edge(p: tuple[float, float], poly: list[tuple[float, float]]) -> float:
    best = math.inf
    for i in range(len(poly)):
        a, b = poly[i], poly[(i + 1) % len(poly)]
        dx, dy = b[0] - a[0], b[1] - a[1]
        seg = dx * dx + dy * dy
        t = 0.0 if seg == 0 else max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / seg))
        best = min(best, math.dist(p, (a[0] + t * dx, a[1] + t * dy)))
    return best


def _tagged(r: Room, tag: str) -> bool:
    return tag in (r.tags or [])


def _check_rooms(rooms: list[Room], out: list[Finding]) -> None:
    for r in rooms:
        if _tagged(r, "compact"):  # a cabin, booth or store that is meant to be small
            continue
        area = _area_mm2(r.polygon) / 1e6
        xs, ys = [p[0] for p in r.polygon], [p[1] for p in r.polygon]
        side = min(max(xs) - min(xs), max(ys) - min(ys))
        if r.type in MIN_AREA_M2 and area < MIN_AREA_M2[r.type]:
            out.append(Finding(code="ROOM_SMALL", severity="warning", targets=[r.id],
                               message=f"{r.name}: {area:.1f} m2 is under the usual {MIN_AREA_M2[r.type]} m2 for a {r.type}."))
        if r.type in MIN_SIDE_MM and side < MIN_SIDE_MM[r.type]:
            out.append(Finding(code="ROOM_NARROW", severity="warning", targets=[r.id],
                               message=f"{r.name}: narrowest side {side / 1000:.2f} m is under {MIN_SIDE_MM[r.type] / 1000:.1f} m."))


def _check_openings(walls: dict[str, Wall], ops: list[Opening], out: list[Finding]) -> None:
    by_wall: dict[str, list[tuple[float, float, Opening]]] = {}
    for op in ops:
        w = walls.get(op.wall)
        if w is None:
            out.append(Finding(code="OPENING_NO_WALL", severity="error", targets=[op.id],
                               message=f"Opening {op.id} sits on wall {op.wall}, which does not exist."))
            continue
        a, b = _span(op, w)
        if a < 0 or b > _wall_len(w) + 1:
            out.append(Finding(code="OPENING_OFF_WALL", severity="error", targets=[op.id, w.id],
                               message=f"Opening {op.id} runs past the end of wall {w.id}."))
        if op.kind in ("door", "french_door", "sliding_door") and op.width < MIN_DOOR_MM:
            out.append(Finding(code="DOOR_NARROW", severity="warning", targets=[op.id],
                               message=f"Door {op.id} is {op.width:.0f} mm wide; under {MIN_DOOR_MM} mm is hard to use."))
        by_wall.setdefault(w.id, []).append((a, b, op))
    for wid, items in by_wall.items():
        items.sort(key=lambda t: t[0])
        for (_a1, b1, o1), (a2, _b2, o2) in zip(items, items[1:], strict=False):
            if a2 < b1:
                out.append(Finding(code="OPENING_OVERLAP", severity="error", targets=[o1.id, o2.id, wid],
                                   message=f"Openings {o1.id} and {o2.id} overlap on wall {wid}."))


OPEN_AIR = {"parking", "porch", "sitout", "balcony"}  # no door needed to reach these from outside


def _open_boundary(a: Room, b: Room, walls: list[Wall]) -> bool:
    """True when two rooms share an edge stretch that no wall covers (open-plan living and dining)."""
    shared = 0
    for i in range(len(a.polygon)):
        p, q = a.polygon[i], a.polygon[(i + 1) % len(a.polygon)]
        n = max(2, int(math.dist(p, q) / 100))
        for k in range(n + 1):
            pt = (p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n)
            if _dist_to_poly_edge(pt, b.polygon) <= 60 and all(
                _dist_to_poly_edge(pt, [w.start, w.end]) > w.thickness / 2 + 60 for w in walls
            ):
                shared += 1
    return shared >= 5  # about 0.5 m or more of open boundary


def _check_access(model: HouseModel, level_id: str, rooms: list[Room], walls: dict[str, Wall],
                  out: list[Finding]) -> None:
    doors = [o for o in model.openings if o.kind in ("door", "french_door", "sliding_door", "opening")
             and o.wall in walls and walls[o.wall].level == level_id]
    if not any(o.kind != "opening" for o in doors):
        return  # offline mode finds no doors: do not flag every room
    adj: dict[str, set[str]] = {r.id: set() for r in rooms}
    outside: set[str] = {r.id for r in rooms if r.type in OPEN_AIR}
    level_walls = [w for w in walls.values() if w.level == level_id]
    for i, a in enumerate(rooms):
        for b in rooms[i + 1:]:
            if _open_boundary(a, b, level_walls):
                adj[a.id].add(b.id)
                adj[b.id].add(a.id)
    for d in doors:
        w = walls[d.wall]
        c = _centre(d, w)
        touching = [r.id for r in rooms if _dist_to_poly_edge(c, r.polygon) <= TOUCH_MM + w.thickness / 2]
        if w.kind == "exterior" and d.kind != "opening":
            outside.update(touching)
        for i, a in enumerate(touching):
            for b in touching[i + 1:]:
                adj[a].add(b)
                adj[b].add(a)
    seen: set[str] = set()
    stack = list(outside)
    while stack:
        n = stack.pop()
        if n not in seen:
            seen.add(n)
            stack.extend(adj[n])
    if not outside:
        return  # no exterior door known: reachability cannot be judged
    for r in rooms:
        if r.id not in seen:
            out.append(Finding(code="ROOM_NO_ACCESS", severity="error", targets=[r.id],
                               message=f"{r.name} has no door path from outside. Check for a missing door."))


def _check_daylight(model: HouseModel, level_id: str, rooms: list[Room], walls: dict[str, Wall],
                    out: list[Finding]) -> None:
    wins = [o for o in model.openings if o.kind in ("window", "french_door", "sliding_door", "ventilator")
            and o.wall in walls and walls[o.wall].level == level_id]
    if not wins:
        return
    centres = [_centre(o, walls[o.wall]) for o in wins]
    for r in rooms:
        if r.type in HABITABLE and not _tagged(r, "windowless") and not any(_dist_to_poly_edge(c, r.polygon) <= TOUCH_MM + 115 for c in centres):
            out.append(Finding(code="ROOM_NO_WINDOW", severity="warning", targets=[r.id],
                               message=f"{r.name} has no window or ventilator on its walls."))


DIM_TOL_MM = 60


def _check_dimensions(model: HouseModel, out: list[Finding]) -> None:
    """Compare each sketch label with the drawn geometry, so a label read as the wrong kind of
    distance (clear vs wall-centre) shows up instead of silently shrinking rooms."""
    rooms = {r.id: r for r in model.rooms}
    walls = {w.id: w for w in model.walls}
    for d in model.dimensions:
        if d.status == "conflict":
            out.append(Finding(code="DIM_CONFLICT", severity="warning", targets=list(d.refs),
                               message=f"Label '{d.text or d.value}' conflicts with another label. Ask which one is right."))
            continue
        if d.kind in ("room_width", "room_length") and d.axis in ("x", "y") and d.refs[0] in rooms:
            r = rooms[d.refs[0]]
            i = 0 if d.axis == "x" else 1
            vals = [p[i] for p in r.polygon]
            actual = max(vals) - min(vals)
            thick = [walls[w].thickness for w in (r.boundaryWalls or []) if w in walls]
            t = sum(thick) / len(thick) if thick else 0
            expected = d.value - (t if d.measure == "centre" else 0)
            if abs(actual - expected) > DIM_TOL_MM:
                out.append(Finding(code="DIM_MISMATCH", severity="warning", targets=[r.id],
                                   message=f"{r.name}: label says {d.value:.0f} mm ({d.measure}) but the drawn room is {actual:.0f} mm "
                                           f"{'wide' if d.axis == 'x' else 'deep'} clear. Check whether the label is clear or wall-centre."))
        elif d.kind == "overall" and d.axis in ("x", "y"):
            i = 0 if d.axis == "x" else 1
            cs = [w.start[i] for w in model.walls] + [w.end[i] for w in model.walls]
            half = max((w.thickness for w in model.walls), default=0) / 2
            actual = max(cs) - min(cs) + 2 * half
            if d.measure == "clear":  # a label for the inside of the building: take off both outer walls
                actual -= 2 * 2 * half
            if abs(actual - d.value) > 2 * DIM_TOL_MM:
                out.append(Finding(code="DIM_OVERALL", severity="warning", targets=list(d.refs),
                                   message=f"Overall {d.axis.upper()} label is {d.value:.0f} mm but the outer walls measure {actual:.0f} mm. "
                                           "The room labels probably do not add up to the overall length."))


def check_house_model(model: HouseModel) -> list[Finding]:
    out: list[Finding] = []
    walls = {w.id: w for w in model.walls}
    _check_dimensions(model, out)
    _check_openings(walls, list(model.openings), out)
    for lv in model.levels:
        rooms = [r for r in model.rooms if r.level == lv.id]
        _check_rooms(rooms, out)
        _check_access(model, lv.id, rooms, walls, out)
        _check_daylight(model, lv.id, rooms, walls, out)
    return out
