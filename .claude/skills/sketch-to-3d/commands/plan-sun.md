---
description: Plain-words sun report for a built house - morning sun, hot afternoon rooms, shadows - for a city.
argument-hint: <city> [model json path]
---

Use the sketch-to-3d skill. Make a sun report for: $ARGUMENTS

Use the model in `out/` (or the path I gave). If I gave no city, ask for it and get its latitude. Use `north.angle` from the model (degrees clockwise from plan +y; if it is the default 0, say north is assumed to be the top of the drawing and ask me to confirm).

Build a separate viewer and report with fresh paths. Use `node <skill-dir>/scripts/sf.mjs build out/house.json out/daylight.html --city "<city>" --lat <latitude> --sun-json out/daylight.json`. Add --pool only for a requested illustrative pool.

Compare exposure.summer (June 21) and exposure.winter (December 21) by date, including morning and afternoon. The keys follow the viewer labels even in the southern hemisphere. Each value is the average daily direct sunlight duration over sampled floor points, in hours. One hour over half a floor contributes 0.5 hours. The calculation uses a 9 by 9 grid clipped to the room, 10-minute solar-time intervals and opaque model triangles including the roof, frames and closed doors. Glass transmits light. Only building shadows count. Trees, furnishings, neighbours, weather and indirect light are excluded.

Report missing windows and unconfirmed north. A zero does not establish darkness or discomfort. Avoid heat claims. Suggest shading or window changes only where supported by the model. Show how to open Direct sun hours and switch dates.
