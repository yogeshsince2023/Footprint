import json
from pathlib import Path

import pytest
from sketchforge_schema.models import HouseModel, North
from sketchforge_workers.vastu import RULES, _zone_of, vastu_report

FIX = Path(__file__).resolve().parents[2] / "tests" / "fixtures" / "models"


def load(name: str) -> HouseModel:
    return HouseModel.model_validate(json.loads((FIX / name).read_text(encoding="utf-8")))


@pytest.mark.parametrize(
    ("dx", "dy", "north", "zone"),
    [(0, 10, 0, "N"), (10, 10, 0, "NE"), (10, 0, 0, "E"), (10, -10, 0, "SE"), (0, -10, 0, "S"),
     (-10, -10, 0, "SW"), (-10, 0, 0, "W"), (-10, 10, 0, "NW"),
     (10, 0, 90, "N"), (0, -10, 90, "E"), (0, 10, 180, "S")],
)
def test_zone_from_vector_and_north(dx, dy, north, zone):
    assert _zone_of(dx, dy, north, False) == zone


def test_centre_wins_when_near():
    assert _zone_of(1, 1, 0, True) == "C"


def test_every_fixture_reports_without_error():
    for p in sorted(FIX.glob("*.json")):
        rep = vastu_report(load(p.name))
        assert len(rep.rooms) == len(load(p.name).rooms)
        assert rep.notes  # always carries the "not a certification" note


def test_default_north_is_flagged_provisional():
    m = load("01-1bhk.json")
    m.north = None
    assert vastu_report(m).north_known is False
    assert any("North is only assumed" in n for n in vastu_report(m).notes)


def with_north(m: HouseModel, angle: float) -> HouseModel:
    m.north = North(angle=angle, source="user")
    return m


def test_kitchen_verdict_follows_the_rule_table_for_every_compass_turn():
    m = load("01-1bhk.json")
    k = next(r for r in m.rooms if r.type == "kitchen")
    seen = set()
    for angle in range(0, 360, 45):
        x = next(x for x in vastu_report(with_north(m, angle)).rooms if x.room == k.id)
        seen.add(x.zone)
        want = "good" if x.zone in RULES["kitchen"][0] else "avoid" if x.zone in RULES["kitchen"][1] else "ok"
        assert x.verdict == want
    assert len(seen) >= 4  # turning north really moves the kitchen between zones


def test_avoid_gets_advice_and_good_does_not():
    m = load("04-g1-duplex.json")
    for angle in range(0, 360, 45):
        for x in vastu_report(with_north(m, angle)).rooms:
            if x.verdict == "avoid":
                assert x.advice
            if x.verdict == "good":
                assert x.advice == ""


def test_main_door_facing_is_reported_and_user_north_is_known():
    rep = vastu_report(with_north(load("04-g1-duplex.json"), 0), entrance="E")
    assert rep.north_known and rep.entrance_facing in {"N", "NE", "E", "SE", "S", "SW", "W", "NW"}
