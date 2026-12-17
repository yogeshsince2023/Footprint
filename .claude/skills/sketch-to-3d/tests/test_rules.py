import json
from pathlib import Path

import pytest
from sketchforge_schema.models import HouseModel
from sketchforge_workers.rules import check_house_model

FIXTURES = sorted((Path(__file__).parent / "fixtures" / "models").glob("*.json"))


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
    raw = json.loads((Path(__file__).parents[4] / "examples/villa-3bhk/model.json").read_text(encoding="utf-8"))
    m = HouseModel.model_validate(raw)
    errs = {t for f in check_house_model(m) if f.severity == "error" for t in f.targets}
    assert errs == {"r_sto"}  # open-plan dining, arch to kitchen and open-air parking count as reachable


def test_windowless_tag_silences_no_window_warning():
    m = _load(FIXTURES[0])
    r = next(r for r in m.rooms if r.type == "bedroom")
    wall_ids = {w.id for w in m.walls if w.level == r.level}
    # keep one window far from the bedroom so the daylight check runs, then tag the room
    m.openings = [o for o in m.openings if o.kind != "window" or o.wall not in (r.boundaryWalls or [])]
    before = {f.code for f in check_house_model(m) if r.id in f.targets}
    r.tags = ["windowless"]
    after = {f.code for f in check_house_model(m) if r.id in f.targets}
    assert "ROOM_NO_WINDOW" not in after
    assert before >= after


def test_compact_tag_silences_small_room_warnings():
    m = _load(FIXTURES[0])
    r = next(r for r in m.rooms if r.type == "bedroom")
    x, y = r.polygon[0]
    r.polygon = [(x, y), (x + 1500, y), (x + 1500, y + 1500), (x, y + 1500)]
    r.tags = ["compact"]
    codes = {f.code for f in check_house_model(m) if r.id in f.targets}
    assert not {"ROOM_SMALL", "ROOM_NARROW"} & codes


def test_office_room_types_get_no_habitable_warnings():
    m = _load(FIXTURES[0])
    r = next(r for r in m.rooms if r.type == "bedroom")
    x, y = r.polygon[0]
    r.polygon = [(x, y), (x + 1500, y), (x + 1500, y + 1500), (x, y + 1500)]
    r.type = "cabin"
    codes = {f.code for f in check_house_model(m) if r.id in f.targets}
    assert not {"ROOM_SMALL", "ROOM_NARROW", "ROOM_NO_WINDOW"} & codes


def test_label_that_does_not_match_the_drawn_room_is_flagged():
    from sketchforge_schema.models import Dimension
    m = _load(FIXTURES[0])
    r = m.rooms[0]
    xs = [p[0] for p in r.polygon]
    actual = max(xs) - min(xs)
    good = Dimension(id="d1", kind="room_width", refs=[r.id], axis="x", value=actual, measure="clear",
                     source="user", confidence=1, status="confirmed")
    bad = good.model_copy(update={"id": "d2", "value": actual + 150})
    m.dimensions = [good]
    assert "DIM_MISMATCH" not in {f.code for f in check_house_model(m)}
    m.dimensions = [bad]
    assert "DIM_MISMATCH" in {f.code for f in check_house_model(m)}


def test_clear_overall_label_matches_inner_width():
    from sketchforge_schema.models import Dimension
    m = _load(FIXTURES[0])
    cs = [w.start[0] for w in m.walls] + [w.end[0] for w in m.walls]
    t = max(w.thickness for w in m.walls)
    inner = max(cs) - min(cs) - t  # outer span (centres + thickness) minus both outer walls
    d = Dimension(id="d_w", kind="overall", refs=[m.walls[0].id], axis="x", value=inner, measure="clear",
                  source="user", confidence=1, status="confirmed")
    m.dimensions = [d]
    assert "DIM_OVERALL" not in {f.code for f in check_house_model(m)}
