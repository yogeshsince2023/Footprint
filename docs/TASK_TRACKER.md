# TASK_TRACKER.md

_Last updated: 2026-12-09_

Status: `[x]` done · `[~]` in progress · `[ ]` pending · `[-]` dropped (say why)
Phase details: `docs/06-IMPLEMENTATION-ROADMAP.md`

## Completed
- [x] Market & technology research (`docs/01-RESEARCH.md`)
- [x] Documentation set `docs/00`–`docs/09`, `CLAUDE.md`, root tracking files
- [x] V1 audit + V2 plan (`docs/10-V2-PLAN.md`) — 2026-12-03

- [x] Hand-sketch CV rewrite (morphology wall extraction, stub cleanup) + `test_hand_sketch.py` — 2026-12-03
- [x] Question loop fixes (answered tracking, ft-in strings, scale/room_type/levels/conflict/element answers, 422 on bad input) + `test_answer_loop.py` — 2026-12-03
- [x] Offline VLM mode (`OFFLINE_RESULT`, `aiModel` in analyse response) — 2026-12-03
- [x] Studio UI redesign: landing, analysing, Plan/Split/3D, tool rail, Questions / Inspect / Style & export, offline banner, cutaway, DXF + JSON export — 2026-12-03
- [x] Client edits sent with answers + DXF POST — 2026-12-03
- [x] `docs/11-HOW-TO-TEST-NOW.md` — 2026-12-03

- [x] Project skills: floorplan-vectorize, housemodel-3d, bim-export, blender-render (scripts tested, eval cases written) — 2026-12-08
- [x] Design-rule checker `rules.py` + 15 tests, `POST /v1/models/{id}/check`, `findings` on analyse (D19) — 2026-12-09
- [x] Inspect tab shows design checks (`page.tsx`, `Inspector.tsx`): typechecked, endpoint call verified in browser; list not yet seen with real findings — 2026-12-09
- [x] Reviewed 12 third-party repos, decision D20 — 2026-12-09
- [x] Skill `sketch-to-3d`: intake + prompt rewrite, model advice, `check_model.py`, `build_viewer.mjs` (orbit, cutaway, intro, Walk, sun slider), prompt kit, quickref (D21) — 2026-12-09
- [x] Skill made self-contained + installable: `sf.mjs`, vendored core, plugin manifest, README, example, CI matrix Win/Mac/Linux (D22) — 2026-12-09

## Ongoing
- [~] P0 Discovery: owner to answer open decisions in `PROJECT_STATUS.md`

## Pending

### Skill sketch-to-3d next
- [ ] Site features in schema + viewer: pool, driveway, patio, fence, trees, lawn zones
- [ ] Furniture with real sizes and the 20-second guided Tour
- [ ] Measured sun hours per room / pool (today: Claude estimates in words)
- [ ] Run the skill on 5+ real messy sketches and record accuracy; add `evals/` for it
- [ ] Door/window leaves and glass materials look plain in the viewer; improve

### V2 — Stage 0 Safety (see `docs/10-V2-PLAN.md` §6)
- [x] F23 Commit everything to git (local; remote push pending user repo URL)
- [x] F24 Root `CLAUDE.md` importing `@docs/CLAUDE.md`
- [x] Turn pipeline probes A/B/C into tests (all 3 passing: 3 rooms each)

### V2 — Stage 1 AI accuracy
- [x] F1 Node walls at T-junctions before polygonize; split walls
- [x] F2 Double-line pairing → centre-line + thickness
- [x] F3 Exterior/interior kind + thickness
- [~] F4 Solver T-contact constraints (walls now split at junctions)
- [x] F5 Clear→centre scale conversion
- [x] F6 Dimension-line association
- [x] F7 Opening room defaults + written size parsing
- [x] F8 Typed VLM schema, retry, escalation, current model ids, cost log
- [x] F9 Text/furniture masking (connected-component filter)
- [x] F10 Paper auto-detect (with inside/outside contrast check)
- [x] F11 Hungarian label matching
- [ ] Golden set v0 (≥ 30 real sketches) + real-VLM baseline

### V2 — Stage 2 Core loop UI
- [x] F18 Question panel (answer/skip/highlight/solve)
- [~] F19 Solver-backed edits + conflict UI (Solve button + answer loop wired; inline dim drag pending)
- [ ] Building facts wizard
- [ ] IFC export as product feature: move `.claude/skills/bim-export/scripts/housemodel_to_ifc.py` into workers, add tests + endpoint + button, join wall corners, slabs/roofs/materials
- [ ] Server photoreal render job (Node GLB export + Blender Cycles in the queue), using `.claude/skills/blender-render/scripts`
- [ ] 3D builders for schema types without geometry: Balcony, Column, Beam, Projection
- [ ] Run the skills' eval cases (`claude plugin eval .` in each skill folder) and tune descriptions
- [ ] Offline door/window detection (CV arc/gap detection) — today only the VLM finds openings
- [ ] Room-size questions: ask fewer (one per row/column of rooms instead of every room)
- [x] F20 Dispose 3D geometries on cleanup
- [ ] F22 JSON Patch history

### V2 — Stage 3 Backend
- [ ] F12 Postgres + S3 persistence
- [x] F13 Auth + ownership checks + AuthZ tests
- [x] F14 CORS from env
- [x] F15 Mock VLM only in local/test
- [x] F16 Safe uploads (stream, sniff, re-encode)
- [~] F17 WebSocket `/v1/ws` progress events (arq queue pending)
- [x] F21 Web error/progress states
- [x] F25 pytest-asyncio loop scope config

### V2 — Stages 4–6 (realism, export, sell): see `docs/10-V2-PLAN.md` §6 and §9


### P0 — Setup & discovery
- [x] Monorepo (pnpm + Turborepo, uv), pre-commit
- [x] CI: lint, type-check, unit tests (JS + Python)
- [x] `housemodel.schema.json` v1.0 + generated TS/Pydantic types
- [x] Validation rules (TS + Python, mirrored)
- [x] 10 hand-written fixture HouseModels
- [x] Docker Compose (Postgres, Redis, MinIO)
- [ ] 10 architect interviews + 3 elevation studios
- [ ] Golden set v0 (≥ 30 sketches + ground truth)

### P1 — 3D engine core
- [x] Wall junction resolution (L/T/X/angled) + tests
- [x] Wall extrusion + opening splitting
- [x] Door/window components, swing
- [x] Floors, slabs, plinth
- [x] Flat roof + parapet
- [x] Viewer page, lighting, 5+ PBR materials, picking
- [~] Incremental rebuild + perf check (< 200 ms verified on all 10 fixtures)
- [ ] Screenshot tests in CI

### P2 — 2D editor
- [x] Store + undo/redo
- [x] 2D canvas: walls, openings, labels, dims (SVG vector canvas)
- [x] Tools + snapping (90°/45°)
- [ ] Inline dimension edit (temporary)
- [x] Sketch background layer
- [x] Split view sync, locks
- [ ] E2E test

### P3 — AI analysis v1
- [x] Upload + API + pipeline orchestration
- [x] S1 preprocess
- [x] S2 CV extraction
- [x] S3 VLM call + schema
- [x] S5–S6 fusion, topology, rooms, labels
- [x] Dimension parser + ≥ 60 tests (64 tests passing)
- [x] S7–S8 association + draft scale
- [x] Review screen (split-view studio)
- [x] Golden-set eval script (`ml/sketchforge_ml/eval_golden.py`)

### P4 — Questions + solver (MVP demo)
- [x] Solver + conflict detection + tests
- [x] Solve endpoint < 300 ms
- [ ] Solver-backed dimension edits
- [x] Question engine R1–R10 + DOF check + priority
- [~] Question panel UI (status bar; full wizard pending)
- [ ] Building facts wizard
- [ ] Usability test (5 architects)

### P5 — Multi-storey, stairs, roofs
- [ ] Level tabs, ghost, copy level
- [ ] Multi-sketch registration
- [ ] Stair generator + fit check
- [ ] Sloped roofs (straight skeleton)
- [ ] Columns/beams
- [ ] Balconies, chajjas, porch, compound wall, plot, north

### P6 — Realism
- [ ] Material pipeline (CC0 → KTX2 → manifest)
- [ ] Material picker + 7 style presets
- [ ] Sun/HDRI/tone mapping/SSAO/night
- [ ] Landscape
- [ ] T2 browser path tracer
- [ ] T3 Blender worker + video
- [ ] T4 AI-enhance + consistency check
- [ ] Camera presets

### P7 — Export & share
- [ ] GLB, DAE, DXF, IFC4, PDF sheet
- [ ] Share links

### P8 — Launch
- [ ] Auth + RLS + tests
- [ ] Projects/version history UI
- [ ] Billing (Razorpay + Stripe), quotas, watermark
- [ ] Org accounts
- [ ] Observability, security review, load test, backup drill
- [ ] Onboarding, landing, legal pages

### P9 — Advanced
- [ ] A1–A15 (see roadmap)
