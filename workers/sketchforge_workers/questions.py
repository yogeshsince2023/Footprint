from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field
from sketchforge_schema.models import Dimension, HouseModel, Level, Opening, Room, Wall

from .dim_parser import parse_dimension
from .solver import compute_unconstrained_rooms, solve_house_model

ROOM_TYPE_OPTIONS = ["bedroom", "living", "kitchen", "dining", "toilet", "bath", "puja", "store",
                     "utility", "passage", "balcony", "staircase", "study", "parking"]

QuestionKind = Literal[
    "units",
    "scale",
    "confirm_dims",
    "clear_or_centre",
    "room_size",
    "room_type",
    "conflict",
    "element_type",
    "wall_thickness",
    "levels",
    "floor_height",
    "plinth",
    "opening_heights",
    "roof",
    "stairs_target",
    "north",
    "style",
]


class Question(BaseModel):
    id: str
    kind: QuestionKind
    priority: float
    required: bool
    prompt: str
    why: str
    targets: list[str] = Field(default_factory=list)
    input: dict[str, Any]
    default: dict[str, Any] | None = None
    status: Literal["open", "answered", "skipped", "obsolete"] = "open"
    answer: Any = None


def _room_area_mm2(poly: list[tuple[float, float]]) -> float:
    area = 0.0
    n = len(poly)
    for i in range(n):
        a = poly[i]
        b = poly[(i + 1) % n]
        area += a[0] * b[1] - b[0] * a[1]
    return abs(area) / 2.0


def generate_questions(
    model: HouseModel,
    answered_kinds: set[str] | None = None,
    has_bare_numbers: bool = False,
    is_single_line: bool = False,
) -> list[Question]:
    answered = answered_kinds or set()
    questions: list[Question] = []
    q_counter = 1

    def next_id() -> str:
        nonlocal q_counter
        qid = f"q_{q_counter:03d}"
        q_counter += 1
        return qid

    # R1: Units
    if "units" not in answered and has_bare_numbers:
        questions.append(
            Question(
                id=next_id(),
                kind="units",
                priority=100.0,
                required=True,
                prompt="What units are on the sketch?",
                why="Numbers on the sketch have no unit symbol.",
                input={"type": "choice", "options": ["ft_in", "metric"]},
                default={"value": model.displayUnits, "source": "region_default"},
            )
        )

    # R2: Scale (required if no dimensions bound and scaleConfirmed is False)
    scale_confirmed = model.meta.scaleConfirmed if model.meta and model.meta.scaleConfirmed is not None else True
    if not scale_confirmed and len(model.dimensions) == 0 and "scale" not in answered:
        questions.append(
            Question(
                id=next_id(),
                kind="scale",
                priority=99.0,
                required=True,
                prompt="How wide is the whole building, outside to outside (left to right)?",
                why="No size could be read from the sketch, so the model needs one real length to set the scale.",
                input={"type": "length", "units": model.displayUnits},
            )
        )

    # R3: Confirm OCR dimensions (single batched card)
    unconfirmed_dims = [d for d in model.dimensions if d.source == "ocr" and d.status == "unconfirmed"]
    if unconfirmed_dims and "confirm_dims" not in answered:
        questions.append(
            Question(
                id=next_id(),
                kind="confirm_dims",
                priority=95.0,
                required=False,
                prompt=f"Confirm {len(unconfirmed_dims)} dimension(s) read from the sketch",
                why="Verifying OCR-read dimensions ensures the solver locks onto exact measurements.",
                targets=[d.id for d in unconfirmed_dims],
                input={
                    "type": "dim_list",
                    "items": [{"id": d.id, "text": d.text or "", "valueMm": d.value} for d in unconfirmed_dims],
                    "units": model.displayUnits,
                },
                default={"value": {d.id: d.value for d in unconfirmed_dims}, "source": "ocr"},
            )
        )

    # R4: Clear vs centre convention
    if "clear_or_centre" not in answered and len(model.dimensions) > 0:
        questions.append(
            Question(
                id=next_id(),
                kind="clear_or_centre",
                priority=90.0,
                required=False,
                prompt="Are room sizes clear inside dimensions or wall centre-to-centre?",
                why="Affects how wall thickness is added between rooms.",
                input={"type": "choice", "options": ["clear", "centre"]},
                default={"value": model.conventions.roomSizes, "source": "region_default"},
            )
        )

    # R6: Conflicts from solver
    conflicts = (model.meta.solveReport.conflicts or []) if model.meta and model.meta.solveReport else []
    for cid in conflicts:
        dim = next((d for d in model.dimensions if d.id == cid), None)
        questions.append(
            Question(
                id=next_id(),
                kind="conflict",
                priority=92.0,
                required=True,
                prompt=f"Dimension conflict on '{dim.text or cid}' — which value is right?",
                why="This dimension disagrees with neighbouring room/overall dimensions.",
                targets=dim.refs if dim else [cid],
                input={"type": "length", "dimensionId": cid, "units": model.displayUnits},
                default={"value": dim.value if dim else 3000, "source": "ocr"},
            )
        )

    # R5: Unconstrained rooms (DOF null-space check)
    total_area = sum(_room_area_mm2(r.polygon) for r in model.rooms) or 1.0
    for lvl in model.levels:
        free_room_ids = set(compute_unconstrained_rooms(model, lvl.id))
        for r in model.rooms:
            if r.level != lvl.id or r.id not in free_room_ids:
                continue
            xs = [p[0] for p in r.polygon]
            ys = [p[1] for p in r.polygon]
            est_w = round(max(xs) - min(xs))
            est_h = round(max(ys) - min(ys))
            impact = _room_area_mm2(r.polygon) / total_area
            priority = round(50.0 + 30.0 * impact / 2.0, 2)
            questions.append(
                Question(
                    id=next_id(),
                    kind="room_size",
                    priority=priority,
                    required=False,
                    prompt=f"What is the size of {r.name}?",
                    why="No size is written in this room and it cannot be derived from neighbouring rooms.",
                    targets=[f"room:{r.id}"],
                    input={"type": "size2d", "units": model.displayUnits},
                    default={"value": [est_w, est_h], "source": "proportional_estimate"},
                )
            )

    # R5b: Rooms whose use could not be read
    for r in model.rooms:
        if r.type == "unknown" and f"room_type:{r.id}" not in answered:
            questions.append(
                Question(
                    id=next_id(),
                    kind="room_type",
                    priority=70.0,
                    required=False,
                    prompt=f"What is {r.name}?",
                    why="The room label could not be read from the sketch.",
                    targets=[f"room:{r.id}"],
                    input={"type": "choice", "options": ROOM_TYPE_OPTIONS},
                    default={"value": "bedroom", "source": "default"},
                )
            )

    # R7: Low-confidence elements (< 0.6)
    for op in model.openings:
        if op.confidence is not None and op.confidence < 0.6 and f"el:{op.id}" not in answered:
            questions.append(
                Question(
                    id=next_id(),
                    kind="element_type",
                    priority=60.0 * (1.0 - op.confidence),
                    required=False,
                    prompt=f"Is this a {op.kind}?",
                    why="Detection confidence on this opening is below 60%.",
                    targets=[f"opening:{op.id}"],
                    input={"type": "choice", "options": ["door", "window", "delete"]},
                    default={"value": op.kind, "source": "ai"},
                )
            )

    # R8: Wall thickness for single-line sketch
    if is_single_line and "wall_thickness" not in answered:
        questions.append(
            Question(
                id=next_id(),
                kind="wall_thickness",
                priority=45.0,
                required=False,
                prompt="Wall thickness — external / internal?",
                why="Single-line sketches do not show wall thickness.",
                input={"type": "thickness_pair", "units": model.displayUnits},
                default={"value": [230, 115], "source": "region_default"},
            )
        )

    # R9: Building facts (once per project)
    if "levels" not in answered:
        questions.append(
            Question(
                id=next_id(),
                kind="levels",
                priority=30.0,
                required=False,
                prompt="How many floors?",
                why="Needed to extrude multi-storey levels and stairs.",
                input={"type": "integer", "min": 1, "max": 5},
                default={"value": len(model.levels), "source": "default"},
            )
        )
    if "floor_height" not in answered:
        questions.append(
            Question(
                id=next_id(),
                kind="floor_height",
                priority=28.0,
                required=False,
                prompt="Floor-to-floor height?",
                why="Sets wall and slab height.",
                input={"type": "length", "units": model.displayUnits},
                default={"value": model.levels[0].floorToFloor if model.levels else 3050, "source": "region_default"},
            )
        )
    if "plinth" not in answered:
        questions.append(
            Question(
                id=next_id(),
                kind="plinth",
                priority=26.0,
                required=False,
                prompt="Plinth height?",
                why="Height of the ground floor above ground level.",
                input={"type": "length", "units": model.displayUnits},
                default={"value": model.levels[0].elevation if model.levels else 450, "source": "region_default"},
            )
        )
    if "north" not in answered and (model.north is None or model.north.source == "default"):
        questions.append(
            Question(
                id=next_id(),
                kind="north",
                priority=20.0,
                required=False,
                prompt="Which direction is North?",
                why="Used for sun lighting and Vastu checks.",
                input={"type": "angle_deg"},
                default={"value": 0, "source": "default"},
            )
        )
    if "style" not in answered and model.style is None:
        questions.append(
            Question(
                id=next_id(),
                kind="style",
                priority=18.0,
                required=False,
                prompt="Choose a façade style preset",
                why="Sets default exterior materials and opening finishes.",
                input={"type": "style_preset"},
                default={"value": "contemporary_indian", "source": "region_default"},
            )
        )

    # R10: Stairs target
    if model.stairs and "stairs_target" not in answered:
        questions.append(
            Question(
                id=next_id(),
                kind="stairs_target",
                priority=25.0,
                required=False,
                prompt="Where does the staircase lead?",
                why="Connects ground floor to upper floor or terrace.",
                targets=[s.id for s in model.stairs],
                input={"type": "choice", "options": ["first_floor", "terrace"]},
                default={"value": "terrace", "source": "default"},
            )
        )

    questions.sort(key=lambda q: (not q.required, -q.priority))
    return questions


def apply_question_answer(
    model: HouseModel,
    question: Question,
    answer: Any,
    skip: bool = False,
) -> HouseModel:
    hm = model.model_copy(deep=True)
    val = (question.default or {}).get("value") if skip else answer
    if val is None:
        return hm
    units = hm.displayUnits

    if question.kind == "scale":
        return _apply_scale(hm, _mm(val, units))
    if question.kind == "room_type" and question.targets:
        rid = question.targets[0].removeprefix("room:")
        room = next((r for r in hm.rooms if r.id == rid), None)
        if room and not room.locked:
            room.type = str(val)  # type: ignore[assignment]
            same = sum(1 for r in hm.rooms if r.type == room.type)
            room.name = str(val).title() + (f" {same}" if same > 1 else "")
            room.labelText = room.name
            room.source, room.confidence = "user", 1.0
        return hm
    if question.kind == "conflict":
        dim_id = str(question.input.get("dimensionId", ""))
        for d in hm.dimensions:
            if d.id == dim_id:
                d.value, d.source, d.status = _mm(val, units), "user", "confirmed"
        return solve_house_model(hm).model
    if question.kind == "element_type" and question.targets:
        oid = question.targets[0].removeprefix("opening:")
        if val == "delete":
            hm.openings = [o for o in hm.openings if o.id != oid]
        else:
            for o in hm.openings:
                if o.id == oid:
                    o.kind, o.source, o.confidence = val, "user", 1.0
        return hm
    if question.kind == "levels":
        return _apply_levels(hm, int(float(val)))

    if question.kind == "units":
        hm.displayUnits = val
    elif question.kind == "clear_or_centre":
        hm.conventions.roomSizes = val
    elif question.kind == "confirm_dims":
        for d in hm.dimensions:
            if d.id in question.targets:
                d.status = "confirmed"
                if isinstance(val, dict) and d.id in val:
                    d.value = _mm(val[d.id], units)
                    d.source = "user"
    elif question.kind == "room_size" and question.targets:
        rid = question.targets[0].removeprefix("room:")
        w_mm, l_mm = _mm_pair(val, units)
        hm.dimensions.append(
            Dimension(
                id=f"d_u_{rid}_w",
                kind="room_width",
                refs=[rid],
                axis="x",
                value=w_mm,
                measure=hm.conventions.roomSizes,
                source="user",
                confidence=1.0,
                status="confirmed",
            )
        )
        hm.dimensions.append(
            Dimension(
                id=f"d_u_{rid}_l",
                kind="room_length",
                refs=[rid],
                axis="y",
                value=l_mm,
                measure=hm.conventions.roomSizes,
                source="user",
                confidence=1.0,
                status="confirmed",
            )
        )
        return solve_house_model(hm).model
    elif question.kind == "floor_height":
        h = _mm(val, units)
        for lvl in hm.levels:
            lvl.floorToFloor = h
    elif question.kind == "plinth" and hm.levels:
        hm.levels[0].elevation = _mm(val, units)
    elif question.kind == "north":
        from sketchforge_schema.models import North

        hm.north = North(angle=float(val), source="user")
    elif question.kind == "style":
        from sketchforge_schema.models import Style

        hm.style = Style(preset=str(val))
    elif question.kind == "wall_thickness" and isinstance(val, (list, tuple)) and len(val) >= 2:
        ext_t, int_t = _mm(val[0], units), _mm(val[1], units)
        for w in hm.walls:
            if not w.locked:
                w.thickness = ext_t if w.kind == "exterior" else int_t

    return hm


def _mm(val: Any, units: str) -> float:
    """Numbers are mm; strings like 12'6", 3.6m or 3600 are parsed in the model's display units."""
    if isinstance(val, (int, float)):
        return float(val)
    pd = parse_dimension(str(val), units_hint=units)  # type: ignore[arg-type]
    if pd is None:
        raise ValueError(f"Could not read a length from {val!r}")
    return float(pd.values_mm[0])


def _mm_pair(val: Any, units: str) -> tuple[float, float]:
    if isinstance(val, str):
        pd = parse_dimension(val, units_hint=units)  # type: ignore[arg-type]
        if pd is None or pd.kind != "pair":
            raise ValueError(f"Could not read a size like 12'x14' from {val!r}")
        return float(pd.values_mm[0]), float(pd.values_mm[1])
    return _mm(val[0], units), _mm(val[1], units)


def _apply_scale(hm: HouseModel, outside_width_mm: float) -> HouseModel:
    xs = [p for w in hm.walls for p in (w.start[0], w.end[0])]
    if not xs:
        return hm
    ext_t = max((w.thickness for w in hm.walls if w.kind == "exterior"), default=230.0)
    f = (outside_width_mm - ext_t) / max(1.0, max(xs) - min(xs))  # wall thickness does not scale
    sc = lambda p: (round(p[0] * f, 1), round(p[1] * f, 1))  # noqa: E731
    for w in hm.walls:
        w.start, w.end = sc(w.start), sc(w.end)
    for r in hm.rooms:
        r.polygon = [sc(p) for p in r.polygon]
    for rf in hm.roofs or []:
        rf.polygon = [sc(p) for p in rf.polygon]
    for o in hm.openings:
        o.offset = round(o.offset * f, 1)
    if hm.meta:
        hm.meta.scaleConfirmed = True
    return hm


def _apply_levels(hm: HouseModel, n: int) -> HouseModel:
    """Same plan on every floor (most common for small houses); roof moves to the top floor."""
    n = max(1, min(5, n))
    base = hm.levels[0]
    hm.levels = [base]
    keep = lambda items: [x for x in items if x.level == base.id]  # noqa: E731
    hm.walls, hm.rooms = keep(hm.walls), keep(hm.rooms)
    base_wall_ids = {w.id for w in hm.walls}
    hm.openings = [o for o in hm.openings if o.wall in base_wall_ids]
    base_walls, base_rooms, base_openings = list(hm.walls), list(hm.rooms), list(hm.openings)
    for k in range(1, n):
        lid = f"L{k}"
        hm.levels.append(
            Level(id=lid, name=f"Floor {k}", index=k, elevation=base.elevation + k * base.floorToFloor,
                  floorToFloor=base.floorToFloor, slabThickness=base.slabThickness, isRoof=False)
        )
        hm.walls += [Wall(**{**w.model_dump(), "id": f"{w.id}_{lid}", "level": lid}) for w in base_walls]
        hm.rooms += [
            Room(**{**r.model_dump(), "id": f"{r.id}_{lid}", "level": lid,
                    "boundaryWalls": [f"{b}_{lid}" for b in (r.boundaryWalls or [])]})
            for r in base_rooms
        ]
        hm.openings += [Opening(**{**o.model_dump(), "id": f"{o.id}_{lid}", "wall": f"{o.wall}_{lid}"})
                        for o in base_openings]
    for rf in hm.roofs or []:
        rf.level = hm.levels[-1].id
    return hm
