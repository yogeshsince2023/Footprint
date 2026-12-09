# Footprint MVP validation · 9 December 2026

## What runs where

Attach a PNG or JPEG in Claude Code and use /plan-present. Claude reads written sizes and visible features, asks about uncertain measurements and generates the HouseModel and design brief after confirmation. The local presentation command consumes that confirmed model, original image and brief. Its image input supplies the transformation opening. It does not independently infer the walls from pixels.

| Decision | MVP choice | Trade-off and validation |
|---|---|---|
| Image interpretation | A vision-capable Claude model already available in the user's Claude Code account | Use the strongest available vision option for ambiguous dimensions. A smaller vision model can handle clean drawings and revision text. Real model accuracy, latency and charges were not tested in the local-only run. |
| Furniture symbols | Optional OpenCV in cropped, rectified rooms, followed by human review | Local processing with no external inference. Bed, sofa and dining table tests include a bed under blur, JPEG compression, rotation, noise and broken strokes. Messy real drawings remain unbenchmarked. |
| Design | Claude supplies room-specific choices and can specify exact placements. Local placement tests alternative wall orientations when omitted. | Common model dimensions make the options comparable. Same-level room-use swaps require confirmed north and are advisory. The solver checks footprints and door proximity, without verifying accessibility or construction feasibility. |
| Preview | Bundled Three.js, GLB and inline SVG | Single offline viewer supports rotation, walk, linked rooms, moving pieces, undo and export. WebGL is required. Only rectangular measured lots are supported. |
| Still images | Optional local Blender Cycles via a restricted stdio MCP subprocess | Geometry, finish colors, furnishings and area lights are reproducible. Simple procedural surfaces and furnishings remain illustrative. Interior cameras are generated for four-corner rooms at least 1.7 m across both axes. |
| Video | WebGL walkthrough and MediaRecorder | Geometry stays consistent between plan and preview. This is a silent rendered transformation. Text-to-video services would add API cost and could change the layout between frames. Chrome recorded and decoded a 1280 × 720 WebM offline. |

## Infrastructure and cost

The core installer needs Node 18+ and Python 3.10+ with pydantic and jsonschema. Initial package installation and an actual Claude session require network access. The viewer itself needs no server, CDN, database or hosted GPU. The optional computer vision helper needs OpenCV and NumPy. The tested render environment used Python 3.13, bpy 5.3.1 and mcp 1.30.0. Allow extra disk for the optional Blender environment and output files.

| Measured local stage | Observation on this Windows machine |
|---|---|
| Confirmed sample to three options | 0.99 s in the final installed run, including validation, solar sampling, Vastu and export |
| Separate fixture with confirmed north and Vastu alternative | 2.03 s for two viewers |
| Cycles at 1120 × 700, 16 samples | 47.39 s through the exterior and four interiors, excluding environment installation |
| Browser transformation | 26-second programmed sequence, 9,515,229 bytes recorded. Actual frame rate depends on GPU and browser. |

Local processing used zero paid inference calls. For an illustrative rate calculation, 12,000 input tokens at $3 per million plus 6,000 output tokens at $15 per million gives $0.126 per conversion. These are example rates for testing the calculator, not a provider quote. Substitute metered input and output counts and the user's actual rates in brief.usage. If omitted, run.json leaves estimatedModelUSD null. Subscription charges, cached inputs, additional calls, taxes, retries and power are separate. At an illustrative 200 W and $0.20/kWh, 47.39 seconds of rendering costs about $0.00053 in electricity.

## Local acceptance evidence

The installed skill used the repository hand drawing, the checked-in model and a prepared three-option brief. The original plan has no window symbols, the kitchen and second bedroom have no confirmed path from the entrance, and true north is unknown. The example location and north are assumptions. No doors or windows were invented. A separate test fixture marked north known solely for exercising alternative generation.

Reproduce the local run with the README command. Compare the furniture in the three SVG files. Select a piece, move it inward, undo, attempt an invalid move and save the layout. Test the WebM in Chrome. For the furnished Blender scene use the command in plan-blender.md with --interior interior-1.json.

Remaining validation is a live Claude image reading and generated proposal from a new drawing, plus accuracy testing on real furnished plans. Local tests used a prepared brief and did not send user files to a model.
