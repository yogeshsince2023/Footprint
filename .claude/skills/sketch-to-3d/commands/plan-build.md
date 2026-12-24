---
description: Build CAD, BIM and 3D files (DXF, IFC, GLB, OBJ, PDF, XLSX) from a confirmed floor plan.
argument-hint: [image path or model name] [city for the sun]
---

Use the sketch-to-3d skill to build CAD & 3D files for: $ARGUMENTS

If the plan reading has not been confirmed in this conversation, run `/plan-read` first and wait for OK.

1. Rectangular rooms: write the short `out/<name>.spec.json` (see SKILL.md section 3, fast path) and run `sf.mjs quick` on it. Otherwise write `out/<name>.json` from the skill's template with exact dimensions in millimetres and mark assumptions `"source": "ai"`.
2. Run `node "<skill-dir>/scripts/sf.mjs" check out/<name>.json` and fix any schema errors.
3. Build the CAD/BIM/3D package into a fresh folder:

```sh
node "<skill-dir>/scripts/sf.mjs" cad out/<name>.json out/<name>-cad [--city "<city>" --lat <latitude>]
```

4. If the output says `exportError` / "CAD export did NOT run", fix it and run `sf.mjs export` before reporting; never call the package complete without `cad/`. Mention `walk.html` (first-person walk-through).
5. Report the generated files (`cad/A001-floor.dxf`, `cad/house.ifc`, `house.glb`, `cad/house.obj`, `cad/proposal.pdf`, `cad/boq.xlsx`) and any room access or size findings (only add `--services` if wiring/plumbing/HVAC was asked).
