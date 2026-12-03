import json
from pathlib import Path

from sketchforge_schema import validate_house_model


def make_minimal() -> dict:
    return {
        "schemaVersion": "1.0",
        "id": "hm_test",
        "projectId": "prj_test",
        "region": "IN",
        "displayUnits": "ft_in",
        "conventions": {"roomSizes": "clear"},
        "levels": [
            {
                "id": "L0",
                "name": "Ground Floor",
                "index": 0,
                "elevation": 450,
                "floorToFloor": 3050,
                "slabThickness": 150,
                "isRoof": False,
            }
        ],
        "walls": [
            {"id": "w_1", "level": "L0", "start": [0, 0], "end": [4000, 0], "thickness": 230, "kind": "exterior"},
            {"id": "w_2", "level": "L0", "start": [4000, 0], "end": [4000, 3500], "thickness": 230, "kind": "exterior"},
            {"id": "w_3", "level": "L0", "start": [4000, 3500], "end": [0, 3500], "thickness": 230, "kind": "exterior"},
            {"id": "w_4", "level": "L0", "start": [0, 3500], "end": [0, 0], "thickness": 230, "kind": "exterior"},
        ],
        "openings": [
            {
                "id": "o_1",
                "wall": "w_1",
                "kind": "door",
                "subtype": "single",
                "offset": 1000,
                "offsetMode": "absolute",
                "width": 900,
                "height": 2100,
                "sill": 0,
                "swing": "left_in",
            }
        ],
        "rooms": [
            {
                "id": "r_1",
                "level": "L0",
                "name": "Bedroom",
                "type": "bedroom",
                "polygon": [[115, 115], [3885, 115], [3885, 3385], [115, 3385]],
                "boundaryWalls": ["w_1", "w_2", "w_3", "w_4"],
            }
        ],
    }


def test_valid_minimal():
    res = validate_house_model(make_minimal())
    assert res.valid is True
    assert res.errors == []


def test_opening_out_of_wall():
    m = make_minimal()
    m["openings"][0]["offset"] = 3200
    res = validate_house_model(m)
    assert not res.valid
    assert any(e.code == "OPENING_OUT_OF_WALL" for e in res.errors)


def test_overlapping_rooms():
    m = make_minimal()
    m["rooms"].append(
        {
            "id": "r_2",
            "level": "L0",
            "name": "Overlap",
            "type": "study",
            "polygon": [[500, 500], [2000, 500], [2000, 2000], [500, 2000]],
        }
    )
    res = validate_house_model(m)
    assert not res.valid
    assert any(e.code == "ROOMS_OVERLAP" for e in res.errors)


def test_all_10_fixtures_valid():
    fixtures_dir = Path(__file__).resolve().parents[3] / "tests" / "fixtures" / "models"
    files = sorted(fixtures_dir.glob("*.json"))
    assert len(files) == 10
    for f in files:
        data = json.loads(f.read_text(encoding="utf-8"))
        res = validate_house_model(data)
        assert res.valid, f"Fixture {f.name} failed: {res.errors}"

