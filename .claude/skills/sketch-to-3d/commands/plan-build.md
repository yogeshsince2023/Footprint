---
description: Build the 3D house (one HTML file) from a plan you already read. Writes the model, checks it, builds the viewer.
argument-hint: [image path or model name] [city for the sun]
---

Use the sketch-to-3d skill to build the house: $ARGUMENTS

If I have not confirmed a reading of the plan in this conversation, run the reading stage first (as in /plan-read) and wait for my OK.

Then:
1. Write `out/<name>.json` from the skill's template with the exact sizes from the plan, walls as centre-lines, written sizes treated as clear sizes. Mark everything you assumed with source "ai" and a low confidence.
2. Run `node <skill-dir>/scripts/sf.mjs check out/<name>.json` and fix every error. Tell me the findings in plain words (small rooms, rooms with no door, rooms with no window).
3. Run `node <skill-dir>/scripts/sf.mjs build out/<name>.json out/<name>.html --city "<city>" --lat <latitude> --title "<name>"`. If I gave no city, leave the sun at the default and say so.
4. Open the HTML to confirm it loads, then tell me the file path and what the buttons do: Play (intro), Roof cutaway, Walk (arrows and mouse), the sun slider and Summer/Winter.

Use --furniture-json for confirmed furniture as described in SKILL.md. Include the source sketch with `--sketch "<image path>"` for Transform. Explain the linked 2D plan, three interior concepts and Record video. Describe the lot and furniture as suggested defaults, mention Tour, and include a pool only when requested. For an optional Vastu review follow /plan-vastu and use the report from this model.
