---
name: floorplan-vectorize
description: Turn a photo or scan of a floor plan (hand sketch, single-line or double-line, printed plan) into vector walls, rooms, doors, windows, labels and dimensions for SketchForge's HouseModel. Use this whenever work touches the sketch analysis pipeline - preprocess, CV wall extraction, the vision-model (VLM) prompt, fusion/polygonize, room labelling, dimension reading - or when a sketch "finds the wrong rooms", "misses walls", "detects no doors", or when choosing or evaluating a floor-plan recognition model (CubiCasa5K, Raster2Seq, RoomFormer, DeepFloorplan, YOLO detectors). Also use it to debug a user's sketch image, even if they only say "this sketch doesn't work".
---

# Floor-plan vectorization (sketch → vectors)

SketchForge turns a phone photo of a floor plan into a `HouseModel` (mm, JSON, single source of truth). This skill is how to work on that analysis step without breaking it.

## The pipeline as it is today (check the code, it is the truth)

| Stage | File | What it does |
|---|---|---|
| S1 preprocess | `workers/sketchforge_workers/preprocess.py` | paper detection + perspective fix, binarise (ink = 255), stroke width (`meta.strokeWidthPx`), gridded `vlm_view` for the vision model |
| S2 CV geometry | `workers/sketchforge_workers/cv_extract.py` | keeps large wall-ink components (drops text, border), morphological open with long H/V kernels → axis walls; LSD on the residual for angled walls; double-line pairing → thickness |
| S3 VLM | `workers/sketchforge_workers/vlm.py` | `AnthropicVisionLLM` (tool-use JSON) for room labels, room types, openings, dimension text; `MockVisionLLM(OFFLINE_RESULT)` when there is no key, and it invents nothing |
| S5–S8 fusion | `workers/sketchforge_workers/fusion.py` | noding (`unary_union`), stub removal, collinear merge, `polygonize` → rooms, Hungarian label ↔ room matching, exterior/interior kinds, draft flat roof |
| S9 questions | `workers/sketchforge_workers/questions.py` | asks only what changes the model (scale, room type, sizes, heights…) |
| S10 solver | `workers/sketchforge_workers/solver.py` | SciPy least-squares: written dimensions are hard, drawn lengths are hints |

Product rules that shape every change here (from `docs/CLAUDE.md`): written dimensions beat drawn lengths; never invent silently (every AI element has `source` + `confidence`; low confidence becomes a question); user-locked elements are never changed; units are mm.

## Workflow for any change

1. **Reproduce on an image first.** Run the debug script on the sketch in question:
   ```
   .venv/Scripts/python.exe .claude/skills/floorplan-vectorize/scripts/debug_sketch.py <image> --out debug_out/<name>
   ```
   (`uv run python …` also works when the uv cache is not locked.) Add `--vlm` to use the real vision model (needs `ANTHROPIC_API_KEY`). Look at `2_walls.png` (red = wall centre-lines, blue = detected thickness) and `summary.json` (rooms, wall kinds, question kinds). Most bugs are visible in the overlay: a missing red line means S2 lost a wall; red lines present but rooms missing means fusion did not close a polygon (gap at a junction, a stub left dangling, or a wall split badly).
2. **Decide which stage owns the bug** using the table above. Fix the root cause in that stage, not by patching a later one.
3. **Add a test that fails before the fix.** Synthetic sketches are cheap: copy the style of `workers/tests/test_hand_sketch.py` (`_hand_2bhk(seed)` draws wobble, overshoot, perspective and shadow with OpenCV) or `workers/tests/test_probes.py` (single-line, single-line with text, double-line). Test several seeds; hand-sketch noise is random.
4. **Run the whole Python suite and ruff** (`uv run pytest -q`, `uv run ruff check .`). The probes and hand-sketch tests are the regression net for this stage.
5. **Record the result** in `docs/TEST_REPORT.md` (rooms found / expected, walls, any probe changes). A new technical approach goes in the `docs/ARCHITECTURE.md` decision log.

## Why the CV is built the way it is

- Skeleton + LSD on all ink split one wobbly wall into many pieces and lost rooms; morphology with long kernels finds the *dominant straight runs*, which is what a wall is in a sketch. Keep the kernel length relative to image size (`run = max(25, 0.04 * max_dim)`), never a fixed pixel count, because phone photos vary from 1000 to 4000 px.
- Text and dimension strings are small connected components; they are dropped before line finding (component max side < 12 % of the image). If labels start appearing as walls, check that filter first.
- Overshoot at corners (lines crossing past each other) is normal in hand sketches. Fusion removes dangling stubs shorter than `max(30, 4 % of min side) + 6` px. If a real short wall (a duct, a WC partition) disappears, that threshold is the suspect.
- Collinear merge tolerance is `(stroke + grow) / 2`. Making it wider merges the inner and outer lines of double-line walls (that broke probe C once).

## Known gaps (good next work)

- **Doors and windows offline**: CV does not detect door arcs or window marks yet; only the VLM finds them. A door arc is a quarter circle touching a wall gap: candidates are `cv2.HoughCircles` on the residual ink or contour arcs whose chord lies on a wall; a window is three short parallel lines inside a wall band. Put candidates in `CVGraph.openings` with honest confidence.
- **Room-size questions**: one per room is too many; ask per row/column of rooms and let the solver share dimensions.
- **Curved walls**: LSD only returns straight segments.

## When to reach for a learned model

Classical CV + VLM is the default (decision D3 in `docs/ARCHITECTURE.md`): it needs no training data and its errors are explainable. Bring in a learned model only when the golden set (`docs/08-TESTING-AND-QUALITY.md`, `ml/sketchforge_ml/eval_golden.py`) shows CV is the bottleneck, and only with a licence that allows commercial use (decision D14). See `references/prior-art.md` for the repos worth studying, what each is good at, and the licence caveats.
