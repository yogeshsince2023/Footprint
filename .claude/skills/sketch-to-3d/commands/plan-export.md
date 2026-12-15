---
description: Export scaled concept plans, room schedules and optional furnished Blender renders from one Footprint presentation.
argument-hint: <presentation-folder> <option-number> [drawings only or renders]
---

Use the sketch-to-3d skill. Start with a fresh output of commands/plan-present.md. Use the selected option number throughout. If the user asks for a demo without choosing an option, use the first option and identify it. Confirm any changes from the editing viewer were incorporated into the source brief and rebuilt before export. Files downloaded from the browser do not update a previous run.

## Drawings

Run the command below for plans without Blender. Replace the paths and option number. The parent directory must exist and the final output directory must be new. The optional tools use uv, which may fetch Python packages on first use.

```
node "<skill-dir>/scripts/sf.mjs" export out/meeting out/drawings --option 1
```

Review the A3 PDF, the millimetre DXF for each level, `house.ifc` (IFC4 BIM), `house.obj` (Wavefront 3D mesh) and `boq.xlsx` against the input. Check the two overall extents, units, reference numbers, door and window positions, furniture footprints, room areas and sheet scale. The overall extents include room edges and wall axes. Room extents are bounding boxes. Area is the polygon area and may include porches or parking. Include `rooms.csv` and `services.csv` for spreadsheet use. The six CAD layers separate walls, window lines, doors, furniture, rooms and dimensions. Door lines mark openings without specifying hinge direction. Check any stair, services, roof and site details separately. The exports are concept drawings for review. No construction approval or code compliance is implied.

## Rendered presentation

Use the actual latitude, clockwise north angle and solar hour. The following values are for the Pune example, with north assumed. The render subdirectory is a new name beside the GLB. Use a new export path as well.

```
node "<skill-dir>/scripts/sf.mjs" render out/meeting/house.glb stills --lat 18.52 --north 0 --hour 15 --interior interior-1.json --samples 32 --large --exchange
node "<skill-dir>/scripts/sf.mjs" export out/meeting out/review --option 1 --images out/meeting/stills
```

- Omit --large for 1120 by 700. Large produces 1680 by 1050. Samples range from 1 to 256. Start at 4 for previews. Use --gpu for OptiX on supported machines. If unavailable, retry in a fresh directory using CPU or reduce samples. The Blender process has a 15-minute limit.
- Cycles renders an exterior massing study and eligible interiors. Room cameras target living, bedroom, dining, office and kitchen spaces at least 1.7 m across with a usable corner. Check views.json and inspect each room image, especially in irregular rooms. Check for occlusion by walls, openings or tall furniture. Site landscaping remains in the browser. Rugs, prints, trim, table settings, curtains and plants are illustrative staging.
- Keep the interior digest with its images. Export checks that the images were made for the selected interior. If the option or layout changes, rerender it. Renders are static for one concept. The interactive model can compare other options. If no camera qualifies, report this and provide the plan set and standard pitch.html.
- Review proposal.pdf, present.html and the room schedule. Only share approved material. The embedded sketch and model are readable. Deliver the Blender scene separately if requested. The --exchange switch also writes FBX and USDC. Recheck materials and units in the target application.
