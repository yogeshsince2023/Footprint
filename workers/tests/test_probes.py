import cv2
import numpy as np
from sketchforge_workers.pipeline import run_sketch_pipeline
from sketchforge_workers.vlm import MockVisionLLM


def _make_3room_single_line(with_text: bool = True) -> bytes:
    img = np.full((600, 900, 3), 255, dtype=np.uint8)
    # Outer box
    cv2.rectangle(img, (100, 100), (800, 500), (0, 0, 0), 4)
    # T-junction vertical wall splitting left (Living) and right
    cv2.line(img, (450, 100), (450, 500), (0, 0, 0), 4)
    # T-junction horizontal wall splitting right into Bedroom (top) and Kitchen (bottom)
    cv2.line(img, (450, 300), (800, 300), (0, 0, 0), 4)
    if with_text:
        cv2.putText(img, "LIV 12'x14'", (160, 310), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 0, 0), 2)
        cv2.putText(img, "BED 10'x12'", (520, 210), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 0, 0), 2)
        cv2.putText(img, "KIT 10'x8'", (520, 410), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 0, 0), 2)
    ok, buf = cv2.imencode(".png", img)
    assert ok
    return buf.tobytes()


def _make_3room_double_line() -> bytes:
    img = np.full((600, 900, 3), 255, dtype=np.uint8)
    # Outer double-line walls (14 px apart)
    cv2.rectangle(img, (100, 100), (800, 500), (0, 0, 0), 3)
    cv2.rectangle(img, (114, 114), (786, 486), (0, 0, 0), 3)
    # Vertical interior double-line wall (8 px apart)
    cv2.line(img, (446, 114), (446, 486), (0, 0, 0), 3)
    cv2.line(img, (454, 114), (454, 486), (0, 0, 0), 3)
    # Horizontal interior double-line wall (8 px apart)
    cv2.line(img, (454, 296), (786, 296), (0, 0, 0), 3)
    cv2.line(img, (454, 304), (786, 304), (0, 0, 0), 3)
    ok, buf = cv2.imencode(".png", img)
    assert ok
    return buf.tobytes()


def _mock_3room_vlm() -> MockVisionLLM:
    return MockVisionLLM(
        canned={
            "sketch_kind": "floor_plan",
            "line_style": "single_line",
            "units_hint": "ft_in",
            "rooms": [
                {
                    "label_text": "LIV",
                    "room_type": "living",
                    "anchor": [300, 500],
                    "approx_bbox": [110, 170, 500, 830],
                    "written_size": "12'x14'",
                    "confidence": 0.9,
                },
                {
                    "label_text": "BED",
                    "room_type": "bedroom",
                    "anchor": [700, 330],
                    "approx_bbox": [500, 170, 890, 500],
                    "written_size": "10'x12'",
                    "confidence": 0.9,
                },
                {
                    "label_text": "KIT",
                    "room_type": "kitchen",
                    "anchor": [700, 670],
                    "approx_bbox": [500, 500, 890, 830],
                    "written_size": "10'x8'",
                    "confidence": 0.9,
                },
            ],
            "openings": [],
            "walls_topology": [],
            "dimension_texts": [],
        }
    )


async def test_probe_a_3room_single_line_with_text():
    res = await run_sketch_pipeline(
        image_bytes=_make_3room_single_line(with_text=True),
        project_id="prj_probe",
        sketch_id="sk_probe_a",
        vlm=_mock_3room_vlm(),
    )
    assert len(res.draft_model.rooms) == 3
    types = {r.type for r in res.draft_model.rooms}
    assert types == {"living", "bedroom", "kitchen"}


async def test_probe_b_3room_single_line_no_text():
    res = await run_sketch_pipeline(
        image_bytes=_make_3room_single_line(with_text=False),
        project_id="prj_probe",
        sketch_id="sk_probe_b",
        vlm=_mock_3room_vlm(),
    )
    assert len(res.draft_model.rooms) == 3


async def test_probe_c_3room_double_line():
    vlm = _mock_3room_vlm()
    vlm.canned["line_style"] = "double_line"
    res = await run_sketch_pipeline(
        image_bytes=_make_3room_double_line(),
        project_id="prj_probe",
        sketch_id="sk_probe_c",
        vlm=vlm,
    )
    assert res.cv_graph.line_style == "double_line"
    assert len(res.draft_model.rooms) == 3
    assert any(w.kind == "exterior" for w in res.draft_model.walls)
    assert any(w.kind == "interior" for w in res.draft_model.walls)
