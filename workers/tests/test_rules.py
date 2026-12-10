import json
from pathlib import Path

import pytest
from sketchforge_schema.models import HouseModel
from sketchforge_workers.rules import check_house_model

FIXTURES = sorted((Path(__file__).parents[2] / "tests" / "fixtures" / "models").glob("*.json"))


def _load(p: Path) -> HouseModel:
    return HouseModel.model_validate(json.loads(p.read_text(encoding="utf-8")))


@pytest.mark.parametrize("path", FIXTURES, ids=lambda p: p.stem)
def test_fixture_houses_have_no_structural_errors(path):
    # ROOM_NO_ACCESS is excluded: several simplified fixtures really do lack a connecting door.
    errors = [f for f in check_house_model(_load(path))
              if f.severity == "error" and f.code != "ROOM_NO_ACCESS"]
    assert errors == [], [f.message for f in errors]


def test_opening_past_wall_end_is_error():
    m = _load(FIXTURES[0])
    op = m.openings[0]
    op.offset = 1e6
    op.offsetMode = "absolute"
    codes = {f.code for f in check_house_model(m)}
    assert "OPENING_OFF_WALL" in codes


def test_overlapping_openings_flagged():
    m = _load(FIXTURES[0])
    a = m.openings[0]
    b = a.model_copy(update={"id": "dup_op", "offset": a.offset + 10, "offsetMode": "absolute"})
    a.offsetMode = "absolute"
    m.openings.append(b)
    assert "OPENING_OVERLAP" in {f.code for f in check_house_model(m)}


def test_tiny_bedroom_warns():
    m = _load(FIXTURES[0])
    r = next(r for r in m.rooms if r.type == "bedroom")
    x, y = r.polygon[0]
    r.polygon = [(x, y), (x + 1500, y), (x + 1500, y + 1500), (x, y + 1500)]
    codes = {f.code for f in check_house_model(m)}
    assert {"ROOM_SMALL", "ROOM_NARROW"} <= codes


def test_no_doors_means_no_access_noise():
    m = _load(FIXTURES[0])
    m.openings = []
    assert "ROOM_NO_ACCESS" not in {f.code for f in check_house_model(m)}


def test_shop_house_missing_door_is_caught():
    m = _load(next(p for p in FIXTURES if "shop" in p.stem))
    flagged = {t for f in check_house_model(m) if f.code == "ROOM_NO_ACCESS" for t in f.targets}
    assert flagged == {"r_2", "r_3"}


def test_open_plan_and_arch_opening_count_as_access():
    from sketchforge_workers.rules import _open_boundary
    m = _load(FIXTURES[0])
    a, b = m.rooms[0], m.rooms[1]
    walls = [w for w in m.walls if w.level == a.level]
    assert _open_boundary(a, b, walls) is False  # fixture rooms are split by a wall
    a2 = a.model_copy(update={"polygon": b.polygon})
    assert _open_boundary(a2, b, []) is True  # same outline, no wall between


def test_villa_example_only_flags_the_unlabelled_room():
    raw = json.loads((Path(__file__).parents[2] / "examples/villa-3bhk/model.json").read_text(encoding="utf-8"))
    m = HouseModel.model_validate(raw)
    errs = {t for f in check_house_model(m) if f.severity == "error" for t in f.targets}
    assert errs == {"r_sto"}  # open-plan dining, arch to kitchen and open-air parking count as reachable
