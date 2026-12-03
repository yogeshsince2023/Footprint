import io

import cv2
import ezdxf
import numpy as np
from sketchforge_schema import validate_house_model
from sketchforge_workers.dxf_export import export_house_model_to_dxf
from sketchforge_workers.pipeline import run_sketch_pipeline
from sketchforge_workers.vlm import MockVisionLLM


def _make_synthetic_plan_png() -> bytes:
    img = np.full((600, 800, 3), 255, dtype=np.uint8)
    # Draw a 2-room rectangle with thick black lines
    cv2.rectangle(img, (80, 60), (720, 540), (0, 0, 0), 4)
    cv2.line(img, (400, 60), (400, 540), (0, 0, 0), 4)
    ok, buf = cv2.imencode(".png", img)
    assert ok
    return buf.tobytes()


async def test_full_sketch_pipeline_and_dxf_export():
    png = _make_synthetic_plan_png()
    vlm = MockVisionLLM()
    res = await run_sketch_pipeline(
        image_bytes=png,
        project_id="prj_pipe",
        sketch_id="sk_pipe",
        vlm=vlm,
    )
    assert len(res.draft_model.walls) >= 4
    val = validate_house_model(res.draft_model)
    assert val.valid, f"Draft model validation failed: {val.errors}"
    assert len(res.questions) > 0

    dxf_bytes = export_house_model_to_dxf(res.draft_model)
    doc = ezdxf.read(io.StringIO(dxf_bytes.decode("utf-8")))
    assert "WALLS" in doc.layers
    assert len(list(doc.modelspace())) > 0
