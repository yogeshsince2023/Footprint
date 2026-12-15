# Footprint

## Install the skill with npx

Run from the project folder with Node.js 18+, Python 3.10+ and Git installed. To use the current GitHub branch, run

```sh
npx --yes "github:yogeshsince2023/Footprint#codex/architect-presentation" install
```

The npm package command is `npx footprint-ai install` once the package is published. Verify the package links to this repository before running it.

Footprint checks local settings folders and executable names without launching the apps. Detection is a hint. Select any combination by number (for example `1,2`), type `detected` or `all`, or press Enter to cancel. To skip the picker, append one or more IDs after `install`, for example `install codex claude-code`.

| ID | Project skill folder |
| --- | --- |
| `codex`, `antigravity` | `.agents/skills/sketch-to-3d` (one shared copy) |
| `claude-code` | `.claude/skills/sketch-to-3d` plus commands in `.claude/commands` |
| `cursor` | `.cursor/skills/sketch-to-3d` |
| `windsurf` | `.windsurf/skills/sketch-to-3d` |
| `vscode` (Copilot) | `.github/skills/sketch-to-3d` |

The installer checks every destination for conflicts before copying. If a skill or command already exists, rerun with only new destinations. Each new folder gets its own Python environment, dependency installation, sample model check and test viewer build. If setup fails, use the printed retry command, then install any remaining destinations. Keep `.venv/` and `__pycache__/` out of version control.

After “Skill ready”, reopen the project, attach a plan and ask “Use Footprint to check this sketch and flag missing dimensions.” The Studio server requires the repository checkout.

**[Footprint Studio pilot](studio/README.md)** adds project intake, private studio accounts, issued revisions, saved edits and revocable client PDF reviews to this repository. Run the local preview with sample data before enrolling a studio.

## Start in the chat where you attach the sketch

Open the repository root as your workspace, or extract the portable skill package into a fresh project. Keep both hidden directories together. Claude Code uses `.claude/skills/sketch-to-3d`. Codex and Antigravity can discover `.agents/skills/footprint`, which points to the same implementation. VS Code needs a skill-capable agent such as Copilot Chat in agent mode. Select a host with image access and permission to run workspace commands.

Attach the plan in that chat and ask “Use Footprint to read this sketch. Check the dimensions and door access with me before building the design.” If the skill is not discovered, ask the same host to read `.claude/skills/sketch-to-3d/SKILL.md` directly. Give it the local image path if the attachment cannot be saved. The host handles vision and questions. The local scripts make no separate AI calls. Your host's own data policy still applies.

1. The agent separates written dimensions from guesses and flags unresolved details. For local setup use `node .claude/skills/sketch-to-3d/scripts/sf.mjs setup --here`. This leaves other apps’ settings alone.
2. Run `node .claude/skills/sketch-to-3d/scripts/sf.mjs review model.json sketch.png brief.json` to compare the model to recorded counts and wall measurements. The checker cannot independently interpret the image. [Review instructions](.claude/skills/sketch-to-3d/commands/plan-review.md) describe the optional sketchCheck fields.
3. Open the generated pitch.html, or present.html with rendered stills. **Services** opens the plan and model with wiring, cooling, water and drains. **Edit** opens the furniture tools. **Present** returns to the same meeting.
4. For automatic local saving, start the live viewer from the same project. For offline file sharing only, in **Review design**, choose **Save for agent** before closing. Attach Footprint-changes.json to the original chat and request a revision. The agent can append the file to the review command to check revision identity, notes and edited layouts. The file contains no automatic chat connection. Only load trusted projects and review client requests before applying edits.

**Turn a floor-plan sketch into a dimension-correct 3D house, room-by-room interior designs, a Vastu review and a walkthrough video. Inside Claude Code. No web app, no API key, no server.**

You give Claude Code a picture of a plan (hand drawing, photo of paper, builder brochure). Claude reads it, asks only what is missing, and writes one HTML file you can open in any browser, share, or send to a client.

| Your sketch | What you get |
|---|---|
| <img src="examples/villa-3bhk/sketch.png" width="380" alt="Hand-drawn style floor plan of a 3-bedroom villa"> | <img src="examples/villa-3bhk/demo.gif" width="520" alt="Generated walkthrough: sketch, walls rising, furnished model, walk inside"> |

### Review viewer edits in the same chat

Ask your agent to open your generated presentation in live mode. The two commands below run from the project root in separate terminals. Use the presentation directory containing review.json, model.json, brief.json and the original layouts. Supply the optional relative path to a matching exported present.html inside that directory to include stills.

```sh
node .claude/skills/sketch-to-3d/scripts/sf.mjs live out/meeting
node .claude/skills/sketch-to-3d/scripts/sf.mjs changes out/meeting
```

Open the private loopback link printed by the first command. After editing, wait for **Saved locally** and say **Check my changes** in the original chat. The agent reads the second command’s result with before/after furniture coordinates, notes, preferences and view context. It must have access to the same project files. This does not initiate an AI call or automatically update approved drawings or renders.

Keep the private link on this computer. Only serve a trusted, locally generated workspace. A standalone HTML opened from disk remains offline. Stop the server with Ctrl+C. It also expires after eight hours without a page load or save. Run live again for a fresh link and the same draft. Details are in [the live workflow](.claude/skills/sketch-to-3d/commands/plan-live.md).

**[Download the Pune villa presentation](examples/villa-3bhk/pitch.html)** using GitHub’s Download raw file button. Open it in a WebGL2 browser. Everything runs offline.

1. Switch from Sketch to Plan and select a room to inspect it in 3D.
2. Compare the three finishes, open Site, or play the transformation. Choose Renders to see the five Blender interiors for Sandstone and teak.
3. Open Review design to mark a preferred option and add comments by room. Download the review before closing the tab. Nothing is sent automatically.

The presentation uses a two-bedroom villa study with a proposed seating arrangement. The source drawing and model are embedded in both HTML files. Share only approved material. Add a `reviewPoints` array of questions to the brief to flag assumptions for client confirmation.

### Render and export the villa

Run from the repository root with Node and `uv` installed. Use new output directories for each revision. The first render downloads the Python Blender runtime and its dependencies. No external inference service is involved in rendering or drawing export.

```sh
node .claude/skills/sketch-to-3d/scripts/sf.mjs present examples/villa-3bhk/model.json examples/villa-3bhk/sketch.png out/meeting examples/villa-3bhk/pitch-brief.json
node .claude/skills/sketch-to-3d/scripts/sf.mjs render out/meeting/house.glb stills --lat 18.52 --north 0 --hour 15 --interior interior-1.json --samples 32 --large --exchange
node .claude/skills/sketch-to-3d/scripts/sf.mjs export out/meeting out/sheets --option 1 --images out/meeting/stills
```

- Open `out/sheets/present.html` and choose **Renders** to see the selected concept. The stills are labelled with their concept and stay fixed while you compare the live options. The file includes the drawing and project data.
- Print `proposal.pdf` at 100% on A3. Each plan has a scale, numbered schedule, room extents and polygon areas. Use the layered DXF files for millimetre model space and `rooms.csv` for the schedule.
- Skip the render step and omit `--images` for a drawing-only export. Add `--gpu` on a compatible NVIDIA OptiX machine. The render step writes PNGs, a Blender scene and, with `--exchange`, FBX and binary USD. Materials may vary across importers.

These are concept studies. The Pune example assumes north up and has an unresolved doorway. Review the drawing, furniture clearances, levels and all openings before design sign-off. See [export instructions](.claude/skills/sketch-to-3d/commands/plan-export.md) for limits and review steps.

The video is generated by the tool itself from that one sketch: [`demo.mp4`](examples/villa-3bhk/demo.mp4) (full quality). Try the result live, no setup: download and open [`examples/villa-3bhk/viewer.html`](examples/villa-3bhk/viewer.html).

## What it does

- **Reads your sketch** and lists every room, door and window it sees, plus what it had to guess. You approve before anything is built. Written dimensions always beat drawn lengths.
- **3D house** from exact dimensions: orbit, roof cutaway, intro animation, **Walk** inside (walls stop you), 20-second **Tour**, lawn, fence, trees and furniture.
- **Sun and shadows:** slider from 6 am to 9 pm, summer and winter, for your city.
- **Interior design options:** three room-by-room concepts (floor, wall accent, light colour, furniture colours) you can switch live. Claude writes them for *your* household, budget and style.
- **2D plan linked to 3D:** click a room on the plan or in 3D. Move furniture, undo, save the layout or the plan as SVG.
- **Vastu review (optional):** room zones, entrance direction, advice and swap suggestions. It is guidance, never a certification.
- **Transformation video:** one click records a 26-second WebM: your sketch, walls rising, furnished rooms, a walk-through.
- **Services plan (routed, not guessed):** where the distribution board, switchboards, fans, AC (with tonnage), air cooler, geysers, taps, overhead tank, sump, soil stacks and drains should go, with circuits, load and supply estimate. Pipes and cables are routed along walls and through doors, share trunks, and each layer explains why it goes where it does. Works on two or more storeys: one stack and riser through every floor, a rising main beside the stair. Toggle Wiring, AC and fans, Water pipes and Drains with the buttons under the 3D view. Drawn on the 2D plan and in 3D, tuned to your household and climate.
- **Full-house exterior:** porch and car-port get pillars, canopy slab, entry steps and a car ramp; balconies get railings; flat roofs get a coping cap; hip, gable and shed roofs are drawn as real pitched roofs with overhang (set `kind` in the model). Open the roof cutaway to see inside.
- **Honest checks:** rooms too small, missing doors, no daylight. It flags problems and never silently changes your drawing.

## Install (Windows, macOS, Linux)

You need [Claude Code](https://claude.com/claude-code), **Node 18+** and **Python 3.10+**.

- macOS: `brew install node python@3.12`
- Windows: `winget install OpenJS.NodeJS` and `winget install Python.Python.3.12`
- Linux: your package manager (Debian/Ubuntu also needs `python3-venv`)

```
git clone https://github.com/yogeshsince2023/Footprint.git
cd Footprint
node .claude/skills/sketch-to-3d/scripts/sf.mjs setup
```

It copies the skill to `~/.claude/skills/sketch-to-3d`, makes its own small Python environment (`pydantic` and `jsonschema` only), builds a test house, and ends with `OK. Skill ready`. Use `--dest <folder>` to install somewhere else.

**Or as a plugin**, inside Claude Code:

```
/plugin marketplace add yogeshsince2023/Footprint
/plugin install sketch-to-3d@footprint
```

## Use it

1. Open Claude Code in any folder. Run `/model` and choose your most capable model; reading sketches needs strong vision.
2. Attach your image and type `/plan-present` plus what you want, for example:
   `/plan-present ./plan.png family of four, warm modern, budget friendly, Vastu friendly, Pune`
3. Claude lists what it sees and asks a few questions (one real dimension, units, city). Answer, then say OK.
4. Open the HTML file it creates. Done.

Simpler: `/sketch-to-3d ./plan.png` builds just the 3D house.

| Command | Does |
|---|---|
| `/sketch-to-3d <image>` | the full flow |
| `/plan-present <image>` | design brief, room-specific options, editable plans, offline viewer, video |
| `/plan-read <image>` | list rooms, doors, windows and guesses, then wait for your OK |
| `/plan-build [image or name] [city]` | write the model, check it, build the viewer |
| `/plan-design` | create or refine up to three personalised design options |
| `/plan-sun <city>` | direct sun hours by room, June and December |
| `/plan-services` | wiring, AC / fan / cooler, water tank, taps, drains for your household |
| `/plan-vastu` | compass-based guidance, entrance preference, room swaps |
| `/plan-blender` | optional photoreal still renders and Blender scene (needs Blender, see below) |
| `/plan-inspect` | one-page buyer report with 5 questions for the builder |

## Try it without Claude

The repo has two ready examples. After setup:

```
node ~/.claude/skills/sketch-to-3d/scripts/sf.mjs present examples/villa-3bhk/model.json examples/villa-3bhk/sketch.png out/villa examples/villa-3bhk/pitch-brief.json
```

Open `out/villa/pitch.html` for client review or `out/villa/viewer.html` for editing. Windows path for the skill: `C:\Users\<you>\.claude\skills\sketch-to-3d`. Output folders must be new.

## Good to know

- **North:** unless the sketch shows a north arrow, the top of the sheet is assumed north. Sun and Vastu results say so. Give the real north for real answers.
- **Defaults are not from your sketch:** lawn, driveway, patio, fence, trees and furniture are suggested extras. Switch them off with `--no-site` and `--no-furniture`. Add a pool only with `--pool`.
- **Sizes:** if written sizes and the drawing disagree, the model follows what Claude confirmed with you. Always confirm real dimensions before using any output for construction.
- **Not for construction:** these are concept visuals. The checks are advice, not code compliance, and the Vastu review is not a certification.
- **Recording video** needs a browser with WebM recording (Chrome, Edge, Firefox) and the page visible while it records.
- **Optional Blender renders:** `/plan-blender` uses [`uv`](https://docs.astral.sh/uv/) to fetch Blender's Python module on first use (large download). Skip it if you only need the viewer.
- **Optional furniture detection:** OpenCV helper for simple bed/sofa/table symbols, always reviewed by a person.
- **Offline:** the viewer embeds everything. Setup and Claude itself need internet.
- **Not included:** IFC/DXF export, curved or sloped roofs, non-rectangular plots, reading furniture from messy drawings without review.

## Troubleshooting

| Problem | Fix |
|---|---|
| `Python env missing` | `node .claude/skills/sketch-to-3d/scripts/sf.mjs setup --here` |
| `No Python 3.10+ found` | install Python (see above), reopen the terminal, run setup again |
| Viewer is blank | open the browser console. Usually the model failed `check`; run `sf.mjs check out/<name>.json` |
| `file://` blocked in your browser | in the output folder run `python -m http.server` and open `http://localhost:8000` |
| Debian/Ubuntu venv error | `sudo apt install python3-venv` |

## Layout of the repo

- `.claude/skills/sketch-to-3d/` the skill: instructions, slash commands, scripts, templates, checker and a bundled 3D builder
- `.claude/skills/sketch-to-3d/tests/` Python tests for the design checks and Vastu rules; Node tests sit beside the scripts
- `examples/` `villa-3bhk` (3 bedrooms, temple, parking) , `hand-2bhk` and `duplex-3bhk` (two storeys, stair, stacked baths), each with sketch, model, viewer and plan
- `.claude-plugin/` plugin manifest

The earlier full web app (Next.js studio, API, research docs) was removed to keep this a single usable tool. It is still in git history at tag `pre-cleanup-full-stack`.

## Develop

```
node --test ".claude/skills/sketch-to-3d/scripts/*.test.mjs"
python -m pip install pytest pydantic jsonschema && python -m pytest .claude/skills/sketch-to-3d/tests
```

CI runs both, installs the skill into a temporary folder and builds both examples on Windows, macOS and Linux with Python 3.10 and 3.12.

## License

MIT. See [LICENSE](LICENSE).
