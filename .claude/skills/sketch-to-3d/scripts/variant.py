"""Find a single optional room-use exchange. Never move walls or edit the input."""

from itertools import combinations


def alternative(raw, model, evaluate, check):
    from copy import deepcopy

    if not model.north or model.north.source == "default":
        raise ValueError("Confirm north before proposing a Vastu layout")

    def score(report):
        return sum({"good": 2, "ok": 1, "avoid": -2, "unknown": 0}[r.verdict] for r in report.rooms)

    before = evaluate(model)
    best = score(before)
    selected = None
    allowed = {"bedroom", "living", "dining", "study", "puja", "kitchen"}
    initial = {(f.code, tuple(f.targets)) for f in check(model) if f.severity == "error"}
    for left, right in combinations(range(len(model.rooms)), 2):
        a, b = model.rooms[left], model.rooms[right]
        if (
            a.locked
            or b.locked
            or a.level != b.level
            or a.type == b.type
            or {a.type, b.type} - allowed
        ):
            continue
        data = deepcopy(raw)
        for idx, other in [(left, b), (right, a)]:
            room = data["rooms"][idx]
            room.update(name=other.name, type=other.type, source="ai")
            room.pop("labelText", None)
        candidate = type(model).model_validate(data)
        report = evaluate(candidate)
        value = score(report)
        if value <= best or any(
            r.verdict == "avoid" and old.verdict != "avoid"
            for r, old in zip(report.rooms, before.rooms, strict=True)
        ):
            continue
        errors = {(f.code, tuple(f.targets)) for f in check(candidate) if f.severity == "error"}
        if errors - initial:
            continue
        best = value
        selected = data, (a.name, b.name)
    return selected
