# Footprint

**Turn a floor-plan sketch, photo, or brochure into AutoCAD (`.dxf`), Blender (`.glb`, `.obj`, `.blend`, `.fbx`, `.usdc`), Revit/BIM (`.ifc`), Excel BOQ (`.xlsx`), and A3 PDF sheets — directly inside Claude Code, Codex, Antigravity, Cursor, or Windsurf.**

No web app, no laggy browser viewer, and no separate AI API key required. Your agent reads the sketch and Footprint generates industry-standard CAD, BIM, and 3D files.

## Install

Requires **Node.js 18+**, **Python 3.10+**, and **[uv](https://docs.astral.sh/uv/)** (for PDF/DXF/Blender exports).

In your project folder:

```sh
npx footprint-ai install
```

Choose platforms by number, enter `detected` or `all`, or press Enter to cancel. For a specific agent use `npx footprint-ai install codex`. Other IDs are `claude-code`, `antigravity`, `cursor`, `windsurf` and `vscode`.

**Upgrading from 0.1.0** — Version 0.2.0 replaces the HTML viewer with direct CAD/BIM exports. Existing project copies stay unchanged. Run `npx footprint-ai@latest install` in a fresh project to keep your old workspace available. Use `npm view footprint-ai version` to check the published release. To request pipes, wiring and HVAC, ask for services or use `--services` with the CAD command.

**Claude Code plugin:**

```text
/plugin marketplace add yogeshsince2023/Footprint
/plugin install sketch-to-3d@footprint
```

**MCP server config** (for live agent tools `get_project`, `check_design`, `move_furniture`, `update_room`, `edit_opening`, `edit_wall`, `estimate_budget`, `sync_cad`, `export_drawings`):

```sh
npx footprint-ai mcp-config
```

## Quick Start

1. Attach a floor-plan image in your agent chat and ask: *"Use Footprint to read this sketch and generate AutoCAD DXF, IFC, Blender GLB, and BOQ."*
2. Confirm the room sizes, openings, and assumptions.
3. Footprint outputs a folder with:
   - `cad/A001-floor.dxf` — layered metric AutoCAD DXF (`A-WALL`, `A-GLAZ`, `A-DOOR`, `A-FURN`, `A-ROOM`, `A-DIMS`, plus `A-ELEC`, `A-PLUMB`, `A-HVAC` when `--services` or `brief.services` is requested)
   - `cad/house.ifc` — IFC4 BIM model for Revit / ArchiCAD / FreeCAD
   - `house.glb` & `cad/house.obj` — 3D meshes for Blender / Rhino / 3ds Max
   - `cad/proposal.pdf` & `plan-1-floor-1.svg` — scaled A3 drawings & SVGs
   - `cad/boq.xlsx`, `boq.csv`, `rooms.csv` (and `services.csv` when services are requested) — Indian-market BOQ & schedules

Run locally from the repo:

```sh
node .claude/skills/sketch-to-3d/scripts/sf.mjs setup --here
node .claude/skills/sketch-to-3d/scripts/sf.mjs cad examples/villa-3bhk/model.json out/villa-cad --brief-json examples/villa-3bhk/brief.json --sketch examples/villa-3bhk/sketch.png
```
