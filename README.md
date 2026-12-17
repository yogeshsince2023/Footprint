# Footprint

**Floor-plan sketch in. CAD, BIM and 3D files out.**

Give your AI agent a hand sketch, a plan photo or a builder brochure. Footprint turns it into AutoCAD (`.dxf`), Revit/BIM (`.ifc`), Blender (`.glb`, `.obj`, `.blend`, `.fbx`, `.usdc`), A3 PDF sheets and an Excel BOQ. It runs inside Claude Code, Codex, Antigravity, Cursor, Windsurf or VS Code.

No web app, no browser viewer and no separate AI API key. Your agent reads the sketch. Footprint builds the files.

## Three-bedroom villa walkthrough

| Original floor plan | Animated 3D walkthrough |
|---|---|
| <img src="examples/villa-3bhk/sketch.png" width="300" alt="Villa floor plan sketch"> | [<img src="examples/villa-3bhk/demo.gif" width="520" alt="Animated preview of the villa taking shape, followed by an interior walkthrough">](https://raw.githubusercontent.com/yogeshsince2023/Footprint/main/examples/villa-3bhk/demo.mp4) |

[Download the HD walkthrough (MP4, 26 seconds, 2.1 MB)](https://raw.githubusercontent.com/yogeshsince2023/Footprint/main/examples/villa-3bhk/demo.mp4) · [View the villa example](examples/villa-3bhk)

This recording shows Footprint’s earlier browser viewer. Version 0.2.0 exports the design directly as `house.glb`, `house.ifc`, `A001-floor.dxf`, `proposal.pdf` and `boq.xlsx`. Open `house.glb` in Blender to explore the model.

## Quick start

1. **Install** (needs Node 18+, Python 3.10+ and [uv](https://docs.astral.sh/uv/)). Pick one:

   **Claude Code plugin** (works in every project):
   ```text
   /plugin marketplace add yogeshsince2023/Footprint
   ```
   ```text
   /plugin install sketch-to-3d@footprint
   ```
   Run them one at a time, then restart Claude Code.

   **Any agent, in your project folder:**
   ```sh
   npx footprint-ai install
   ```
   Choose platforms by number, or enter `detected` or `all`. For one agent: `npx footprint-ai install codex`. IDs: `claude-code`, `codex`, `antigravity`, `cursor`, `windsurf`, `vscode`.

2. **Read the sketch.** Attach the image and run:
   ```text
   /plan-read
   ```
   Footprint lists every room, door, window and assumption. Check them against your drawing and reply OK, or correct what is wrong.

3. **Build.** Use your city, so the sun position is right:
   ```text
   /plan-build Delhi
   ```

Slash commands need Claude Code with the plugin or a project install. In a plain chat window, describe the task instead: *"Use Footprint to read this sketch and generate DXF, IFC, GLB and BOQ."*

## Commands

| Command | What it does | Example |
|---|---|---|
| `/plan-read <image> [known size]` | Reads the sketch, lists rooms, openings and guesses, waits for your OK | `/plan-read overall width 40 ft` |
| `/plan-build [image or model] [city]` | Builds DXF, IFC, GLB, OBJ, PDF and XLSX from a confirmed plan | `/plan-build Delhi` |
| `/plan-present <image> [brief]` | One go: image and requirements to the full package | `/plan-present plan.png family of 4, budget 40 lakh` |
| `/plan-review <sketch> <model> <brief>` | Compares sketch and model, or applies your changes and rebuilds | `/plan-review sketch.png out/house.json out/brief.json` |
| `/plan-design [model] [style, budget]` | Up to three room-by-room finish and furniture options | `/plan-design modern, light colours, 30 lakh` |
| `/plan-services [model] [people] [climate] [cooling]` | Wiring, AC and fans, water tank, plumbing and HVAC on DXF layers | `/plan-services 4 people hot-dry AC` |
| `/plan-vastu [model] [north degrees] [--strict]` | Vastu placement review, with an optional room-swap variant | `/plan-vastu out/house.json 0` |
| `/plan-sun <city> [model]` | Plain-words sun and shadow report by season | `/plan-sun Jaipur` |
| `/plan-inspect [model or image]` | One-page buyer report ending in 5 questions for the builder | `/plan-inspect out/house.json` |
| `/plan-blender <model> [latitude] [hour]` | Cycles renders plus `.blend`, `.fbx` and `.usdc` | `/plan-blender out/house.json 28.6 15` |
| `/plan-export <project> <new-folder> [option]` | Re-exports drawings and BOQ from an existing project folder | `/plan-export out/project out/sheets 1` |

Typical order: `/plan-read`, then `/plan-build`. Add `/plan-design`, `/plan-vastu`, `/plan-services` and `/plan-blender` as needed.

Pipes, wiring and HVAC are **opt-in**. Run `/plan-services`, or ask for services.

## What you get

```text
out/<name>-cad/
  house.glb                 3D model for Blender, Rhino, 3ds Max, any GLB viewer
  walk.html                 first-person walk-through, one offline file (walls stop you)
  cad/A001-floor.dxf        layered metric AutoCAD plan
  cad/house.ifc             IFC4 BIM model for Revit, ArchiCAD, FreeCAD
  cad/house.obj             Wavefront mesh
  cad/proposal.pdf          scaled A3 sheets
  plan-1-floor-1.svg        plan drawings
  cad/boq.xlsx, boq.csv     Indian-market bill of quantities
  cad/rooms.csv             room schedule
```

DXF layers: `A-WALL`, `A-GLAZ`, `A-DOOR`, `A-FURN`, `A-ROOM`, `A-DIMS`. With services: `A-ELEC`, `A-PLUMB`, `A-HVAC` and `services.csv`.

To check the 3D model, open **`walk.html`** in any browser: click, then W A S D and the mouse. Walls, glass and furniture stop you and doors let you through. `O` gives an overview, `H` hides the ceiling. Or open `house.glb` in Blender.

### Office options

Put these in the brief JSON, or just ask for them:

| Option | Effect |
|---|---|
| `"falseCeiling": 300` | bordered false ceiling, 300 mm drop, raised centre |
| `"led": true` | LED cove strip and 600 mm panel lights |
| `"floor": 5` | the office is on floor 5 (raises the level and names it) |
| wall `"tags": ["glass"]` | glass partition in aluminium frames, glass doors |
| `"services": true` (or `--services`) | lights, AC and sockets, shown by the **Services** button in `walk.html`. Office rooms get ceiling cassette AC markers and no ceiling fans |
| room `"tags": ["windowless"]` / `["compact"]` | silences the no-window / small-room warnings |

Office rooms (`office`, `cabin`, `conference`, `reception`) get desk grids, a conference table with chairs, cabin desks with visitor chairs and a reception counter.

## How accurate is it

- Your agent reads the image, so a clean drawing with dimension labels reads best. Messy hand sketches can misread a wall or a size. Always check the `/plan-read` list.
- A rule checker flags problems such as rooms with no door or an opening that does not fit its wall. It cannot tell that a wall was drawn in the wrong place.
- If the written lengths on a sketch do not add up to the overall size, Footprint flags the difference and asks, and the checker compares each label with the drawn room (`DIM_MISMATCH`).
- Plans rarely show floor height, wall thickness or sill height. Footprint asks, or uses marked defaults.
- Only the plan view is read. Elevations and sections are ignored.
- The result is dimensionally right but is not a construction model. Wiring and plumbing layouts are concept plans: an electrician or plumber must confirm them.

## Examples

`examples/` has ready inputs: `villa-3bhk`, `duplex-3bhk`, `apartment-1bhk`, `hand-2bhk` and `commercial-office`. Each has a sketch, model and brief.

Run one from this repo:

```sh
node .claude/skills/sketch-to-3d/scripts/sf.mjs setup --here
node .claude/skills/sketch-to-3d/scripts/sf.mjs cad examples/villa-3bhk/model.json out/villa-cad --brief-json examples/villa-3bhk/brief.json --sketch examples/villa-3bhk/sketch.png
```

## More

**Upgrading from 0.1.0.** Version 0.2.0 replaces the HTML viewer with direct CAD and BIM exports. Existing project copies stay unchanged. Run `npx footprint-ai@latest install` in a fresh project to keep your old workspace. Check the published version with `npm view footprint-ai version`.

**MCP server** for live agent tools (`get_project`, `check_design`, `move_furniture`, `update_room`, `edit_opening`, `edit_wall`, `estimate_budget`, `sync_cad`, `export_drawings`):

```sh
npx footprint-ai mcp-config
```

## License

MIT
