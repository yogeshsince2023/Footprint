"""Vastu-friendly placement suggestions for a HouseModel (mm).

These are widely quoted traditional guidelines, and sources disagree on details. Output is advice for the
architect and owner, never an automatic edit (product rules 3 and 4) and never a certification.
Needs the compass: `model.north.angle` (degrees clockwise from plan +y). If north is only a default, the
report says so and its verdicts are provisional.
"""
from __future__ import annotations

import math
from typing import Literal

from pydantic import BaseModel, Field
from sketchforge_schema.models import HouseModel, Room

Zone = Literal["N", "NE", "E", "SE", "S", "SW", "W", "NW", "C"]
Verdict = Literal["good", "ok", "avoid", "unknown"]
ZONES: list[Zone] = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
CENTRE_FRACTION = 0.12  # a room centre this close to the house centre counts as the middle (Brahmasthan)

# type -> (good zones, avoid zones, short remedy). Anything else is "ok".
RULES: dict[str, tuple[set[str], set[str], str]] = {
    "kitchen": ({"SE", "NW"}, {"NE", "SW", "C"}, "Put the cooking stove in the south-east corner of the kitchen and cook facing east."),
    "living": ({"N", "E", "NE", "NW"}, {"SW"}, "Keep the heavy furniture on the south and west walls and leave the north-east light and open."),
    "dining": ({"W", "E", "N"}, {"SW", "C"}, "Place the dining table to the west or east of the kitchen, ideally next to it."),
    "puja": ({"NE", "E", "N"}, {"S", "SW", "SE", "C"}, "Keep the puja room in the north-east, with the idol facing east or west and no toilet wall behind it."),
    "toilet": ({"NW", "W", "S"}, {"NE", "C", "SW"}, "Keep toilets out of the north-east and the middle; the west or north-west is preferred."),
    "bath": ({"NW", "W", "S"}, {"NE", "C", "SW"}, "Keep bathrooms out of the north-east and the middle; the west or north-west is preferred."),
    "wc": ({"NW", "W", "S"}, {"NE", "C", "SW"}, "Keep toilets out of the north-east and the middle; the west or north-west is preferred."),
    "staircase": ({"S", "W", "SW", "NW"}, {"NE", "C"}, "Keep the staircase to the south or west; avoid the north-east and the middle."),
    "store": ({"SW", "NW", "W"}, {"NE"}, "Store heavy goods in the south-west or north-west; keep the north-east light."),
    "study": ({"N", "E", "NE", "W"}, {"SE", "C"}, "Face east or north while studying; a desk in the north-east, east or west works well."),
    "balcony": ({"N", "E", "NE"}, set(), "North and east balconies are preferred."),
    "porch": ({"N", "E", "NE"}, {"SW"}, "Porch and entrance are preferred to the north, north-east or east."),
    "bedroom": ({"SW", "S", "W", "NW"}, {"NE", "C"}, "Place the bed head to the south or west and keep the north-east of the room clear."),
}
MASTER_GOOD, MASTER_AVOID = {"SW"}, {"NE", "SE", "C"}
ENTRANCE_GOOD, ENTRANCE_AVOID = {"N", "NE", "E"}, {"S", "SW", "SE"}


class RoomVastu(BaseModel):
    room: str
    name: str
    type: str
    zone: Zone
    verdict: Verdict
    advice: str = ""


class VastuReport(BaseModel):
    north_known: bool
    north_angle: float
    entrance_facing: str | None = None
    entrance_verdict: Verdict = "unknown"
    rooms: list[RoomVastu] = Field(default_factory=list)
    suggestions: list[str] = Field(default_factory=list)
    notes: list[str] = Field(default_factory=list)


def _centroid(poly: list[tuple[float, float]]) -> tuple[float, float]:
    return (sum(p[0] for p in poly) / len(poly), sum(p[1] for p in poly) / len(poly))


def _zone_of(dx: float, dy: float, north: float, near: bool) -> Zone:
    a = math.radians(north)
    n = dx * math.sin(a) + dy * math.cos(a)
    e = dx * math.cos(a) - dy * math.sin(a)
    if near:
        return "C"
    bearing = math.degrees(math.atan2(e, n)) % 360
    return ZONES[int(((bearing + 22.5) % 360) // 45)]


def _bearing_zone(dx: float, dy: float, north: float) -> Zone:
    return _zone_of(dx, dy, north, False)


def _is_master(room: Room, bedrooms: list[Room]) -> bool:
    if "master" in room.name.lower():
        return True
    if any("master" in b.name.lower() for b in bedrooms):
        return False
    area = lambda r: abs(sum(r.polygon[i][0] * r.polygon[(i + 1) % len(r.polygon)][1] - r.polygon[(i + 1) % len(r.polygon)][0] * r.polygon[i][1] for i in range(len(r.polygon)))) / 2  # noqa: E731
    return len(bedrooms) > 1 and room is max(bedrooms, key=area)


def _door_facing(model: HouseModel, north: float) -> str | None:
    """Direction the main entrance faces (outward), from the first ground-floor exterior door."""
    ground = next((lv for lv in model.levels if lv.index == 0), model.levels[0])
    walls = {w.id: w for w in model.walls}
    doors = [o for o in model.openings if o.kind in ("door", "french_door", "sliding_door") and walls[o.wall].level == ground.id]
    door = next((o for o in doors if walls[o.wall].kind == "exterior"), doors[0] if doors else None)
    if door is None:
        return None
    w = walls[door.wall]
    xs = [p[0] for x in model.walls for p in (x.start, x.end)]
    ys = [p[1] for x in model.walls for p in (x.start, x.end)]
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    ln = math.dist(w.start, w.end) or 1.0
    t = ((door.offset * ln if door.offsetMode == "ratio" else door.offset) + door.width / 2) / ln
    px, py = w.start[0] + (w.end[0] - w.start[0]) * t, w.start[1] + (w.end[1] - w.start[1]) * t
    nx, ny = -(w.end[1] - w.start[1]) / ln, (w.end[0] - w.start[0]) / ln
    if nx * (cx - px) + ny * (cy - py) > 0:
        nx, ny = -nx, -ny
    return _bearing_zone(nx, ny, north)


def vastu_report(model: HouseModel, *, strict: bool = False, entrance: str | None = None) -> VastuReport:
    """`strict` also lists rooms that are only acceptable; `entrance` is the facing the owner wants, e.g. "E"."""
    north_known = model.north is not None and model.north.source != "default"
    north = model.north.angle if model.north else 0.0
    xs = [p[0] for w in model.walls for p in (w.start, w.end)]
    ys = [p[1] for w in model.walls for p in (w.start, w.end)]
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    half = math.hypot(max(xs) - min(xs), max(ys) - min(ys)) / 2
    bedrooms = [r for r in model.rooms if r.type == "bedroom"]
    rep = VastuReport(north_known=north_known, north_angle=north)
    if not north_known:
        rep.notes.append("North is only assumed (top of the drawing). Ask the owner for the real north or a compass photo; every verdict below is provisional until then.")
    for r in model.rooms:
        px, py = _centroid(r.polygon)
        zone = _zone_of(px - cx, py - cy, north, math.hypot(px - cx, py - cy) < CENTRE_FRACTION * half)
        rule = RULES.get(r.type)
        if rule is None:
            rep.rooms.append(RoomVastu(room=r.id, name=r.name, type=r.type, zone=zone, verdict="unknown"))
            continue
        good, avoid, remedy = rule
        master = r.type == "bedroom" and _is_master(r, bedrooms)
        if master:
            good, avoid, remedy = MASTER_GOOD, MASTER_AVOID, "The master bedroom is preferred in the south-west; the head of the bed to the south."
        verdict: Verdict = "good" if zone in good else "avoid" if zone in avoid else "ok"
        advice = ""
        if verdict == "avoid" or (verdict == "ok" and strict):
            advice = f"{r.name} is in the {zone}. Preferred: {', '.join(sorted(good))}. {remedy}"
        rep.rooms.append(RoomVastu(room=r.id, name=r.name, type="master bedroom" if master else r.type, zone=zone, verdict=verdict, advice=advice))
    facing = _door_facing(model, north)
    if facing:
        rep.entrance_facing = facing
        rep.entrance_verdict = "good" if facing in ENTRANCE_GOOD else "avoid" if facing in ENTRANCE_AVOID else "ok"
        if rep.entrance_verdict != "good":
            rep.suggestions.append(f"The main entrance faces {facing}. North, north-east or east are preferred; if the door cannot move, a porch or a door on a better side can help.")
    if entrance and facing and entrance != facing:
        rep.suggestions.append(f"You asked for an entrance facing {entrance}, but this plan has it facing {facing}.")
    # Swap hints: two rooms that would both land in a good zone if exchanged.
    avoids = [x for x in rep.rooms if x.verdict == "avoid"]
    for a in avoids:
        for b in rep.rooms:
            if b is a or b.type == a.type or b.verdict == "unknown":
                continue
            ra, rb = RULES.get(a.type), RULES.get(b.type)
            if ra and rb and b.zone in ra[0] and a.zone in rb[0]:
                rep.suggestions.append(f"Swapping {a.name} ({a.zone}) with {b.name} ({b.zone}) would put both in a preferred zone.")
                break
    if not rep.suggestions and not any(x.advice for x in rep.rooms):
        rep.notes.append("No conflicts with the common guidelines for this plan.")
    rep.notes.append("These are traditional guidelines that sources disagree on: suggestions for the owner and architect, not a certification.")
    return rep
