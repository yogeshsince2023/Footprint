---
description: Check a source sketch and HouseModel together, or apply requested revisions and regenerate CAD/BIM/3D exports.
argument-hint: <sketch> <model.json> <brief.json>
---

Use the sketch-to-3d skill.

1. Compare the attached sketch image visually against `model.json` (room labels, written dimensions, wall chains, door/window locations, north).
2. Run:

```sh
node "<skill-dir>/scripts/sf.mjs" review out/<project>/model.json "<sketch>" out/<project>/brief.json
```

3. Report any `COUNT`, `SCALE`, `NORTH`, `LABEL`, `ROOM_NO_ACCESS`, or low-confidence `RECHECK` findings.
4. For requested changes, update `model.json` / `brief.json` (or use MCP tools `update_room`, `edit_opening`, `edit_wall`, `move_furniture`), validate with `sf.mjs check`, and regenerate into a fresh folder with `sf.mjs sync` (or `sf.mjs cad`).
