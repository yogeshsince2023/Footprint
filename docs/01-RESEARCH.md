# 01 — Research: Sketch-to-3D for Architects

> Status: research report, v1 (2026-12-03).
> Scope: what already exists for turning a photo of a house sketch into a realistic, editable 3D model, where those tools fall short, and where a new product can be clearly better.
> Reading note: most of the market sources are vendor blogs and vendor-run "comparison" pages. Where a claim comes only from a vendor, it is marked **(vendor claim)**. Treat prices as indicative and re-check before any decision.

---

## 1. Executive summary

1. **The problem is real and only half-solved.** Turning a hand sketch into a 3D model is still mostly manual: an architect or a 3D modeller re-draws walls in CAD/SketchUp/Revit, then models openings, roofs, stairs, then sets up materials and lights, then renders. AI tools in 2025–2026 attack pieces of this, but no single product does the whole chain well.

2. **The market has split into two camps that do not meet.**
   - **"Pretty picture" tools** (Veras, LookX, ArchiVinci, mnml.ai, PromeAI, Gendo, Krea): sketch in, photorealistic *image* out. There is no 3D geometry. You cannot orbit, measure, or edit a wall.
   - **"Plan-to-model" tools** (Strukt AI, Sketch2Space, Vizcraft, RoomSketcher, Planner 5D, Cedreo, Aginera, Ritn3D): plan in, 3D model out. Geometry exists, but realism is game-like, and most of them read *clean digital plans* far better than hand sketches.

   The gap in the middle — **a real, editable 3D model that also looks photoreal, made straight from a rough hand sketch** — is the opportunity.

3. **Hand sketches are the weak point everywhere.** A 2026 review says no current AI tool reads hand-drawn sketches reliably; vendors who claim support do so loosely. The best published research (Sketch2BIM, Oct 2025) starts at about 83% wall accuracy on hand drawings and only reaches near-perfect after several rounds of *human correction*. So the winning product is not "fully automatic" — it is **"fast automatic first pass + very fast human correction"**.

4. **Tools draw what they see, not what is written.** If the sketch says 3.2 m but the line is drawn 4 m long, current tools model 4 m. Architects write dimensions on sketches for a reason. **Reading dimension text and solving geometry to match it** is a clear, under-served differentiator.

5. **Nobody fuses plan + elevation.** We found no product and no paper that takes a floor plan *and* a separate elevation sketch together to build one consistent 3D house. Today, elevation detail (roof shape, window heights, façade elements, parapets, balconies) is invented by the tool or added by hand.

6. **Regional fit is missing.** For the Indian market specifically: Vastu checks, feet-inch units, 230 mm / 115 mm brick walls, RCC frame structure, local façade materials (exposed brick, stone cladding, ACP, jaali, grills), and the common "3D front elevation" deliverable are barely served by global tools. Indian tools that exist are mostly template libraries or render-only.

7. **The technology to close the gap is available now**: multimodal LLMs that output structured JSON from a drawing, floor-plan segmentation models, a constraint solver, browser 3D (three.js/WebGPU, path tracing), and depth/edge-guided diffusion to make the 3D views photoreal while staying faithful to the geometry. IFC export is possible in the browser with web-ifc.

**Recommended positioning (to discuss):** *"Photo of a sketch → editable, dimension-correct 3D house + photoreal views in under 5 minutes, with a correction screen that takes seconds, and export to SketchUp/Revit/IFC."*

---

## 2. The workflow we want to remove

Typical manual path today, for one small house (single plot, G+1):

| Step | Who | What happens | Typical time (our estimate, to validate with architects) |
|---|---|---|---|
| 1 | Architect | Hand sketch of plan (and sometimes front elevation) | 30–90 min |
| 2 | Drafter / architect | Re-draw plan in AutoCAD to scale | 1–3 h |
| 3 | 3D modeller | Build walls, slabs, openings, stairs, roof in SketchUp/Revit | 3–8 h |
| 4 | 3D modeller | Façade detailing, materials, landscaping | 2–6 h |
| 5 | Visualiser | Lights, cameras, render in V-Ray/Lumion/Enscape/D5 | 2–8 h + render time |
| 6 | Everyone | Client changes → repeat steps 3–5 | hours per round |

Steps 2–5 are the target. The architect's sketch (step 1) is the creative part and should stay human.

The time estimates above are **our working assumptions**, not measured data. Validating them with 5–10 architects is the first item in the discovery plan (see `02-PRODUCT-SPEC.md` §11).

---

## 3. Market landscape

### 3.1 Category A — AI sketch-to-render (image out, no 3D)

These take a sketch or screenshot and produce a photoreal image with diffusion models. Very good for mood and client "wow", but output is a flat picture.

| Tool | What it does | Price signal | Notes |
|---|---|---|---|
| **Veras** (EvolveLAB, now part of Chaos) | AI render inside Revit/SketchUp/Rhino, plus a web app that accepts hand sketches | ~$17–29/mo annual, or ~$30–60/user/mo in older sources | Strongest for firms already modelling in BIM; uses existing geometry as guide |
| **LookX** | Architecture-tuned image generation, sketch-to-image, style references, custom-trained models, upscaling, video; SketchUp/Rhino plugins | From ~$20/mo or ~$199/yr; free tier | Lowest entry cost in this group |
| **ArchiVinci** | Flat-rate AI renderer | ~$79/mo, or ~$46/mo annual (sources disagree) | Unlimited renders model |
| **mnml.ai** | Credit-based, many architecture tools and CAD plugins | ~$29–119/mo | Credits per render |
| **PromeAI** | General creative suite with sketch rendering | ~$29–39/mo | Commercial use only on higher plan |
| **Gendo, Krea, MyArchitectAI, others** | Similar sketch/photo → render | ~$29/mo typical | Crowded space |

**Common limits:** no geometry; each image can re-imagine the building differently (windows move, proportions drift); no measurement; no consistent views from multiple angles; no export to CAD/BIM.

### 3.2 Category B — Plan-to-3D model (geometry out)

| Tool | Hand sketch? | Output | Notes |
|---|---|---|---|
| **Strukt AI** | Yes **(vendor claim)** — straightens lines, reads rooms | Editable 3D, walkable; GLB, BLEND, **IFC** **(vendor claim)**; inputs JPG/PNG/PDF/DWG | Their own blog says you still rebuild the "authoritative" model in Revit/ArchiCAD for documentation |
| **Sketch2Space** | Yes **(vendor claim)** — hand sketches and PDFs | 3D architectural model | Aimed at architects/developers; no independent reviews found |
| **Vizcraft** | Yes **(vendor claim)** — reads walls, openings, rooms from a photo | Styled/isometric **render** in ~1 min | From ~$19/mo; output leans to render, not editable model |
| **Aginera, MeltFlex, Floor-plan.ai, Edensign** | Claimed for some | 3D model / render | Mostly PDF/image plans; "accepts" ≠ "reads correctly" |
| **RoomSketcher** | **No** | 3D model from existing plans | Furniture not converted |
| **Ritn3D** | **No** (existing plans) | Renders; free tier 3/mo | |
| **Cedreo** | **No** — manual tracing over imported plan | Full 3D + renders | Contractor/home-builder focus |
| **Planner 5D** | "Room Scan" from photos of spaces | 2D/3D plans, CAD export | Image export not straightforward **(review)**; consumer-leaning |
| **Floorplanner** | No photo-to-plan found | 2D/3D, 360 views | Consumer/real-estate |

**Common limits found across sources:**
- **Proportion, not dimension** — models what is drawn, ignores written dimension strings.
- **Structure lost** — columns, beams, soffits rarely detected from plan; they disappear in 3D.
- **Multi-storey is manual** — floors are not auto-stacked or aligned (stairs, shafts, columns).
- **Not BIM-grade** — outputs are "for visualisation"; real BIM still rebuilt in Revit/ArchiCAD.
- **Realism is basic** — real-time game-style materials, not archviz quality.
- **Review step exists but is clunky** — most have a "correct walls/doors before 3D" step; quality of this UX varies and is rarely fast.

### 3.3 Category C — AI early-design / generative BIM

| Tool | What it does | Relevance |
|---|---|---|
| **Snaptrude** | Cloud BIM; AI agents generate floor plans from a room schedule or brief; editable, IFC export, two-way Revit sync **(vendor claim)**; ~$499/yr pro | Strong *editing* and BIM story; input is a brief, not a sketch |
| **Maket.ai** | Generates residential layout options from requirements; DXF export on paid plans; raised $3.4M | Generates *new* plans; does not convert an architect's own sketch |
| **Autodesk Forma** | Early-stage site/massing | Not covered by our searches; check separately |

These show what architects expect from an *editor* (parametric walls, IFC, Revit sync), but they **generate** designs rather than **respect** the architect's sketch. Many architects do not want AI to design for them; they want their own design digitised fast.

### 3.4 Category D — Generic image-to-3D AI (mesh out)

| Model | What it is | Licence signal |
|---|---|---|
| **Hunyuan3D 2.x / 2.5** (Tencent) | Image → textured mesh; developer report claims SOTA | "tencent-hunyuan-community" licence; model card gates EU; aggregators say EU/UK/KR excluded — **verify the LICENSE file** |
| **TRELLIS / TRELLIS 2** (Microsoft) | Image → 3D (mesh/Gaussians) | Reported as MIT — **verify in Microsoft repo** |
| **SAM 3D** (Meta) | Single image → 3D; beat TRELLIS on single buildings from satellite images (Dec 2025 paper) | Check licence |

**Verdict:** good for a quick "massing blob" or for furniture/props, **wrong** for architecture core geometry: meshes are not walls/slabs/openings, cannot be edited parametrically, dimensions are not reliable, and output does not export to BIM in a meaningful way. Useful as a **secondary** tool (props, landscape, decorative elements), not the core.

### 3.5 Category E — Research (what the science says)

**Floor plan recognition (raster → vector):**
- **CubiCasa5K** (2019): 5,000 floor plans, 80+ categories; standard dataset and multi-task baseline. Digital plans, not hand sketches.
- **RoomFormer** (CVPR 2023), **PolyRoom** (2024): room polygons as "object queries". PolyRoom was designed for point clouds; on CubiCasa5K it scores much lower than RoomFormer (54.1 vs 83.5 room score, per Raster2Seq's table).
- **Raster2Seq** (Feb 2026): rooms as autoregressive polygon sequences; reports top scores on Structured3D and CubiCasa5K.
- **CAGE** (NeurIPS 2025): edge-continuity network, robust reconstruction.
- **Multi-unit plan reconstruction** (arXiv 2408.01526): DeepLabV3+ wall segmentation + YOLO openings, 7 classes, code public.
- **FloorplanVLM** (Feb 2026): a vision-language model that directly outputs structured JSON (coordinates, curvature), enforcing connected walls and closed rooms.
- **Vectorisation study** (arXiv 2608.25608, verify): VLM-based wall F1 0.81 at loose threshold, 0.47 at strict; rooms 0.71; openings 0.75. Lesson: **LLM/VLM output is good at topology, weak at precise coordinates** → combine with classic geometry/CV for snapping.

**Hand sketch specific:**
- **Sketch2BIM** (arXiv 2510.20838, Oct 2025): GPT-5-based multi-agent pipeline. Phase 1: sketch → JSON layout (walls, doors, windows, rooms) refined with **human feedback**; Phase 2: JSON → Python scripts → Revit BIM. Tested on 10 hand drawings incl. curved and non-rectilinear walls. Openings right first pass; walls start ~83% and reach near-perfect after a few feedback rounds; P/R/F1 > 0.83. **This is the closest published blueprint to our product, and it confirms human-in-the-loop is the right design.**
- **Text2BIM** (arXiv 2408.08054): text → BIM via LLM agents (same family of ideas).

**Perspective / elevation sketch → 3D:**
- **Vitruvio** (2022): single perspective sketch → building mass (occupancy network), open source.
- **Sketch2CAD** (EPFL, 2023): sketch → parametric solids built in Rhino Grasshopper. Key argument: buildings are better described as simple solids than as voxels/meshes — supports a **parametric** approach.
- **Facade pipeline for Japanese houses** (arXiv 2603.16612, 2026): rough sketch → generated façade image → image-to-3D → Grounded-SAM segments parts on the mesh.
- **Gap:** we found **no work that combines a plan with separate elevation drawings** into one consistent model.

**Rendering:**
- **three-gpu-pathtracer**: physically based path tracing in three.js (WebGL2), supports standard/physical materials, area lights, environment maps, interior demos. No WebGPU support yet (open request).
- **three.js WebGPURenderer**: production WebGPU renderer; WebGPU now in major browsers.
- **WebGPU + OpenPBR path tracer** (research, 2024): shows the direction but not production-ready.

**BIM/IFC in the browser:**
- **web-ifc** (That Open Company): read **and write** IFC at near-native speed via WebAssembly.
- **@thatopen/components** v3: current recommended stack (MIT per third-party guide; older IFC.js packages were AGPL — **check exact version licence**). `web-ifc-three` is deprecated.

### 3.6 Category F — Indian market specifics

- Tools seen: **Plan7Architect** (plans, elevations, sections, 3D; positioned as cheaper than heavy CAD/BIM), **Cadbull AI** (renders, AI floor plans, Vastu reports; from $9.99), **Elevations by ONGRID Design** (sketch → elevation, "understands Indian materials", 3 free/day), Vastu floor-plan generators (incl. open-source GitHub projects), mobile apps like Build It Home.
- A vendor guide admits most "AI floor plan" tools in India are **template libraries**, not real recognition.
- Large **services** market: IndiaMART listings show human-made 3D elevations at around ₹8,000 per design, plus per-sq-ft pricing. This is the price a tool competes against and also a channel (these service firms are potential customers).
- Vastu: vendor sources claim 60–78% of buyers in some regions treat Vastu as a hard filter. **Unverified**, but directionally consistent with industry experience.

---

## 4. Feature comparison matrix

Legend: ✅ good · 🟡 partial / claimed · ❌ no · ? unknown

| Capability | Render tools (A) | Strukt / Sketch2Space | Vizcraft | RoomSketcher / Cedreo | Snaptrude | Image-to-3D (D) | **Our target** |
|---|---|---|---|---|---|---|---|
| Reads rough hand sketch | 🟡 (as image) | 🟡 | 🟡 | ❌ | ❌ | 🟡 | ✅ |
| Uses written dimensions | ❌ | ? | ❌ | ❌ (manual) | n/a | ❌ | ✅ |
| Real editable geometry | ❌ | 🟡 | ❌ | ✅ | ✅ | ❌ (mesh) | ✅ |
| Fast correction UI | n/a | 🟡 | ❌ | n/a | n/a | ❌ | ✅ (core) |
| Plan + elevation fusion | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| Multi-storey auto-stack | ❌ | ? | ❌ | 🟡 manual | ✅ | ❌ | ✅ |
| Structure (columns/beams) | ❌ | ❌ | ❌ | 🟡 manual | 🟡 | ❌ | 🟡 → ✅ |
| Photoreal output | ✅ | ❌ | 🟡 | 🟡 | ❌ | ❌ | ✅ |
| Same building in every view | ❌ | ✅ | 🟡 | ✅ | ✅ | ✅ | ✅ |
| Export SKP / IFC / DXF / GLB | ❌ | 🟡 | ❌ | 🟡 | ✅ | 🟡 GLB | ✅ |
| Regional (Vastu, Indian materials, ft-in) | 🟡 some | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| Works in browser / mobile capture | ✅ | ✅ | ✅ | ✅ | ✅ | 🟡 | ✅ |

---

## 5. Gaps — what nobody does well

Ranked by how much they matter to an architect (our judgement; validate in interviews).

1. **Reliable reading of messy hand sketches.** Pencil shading, double lines, overshooting corners, crossed-out parts, text in the middle of rooms, furniture doodles, hatching, perspective skew from phone photos, uneven lighting.
2. **Dimension-aware geometry.** Read "12'×14'", "3200", "10'6\"" and solve the plan so that walls *match the written numbers*, keeping the drawn shape as a hint only. Flag conflicts ("drawn 4 m, written 3.2 m — which is right?").
3. **Correction speed.** The first pass will be ~80–90% right. The product is won or lost on how fast an architect can fix the rest: click-to-fix, drag-to-snap, "this is a window not a door", keyboard shortcuts, side-by-side sketch overlay with confidence colours.
4. **One model, both editable and photoreal.** Render tools look great but have no model; model tools are editable but look like games. Our approach: parametric model is the truth → real-time PBR view for editing → path-traced or AI-enhanced final render **constrained by the model's depth/edges/segmentation** so the photo matches the model exactly.
5. **Plan + elevation fusion.** Use the elevation sketch to set floor heights, sill/lintel heights, roof type and pitch, parapet, chajja (sunshade), balcony railings, façade materials.
6. **Multi-storey and structure.** Auto-stack floors, align stairs and shafts, infer column grid from wall junctions (RCC frame), add slabs, beams, chajjas, parapets automatically.
7. **Customisation that keeps quality.** Swap materials (one click "exposed brick / white plaster / stone"), window styles, railing styles, roof types, lighting time-of-day, furniture auto-fill per room type, landscape/plot.
8. **Clean professional handoff.** Export to SketchUp (.skp), Revit via IFC, DXF/DWG 2D plans with dimensions, GLB for web/AR, high-res renders and walkthrough video.
9. **Regional packs.** Vastu compass checks and suggestions, Indian units and wall standards, local material and façade libraries, the "3D front elevation" deliverable format clients expect.
10. **Trust and transparency.** Show confidence per element, never silently invent; keep a revision history; let the architect lock elements so AI never changes them.

---

## 6. Opportunity and positioning

### 6.1 Who it is for
- **Primary:** small and mid-size architecture practices and independent architects (especially in India and similar markets) who sketch by hand and outsource or spend hours on 3D.
- **Secondary:** interior designers, civil engineers/contractors doing house design, 3D-elevation service studios (they do this work for a living and would pay to do it 5× faster), real-estate developers for pre-sales visuals.

### 6.2 What makes it unique (proposed)
1. **Dimension-first solver** — written numbers win over drawn lengths.
2. **Plan + elevation fusion** — first product to do it.
3. **"Fix in seconds" correction screen** — confidence heat-map over the original sketch, one-click fixes.
4. **Geometry-locked photoreal** — AI renders that cannot move a window, because they are conditioned on the real 3D model.
5. **Regional intelligence** — Vastu, Indian materials, ft-in, RCC frame defaults (switchable to other regions).
6. **Real handoff** — SKP/IFC/DXF/GLB, not just images.

### 6.3 What we deliberately do **not** do (proposed anti-goals)
- Not an AI that *designs* houses for the architect (Maket/Snaptrude territory).
- Not a full BIM authoring tool replacing Revit/ArchiCAD; we export to them.
- Not a construction-drawing or permit-submission tool (at least in v1).
- Not "fully automatic with no review" — that promise fails on hand sketches.

### 6.4 Ease of use targets (proposed)
- Photo to first 3D in **< 60 seconds**.
- Typical correction **< 3 minutes** for a G+1 house.
- First photoreal exterior render in **< 5 minutes** end-to-end.
- Zero CAD knowledge required to get a client-ready image; full precision available for those who want it.

---

## 7. Technology findings that shape the design

| Problem | What research shows | Implication for us |
|---|---|---|
| Read topology (which walls, rooms, openings) | VLMs (GPT-5-class, FloorplanVLM) produce good structured JSON; topology is strong | Use a multimodal LLM for semantic reading + JSON schema |
| Exact coordinates | VLM coordinate precision is weak (F1 drops sharply at strict thresholds) | Snap with classic CV (line detection, Hough/LSD, skeletonisation) + segmentation model (trained on CubiCasa-style data + synthetic hand-drawn data) |
| Dimensions | Not handled by current tools | OCR (handwriting) for dimension text + constraint solver (least squares) |
| Hand-sketch robustness | ~83% walls first pass in Sketch2BIM | Human-in-the-loop correction UI is a core feature, not an afterthought |
| Elevation → 3D | Single-view methods exist (Vitruvio, Sketch2CAD); parametric solids beat meshes | Parametric façade parameters inferred from elevation (heights, roof, openings), not mesh generation |
| Realistic rendering | three.js PBR in real time; path tracer in WebGL2; WebGPU now broadly supported | Real-time editor + progressive path-trace for stills; optional server-side Blender Cycles for 4K/video |
| AI photoreal | Diffusion renders look great but drift | Condition diffusion on depth + edge + segmentation passes rendered from our model (ControlNet-style) |
| BIM export | web-ifc writes IFC in browser | IFC4 export from our parametric model; check licence of chosen That Open version |
| Props/furniture | Image-to-3D models (Hunyuan3D, TRELLIS, SAM 3D) | Use only for optional props; check licences (Hunyuan regional exclusions) |

---

## 8. Market signals

- Architectural rendering software: ~USD 3 B (2025) → ~USD 8 B (2035), ~10% CAGR (Market Research Future). Broader visualisation + 3D rendering: USD 4.3 B (2025) → 16 B (2034), ~15.7% CAGR (IMARC). Technavio projects ~21.6% CAGR 2024–29. Scopes differ; do not compare directly.
- AI adoption: Chaos 2026 report (800 architects) says adoption is growing but most firms are early-stage. Enscape/Architizer survey (2023, 2,000+ respondents): 55% embracing or experimenting with AI. Both are vendor-linked surveys.
- Pricing anchors: render tools ~$20–80/mo; plan-to-3D tools ~$19–50/mo; BIM-lite ~$500/yr; Indian human 3D elevation services ~₹8,000/design.

---

## 9. Risks

| Risk | Why it matters | Mitigation idea |
|---|---|---|
| Accuracy on very messy sketches | Bad first pass kills trust | Correction UI, confidence display, "sketch tips" guide, guided capture |
| LLM API cost per conversion | Margin | Cache, use smaller models for easy steps, run own segmentation model |
| Model licences | Commercial use blocked in some regions | Prefer MIT/Apache; legal review of every model and dataset (CubiCasa5K licence is non-commercial — verify) |
| Big players add this feature (Chaos/Veras, Autodesk, Snaptrude) | Competition | Move fast on niche: hand sketch + regional + fusion; integrate *with* them via export |
| Architects' IP concerns | Sketches are client work | Clear data policy, no training on user data without opt-in, delete on request |
| GPU cost for rendering | Margin | Browser-side real-time + path tracing on user GPU; server render only for paid 4K/video |

---

## 10. Open questions (owner answered the core flow on 2026-12-03 — see `02-PRODUCT-SPEC.md` §1.1; the rest stay open in `PROJECT_STATUS.md`)

1. **Input type:** mostly top-down floor plans? Do architects you know also draw front elevations or perspective sketches they want used?
2. **Market:** India first? Which city/region and which type of client (independent architects, 3D-elevation studios, builders)?
3. **Platform:** web app first (my default), or do you need a mobile app / desktop plugin (SketchUp, Revit) early?
4. **Output priority:** for the first version, which matters more — the photoreal exterior "3D elevation" image, or the editable model exported to SketchUp/Revit?
5. **Team and budget:** who will build it (you alone, a small team), which languages are you comfortable with, and is there budget for paid AI APIs and cloud GPUs?
6. **Business model:** subscription SaaS, pay-per-conversion, or a service studio using the tool internally?
7. **Interior:** exterior only for v1, or interiors (furniture, materials per room) too?

---

## 11. Sources

**Market / tools**
- [Best AI Floor Plan to 3D Render Tools in 2026 — renderahouse](https://www.renderahouse.com/compare/best-ai-floor-plan-to-3d-render-tools)
- [Best AI Tools to Turn a 2D Floor Plan Into 3D — kispo.ai](https://www.kispo.ai/blog/best-ai-floor-plan-to-3d-tools)
- [Hand-Drawn Floor Plan to 3D with AI — Vizcraft](https://vizcraft.ai/blog/posts/hand-drawn-floor-plan-to-3d)
- [Best AI Floor Plan to 3D Tools in 2026 — Vizcraft](https://vizcraft.ai/blog/posts/best-ai-floor-plan-to-3d-tools-2026)
- [Free AI Floor Plan to 3D Converter — Aginera](https://aginera.ai/tools/floor-plan-to-3d)
- [Best AI Floor Plan to 3D Tools in 2026 (7 Tested) — Ritn3D](https://www.ritn3d.com/blog/best-ai-floor-plan-to-3d-tools-2026/)
- [Best AI Tools to Convert 2D Floor Plans to 3D — Strukt AI](https://www.struktai.work/blog/best-ai-tools-2d-floor-plans-3d)
- [Turn a Hand-Drawn Floor Plan Into a 3D Model — Strukt AI](https://www.struktai.work/blog/hand-drawn-floor-plan-to-3d)
- [Sketch2Space](https://sketch2space.com/)
- [Turn Any Floor Plan Into a 3D House With Claude — mavgpt](https://mavgpt.ai/resources/claude-floor-plan-to-3d-house)
- [Floor Plan to 3D Model: 13 Free AI Tools Compared — MeltFlex](https://www.meltflexai.com/blog/2d-floor-plan-to-3d-model-ai)
- [Floor Plan to 3D: 10 AI Tools Compared — Archome AI](https://archome.ai/blog/best-floor-plan-to-3d-tools-2026)
- [How AI Turns a Floor Plan Into a 3D Visual — kispo.ai](https://www.kispo.ai/blog/how-ai-turns-a-floor-plan-into-a-3d-visual)
- [Floor Plan to 3D Model: Top AI Converters — Hyper3D](https://hyper3d.ai/blog/floor-plan-to-3d-model)
- [How To Use AI To Convert Hand-drawn Floor Plans — Alibaba insights](https://www.alibaba.com/product-insights/how-to-use-ai-to-convert-hand-drawn-floor-plans-into-editable-3d-home-models.html)
- [Planner 5D vs Floorplanner — Capterra](https://www.capterra.com/compare/164017-164022/FloorPlanner-vs-Planner-5D)
- [Planner 5D vs Floorplanner — designfiles](https://blog.designfiles.co/planner-5d-versus-floorplanner/)
- [Cedreo vs Planner 5D](https://cedreo.com/compare/planner-5d/)
- [Top 10 AI Rendering Software for Architects 2026 — Gendo](https://gendo.ai/blog/top-10-ai-rendering-software-architects-2026)
- [Hand Sketch to Render with AI — renderahouse](https://www.renderahouse.com/tools/hand-sketch-to-render)
- [AI Rendering on a Budget — renderahouse](https://www.renderahouse.com/blog/ai-render-tools-small-architecture-studios-budget)
- [Best AI for Photorealistic Architectural Renders — Krea](https://www.krea.ai/blog/best-ai-photorealistic-architectural-renders)
- [Best AI Rendering Tools for Architects — Maverickframe](https://maverickframe.com/blog/best-ai-rendering-tools/)
- [11 Best AI Architecture Rendering Tools — aideco](https://www.aideco.us/blog/best-ai-architecture-rendering-tools)
- [Snaptrude vs Revit](https://www.snaptrude.com/vs/revit)
- [Top 18 AI tools for architects in 2026 — Snaptrude](https://www.snaptrude.com/blog/top-18-ai-tools-for-architects-in-2026)
- [Snaptrude's AI platform — Dezeen](https://www.dezeen.com/2025/10/15/snaptrudes-ai-platform-architects/amp/)
- [AI floor plan generators: future or hype — Maket](https://maket.ai/blog/ai-floor-plan-generators-the-future-of-home-design-or-just-hype)
- [Maket secures $3.4M — BetaKit](https://betakit.com/?p=395893)
- [Best AI Floor Plan Generators in 2026 — fast.io](https://fast.io/resources/best-ai-floor-plan-generators-2026/)

**India**
- [AI architecture in India — studiomatrx](https://www.studiomatrx.org/guides/ai-architecture-india)
- [AI floor plan generator guide — studiomatrx](https://www.studiomatrx.org/guides/ai-floor-plan-generator)
- [Plan7Architect for India — The Architects Diary](https://thearchitectsdiary.com/10-reasons-why-plan7architect-is-a-strong-fit-for-indias-architecture-market/)
- [Cadbull AI for architects](https://ai.cadbull.com/for/architects)
- [Elevations by ONGRID Design — Product Hunt](https://www.producthunt.com/p/elevations-by-ongrid-design)
- [3D Architectural Modelling Services — IndiaMART](https://m.indiamart.com/impcat/3d-architectural-modelling.html)
- [AI architecture tools in India — SourceForge](https://sourceforge.net/software/ai-architecture/india/)

**Market reports**
- [AI in Architecture Report 2026 — Chaos](https://www.chaos.com/ai-in-architecture-report-2026)
- [What Architects Expect From AI Tools in 2026 — ArchDaily](https://www.archdaily.com/1040024/what-architects-expect-from-ai-tools-in-2026)
- [State of Archviz 2025 — Enscape](https://blog.enscape3d.com/2025-state-of-archviz-report-insights)
- [Future of architectural visualization — Architizer](https://architizer.com/blog/?p=182176)
- [Architectural Rendering Software Market — Technavio](https://www.technavio.com/report/architectural-rendering-software-market-industry-analysis)
- [3D Rendering market — Research and Markets](https://www.researchandmarkets.com/report/3d-rendering)

**Research papers**
- [Sketch2BIM — arXiv 2510.20838](https://arxiv.org/pdf/2510.20838)
- [Sketch2BIM — ScienceDirect version](https://www.sciencedirect.com/science/article/abs/pii/S0926580526002256)
- [Text2BIM — arXiv 2408.08054](https://arxiv.org/pdf/2408.08054v2.pdf)
- [BIMgent — arXiv 2506.07217](https://arxiv.org/html/2506.07217v2)
- [Pano2BIM — arXiv 2611.00097](https://arxiv.org/pdf/2611.00097)
- [CubiCasa5K — arXiv 1904.01920](https://arxiv.org/pdf/1904.01920.pdf)
- [CubiCasa5k improved fork — GitHub](https://github.com/BKousha/CubiCasa5k)
- [floorplan-detection — GitHub](https://github.com/xmarva/floorplan-detection)
- [Multi-Unit Floor Plan reconstruction — arXiv 2408.01526](https://arxiv.org/pdf/2408.01526)
- [MuraNet — arXiv 2309.00348](https://arxiv.org/pdf/2309.00348)
- [Semantic 3D models from 2D floor plans — arXiv 2306.01642](https://arxiv.org/pdf/2306.01642)
- [Floor plan object detection with super-resolution — arXiv 2112.09844](https://arxiv.org/pdf/2112.09844)
- [TUM mixed-use layouts thesis](https://mediatum.ub.tum.de/doc/1748704/1748704.pdf)
- [RoomFormer — CVPR 2023](https://openaccess.thecvf.com/content/CVPR2023/papers/Yue_Connecting_the_Dots_Floorplan_Reconstruction_Using_Two-Level_Queries_CVPR_2023_paper.pdf)
- [PolyRoom — arXiv 2407.10439](https://arxiv.org/html/2407.10439v1)
- [Raster2Seq — arXiv 2602.09016](https://arxiv.org/html/2602.09016v1) · [project page](https://cornell-vailab.github.io/Raster2Seq/)
- [CAGE — arXiv 2509.15459](https://arxiv.org/html/2509.15459v2)
- [FloorplanVLM — arXiv 2602.06507](https://arxiv.org/html/2602.06507)
- [Floorplan vectorization readout study — arXiv 2608.25608](https://arxiv.org/pdf/2608.25608)
- [FloorplanQA — arXiv 2507.07644](https://arxiv.org/html/2507.07644v2)
- [VLM floor plans for navigation — arXiv 2409.12842](https://www.arxiv.org/pdf/2409.12842)
- [SIM 2.0 — eScholarship](https://escholarship.org/content/qt13c513j2/qt13c513j2.pdf)
- [Vitruvio — arXiv 2210.13634](https://arxiv.org/pdf/2210.13634v2.pdf)
- [Sketch2CAD — arXiv 2309.16850](https://arxiv.org/pdf/2309.16850)
- [Facade sketch to 3D houses — arXiv 2603.16612](https://arxiv.org/pdf/2603.16612)
- [Stanford CS231A building envelope from sketches](https://web.stanford.edu/class/cs231a/prev_projects_2022/CS231A_Project__2__.pdf)
- [SAM 3D for buildings — arXiv 2512.22452](https://arxiv.org/html/2512.22452)
- [SF-Recon — ISPRS Annals 2026](https://isprs-annals.copernicus.org/articles/XI-2-2026/303/2026/)
- [Gaussian Building Mesh — arXiv 2501.00625](https://arxiv.org/html/2501.00625v3)
- [Single-view 3DGS — Scientific Reports](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12117079/)

**3D / rendering / BIM tech**
- [three-gpu-pathtracer — GitHub](https://github.com/gkjohnson/three-gpu-pathtracer) · [WebGPU issue #547](https://www.github.com/gkjohnson/three-gpu-pathtracer/issues/547)
- [WebGPU path tracer with OpenPBR — arXiv 2407.19977](https://arxiv.org/html/2407.19977v1)
- [WebGPU in major browsers — web.dev](https://web.dev/blog/webgpu-supported-major-browsers.md.txt)
- [WebGPU + Three.js migration guide 2026 — Utsubo](https://www.utsubo.com/blog/webgpu-threejs-migration-guide)
- [web-ifc — That Open Engine](https://github.com/ThatOpen/engine_web-ifc) · [docs](https://thatopen.github.io/engine_web-ifc/docs)
- [web-ifc-three (deprecated)](https://github.com/ThatOpen/web-ifc-three)
- [three.js IFC viewer skill guide (licence notes)](https://skills.sh/openaec-foundation/three.js-claude-skill-package/threejs-impl-ifc-viewer)
- [Hunyuan3D-2 licence — Hugging Face](https://huggingface.co/tencent/Hunyuan3D-2/blob/main/LICENSE)
- [Hunyuan3D 2.5 report — arXiv 2506.16504](https://web3.arxiv.org/pdf/2506.16504)
- [TRELLIS commercial-use issue — GitHub](https://github.com/microsoft/TRELLIS/issues/305)
