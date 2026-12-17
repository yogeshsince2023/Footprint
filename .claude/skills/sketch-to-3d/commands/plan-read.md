---
description: Read a floor plan or sketch image and list every room, door, window and guess. Waits for your OK before building.
argument-hint: <image path> [known dimension, e.g. "overall width 40 ft"]
---

Use the sketch-to-3d skill on this input: $ARGUMENTS

Do only stage 1, reading. Look at the image carefully (zoom into labels and small marks). Use a visible attachment directly. Ask for an accessible PNG or JPEG only if required for processing and unavailable. If my request is vague, rewrite it with the brief template from the skill first and show the short brief.

Then list:
- lot size and house size if shown, and the units used;
- every room with its label, its size (written, or estimated and say so);
- every door and window and which wall it is on;
- stairs, balconies, garage, driveway, patio, pool, fence line, levels;
- furniture symbols and their positions by room, flagging uncertain marks for confirmation,
- which way is north if the plan shows it;
- **a length check:** along each axis add the written room sizes and the wall thicknesses between them, compare with the overall length, and say if they differ (and whether labels look clear-inside or wall-centre). Ask which is right; do not silently resize rooms;
- for offices: the floor number, which rooms are meant to have no window, and any glass partitions, false ceiling or LED lighting wanted;
- a "Guessed" list: everything you had to assume, one line each, with how sure you are.

If you need a real dimension to fix the scale, ask for it. Do not write any model file yet. End by asking me to say OK or correct you.
