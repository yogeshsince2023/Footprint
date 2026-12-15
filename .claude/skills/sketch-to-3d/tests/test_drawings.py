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
    pkg = tmp_path / "pkg"
    subprocess.run(
        [
            "node",
            SKILL / "scripts/sf.mjs",
            "cad",
            model_path,
            pkg,
            "--no-export",
        ],
        check=True,
    )
    assert not (pkg / "services.json").exists()
    folder = tmp_path / "sheets"
    drawings.export(pkg, folder, 2)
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
            for layer in ("A-ELEC", "A-PLUMB", "A-HVAC"):
                assert layer not in d.layers
    with (folder / "rooms.csv").open(encoding="utf-8-sig") as f:
        assert len(list(csv.DictReader(f))) == len(data["rooms"])
    assert not (folder / "services.csv").exists()

    pkg_svc = tmp_path / "pkg-svc"
    subprocess.run(
        ["node", SKILL / "scripts/sf.mjs", "cad", model_path, pkg_svc, "--services", "--no-export"],
        check=True,
    )
    assert (pkg_svc / "services.json").exists()
    svc_folder = tmp_path / "sheets-svc"
    drawings.export(pkg_svc, svc_folder, 2)
    d_svc = ezdxf.readfile(svc_folder / "A001-floor.dxf")
    for layer in ("A-ELEC", "A-PLUMB", "A-HVAC"):
        assert layer in d_svc.layers
    assert (svc_folder / "services.csv").exists()
    assert (folder / "house.obj").exists() and "o wall_" in (folder / "house.obj").read_text(encoding="utf8")
    assert (folder / "boq.xlsx").exists() and (folder / "boq.xlsx").stat().st_size > 500
    ifc_text = (folder / "house.ifc").read_text(encoding="utf8")
    assert "FILE_SCHEMA(('IFC4'))" in ifc_text and "IFCWALL(" in ifc_text and "IFCSPACE(" in ifc_text
    with pytest.raises(FileExistsError):
        drawings.export(pkg, folder, 2)
    with pytest.raises(ValueError, match="metadata"):
        drawings.export(pkg, tmp_path / "invalid", 1, folder)
    from PIL import Image

    Image.new("RGB", (10, 10), "tan").save(folder / "room-1.png")
    (folder / "views.json").write_text(json.dumps({"room-1.png": "Study view"}))
    (folder / "interior.sha256").write_text(
        hashlib.sha256((pkg / "interior-2.json").read_bytes()).hexdigest()
    )
    combined = tmp_path / "combined"
    drawings.export(pkg, combined, 2, folder)
    with fitz.open(combined / "proposal.pdf") as pdf:
        assert len(pdf) == 3 and len(pdf[2].get_images()) == 1
    assert not (combined / "present.html").exists()
    with pytest.raises(ValueError, match="metadata"):
        drawings.export(pkg, tmp_path / "other-option", 1, folder)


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
