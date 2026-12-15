---
description: Plain-words sun and shadow report for a built house by city and season.
argument-hint: <city> [model json path]
---

Use the sketch-to-3d skill. Make a sun report for: $ARGUMENTS

1. Confirm the city, latitude, and `north.angle` (do not assume top of page is north without noting it).
2. Run `node "<skill-dir>/scripts/sf.mjs" cad out/house.json out/daylight --city "<city>" --lat <latitude> --no-export`
3. Read `out/daylight/sun.json` and compare `exposure.summer` (June 21) and `exposure.winter` (December 21) morning vs afternoon hours per room, reporting missing windows and unconfirmed north.
