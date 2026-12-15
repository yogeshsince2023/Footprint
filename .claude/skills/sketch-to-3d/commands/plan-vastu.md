---
description: Vastu-friendly placement review using confirmed north and optional room-use swap variant.
argument-hint: [model json path] [north degrees] [--strict] [entrance facing]
---

Use the sketch-to-3d skill. Make a Vastu-friendly review of: $ARGUMENTS

1. Confirm real north first (`north.source: "user"`), strictness (`--strict`), and desired entrance direction (`--entrance N|NE|E|...`).
2. Run:

```sh
node "<skill-dir>/scripts/sf.mjs" check out/<name>.json --vastu [--strict] [--entrance E] --report out/<name>.vastu.json [--variant out/<name>-alternative.json]
```

3. If `--variant` created `out/<name>-alternative.json`, validate it and optionally run `sf.mjs cad` into a separate folder so the owner can open its DXF/IFC/GLB separately.
4. Group `avoid` rooms first, distinguish easy furniture/appliance changes from structural layout changes, and state that Vastu guidelines are advisory only.
