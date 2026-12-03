# 10 — V2 Plan: Audit, Flaws, Pending Work and the Road to a Market-Ready Product

> Written 2026-12-03 after a full audit of the codebase (≈ 5,000 lines of source across `apps/`, `packages/`, `workers/`, `ml/`).
> V1 = what exists today (foundation). **V2 = the version we can sell.**
> Every flaw below was checked in the code or by running it; file references point to the exact place.

---

## 1. Executive summary

**What we have is a strong foundation, not yet a product.**

- The **documentation, data model, 3D geometry core, dimension parser and solver math are good** — better than most early-stage projects. All 90 automated tests pass, typecheck and lint are clean.
- The **AI pipeline does not yet work on real sketches.** A probe with a simple 3-room sketch produced **1 room instead of 3** (single-line) and **14 walls / 1 unknown room** (double-line). The root cause is clear and fixable (see F1–F3).
- The **backend is a prototype**: in-memory storage, no auth, no job queue, open CORS, and a silent fallback to a fake AI when no key is set.
- The **web app is a demo shell**: users see only the first question and cannot answer questions in the UI; the full review/answer loop (the heart of the product) is not wired.
- **Nothing is committed to git.** One disk failure or bad command loses everything.

**Overall readiness for sale: ≈ 20%.** Estimated **14–18 weeks** with a small team (2 devs + part-time designer) to a paid public beta, following §6.

---

## 2. Scorecard (honest grades)

| Area | Grade | What's good | What's missing / weak |
|---|---|---|---|
| Documentation & planning | **A** | Complete spec, pipeline, schema, roadmap, testing, security docs | Tracking files moved into `docs/` (see F17) |
| HouseModel schema + validation | **A−** | JSON Schema, TS + Pydantic types, mirrored validators, 10 fixtures | No migrations folder yet; no JSON Patch versioning |
| 3D geometry core | **B** | Junctions (L/T/X/angled/curved), opening splitting, doors/windows/chajjas, slabs, plinth, flat roof + parapet, straight stairs; ~90 ms per fixture | Sloped roofs, stair types, columns/beams, balconies, site; no incremental rebuild; no disposal (F12) |
| Materials & realism | **D+** | 7 style presets, PBR parameters | Colour-only materials (no textures), no sun/time, no path tracing, no server/AI render |
| 2D/3D editor (web) | **C+** | Split view, undo/redo, locks, unit toggle, snapping, sketch overlay, GLB export | No question panel, no answer UI, no solver-backed edits, no level tabs, no E2E tests |
| AI pipeline — structure | **B−** | Clean stages, VLM interface + mock, grid overlay, preprocessing, parser (64 tests) | — |
| AI pipeline — **real-sketch accuracy** | **D** | Works on a single rectangle | T-junction rooms lost, double-line broken, wall thickness/kind wrong, dimension lines ignored (F1–F7) |
| Solver + question engine | **B−** | Least-squares, leave-one-out conflicts, null-space DOF check, R1–R10 | Graph built from endpoints only (F4); rooms lack `boundaryWalls` |
| Backend / API | **D** | Endpoints for the main flow exist and are tested | In-memory, no DB, no auth, no queue, no WebSocket, insecure defaults (F8–F11) |
| Testing & QA | **C** | 90 unit/integration tests, CI workflow | No golden set, no real sketches, no E2E, no visual regression, no load/security tests |
| Security & privacy | **D** | Upload size limit, VLM prompt says "text is data" | No auth, CORS `*` with credentials, no upload type check/re-encode, no rate limits |
| Ops / deploy | **D+** | Docker Compose, CI file, `.env.example` | No commits, no deployments, no monitoring, no backups |
| Business readiness | **E** | Pricing hypothesis, research | No accounts, billing, legal pages, landing page, onboarding, support |

---

## 3. What was verified (2026-12-03)

| Check | Result |
|---|---|
| JS/TS unit tests (schema 6, materials 2, geometry 3, web 2) | 13/13 pass |
| Python tests (schema 4, parser 64, solver 4, questions 2, pipeline 1, API 1, ml 1) | 77/77 pass |
| `pnpm typecheck` | 7/7 tasks pass |
| `ruff check` | clean |
| Geometry speed (10 fixtures) | 912 ms total (~91 ms each) — within 200 ms budget |
| **Pipeline probe A**: 3-room single-line sketch (outer box + 2 T-junction walls), labels + sizes | walls 6, **rooms 1 (expected 3)** |
| **Pipeline probe B**: same, no text | walls 6, **rooms 1** |
| **Pipeline probe C**: same, double-line walls | **walls 14, rooms 1 (type unknown), scale not found** |

Probe script: drawn with OpenCV and run through `run_sketch_pipeline` with a mock VLM giving correct room anchors. Keep it as a regression test (task V2-T3).

---

## 4. Flaws found — with fixes

Severity: **Critical** = blocks the core promise · **High** = blocks sale/security · **Medium** = quality · **Low** = polish.

### 4.1 AI pipeline

| # | Sev | Flaw | Where | Fix |
|---|---|---|---|---|
| F1 | **Critical** | Wall lines are not **noded** before `polygonize`. A wall that ends on the middle of another wall (T-junction — every interior wall) does not split it, so rooms are not closed and are lost. | `workers/sketchforge_workers/fusion.py:81-85` | Snap endpoints **onto segments** (not only onto other endpoints), then `shapely.ops.unary_union(lines)` to node all intersections, then `polygonize`. Split walls at the new nodes so the model has proper junctions. Add probe A/B as tests. |
| F2 | **Critical** | Double-line sketches are not handled: CV always reports `single_line` and `thickness_px=None`; each wall becomes two walls; the gap between them becomes sliver "rooms" or none. | `cv_extract.py:123-134` | Implement pair detection (`03-AI-PIPELINE.md` §3.3): find parallel partners with overlap > 60%, histogram the distances, collapse each pair to a centre-line with thickness. Set `line_style` from the result. |
| F3 | **Critical** | Every wall is created as `kind="exterior"`, `thickness=230`. Interior walls should be 115 mm (India default) and the outer boundary should be exterior. Wrong thickness → wrong room sizes and wrong clear-dimension maths. | `fusion.py:128-142` | After rooms are found, mark edges on the outer face as exterior; others interior with region default thickness (or measured thickness from F2). |
| F4 | **High** | Solver graph is built from wall **endpoints only**, so a T-junction node on the middle of a wall is not connected; the solver can pull an interior wall away from the wall it should touch. | `solver.py:24-46` | Depends on F1 (walls split at junctions). Also add a "point-on-wall" constraint for any remaining T contact. |
| F5 | **High** | Draft scale compares **clear** room sizes with **centre-line** pixel boxes and ignores wall thickness → systematic error ≈ one wall thickness per room (115–230 mm). | `fusion.py:93-111` | Convert clear → centre-line using thickness (`03` §6.5) before computing scale; reject outliers > 15% and flag them as conflicts. |
| F6 | **High** | VLM `dimension_texts` (dimension lines, overall sizes) are **ignored**; only room `written_size` is used. Many architects write sizes on dimension lines, not inside rooms. | `fusion.py` (no use of `dimension_texts`) | Implement `03` §6.4 association: bind each dimension text to the nearest parallel wall/span; add as `Dimension` constraints. |
| F7 | **Medium** | Openings use fixed widths (900 door / 1200 window) and the VLM's approximate centre; no CV evidence (wall gaps, door arcs, window symbols). Door/window positions will be off. | `fusion.py:212-256` | Add CV gap + arc detection (`03` §3.7–3.8), fuse with VLM by vote; read written opening sizes (e.g. "D1 3'", "W 4'x4'"); room-type defaults (toilet door 750 mm etc.). |
| F8 | **Medium** | VLM output schema has untyped arrays (`rooms: {"type":"array"}`), so the model can return any shape. No retry, no escalation to the stronger model, no timeout handling. Default model id is an old generation. | `vlm.py:10-25`, `vlm.py:50`, `vlm.py:93-104` | Full item schemas (`03` §4.4); retry once on error; escalate when mean confidence < 0.55 (`03` §4.5); update default model ids to current generation (Sonnet 5.5 / Opus 5.5) via env; log tokens and cost. |
| F9 | **Medium** | No text/furniture masking before line detection; long handwriting strokes or furniture lines can become walls in messier sketches. | `cv_extract.py:96-105` | Mask VLM text boxes + furniture regions before LSD; later the segmentation model (A1). |
| F10 | **Medium** | No paper auto-detection (only user corners), no grid-paper removal, no shadow handling beyond median flattening. | `preprocess.py:68-75` | Add largest-quad detection (`03` §2.2) and grid detection (§2.5); add phone-photo samples to golden set. |
| F11 | **Low** | Room↔label matching takes the first anchor inside a polygon; two labels in one room or a label slightly outside a room is not handled. | `fusion.py:153-160` | Hungarian matching on distance-to-polygon (`03` §6.2). |

### 4.2 Backend / security

| # | Sev | Flaw | Where | Fix |
|---|---|---|---|---|
| F12 | **High** | All data in Python dicts — lost on restart; no multi-instance. `schema.sql` exists but is unused. | `apps/api/app/main.py:27-31` | SQLAlchemy 2 + asyncpg on the existing DDL; storage on MinIO/S3; versions with `parent_id`. |
| F13 | **High** | No authentication or authorization on any route; `/solve` accepts any posted model and makes it the current version of whatever `projectId` it names. | `main.py:55-191`, `main.py:129-141` | Supabase JWT dependency; per-project ownership check; `/solve` only on a stored version (or validate posted model belongs to the caller's project). |
| F14 | **High** | CORS `allow_origins=["*"]` with `allow_credentials=True`. | `main.py:19-25` | Origins from env (web app URL only). |
| F15 | **High** | Missing `ANTHROPIC_API_KEY` silently switches to `MockVisionLLM`, which returns a fake bedroom for **any** image — breaks the "never invent silently" rule if it ever reaches production. | `main.py:34-37` | Mock only when `APP_ENV in {local, test}`; otherwise fail fast at startup. |
| F16 | **Medium** | Upload reads the whole file before the size check; no type sniffing, no re-encode, no EXIF strip. | `main.py:88-93` | Stream with a size cap; check magic bytes; decode + re-encode PNG server-side (strips EXIF/GPS); PDF → image in sandbox. |
| F17 | **Medium** | Analysis runs **inside the HTTP request** (10–60 s with a real VLM) — timeouts, no progress, no retry. | `main.py:96-118` | arq job queue + WebSocket progress (`05` §3.7, §4). |

### 4.3 Web app

| # | Sev | Flaw | Where | Fix |
|---|---|---|---|---|
| F18 | **Critical** | No question panel: the UI only prints the first question in the status bar; users cannot answer questions or confirm dimensions. The core loop "ask → solve → rebuild" is not usable. | `apps/web/src/app/page.tsx:127-152, 291-293` | Build the question panel (cards, why, default, skip, highlight targets) calling `/answer` and `/solve` (`02` §5 S4). |
| F19 | **High** | Dimension edits move walls directly, not through the solver; neighbours don't follow. | `store/modelStore.ts` (edit actions) | Solver-backed edits: patch → `/solve` (debounced 150 ms) → new version. |
| F20 | **Medium** | The 3D scene is rebuilt from scratch on every model change, and old geometries/materials are never disposed → GPU memory grows during editing. | `components/Viewport3D.tsx:12-15` | Dispose previous group in a `useEffect` cleanup; then incremental rebuild by element id (`04` §1.2). |
| F21 | **Medium** | API URL hard-wired to localhost fallback; no error states/retry UI; no loading progress. | `page.tsx:12, 135-152` | Env-required config; toasts; progress from WebSocket. |
| F22 | **Low** | Undo history stores whole model copies (memory heavy for big projects). | `store/modelStore.ts` | JSON Patch history (`05` §1.5). |

### 4.4 Project hygiene

| # | Sev | Flaw | Fix |
|---|---|---|---|
| F23 | **Critical** | **No git commits** — the whole project is untracked. | Commit now on a branch; push to a private remote. |
| F24 | **Medium** | `CLAUDE.md` and the 4 tracking files were moved into `docs/` (and `docs/CLAUDE.md` was updated to the new paths). But Claude Code only auto-loads `CLAUDE.md` from the project root (or `.claude/`), so in new sessions the documentation rules are not loaded automatically. | Add a root `CLAUDE.md` with one line: `@docs/CLAUDE.md` (import), or move `CLAUDE.md` back to root. |
| F25 | **Low** | pytest-asyncio loop-scope warning; Starlette TestClient httpx deprecation warning. | Set `asyncio_default_fixture_loop_scope = "function"` in `pyproject.toml`; follow Starlette guidance when upgrading. |

---

## 5. Pending work (from `TASK_TRACKER.md`) grouped for V2

| Group | Pending items | In V2? |
|---|---|---|
| Discovery | 10 architect interviews, 3 studios; golden set v0 (≥ 30 real sketches) | **Yes — blocking** |
| Editor | inline/solver-backed dimension edit, question panel, building facts wizard, level tabs, E2E | **Yes** |
| AI | F1–F11, segmentation model (A1) | F1–F10 yes; A1 after launch |
| Multi-storey | level tabs/ghost/copy, multi-sketch registration, stair types + fit check, sloped roofs, columns/beams, balconies/porch/compound/plot/north | Yes (sloped roofs: gable + hip only) |
| Realism | CC0 texture pipeline (KTX2), material picker, sun/HDRI/SSAO/night, landscape, browser path tracer, Blender worker, AI-enhance, camera presets | Yes except video and AI-enhance (V2.1) |
| Export/share | DAE, IFC4, PDF sheet, share links (GLB + DXF done) | Yes (IFC basic) |
| Launch | auth + RLS, projects/version UI, billing, quotas, watermark, orgs, observability, security review, load test, backups, onboarding, landing, legal | Yes (orgs → V2.1) |
| Advanced (P9) | elevation fusion, Vastu, furniture, variations, video, AR, plugins, collaboration, BOQ, voice/chat edit, mobile app | After launch, by user demand |

---

## 6. V2 delivery plan (to paid public beta)

Small team estimate (2 devs + part-time designer). Each stage ends with its checks passing and the tracking files updated.

### Stage 0 — Safety (day 1)
1. `git init` history: commit everything on `main`, push to a private remote (F23).
2. Restore root `CLAUDE.md` (F24).
3. Turn the 3 probes into failing tests (they document F1–F2).

### Stage 1 — Make the AI actually work (weeks 1–4)
1. F1 noding + wall splitting; F3 exterior/interior; F4 T-contacts → probes A/B pass (3 rooms).
2. F2 double-line pairing → probe C passes (3 rooms, thickness measured).
3. F5 clear→centre scale; F6 dimension-line association; F7 opening evidence; F8 typed schema + retry/escalation + current model ids; F9 text masking; F10 paper/grid detection; F11 matching.
4. **Golden set v0**: collect ≥ 30 real sketches (architects + paid sketch artists), draw ground truth in our editor, run `eval_golden.py` with the **real** VLM. Record baseline in `TEST_REPORT.md`.
5. Prompt iteration loop until: wall F1@loose ≥ 0.85, room label acc ≥ 0.85, dimension read ≥ 0.80 on golden dev.

**Gate:** probes pass; golden baselines recorded; cost/sketch ≤ $0.30; p90 draft ≤ 60 s.

### Stage 2 — The core loop in the UI (weeks 3–7, overlaps Stage 1)
1. Question panel + answer/skip + highlight (F18); confirm-dimensions batch card.
2. Solver-backed edits (F19); conflict UI ("written 12', walls add to 13'4" — which is right?").
3. Building facts wizard (levels, heights, plinth, openings, roof, north, style).
4. Review screen polish: confidence colours, "next issue" (Tab), sketch overlay opacity, keyboard shortcuts.
5. Level tabs + ghost; copy level; stair types + fit check; gable/hip roofs; balconies/porch/compound wall.
6. Dispose + incremental rebuild (F20); JSON Patch history (F22).
7. **Usability test** with 5 architects on their own sketches.

**Gate:** median time-to-correct ≤ 5 min; questions per sketch ≤ 10; E2E journeys 1–5 (`08` §4) green.

### Stage 3 — Real backend (weeks 5–9)
1. Postgres via existing DDL, storage on S3/MinIO, immutable versions (F12).
2. Supabase auth, ownership checks, RLS tests (F13); CORS from env (F14); fail-fast VLM config (F15); safe uploads (F16).
3. arq queue + WebSocket progress (F17); idempotent jobs; rate limits and quotas.
4. Observability: Sentry, OpenTelemetry traces per analysis, cost per analysis dashboard.

**Gate:** restart loses nothing; security checklist §8.3 clean; 50 concurrent analyses without errors.

### Stage 4 — Looks client-ready (weeks 8–12)
1. CC0 PBR texture pipeline (ambientCG/Poly Haven → KTX2) + material picker + 7 style presets using textures.
2. Sun from date/time/location + north; HDRI; tone mapping; SSAO; night mode; landscape basics.
3. Camera presets: two-point front elevation, corner, aerial.
4. Browser path-traced stills (three-gpu-pathtracer).
5. Server 4K render (Blender worker) for paid plans.
6. Blind rating by 5 architects ≥ 4/5 "client-ready".

### Stage 5 — Handoff & sharing (weeks 10–13)
1. DAE (SketchUp), IFC4 basic (storeys, walls with layers, openings, doors/windows, slabs, spaces), PDF presentation sheet with area statement.
2. Share links (view-only 3D + renders).
3. Validators in CI (gltf-validator, IfcOpenShell validate, ezdxf re-read).

### Stage 6 — Sell (weeks 12–16)
1. Plans, quotas, metering, watermark on free; **Razorpay** (India, GST invoices) + **Stripe** (global).
2. Projects list, version history/restore, duplicate.
3. Onboarding: sample sketch, 60-second guided tour, "how to sketch for best results" card.
4. Landing page, pricing page, docs/help centre, privacy policy, terms, refund policy, cookie notice.
5. Support: in-app chat/email, feedback button ("this wall is wrong" → `feedback` table, opt-in training).
6. Closed beta (20–50 architects) → fix list → public beta.

**V2.1 (right after launch):** AI-enhanced renders (geometry-locked), orbit video, org/firm accounts, Vastu overlay, segmentation model (A1).

---

## 7. Testing plan for V2

### 7.1 New automated tests (add to CI)

| Suite | Content | Gate |
|---|---|---|
| Pipeline probes | 3-room single-line, no-text, double-line, L-shape, angled, curved, room labels outside rooms, overlapping text | all must produce the expected room count and types |
| Synthetic regression set | 200 generated sketches from fixtures with known truth (via `07` §3 generator, v0 simple version) | wall F1@loose ≥ 0.9 on synthetic |
| Golden set (real) | ≥ 30 → 150 real sketches; dev/holdout split | `TEST_REPORT.md` targets; no metric drop > 2 pts |
| Solver | T-contacts, clear→centre with mixed thickness, conflict identification, locked nodes | 100% pass |
| API contract | schemathesis on OpenAPI | 0 failures |
| AuthZ | user A cannot read/patch/solve/export user B's project (every route) | 100% pass |
| Upload fuzzing | wrong types, polyglot files, huge dimensions, zero bytes, PDF bombs | no crash, correct 4xx |
| E2E (Playwright) | journeys 1–10 in `08` §4 | 100% pass (VLM mocked); nightly 10 real-VLM runs |
| Visual regression | fixtures × 3 cameras × 2 styles | reviewed diffs only |
| Exports | GLB validator, IFC validate + reopen, DXF re-read lengths ±1 mm | 100% pass |
| Performance | draft p90 ≤ 60 s; solve p90 ≤ 300 ms (60 walls); editor 60 fps on reference laptop | budgets met |
| Memory | 200 consecutive edits → GPU memory stable (F20) | no growth > 10% |
| Load | 100 concurrent analyses (mock VLM), 20 with real VLM | error rate < 1% |
| Accessibility | axe-core on all screens; keyboard-only flow for the question panel | no serious issues |
| Cross-browser | Chrome, Edge, Safari, Firefox; Android Chrome + iOS Safari for capture/view | smoke green |

### 7.2 Human testing
- **Usability**: 5 architects per stage from Stage 2; measure time-to-first-3D, time-to-correct, SUS ≥ 75.
- **Accuracy review**: weekly review of 20 random beta conversions (with consent) → new golden items.
- **Render quality**: blind A/B vs a human-made 3D elevation; target "as good or better" ≥ 60%.
- **Beta programme**: 20–50 architects, weekly feedback call, in-app feedback button.

---

## 8. Making it the best product in its category

### 8.1 Differentiators to protect (already designed — must ship in V2)
1. **Dimension-first solver** — written numbers win; conflicts are explained, not hidden.
2. **Targeted questions instead of manual tracing** — ≤ 10 answers for a typical house.
3. **Confidence everywhere** — architects trust what they can verify.
4. **One model → editable + photoreal + CAD/BIM export.**
5. **India-first defaults** (ft-in, 230/115 walls, chajjas, parapets, Indian materials).

### 8.2 Upgrades that make it clearly better than competitors
| Upgrade | Why it wins | When |
|---|---|---|
| **"Sketch tips" capture mode** on phone with live edge guide and quality score before upload | Better input = better output; fewer failed conversions | V2 |
| **Explain-why panel** for each AI guess ("I think this is a window because of the 3 thin lines") | Trust; faster correction | V2 |
| **Batch mode** for elevation studios (upload 10 sketches, queue, review one by one) | Studios are the highest-paying segment | V2.1 |
| **Geometry-locked AI renders** (depth/edge ControlNet + edge-IoU check) | Render tools drift; ours can't move a window | V2.1 |
| **Elevation sketch fusion** | No competitor does it | V3 |
| **Chat edits** ("make kitchen 1 ft wider", "add a balcony on the first floor front") → JSON Patch + solver | Speed for non-CAD users | V3 |
| **Vastu overlay** (advisory) | Strong demand in Indian residential | V2.1 |
| **Area statement + rough BOQ** | Architects need it for clients anyway | V3 |
| **SketchUp/Revit plugins** | Fits existing workflows | V3 |

### 8.3 Security & privacy checklist (must be clean before selling)
- [ ] Auth on every route + ownership checks + RLS tests
- [ ] CORS restricted; CSP, HSTS, secure cookies
- [ ] Upload sniffing, re-encode, EXIF/GPS strip, size streaming, PDF sandbox
- [ ] Rate limits and quotas; idempotency keys on paid jobs
- [ ] Secrets only in a secret manager; mock VLM impossible in production
- [ ] Signed, short-lived URLs; hashed share tokens
- [ ] Dependency + licence audit (no non-commercial model weights or datasets in production)
- [ ] Privacy policy (DPDP Act 2023), terms, sub-processor list (VLM provider, hosting), data deletion within 30 days, opt-in training only
- [ ] Backups + tested restore

---

## 9. Market-ready checklist (definition of "ready to sell")

### 9.1 Product
- [ ] A new user goes from sign-up to a client-ready render of **their own sketch** in ≤ 10 minutes without help.
- [ ] Golden holdout meets `TEST_REPORT.md` v1 targets.
- [ ] Conversion success (sketch → solved model) ≥ 70% in beta.
- [ ] Exports open correctly in SketchUp (DAE), AutoCAD (DXF), Revit/ArchiCAD (IFC).
- [ ] Works on the reference laptops (`08` §7), including integrated GPUs at reduced quality.

### 9.2 Business
- [ ] Pricing validated with ≥ 20 beta users (willingness to pay); free → paid conversion measured.
- [ ] Payments live: Razorpay (India, GST-compliant invoices, UPI/cards) + Stripe (global).
- [ ] Company registration, GST registration, bank account for payouts.
- [ ] Unit economics: AI + compute cost per conversion ≤ 15% of the price per conversion.
- [ ] Support process: help centre, email/chat, response target < 24 h.

### 9.3 Legal
- [ ] Terms of service, privacy policy, refund policy, acceptable-use policy.
- [ ] Data processing terms for firms; sub-processor list.
- [ ] Licence audit of every library, model, dataset, texture (CC0/MIT/Apache/BSD/LGPL-as-separate-process only, unless reviewed).
- [ ] Trademark search for the product name ("SketchForge 3D" is a working name).
- [ ] AI-generated render labelling for client presentations.

### 9.4 Go-to-market
- [ ] Positioning line: *"Your hand sketch → dimension-correct 3D house and client-ready renders in minutes."*
- [ ] Landing page with before/after examples (sketch → model → render), demo video (60–90 s), pricing, FAQ.
- [ ] 10 case studies from beta architects (with permission).
- [ ] Channels: architect communities and associations, architecture colleges (student plan), YouTube/Instagram reels showing sketch → 3D, LinkedIn, partnerships with 3D-elevation studios (white-label/bulk plan), referral credits.
- [ ] Launch sequence: closed beta → public beta (free tier + Pro) → Product Hunt / social launch → paid ads only after organic conversion is proven.
- [ ] KPIs tracked: sign-ups, activation (first solved model), first render, paid conversion, W4 retention, cost per conversion, NPS.

---

## 10. Release gates for V2 (all must pass)

1. All automated suites in §7.1 green.
2. Golden holdout ≥ targets; no regression > 2 points.
3. Usability: median time-to-correct ≤ 3 min; SUS ≥ 75.
4. Security checklist §8.3 complete; no high/critical findings.
5. Restore drill done; monitoring and alerts live.
6. Market-ready checklist §9 complete for Product, Legal and Payments.
7. `PROJECT_STATUS.md`, `TASK_TRACKER.md`, `TEST_REPORT.md`, `ARCHITECTURE.md` updated.

---

## 11. Top risks for V2

| Risk | Impact | Mitigation |
|---|---|---|
| Real-sketch accuracy stays low after F1–F10 | Product fails its promise | Golden set early; question engine absorbs uncertainty; segmentation model (A1) as plan B; "trace mode" fallback |
| VLM cost or latency too high | Margins / UX | Cache by image hash; smaller model first; tile only when needed; own model later |
| Architects don't trust AI | Low conversion | Confidence display, explain-why, locks, never-silent rule |
| Big players (Chaos/Veras, Autodesk, Snaptrude) add sketch-to-model | Competition | Speed + India focus + elevation studios segment + integrations |
| Small team overload | Delays | Strict stage gates; cut V2.1 items before cutting quality |
| Data loss (no commits today) | Catastrophic | Stage 0 today |
