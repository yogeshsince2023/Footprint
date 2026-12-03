# PROJECT_STATUS.md

_Last updated: 2026-12-03_

## Current phase
**Phase 1–4 MVP Foundation Built.** Core schema, 10 fixtures, 3D geometry engine, 2D/3D web studio, FastAPI backend, AI pipeline (S1–S10), question engine, and DXF/GLB export implemented and tested.

## V1 audit (2026-12-03) → `docs/10-V2-PLAN.md`
- Foundation solid: 90/90 tests, typecheck + lint clean, geometry ~91 ms/fixture.
- **AI pipeline fails on real layouts**: 3-room sketch → 1 room (T-junctions not noded, F1); double-line → 14 walls / 1 room (F2).
- Backend is a prototype (in-memory, no auth, open CORS, silent mock VLM). Web has no question/answer UI.
- **Nothing committed to git** (F23). Root `CLAUDE.md` missing, so rules don't auto-load (F24).
- Market readiness ≈ 20%; V2 plan estimates 14–18 weeks to paid public beta.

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
