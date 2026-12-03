import cv2
import numpy as np
from app.main import app
from fastapi.testclient import TestClient


def _make_plan_png() -> bytes:
    img = np.full((500, 700, 3), 255, dtype=np.uint8)
    cv2.rectangle(img, (60, 60), (640, 440), (0, 0, 0), 4)
    ok, buf = cv2.imencode(".png", img)
    assert ok
    return buf.tobytes()


def test_end_to_end_api_flow():
    client = TestClient(app)
    assert client.get("/v1/health").status_code == 200

    p = client.post("/v1/projects", json={"name": "Demo Villa"}).json()
    pid = p["id"]

    sk = client.post(
        f"/v1/projects/{pid}/sketches",
        files={"file": ("plan.png", _make_plan_png(), "image/png")},
    ).json()
    sid = sk["id"]

    an = client.post(f"/v1/sketches/{sid}/analyse").json()
    vid = an["modelVersionId"]
    assert len(an["model"]["walls"]) >= 4
    assert len(an["questions"]) > 0

    solved = client.post(f"/v1/models/{vid}/solve").json()
    assert solved["elapsedMs"] < 500
    svid = solved["modelVersionId"]

    dxf = client.get(f"/v1/models/{svid}/exports/dxf")
    assert dxf.status_code == 200
    assert b"WALLS" in dxf.content


def test_authz_cross_user_isolation():
    client = TestClient(app)
    p = client.post("/v1/projects", json={"name": "User A"}, headers={"X-Dev-User": "user-a"}).json()
    pid = p["id"]

    r = client.get(f"/v1/projects/{pid}", headers={"X-Dev-User": "user-b"})
    assert r.status_code == 403


def test_upload_rejects_non_image():
    client = TestClient(app)
    p = client.post("/v1/projects", json={"name": "Fuzz"}).json()
    pid = p["id"]

    r = client.post(
        f"/v1/projects/{pid}/sketches",
        files={"file": ("evil.exe", b"MZ\x90\x00not_an_image", "application/octet-stream")},
    )
    assert r.status_code == 400
