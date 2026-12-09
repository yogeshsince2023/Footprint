# ARCHITECTURE.md

_Last updated: 2026-12-03 · Status: planned (no code yet)_

This file holds the **decisions**. Deep detail lives in `docs/03`–`docs/09`.

---

## 1. System overview

```
                 ┌───────────────────────────── Browser (Next.js app) ─────────────────────────────┐
 Phone photo ──▶ │ Upload/Capture → 2D Review Canvas (react-konva) ⇄ Question Panel ⇄ 3D View (R3F) │
                 │                     │  edits HouseModel JSON (Zustand store, undo/redo)          │
                 │                     ▼                                                            │
                 │        Geometry core (TS): HouseModel → three.js meshes (walls, openings, slabs) │
                 │        Realistic preview: PBR + shadows; stills: three-gpu-pathtracer            │
                 └───────────────▲───────────────────────────────┬──────────────────────────────────┘
                                 │ REST + WebSocket (job events)  │
                 ┌───────────────┴───────────────────────────────▼──────────────────────────────────┐
                 │ API (FastAPI, Python 3.12)                                                       │
                 │  /projects /sketches /analysis /questions /solve /renders /exports               │
                 └───────┬──────────────────────┬───────────────────────────┬───────────────────────┘
                         │ enqueue              │ SQL                       │ files
                 ┌───────▼────────┐     ┌───────▼────────┐          ┌───────▼────────┐
                 │ Redis + arq    │     │ PostgreSQL 16  │          │ S3-compatible  │
                 │ job queue      │     │ (Supabase)     │          │ storage (R2)   │
                 └───────┬────────┘     └────────────────┘          └────────────────┘
          ┌──────────────┼───────────────────────┬──────────────────────────┐
  ┌───────▼───────┐ ┌────▼──────────────┐ ┌──────▼────────────┐ ┌───────────▼────────┐
  │ CPU worker:   │ │ AI worker:        │ │ GPU render worker:│ │ Export worker:     │
  │ preprocess,   │ │ VLM calls, OCR,   │ │ Blender Cycles,   │ │ IfcOpenShell (IFC),│
  │ CV snapping,  │ │ segmentation model│ │ ComfyUI (SDXL +   │ │ ezdxf (DXF), GLB,  │
  │ solver        │ │ (ONNX)            │ │ ControlNet)       │ │ DAE                │
  └───────────────┘ └───────────────────┘ └───────────────────┘ └────────────────────┘
```

## 2. Monorepo layout (planned)

```
/apps/web            Next.js 15 (App Router), TypeScript, Tailwind, shadcn/ui
/apps/api            FastAPI app (routes, auth, DB access)
/workers             arq workers: preprocess, analyse, solve, render, export
/packages/schema     HouseModel JSON Schema (source) → generated TS types + Pydantic models
/packages/geometry   TS geometry core (HouseModel → meshes); pure functions, unit-tested
/packages/materials  material library manifest + thumbnails (textures in storage)
/ml                  training code, datasets scripts, eval harness, ONNX export
/tests/golden        golden sketches + ground-truth HouseModel JSON
/docs                documentation
```

## 3. Decision log

| # | Date | Decision | Why | Alternatives rejected |
|---|---|---|---|---|
| D1 | 2026-12-03 | **Web app first** (desktop browser; phone used for capture) | No install, works with any OS, easiest sharing with clients | Native desktop app, SketchUp/Revit plugin first (later, Phase 9) |
| D2 | 2026-12-03 | **HouseModel JSON = single source of truth**; one JSON Schema generates TS + Pydantic types | Every view, render and export stays consistent; easy undo/redo, diff, versioning | Mesh-as-truth (cannot edit parametrically) |
| D3 | 2026-12-03 | **Hybrid analysis**: VLM for semantics (rooms, labels, topology, dimension text) + classic CV for precise geometry + optional own segmentation model | Research shows VLM topology is good, coordinates weak; CV is precise but dumb | VLM-only (imprecise), segmentation-only (no semantics, needs big data) |
| D4 | 2026-12-03 | **Human-in-the-loop by design**: draft → questions → solve → confirm | Hand sketches reach ~83% first pass in best research; correction speed is the product | Fully automatic promise |
| D5 | 2026-12-03 | **Least-squares constraint solver** (SciPy `least_squares`) on a wall-junction graph; written dimensions are hard constraints, drawn positions weak priors | Makes the model match written numbers; detects conflicts via residuals | Manual scaling only |
| D6 | 2026-12-03 | **Internal units = millimetres** | Integer precision, IFC/DXF friendly; ft-in only at display | Metres float, feet |
| D7 | 2026-12-03 | **3D generation runs in the browser** (TS geometry core + three.js), and the same core runs in Node for server renders/exports of GLB | Instant feedback on edits, zero server cost for previews | Server-side mesh generation per edit |
| D8 | 2026-12-03 | Rendering tiers: (1) real-time PBR in three.js, (2) progressive path trace in browser (three-gpu-pathtracer), (3) server Blender Cycles for 4K/video, (4) optional AI-enhance pass conditioned on depth/edges/segmentation from our model | Quality ladder with cost control; AI pass cannot move geometry | Diffusion-only renders (drift) |
| D9 | 2026-12-03 | **IFC export via IfcOpenShell (Python, LGPL) on server**; DXF via ezdxf; GLB via three GLTFExporter; SketchUp via DAE/GLB import in v1 | Mature, documented libraries; native .skp needs SketchUp C SDK licence (Phase 9) | web-ifc writing in browser (possible later) |
| D10 | 2026-12-03 | **Supabase** (Postgres + Auth + Storage) for v1; storage may move to Cloudflare R2 | Fewer moving parts for a small team | Self-managed Postgres + custom auth |
| D11 | 2026-12-03 | **Job queue = Redis + arq** (async Python) | Simple, async-native, fits FastAPI | Celery (heavier), Temporal (overkill v1) |
| D12 | 2026-12-03 | **VLM provider behind one thin interface** (`analyse_image(prompt, image, schema) -> json`); default Claude Sonnet 5.5, escalate hard sketches to Claude Opus 5.5 | Best structured output + vision; swap if cost/quality changes | Hard-wiring one SDK everywhere |
| D13 | 2026-12-03 | India-first **region pack** (ft-in, 230/115 mm walls, RCC frame, Vastu, Indian materials) but region is a setting, not hard-coded | First market fit without blocking others | Region-agnostic only |
| D14 | 2026-12-03 | Only commercially licensed models/data in production (MIT/Apache/BSD/OpenRAIL-style/CC0); research-only data (e.g. CubiCasa5K if non-commercial) used for evaluation only unless licence allows | Legal safety | — |
| D15 | 2026-12-03 | **CV wall extraction = wall-ink components + morphological H/V runs + LSD on the residual for angled walls**; graph cleanup removes short dangling stubs and merges collinear chains. Replaces skeleton + LSD on all ink (S2) | Hand sketches have wobble, overshoot and text; skeletons split one wall into many segments and lost rooms (2/4 on the sample); morphology gives 4/4 | Skeleton + LSD (fragmented), learned segmentation now (no data yet) |
| D16 | 2026-12-03 | **Offline VLM mode**: with no API key in local/test, the API uses `MockVisionLLM(OFFLINE_RESULT)` (no rooms, labels or dimensions invented) and returns `aiModel: "mock"` so the UI shows an offline banner and asks for scale + room types | Rule 3 "never invent silently"; the old canned mock invented a bedroom for any image | Refusing to run without a key |
| D17 | 2026-12-03 | **Answers and DXF export accept the client's current HouseModel** (`AnswerReq.model`, `POST …/exports/dxf`), checked against the project | Local edits (rename, delete, style) were lost on the next answer; full persistence (F12) not built yet | Separate PUT sync endpoint (more code for the same effect) |
| D18 | 2026-12-08 | **Project know-how lives in Claude Code skills** under `.claude/skills/` (floorplan-vectorize, housemodel-3d, bim-export, blender-render), each with tested scripts and a prior-art list; third-party skill packs are referenced, not installed | Keeps agents on project rules (mm, centre-lines, `userData`, D3/D8/D9/D14) and reuses lessons from public repos without pulling unreviewed code | Installing community skill packs wholesale |
| D19 | 2026-12-09 | **Design-rule checker** `workers/sketchforge_workers/rules.py` returns `Finding(code, severity, message, targets)` from a HouseModel: room too small or narrow, door too narrow, opening off its wall or overlapping, room with no door path from outside, habitable room with no window. Advice only, never edits the model; shown in the Inspect tab via `POST /v1/models/{id}/check` and `findings` on analyse. Access and daylight checks skip when the model has no doors or windows (offline mode) | Product rule 3 and "ask the minimum": architects need to see mistakes the sketch hides; the concept-design skill (MIT, `Mhrnqaruni/ai-agent-skill-architectural-concept-design`) showed which checks matter | Copying that repo's rules.py (different schema, metres, furniture model); auto-fixing findings (breaks rule 4) |
| D20 | 2026-12-09 | **Third-party repos reviewed 2026-12-09 are references or dev tools only, nothing is vendored.** Dev tools: `ahujasid/mcp-for-blender` (GPL-3.0, do not copy code) and `Show2Instruct/bonsai-mcp` (MIT) to eyeball renders and IFC. Reference: `ChanMeng666/archlang` (MIT, possible export format), `Nyxera0x/blueprint` (MIT, render method), `RobLe3/cc-blender-skill`, `colinurbs/claude-modeling-skills` (numeric gates). Rejected: `wrong-nebula/sculta` (GPL-3.0, mechanical parts), `tb2-sy/AIMold`, `kevinbadi/blender-skills` (no licence), `neka-nat/freecad-mcp`, `Show2Instruct/ifc-bonsai-mcp` (superseded) | Licences and fit; HouseModel stays the single source of truth (rule 1). Only READMEs were read, not code | Adopting any of them as a dependency |
| D21 | 2026-12-09 | **Primary interface is the Claude Code skill `sketch-to-3d`; the web app and API are paused, not removed.** Claude reads the image (it is the vision model, no API key), asks the missing facts in chat, writes the HouseModel JSON, `check_model.py` validates it and runs the D19 rules, `build_viewer.mjs` builds one self-contained HTML (three.js from a CDN, GLB embedded): orbit, roof cutaway, intro, Walk with wall collision, sun slider with Summer/Winter and shadows. Weak user prompts are rewritten with the brief template in the skill before work starts, and the skill tells the user once to pick the most capable vision model via `/model` | The user wants it to work directly in Claude Code; the question loop is just chat there; the geometry core (D7) and checker are reused unchanged. Does not replace D1-D20: `apps/web` and `apps/api` keep working and stay tested | Keeping the web studio as the only UI; deleting `apps/web` and `apps/api` (kept in case a hosted product is wanted later) |
| D22 | 2026-12-09 | **The `sketch-to-3d` skill is self-contained and installable from the GitHub link.** It bundles a vendored copy of the schema + rules checker (`scripts/vendor/`), the geometry core and three.js as one esbuild file (`viewer_core.mjs`), and two templates; `scripts/sf.mjs setup|check|build` is the one cross-platform entry (Node 18+, Python 3.10+, own venv with pydantic + jsonschema). `tools/sync-skill.mjs` regenerates the copies from the monorepo and CI (`skill-sync`) fails on drift. Install paths: clone + `sf.mjs setup`, or the plugin manifest in `.claude-plugin/` | Users must set up from a link on Windows, macOS and Linux without installing the monorepo (pnpm, uv, OpenCV, SciPy). Does not change D21 | Requiring pnpm + the full uv workspace; a second hand-maintained copy of the code (drifts) |
| D23 | 2026-12-09 | **Viewer extras are computed in `scripts/site_plan.mjs` from the HouseModel, not stored in it.** Lot (plot, driveway at the entry, patio, fence with gate, trees, optional pool), auto-furniture (rule-based per room type, clear of door swings) and the Tour path (door graph of ground-floor rooms, <= 30 m) are pure functions with `node --test` tests. They are defaults, flagged as such, and never change the model. Pool only with `--pool` | The schema has no site or furniture types and the web app is paused; a schema change would touch API, web and fixtures for a viewer-only feature. Does not change D21/D22 | Adding site/furniture types to HouseModel now; hand-placing extras in HTML |
| D24 | 2026-12-09 | Compute room concepts and per-level SVGs at viewer build time. Pass optional Vastu advice as a separate UTF-8 JSON report. Record the transformation locally in the browser with one buffer per recording. | Keeps the model unchanged and preserves the final async video chunks | Schema changes or a recording server |
| D25 | 2026-12-09 | Optional confirmed furniture JSON replaces generated placement. Project opaque building triangles to room sampling planes. Use an isolated stdio MCP tool with a fresh bpy subprocess and separate outputs. | Preserve HouseModel and open scenes, share the viewer geometry and keep heavy dependencies optional | Modify the schema or run arbitrary code in a live desktop session |
| D26 | 2026-12-09 | Claude Code supplies up to three validated design options through --design-json. Each references room IDs in the confirmed model. Alternate furniture layouts use separate previews. | Keep approved geometry stable while allowing personalized finishes and room notes | Hard-coded styles only or a separate AI service |
| D27 | 2026-12-09 | /plan-present packages a confirmed drawing and versioned design brief. Options use independent layouts checked both in Node and in the offline viewer. Send a selected interior JSON alongside GLB to isolated Blender. | Support iterative local reviews and retain the original HouseModel | Remote video generation or rewriting approved geometry |

## 4. Database (summary — full DDL in `docs/05-DATA-MODEL-AND-API.md`)

| Table | Purpose |
|---|---|
| `users` (Supabase auth) + `profiles` | account, region, units, plan |
| `organizations`, `org_members` | firms, roles |
| `projects` | one house/job |
| `sketches` | uploaded images (plan / elevation / section), preprocessing output |
| `analyses` | AI run per sketch: raw VLM JSON, CV output, scores, timings, cost |
| `model_versions` | immutable HouseModel JSON snapshots (JSONB) with parent pointer |
| `questions` | generated questions + answers, linked to model version |
| `renders` | render jobs and outputs |
| `exports` | export jobs and outputs |
| `materials` | material library (global + org custom) |
| `usage_events` | metering for billing and cost tracking |
| `feedback` | user corrections diff (training signal, opt-in) |

## 5. Integrations and dependencies (planned)

| Area | Choice | Licence (verify before release) |
|---|---|---|
| Frontend | Next.js, React, TypeScript, Tailwind, shadcn/ui, Zustand, react-konva | MIT |
| 3D | three.js, @react-three/fiber, @react-three/drei, three-gpu-pathtracer, three-mesh-bvh, three-bvh-csg | MIT |
| API | FastAPI, Pydantic v2, SQLAlchemy 2 / asyncpg, arq | MIT/BSD |
| CV | OpenCV, scikit-image, Shapely, NumPy, SciPy | Apache/BSD |
| OCR fallback | PaddleOCR or TrOCR (handwriting) | Apache/MIT |
| Segmentation | SegFormer / U-Net trained in PyTorch, served with ONNX Runtime | Apache/MIT (weights: our own) |
| VLM | Anthropic Claude API (Sonnet 5.5 default, Opus 5.5 escalation) | commercial API |
| Server render | Blender (Cycles, headless `bpy`) | GPL (used as separate process — OK for SaaS; legal check) |
| AI render | ComfyUI + SDXL + ControlNet (depth, canny, seg) | check each model licence; avoid non-commercial weights |
| IFC | IfcOpenShell | LGPL |
| DXF | ezdxf | MIT |
| Textures / HDRI | ambientCG, Poly Haven | CC0 |
| Auth/DB/Storage | Supabase | service |
| Payments | Razorpay (India) + Stripe (global) | service |
| Observability | Sentry, OpenTelemetry, Grafana/Prometheus | — |

## 6. Key interfaces

- `POST /v1/sketches` → upload → `sketch_id`
- `POST /v1/sketches/{id}/analyse` → job → emits `analysis.completed` with draft HouseModel + questions
- `POST /v1/models/{version_id}/answers` → apply answers → `POST /v1/models/{version_id}/solve` → new version
- `PATCH /v1/models/{version_id}` (JSON Patch) → new version
- `POST /v1/models/{version_id}/renders`, `POST /v1/models/{version_id}/exports`

Full spec: `docs/05-DATA-MODEL-AND-API.md`.
