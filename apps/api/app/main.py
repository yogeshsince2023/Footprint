from __future__ import annotations

import os
import uuid
from typing import Annotated, Any

from fastapi import FastAPI, File, HTTPException, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sketchforge_schema.models import HouseModel
from sketchforge_workers.dxf_export import export_house_model_to_dxf
from sketchforge_workers.pipeline import run_sketch_pipeline
from sketchforge_workers.questions import Question, apply_question_answer, generate_questions
from sketchforge_workers.solver import solve_house_model
from sketchforge_workers.vlm import AnthropicVisionLLM, MockVisionLLM, VisionLLM

app = FastAPI(title="SketchForge 3D API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory store for local dev / CI integration tests (backed by Postgres in production)
_PROJECTS: dict[str, dict[str, Any]] = {}
_SKETCHES: dict[str, dict[str, Any]] = {}
_VERSIONS: dict[str, HouseModel] = {}
_QUESTIONS: dict[str, list[Question]] = {}


def _get_vlm() -> VisionLLM:
    if os.environ.get("ANTHROPIC_API_KEY"):
        return AnthropicVisionLLM()
    return MockVisionLLM()


class CreateProjectReq(BaseModel):
    name: str
    clientName: str | None = None


class AnswerReq(BaseModel):
    value: Any = None
    skip: bool = False


@app.get("/v1/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/v1/projects")
def create_project(req: CreateProjectReq) -> dict[str, Any]:
    pid = f"prj_{uuid.uuid4().hex[:8]}"
    proj = {
        "id": pid,
        "name": req.name,
        "clientName": req.clientName,
        "currentVersionId": None,
    }
    _PROJECTS[pid] = proj
    return proj


@app.get("/v1/projects")
def list_projects() -> list[dict[str, Any]]:
    return list(_PROJECTS.values())


@app.get("/v1/projects/{project_id}")
def get_project(project_id: str) -> dict[str, Any]:
    if project_id not in _PROJECTS:
        raise HTTPException(status_code=404, detail="Project not found")
    return _PROJECTS[project_id]


@app.post("/v1/projects/{project_id}/sketches")
async def upload_sketch(
    project_id: str,
    file: Annotated[UploadFile, File()],
    kind: str = "plan",
) -> dict[str, Any]:
    if project_id not in _PROJECTS:
        raise HTTPException(status_code=404, detail="Project not found")
    data = await file.read()
    if len(data) > 25 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="File exceeds 25 MB limit")
    sid = f"sk_{uuid.uuid4().hex[:8]}"
    _SKETCHES[sid] = {"id": sid, "projectId": project_id, "kind": kind, "bytes": data}
    return {"id": sid, "projectId": project_id, "kind": kind}


@app.post("/v1/sketches/{sketch_id}/analyse")
async def analyse_sketch(sketch_id: str, units: str | None = None) -> dict[str, Any]:
    sk = _SKETCHES.get(sketch_id)
    if not sk:
        raise HTTPException(status_code=404, detail="Sketch not found")

    res = await run_sketch_pipeline(
        image_bytes=sk["bytes"],
        project_id=sk["projectId"],
        sketch_id=sketch_id,
        vlm=_get_vlm(),
        units_override=units,
    )
    vid = res.draft_model.id
    _VERSIONS[vid] = res.draft_model
    _PROJECTS[sk["projectId"]]["currentVersionId"] = vid
    _QUESTIONS[sk["projectId"]] = res.questions

    return {
        "modelVersionId": vid,
        "model": res.draft_model.model_dump(),
        "questions": [q.model_dump() for q in res.questions],
    }


@app.get("/v1/models/{version_id}")
def get_model(version_id: str) -> dict[str, Any]:
    hm = _VERSIONS.get(version_id)
    if not hm:
        raise HTTPException(status_code=404, detail="Model version not found")
    return hm.model_dump()


@app.post("/v1/models/{version_id}/solve")
def solve_model_endpoint(version_id: str, body: HouseModel | None = None) -> dict[str, Any]:
    hm = body or _VERSIONS.get(version_id)
    if not hm:
        raise HTTPException(status_code=404, detail="Model version not found")
    out = solve_house_model(hm)
    new_vid = f"hm_{uuid.uuid4().hex[:8]}"
    out.model.id = new_vid
    _VERSIONS[new_vid] = out.model
    if out.model.projectId in _PROJECTS:
        _PROJECTS[out.model.projectId]["currentVersionId"] = new_vid
    qs = generate_questions(out.model)
    _QUESTIONS[out.model.projectId] = qs
    return {
        "modelVersionId": new_vid,
        "model": out.model.model_dump(),
        "solveReport": out.model.meta.solveReport.model_dump() if out.model.meta and out.model.meta.solveReport else {},
        "elapsedMs": round(out.elapsed_ms, 2),
        "questions": [q.model_dump() for q in qs],
    }


@app.get("/v1/projects/{project_id}/questions")
def get_questions(project_id: str) -> list[dict[str, Any]]:
    return [q.model_dump() for q in _QUESTIONS.get(project_id, [])]


@app.post("/v1/projects/{project_id}/questions/{question_id}/answer")
def answer_question(project_id: str, question_id: str, req: AnswerReq) -> dict[str, Any]:
    proj = _PROJECTS.get(project_id)
    if not proj or not proj.get("currentVersionId"):
        raise HTTPException(status_code=404, detail="Project or model not found")
    hm = _VERSIONS[proj["currentVersionId"]]
    qs = _QUESTIONS.get(project_id, [])
    target_q = next((q for q in qs if q.id == question_id), None)
    if not target_q:
        raise HTTPException(status_code=404, detail="Question not found")

    updated = apply_question_answer(hm, target_q, req.value, skip=req.skip)
    new_vid = f"hm_{uuid.uuid4().hex[:8]}"
    updated.id = new_vid
    _VERSIONS[new_vid] = updated
    proj["currentVersionId"] = new_vid
    new_qs = generate_questions(updated)
    _QUESTIONS[project_id] = new_qs
    return {
        "modelVersionId": new_vid,
        "model": updated.model_dump(),
        "questions": [q.model_dump() for q in new_qs],
    }


@app.get("/v1/models/{version_id}/exports/dxf")
def export_dxf(version_id: str) -> Response:
    hm = _VERSIONS.get(version_id)
    if not hm:
        raise HTTPException(status_code=404, detail="Model version not found")
    dxf_bytes = export_house_model_to_dxf(hm)
    return Response(
        content=dxf_bytes,
        media_type="application/dxf",
        headers={"Content-Disposition": f'attachment; filename="{version_id}.dxf"'},
    )
