# TEST_REPORT.md

_Last updated: 2026-12-03_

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
_(newest first)_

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
