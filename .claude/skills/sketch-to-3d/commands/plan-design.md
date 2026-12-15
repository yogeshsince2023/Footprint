---
description: Create personalized room finish and furniture layout options for CAD, Blender and BOQ exports.
argument-hint: [model or image] [style, priorities, budget and constraints]
---

Use the sketch-to-3d skill for $ARGUMENTS. If the input is a drawing, read and confirm it first.

Generate up to three room-by-room design options in `out/<name>-designs.json` (each with `base`, `name`, `reason`, `furnitureColors`, `preferredSides` or `layout`, and `rooms` finishes/lighting) and run:

```sh
node "<skill-dir>/scripts/sf.mjs" cad out/<name>.json out/<name>-cad --design-json out/<name>-designs.json
```

Report the generated `interior-1..3.json`, `plan-1..3-floor-*.svg`, `house.glb`, `cad/A001-floor.dxf`, `cad/boq.xlsx`, and any clearance or design findings.
