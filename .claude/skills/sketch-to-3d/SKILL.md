---
name: sketch-to-3d
description: Turn a hand sketch, floor-plan photo or builder brochure into a dimension-correct 3D house inside Claude Code - read the image, rewrite a weak request into a clear brief, ask only the missing facts, write the HouseModel JSON, check it against design rules, and build one HTML file with orbit, roof cutaway, intro animation, walk-through and a sun/shadow slider. Use this whenever the user shares a sketch, plan or floor-plan image, or says "make a 3D model of this", "build my house from this drawing", "walk-through", "3D home from a plan", "sun and shadows on this plan", even if their message is vague, one line, or only an image.
---

# Sketch → 3D house (works directly in Claude Code, no web app)

You are the vision model. You read the image, talk to the user, write one JSON file (the HouseModel, millimetres), then scripts check it and turn it into a 3D page. The HouseModel is the only source of truth: never build 3D any other way.

## 0. First message of a session: setup advice (once, brief)

Say this once, then move on:
- **Model:** reading a sketch is the hardest step and needs strong vision. Ask the user to run `/model` and pick the most capable model available (today Opus 5.5 or Fable 5.2). A smaller model is fine for later edits. If the current model is already that, say nothing.
- **Effort:** high for the first read of a sketch; lower is fine for small edits.
- **Needs on the machine:** Node + `pnpm install` + `pnpm --filter @sketchforge/geometry build` (once), and the project `.venv` for the checker. If `packages/geometry/dist/index.js` is missing, run the build yourself.
- **Allow:** the user may need to approve Bash for `node` and `.venv/Scripts/python.exe` once.

You cannot switch the model yourself. Ask, then continue with what is running.

## 1. Fix the prompt before touching the image

Users send weak prompts ("make this 3d", just an image). Never refuse and never guess silently. Rewrite their request with the brief template in `references/prompt-kit.md`, show the rewritten brief in 6 lines or fewer, and continue unless they correct it. Ask only what blocks the work, in one message:
1. **Scale:** one real dimension (a wall, a room, the overall width), or "assume 9 ft ceilings and standard doors".
2. **Units:** ft-in or metric (default from the dimensions written on the sketch).
3. **Floors:** how many, and whether the roof is flat or sloped.
4. **North and city:** only if they want sun and shadows (default: north up, ask the city for latitude).
5. **Style:** optional, default `contemporary_indian` unless the region says otherwise.

If a sketch has written dimensions, they beat drawn lengths (product rule 2). Clean sketches first; messy ones get a best-effort model with every guess flagged, never a silent one.

## 2. Read the image, then wait for OK

Look at the image closely (zoom if you can). Then list, in this order, and stop for the user's OK before building:
- every room with its label, size (written or estimated) and where the estimate came from,
- every door and window and which wall it is on,
- stairs, balconies, levels, north arrow, scale bar, anything else drawn,
- **Guessed:** everything you assumed, one line each.

For a hard image, run `.claude/skills/floorplan-vectorize/scripts/debug_sketch.py` for measured wall segments in pixels and use them as hints, not truth.

## 3. Write the model

Copy `tests/fixtures/models/01-1bhk.json` (single storey) or `04-g1-duplex.json` (two storeys) to `out/<name>.json` and edit. Rules in `references/housemodel-quickref.md`. Every element Claude invents gets `"source": "ai"` and a `confidence`; user-stated facts get `"source": "user"`, standard defaults `"default"`.

Then check it and fix every error before showing anything:

```
.venv/Scripts/python.exe .claude/skills/sketch-to-3d/scripts/check_model.py out/<name>.json
```

Exit 0 = the model is valid. Findings (including `ROOM_NO_ACCESS`, a room with no door) are advice about the drawing and do not fail the run: tell the user in plain words ("Bedroom 2 is 6.1 m², under the usual 7.5") and let them decide; never auto-fix what they locked.

## 4. Build the 3D page

```
node .claude/skills/sketch-to-3d/scripts/build_viewer.mjs out/<name>.json out/<name>.html --city "<city>" --lat <latitude> --title "<name>"
```

Open `out/<name>.html` in a browser (serve with `python -m http.server` if `file://` is blocked). It has: orbit and zoom, roof cutaway toggle, **Play/Replay** intro (walls grow from the plan lines, then a slow turn), **Walk** (starts at the front door, arrows move, mouse looks, walls stop you, Esc exits), and a **sun slider 6 am to 9 pm** with Summer/Winter and real shadows. North comes from `north.angle` in the model.

Look at it before reporting. If it is blank, open the browser console; most failures are a missing `dist/` build or a model that fails `check_model.py`.

## 5. After the build

- Sun report in plain words (which rooms get morning sun, hot afternoon sun): reason from room positions, `north.angle`, window walls and latitude. Say it is an estimate from the model, not a simulation of the neighbours.
- Home-inspector style review: use the findings from `check_model.py` plus your own read (see the last stage in `references/prompt-kit.md`).
- Exports: DXF `workers/sketchforge_workers/dxf_export.py`, IFC `bim-export` skill, Blender stills `blender-render` skill.
- Fix mistakes by editing the JSON and rebuilding; never edit the HTML.

## Not built yet (say so instead of faking it)

Pool, lawn zones, driveway, patio, fence, trees, furniture, the 20-second guided tour, and a measured "hours of sun". The schema has no site-features type yet; the viewer draws only a plain lawn. Offer to add them as a next step.
