"""Validate a HouseModel JSON and run the design-rule checks. Exit 1 on errors.

    python3 check_model.py model.json [--vastu [--strict] [--entrance E] [--json]]
    (Windows: python check_model.py ...)

--vastu adds the Vastu-friendly placement report (traditional guidelines, advice only).

Needs Python 3.10+ with `pydantic` and `jsonschema`; everything else is vendored next to this file.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "vendor"))

from sketchforge_schema.models import HouseModel
from sketchforge_schema.validate import validate_house_model
from sketchforge_workers.rules import check_house_model
from sketchforge_workers.vastu import vastu_report

# Missing doors describe the drawing, not a broken model: report them, do not fail the run.
ADVICE_ONLY = {"ROOM_NO_ACCESS"}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", type=Path)
    parser.add_argument("--vastu", action="store_true")
    parser.add_argument("--strict", action="store_true")
    parser.add_argument(
        "--entrance", type=str.upper, choices=["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
    )
    parser.add_argument("--json", action="store_true")
    parser.add_argument("--report", type=Path, help="Write the Vastu JSON directly as UTF-8")
    parser.add_argument(
        "--variant", type=Path, help="Save an optional room-use alternative separately"
    )
    args = parser.parse_args()
    if args.variant and (
        not args.vastu
        or args.variant.exists()
        or (args.report and args.variant.resolve() == args.report.resolve())
    ):
        parser.error("--variant needs --vastu and a new, separate output path")
    if not args.vastu and (args.strict or args.entrance or args.json or args.report):
        parser.error("Vastu options require --vastu")
    if args.report and args.report.resolve() == args.model.resolve():
        parser.error("Choose a separate report file to preserve the model")
    with args.model.open(encoding="utf-8") as fh:
        raw = json.load(fh)
    res = validate_house_model(raw)
    for kind, items in (("ERROR", res.errors), ("WARN", res.warnings)):
        for i in items:
            print(
                f"{kind} schema {i.code} {i.element_id or ''}: {i.message}", file=sys.stderr if args.json else sys.stdout
            )
    if res.errors:
        print("Fix the schema errors first; design checks need a valid model.")
        return 1
    model = HouseModel.model_validate(raw)
    if args.vastu:
        rep = vastu_report(model, strict=args.strict, entrance=args.entrance)
        if args.variant:
            from variant import alternative

            try:
                proposal = alternative(raw, model, vastu_report, check_house_model)
            except ValueError as error:
                parser.error(str(error))
            if proposal:
                data, (a, b) = proposal
                with args.variant.open("x", encoding="utf8") as out:
                    json.dump(data, out, indent=2)
                rep.notes.append(
                    f"Separate concept swaps {a} and {b}. Review services, door access and fit with an architect before adopting it."
                )
            else:
                rep.notes.append("No eligible single swap improved this layout.")
        if args.report:
            args.report.write_text(rep.model_dump_json(indent=2), encoding="utf-8")
            if not args.json:
                return 0
        if args.json:
            print(rep.model_dump_json(indent=2))
            return 0
        print(
            f"VASTU (north {rep.north_angle:.0f} deg, {'known' if rep.north_known else 'ASSUMED'}; entrance faces {rep.entrance_facing or '?'}: {rep.entrance_verdict})"
        )
        for r in rep.rooms:
            print(
                f"  {r.verdict.upper():7} {r.name} ({r.type}) in {r.zone}"
                + (f": {r.advice}" if r.advice else "")
            )
        for t in rep.suggestions + rep.notes:
            print(f"  note: {t}")
        return 0
    findings = check_house_model(model)
    for f in findings:
        print(f"{f.severity.upper():5} {f.code} [{', '.join(f.targets)}] {f.message}")
    area = (
        sum(
            abs(
                sum(
                    p[0] * q[1] - q[0] * p[1]
                    for p, q in zip(r.polygon, r.polygon[1:] + r.polygon[:1], strict=True)
                )
            )
            / 2
            for r in model.rooms
        )
        / 1e6
    )
    print(
        f"{len(model.walls)} walls, {len(model.openings)} openings, {len(model.rooms)} rooms ({area:.1f} m2 net), {len(model.levels)} level(s); {len(findings)} finding(s)"
    )
    return 1 if any(f.severity == "error" and f.code not in ADVICE_ONLY for f in findings) else 0


if __name__ == "__main__":
    raise SystemExit(main())
