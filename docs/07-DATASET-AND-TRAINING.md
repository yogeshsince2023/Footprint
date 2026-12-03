# 07 — Datasets, Synthetic Sketches and Model Training

> MVP runs on VLM + classic CV (no training needed). This doc covers (a) the **golden set** needed from day one for evaluation, and (b) the data + training plan for our own segmentation model (V1/A1), which raises accuracy on hand sketches and cuts VLM cost.

---

## 1. Data we need

| Dataset | Purpose | Size target | When |
|---|---|---|---|
| **Golden set** (real hand sketches + ground-truth HouseModel) | Evaluation, regression gate | v0: 30 · v1: 150 · v2: 400 | P0 → ongoing |
| **Synthetic hand sketches** (rendered from vector plans) | Train segmentation | 50k–200k images | P3–A1 |
| **Public plan datasets** | Source of vector plans for synthesis, pretraining | as licence allows | A1 |
| **Consented user corrections** | Fine-tuning, calibration | grows with usage | after launch |

---

## 2. Golden set — how to build it

1. **Collect**: from interviewed architects (signed permission form: use for evaluation, never published), own drawings by team members, and paid sketch artists who redraw real-looking plans by hand (we own those).
2. **Diversity quota** (track in a spreadsheet `tests/golden/manifest.csv`):
   - line style: single-line 50%, double-line 35%, mixed 15%
   - medium: pencil, ballpoint, marker; plain paper, graph paper, napkin/notebook
   - capture: flat scan, phone straight, phone angled (≤ 30°), shadowed, low light
   - content: 1BHK–5BHK, G to G+2, angled walls, curved walls, courtyards, irregular plots
   - text: English abbreviations, Hindi/regional words, with/without dimensions, ft-in and metric
3. **Ground truth**: draw the true model in our own editor (P2) on top of the sketch, using the architect's final CAD plan where available. Store as `tests/golden/<id>/truth.json` (HouseModel) + `sketch.jpg` + `meta.json`.
4. **Double check**: a second person reviews each ground truth; disagreements resolved and logged.
5. **Split**: `dev` (we look at failures, tune) 70% · `holdout` (only for release gates, never inspected in detail) 30%.
6. **Freeze per version**: `golden-v0`, `golden-v1`… Metrics are always reported with the version.

---

## 3. Synthetic hand-drawn sketch generator (`ml/synth/`)

Goal: unlimited training pairs (image, per-pixel labels) that look like real hand sketches.

### 3.1 Source plans (vector)
- **Procedural generator** (we own it — no licence issue): recursive subdivision of a building outline into rooms with Indian residential room programs (bedrooms, kitchen, toilets, puja, utility, stairs), door/window placement rules, corridors. Output: HouseModel JSON.
- Public datasets for variety, **only if licence permits commercial training** (verify each; e.g. CubiCasa5K licence is reported as non-commercial → use for evaluation/research only unless permission obtained); RPLAN-style datasets likewise need checks. Keep a `ml/data/LICENSES.md` table: dataset, licence, allowed use, decision.

### 3.2 Rendering to "hand-drawn" style
For each vector plan:
1. Choose style: single-line or double-line walls; door symbol style (arc, gap only, gap+line); window symbol (3 lines, 2 lines, gap, box).
2. **Stroke simulation**: each line → polyline with
   - endpoint jitter (± 0–1.5% of room size), overshoot/undershoot at corners (common in hand sketches),
   - low-frequency wobble (Perlin noise), slight curvature,
   - pressure-varying width, pencil grain texture or pen ink,
   - occasional double-strokes and small gaps.
3. **Text**: room labels and dimension strings rendered with handwriting fonts (many OFL fonts) + per-glyph jitter; mix of abbreviations, Hindi/Devanagari words, ft-in and metric formats; random placement inside rooms; some text crossing lines.
4. **Clutter**: furniture doodles, hatching, crossed-out lines, arrows, north arrows, notes in margins, coffee stains.
5. **Paper & capture**: paper textures (plain, ruled, graph), perspective warp, lens distortion, shadows (gradient masks), blur, JPEG compression, colour casts, crop.
6. Labels rendered from the same geometry, **before** degradation: class masks (wall, door, window, stair, column, text, furniture, background), plus instance masks and junction heatmaps.

Throughput target: ≥ 10 images/s per CPU core (Skia/Cairo or OpenCV drawing).

### 3.3 Domain gap check
Train a quick classifier "real vs synthetic"; if accuracy > 90%, synthetic is too easy → increase degradation variety. Also compare model scores on golden `dev` while tuning the generator.

---

## 4. Segmentation model (A1)

| Item | Choice |
|---|---|
| Architecture | SegFormer-B2 (Apache-2.0 code; pretrain on ImageNet weights with compatible licence) or U-Net + ResNet34 |
| Input | 1024×1024 gray tiles, normalised |
| Outputs | 8-class semantic mask + junction heatmap head (optional) |
| Loss | cross-entropy + Dice (walls are thin → Dice helps); boundary-aware weighting for wall edges |
| Augmentation | on top of synthetic: random erasing, elastic, brightness/contrast, blur, JPEG |
| Training | PyTorch Lightning; AdamW, lr 6e-5 poly decay; 80–160k iterations; mixed precision; 1× A100/L40S ≈ 1–2 days |
| Stages | (1) synthetic only → (2) + consented real (fine-tune, lower lr) |
| Export | ONNX (opset 17), INT8 quantised variant for CPU |
| Serving | ONNX Runtime in `ai` worker; batch tiles |

### 4.1 Metrics (on golden dev + holdout)
- Per-class IoU (wall, door, window, stair).
- After vectorisation + fusion: wall F1 at loose/strict thresholds, opening F1 (the metrics that matter, see `08` §3).

### 4.2 Tracking
- MLflow or Weights & Biases: params, data version (synth generator commit + seed), metrics, artefacts.
- Model registry: `seg-v{n}` with the golden scores; the API pins a model version in `analyses.pipeline_version`.

---

## 5. VLM prompt evaluation (no training)

Prompts are "models" too:
- Prompts versioned in `workers/ai/prompts/` (file per version).
- `ml/eval/run_golden.py --stage vlm --prompt v3` → scores per field (room labels, openings count, dimension texts read, room-size binding).
- Change only with a measured gain on `dev`, confirmed on `holdout` before release.

---

## 6. Confidence calibration

- Fit the confidence formula weights (`03` §6.1) with logistic regression on golden dev: features → "was this element correct?".
- Check calibration (reliability diagram, ECE ≤ 0.08). Calibrated confidence makes the highlight colours and question rules trustworthy.

---

## 7. Learning from users (after launch, opt-in only)

1. Store AI output vs final user model diff (`feedback` table) only when `consent_training = true`.
2. Monthly: sample, review, add good ones to training (never to holdout without fresh review).
3. Track "corrections per project" by element type → tells which part of the pipeline to improve next.
4. Deletion requests remove the sketch and any derived training samples (keep a lineage table `sample_id → sketch_id`).

---

## 8. Hardware and cost (estimates)

| Task | Hardware | Est. cost |
|---|---|---|
| Synthetic generation (200k) | 32 CPU cores, ~2 h | low |
| Segmentation training | 1× A100/L40S, 1–2 days, rented | ≈ $60–150 per run |
| Inference | CPU (INT8) or shared small GPU | ≈ $0.001–0.005 per sketch |
