---
description: Export scaled AutoCAD DXF, IFC4 BIM, Wavefront OBJ, A3 PDF sheets and Excel BOQ from a project folder.
argument-hint: <project-folder> <new-export-folder> [option-number]
---

Use the sketch-to-3d skill. Run from the project workspace (`uv` required):

```sh
node "<skill-dir>/scripts/sf.mjs" export out/<project> out/<exports> --option 1
```

This writes into `out/<exports>/`:
- `A001-floor.dxf` (and per-level DXFs): layered metric AutoCAD DXF (`A-WALL`, `A-GLAZ`, `A-DOOR`, `A-FURN`, `A-ROOM`, `A-DIMS`, `A-ELEC`, `A-PLUMB`, `A-HVAC`).
- `house.ifc`: IFC4 BIM model (`IfcWall`, `IfcDoor`, `IfcWindow`, `IfcSpace`, `IfcSlab`).
- `house.obj`: Wavefront OBJ 3D mesh for Blender, Rhino, Maya or 3ds Max.
- `proposal.pdf`: Scaled A3 architectural sheet + room schedule (plus Cycles room renders when `--images <render-folder>` is passed).
- `boq.xlsx`, `rooms.csv`, `services.csv`: Excel workbook and CSV schedules.

For Blender Cycles stills, `.blend`, `.fbx` and `.usdc`, follow `commands/plan-blender.md` first and pass `--images <render-folder>`.
