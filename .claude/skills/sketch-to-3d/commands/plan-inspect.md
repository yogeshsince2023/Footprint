---
description: Home-inspector style one-page buyer report from the plan alone, ending with 5 questions for the builder.
argument-hint: [model json path or image path]
---

Use the sketch-to-3d skill. Act like a home inspector looking only at this plan: $ARGUMENTS

Use the model in `out/` (or build one first). Run `node <skill-dir>/scripts/sf.mjs check <model.json>` and use its findings as facts. Then write a one-page buyer report with these headings:
1. Rooms that are small for their use (give the area and the usual minimum).
2. Where a king bed (about 2.0 x 1.9 m with 0.6 m clear each side) or a 3-seat sofa (about 2.1 x 0.95 m) will not fit, based on the room dimensions and door positions.
3. Wasted space (long passages, awkward corners) and storage (cupboards, store room).
4. Distance and route from the kitchen to the main entrance or garage if there is one.
5. Privacy: what neighbours or the street could see through windows and doors, if the plan shows the plot edge; otherwise say it cannot be judged.
6. Five questions a buyer should ask the builder before signing.

Be specific, use the real numbers from the model, and say "cannot be judged from the plan" instead of guessing.
