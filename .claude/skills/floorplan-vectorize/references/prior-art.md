# Prior art: floor-plan recognition repos (researched 2026-12-08)

Star counts and licences change; check the repo before you rely on one. Research-only licences (or no licence) mean: read the paper and code for ideas, evaluate offline, never ship the weights or the dataset (decision D14).

## Learned vectorizers (raster → polygons)

| Repo | Idea | Use for SketchForge |
|---|---|---|
| [Cornell-VAILab/Raster2Seq](https://github.com/Cornell-VAILab/Raster2Seq) (SIGGRAPH 2026) | Each room is a labelled polygon emitted as a token sequence | Strongest current approach for clean plans; output maps directly onto `Room.polygon` + `type`. Study its sequence format for our VLM JSON too |
| [ywyue/RoomFormer](https://github.com/ywyue/RoomFormer) (CVPR 2023) | Transformer with two-level queries (rooms → corners) predicts all room polygons in parallel | Baseline for room polygons without a separate wall-graph step |
| [art-programmer/FloorplanTransformation](https://github.com/art-programmer/FloorplanTransformation) (ICCV 2017, ~640★) | CNN junction heatmaps + integer programming to assemble walls | The junction-then-assemble idea is close to our noding + polygonize; IP is a cleaner way to pick a consistent wall set |
| [CubiCasa/CubiCasa5k](https://github.com/CubiCasa/CubiCasa5k) (~570★) | 5 000 annotated plans + multi-task segmentation model | Evaluation data for printed plans; check its licence before any training use |
| [daegeun-kim/neural_floorplan](https://github.com/daegeun-kim/neural_floorplan) (GPL-3.0) | Segmentation + graph wall extraction → classified SVG | Reference for segmentation → graph; GPL means do not copy code into the product |
| FloorplanVLM (arXiv 2602.06507) | Qwen2.5-VL fine-tuned to emit vector JSON | Evidence that a VLM can output geometry, not only labels; a future option for S3 |

## Hand-sketch specific

| Repo | Idea | Use |
|---|---|---|
| [marlucool/floorplan-digitizer](https://github.com/marlucool/floorplan-digitizer) | YOLOv8 for symbols + OCR for dimension digits → DXF | Pattern for door/window symbol detection and digit OCR on hand plans |
| [fadyazizz/FloorPlanTo3D-unityClient](https://github.com/fadyazizz/FloorPlanTo3D-unityClient) | Mask R-CNN behind a REST API, handles hand-drawn elements, Unity client | Similar API split to ours (analyse → 3D client) |
| [TINY-KE/FloorPlanParser](https://github.com/TINY-KE/FloorPlanParser) | Service returning wall/door/window start–end points as JSON | Output format comparable to `CVGraph` |
| [rbg-research/Floor-Plan-Detection](https://github.com/rbg-research/Floor-Plan-Detection) | Detection + super-resolution on CubiCasa5K | Super-resolution helps low-res phone photos before detection |

## Indexes

- [adeerkhan/Awesome-Floorplan-Generation](https://github.com/adeerkhan/Awesome-Floorplan-Generation): curated list of floor-plan generation, reconstruction and raster-to-vector work, including hand-drawn → BIM and SketchPLAN papers.

## How to evaluate one against our pipeline

1. Run it offline on the golden set images; convert its output into a `HouseModel` draft (walls + room polygons in px, then scale).
2. Score with `ml/sketchforge_ml/eval_golden.py` next to our CV result.
3. Only a clear win on hand sketches (not just printed plans) justifies the extra model, GPU cost and licence work. Log the decision in `docs/ARCHITECTURE.md`.
