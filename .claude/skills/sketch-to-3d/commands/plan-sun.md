---
description: Plain-words sun report for a built house - morning sun, hot afternoon rooms, shadows - for a city.
argument-hint: <city> [model json path]
---

Use the sketch-to-3d skill. Make a sun report for: $ARGUMENTS

Use the model in `out/` (or the path I gave). If I gave no city, ask for it and get its latitude. Use `north.angle` from the model (degrees clockwise from plan +y; if it is the default 0, say north is assumed to be the top of the drawing and ask me to confirm).

Work from the room polygons, which wall each window is on, and latitude. Tell me in plain words:
- which rooms get morning sun (east side), which get hot afternoon sun (west side), which stay shaded (north side in the northern hemisphere, south in the southern);
- how summer (Jun 21) and winter (Dec 21) differ for this city;
- one or two practical suggestions (shade, window size, where to put the living area).

If the house has no windows in the model, say the report is about walls and rooms only. State clearly that this is an estimate from the model's geometry and does not include neighbouring buildings or trees. Offer to rebuild the viewer with `--city` and `--lat` so I can see the shadows with the slider.
