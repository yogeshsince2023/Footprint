# Footprint

Give Claude Code a floor-plan sketch (a hand drawing, a photo of paper, a builder brochure). It reads it, asks only what is missing, and builds a dimension-correct 3D house as **one HTML file**: orbit and roof cutaway, an intro animation, a **Walk** mode (arrow keys and mouse, walls stop you), and a **sun slider** with summer and winter and real shadows.

No web app and no API key needed. Claude itself reads the image.

**See it first, no setup:** open [`examples/hand-2bhk/viewer.html`](examples/hand-2bhk/viewer.html) in a browser (the older example requires internet for Three.js, newly built viewers work offline). It was built from [`sketch.jpg`](examples/hand-2bhk/sketch.jpg).

A fuller example, a 3-bedroom villa with dressing rooms, temple, parking and verandah: [`examples/villa-3bhk/viewer.html`](examples/villa-3bhk/viewer.html), built from [`sketch.png`](examples/villa-3bhk/sketch.png) with three room-by-room design options, a Vastu review and the 2D plan. Written room sizes differ from the drawn ones in places, so every dimension is the drawn one (26 px per foot); confirm real sizes before using it for anything.

## Install (Windows, macOS, Linux)

You need [Claude Code](https://claude.com/claude-code), **Node 18+** and **Python 3.10+**.

- macOS: `brew install node python@3.12`
- Windows: `winget install OpenJS.NodeJS` and `winget install Python.Python.3.12`
- Linux: your package manager (Debian/Ubuntu also needs `python3-venv`)

Then, in a terminal:

```
git clone https://github.com/yogeshsince2023/Footprint.git
cd Footprint
node .claude/skills/sketch-to-3d/scripts/sf.mjs setup
```

Setup copies the skill to `~/.claude/skills/sketch-to-3d` (Windows: `C:\Users\<you>\.claude\skills`), creates its own small Python environment (only `pydantic` and `jsonschema`), then self-tests by building a house. It ends with `OK. Skill ready at ...`. Use `--dest <folder>` to install somewhere else.

**Or as a plugin**, inside Claude Code:

```
/plugin marketplace add yogeshsince2023/Footprint
/plugin install sketch-to-3d@footprint
```

The first time you use it, Claude runs the same setup for you.

## Use

1. Start Claude Code in any folder. Run `/model` and pick the most capable model you have (reading sketches needs strong vision).
2. Say: `use sketch-to-3d on ./my-sketch.jpg` (or drop in the image). A vague message is fine; the skill rewrites it into a clear brief.
3. Claude lists every room, door and window it sees and what it had to guess, and waits for your OK. Answer its few questions (a real dimension, units, floors, city for sun).
4. It writes `out/<name>.json`, checks it, and builds `out/<name>.html`. Open the HTML file.

## Interior design presentation

In Claude Code, attach the image and run `/plan-present` with your requirements. Confirm the drawing and scale. Claude creates the model and design brief. To reproduce the local stage from the repository without a live AI call, choose a fresh output folder and run

```
node .claude/skills/sketch-to-3d/scripts/sf.mjs present examples/hand-2bhk/model.json examples/hand-2bhk/sketch.jpg out/demo .claude/skills/sketch-to-3d/assets/examples/hand-brief.json
```

Open `out/demo/viewer.html`. Compare designs, open **2D plan**, select a piece and use **Refine layout**. Save the layout or SVG, or use **Record video** and download the WebM. For brief fields and the optional Vastu and Blender workflows see [the presentation command](.claude/skills/sketch-to-3d/commands/plan-present.md).

## Commands

Setup also installs these slash commands (the plugin route ships them too):

| Command | Does |
|---|---|
| `/sketch-to-3d <image>` | the full flow |
| `/plan-present <image>` | guided design brief, room-specific options, editable plans and offline viewer |
| `/plan-read <image>` | list rooms, doors, windows and guesses, then wait for your OK |
| `/plan-build [image or name] [city]` | write the model, check it, build the HTML viewer |
| `/plan-sun <city>` | sampled direct sun by room for June and December |
| `/plan-design` | generate or refine up to three personalized finish and lighting options |
| `/plan-vastu` | optional compass-based guidance, entrance preferences and room swaps |
| `/plan-blender` | optional local Cycles render, animated Blender scene and FBX/USD exports |
| `/plan-inspect` | one-page buyer report with 5 builder questions |

See [MVP validation and processing costs](docs/MVP_VALIDATION.md) for local results, assumptions and limits.

## Check that it works

| What | How | Where to see it |
|---|---|---|
| Install + build on Windows, macOS, Linux (Python 3.10 and 3.12) | CI job `sketch-to-3d skill` | [Actions tab](https://github.com/yogeshsince2023/Footprint/actions) |
| Same thing on your machine | `node .claude/skills/sketch-to-3d/scripts/sf.mjs setup --dest /tmp/skills` | prints `OK. Skill ready` |
| Example model passes the checks | `node ~/.claude/skills/sketch-to-3d/scripts/sf.mjs check examples/hand-2bhk/model.json` | prints rooms, area, findings |
| The viewer | open `examples/hand-2bhk/viewer.html` | Play, Walk, sun slider |
| Full test log | [`docs/TEST_REPORT.md`](docs/TEST_REPORT.md) | latest runs |

## What is in the repo

- `.claude/skills/sketch-to-3d/` the skill (self-contained: scripts, templates, checker, 3D builder bundle)
- `examples/` a sketch, the model Claude wrote from it, and the built viewer
- `docs/` research, architecture decisions and the task tracker (start at `docs/00-INDEX.md`)
- `apps/web`, `apps/api`, `packages/`, `workers/` the earlier web studio and engine (paused, still tested)
- `tools/sync-skill.mjs` rebuilds the skill's bundled copies from the sources; CI fails if they drift

## Defaults and limits

The viewer adds a lawn, driveway, patio, white fence, trees, furniture and a 20 s Tour **as defaults, not read from your sketch**. A pool needs `--pool`. Switch off with `--no-site` or `--no-furniture`.

The viewer links the 2D plan and 3D rooms. Transform animates the sketch or plan into a walkthrough. Record video saves a silent WebM in supported browsers. Claude can supply room choices through /plan-design. Each option has its own editable furniture layout unless you supply a fixed arrangement.

The optional OpenCV helper detects simple bed, sofa and dining symbols in cropped rooms. Review its output before use. Direct sun estimates assume clear sky and building shadows only. A confirmed site brief can specify plot, driveway, patio, pool, trees and fencing. Blender uses a separate optional environment and accepts an interior file alongside the GLB. See [skill instructions](.claude/skills/sketch-to-3d/SKILL.md) for details.
