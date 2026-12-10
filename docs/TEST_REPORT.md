# TEST_REPORT.md

### Viewer integration — 2026-12-09

121 Python tests passed with one Starlette deprecation warning. All 16 skill JS tests passed. Chrome loaded the two-storey SVG fallback, switched levels, updated selected room details, displayed Vastu and produced a full 8,951,794-byte WebM. The hand-drawn 2BHK loaded its JPEG and produced a 1,445,362-byte WebM on early stop. Both samples use assumed north.

_Last updated: 2026-12-09_

## Status
Core unit and integration tests passing across JS/TS (`@sketchforge/schema`, `@sketchforge/materials`, `@sketchforge/geometry`, `@sketchforge/web`) and Python (`packages/schema`, `workers`, `apps/api`, `ml`). Test strategy: `docs/08-TESTING-AND-QUALITY.md`.

## How to record a run (template)

```
### Run <YYYY-MM-DD HH:MM> — <branch/commit>
- Unit (frontend):   <passed>/<total>
- Unit (backend):    <passed>/<total>
- E2E (Playwright):  <passed>/<total>
- Golden set (AI):   wall F1@loose=<x> wall F1@strict=<x> room IoU=<x> opening F1=<x> label acc=<x> dim-OCR acc=<x>
- Solver:            mean abs error vs ground truth=<mm>, conflict detection recall=<x>
- Visual regression: <changed snapshots>/<total>
- Failures:          <test name — reason — ticket>
- Regressions vs previous run: <none | list>
```

## Baseline scores (fill after first golden-set run)

| Metric | Target v1 | Current |
|---|---|---|
| Wall F1 @ loose threshold | ≥ 0.90 | — |
| Wall F1 @ strict threshold | ≥ 0.75 | — |
| Room polygon IoU | ≥ 0.85 | — |
| Opening (door/window) F1 | ≥ 0.85 | — |
| Room label accuracy | ≥ 0.90 | — |
| Dimension text read accuracy | ≥ 0.85 | — |
| Final model error after answering questions | ≤ 20 mm | — |
| Median time-to-correct (G+1 house) | ≤ 3 min | — |

## Run history

### Run 2026-12-09 — viewer extras (D23)
- `node --test .claude/skills/sketch-to-3d/scripts/site_plan.test.mjs`: 8/8 (furniture inside rooms and clear of door swings on 3 models, lot extras deterministic and pool only on request, tour starts at the entry door at eye height, no-door model does not crash).
- In-app browser: example viewer loads with no console errors; Tour ran (flyaround, through the door into the living room, rise to top view); lawn, fence, trees, patio and TV unit visible. Not checked on a second browser or a Mac by eye; CI covers install and build only.

### Run 2026-12-09 — CI on GitHub (commit 511c748), all green
- Run: https://github.com/yogeshsince2023/Footprint/actions/runs/48238845765
- Job `sketch-to-3d skill`: installs the skill into a temp folder with `sf.mjs setup`, then `check` and `build` on `examples/hand-2bhk/model.json`, on ubuntu, **macOS** and Windows, each with Python 3.10 and 3.12 (6/6 passed).
- Job `skill vendored copies are up to date`: `tools/sync-skill.mjs --check` passed (it failed once on a fresh checkout because workspace `dist/` was missing; fixed by aliasing to sources).
- Python (ruff, pytest) and JS/TS (lint, typecheck, test, build) jobs passed.
- Local: clean install into a temp dest with a fresh venv, check and build from outside the repo, then the viewer in the in-app browser (Play, Walk, sun slider).
- Not tested by a human on a Mac: the plugin route (`/plugin marketplace add`); `claude plugin validate .` passes and finds the skill.

### Run 2026-12-09 — skill `sketch-to-3d`
- `check_model.py`: 10 fixtures OK as before; hand-sketch model rc=0 with 2 `ROOM_NO_ACCESS` findings (the sketch draws no door to Kitchen or Bed 2).
- `build_viewer.mjs` on `04-g1-duplex` and a model Claude wrote from `hand-2bhk.jpg` (4 rooms, 26x28 ft clear, matches the written sizes): loads with no console errors; cutaway toggle, Play intro, sun slider (shadows lengthen and fall east at 16:00), Walk from the front door through the doorway and stopping at walls all worked in the in-app browser. Intro timing was not measured frame by frame.
- Not tested: the skill's trigger/evals (`claude plugin eval`), messy sketches, mouse look (pointer lock is blocked in the test browser), other browsers, Safari/mobile.

### Run 2026-12-09 — main (uncommitted rules work)
- Python: 104 passed (88 before + 15 `test_rules.py` + 1 `test_check_endpoint_and_analyse_findings`), ruff clean. Run with `OPENBLAS_NUM_THREADS=1` when memory is low.
- Rules on the 10 fixtures: no structural errors. `ROOM_NO_ACCESS` fires on 4 fixtures (02, 04, 08, 10); the shop house is a true finding (living and bedroom have no door to the shop or outside). The other fixtures were not inspected, so the fixtures may be simplified.
- After closing other apps (memory freed): `pnpm typecheck` 7/7, JS tests 13 passed. Browser check on :3001/:8002: sample sketch analysed, Inspect tab opened, `POST /check` returned 200, no console errors. The findings list stayed empty because offline mode has no room types or doors, so the list itself has not been seen with real findings.
_(newest first)_

### Run 2026-12-08 — local — project skills
- `quick_validate` (skill-creator): 4/4 skills valid; `ruff check .claude/skills` clean
- `floorplan-vectorize/scripts/debug_sketch.py` on `hand-2bhk.jpg` (offline): 4 rooms, 0 openings (door arc not detected: known gap), 15 questions; preprocess 246 ms, CV 172 ms, pipeline 517 ms
- `bim-export/scripts/housemodel_to_ifc.py` (IfcOpenShell 0.9.0, throwaway uv env) on fixtures 01, 04, 06, 07, 10: all export; duplex: 2 storeys, 10 walls, 4 voids, 1 door, 3 windows, 4 spaces, **0 schema issues**, walls centred on centre-lines (w_1 y = −0.12…0.12 m), voids cut (48 faces vs 12)
- `blender-render`: `export_glb.mjs` → 1BHK 128 KB, duplex 135 KB; `render_glb.py` via `bpy` wheel (Python 3.11), duplex 960×600, 32 samples ≈ 15 s CPU; image checked (doors, windows, parapet, plinth, shadows correct)
- Skill eval cases written (one per skill) but not run (billed model runs)

### Run 2026-12-03 — local (main, uncommitted) — hand-sketch + UI pass
- Unit + Integration (Python): 88/88 (adds `workers/tests/test_hand_sketch.py` and `apps/api/tests/test_answer_loop.py`: offline answer loop in ft-in, client edits surviving answer + DXF)
- Unit (JS/TS): 13/13 · `pnpm typecheck` 7/7 · `uv run ruff check .` clean · `next build` OK (/ = 288 kB, 391 kB first load)
- Hand-drawn 2BHK sample (wobbly, overshoot, perspective, shadow; seeds 3/7/11): 4/4 rooms, 13 walls, exterior/interior kinds; with labels: names matched, LIVING 19–27 m²
- Browser check (separate dev server :3001 + API :8002, offline mode): sample sketch → 4 rooms + 15 questions; answering `40'` rescales (plan + 3D), room type chip renames and highlights the room, Inspect shows 1149 sq ft carpet, Cutaway shows rooms in 3D, style + export panel renders; no console errors
- Failures: none
- Known gaps (not regressions): offline mode finds no doors/windows; 15 questions for a 4-room plan is many
- Incident: running `next build` while the user's `next dev` was on :3000 broke that dev server (chunk 404s) until restarted; `NEXT_DIST_DIR` added to `next.config.ts` so builds/extra servers can use their own folder

### Run 2026-12-03 17:11 — local (main) — V2 Stages 0–3
- Unit (frontend / JS+TS): 13/13 (`@sketchforge/schema`: 6, `@sketchforge/materials`: 2, `@sketchforge/geometry`: 3, `@sketchforge/web`: 2)
- Unit + Integration (backend / Python): 82/82 (`packages/schema`: 4, `workers/dim_parser`: 64, `workers/solver`: 4, `workers/questions`: 2, `workers/pipeline`: 1, `workers/probes`: 3, `apps/api`: 3, `ml/eval_golden`: 1)
- Pipeline probes A/B/C: all 3 PASS (3 rooms detected in single-line with/without text & double-line with thickness + exterior/interior classification)
- AuthZ & Upload fuzzing: cross-user isolation 403 PASS, non-image magic-byte rejection 400 PASS
- Build + Lint: `uv run ruff check .` (0 errors), `pnpm build` / `pnpm typecheck`
- Failures: none
- Regressions vs previous run: none (resolved F1/F2 probe failures and F25 asyncio warning)

### Run 2026-12-03 17:00 — local (uncommitted working tree) — V1 audit
- Unit (frontend / JS+TS): 13/13 · Unit + Integration (Python): 77/77 · `pnpm typecheck` 7/7 · `ruff` clean
- Geometry: 10 fixtures in 912 ms (~91 ms each)
- Pipeline probes (synthetic OpenCV sketch, mock VLM with correct anchors), expected 3 rooms:
  - A single-line + text: walls 6, **rooms 1** — FAIL (F1 T-junctions not noded)
  - B single-line, no text: walls 6, **rooms 1** — FAIL (F1)
  - C double-line: walls 14, **rooms 1 (unknown)**, scale not found — FAIL (F2)
- Golden set: not run (no real sketches yet)
- Warnings: pytest-asyncio loop scope unset; Starlette TestClient httpx deprecation
- Regressions vs previous run: none (probes are new checks)

### Run 2026-12-03 10:20 — local (main)
- Unit (frontend / JS+TS): 13/13 (`@sketchforge/schema`: 6, `@sketchforge/materials`: 2, `@sketchforge/geometry`: 3, `@sketchforge/web`: 2)
- Unit + Integration (backend / Python): 77/77 (`packages/schema`: 4, `workers/dim_parser`: 64, `workers/solver`: 4, `workers/questions`: 2, `workers/pipeline`: 1, `apps/api`: 1, `ml/eval_golden`: 1)
- Build + Typecheck: `pnpm build` (4/4 packages incl. Next.js 15), `pnpm typecheck` (7/7 tasks), `uv run ruff check .` (0 errors)
- Failures: none
- Regressions vs previous run: none

### 2026-12-09 — furniture, direct sunlight and Blender MCP (D25)

- 121 pytest cases passed with the existing Starlette warning. Two optional OpenCV tests passed for three clean symbols and an ambiguous rectangle. The unfurnished hand sketch yielded zero candidates. No real furnished sketch was available.
- 19 skill Node tests passed, including open sky, sealed building, glazing, pool, north rotation, footprint collisions and levels. Chrome verified both viewers, seasonal switching and the empty furniture list. Ruff, sync-skill --check and git diff --check passed.
- A local stdio MCP call with mcp 1.30.0 and bpy 5.3.1 produced a Cycles PNG, animated Blender scene and exchange files. Reopened the scene and verified camera motion from frame 1 to 61. FBX and USDC each reimported with 72 meshes. The two-storey template assumes north up and the demo uses 28.6 degrees latitude. The existing missing kitchen access and living window findings remain. No desktop add-on was used.
### 2026-12-09 — Claude Code branch verification

Fresh Windows install into an isolated skills folder registered seven plan commands and passed its self-test. Built the hand example using the installed /plan-design JSON example, sketch, Vastu report and solar export. Chrome verified the initial custom option, linked room details, reset and Transform start/stop. All 20 skill Node tests passed. Repository checks passed with 121 pytest cases, 13 app/package tests, two optional furniture tests, lint, typecheck, build and vendored sync. The Claude CLI validated the plugin with warnings. Live conversational generation and other operating systems were not tested locally.

### 2026-12-09 — offline presentation workflow

The isolated Windows skill install registered /plan-present. The original hand sketch, approved model and local example brief generated three proposals. Node passed 26 tests, optional OpenCV passed three tests, pytest passed 121 with one existing warning, and Ruff and bundle synchronization passed. The browser switched layouts, moved a sofa, undid it, rejected a wall crossing, downloaded SVG and JSON and recorded a playable 1280 × 720 WebM with networking disabled. Cycles generated four room images plus an exterior. Reopening the Blender file verified camera motion. FBX and USDC each reimported with 111 meshes. See [MVP validation](MVP_VALIDATION.md) for assumptions and the scope of local testing.

### 2026-12-10 — villa 3BHK sketch (examples/villa-3bhk)

Read the supplied plan into a HouseModel (16 walls, 23 openings, 13 rooms) and built the viewer with three personalised options, Vastu and the 2D plan. Fixed three skill bugs found on the way: `check_model.py` crashed printing schema errors, `sf.mjs check` fell through to a system Python without pydantic, and the access check flagged open-plan, arch-opened and open-air rooms. 123 pytest, 27 Node tests, ruff, vendored sync pass. Chrome verified the build, interiors and a 9 MB Transform recording (WebM only records when the browser pane is visible). Remaining finding: the small unlabelled room beside the temple has no drawn door. Drawn sizes were used where they differ from the written ones (parking, dining, dressing rooms). North is assumed.
