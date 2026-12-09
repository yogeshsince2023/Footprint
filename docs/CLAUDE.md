# CLAUDE.md — Project Instructions (read first, every session)

Working name: **SketchForge 3D** (rename freely). A web app for architects: upload a photo of a hand sketch (floor plan, single-line or double-line, optionally an elevation) → the system analyses walls, rooms, doors, windows and labels → shows a draft → asks for dimensions and other missing facts → builds a dimension-correct, editable, photoreal 3D house → customise → export.

**Main interface (since 2026-12-09, D21):** the Claude Code skill `.claude/skills/sketch-to-3d`. The web app in `apps/web` and `apps/api` still works but is paused.

## Mandatory documentation rules

Before every major context compaction, ensure that the following project documentation is updated:

1. `PROJECT_STATUS.md` – Current project state and completed features.
2. `ARCHITECTURE.md` – Important technical decisions, database structure, integrations and dependencies.
3. `TASK_TRACKER.md` – Completed, ongoing and pending tasks.
4. `TEST_REPORT.md` – Latest test results, failures and regression status.

Never assume that conversation history alone is sufficient to continue development.
After compaction, read these files before modifying existing code. Verify the current codebase rather than assuming the previous implementation is unchanged.
Never remove working functionality, overwrite existing decisions or introduce regressions because of missing conversation context.

### How to apply these rules
- Start of every session (and right after any compaction): read the 4 files above in `docs/`, then `docs/00-INDEX.md`, then the doc for the area you will touch.
- After finishing any task: tick it in `TASK_TRACKER.md`, update `PROJECT_STATUS.md` if a feature changed state, and record test results in `TEST_REPORT.md`.
- A technical decision is not made until it is written in `ARCHITECTURE.md` (section "Decision log"). Changing a logged decision needs a new log entry that says what it replaces and why.
- Before editing code, check the code itself (it is the truth); docs can lag behind.

## Where things are

| Need | File |
|---|---|
| Doc index and reading order | `docs/00-INDEX.md` |
| Market research, competitors, gaps | `docs/01-RESEARCH.md` |
| What we build, user flow, features | `docs/02-PRODUCT-SPEC.md` |
| Sketch analysis AI, question engine, dimension solver | `docs/03-AI-PIPELINE.md` |
| 3D generation, rendering, customisation, export | `docs/04-3D-ENGINE.md` |
| HouseModel JSON schema, database, API | `docs/05-DATA-MODEL-AND-API.md` |
| Step-by-step build plan, phases | `docs/06-IMPLEMENTATION-ROADMAP.md` |
| Datasets, synthetic sketches, model training | `docs/07-DATASET-AND-TRAINING.md` |
| Test strategy, accuracy metrics, golden set | `docs/08-TESTING-AND-QUALITY.md` |
| Deploy, infra, cost, security, privacy | `docs/09-DEPLOYMENT-SECURITY.md` |

## Non-negotiable product rules
1. **The HouseModel JSON is the single source of truth.** 3D meshes, renders, exports are always derived from it. Never edit geometry anywhere else.
2. **Written dimensions beat drawn lengths.** Drawn geometry is only a hint for the solver.
3. **Never invent silently.** Every AI-created element carries `source` and `confidence`. Low confidence becomes a question or a highlighted item, never a silent guess.
4. **User-locked elements are never changed by AI.**
5. **Ask the minimum.** The question engine asks only what changes the model; everything else gets a regional default the user can see and change.
6. Units stored internally in **millimetres** (integers where possible). Display units are a user setting (ft-in or metric).

## Code conventions (when code exists)
- Monorepo layout is defined in `ARCHITECTURE.md`. Do not add new top-level folders without logging a decision.
- TypeScript strict on the frontend; Python 3.12 + type hints + `ruff` on the backend.
- Every new parser, solver rule or geometry function gets a unit test. Every AI pipeline change is measured against the golden set (`docs/08-TESTING-AND-QUALITY.md`) and the score goes into `TEST_REPORT.md`.
- Secrets only via environment variables; never commit `.env`.
