"""Offline tests of the same commands an image-capable host runs."""

import json
import subprocess
from pathlib import Path

SKILL = Path(__file__).resolve().parents[1]
VILLA = SKILL.parents[2] / "examples" / "villa-3bhk"


def test_sketch_review_and_revision(tmp_path):
    original = VILLA / "model.json"
    image = VILLA / "sketch.png"
    brief = tmp_path / "brief.json"
    reply = tmp_path / "feedback.json"
    cli = ["node", str(SKILL / "scripts/sf.mjs")]
    source = json.loads((VILLA / "pitch-brief.json").read_bytes())
    source["sketchCheck"] = {
        "rooms": 12,
        "levels": 1,
        "anchor": {"wall": "w_top", "mm": 16000},
    }
    brief.write_text(json.dumps(source), encoding="utf8")

    def review(*extra, error=None):
        run = subprocess.run(
            [*cli, "review", original, image, brief, *extra],
            check=False,
            capture_output=True,
            text=True,
            encoding="utf8",
        )
        if error:
            assert run.returncode and error in run.stderr, run.stderr
            return None
        assert run.returncode == 0, run.stderr
        return json.loads(run.stdout)

    report = review()
    assert report["counts"] == {"rooms": 13, "openings": 23, "levels": 1}
    assert {"ROOM_NO_ACCESS", "SCALE", "COUNT", "NORTH", "LABEL"} <= {
        i["code"] for i in report["issues"]
    }
    assert report["uncertain"]
    note = {"room": "r_liv", "option": 1, "text": "Move sofa 100 mm"}
    change = {
        "option": 1,
        "layout": [
            {
                "room": "r_liv",
                "kind": "sofa",
                "side": "E",
                "rect": [6900, 4950, 7770, 6950],
            }
        ],
    }
    data = {
        "revision": report["revision"],
        "preferred": 1,
        "notes": [note],
        "edits": [change],
    }
    reply.write_text(json.dumps(data))
    checked = review(reply)
    assert checked["clientFeedback"]["edits"] == [change]
    assert checked["clientFeedback"]["notes"] == [note]
    note["room"] = "unknown"
    reply.write_text(json.dumps(data))
    review(reply, error="Invalid review")
    note["room"] = "r_liv"
    change["layout"][0]["rect"] = [-5, -5, 300, 300]
    reply.write_text(json.dumps(data))
    bad = subprocess.run(
        [*cli, "review", original, image, brief, reply],
        check=False,
        capture_output=True,
    )
    assert bad.returncode != 0
    source["sketchCheck"]["rooms"] = 13
    source["sketchCheck"]["anchor"]["mm"] = 13493
    brief.write_text(json.dumps(source), encoding="utf8")
    review(reply, error="Revision mismatch")
    assert not {"SCALE", "COUNT"} & {i["code"] for i in review()["issues"]}
