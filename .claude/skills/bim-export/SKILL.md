---
name: bim-export
description: Export SketchForge's HouseModel to CAD and BIM formats - IFC4 (IfcOpenShell - storeys, walls with real opening voids, doors, windows, spaces), DXF (ezdxf layers), GLB - and check the files are valid. Use this whenever the user mentions IFC, BIM, Revit, ArchiCAD, Bonsai/BlenderBIM, AutoCAD, DXF, DWG, "export to CAD", handing the model to an engineer or contractor, or when an exported file opens wrong (missing holes, shifted walls, wrong units, wrong storey), even if they never say "IFC".
---

# HouseModel → IFC / DXF / GLB

Architects judge us by whether the file opens correctly in *their* tool. Exports are always generated from the HouseModel (rule 1), never edited by hand, and always in millimetres.

## What exists

| Format | Where | Status |
|---|---|---|
| GLB | browser, `GLTFExporter` on `buildScene(model)` (`apps/web/src/app/page.tsx`) | product |
| DXF | `workers/sketchforge_workers/dxf_export.py` (ezdxf, R2010, mm, layers WALLS / DOORS / WINDOWS / TEXT / DIMS, levels side by side 25 m apart); API `GET`/`POST /v1/models/{id}/exports/dxf` | product |
| IFC4 | `scripts/housemodel_to_ifc.py` in this skill | prototype, tested on 5 fixtures |

Decision D9 (`docs/ARCHITECTURE.md`): IFC via IfcOpenShell (LGPL) on the server. IfcOpenShell is not a project dependency yet, so run the prototype in a throwaway env:

```
uv run --no-project --with ifcopenshell --with numpy python .claude/skills/bim-export/scripts/housemodel_to_ifc.py tests/fixtures/models/04-g1-duplex.json out.ifc
uv run --no-project --with ifcopenshell --with numpy python .claude/skills/bim-export/scripts/check_ifc.py out.ifc
```

If uv says it cannot lock its cache, set `UV_CACHE_DIR` to a writable temp folder.

## IFC rules that matter (learned from the Bonsai/IfcOpenShell community)

- **Real IFC entities, not just meshes.** An `IfcWall` with an `IfcOpeningElement` void (`feature.add_feature`) and an `IfcDoor`/`IfcWindow` filling it (`feature.add_filling`). A mesh with a hole cut in it is not a door to Revit or ArchiCAD; the void + filling relationship is what lets them schedule doors and move them.
- **Spatial tree**: `IfcProject → IfcSite → IfcBuilding → IfcBuildingStorey` (one per `Level`, `Elevation` = level elevation) with elements contained in their storey and `IfcSpace` per room aggregated under it. Room `type` goes to `LongName` so schedules show "kitchen" and "bedroom".
- **Units**: `unit.assign_unit` sets millimetres. The geometry API takes SI metres and converts, so pass `mm * 0.001` to geometry functions but write mm to attributes like `OverallWidth` and `Elevation`.
- **Centre-lines**: HouseModel walls are centre-lines; `add_wall_representation` extrudes from local Y = 0 to +thickness, so place the wall `-thickness/2` across its direction (the script's `placement(..., across_mm=...)`). Getting this wrong shifts every wall by half its thickness.
- **Voids slightly thicker than the wall** (+20 mm) so they cut cleanly through both faces.
- **Validate every change**: `check_ifc.py` must report `schema issues: 0`, walls with openings must have more than 12 faces (holes cut), and world bounding boxes must match the model in metres.

## Next steps to make IFC a product feature

1. Move the script into `workers/sketchforge_workers/ifc_export.py`, add `ifcopenshell` to `workers/pyproject.toml`, and log the dependency in `docs/ARCHITECTURE.md` (section 5).
2. Tests: export every fixture in `tests/fixtures/models/`, assert 0 schema issues, counts of walls / voids / doors / windows / spaces equal the model, and storey elevations.
3. Join walls at corners (`IfcRelConnectsPathElements`, or extend wall ends by half the connecting wall's thickness as `packages/geometry/src/walls.ts` does).
4. Add slabs (`IfcSlab` from `slabs`), roofs (`IfcRoof` + `IfcSlab` ROOF), stairs, and material layer sets (`IfcMaterialLayerSet` 230 / 115 mm brick + plaster) from the style preset.
5. API endpoint `POST /v1/models/{id}/exports/ifc` like DXF, and an "IFC" button in Style & export.
6. Open the result in a real viewer (Bonsai in Blender, or an online IFC viewer) before calling it done.

## DXF notes

- Units are set (`doc.units = MM`); architects open DXF in AutoCAD, BricsCAD or LibreCAD and expect real-size mm.
- Keep layer names stable: people build their own layer filters on them.
- Multi-level models are laid out side by side; label each level with its name on the TEXT layer if you change that layout.

See `references/prior-art.md` for the BIM skill packs and MCP servers this skill drew on.
