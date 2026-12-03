# 03 — AI Pipeline: Sketch → Analysis → Questions → Solved HouseModel

> Depends on: `05-DATA-MODEL-AND-API.md` (HouseModel schema). Decisions D3, D4, D5, D12 in `ARCHITECTURE.md`.

---

## 1. Pipeline at a glance

```
 image ─▶ [S1 Preprocess] ─▶ clean binary + metadata
              │
              ├─▶ [S2 Geometry extraction (CV)]  line segments, wall candidates, thickness, junctions
              ├─▶ [S3 Semantic reading (VLM)]     rooms+labels, openings, stairs, dimension texts, north arrow, topology
              └─▶ [S4 Segmentation model] (V1+)   per-pixel wall/door/window/room masks
                         │
                         ▼
              [S5 Fusion]  merge into one candidate graph; assign confidence
                         │
                         ▼
              [S6 Topology & rooms]  wall graph cleanup → room polygons → label assignment
                         │
                         ▼
              [S7 Dimension association]  bind each dimension text to wall(s)/room
                         │
                         ▼
              [S8 Draft scale]  scale from dimensions (or ask) → DRAFT HouseModel (mm)
                         │
                         ▼
              [S9 Question engine]  list of missing / uncertain facts, prioritised
                         │   ⇅ user answers / edits
                         ▼
              [S10 Constraint solver]  least-squares fit → SOLVED HouseModel + residual report
                         │
                         ▼
              [S11 Building facts]  levels, heights, roof, stairs, openings defaults → BUILD-READY model
```

Each stage is a pure function `(inputs, config) -> outputs + diagnostics`, stored in `analyses.artifacts` for debugging and evaluation. Stages S2, S3, S4 run **in parallel**.

### 1.1 Latency and cost budget (per sketch, target p90)

| Stage | Target time | Cost |
|---|---|---|
| S1 Preprocess | 1.5 s | CPU |
| S2 CV geometry | 2 s | CPU |
| S3 VLM (1 call, maybe 1 retry/escalation) | 15–30 s | ≈ $0.03–0.15 |
| S4 Segmentation (ONNX, CPU or small GPU) | 1–3 s | CPU/GPU |
| S5–S8 | 1 s | CPU |
| **Total to draft** | **≤ 40 s (p90 ≤ 60 s)** | **≤ $0.30** |
| S10 Solve (per user edit) | ≤ 300 ms | CPU |

---

## 2. S1 — Preprocessing

Input: phone photo / scan / PDF page. Output: `clean.png` (binary, deskewed, cropped), `gray.png`, `meta` (dpi estimate, paper bounds, homography, stroke width, sketch type guess).

Steps (OpenCV + scikit-image):

1. **Decode & normalise**: HEIC→PNG, EXIF orientation, convert to 8-bit; downscale so long side ≤ 3000 px (keep original for crops).
2. **Paper detection & perspective fix**: Canny → largest 4-point contour (`approxPolyDP`) → `getPerspectiveTransform` → warp to rectangle. If no paper found, skip (user can drag corners on S2 screen; corners override).
3. **Illumination flattening**: estimate background with large median blur or morphological closing (kernel ≈ 1/30 of width), divide image by background → removes shadows and gradients.
4. **Binarisation**: Sauvola local threshold (`skimage.filters.threshold_sauvola`, window 25–51 px). Keep a soft version for the VLM (VLMs prefer gray over hard binary).
5. **Grid removal** (graph paper): detect regular periodic lines via FFT or Hough histogram; if found, record grid spacing (possible scale) and remove grid lines by colour (blue/green channel) or thin-line morphology.
6. **Deskew**: dominant angle from Hough lines histogram; rotate so main walls are axis-aligned (most plans are orthogonal).
7. **Noise clean**: remove connected components smaller than k·stroke² ; close small gaps (≤ 0.5 × stroke width).
8. **Stroke width estimate**: median of distance transform on ink pixels ×2.
9. **Sketch type guess**: single-line vs double-line (see S2.3), plan vs elevation (elevation has a ground line, roof shapes, many horizontal repeated windows; confirm with user's tag).

Output also a **VLM view**: gray, contrast-enhanced, max 1568 px long side (fits VLM image limits), plus optional 2×2 tiles for big sheets.

---

## 3. S2 — Geometry extraction (classic CV)

Goal: precise lines, even if we don't know what they are.

1. **Line segment detection**: `cv2.createLineSegmentDetector` (LSD) or `cv2.ximgproc.FastLineDetector` on the binary image; also run on the **skeleton** (`skimage.morphology.skeletonize`) to handle thick pen strokes.
2. **Segment merging**: group collinear segments (angle diff < 3°, perpendicular distance < 1.5 × stroke width, gap < 4 × stroke width) → merged long segments.
3. **Single vs double line detection**: for each merged segment, look for a parallel partner at distance d with overlap > 60%. If many pairs exist with consistent d (histogram peak), sketch is **double-line**; d = wall thickness in pixels (exterior and interior may form two peaks).
4. **Wall candidate creation**:
   - Double-line: pair → one wall centre-line + thickness.
   - Single-line: segment → centre-line, thickness unknown (filled by default/question).
5. **Orthogonal snapping (soft)**: angles within ±5° of 0/90° snapped; others (e.g. 45°, curved) kept and flagged.
6. **Junction detection**: intersect extended segments within tolerance → nodes; classify L, T, X, end.
7. **Gaps that look like openings**: a wall with a gap whose length is 600–2400 mm-equivalent (after draft scale) and with an arc nearby → door candidate; with 2–3 parallel thin lines across → window candidate (classic plan symbols). Hand sketches often just leave a gap or draw a small arc; record evidence for fusion.
8. **Arc detection** (door swings, curved walls): `cv2.HoughCircles` on small regions or RANSAC circle fit on skeleton fragments.
9. **Hatching / filled squares**: filled blobs of square shape → column candidates; hatching areas → toilets/wet areas or section cuts (evidence only).

Output: `cv_graph` = nodes, edges (segments with thickness or null), arcs, blobs, each with pixel coordinates.

---

## 4. S3 — Semantic reading with a VLM

### 4.1 Why a VLM
It reads handwriting ("M.BED 12x14"), understands room types, abbreviations, arrows, and overall layout far better than any small model we could train early. It is weak at exact coordinates → we use its coordinates only as approximate anchors and fuse with CV.

### 4.2 Provider interface (D12)

```python
class VisionLLM(Protocol):
    async def analyse(self, *, images: list[bytes], system: str, prompt: str,
                      json_schema: dict, max_tokens: int) -> dict: ...
```
One implementation for Anthropic Claude (default Sonnet 5.5; Opus 5.5 escalation). Use **structured output / tool-use with a JSON schema** so the reply always parses. Log tokens, latency, cost to `analyses`.

### 4.3 Coordinate frame for the VLM
Draw a light **labelled grid overlay** (e.g. 20×20 cells, labels A–T / 1–20 at the margins) on the VLM view image and ask for coordinates as normalised `[0..1000]` integers. Grid overlays measurably improve VLM spatial answers. We map back to pixels.

### 4.4 Output schema (abridged)

```json
{
  "sketch_kind": "floor_plan | elevation | section | site_plan | unknown",
  "line_style": "single_line | double_line | mixed",
  "units_hint": "ft_in | metric | none",
  "rooms": [
    {"label_text": "M.BED", "room_type": "bedroom", "anchor": [412, 233],
     "approx_bbox": [300, 150, 520, 330], "written_size": "12'x14'", "confidence": 0.86}
  ],
  "openings": [
    {"kind": "door", "subtype": "single_swing", "approx_center": [520, 260],
     "on_wall_between_rooms": ["M.BED", "PASSAGE"], "confidence": 0.8}
  ],
  "walls_topology": [
    {"approx_start": [300,150], "approx_end": [520,150], "exterior": true}
  ],
  "dimension_texts": [
    {"text": "12'-6\"", "anchor": [410, 140], "orientation": "horizontal",
     "refers_to": "wall | room_width | room_length | overall", "confidence": 0.7}
  ],
  "stairs": [{"approx_bbox": [...], "direction_arrow": "up", "type": "dog_leg"}],
  "north_arrow": {"present": true, "angle_deg": 0},
  "other_text": [{"text": "ROAD 30' WIDE", "anchor": [500, 980]}],
  "notes": "free text: anything unusual"
}
```

### 4.5 Prompt design (key rules)
- System: role = "architectural drafting assistant reading a hand-drawn sketch"; explain grid coordinates; **"If unsure, still output your best guess with low confidence. Never invent rooms that are not drawn."**
- Provide the **region vocabulary**: room abbreviations (M.BED, BED, KIT, TOI, W.C., BATH, LIV, DRG, DIN, PUJA/POOJA, STORE, UTILITY, WASH, BALC, SIT-OUT, PORCH, PARKING, PASSAGE, LOBBY, STAIR, OTS/double-height, DUCT) and Hindi/regional transliterations (rasoi, baithak, aangan…).
- Provide **unit notation** examples: `12'x14'`, `12'-6"`, `12'6"`, `12.5'`, `3600`, `3.6m`, `3600x4200`, `12 × 14`, `10'0" × 12'0"`.
- Ask for **written_size per room separately** from free dimension strings.
- Two-pass for big/complex sheets: pass 1 whole image; pass 2 per tile for text-dense areas (only when pass 1 reports `notes` like "small text unreadable" or low average confidence).
- **Escalation**: if JSON confidence mean < 0.55 or room count disagrees with CV room count by > 30%, retry once with the stronger model.

### 4.6 Elevation sketches (ADV)
Separate prompt + schema: ground line, floor lines (y), roof outline polyline, roof type, parapet height, openings as rectangles with level, balconies/projections, material hints written on the sketch ("stone cladding", "wooden louvers"), overall height text.

---

## 5. S4 — Segmentation model (V1+)

- Model: SegFormer-B2 or U-Net (ResNet34 encoder) → classes: background, wall, door, window, stair, column, text, furniture-symbol.
- Input: 1024×1024 tiles of the cleaned gray image, overlapping 128 px.
- Served via ONNX Runtime (CPU OK for B0/B2 at 1024; GPU optional).
- Used as **evidence**: boosts/penalises CV wall candidates, finds openings when the hand sketch only leaves a gap, masks text/furniture away from wall detection.
- Training data and process: `07-DATASET-AND-TRAINING.md`.
- MVP runs without it (CV + VLM only).

---

## 6. S5–S8 — Fusion, topology, labels, dimensions, draft scale

### 6.1 Fusion (S5)
1. Start with CV wall candidates (precise).
2. Score each with evidence: VLM topology match (segment near a VLM wall: +), segmentation wall-mask overlap (+), text-mask overlap (−: it's probably handwriting), furniture-mask overlap (−).
3. Drop candidates with score < τ_drop; keep ambiguous ones (τ_drop ≤ score < τ_keep) marked `confidence` low.
4. Add VLM walls missing from CV (e.g. faint pencil) with low confidence, snapped to nearest CV segments if any within tolerance.
5. Openings: combine CV gap/arc/window-symbol evidence with VLM openings (match by distance after mapping); door vs window decided by votes; confidence = agreement level.

`confidence` formula (initial, tune on golden set):
`c = sigmoid(w1·cv_strength + w2·vlm_agree + w3·seg_overlap − w4·text_overlap + b)`

### 6.2 Topology cleanup (S6)
- Build planar graph: split edges at intersections; merge nodes within ε (≈ 1.5 × stroke width); extend dangling ends to the nearest wall if gap < 3 × stroke width (hand sketches rarely close corners exactly).
- Remove tiny edges (< 1% of building width) unless they bound openings.
- Room polygons: `shapely.ops.polygonize` on the wall centre-line network (openings closed virtually so rooms are closed) → faces; drop the outer face; very small faces → ducts/shafts candidates.
- Label assignment: for each VLM room anchor, find the polygon containing it; Hungarian matching if several anchors/polygons conflict; unlabelled polygons get `room_type: "unknown"` → question.
- Exterior walls = edges on the outer boundary of the union of rooms.

### 6.3 Dimension parsing (S7)
Grammar (implemented as a tested parser, not regex soup):

```
dim        := pair | single
pair       := single ('x'|'X'|'×'|'*'|'by') single
single     := feet_inch | metric | bare
feet_inch  := NUM "'" ( '-'? NUM ('"'|"''")? )?  | NUM 'ft' (NUM 'in')?
metric     := NUM ('mm'|'cm'|'m')
bare       := NUM            # unit from units_hint; if <= 50 likely feet, if >= 300 likely mm
```
Normalise to mm: 1 ft = 304.8 mm, 1 in = 25.4 mm. Examples (unit tests): `12'x14'` → (3658, 4267); `12'-6"` → 3810; `10'0"` → 3048; `3600` (metric hint) → 3600; `3.6m` → 3600; `12x14` (ft hint) → (3658, 4267).

### 6.4 Dimension association
- **Room written_size** (e.g. "12'x14'" inside a room): bind to that room; by convention in Indian sketches this is a **clear (internal) dimension** [default; asked once: "Are room sizes clear inside sizes or centre-to-centre?"]. First number = horizontal or the shorter side? Ambiguous → resolve by matching ratio to the drawn polygon's aspect ratio (choose the assignment with lower error; if both within 10%, ask).
- **Dimension lines** (arrows/ticks with text): bind to the nearest parallel wall or to the span between two parallel walls whose distance matches the text orientation.
- **Overall dimensions** (outside the building): bind to the outer boundary span.
- Each binding gets a confidence; low-confidence bindings → confirm question.

### 6.5 Draft scale (S8)
- If ≥ 1 dimension bound: scale s (mm/px) = robust median over all bindings of `value_mm / measured_px` (after converting clear→centre-line using default thicknesses). Outlier bindings (> 15% off median) are flagged as **conflicts**.
- If none: draft uses a default scale guess (typical room ~3.5 m), model is marked `scale_confirmed=false`, and question P2 ("give one real length") is **required** before solving.
- Graph paper: if grid detected and user confirms grid size (e.g. 1 square = 1 ft), use it.

Result: **Draft HouseModel** (mm), shown immediately in 2D overlay + 3D with default heights.

---

## 7. S9 — Question engine

### 7.1 Principles
1. Ask only what changes the model.
2. Ask the cheapest, highest-impact question first.
3. Every question has: why, default (if any), the elements it touches, and how the answer is applied.
4. Batch similar questions on one card (e.g. all door heights).
5. Re-plan after every answer (one answer can remove other questions).

### 7.2 Data structure

```json
{
  "id": "q_017",
  "kind": "room_size | scale | confirm_dims | conflict | element_type | wall_thickness | levels | floor_height | plinth | opening_heights | roof | stairs_target | north | plot | style | clear_or_centre",
  "priority": 0.0,
  "required": true,
  "prompt": "What is the size of Bedroom 2?",
  "why": "No size is written in this room and it can't be worked out from the others.",
  "targets": ["room:r_04"],
  "input": {"type": "size2d", "units": "ft_in"},
  "default": {"value": [3048, 3658], "source": "proportional_estimate"},
  "status": "open | answered | skipped | obsolete",
  "answer": null
}
```

### 7.3 Generation rules (MVP)

| Rule | Condition | Question |
|---|---|---|
| R1 | `units_hint == none` and texts contain bare numbers | units |
| R2 | no dimension bound | scale (required) |
| R3 | any OCR dimension | confirm_dims (single card) |
| R4 | room conventions unknown | clear_or_centre (once) |
| R5 | room has no bound dimension **and** its size is not determined by the constraint graph (see 7.4) | room_size |
| R6 | solver residual on a constraint > tolerance | conflict |
| R7 | element confidence < 0.6 | element_type / keep-or-delete |
| R8 | single-line sketch | wall_thickness |
| R9 | always (once per project) | levels, floor_height, plinth, opening_heights, roof (if no elevation), north (if not detected), style |
| R10 | stairs detected | stairs_target |

### 7.4 "Is this room already determined?" — degrees of freedom check
Build the solver's constraint system (S10) with current constraints. Compute the **rank** of the Jacobian with respect to node coordinates (excluding the global translation/rotation gauge). For each room, check whether perturbing its width/length is in the null space (i.e. unconstrained). Rooms whose width or length lies in the null space need a question. This avoids asking for sizes that follow from neighbours (e.g. corridor width = overall − rooms).

### 7.5 Priority score
`priority = impact × uncertainty / effort`
- impact: area of affected rooms / total area (+ bonus if exterior or structural).
- uncertainty: 1 − confidence (or 1 if unknown).
- effort: 1 for a tap, 2 for a number, 3 for a two-point measurement.
Required questions always first.

### 7.6 Applying answers
Answers become **constraints** or **attribute values** in the HouseModel (`dimensions[]` with `source:"user"`, or level/opening attributes). Then S10 re-solves and S9 re-plans. Previous answers are never discarded unless the user edits them.

---

## 8. S10 — Constraint solver

### 8.1 Variables
- For each wall-graph node i: `(x_i, y_i)` in mm.
- Gauge fixing: node 0 at origin, the longest exterior wall direction fixed to the x-axis.

### 8.2 Constraints (residual functions)

| Type | Residual | Weight | Hard/soft |
|---|---|---|---|
| Dimension (wall length) | `‖p_j − p_i‖ − L` | 1000 | hard-ish (user/OCR-confirmed) |
| Room clear width | `(proj distance between the two parallel walls) − (W + t_a/2 + t_b/2)` | 1000 | hard-ish |
| Overall dimension | span along axis − L | 1000 | hard-ish |
| Axis alignment | for near-horizontal edge: `y_j − y_i`; near-vertical: `x_j − x_i` | 100 | soft |
| Parallel / perpendicular (non-axis) | cross/dot products | 50 | soft |
| Collinearity (walls continuing through junctions) | distance of node to the line | 50 | soft |
| Prior position (drawn) | `p_i − s·q_i` (q = draft position) | 0.5 | weak |
| Locked node | `p_i − p_i^locked` | 10⁴ | hard |

Solve with `scipy.optimize.least_squares(method="trf", loss="soft_l1")` (robust loss reduces the pull of one wrong OCR number). Typical size: ≤ 200 nodes → < 100 ms.

### 8.3 Conflict detection
After solving, any hard-ish constraint with |residual| > tolerance (default 25 mm or 1%) is a **conflict**. Identify the minimal conflicting set by re-solving with each suspect constraint relaxed (leave-one-out over the top-k residual constraints); the one whose removal drops total residual the most is the prime suspect → R6 question showing both values ("written 12' but other dimensions imply 13'4"").

### 8.4 Non-orthogonal and curved walls
- Angled walls: constraint on length + angle (if written) else keep the drawn angle as a soft constraint.
- Curved walls: arc defined by start, end, and sagitta/radius; dimension constraints on chord or radius.

### 8.5 Output
- Solved node positions → updated walls (start/end), openings re-placed by their relative offset (`offset_ratio` kept, unless absolute offset was given), rooms recomputed by polygonize.
- `solve_report`: residuals, conflicts, unconstrained DOF list, iterations, time.

---

## 9. S11 — Building facts → build-ready model

Applies answers/defaults for: levels (count, elevation, height), slab thickness, plinth, wall heights (per level, parapet), opening sizes (defaults per type and room: main door 1050 mm, bedroom door 900, toilet door 750, window 1200–1800 wide by room type), sill/lintel, roof definition, stairs (computed riser/tread from floor height: risers = ceil(height/175), tread 250–300 mm; check fits drawn stair box, else question), chajjas over external windows (600 mm deep default, region pack).

Multi-level mapping: each level plan sketch is analysed separately, then **registered** to the level below by matching exterior walls (ICP on exterior polygon after scale) and the stair box. If only one plan is given for multiple floors, user chooses "same plan for all floors" or "terrace only on top".

---

## 10. Re-analysis and locks

- Re-running analysis (e.g. after a better photo) produces a new candidate model; a **merge** step keeps all `locked` and `source:"user"` elements and only replaces AI elements, matching by geometry overlap.
- Diffs are shown before applying ("+2 walls, −1 window, 3 changed").

---

## 11. Failure handling

| Failure | Detection | Response |
|---|---|---|
| Not a plan (random photo) | VLM `sketch_kind=unknown` + no walls | Friendly message with tips; no charge |
| Very low quality | mean confidence < 0.35 | Offer: retake photo / continue anyway / trace manually |
| VLM timeout/error | timeout 60 s | Retry once (other model), then CV-only draft with more questions |
| JSON invalid | schema validation | Structured output should prevent; else one repair call |
| Solver diverges | cost not decreasing / NaN | Fall back to draft scale; show conflicts |
| Scale missing | R2 | Required question |

---

## 12. Feedback loop (opt-in)

Every user correction is stored as a diff between AI output and final model (`feedback` table). With consent, these pairs feed: confidence calibration, prompt improvements, segmentation fine-tuning (`07-DATASET-AND-TRAINING.md`).

---

## 13. Build order for this pipeline

1. Dimension parser + tests (no AI needed).
2. Solver on hand-written graphs + tests.
3. Preprocess + CV extraction; debug viewer that overlays segments on the image.
4. VLM call with schema; store raw output.
5. Fusion + topology + rooms; golden-set metrics script.
6. Question engine rules R1–R10.
7. Segmentation model (after enough data).
8. Elevation analysis (ADV).
