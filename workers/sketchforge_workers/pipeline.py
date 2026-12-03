from __future__ import annotations

import asyncio
import uuid
from dataclasses import dataclass
from typing import Any

import cv2
from sketchforge_schema.models import HouseModel

from .cv_extract import CVGraph, extract_cv_geometry
from .fusion import fuse_to_draft_model
from .preprocess import PreprocessResult, preprocess_sketch
from .questions import Question, generate_questions
from .vlm import SYSTEM_PROMPT, VLM_OUTPUT_SCHEMA, VisionLLM


@dataclass
class PipelineResult:
    preprocess: PreprocessResult
    cv_graph: CVGraph
    vlm_raw: dict[str, Any]
    draft_model: HouseModel
    questions: list[Question]


async def run_sketch_pipeline(
    *,
    image_bytes: bytes,
    project_id: str,
    sketch_id: str,
    vlm: VisionLLM,
    units_override: str | None = None,
    user_corners: list[tuple[float, float]] | None = None,
) -> PipelineResult:
    """Run S1 -> (S2 || S3) -> S5-S8 -> S9 to produce a Draft HouseModel + Questions."""
    prep = preprocess_sketch(image_bytes, user_corners=user_corners)

    ok, png_buf = cv2.imencode(".png", prep.vlm_view)
    vlm_bytes = png_buf.tobytes() if ok else image_bytes

    async def _run_cv() -> CVGraph:
        return extract_cv_geometry(prep.binary, stroke_width_px=prep.meta["strokeWidthPx"])

    async def _run_vlm() -> dict[str, Any]:
        return await vlm.analyse(
            images=[vlm_bytes],
            system=SYSTEM_PROMPT,
            prompt="Analyse this floor plan sketch and return rooms, openings, walls_topology, and dimension_texts.",
            json_schema=VLM_OUTPUT_SCHEMA,
        )

    cv_graph, vlm_resp = await asyncio.gather(_run_cv(), _run_vlm())
    analysis_id = f"an_{uuid.uuid4().hex[:8]}"
    vlm_json = vlm_resp.get("result", {})

    draft = fuse_to_draft_model(
        project_id=project_id,
        sketch_id=sketch_id,
        analysis_id=analysis_id,
        cv_graph=cv_graph,
        vlm_json=vlm_json,
        units_override=units_override,
    )

    questions = generate_questions(
        draft,
        is_single_line=(vlm_json.get("line_style", "single_line") == "single_line"),
    )

    return PipelineResult(
        preprocess=prep,
        cv_graph=cv_graph,
        vlm_raw=vlm_resp,
        draft_model=draft,
        questions=questions,
    )
