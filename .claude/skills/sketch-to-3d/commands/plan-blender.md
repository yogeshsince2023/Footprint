---
description: Render a checked house in Blender Cycles and export .blend, .fbx and .usdc files.
argument-hint: <model.json> [latitude] [solar hour] [--exchange]
---

Use the sketch-to-3d skill. Check the requested model and generate `house.glb` + `interior-1.json` first via `sf.mjs cad` (using fresh filenames):

1. Build the CAD/3D folder: `node "<skill-dir>/scripts/sf.mjs" cad out/house.json out/project --lat 28.6`
2. Render Cycles stills, save `house.blend`, and export `house.fbx` + `house.usdc`:

```sh
node "<skill-dir>/scripts/sf.mjs" render out/project/house.glb out/project/stills --lat 28.6 --north 0 --hour 15 --interior interior-1.json --samples 32 --large --exchange
node "<skill-dir>/scripts/sf.mjs" export out/project out/project/sheets --option 1 --images out/project/stills
```

3. Inspect `view.png` and `room-N.png` before reporting. Deliver `house.blend`, `house.fbx`, `house.usdc`, `proposal.pdf`, and the Cycles renders.
