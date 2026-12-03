# 02 — Product Specification

> Status: v1 draft, 2026-12-03. Items marked **[owner call]** were decided by the project owner; items marked **[default]** are sensible defaults chosen while writing, open to change.

---

## 1. Vision

An architect photographs a hand sketch. Within a minute the tool understands it — walls, bedroom, kitchen, toilet, doors, windows, stairs — and shows a draft 3D. It then asks only the questions it really needs (dimensions first, then floor height, roof, floors, materials). Answers turn the draft into a **dimension-correct, editable, photoreal 3D house** that can be customised and exported.

**One sentence:** *From sketch to client-ready 3D in minutes, with the architect in control.*

### 1.1 The core flow [owner call]

```
 1. UPLOAD        photo / scan / PDF of sketch (plan; optional elevation)
        ↓
 2. ANALYSE       AI finds walls, rooms (bedroom, kitchen…), doors, windows, stairs, text, dimensions
        ↓
 3. DRAFT         instant draft 3D from drawn proportions + 2D overlay on the sketch
        ↓
 4. ASK DIMENSIONS  confirm dimensions read from the sketch; ask for missing ones
        ↓
 5. SOLVE         constraint solver makes geometry match the numbers
        ↓
 6. ASK THE REST  floors, heights, roof, plot, north, style… (only what is missing)
        ↓
 7. BUILD 3D      proper 3D model: walls, openings, slabs, stairs, roof, façade
        ↓
 8. CUSTOMISE     materials, styles, furniture, lighting, landscape — live
        ↓
 9. RENDER        realistic views, walkthrough video
        ↓
10. EXPORT/SHARE  GLB, DAE (SketchUp), IFC (Revit/ArchiCAD), DXF, PNG/MP4, client link
```

The user can jump back to any step. Every step creates a new model version (undo is always possible).

---

## 2. Users

| Persona | Who | Pain today | What they need from us |
|---|---|---|---|
| **P1 Independent architect** (primary) | 1–5 person practice, sketches by hand, outsources or spends evenings on 3D | 1–3 days to get a 3D elevation for a client meeting | Client-ready 3D the same day, editable |
| **P2 3D-elevation studio** | Small firm selling "3D front elevation" / walkthroughs (₹5k–20k per job) | Each job = hours of SketchUp/3ds Max + render | 5× throughput, consistent quality |
| **P3 Civil engineer / contractor** | Designs simple houses for clients | Cannot model 3D at all | Easy flow, no CAD skills |
| **P4 Interior designer** | Works from builder plans | Re-draws plans to start | Plan → shell model fast, then interiors |
| **P5 Homeowner** (later) | Has a sketch from an architect | Cannot visualise | View-only share link, simple tweaks |

---

## 3. Inspiration from existing tools — and how we go further

| From | We take | We do better |
|---|---|---|
| **Veras / LookX / ArchiVinci** | Stunning AI render quality, style presets, one-click "make it real" | AI render is **locked to the 3D model** (depth/edge/segmentation guided) — windows never move between views; plus real geometry |
| **Strukt AI / Sketch2Space** | Photo of a hand plan → editable model; IFC/GLB export | **Dimension-first solver**, **question engine**, fast correction UI, confidence display, multi-storey + structure |
| **Vizcraft** | Speed (~1 min), simple UX | Output is a full model, not just an isometric image |
| **RoomSketcher / Cedreo / Planner 5D** | Mature 2D/3D editor, furniture libraries, 360 views | No manual tracing — AI does the tracing; architect-grade precision |
| **Snaptrude** | Real BIM editing, IFC, Revit sync | We start from the architect's **own sketch**, not a brief; much simpler UI |
| **Maket.ai** | Fast generation of options | We do not design for the architect; optional "variations" only on façade/materials |
| **Sketch2BIM (research)** | VLM → JSON layout → human feedback loop → BIM script | Productised loop with targeted questions instead of free-form feedback |
| **Enscape / Lumion / D5** | Real-time realistic rendering, sun/time-of-day | In the browser, no install, no GPU-heavy desktop needed |
| **Indian elevation services** | The "3D front elevation" deliverable format clients expect | Same output in minutes, with Indian materials and Vastu checks |

---

## 4. Feature list by release

Legend: **MVP** = first usable release · **V1** = paid launch · **ADV** = advanced/later

### 4.1 Input & capture
| Feature | Release |
|---|---|
| Upload JPG/PNG/HEIC/PDF (first page) up to 25 MB | MVP |
| Phone capture page (QR code from desktop → phone camera → upload) with edge detection guide | V1 |
| Auto perspective correction, deskew, shadow/lighting removal, crop | MVP |
| Multiple sketches per project, each tagged: `plan` (with level), `elevation` (front/back/left/right), `section`, `site` | V1 |
| Single-line and double-line sketches | MVP |
| Graph paper / grid detection (use grid as scale) | V1 |
| Multi-page PDF, CAD-exported PNG, DWG/DXF import (clean plans) | ADV |

### 4.2 Analysis (AI)
| Feature | Release |
|---|---|
| Detect walls (exterior/interior), junctions, wall thickness (double-line) | MVP |
| Detect openings: door (single/double/sliding), window, ventilator, open archway | MVP |
| Read room labels in handwriting ("BED", "M.BED", "KIT", "TOI", "W.C.", "DINING", "PUJA", "PASSAGE"…) and classify room types | MVP |
| Detect stairs (direction, landing), lift/duct shafts | V1 |
| Read dimension text: `12'×14'`, `12'-6"`, `3600`, `3.6 m`, `10x12` | MVP |
| Detect north arrow, plot boundary, road side, car parking, compound wall | V1 |
| Detect furniture symbols (bed, sofa, WC, sink) → use as room-type evidence and optional 3D furniture | V1 |
| Detect columns (filled squares), beams (dashed lines) | V1 |
| Confidence score per element; uncertain elements highlighted | MVP |
| Elevation sketch analysis: floor lines, roof shape, opening positions/heights, balconies, façade features | ADV |

### 4.3 Question engine
| Feature | Release |
|---|---|
| Scale question if no dimension readable ("Give me any one real length") | MVP |
| Confirm OCR-read dimensions (one screen, editable list) | MVP |
| Ask missing room dimensions, room-by-room, click-on-room UI | MVP |
| Conflict questions ("Bedroom is written 12' but the walls add up to 13'4". Which is right?") | MVP |
| Building facts: number of floors, floor-to-floor height, slab thickness, wall thickness defaults, plinth height | MVP |
| Openings: door/window standard sizes, sill/lintel heights (with regional defaults) | MVP |
| Roof: flat with parapet / sloped (gable, hip, mono) / mixed; pitch | V1 |
| Site: plot size, setbacks, road side, north direction | V1 |
| Style & materials: façade style presets, wall finish, roof finish, window frames | V1 |
| Every question shows *why* it is asked and a default; "Skip — use default" always available | MVP |
| Voice answers ("bedroom is twelve by fourteen") | ADV |

### 4.4 2D review & correction editor
| Feature | Release |
|---|---|
| Overlay detected model on the original sketch (toggle, opacity slider) | MVP |
| Colour by confidence (green/amber/red) | MVP |
| Select/move/split/merge/delete walls; drag junctions with snapping (90°, 45°, extensions) | MVP |
| Add/change openings (type switcher: door↔window), drag along wall | MVP |
| Rename/retype rooms | MVP |
| Edit any dimension inline (type a number → solver re-solves) | MVP |
| Lock elements (AI and solver never change locked items) | MVP |
| Keyboard shortcuts (W wall, D door, N window, Del, Ctrl+Z/Y, Tab next issue) | MVP |
| "Next issue" navigator (walks through low-confidence items) | MVP |
| Multi-level tabs (Ground / First / Terrace) with ghost of level below | V1 |

### 4.5 3D model generation
| Feature | Release |
|---|---|
| Walls extruded with real thickness and per-level height; clean junctions (L, T, X) | MVP |
| Openings cut with frames, shutters, glass; door swing correct | MVP |
| Floor slabs per room, ceiling, plinth | MVP |
| Flat roof with parapet | MVP |
| Multi-storey stacking; stairs (straight, L, U, dog-leg) | V1 |
| Sloped roofs (gable, hip, shed), overhangs | V1 |
| Chajjas (sunshades), balconies with railings, porches, car porch, compound wall + gate | V1 |
| Columns and beams (RCC frame) visible or hidden | V1 |
| Elevation-driven façade features (projections, frames, cladding bands, pergolas, jaali) | ADV |
| Interior furniture auto-layout by room type | ADV |

### 4.6 Realism & customisation
| Feature | Release |
|---|---|
| PBR material library (plaster, paint colours, exposed brick, stone, tiles, wood, ACP, glass, metal) — CC0 textures | MVP |
| Click any surface → change material/colour | MVP |
| Style presets: Modern, Contemporary Indian, Minimal, Traditional, Kerala sloped roof, Mediterranean | V1 |
| Sun position by time/date + north + location; HDRI skies | MVP (basic) / V1 (geo) |
| Landscape: ground, lawn, paving, trees, plants (instanced, low-poly + billboards) | V1 |
| Night mode with interior/exterior lights | V1 |
| Camera presets: front elevation (two-point perspective, corrected verticals), corner view, aerial, interior | MVP |
| Progressive path-traced still (browser) | MVP |
| Server 4K render (Blender Cycles) | V1 |
| AI-enhance render pass (geometry-locked), people/cars/vegetation enrichment | V1 |
| Walkthrough/orbit video (MP4) | V1 |
| Variations: same building, N façade/material options side by side | ADV |

### 4.7 Export & share
| Feature | Release |
|---|---|
| PNG/JPG renders (up to 4K) | MVP |
| GLB (web, AR, Blender) | MVP |
| DAE (opens in SketchUp) | V1 |
| DXF 2D plan with dimensions and labels | V1 |
| IFC4 (Revit, ArchiCAD, BIM viewers) | V1 |
| Native SKP | ADV |
| Shareable client link (view-only 3D, comments) | V1 |
| PDF presentation sheet (plan + elevations + renders + area table) | V1 |
| Area statement (carpet/built-up per room and floor) | V1 |

### 4.8 Region pack — India (v1)
| Feature | Release |
|---|---|
| ft-in input/display; Indian label vocabulary (Hindi/regional transliterations like "rasoi", "puja") | MVP |
| Defaults: 230 mm external / 115 mm internal brick walls, 3000–3200 mm floor-to-floor, 150 mm slab, 450 mm plinth, 2100 mm door height, 900 mm window sill | MVP |
| Material library: exposed brick, stone cladding, ACP, wood-look louvres, MS grills, jaali, Kota/granite/vitrified tiles | V1 |
| Vastu check (zone overlay from north + plot; rule list with pass/warn) — advisory only | V1 |
| Building bye-law hints (setbacks/FAR) — advisory only, per city | ADV |

### 4.9 Accounts & business
| Feature | Release |
|---|---|
| Sign up / login (email, Google) | MVP |
| Projects list, versions, duplicate project | MVP |
| Organisation (firm) accounts, roles, shared material library and branding | V1 |
| Credits/subscription billing (Razorpay India, Stripe global) | V1 |
| Watermark on free tier renders | V1 |
| Admin dashboard: usage, cost per conversion, accuracy feedback | V1 |

---

## 5. Screen-by-screen UX

### S1 — Projects home
Grid of project cards (thumbnail render, name, updated). Big button **"New from sketch"**. Secondary: "Blank project".

### S2 — Upload / capture
- Drop zone + "Use phone camera" (shows QR).
- After upload: auto-crop preview with draggable corners. Toggle "Clean up" (shows processed image).
- Ask (one tap each): **What is this?** Plan / Elevation / Section — **Which floor?** (for plans) — **Units on the sketch?** ft-in / metric / none written.
- Tips panel: "Dark pen, whole sheet in frame, no shadows, write room names and sizes."

### S3 — Analysing (≈10–40 s)
Progress steps streamed over WebSocket: Cleaning image → Finding walls → Reading text → Recognising rooms → Building draft. Show the sketch with detected lines appearing live (good perceived speed).

### S4 — Review (split view) — **the heart of the product**
```
┌──────────────────────── toolbar: select | wall | door | window | room | measure | lock ───────────────────────┐
│ 2D canvas: sketch + overlay (confidence colours)          │  3D draft view (orbit)                           │
│                                                           │                                                   │
│                                                           │                                                   │
├───────────────────────────────────────────────────────────┴───────────────────────────────────────────────────┤
│ Question panel:  ① 3 dimensions read — confirm   ② 2 rooms missing size   ③ 1 conflict   [Next issue ▶]     │
└──────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```
- Clicking a question highlights the related element in 2D and 3D.
- Answering triggers solve (< 300 ms target) and both views update.
- Counter: "4 questions left · 2 optional".

### S5 — Building setup (wizard, one card per question group, all with defaults)
Floors & heights → Roof → Site & north → Style. Each card shows a small 3D preview reacting to the answer.

### S6 — Design studio (customise)
Full 3D view. Left: element tree (levels → rooms → walls/openings). Right: properties of selection (dimensions, materials, style). Bottom: material/style palettes. Top: camera presets, time-of-day slider, render button.

### S7 — Render
Choose camera preset(s), quality (Preview / High / 4K server / AI-enhanced), aspect ratio, people/cars/trees toggle. Queue shows progress; results in a gallery with compare slider.

### S8 — Export & share
Format checklist with notes ("IFC: walls, slabs, openings, spaces; furniture not included"). Share link settings (view-only, expiry, allow comments).

---

## 6. The question catalogue (MVP + V1)

Priority order. The engine skips anything already known from the sketch or from a previous answer. Defaults come from the region pack. Full logic in `03-AI-PIPELINE.md` §7.

| P | Question | Asked when | Input | Default (India) |
|---|---|---|---|---|
| 1 | "What units are on the sketch?" | No units detected | choice | ft-in |
| 2 | "Give one real length" (click two points + type) | No readable dimension at all | length | — (required) |
| 3 | "Confirm these dimensions" | Dimensions read by OCR | editable list | as read |
| 4 | "Size of <room>?" | Room has no dimension and can't be derived | W × L | proportional estimate shown |
| 5 | "Which is right?" (conflict) | Solver residual above tolerance | choice / number | — |
| 6 | "Is this a door or window?" etc. | Element confidence < 0.6 | choice | top guess |
| 7 | "Wall thickness — external / internal?" | Single-line sketch | numbers | 230 / 115 mm |
| 8 | "How many floors? Is this plan for all floors?" | Always, once | number + mapping | 1 |
| 9 | "Floor-to-floor height?" | Always, once | length | 3050 mm (10') |
| 10 | "Plinth height?" | Always, once | length | 450 mm |
| 11 | "Door height / window sill & lintel?" | Always, once (bulk) | lengths | 2100 / 900 / 2100 mm |
| 12 | "Roof type?" | No elevation sketch | choice | flat + 1000 mm parapet |
| 13 | "Staircase: where to?" | Stairs detected | choice | to terrace |
| 14 | "Which side is the road / north?" | No north arrow | compass | road = bottom of sketch |
| 15 | "Plot size and setbacks?" | Optional | numbers | building + 1.5 m margin |
| 16 | "Style preset?" | Always, once | gallery | Contemporary Indian |

---

## 7. Acceptance criteria (MVP)

1. A clear single-line hand plan (≤ 8 rooms, photo from a phone) produces a draft 3D in **≤ 60 s p90**.
2. On the golden set, after the user answers the questions with ground-truth values, final wall positions are within **20 mm** of truth for ≥ 95% of walls.
3. A trained user corrects a typical G+1 plan in **≤ 3 min median** (measured in usability tests).
4. Every AI element in the HouseModel has `source` and `confidence`; nothing with confidence < 0.6 is shown without a highlight.
5. Locked elements are never changed by analysis re-runs or the solver (automated test).
6. Changing a dimension updates 2D and 3D in **≤ 300 ms p90** for ≤ 60 walls.
7. A path-traced still at 1920×1080 converges to a clean image in **≤ 60 s** on a mid-range laptop GPU (e.g. RTX 3050 / Apple M2).
8. Exported GLB opens in Blender and three.js editor without errors; DXF opens in AutoCAD/LibreCAD with correct scale.
9. Undo/redo works across all edits and question answers.

---

## 8. Non-goals and anti-goals

**Non-goals (v1):** construction drawings, structural design, MEP, permit submission, cost estimation (area statement only), AI that designs the plan for the architect, real-time multi-user co-editing.

**Anti-goals (failure even if it "works"):**
- The 3D silently differs from what the architect drew or wrote.
- Renders that look great but show a different building from the model.
- A question flow so long the architect gives up (target: ≤ 10 required answers for a typical house).
- Sketches or client data used for training without explicit opt-in.

---

## 9. Pricing hypothesis [default — validate]

| Plan | Price (India) | Price (global) | Includes |
|---|---|---|---|
| Free | ₹0 | $0 | 2 projects, preview renders with watermark, GLB export |
| Pro | ₹1,499/mo | $24/mo | 30 conversions/mo, HD path-trace renders, DAE/DXF, no watermark |
| Studio | ₹4,999/mo | $79/mo | 150 conversions, 4K server + AI-enhanced renders, IFC, video, branding, 3 seats |
| Pay-as-you-go | ₹149/conversion | $3 | for occasional users |

Anchors (from research): render tools $20–80/mo; plan-to-3D $19–50/mo; human 3D elevation ≈ ₹8,000/design.

Target unit cost: **< ₹25 (≈ $0.30) per conversion** for AI (VLM + CPU), excluding server renders.

---

## 10. Success metrics

| Metric | Target 6 months after launch |
|---|---|
| Sketch → solved model completion rate | ≥ 70% of uploads |
| Median time upload → first render | ≤ 6 min |
| Questions answered per project (median) | ≤ 8 |
| Corrections per project (median) | ≤ 10 edits |
| Week-4 retention (Pro) | ≥ 40% |
| NPS (architects) | ≥ 40 |

---

## 11. Discovery plan (do before/alongside Phase 1)

1. Interview 10 architects + 3 elevation studios: measure their current time per step (validate §2 of research doc).
2. Collect **≥ 150 real hand sketches** (with permission) across styles: single-line, double-line, pencil, pen, graph paper, napkin. For 50 of them get the final CAD plan → golden set ground truth.
3. Paper-prototype the Review screen (S4); test with 5 users.
4. Price test: landing page with the 3 plans and a waitlist.
