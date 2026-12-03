# 06 — Implementation Roadmap (step by step, beginning to advanced)

> Durations assume a small team (1 full-stack/3D dev, 1 Python/AI dev, part-time designer). Solo builder: multiply by ~1.8. These are estimates, not commitments.
> Rule: each phase ends with its **"Done when"** checks passing and `PROJECT_STATUS.md`, `TASK_TRACKER.md`, `TEST_REPORT.md` updated (see `CLAUDE.md`).

## Why this order
The riskiest unknown is *"can we read hand sketches well enough?"* — but we can't judge that without a model format, a 3D view and a correction UI. So we build the **target first** (schema → 3D → editor), then plug AI into it. Every phase leaves something usable.

```
P0 Setup+Discovery ─▶ P1 Schema+3D ─▶ P2 2D Editor ─▶ P3 AI Analysis ─▶ P4 Dimensions+Questions+Solver
     ─▶ P5 Multi-storey/Roof/Stairs ─▶ P6 Realism ─▶ P7 Export/Share ─▶ P8 Accounts/Billing/Launch ─▶ P9 Advanced
```

| Phase | Weeks (est.) | Milestone |
|---|---|---|
| P0 | 2 | Repo, CI, golden set started, interviews done |
| P1 | 3 | Hand-written HouseModel JSON shows as 3D in browser |
| P2 | 3 | Edit plan in 2D, see 3D update |
| P3 | 4 | Upload sketch → draft model |
| P4 | 4 | Questions + solver → dimension-correct model (**MVP demo**) |
| P5 | 3 | G+2 house with stairs and roof |
| P6 | 4 | Realistic renders (path trace, Blender, AI-enhanced) |
| P7 | 3 | GLB/DAE/DXF/IFC/PDF + share links |
| P8 | 3 | Auth, projects, billing, deploy → **public beta** |
| P9 | ongoing | Advanced features |

≈ **29 weeks to public beta** for the small team.

---

## P0 — Setup & discovery (week 1–2)

**Steps**
1. Create monorepo (layout in `ARCHITECTURE.md` §2). Tools: pnpm workspaces + Turborepo for JS; `uv` for Python; pre-commit (ruff, eslint, prettier).
2. CI (GitHub Actions): lint, type-check, unit tests for JS and Python on every PR.
3. `packages/schema`: write `housemodel.schema.json` v1.0 (from `05` §1); generate TS types (`json-schema-to-typescript`) and Pydantic models (`datamodel-code-generator`); add `validate.ts` + `validate.py` with rules from `05` §1.4.
4. Write **10 fixture HouseModels by hand** (1BHK, 2BHK, 3BHK, G+1 duplex, L-shape, angled wall, curved wall, courtyard, row house, shop+house) in `tests/fixtures/models/`.
5. Discovery (parallel, non-dev): architect interviews, collect sketches, build golden set v0 (≥ 30 sketches with ground-truth JSON). See `07` §2.
6. Docker Compose for local dev: Postgres (Supabase local), Redis, MinIO.

**Done when**: CI green; fixtures validate against schema in both TS and Python; golden set v0 exists with ≥ 30 items.

---

## P1 — 3D engine core (week 3–5)

**Steps**
1. `packages/geometry`: wall graph → junction-resolved outlines (L/T/X/angled) → extrusion. Unit tests per junction type.
2. Openings by wall splitting (below sill / above lintel / between). Door and window components (frame, shutter, glass). Door swing.
3. Floors (room polygons), slab per level from outline, plinth.
4. Flat roof + parapet.
5. `apps/web`: Next.js app with a `/viewer/[fixture]` page; R3F canvas, orbit controls, environment HDRI, sun with shadows, basic PBR materials (5 materials).
6. Picking: click → element id shown in a side panel.
7. Incremental rebuild with dirty flags; performance check on the biggest fixture.

**Done when**: all 10 fixtures render correctly (visual review + snapshot tests); full rebuild < 200 ms; single-wall rebuild < 16 ms; Playwright screenshot tests in CI.

---

## P2 — 2D plan editor (week 6–8)

**Steps**
1. Zustand store holding the HouseModel + undo/redo stack of JSON Patches.
2. 2D canvas (react-konva): draw walls (centre-line + thickness), openings, room labels, dimensions in ft-in/mm.
3. Tools: select, wall draw (with 90°/45° snapping, endpoint/midpoint/extension snapping), split, merge, delete; opening place/drag/resize/type switch; room rename/type.
4. Inline dimension editing (temporary: moves the selected wall directly; replaced by solver in P4).
5. Background image layer (for sketch overlay later) with opacity slider.
6. Split view 2D | 3D, synchronized selection and hover.
7. Lock toggle per element.
8. Keyboard shortcuts.

**Done when**: a user can draw a 2BHK from scratch in < 10 min; every edit is undoable; locked elements can't be modified by tools; E2E test drawing a room and adding a door passes.

---

## P3 — AI analysis v1 (week 9–12)

**Steps**
1. Upload API + storage; `sketches` and `analyses` tables; arq workers; WebSocket progress.
2. **S1 Preprocess** (`03` §2) with a debug page showing each step's image.
3. **S2 CV extraction** (`03` §3) with a debug overlay of segments/junctions/arcs.
4. **S3 VLM call** with grid overlay + JSON schema (`03` §4); provider interface; cost logging.
5. **S5–S6 Fusion + topology + rooms + labels** (`03` §6.1–6.2).
6. **Dimension parser** (`03` §6.3) with ≥ 60 unit tests (formats from real sketches).
7. **S7–S8 Dimension association + draft scale**.
8. Review screen (S4 in `02` §5): sketch overlay with confidence colours, "next issue" navigator, 3D draft.
9. **Golden-set eval script** (`ml/eval/run_golden.py`) → metrics into `TEST_REPORT.md`.

**Done when**: golden set v0 measured; wall F1@loose ≥ 0.80 and room label accuracy ≥ 0.80 (first targets; v1 targets in `TEST_REPORT.md`); draft p90 ≤ 60 s; cost per analysis logged and ≤ $0.30.

---

## P4 — Questions, solver, dimension-correct model (week 13–16) → **MVP demo**

**Steps**
1. **Solver** (`03` §8) in `workers/solver/`: graph → variables → residuals → `least_squares`; conflict detection; unit tests with hand-made graphs (rectangle, L-shape, row of rooms, corridor derived from overall).
2. `/models/{id}/solve` inline endpoint (< 300 ms for 60 walls).
3. Replace P2's direct dimension edit with solver-backed edits.
4. **Question engine** rules R1–R10 (`03` §7.3); DOF/null-space check (`03` §7.4); priority (`03` §7.5).
5. Question panel UI: cards, "why", default, skip, highlight targets in 2D/3D, batch card for confirm-dimensions.
6. Building facts wizard (S5 in `02`): levels, heights, plinth, openings, roof (flat only now), style (3 presets).
7. Re-plan questions after each answer; obsolete questions disappear.
8. Usability test with 5 architects on their own sketches; measure time-to-correct.

**Done when**: on golden set, after answering with ground truth, ≥ 95% walls within 20 mm; median questions per sketch ≤ 10; usability median time-to-correct ≤ 5 min (target 3 by V1).

---

## P5 — Multi-storey, stairs, roofs, structure (week 17–19)

**Steps**
1. Level tabs in editor; ghost of level below; copy level.
2. Multi-sketch projects: analyse each level plan; register to level below (exterior polygon ICP + stair box).
3. Stair generator (all types) + fit check question.
4. Sloped roofs via straight skeleton (gable, hip, shed); overhangs; Kerala preset.
5. Columns/beams inference (RCC frame) + visibility rules.
6. Balconies, chajjas, porch, car porch, compound wall, plot + setbacks, north.

**Done when**: fixtures G+1 and G+2 with stairs and sloped roofs build correctly; stairs validation rules tested; a 2-sketch (GF + FF) project aligns within 50 mm.

---

## P6 — Realism (week 20–23)

**Steps**
1. Material pipeline: download CC0 sets → KTX2 conversion script → manifest → CDN.
2. Material picker UI; per-element and group assignment; style presets (7).
3. Sun from date/time/location; HDRI per time of day; tone mapping; SSAO; night mode.
4. Landscape: lawn/paving zones, instanced trees/plants.
5. **T2** browser path tracer with progressive render UI.
6. **T3** Blender worker: GLB → Cycles scene → PNG; video orbit.
7. **T4** AI-enhance: control passes (depth/normal/lines/seg) → ComfyUI workflow (SDXL + ControlNet) → consistency check (edge IoU) → result.
8. Camera presets (two-point front elevation, corner, aerial, interiors).

**Done when**: path-traced 1080p ≤ 60 s on mid GPU; Blender 4K ≤ 5 min on one L4/A10-class GPU; AI-enhanced images pass edge-IoU ≥ 0.75 on all test cameras; blind test: 5 architects rate renders ≥ 4/5 for "client-ready".

---

## P7 — Export & share (week 24–26)

**Steps**
1. GLB export (browser) with compression option; validator in CI.
2. DAE export; verify import in SketchUp (manual check + scripted check of file structure).
3. DXF export (ezdxf) with layers, dims, room text; re-read test.
4. IFC4 export (IfcOpenShell) with storeys, walls (material layers), openings, doors/windows, slabs, stairs, roofs, spaces; validate + open in a viewer in CI.
5. PDF presentation sheet (orthographic elevations via edge projection + renders + area statement).
6. Share links (view-only 3D + renders, optional comments).

**Done when**: all fixture models export to all formats without validation errors; IFC opens in BlenderBIM/xeokit; DXF scale verified (a 3658 mm wall measures 3658).

---

## P8 — Accounts, billing, hardening, launch (week 27–29) → **public beta**

**Steps**
1. Supabase auth (email + Google), profiles, RLS policies + tests.
2. Projects list, version history UI, duplicate project.
3. Plans, quotas, metering (`usage_events`), Razorpay + Stripe checkout and webhooks; watermark on free.
4. Organisation accounts (Studio): seats, roles, branding on PDF.
5. Observability: Sentry, OpenTelemetry traces across API/workers, cost dashboard.
6. Security review (`09` §5), load test (100 concurrent analyses), backups and restore drill.
7. Onboarding: sample sketch, 60-second tutorial, sketch tips.
8. Landing page, docs, privacy policy, terms.

**Done when**: all release gates in `08` §6 pass; restore drill succeeded; 20 beta users onboarded.

---

## P9 — Advanced (after beta, prioritise by user data)

| # | Feature | Notes |
|---|---|---|
| A1 | **Own segmentation model** trained on synthetic + consented real data | `07`; improves accuracy and lowers VLM cost |
| A2 | **Elevation sketch fusion** | heights, roof profile, openings, façade features from elevation sketches; first in market |
| A3 | Perspective sketch → massing (Vitruvio/Sketch2CAD-style) | for concept sketches |
| A4 | Furniture auto-layout + interiors mode | room-type templates, then learned layouts |
| A5 | Vastu analysis | zones overlay, rule checks, suggestions (advisory) |
| A6 | Façade variations | N options per style with AI-enhanced renders |
| A7 | Walkthrough video with spline editor, music | |
| A8 | AR view (WebXR / USDZ for iOS) | |
| A9 | SketchUp & Revit plugins (send/receive model) | SKP native via SketchUp C SDK; Revit via IFC + add-in |
| A10 | Real-time collaboration (multi-cursor) | Yjs on the HouseModel |
| A11 | Bye-law/setback checks per city | advisory |
| A12 | BOQ / rough cost estimate | from model quantities |
| A13 | Voice and chat editing ("make the kitchen 1 foot wider") | LLM → JSON Patch, validated + solver |
| A14 | Offline/local GPU mode, WebGPU path tracer | |
| A15 | Mobile app (capture + view) | |

---

## Cross-cutting rules for every phase
1. Schema changes: update JSON Schema → regenerate types → add migration → update fixtures → log decision in `ARCHITECTURE.md`.
2. AI changes: run golden set; no merge if any key metric drops > 2 points without a written reason in `TEST_REPORT.md`.
3. Never remove a working feature to ship a new one (see `CLAUDE.md`).
4. Keep `TASK_TRACKER.md` current: one line per task, with status.
