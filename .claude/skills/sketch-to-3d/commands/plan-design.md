---
description: Create personalized room designs from a confirmed floor plan, or refine a previous choice.
argument-hint: [model or image] [style, priorities, budget and constraints]
---

Use the sketch-to-3d skill for $ARGUMENTS. If the input is a drawing, read and confirm it first. Use the normal model check. Keep approved files unchanged and use new versioned filenames.

Use the user's budget, location, household, accessibility needs, retained furniture, style and Vastu preferences. Ask only about missing constraints that affect the design. Explain assumptions. For Vastu, follow /plan-vastu and include its report when requested. Never claim compliance, exact costs or clearance without evidence.

Generate three distinct options unless the user requests fewer. Write a UTF-8 JSON array to out/<name>-designs.json. Each option has this shape. Replace the example room ID with real IDs and cover every requested room.

```json
[
  {
    "base": "warm-modern",
    "name": "Clay and oak",
    "reason": "Warm finishes and low-glare lighting for shared evening meals.",
    "furnitureColors": {"sofa":"#62766C","wood":"#9C7151"},
    "rooms": {
      "r_1": {
        "floor":"Matte sandstone tile",
        "floorColor":"#D6C7B1",
        "lightColor":"#FFE0BE",
        "accentColor":"#A55237",
        "notes":"Keep the route to the kitchen clear. Use a shaded reading light beside the sofa."
      }
    }
  }
]
```

Choose a base of warm-modern, minimal-white or classic-traditional. Each option needs a distinct name, a reason and at least one room. All five room fields are required. Use six-digit hex colors. Optional furnitureColors keys are sofa, wood, wardrobe, counter and chair. Rooms omitted from an option inherit its base. Actual rendered changes include floor color, light color, existing accent panels and supported furniture colors. Material names and fixture recommendations are explanatory.

Build with `node <skill-dir>/scripts/sf.mjs build out/<name>.json out/<name>-preview.html --design-json out/<name>-designs.json`. Preserve applicable --sketch, --lat, --city, --furniture-json and --vastu-json flags. Each option can use preferredSides or an explicit layout array as documented in plan-present.md. Without explicit placements, the local planner searches different sides for the three options. Use --furniture-json only to freeze a complete reviewed arrangement across all options. Check circulation and door clearance. For a revision copy the selected option, change only the requested fields, rebuild and summarize the differences. Open the result and check the design buttons, plan and Transform.
