from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field
from sketchforge_schema.models import Dimension, HouseModel

from .solver import compute_unconstrained_rooms, solve_house_model

QuestionKind = Literal[
    "units",
    "scale",
    "confirm_dims",
    "clear_or_centre",
    "room_size",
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
                prompt="Give one real length on the plan",
                why="No readable dimension was found, so the model needs one reference length.",
                targets=[model.walls[0].id] if model.walls else [],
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
    if "roof" not in answered and not model.roofs:
        questions.append(
            Question(
                id=next_id(),
                kind="roof",
                priority=24.0,
                required=False,
                prompt="Roof type?",
                why="Determines flat parapet vs sloped roof.",
                input={"type": "choice", "options": ["flat", "gable", "hip", "shed", "kerala"]},
                default={"value": "flat", "source": "region_default"},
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

    if question.kind == "units":
        hm.displayUnits = val
    elif question.kind == "clear_or_centre":
        hm.conventions.roomSizes = val
    elif question.kind == "confirm_dims":
        for d in hm.dimensions:
            if d.id in question.targets:
                d.status = "confirmed"
                if isinstance(val, dict) and d.id in val:
                    d.value = float(val[d.id])
                    d.source = "user"
    elif question.kind == "room_size" and question.targets:
        rid = question.targets[0].removeprefix("room:")
        w_mm, l_mm = float(val[0]), float(val[1])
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
        h = float(val)
        for lvl in hm.levels:
            lvl.floorToFloor = h
    elif question.kind == "plinth" and hm.levels:
        hm.levels[0].elevation = float(val)
    elif question.kind == "north":
        from sketchforge_schema.models import North

        hm.north = North(angle=float(val), source="user")
    elif question.kind == "style":
        from sketchforge_schema.models import Style

        hm.style = Style(preset=str(val))
    elif question.kind == "wall_thickness" and isinstance(val, (list, tuple)) and len(val) >= 2:
        ext_t, int_t = float(val[0]), float(val[1])
        for w in hm.walls:
            if not w.locked:
                w.thickness = ext_t if w.kind == "exterior" else int_t

    return hm
