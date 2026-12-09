# Prompt kit

## A. Brief template (rewrite weak requests into this)

```
Goal: 3D model of <what> from the attached <hand sketch | plan | brochure>.
Source quality: <clean | messy | photo of paper | printed>. Treat written dimensions as truth.
Scale: <known dimension or "assume standard 9 ft / 2.7 m ceilings">.   Units: <ft-in | metric>.
Floors: <n>.  Roof: <flat | sloped>.  North: <angle or "up">.  City: <for sun, optional>.
Deliverable: one HTML file with orbit, cutaway, intro, walk, sun slider.
Rules: list every guess; ask before building; no invented rooms.
```

Example. User says: "make this 3d" + image. Rewritten: "Goal: 3D model of this house from the attached hand sketch. Source quality: clean. Scale: unknown, will ask. Units: ft-in (sketch shows 12'x10'). Floors: 1. Roof: flat. Deliverable: one HTML file ... I need one real dimension to fix the scale: what is the overall width?"

## B. Stage prompts (the sequence that works, adapted from the user's own prompts)

Use the ones that fit; never skip the read-and-confirm stage.

1. **Read.** "Read this plan carefully. List the lot size, house size, every room with its size, every door and window, garage, driveway, patio, pool, fence, and which way is north if shown. Flag anything you had to guess. Wait for my OK before you build."
2. **Build.** "Build the house as one HTML 3D model using the exact sizes from the plan. Walls 9 ft high with the roof cut away so every room is visible from above." (`build_viewer.mjs` does this along with site extras by default, or measured plots from `brief.site`.)
3. **Intro.** "Start with the flat plan from above. On Play, the camera tilts down and the walls grow up from the lines, about 6 seconds, ending on a slow turn. Add Replay." (built, along with auto-furniture and a 20-second Tour)
4. **Walk.** "Add a Walk button at eye level by the front door, arrow keys to move, mouse to look, no walking through walls." (built)
5. **Sun.** "Add a time slider 6 am to 9 pm and a Summer/Winter switch; move the sun correctly for <city> using the plan's north arrow; real shadows." (built; use `/plan-sun` or `--sun-json` for the plain-words per-room report.)
6. **Inspector.** "Act like a home inspector looking only at this plan. One-page buyer report: rooms that are small for their use, where a king bed or 3-seat sofa will not fit, wasted space, storage, kitchen-to-garage distance, what neighbours can see. End with 5 questions to ask the builder." (from the model plus `check_model.py` findings)

## C. Out of scope for this skill

Lead generation and outreach messages (finding agents or builders, writing DMs, pricing offers) are sales work, not modelling. Do them as a separate task if the user asks.
