# 00 — Documentation Index

Read in this order the first time. After that, jump to what you need.

| # | File | What it answers | Read when |
|---|---|---|---|
| — | `CLAUDE.md` | Rules for working on this project (humans and AI agents) | Always first |
| — | `PROJECT_STATUS.md` | Where the project is right now | Start of every session |
| — | `ARCHITECTURE.md` | Decisions, stack, DB tables, dependencies | Before any code change |
| — | `TASK_TRACKER.md` | What's done, doing, next | Start of every session |
| — | `TEST_REPORT.md` | Latest test and accuracy results | Before and after changes |
| 01 | `01-RESEARCH.md` | What exists, what's missing, how we win | Product decisions |
| 02 | `02-PRODUCT-SPEC.md` | Users, full user flow, every feature, screens, acceptance criteria | Before building any feature |
| 03 | `03-AI-PIPELINE.md` | How a sketch becomes a HouseModel: preprocess → analyse → questions → solve | Working on analysis/AI |
| 04 | `04-3D-ENGINE.md` | HouseModel → 3D meshes, materials, lighting, rendering, customisation, export | Working on 3D/render/export |
| 05 | `05-DATA-MODEL-AND-API.md` | HouseModel JSON Schema, database DDL, REST/WebSocket API | Backend, schema changes |
| 06 | `06-IMPLEMENTATION-ROADMAP.md` | Step-by-step build plan, phase by phase, with "done when" checks | Planning work |
| 07 | `07-DATASET-AND-TRAINING.md` | Data collection, synthetic hand-sketch generator, training, evaluation | ML work |
| 08 | `08-TESTING-AND-QUALITY.md` | Test pyramid, golden set, metrics, release gates | Every change |
| 09 | `09-DEPLOYMENT-SECURITY.md` | Environments, infra, costs, security, privacy, monitoring | Deploy/ops |
| 10 | `10-V2-PLAN.md` | Audit of V1, all flaws with fixes, pending work, V2 plan, testing, market-ready checklist | Planning V2 / before selling |
| — | `README.md` | Install (Windows/macOS/Linux) and how to check the skill works | Anyone setting up |
| — | `.claude/skills/*/SKILL.md` | Project skills for Claude Code: **`sketch-to-3d` (main entry point)**, `floorplan-vectorize`, `housemodel-3d`, `bim-export`, `blender-render` (each with scripts, prior-art repo list, eval cases) | Working on that area with Claude |
| 11 | `11-HOW-TO-TEST-NOW.md` | Start the servers, try the sample sketch, what to click, known limits | Trying the product locally |

## Glossary

| Term | Meaning |
|---|---|
| **HouseModel** | The JSON document describing the building (levels, walls, openings, rooms, etc.). Single source of truth. |
| **Single-line sketch** | Walls drawn as one stroke (no thickness). Very common in quick hand sketches. |
| **Double-line sketch** | Walls drawn as two parallel lines showing thickness. |
| **Clear dimension** | Inside-face to inside-face room size ("12'×14'" written in a room). |
| **Centre-line dimension** | Wall centre to wall centre. The solver works in centre-lines. |
| **Draft model** | 3D built from drawn proportions only, before dimensions are confirmed. |
| **Solved model** | 3D after the solver applied all dimensions and answers. |
| **Question engine** | Component that decides which facts are missing and asks the user, in priority order. |
| **Region pack** | Defaults, units, materials, rules for a region (v1: India). |
| **Chajja** | Concrete sunshade projecting over a window/door (common in India). |
| **Golden set** | Fixed set of real sketches with hand-made ground truth used to score the AI. |
| **Confidence** | 0–1 score on each AI-created element; drives highlighting and questions. |
