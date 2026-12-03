from sketchforge_schema.models import HouseModel
from sketchforge_workers.questions import apply_question_answer, generate_questions


def _sample_model(with_dims: bool = False) -> HouseModel:
    dims = []
    if with_dims:
        dims = [
            {"id": "d_1", "kind": "room_width", "refs": ["r_1"], "axis": "x", "value": 3770, "measure": "clear", "source": "ocr", "confidence": 0.85, "status": "unconfirmed"},
            {"id": "d_2", "kind": "room_length", "refs": ["r_1"], "axis": "y", "value": 3770, "measure": "clear", "source": "ocr", "confidence": 0.85, "status": "unconfirmed"},
        ]
    return HouseModel.model_validate(
        {
            "schemaVersion": "1.0",
            "id": "hm_q",
            "projectId": "prj_q",
            "region": "IN",
            "displayUnits": "ft_in",
            "conventions": {"roomSizes": "clear"},
            "levels": [{"id": "L0", "name": "G", "index": 0, "elevation": 450, "floorToFloor": 3050, "slabThickness": 150, "isRoof": False}],
            "walls": [
                {"id": "w_1", "level": "L0", "start": [0, 0], "end": [4000, 0], "thickness": 230, "kind": "exterior"},
                {"id": "w_2", "level": "L0", "start": [4000, 0], "end": [4000, 4000], "thickness": 230, "kind": "exterior"},
                {"id": "w_3", "level": "L0", "start": [4000, 4000], "end": [0, 4000], "thickness": 230, "kind": "exterior"},
                {"id": "w_4", "level": "L0", "start": [0, 4000], "end": [0, 0], "thickness": 230, "kind": "exterior"},
            ],
            "openings": [
                {"id": "o_1", "wall": "w_1", "kind": "door", "subtype": "single", "offset": 1000, "offsetMode": "absolute", "width": 900, "height": 2100, "sill": 0, "confidence": 0.45}
            ],
            "rooms": [
                {"id": "r_1", "level": "L0", "name": "Bedroom", "type": "bedroom", "polygon": [[115, 115], [3885, 115], [3885, 3885], [115, 3885]], "boundaryWalls": ["w_1", "w_2", "w_3", "w_4"]}
            ],
            "dimensions": dims,
            "meta": {"scaleConfirmed": with_dims},
        }
    )


def test_scale_required_when_no_dims():
    hm = _sample_model(with_dims=False)
    qs = generate_questions(hm, has_bare_numbers=True)
    kinds = [q.kind for q in qs]
    assert "units" in kinds
    assert "scale" in kinds
    assert "room_size" in kinds
    assert "element_type" in kinds


def test_answering_room_size_removes_room_question():
    hm = _sample_model(with_dims=False)
    qs = generate_questions(hm)
    room_q = next(q for q in qs if q.kind == "room_size")
    updated = apply_question_answer(hm, room_q, [3500, 4000])
    qs_after = generate_questions(updated)
    assert not any(q.kind == "room_size" for q in qs_after)
