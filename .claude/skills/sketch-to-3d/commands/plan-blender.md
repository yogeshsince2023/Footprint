---
description: Render a checked house in an isolated Blender Cycles process using local MCP.
argument-hint: <model.json> [latitude] [solar hour] [--exchange]
---

Use the sketch-to-3d skill. Check the requested model and report findings. Keep the browser viewer available. Choose fresh filenames. Confirm latitude and north or label assumptions.

1. Run `node <skill-dir>/scripts/sf.mjs build out/house.json out/house.html --lat 28.6 --glb out/house.glb` with the project's actual names and latitude. The GLB contains the building. For furniture, floors, accent finishes, room lighting and room cameras, use the presentation folder and add `--interior interior-1.json` to the render command (or pass interior to the MCP tool). This filename must be beside the GLB. Change 1 to the selected option number. Inspect room-N.png using views.json to identify rooms. For the integrated rendering and drawing workflow follow commands/plan-export.md. Site landscaping stays in HTML.
2. If the local render_house MCP tool is connected, use it with the GLB filename under SKETCH_RENDER_ROOT. Otherwise run the one-shot local server and client together with `uv run --no-project --python 3.13 --with bpy==5.3.1 --with mcp==1.30.0 python <skill-dir>/scripts/render_house.py out/house.glb render-01 --lat 28.6 --north 0 --hour 15 --exchange`. Replace example coordinates. This optional environment downloads Blender on first use. It leaves open Blender projects alone.
3. The output folder must be new and directly beside the GLB. The default is December 21, solar time. Add --june for June 21. Omit --exchange to skip FBX and binary USD. Inspect view.png before reporting. Open house.blend and play frames 1–240 for a ten-second camera orbit.
4. If unavailable, give the HTML and GLB plus the error. Do not claim a render succeeded without checking the files.
