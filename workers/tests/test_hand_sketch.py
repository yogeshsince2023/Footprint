"""Regression: a wobbly, overshooting, perspective-tilted, shadowed hand sketch of a 2BHK must give 4 rooms."""

import cv2
import numpy as np
import pytest
from sketchforge_workers.pipeline import run_sketch_pipeline
from sketchforge_workers.vlm import MockVisionLLM

EMPTY_VLM = {
    "sketch_kind": "floor_plan",
    "line_style": "single_line",
    "units_hint": "none",
    "rooms": [],
    "openings": [],
    "walls_topology": [],
    "dimension_texts": [],
}
LABELLED_VLM = {
    **EMPTY_VLM,
    "units_hint": "ft_in",
    "rooms": [
        {"label_text": "LIVING", "room_type": "living", "anchor": [300, 330], "written_size": "14'x18'", "confidence": 0.9},
        {"label_text": "KIT", "room_type": "kitchen", "anchor": [300, 740], "written_size": "14'x10'", "confidence": 0.9},
        {"label_text": "M.BED", "room_type": "bedroom", "anchor": [690, 300], "written_size": "12'x14'", "confidence": 0.9},
        {"label_text": "BED 2", "room_type": "bedroom", "anchor": [690, 700], "written_size": "12'x14'", "confidence": 0.9},
    ],
}


def _hand_2bhk(seed: int) -> bytes:
    rng = np.random.default_rng(seed)
    w, h = 1600, 1200
    img = (np.full((h, w, 3), 236, np.float64) + rng.normal(0, 4, (h, w, 3))).clip(0, 255).astype(np.uint8)

    def stroke(a: tuple[int, int], b: tuple[int, int]) -> None:
        pa = np.array(a, float) + rng.normal(0, 4, 2)
        pb = np.array(b, float) + rng.normal(0, 4, 2)
        d = pb - pa
        nrm = np.array([-d[1], d[0]]) / np.hypot(*d)
        t = np.linspace(0, 1, 40)[:, None]
        wobble = np.convolve(rng.normal(0, 1.2, 40), np.ones(7) / 7, "same")[:, None] * nrm
        pts = (pa + d * t + wobble).astype(np.int32)
        overshoot = (rng.uniform(5, 18) * d / np.hypot(*d)).astype(np.int32)
        pts[0] -= overshoot
        pts[-1] += overshoot
        cv2.polylines(img, [pts], False, (40, 40, 60), 3, cv2.LINE_AA)

    for a, b in [((200, 150), (1400, 150)), ((1400, 150), (1400, 1050)), ((1400, 1050), (200, 1050)),
                 ((200, 1050), (200, 150)), ((800, 150), (800, 1050)), ((800, 600), (1400, 600)),
                 ((200, 700), (800, 700))]:
        stroke(a, b)
    for text, x, y in [("LIVING", 380, 400), ("14'x18'", 390, 450), ("KIT", 440, 860), ("14'x10'", 400, 910),
                       ("M.BED", 1010, 350), ("12'x14'", 1000, 400), ("BED 2", 1020, 820), ("12'x14'", 1000, 870)]:
        cv2.putText(img, text, (x, y), cv2.FONT_HERSHEY_SCRIPT_SIMPLEX, 1.0, (40, 40, 80), 2, cv2.LINE_AA)
    cv2.ellipse(img, (800, 300), (70, 70), 0, 90, 180, (40, 40, 60), 2)  # door swing touching a wall

    src = np.float32([[0, 0], [w, 0], [w, h], [0, h]])
    dst = np.float32([[40, 30], [w - 20, 0], [w, h - 10], [10, h]])
    img = cv2.warpPerspective(img, cv2.getPerspectiveTransform(src, dst), (w, h), borderValue=(90, 90, 90))
    img = (img * np.linspace(0.75, 1.0, w)[None, :, None]).astype(np.uint8)  # side shadow
    return cv2.imencode(".png", img)[1].tobytes()


@pytest.mark.parametrize("seed", [3, 7, 11])
async def test_hand_2bhk_without_vlm_labels_finds_4_rooms(seed: int) -> None:
    res = await run_sketch_pipeline(
        image_bytes=_hand_2bhk(seed), project_id="p", sketch_id="s", vlm=MockVisionLLM(EMPTY_VLM)
    )
    assert len(res.draft_model.rooms) == 4
    assert res.draft_model.meta.scaleConfirmed is False  # no sizes read -> must ask for scale


async def test_hand_2bhk_with_labels_names_rooms_and_scales() -> None:
    res = await run_sketch_pipeline(
        image_bytes=_hand_2bhk(3), project_id="p", sketch_id="s", vlm=MockVisionLLM(LABELLED_VLM)
    )
    names = sorted(r.name for r in res.draft_model.rooms)
    assert names == ["BED 2", "KIT", "LIVING", "M.BED"]
    assert res.draft_model.meta.scaleConfirmed is True
    living = next(r for r in res.draft_model.rooms if r.name == "LIVING")
    xs, ys = zip(*living.polygon, strict=True)
    area_m2 = (max(xs) - min(xs)) * (max(ys) - min(ys)) / 1e6
    assert 19 < area_m2 < 27  # 14'x18' clear = 23.4 m2; draft (pre-solve) within ~15%
    kinds = {w.kind for w in res.draft_model.walls}
    assert kinds == {"exterior", "interior"}
