# PROJECT_STATUS.md

_Last updated: 2026-12-03_

## Current phase
**V2 Stage 0–3 Core Complete + hand-sketch/UI pass.** Probes A/B/C pass (3 rooms in single-line & double-line), Question Panel UI + Three.js disposal wired, API auth/CORS/upload-sanitisation/WebSocket hardened, 82 Python + 13 JS/TS tests passing.

## V2 progress (2026-12-03)
- **Project skills (2026-12-08)**: 4 Claude Code skills in `.claude/skills/` built from a GitHub survey (Raster2Seq, RoomFormer, CubiCasa5K, openPlan3D, blueprint-js, bonsai-bim-skills, blender-mcp, three.js skill packs): `floorplan-vectorize` (+ `debug_sketch.py` overlay/summary tool), `housemodel-3d`, `bim-export` (+ working IFC4 prototype `housemodel_to_ifc.py`, schema-valid on 5 fixtures), `blender-render` (+ Node GLB export and headless Cycles render, verified). IFC and photoreal render are prototypes, not product features yet.
- **Hand-sketch + UI pass (latest)**: CV wall extraction rewritten (wall-ink components + morphological H/V runs + LSD for angled walls, stub removal, collinear merge): the hand-drawn 2BHK sample now gives 4 rooms / 13 walls (was 2 / 17). Question loop fixed end to end: answers stay answered, ft-in / metric strings accepted, scale / room type / levels / conflict / element answers now change the model, bad input returns 422. Offline mode (no VLM key) no longer invents rooms. Draft flat roof added. Client edits (rename, delete, style) are sent with answers and DXF export so they survive. Studio UI redesigned ("drafting table": landing with drop zone + sample sketch, analysing screen, Plan/Split/3D, tool rail, sidebar with Questions / Inspect / Style & export, offline banner, 3D cutaway). How to run it: `docs/11-HOW-TO-TEST-NOW.md`.
- **Stage 0**: Git baseline committed (F23), root `CLAUDE.md` restored (`@docs/CLAUDE.md`, F24), pytest-asyncio loop scope fixed (F25), Probes A/B/C added.
- **Stage 1**: Noded T-junctions + wall splitting (F1), double-line pairing (F2), exterior/interior classification + `boundaryWalls` (F3), clear→centre scale (F5), dimension-line association (F6), opening room defaults (F7), typed VLM schema + retry/escalation + cost logging (F8), text filtering (F9), paper auto-detect (F10), Hungarian room matching (F11).
- **Stage 2**: Interactive `QuestionPanel` with answer/skip/solve/highlight (F18), Three.js geometry disposal (F20), error banners (F21).
- **Stage 3**: Env-restricted CORS (F14), Bearer auth + project ownership checks (F13), fail-fast VLM in non-local/test envs (F15), magic-byte sniffing + PNG re-encode EXIF strip (F16), `/v1/ws` WebSocket events (F17).

## Completed
- Market and technology research → `docs/01-RESEARCH.md`
- Full documentation set (`docs/00`–`09`) and `CLAUDE.md`
- Monorepo setup (`pnpm` + Turborepo + `uv` workspace + GitHub Actions CI + `docker-compose.yml`)
- `packages/schema`: `housemodel.schema.json` v1.0, TS & Pydantic v2 types, mirrored semantic validators
- `tests/fixtures/models/`: 10 validated HouseModel fixtures (1BHK, 2BHK, 3BHK, G+1 duplex, L-shape, angled, curved, courtyard, row house, shop+house)
- `packages/materials` & `packages/geometry`: 7 style presets, wall junction resolution (L/T/X/angled/curved), opening wall-splitting, doors/windows/chajjas, slabs/plinth, flat roofs/parapets, stairs
- `apps/web`: Next.js 15 split-view 2D/3D studio with Zustand undo/redo, lock, unit toggle (`ft-in`/`metric`), style presets, GLB export
- `workers` & `apps/api`: S1 preprocess, S2 CV geometry, S3 VLM interface (`AnthropicVisionLLM` + `MockVisionLLM`), S5–S8 fusion/topology/scale, dimension parser (64 tests), S10 SciPy least-squares solver + conflict detection + DOF null-space check, S9 question engine (R1–R10), DXF export (`ezdxf`), FastAPI `/v1` endpoints, and `ml/sketchforge_ml/eval_golden.py`

## Feature status

_2026-12-09: main entry point is now the Claude Code skill `sketch-to-3d` (D21). Web app and API are paused but kept._

_2026-12-09: design-rule checker added (backend tested; Inspect-tab UI written but unverified)._

| Feature | Status | Notes |
|---|---|---|
| Sketch upload + preprocessing | Implemented (v1) | FastAPI `/v1/projects/{id}/sketches` + S1 OpenCV |
| AI sketch analysis (walls/rooms/openings/labels) | Implemented (v1) | S2 CV + S3 VLM (`MockVisionLLM` default without key) + S5–S6 fusion |
| Draft 3D from proportions | Implemented (v1) | `packages/geometry` + `apps/web` R3F viewport |
| Question engine (dimensions + other facts) | Implemented (v1) | R1–R10 + Jacobian null-space DOF check |
| Dimension solver | Implemented (v1) | SciPy `least_squares` + leave-one-out conflict detection |
| 2D correction editor | Implemented (v1) | Split-view SVG 2D canvas + undo/redo + locks + sketch overlay |
| 3D generator from HouseModel | Implemented (v1) | Walls, openings, slabs, plinth, flat roof/parapet, stairs |
| Multi-storey, stairs, roof | Partial | Multi-level + straight stairs + flat roof done; sloped roofs/ICP next |
| Elevation sketch fusion | Not started | Phase 9 |
| Materials / realistic rendering | Partial | 7 style presets + PBR viewer done; T2 path tracer / T3 Blender / T4 AI next |
| AI photoreal render pass | Not started | Phase 6 |
| Exports (GLB, DXF, IFC, DAE) | Partial | GLB (browser) + DXF (server) done; IFC4/DAE/PDF next |
| Accounts, projects, billing | Not started | Phase 8 (PostgreSQL DDL in `apps/api/db/schema.sql`) |

## Open decisions waiting on the owner
1. Target market priority (India-first assumed).
2. Team size and budget for AI APIs / GPUs (Anthropic API key needed for live VLM vs `MockVisionLLM`).
3. Business model (SaaS subscription assumed).
4. Exterior-only v1 or interiors too (exterior + basic interior assumed).
5. Real hand-drawn sketches for `tests/golden/` (needed to measure live VLM accuracy).

## Known risks
See `docs/01-RESEARCH.md` §9.
