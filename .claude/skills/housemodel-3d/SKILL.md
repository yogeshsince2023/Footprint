---
name: housemodel-3d
description: Build and change SketchForge's 3D house from the HouseModel JSON with three.js and React Three Fiber - walls with junctions, door/window cut-outs, slabs, roofs, stairs, materials, lighting, camera fit, cutaway, picking, GLB export, performance. Use this whenever work touches packages/geometry, packages/materials, apps/web Viewport3D or Plan2DCanvas, when adding a new element type (balcony, column, sloped roof…) to the schema, or when the 3D view is blank, slow, mis-scaled, flipped, leaking memory or "doesn't look realistic", even if the user just says "the 3D looks wrong".
---

# HouseModel → 3D (three.js / R3F)

The HouseModel JSON is the only truth (rule 1 in `docs/CLAUDE.md`). Meshes are derived from it and thrown away; never edit geometry in the scene and never store anything only in three.js objects.

## Where things live

| Concern | File |
|---|---|
| Schema (JSON Schema, TS, Pydantic) | `packages/schema/housemodel.schema.json`, `packages/schema/src/types.ts`, `packages/schema/sketchforge_schema/models.py` |
| Scene entry | `packages/geometry/src/buildScene.ts` → per level: `slabs.ts`, `walls.ts`, `openings.ts`, `roofs.ts`; plus `stairs.ts` |
| Materials + style presets | `packages/materials/src/index.ts`, `packages/materials/manifest.json`, `packages/geometry/src/materialsCache.ts` |
| Viewer | `apps/web/src/components/Viewport3D.tsx` (R3F canvas, lights, `Bounds` fit, cutaway, picking) |
| 2D plan | `apps/web/src/components/Plan2DCanvas.tsx` (SVG, plan Y flipped) |
| Tests | `packages/geometry/tests/geometry.test.ts`, fixtures in `tests/fixtures/models/` (10 houses) |

## Conventions that cause most bugs

- **Units**: model is millimetres; `buildScene` sets `root.scale = 0.001`, so the scene is in metres. Do not convert again inside builders, and do not put mm into camera, light or shadow-camera values.
- **Axes**: plan `(x, y)` maps to three.js `(x, -z)`; height is `+y`. A house that appears mirrored means someone used `+y → +z`.
- **Picking**: every mesh carries `userData = { elementId, elementType, levelId }`. Selection, cutaway (`roof`, `parapet`, `slab`) and future per-element tools depend on it, so any new mesh must set it.
- **Memory**: the viewer rebuilds the scene when `model` changes and disposes geometries in an effect cleanup. Materials are shared through `materialsCache` and must not be disposed per rebuild.
- **No network assets at render time**: `<Environment preset=…>` downloads an HDRI and suspends the canvas; if the download fails the viewport stays blank. Use local `Lightformer`s (as now) or bundle an HDRI under `apps/web/public/`.
- **Camera**: `Bounds` refits only when `fitKey` changes (wall count, level count, first wall start), so style edits do not jump the camera. Keep that behaviour when changing the viewer.

## Adding a new element type (checklist)

Check first: `Balcony`, `Column`, `Beam` and `Projection` already exist in the schema but have no 3D builder yet (only slabs, walls, openings, roofs and stairs do). For those, skip step 1 and 2.

1. Schema: add it to `housemodel.schema.json`, the TS type and the Pydantic model, with `source`, `confidence`, `locked`. Keep `extra="forbid"`; a field that exists in one place only fails validation.
2. Semantic validation in both `packages/schema/src/validate.ts` and `sketchforge_schema` (they are mirrored).
3. Builder in `packages/geometry/src/<thing>.ts`, called from `buildScene` per level, setting `userData`.
4. Fixture: add the element to at least one model in `tests/fixtures/models/` and a geometry test (vertex count > 0, bounding box where expected).
5. 2D: draw it in `Plan2DCanvas` (same colours and selection behaviour).
6. Exports: DXF (`workers/sketchforge_workers/dxf_export.py`) and, if present, IFC (see the `bim-export` skill).
7. Run `pnpm typecheck`, `pnpm test`, `uv run pytest -q`, then look at it in the browser.

## Realism ladder (decision D8)

1. **Real-time PBR** in the browser: correct material physical values from the manifest, one shadowed sun, soft contact shadows, environment light. Cheap wins first: per-material roughness, wall texture scale from `tileSizeMm`, chajjas and parapets casting shadows.
2. **Progressive path tracing** in the browser (three-gpu-pathtracer) for stills.
3. **Server Blender Cycles** for 4K stills and walkthrough video: export GLB, render headless (see the `blender-render` skill).
4. Optional AI enhancement conditioned on depth/edges from our own render, so geometry cannot drift.

## Checking your change

- `pnpm --filter @sketchforge/geometry test` and `pnpm typecheck`.
- Open the studio, load **Open a finished model** (demo 1BHK, no server) and a sample sketch; orbit, toggle Cutaway, click elements, export GLB and re-open it in a viewer.
- Do not run `next build` into `.next` while a dev server is running; set `NEXT_DIST_DIR` (see `docs/11-HOW-TO-TEST-NOW.md`).

See `references/prior-art.md` for open-source floor-plan editors and three.js skill packs worth borrowing ideas from.
