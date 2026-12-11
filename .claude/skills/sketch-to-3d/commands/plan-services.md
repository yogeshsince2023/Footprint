---
description: Plan the house services on the built model - wiring and switchboards, fans, AC, air cooler, water tank, taps, drains - and show them on the 2D plan and in 3D.
argument-hint: [model json path] [people in the house] [climate: hot-dry | humid | composite] [AC / cooler / fan only]
---

Use the sketch-to-3d skill. Plan the services (electrical, cooling, water, drainage) for: $ARGUMENTS

The viewer always computes a default services plan and shows it under **More > Services**. This command makes it fit the real household. It is a concept layout for talking to an electrician and plumber, never a construction drawing.

1. Find the model in `out/` (build one first if needed). Ask me only what is missing, in one message:
   - How many people live here (default: 2 per bedroom).
   - Climate: `hot-dry` (Rajasthan, Delhi summer: air coolers work), `humid` (coast: AC or fans, coolers do not help) or `composite` (default).
   - Cooling: `ac`, `cooler` or `fan` only. Which rooms get AC if not just the bedrooms (names or ids).
   - Hot water: `electric` geyser (default), `solar` or `none`.
   - EV charger in the parking? Single or three-phase supply, if known.
2. Write `out/<name>.brief.json`, for example:
   `{"services": {"occupants": 5, "climate": "hot-dry", "cooling": "cooler", "ac": ["r_b1"], "geyser": "solar", "phase": 3, "evCharger": true}}`
   Merge it into an existing brief if one is already there. Every field is optional.
3. Build: `node <skill-dir>/scripts/sf.mjs build out/<name>.json out/<name>.html --brief-json out/<name>.brief.json --services-json out/<name>.services.json` (keep your usual flags such as `--city`, `--vastu-json`).
4. Read `out/<name>.services.json` and tell me in plain words:
   - **Wiring:** where the distribution board is and why, how many circuits, which loads have their own circuit (each AC, geyser, kitchen power), the connected load and the supply to apply for (kW, single or three-phase).
   - **Cooling:** per room, AC tonnage or cooler or fans, where the outdoor units face, any pipe run over 6 m.
   - **Water:** tank and sump size and the reason, where the tank sits on the roof, which wet rooms share a soil stack, where the inspection chamber is.
   - Every line of `notes` (these are the problems: no AC position, long pipe run, single-storey tank head, Vastu position of the tank).
5. Tell me to open the viewer, press **More > Services**, and look at the **2D plan** (symbols, wiring and pipes) and the 3D model (units, tank, stacks).
6. Say once that sizes and routes are typical Indian residential practice (NBC, IS 732) and must be confirmed by a licensed electrician and plumber. Do not claim code compliance.
