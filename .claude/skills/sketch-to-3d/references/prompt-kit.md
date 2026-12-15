# Prompt kit

## A. Brief template (rewrite weak requests into this)

```
Goal: 3D model of <what> from the attached <hand sketch | plan | brochure>.
Source quality: <clean | messy | photo of paper | printed>. Treat written dimensions as truth.
Scale: <known dimension or "assume standard 9 ft / 2.7 m ceilings">.   Units: <ft-in | metric>.
Floors: <n>.  Roof: <flat | sloped>.  North: <angle or "up">.  City: <for sun, optional>.
Deliverable: native CAD/BIM/3D package (`A001-floor.dxf` for AutoCAD, `house.glb` & `house.obj` for Blender, `house.ifc` for Revit/BIM, `proposal.pdf`, `boq.xlsx`).
Rules: list every guess; ask before building; no invented rooms.
```

Example. User says: "make this 3d" + image. Rewritten: "Goal: 3D CAD/BIM model of this house from the attached hand sketch. Source quality: clean. Scale: unknown, will ask. Units: ft-in (sketch shows 12'x10'). Floors: 1. Roof: flat. Deliverable: DXF + GLB/OBJ + IFC + PDF sheets + BOQ ... I need one real dimension to fix the scale: what is the overall width?"

## B. Stage prompts (the sequence that works, adapted from the user's own prompts)

Use the ones that fit; never skip the read-and-confirm stage.

1. **Read.** "Read this plan carefully. List the lot size, house size, every room with its size, every door and window, garage, driveway, patio, pool, fence, and which way is north if shown. Flag anything you had to guess. Wait for my OK before you build."
2. **CAD & 3D Package.** "Build the confirmed model into AutoCAD DXF (`A*-floor.dxf`), Blender 3D (`house.glb` / `house.obj`), IFC4 BIM (`house.ifc`), and printable sheets (`proposal.pdf`)." (`sf.mjs cad` + `sf.mjs export` generates all native files cleanly.)
3. **Interiors & Options.** "Generate 3 interior layout options with furniture, colours, MEP service layers (`A-ELEC`, `A-PLUMB`, `A-HVAC`), and an Indian-market BOQ (`boq.xlsx`)."
4. **Sun & Vastu.** "Evaluate solar exposure for `<city>` using the plan's north arrow (`/plan-sun` / `--sun-json`) and run conceptual Vastu checks (`/plan-vastu`)."
5. **Inspector.** "Act like a home inspector looking only at this plan. One-page buyer report: rooms that are small for their use, where a king bed or 3-seat sofa will not fit, wasted space, storage, kitchen-to-garage distance, what neighbours can see. End with 5 questions to ask the builder." (from the model plus `check_model.py` findings)

## C. Out of scope for this skill

Lead generation and outreach messages (finding agents or builders, writing DMs, pricing offers) are sales work, not modelling. Do them as a separate task if the user asks.
