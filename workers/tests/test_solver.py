from sketchforge_schema.models import HouseModel
from sketchforge_workers.solver import compute_unconstrained_rooms, solve_house_model


def _make_rect_model(dims: list[dict]) -> HouseModel:
    return HouseModel.model_validate(
        {
            "schemaVersion": "1.0",
            "id": "hm_s",
            "projectId": "prj_s",
            "region": "IN",
            "displayUnits": "metric",
            "conventions": {"roomSizes": "clear"},
            "levels": [
                {
                    "id": "L0",
                    "name": "Ground",
                    "index": 0,
                    "elevation": 450,
                    "floorToFloor": 3050,
                    "slabThickness": 150,
                    "isRoof": False,
                }
            ],
            "walls": [
                {"id": "w_1", "level": "L0", "start": [0, 0], "end": [3000, 0], "thickness": 230, "kind": "exterior"},
                {"id": "w_2", "level": "L0", "start": [3000, 0], "end": [3000, 3000], "thickness": 230, "kind": "exterior"},
                {"id": "w_3", "level": "L0", "start": [3000, 3000], "end": [0, 3000], "thickness": 230, "kind": "exterior"},
                {"id": "w_4", "level": "L0", "start": [0, 3000], "end": [0, 0], "thickness": 230, "kind": "exterior"},
            ],
            "openings": [],
            "rooms": [
                {
                    "id": "r_1",
                    "level": "L0",
                    "name": "Room",
                    "type": "bedroom",
                    "polygon": [[115, 115], [2885, 115], [2885, 2885], [115, 2885]],
                    "boundaryWalls": ["w_1", "w_2", "w_3", "w_4"],
                }
            ],
            "dimensions": dims,
        }
    )


def test_solver_exact_rectangle():
    hm = _make_rect_model(
        [
            {"id": "d_1", "kind": "wall_length", "refs": ["w_1"], "value": 4000, "measure": "centre", "source": "user", "confidence": 1.0, "status": "confirmed"},
            {"id": "d_2", "kind": "wall_length", "refs": ["w_2"], "value": 3500, "measure": "centre", "source": "user", "confidence": 1.0, "status": "confirmed"},
        ]
    )
    out = solve_house_model(hm)
    assert out.max_residual_mm < 1.0
    assert out.conflicts == []
    w1 = next(w for w in out.model.walls if w.id == "w_1")
    w2 = next(w for w in out.model.walls if w.id == "w_2")
    assert abs((w1.end[0] - w1.start[0]) - 4000.0) < 1.0
    assert abs((w2.end[1] - w2.start[1]) - 3500.0) < 1.0
    assert out.elapsed_ms < 300.0


def test_solver_conflict_detection():
    hm = _make_rect_model(
        [
            {"id": "d_1", "kind": "wall_length", "refs": ["w_1"], "value": 4000, "measure": "centre", "source": "user", "confidence": 1.0, "status": "confirmed"},
            {"id": "d_2", "kind": "wall_length", "refs": ["w_3"], "value": 4000, "measure": "centre", "source": "user", "confidence": 1.0, "status": "confirmed"},
            {"id": "d_3", "kind": "room_width", "refs": ["r_1"], "axis": "x", "value": 5000, "measure": "centre", "source": "ocr", "confidence": 0.7, "status": "unconfirmed"},
        ]
    )
    out = solve_house_model(hm)
    assert len(out.conflicts) == 1
    assert out.conflicts[0] == "d_3"


def test_solver_locked_wall_unchanged():
    hm = _make_rect_model(
        [
            {"id": "d_1", "kind": "wall_length", "refs": ["w_1"], "value": 5000, "measure": "centre", "source": "user", "confidence": 1.0, "status": "confirmed"},
        ]
    )
    hm.walls[0].locked = True
    out = solve_house_model(hm)
    assert out.model.walls[0].end == (3000.0, 0.0)


def test_corridor_dof_derived_from_overall():
    # Two rooms + corridor in between; overall width + room1 + room2 => corridor is determined!
    hm = HouseModel.model_validate(
        {
            "schemaVersion": "1.0",
            "id": "hm_corridor",
            "projectId": "prj_c",
            "region": "IN",
            "displayUnits": "metric",
            "conventions": {"roomSizes": "clear"},
            "levels": [{"id": "L0", "name": "G", "index": 0, "elevation": 450, "floorToFloor": 3050, "slabThickness": 150, "isRoof": False}],
            "walls": [
                {"id": "w_b", "level": "L0", "start": [0, 0], "end": [9000, 0], "thickness": 230, "kind": "exterior"},
                {"id": "w_t", "level": "L0", "start": [9000, 4000], "end": [0, 4000], "thickness": 230, "kind": "exterior"},
                {"id": "w_l", "level": "L0", "start": [0, 4000], "end": [0, 0], "thickness": 230, "kind": "exterior"},
                {"id": "w_r", "level": "L0", "start": [9000, 0], "end": [9000, 4000], "thickness": 230, "kind": "exterior"},
                {"id": "w_m1", "level": "L0", "start": [3500, 0], "end": [3500, 4000], "thickness": 115, "kind": "interior"},
                {"id": "w_m2", "level": "L0", "start": [5000, 0], "end": [5000, 4000], "thickness": 115, "kind": "interior"},
            ],
            "openings": [],
            "rooms": [
                {"id": "r_1", "level": "L0", "name": "Bed 1", "type": "bedroom", "polygon": [[115, 115], [3442.5, 115], [3442.5, 3885], [115, 3885]], "boundaryWalls": ["w_b", "w_m1", "w_t", "w_l"]},
                {"id": "r_cor", "level": "L0", "name": "Passage", "type": "passage", "polygon": [[3557.5, 115], [4942.5, 115], [4942.5, 3885], [3557.5, 3885]], "boundaryWalls": ["w_b", "w_m2", "w_t", "w_m1"]},
                {"id": "r_2", "level": "L0", "name": "Bed 2", "type": "bedroom", "polygon": [[5057.5, 115], [8885, 115], [8885, 3885], [5057.5, 3885]], "boundaryWalls": ["w_b", "w_r", "w_t", "w_m2"]},
            ],
            "dimensions": [
                {"id": "d_ov_x", "kind": "overall", "refs": ["L0"], "axis": "x", "value": 9000, "measure": "centre", "source": "user", "confidence": 1.0, "status": "confirmed"},
                {"id": "d_r1_x", "kind": "room_width", "refs": ["r_1"], "axis": "x", "value": 3327.5, "measure": "clear", "source": "user", "confidence": 1.0, "status": "confirmed"},
                {"id": "d_r2_x", "kind": "room_width", "refs": ["r_2"], "axis": "x", "value": 3827.5, "measure": "clear", "source": "user", "confidence": 1.0, "status": "confirmed"},
                {"id": "d_ov_y", "kind": "overall", "refs": ["L0"], "axis": "y", "value": 4000, "measure": "centre", "source": "user", "confidence": 1.0, "status": "confirmed"},
            ],
        }
    )
    free_rooms = compute_unconstrained_rooms(hm, "L0")
    assert "r_cor" not in free_rooms
    assert free_rooms == []
