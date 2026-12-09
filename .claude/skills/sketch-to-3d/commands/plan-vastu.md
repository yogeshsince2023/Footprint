---
description: Vastu-friendly placement review of a built house, using your real north and preferences. Advice only.
argument-hint: [model json path] [north: degrees or "north is the top"] [--strict] [entrance facing wanted]
---

Use the sketch-to-3d skill. Make a Vastu-friendly review of: $ARGUMENTS

1. Find the model in `out/` (or build one first). The review needs the real north. If the model's `north.source` is "default", ask me: "Which way is north on this drawing? (an angle clockwise from the top of the page, or a compass photo)". Then set `north` in a new copy of the model to `{"angle": <deg>, "source": "user"}`. Do not assume the top of the page is north.
2. Ask only if missing: do I follow Vastu strictly (then add `--strict` to show rooms that are only acceptable), and which direction would I like the main entrance to face (`--entrance N|NE|E|...`).
3. Run `node <skill-dir>/scripts/sf.mjs check out/<name>.json --vastu [--strict] [--entrance E]`.
   For the interactive viewer, repeat the command with the same preferences and `--report out/<name>.vastu.json`. Build a separate preview with `--vastu-json out/<name>.vastu.json` and keep the original model and viewer intact.
   If the owner requests an alternative and north is confirmed, add `--variant out/<name>-alternative.json`. When a file is created, validate it and build it separately. The check searches one same-level room-use exchange with an improved compass score and no additional rule errors. No walls move. Review service feasibility with an architect.
4. Report in plain words: each room, its compass zone, good / ok / avoid, and the suggested fix, then any swap suggestions. Group the "avoid" rooms first. Tell me which fixes are cheap (move the stove, bed head direction, furniture) and which need a layout change.
5. Say once that these are traditional guidelines that sources disagree on, and that they are suggestions, not a certification. Do not change the layout yourself; offer to build a variant model with the swap if I want to see it.
