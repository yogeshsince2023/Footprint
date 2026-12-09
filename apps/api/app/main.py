from __future__ import annotations

import os
import uuid
from typing import Annotated, Any

import cv2
import numpy as np
from fastapi import (
    Depends,
    FastAPI,
    File,
    Header,
    HTTPException,
    Response,
    UploadFile,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sketchforge_schema.models import HouseModel
from sketchforge_workers.dxf_export import export_house_model_to_dxf
from sketchforge_workers.pipeline import run_sketch_pipeline
from sketchforge_workers.questions import Question, apply_question_answer, generate_questions
from sketchforge_workers.rules import check_house_model
from sketchforge_workers.solver import solve_house_model
from sketchforge_workers.vlm import OFFLINE_RESULT, AnthropicVisionLLM, MockVisionLLM, VisionLLM

APP_ENV = os.environ.get("APP_ENV", "local")
DEV_AUTH_BYPASS = os.environ.get("DEV_AUTH_BYPASS", "true").lower() == "true"
CORS_ORIGINS = [
    o.strip()
    for o in os.environ.get("CORS_ORIGINS", "http://localhost:3000").split(",")
    if o.strip()
]

app = FastAPI(title="SketchForge 3D API", version="0.2.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Dev-User"],
)

_PROJECTS: dict[str, dict[str, Any]] = {}
_SKETCHES: dict[str, dict[str, Any]] = {}
_VERSIONS: dict[str, HouseModel] = {}
_QUESTIONS: dict[str, list[Question]] = {}
_ANSWERED: dict[str, set[str]] = {}  # question kinds/targets already answered or skipped, per project
_WS_CLIENTS: dict[str, list[WebSocket]] = {}


def _get_vlm() -> VisionLLM:
    if os.environ.get("ANTHROPIC_API_KEY"):
        return AnthropicVisionLLM()
    if APP_ENV in ("local", "test"):
        return MockVisionLLM(OFFLINE_RESULT)
    raise RuntimeError("ANTHROPIC_API_KEY is required when APP_ENV is not local/test")


def get_current_user(
    authorization: Annotated[str | None, Header()] = None,
    x_dev_user: Annotated[str | None, Header()] = None,
) -> str:
    if DEV_AUTH_BYPASS and APP_ENV in ("local", "test"):
        if x_dev_user:
            return x_dev_user
        if authorization and authorization.startswith("Bearer "):
            return authorization.removeprefix("Bearer ").strip() or "dev-user"
        return "dev-user"
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing Bearer token")
    token = authorization.removeprefix("Bearer ").strip()
    if not token:
        raise HTTPException(status_code=401, detail="Invalid token")
    return token


def _assert_project_owner(project_id: str, user_id: str) -> dict[str, Any]:
    proj = _PROJECTS.get(project_id)
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
    if proj["ownerId"] != user_id:
        raise HTTPException(status_code=403, detail="Forbidden")
    return proj


def _sniff_and_reencode_image(raw: bytes) -> bytes:
    """F16: Verify image magic bytes and re-encode as clean PNG (strips EXIF/GPS/payloads)."""
    is_png = raw.startswith(b"\x89PNG\r\n\x1a\n")
    is_jpeg = raw.startswith(b"\xff\xd8\xff")
    is_webp = raw[:4] == b"RIFF" and raw[8:12] == b"WEBP"
    if not (is_png or is_jpeg or is_webp):
        raise HTTPException(status_code=400, detail="Unsupported file format; expected PNG, JPEG, or WebP")
    arr = np.frombuffer(raw, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise HTTPException(status_code=400, detail="Corrupt image file")
    ok, png_buf = cv2.imencode(".png", img)
    if not ok:
        raise HTTPException(status_code=500, detail="Failed to re-encode image")
    return png_buf.tobytes()


async def _broadcast(project_id: str, event: dict[str, Any]) -> None:
    conns = _WS_CLIENTS.get(project_id, [])
    for ws in list(conns):
        try:
            await ws.send_json(event)
        except Exception:
            conns.remove(ws)


class CreateProjectReq(BaseModel):
    name: str
    clientName: str | None = None


class AnswerReq(BaseModel):
    value: Any = None
    skip: bool = False
    model: HouseModel | None = None  # the client's current model, so local edits (rename, delete, style) survive


@app.get("/v1/health")
def health() -> dict[str, str]:
    return {"status": "ok", "env": APP_ENV}


@app.websocket("/v1/ws")
async def project_ws(websocket: WebSocket, projectId: str) -> None:
    await websocket.accept()
    _WS_CLIENTS.setdefault(projectId, []).append(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        if websocket in _WS_CLIENTS.get(projectId, []):
            _WS_CLIENTS[projectId].remove(websocket)


@app.post("/v1/projects")
def create_project(
    req: CreateProjectReq,
    user_id: Annotated[str, Depends(get_current_user)],
) -> dict[str, Any]:
    pid = f"prj_{uuid.uuid4().hex[:8]}"
    proj = {
        "id": pid,
        "ownerId": user_id,
        "name": req.name,
        "clientName": req.clientName,
        "currentVersionId": None,
    }
    _PROJECTS[pid] = proj
    return proj


@app.get("/v1/projects")
def list_projects(user_id: Annotated[str, Depends(get_current_user)]) -> list[dict[str, Any]]:
    return [p for p in _PROJECTS.values() if p["ownerId"] == user_id]


@app.get("/v1/projects/{project_id}")
def get_project(
    project_id: str,
    user_id: Annotated[str, Depends(get_current_user)],
) -> dict[str, Any]:
    return _assert_project_owner(project_id, user_id)


@app.post("/v1/projects/{project_id}/sketches")
async def upload_sketch(
    project_id: str,
    file: Annotated[UploadFile, File()],
    user_id: Annotated[str, Depends(get_current_user)],
    kind: str = "plan",
) -> dict[str, Any]:
    _assert_project_owner(project_id, user_id)
    max_bytes = 25 * 1024 * 1024
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await file.read(1024 * 1024)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise HTTPException(status_code=413, detail="File exceeds 25 MB limit")
        chunks.append(chunk)
    clean_png = _sniff_and_reencode_image(b"".join(chunks))
    sid = f"sk_{uuid.uuid4().hex[:8]}"
    _SKETCHES[sid] = {"id": sid, "projectId": project_id, "kind": kind, "bytes": clean_png}
    return {"id": sid, "projectId": project_id, "kind": kind}


@app.post("/v1/sketches/{sketch_id}/analyse")
async def analyse_sketch(
    sketch_id: str,
    user_id: Annotated[str, Depends(get_current_user)],
    units: str | None = None,
) -> dict[str, Any]:
    sk = _SKETCHES.get(sketch_id)
    if not sk:
        raise HTTPException(status_code=404, detail="Sketch not found")
    _assert_project_owner(sk["projectId"], user_id)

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
    _ANSWERED[sk["projectId"]] = set()
    await _broadcast(
        sk["projectId"],
        {"type": "analysis.completed", "modelVersionId": vid, "openQuestions": len(res.questions)},
    )

    return {
        "modelVersionId": vid,
        "model": res.draft_model.model_dump(),
        "questions": [q.model_dump() for q in res.questions],
        "aiModel": res.vlm_raw.get("model", "unknown"),
        "findings": [f.model_dump() for f in check_house_model(res.draft_model)],
    }


@app.get("/v1/models/{version_id}")
def get_model(
    version_id: str,
    user_id: Annotated[str, Depends(get_current_user)],
) -> dict[str, Any]:
    hm = _VERSIONS.get(version_id)
    if not hm:
        raise HTTPException(status_code=404, detail="Model version not found")
    _assert_project_owner(hm.projectId, user_id)
    return hm.model_dump()


@app.post("/v1/models/{version_id}/solve")
def solve_model_endpoint(
    version_id: str,
    user_id: Annotated[str, Depends(get_current_user)],
    body: HouseModel | None = None,
) -> dict[str, Any]:
    stored = _VERSIONS.get(version_id)
    if not stored:
        raise HTTPException(status_code=404, detail="Model version not found")
    _assert_project_owner(stored.projectId, user_id)
    hm = body or stored
    if hm.projectId != stored.projectId:
        raise HTTPException(status_code=403, detail="Project mismatch")
    out = solve_house_model(hm)
    new_vid = f"hm_{uuid.uuid4().hex[:8]}"
    out.model.id = new_vid
    _VERSIONS[new_vid] = out.model
    _PROJECTS[stored.projectId]["currentVersionId"] = new_vid
    qs = generate_questions(out.model, answered_kinds=_ANSWERED.get(out.model.projectId, set()))
    _QUESTIONS[stored.projectId] = qs
    return {
        "modelVersionId": new_vid,
        "model": out.model.model_dump(),
        "solveReport": out.model.meta.solveReport.model_dump() if out.model.meta and out.model.meta.solveReport else {},
        "elapsedMs": round(out.elapsed_ms, 2),
        "questions": [q.model_dump() for q in qs],
    }


@app.get("/v1/projects/{project_id}/questions")
def get_questions(
    project_id: str,
    user_id: Annotated[str, Depends(get_current_user)],
) -> list[dict[str, Any]]:
    _assert_project_owner(project_id, user_id)
    return [q.model_dump() for q in _QUESTIONS.get(project_id, [])]


@app.post("/v1/projects/{project_id}/questions/{question_id}/answer")
def answer_question(
    project_id: str,
    question_id: str,
    req: AnswerReq,
    user_id: Annotated[str, Depends(get_current_user)],
) -> dict[str, Any]:
    proj = _assert_project_owner(project_id, user_id)
    if not proj.get("currentVersionId"):
        raise HTTPException(status_code=404, detail="Model not found")
    hm = _VERSIONS[proj["currentVersionId"]]
    if req.model is not None:
        if req.model.projectId != project_id:
            raise HTTPException(status_code=403, detail="Project mismatch")
        hm = req.model
    qs = _QUESTIONS.get(project_id, [])
    target_q = next((q for q in qs if q.id == question_id), None)
    if not target_q:
        raise HTTPException(status_code=404, detail="Question not found")

    try:
        updated = apply_question_answer(hm, target_q, req.value, skip=req.skip)
    except (ValueError, TypeError, IndexError) as exc:
        raise HTTPException(status_code=422, detail=str(exc) or "Could not read that answer") from exc
    new_vid = f"hm_{uuid.uuid4().hex[:8]}"
    updated.id = new_vid
    _VERSIONS[new_vid] = updated
    proj["currentVersionId"] = new_vid
    done = _ANSWERED.setdefault(project_id, set())
    done.add(target_q.kind)
    done.update(f"{target_q.kind}:{t.split(':', 1)[-1]}" for t in target_q.targets)
    done.update(f"el:{t.split(':', 1)[-1]}" for t in target_q.targets if target_q.kind == "element_type")
    new_qs = generate_questions(updated, answered_kinds=done)
    _QUESTIONS[project_id] = new_qs
    return {
        "modelVersionId": new_vid,
        "model": updated.model_dump(),
        "questions": [q.model_dump() for q in new_qs],
    }


@app.post("/v1/models/{version_id}/check")
def check_model(
    version_id: str,
    user_id: Annotated[str, Depends(get_current_user)],
    body: HouseModel | None = None,
) -> dict[str, Any]:
    stored = _VERSIONS.get(version_id)
    if not stored:
        raise HTTPException(status_code=404, detail="Model version not found")
    _assert_project_owner(stored.projectId, user_id)
    if body is not None and body.projectId != stored.projectId:
        raise HTTPException(status_code=403, detail="Project mismatch")
    return {"findings": [f.model_dump() for f in check_house_model(body or stored)]}


@app.get("/v1/models/{version_id}/exports/dxf")
@app.post("/v1/models/{version_id}/exports/dxf")
def export_dxf(
    version_id: str,
    user_id: Annotated[str, Depends(get_current_user)],
    body: HouseModel | None = None,
) -> Response:
    stored = _VERSIONS.get(version_id)
    if not stored:
        raise HTTPException(status_code=404, detail="Model version not found")
    _assert_project_owner(stored.projectId, user_id)
    if body is not None and body.projectId != stored.projectId:
        raise HTTPException(status_code=403, detail="Project mismatch")
    hm = body or stored
    dxf_bytes = export_house_model_to_dxf(hm)
    return Response(
        content=dxf_bytes,
        media_type="application/dxf",
        headers={"Content-Disposition": f'attachment; filename="{version_id}.dxf"'},
    )
