---
description: Generate a full CAD, BIM, 3D and BOQ package (DXF, IFC, GLB, OBJ, PDF, XLSX) from a floor plan image and brief.
argument-hint: <image or path> [requirements, household, budget and preferences]
---

Use the sketch-to-3d skill for $ARGUMENTS.

1. Read the sketch image with host vision tools. List dimensions, rooms, openings, levels, compass and guesses, and confirm scale/requirements with the user.
2. Write `out/<name>.json` (`HouseModel` in millimetres) and validate with `node "<skill-dir>/scripts/sf.mjs" check out/<name>.json`.
3. Write `out/<name>-brief.json` with room-wise interior finishes (`designs`), `services` preferences, `budget.tier` (`economy | standard | premium`), optional `vastu`, and `sketchCheck` counts/anchor.
4. Generate all CAD, BIM, 3D and BOQ files into a fresh folder:

```sh
node "<skill-dir>/scripts/sf.mjs" cad out/<name>.json out/<project> --brief-json out/<name>-brief.json --sketch "<image>" --option 1
```

5. If the user wants photorealistic Cycles stills, `.blend`, `.fbx` or `.usdc`, follow `commands/plan-blender.md`.
6. Deliver the exact paths to `cad/A001-floor.dxf` (AutoCAD), `cad/house.ifc` (Revit/BIM), `house.glb` & `cad/house.obj` (Blender/3D), `cad/proposal.pdf` (A3 sheet), and `cad/boq.xlsx` (Excel estimate), along with any check/Vastu/clash findings.
