---
description: Plan house services (wiring, AC/fans/cooler, water tank, plumbing, HVAC ducts and clash checks) into DXF layers and schedules.
argument-hint: [model json path] [people in the house] [climate: hot-dry | humid | composite] [AC / cooler / fan only]
---

Use the sketch-to-3d skill. Plan the services (electrical, HVAC, water, drainage) for: $ARGUMENTS

1. Ask only what is missing: occupants, climate (`hot-dry | humid | composite`), cooling (`ac | cooler | fan`), hot water (`electric | solar | none`), EV charger / supply phase (`1 | 3`).
2. Write or merge the `"services"` block in `out/<name>-brief.json` and run:

```sh
node "<skill-dir>/scripts/sf.mjs" cad out/<name>.json out/<name>-services --services --brief-json out/<name>-brief.json
```

3. Read `out/<name>-services/services.json` and report:
   - **Wiring:** DB location, circuit count, connected load, kW & supply phase.
   - **HVAC / Cooling:** AC tonnage, cooler or fans, outdoor unit zones, ceiling duct runs.
   - **Water & Drainage:** overhead tank & sump litres, soil stacks, inspection chambers.
   - **Clash checks & notes:** every clash warning in `clashes` and line in `notes`.
4. Point the architect to `cad/A001-floor.dxf` (layers `A-ELEC`, `A-PLUMB`, `A-HVAC`), `cad/services.csv`, and `plan-1-floor-*.svg`. Sizes and routes are concept layouts requiring licensed engineer sign-off.
