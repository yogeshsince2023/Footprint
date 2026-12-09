"""The ask -> answer -> rebuild loop as a user drives it, with no VLM key (offline mode)."""

import cv2
import numpy as np
from app.main import app
from fastapi.testclient import TestClient


def _three_room_png() -> bytes:
    img = np.full((600, 900, 3), 255, dtype=np.uint8)
    cv2.rectangle(img, (100, 100), (800, 500), (0, 0, 0), 4)
    cv2.line(img, (450, 100), (450, 500), (0, 0, 0), 4)
    cv2.line(img, (450, 300), (800, 300), (0, 0, 0), 4)
    return cv2.imencode(".png", img)[1].tobytes()


def _answer(client: TestClient, pid: str, questions: list[dict], kind: str, value: object) -> dict:
    q = next(q for q in questions if q["kind"] == kind)
    r = client.post(f"/v1/projects/{pid}/questions/{q['id']}/answer", json={"value": value})
    assert r.status_code == 200, r.text
    return r.json()


def test_offline_answer_loop_in_feet_and_inches():
    client = TestClient(app)
    pid = client.post("/v1/projects", json={"name": "Loop"}).json()["id"]
    sid = client.post(f"/v1/projects/{pid}/sketches", files={"file": ("p.png", _three_room_png(), "image/png")}).json()["id"]
    an = client.post(f"/v1/sketches/{sid}/analyse").json()

    assert an["aiModel"] == "mock"
    assert len(an["model"]["rooms"]) == 3
    assert all(r["type"] == "unknown" for r in an["model"]["rooms"])  # nothing invented without a VLM
    assert an["model"]["roofs"], "draft should get a flat roof"
    kinds = [q["kind"] for q in an["questions"]]
    assert kinds[0] == "scale" and kinds.count("room_type") == 3

    # Scale in feet: the whole building becomes 40' wide outside-to-outside.
    out = _answer(client, pid, an["questions"], "scale", "40'")
    xs = [p for w in out["model"]["walls"] for p in (w["start"][0], w["end"][0])]
    assert abs((max(xs) - min(xs) + 230) - 12192) < 2
    assert "scale" not in [q["kind"] for q in out["questions"]]

    out = _answer(client, pid, out["questions"], "room_type", "kitchen")
    assert sum(r["type"] == "kitchen" for r in out["model"]["rooms"]) == 1
    assert [q["kind"] for q in out["questions"]].count("room_type") == 2

    out = _answer(client, pid, out["questions"], "floor_height", "10'6\"")
    assert out["model"]["levels"][0]["floorToFloor"] == 3200  # 10'6" in whole mm
    assert "floor_height" not in [q["kind"] for q in out["questions"]]  # answered questions stay answered

    out = _answer(client, pid, out["questions"], "levels", 2)
    assert len(out["model"]["levels"]) == 2
    assert len(out["model"]["walls"]) == 2 * len(an["model"]["walls"])
    assert out["model"]["roofs"][0]["level"] == "L1"

    bad = next(q for q in out["questions"] if q["kind"] == "plinth")
    r = client.post(f"/v1/projects/{pid}/questions/{bad['id']}/answer", json={"value": "tall"})
    assert r.status_code == 422


def test_client_edits_survive_answer_and_dxf():
    client = TestClient(app)
    pid = client.post("/v1/projects", json={"name": "Edits"}).json()["id"]
    sid = client.post(f"/v1/projects/{pid}/sketches", files={"file": ("p.png", _three_room_png(), "image/png")}).json()["id"]
    an = client.post(f"/v1/sketches/{sid}/analyse").json()

    edited = an["model"]
    edited["rooms"][0]["name"] = "Studio"
    edited["style"] = {"preset": "minimal_white"}
    q = next(q for q in an["questions"] if q["kind"] == "floor_height")
    r = client.post(f"/v1/projects/{pid}/questions/{q['id']}/answer", json={"value": "3m", "model": edited})
    assert r.status_code == 200, r.text
    out = r.json()["model"]
    assert out["rooms"][0]["name"] == "Studio" and out["style"]["preset"] == "minimal_white"

    dxf = client.post(f"/v1/models/{an['modelVersionId']}/exports/dxf", json=edited)
    assert dxf.status_code == 200 and b"WALLS" in dxf.content

    edited["projectId"] = "prj_other"
    bad = client.post(f"/v1/projects/{pid}/questions/{q['id']}/answer", json={"value": "3m", "model": edited})
    assert bad.status_code in (403, 404)


def test_check_endpoint_and_analyse_findings():
    client = TestClient(app)
    pid = client.post("/v1/projects", json={"name": "Check"}).json()["id"]
    sid = client.post(f"/v1/projects/{pid}/sketches", files={"file": ("p.png", _three_room_png(), "image/png")}).json()["id"]
    an = client.post(f"/v1/sketches/{sid}/analyse").json()
    assert isinstance(an["findings"], list)

    r = client.post(f"/v1/models/{an['modelVersionId']}/check", json=an["model"])
    assert r.status_code == 200
    assert r.json()["findings"] == an["findings"]

    other = {**an["model"], "projectId": "prj_other"}
    assert client.post(f"/v1/models/{an['modelVersionId']}/check", json=other).status_code == 403
