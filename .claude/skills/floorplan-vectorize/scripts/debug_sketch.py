"""Run the SketchForge pipeline on one sketch photo and show what each stage saw.

Usage (from the repo root):
    uv run python .claude/skills/floorplan-vectorize/scripts/debug_sketch.py <image> [--out <dir>] [--vlm]

Writes to --out (default: ./debug_out/<image-stem>/):
    1_binary.png   ink mask after preprocessing (white = ink)
    2_walls.png    CV wall candidates drawn on the grey image (red = walls, blue = double-line thickness)
    3_vlm_view.png the gridded image the vision model receives
    summary.json   counts, line style, rooms, wall kinds, question kinds, timings
Without --vlm it runs offline (no API key, nothing invented), like the API does locally.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import time
from collections import Counter
from pathlib import Path

import cv2
from sketchforge_workers.cv_extract import extract_cv_geometry
from sketchforge_workers.pipeline import run_sketch_pipeline
from sketchforge_workers.preprocess import preprocess_sketch
from sketchforge_workers.vlm import OFFLINE_RESULT, AnthropicVisionLLM, MockVisionLLM


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("image", type=Path)
    ap.add_argument("--out", type=Path)
    ap.add_argument("--vlm", action="store_true", help="use the real Anthropic vision model (needs ANTHROPIC_API_KEY)")
    args = ap.parse_args()

    data = args.image.read_bytes()
    out = args.out or Path("debug_out") / args.image.stem
    out.mkdir(parents=True, exist_ok=True)

    t0 = time.perf_counter()
    prep = preprocess_sketch(data)
    t1 = time.perf_counter()
    stroke = float(prep.meta.get("strokeWidthPx", 2.0))
    graph = extract_cv_geometry(prep.binary, stroke_width_px=stroke)
    t2 = time.perf_counter()

    cv2.imwrite(str(out / "1_binary.png"), prep.binary)
    canvas = cv2.cvtColor(prep.gray, cv2.COLOR_GRAY2BGR)
    for w in graph.walls:
        p1 = tuple(int(round(v)) for v in w.start)
        p2 = tuple(int(round(v)) for v in w.end)
        if w.thickness_px:
            cv2.line(canvas, p1, p2, (200, 120, 40), max(2, int(w.thickness_px)))
        cv2.line(canvas, p1, p2, (30, 30, 220), 2)
        cv2.circle(canvas, p1, 4, (30, 30, 220), -1)
        cv2.circle(canvas, p2, 4, (30, 30, 220), -1)
    cv2.imwrite(str(out / "2_walls.png"), canvas)
    cv2.imwrite(str(out / "3_vlm_view.png"), prep.vlm_view)

    vlm = AnthropicVisionLLM() if args.vlm else MockVisionLLM(OFFLINE_RESULT)
    res = asyncio.run(run_sketch_pipeline(image_bytes=data, project_id="prj_debug", sketch_id="sk_debug", vlm=vlm))
    t3 = time.perf_counter()

    hm = res.draft_model
    summary = {
        "image": str(args.image),
        "preprocess_meta": {k: v for k, v in prep.meta.items() if isinstance(v, (int, float, str, bool))},
        "cv": {"walls": len(graph.walls), "openings": len(graph.openings), "line_style": graph.line_style},
        "model": {
            "walls": len(hm.walls),
            "wall_kinds": dict(Counter(w.kind for w in hm.walls)),
            "rooms": [{"name": r.name, "type": r.type} for r in hm.rooms],
            "openings": len(hm.openings),
            "scale_confirmed": bool(hm.meta and hm.meta.scaleConfirmed),
        },
        "questions": [q.kind for q in res.questions],
        "vlm_model": res.vlm_raw.get("model", "unknown"),
        "ms": {"preprocess": round((t1 - t0) * 1000), "cv": round((t2 - t1) * 1000), "pipeline": round((t3 - t2) * 1000)},
    }
    (out / "summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))
    print(f"\nImages written to {out}")


if __name__ == "__main__":
    main()
