"""Validate a HouseModel JSON and run the design-rule checks. Exit 1 on errors.

    python3 check_model.py model.json        (Windows: python check_model.py model.json)

Needs Python 3.10+ with `pydantic` and `jsonschema`; everything else is vendored next to this file.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "vendor"))

from sketchforge_schema.models import HouseModel
from sketchforge_schema.validate import validate_house_model
from sketchforge_workers.rules import check_house_model

# Missing doors describe the drawing, not a broken model: report them, do not fail the run.
ADVICE_ONLY = {"ROOM_NO_ACCESS"}


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: check_model.py <model.json>")
        return 2
    with open(sys.argv[1], encoding="utf-8") as fh:
        raw = json.load(fh)
    res = validate_house_model(raw)
    for kind, items in (("ERROR", res.errors), ("WARN", res.warnings)):
        for i in items:
            print(f"{kind} schema {i.path}: {i.message}")
    if res.errors:
        print("Fix the schema errors first; design checks need a valid model.")
        return 1
    model = HouseModel.model_validate(raw)
    findings = check_house_model(model)
    for f in findings:
        print(f"{f.severity.upper():5} {f.code} [{', '.join(f.targets)}] {f.message}")
    area = sum(abs(sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(r.polygon, r.polygon[1:] + r.polygon[:1], strict=True))) / 2 for r in model.rooms) / 1e6
    print(f"{len(model.walls)} walls, {len(model.openings)} openings, {len(model.rooms)} rooms ({area:.1f} m2 net), {len(model.levels)} level(s); {len(findings)} finding(s)")
    return 1 if any(f.severity == "error" and f.code not in ADVICE_ONLY for f in findings) else 0


if __name__ == "__main__":
    raise SystemExit(main())
