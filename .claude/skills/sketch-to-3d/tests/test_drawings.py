"""Optional local drawing tests. Install ezdxf, reportlab and pymupdf for the file checks."""

import csv
import hashlib
import json
import subprocess
import sys
from pathlib import Path

import pytest

ezdxf = pytest.importorskip("ezdxf")
fitz = pytest.importorskip("pymupdf")
pytest.importorskip("reportlab")
SKILL = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SKILL / "scripts"))
import drawings


def test_metric_drawing_set(tmp_path):
    model_path = SKILL / "assets/templates/two-storey.json"
    data = json.loads(model_path.read_bytes())
    (tmp_path / "model.json").write_bytes(model_path.read_bytes())
    (tmp_path / "brief.json").write_text("{}")
    subprocess.run(
        [
            "node",
            SKILL / "scripts/sf.mjs",
            "build",
            model_path,
            tmp_path / "viewer.html",
            "--package-dir",
            tmp_path,
        ],
        check=True,
    )
    folder = tmp_path / "sheets"
    drawings.export(tmp_path, folder, 2)
    with fitz.open(folder / "proposal.pdf") as pdf:
        assert len(pdf) == 2
        for i, page in enumerate(pdf, 1):
            assert page.rect.width * 25.4 / 72 == pytest.approx(420, abs=0.01)
            assert page.rect.height * 25.4 / 72 == pytest.approx(297, abs=0.01)
            assert "Minimal white" in page.get_text()
            d = ezdxf.readfile(folder / f"A{i:03}-floor.dxf")
            assert d.units == ezdxf.units.MM
            assert not d.audit().has_errors
            dims = [e.get_measurement() for e in d.modelspace().query("DIMENSION")]
            assert dims == pytest.approx([8000, 7000])
            assert len(d.modelspace().query('LWPOLYLINE[layer=="A-FURN"]')) > 0
    with (folder / "rooms.csv").open(encoding="utf-8-sig") as f:
        assert len(list(csv.DictReader(f))) == len(data["rooms"])
    assert (folder / "house.obj").exists() and "o wall_" in (folder / "house.obj").read_text(encoding="utf8")
    assert (folder / "boq.xlsx").exists() and (folder / "boq.xlsx").stat().st_size > 500
    ifc_text = (folder / "house.ifc").read_text(encoding="utf8")
    assert "FILE_SCHEMA(('IFC4'))" in ifc_text and "IFCWALL(" in ifc_text and "IFCSPACE(" in ifc_text
    with pytest.raises(FileExistsError):
        drawings.export(tmp_path, folder, 2)
    with pytest.raises(ValueError, match="metadata"):
        drawings.export(tmp_path, tmp_path / "invalid", 1, folder)
    from PIL import Image

    (tmp_path / "pitch.html").write_text("<html><body></body></html>")
    Image.new("RGB", (10, 10), "tan").save(folder / "room-1.png")
    (folder / "views.json").write_text(json.dumps({"room-1.png": "Study </script>"}))
    (folder / "interior.sha256").write_text(
        hashlib.sha256((tmp_path / "interior-2.json").read_bytes()).hexdigest()
    )
    combined = tmp_path / "combined"
    drawings.export(tmp_path, combined, 2, folder)
    with fitz.open(combined / "proposal.pdf") as pdf:
        assert len(pdf) == 3 and len(pdf[2].get_images()) == 1
    html = (combined / "present.html").read_text(encoding="utf8")
    assert "data:image/png;base64," in html and "Study </script>" not in html
    with pytest.raises(ValueError, match="metadata"):
        drawings.export(tmp_path, tmp_path / "other-option", 1, folder)


def test_shapes_and_opening_offsets():
    assert (
        drawings.area(
            [(0, 0), (2000, 0), (2000, 1000), (1000, 1000), (1000, 2000), (0, 2000)]
        )
        == 3
    )
    wall = {"start": [0, 0], "end": [3000, 4000], "id": "a"}
    model = {
        "openings": [
            {
                "wall": "a",
                "kind": "door",
                "offsetMode": "ratio",
                "offset": 0.2,
                "width": 900,
            }
        ]
    }
    assert drawings.openings(wall, model) == [(1000, 1900, "door")]
