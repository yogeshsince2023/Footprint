# 08 — Testing and Quality

> Results of every run go into `TEST_REPORT.md` (root) using its template. A change that lowers a key metric or breaks a test is a regression and is not merged.

---

## 1. Test pyramid

| Layer | Tool | What | Runs |
|---|---|---|---|
| Unit (TS) | Vitest | geometry core (junctions, openings, stairs, roofs), schema validation, unit formatting (ft-in), store/undo | every PR |
| Unit (Python) | pytest | dimension parser, solver, question rules, preprocessing steps, fusion, exports | every PR |
| Property tests | fast-check (TS), Hypothesis (Py) | parser round-trips, solver invariants (satisfies hard constraints when consistent), geometry never produces NaN/self-intersections | every PR |
| Contract | schemathesis on OpenAPI; generated types compile | API matches spec; TS/Python schema in sync | every PR |
| Integration | pytest + Docker Compose | upload → analyse (VLM mocked with recorded responses) → questions → solve → export | every PR |
| E2E | Playwright | user journeys (below) | every PR (smoke), nightly (full) |
| Visual regression | Playwright screenshots of fixtures from fixed cameras | 3D output changes | every PR touching geometry/materials |
| AI accuracy | `ml/eval/run_golden.py` | golden set metrics | nightly + before release; any PR touching AI |
| Performance | k6 (API), custom bench (geometry/solver) | latency budgets | nightly |
| Security | dependency audit, SAST (Semgrep), ZAP baseline, RLS tests | | weekly + before release |

---

## 2. Must-have unit tests (examples)

**Dimension parser** (≥ 60 cases): `12'x14'`, `12' x 14'`, `12'-6"`, `12'6"`, `12'6''`, `12.5'`, `10'0" × 12'0"`, `3600`, `3600x4200`, `3.6m`, `360cm`, `12x14` with ft hint, `12 by 14`, OCR noise (`l2'x14'` → reject or low confidence), unicode primes `12′6″`.

**Solver**:
- rectangle with 2 dims → exact; with 4 consistent dims → exact; with 1 wrong dim → conflict found and identified.
- corridor width derived from overall minus rooms → no question generated for corridor (DOF check).
- locked node never moves.
- clear→centre conversion with mixed thickness (230/115).

**Geometry**:
- L, T, X, 45°, 3-way acute junctions → watertight outlines, no overlaps.
- openings at wall ends, adjacent openings, opening wider than wall → validation error.
- stairs: floor height 3050 → 18 risers of 169.4 mm; doesn't fit → warning.

**Question engine**: each rule R1–R10 fires exactly when its condition holds; answering a question removes dependent ones.

---

## 3. AI accuracy metrics (golden set)

Computed after aligning prediction to ground truth (similarity transform estimated from matched exterior corners; before dimension solving for "draft", after answering with ground-truth values for "solved").

| Metric | Definition |
|---|---|
| Wall F1 @loose | wall segments matched if endpoints within 5% of building diagonal and angle < 10° |
| Wall F1 @strict | endpoints within 1% and angle < 3° |
| Opening F1 | type correct + centre within 300 mm (solved) / 3% (draft) on the right wall |
| Room IoU | mean IoU of matched room polygons |
| Room label accuracy | room type correct for matched rooms |
| Dimension read accuracy | parsed value equals truth (± 1 inch / 10 mm) |
| Dimension binding accuracy | bound to the correct element |
| Solved geometry error | mean / p95 node error (mm) after answering questions with truth |
| Questions per sketch | count of required + answered questions |
| Cost per sketch | USD (VLM + compute) |
| Latency | p50/p90 upload → draft |

Targets: see `TEST_REPORT.md` "Baseline scores". Report per slice (single-line vs double-line, pencil vs pen, angled capture, ft-in vs metric) to find weak spots.

---

## 4. E2E user journeys (Playwright)

1. Sign up → new project → upload sample sketch → wait for draft → answer all questions with given values → model matches expected room areas (± 1%).
2. Edit: change a room width → walls move → undo → redo.
3. Lock a wall → re-analyse → wall unchanged.
4. Switch display units ft-in ↔ metric → values consistent.
5. Add a level, add stairs → 3D shows two floors.
6. Change material on a wall group → screenshot matches.
7. Path-trace render starts and completes (small resolution in CI).
8. Export GLB, DXF, IFC → files downloadable and pass validators.
9. Create share link → open in incognito → view-only.
10. Free plan quota reached → upgrade prompt.

VLM is mocked in CI with recorded responses (fixtures per sample sketch) so E2E is deterministic and free. A nightly job runs 10 sketches against the real API.

---

## 5. Usability testing

- Each phase from P2 onward: 5 users, think-aloud, own sketches.
- Measure: time-to-first-3D, time-to-correct, number of errors, SUS score (target ≥ 75).
- Findings → tasks in `TASK_TRACKER.md`.

---

## 6. Release gates (all must pass)

1. All unit, integration, E2E tests green.
2. Golden **holdout** metrics ≥ targets and no metric drop > 2 points vs previous release.
3. Visual regressions reviewed and approved.
4. Performance budgets met: draft p90 ≤ 60 s; solve p90 ≤ 300 ms; editor 60 fps on reference laptop for fixture G+2.
5. Exports validate (gltf-validator, IfcOpenShell validate, ezdxf re-read).
6. Security checks clean (no high/critical), RLS tests pass.
7. `TEST_REPORT.md`, `PROJECT_STATUS.md`, `TASK_TRACKER.md` updated.

---

## 7. Reference devices
- Laptop: Intel i5 + RTX 3050 4 GB, 16 GB RAM, Chrome latest.
- Laptop: Apple M2 8 GB, Safari + Chrome.
- Low-end: integrated GPU (Intel Iris Xe) — must stay usable at T1 quality with reduced shadows.
- Phones (capture + view): mid-range Android (Chrome), iPhone (Safari).
