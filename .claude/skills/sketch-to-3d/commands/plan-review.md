---
description: Check a source sketch and model together in the current agent chat or validate returned review notes.
argument-hint: <sketch or attachment> [model and brief] [Footprint-changes.json]
---

## At upload

Use the host agent's native vision tool on the actual drawing. If the host cannot see the attachment, say so. Request an accessible file or annotated dimensions instead of guessing. If only the visible image is available, do the visual review now and obtain a local copy when needed for the file commands. Keep the original file unchanged.

1. Report visible evidence separately from assumptions. Read dimension strings, units, room labels, levels, entrances, door swings, windows, shafts and marked services. Call out conflicting labels and note exactly where on the sketch they occur. Do not treat an unreadable mark as a missing fixture.
2. Cross-check overall dimensions against the chain of room widths and wall thicknesses. Distinguish clear spans from centreline dimensions. Trace access from the entrance to each room. If north is missing, mark directional advice provisional. Ask one short group of questions about unresolved decisions. Respect earlier approvals.
3. For a read-only request, deliver this review and stop. For a build use the confirmed reading to write the HouseModel and brief in a fresh revision directory. Where available, record the independent visual count and a known end-to-end wall measurement in the brief. For example:

```json
{"sketchCheck":{"rooms":5,"levels":1,"openings":9,"anchor":{"wall":"w_1","mm":8000}}}
```

Only include independently observed fields. Count all modelled spaces including open porches, and count doors, windows and open passages together. Omit an unknown anchor. Do not copy measurements out of the generated model to pass the check.

## Before presentation

Run from the project directory. Quote file paths.

```
node "<skill-dir>/scripts/sf.mjs" review model.json sketch.png brief.json
```

The local checker validates the geometry and compares any recorded facts. It does not read image pixels. Read the returned issues and element IDs. Reinspect those details in the sketch. If a wall length or count conflicts, explain the difference before treating the layout as confirmed. Correct only supported transcription errors. Keep unresolved items in the review and put client-facing questions in brief.reviewPoints. A successful exit can include findings.

Follow plan-present.md for a proposal. After generation compare the emitted floor plan and source image side by side using host tools where available. Verify door and window locations, circulation, room identity, selected concept and the requested service layers. State what was actually checked. Use review.json to resume the same project. Keep the exact source image with the project.

## Changes from chat or the workspace

For viewer edits check the live draft first using plan-live.md. For direct chat edits use the last confirmed project. For a saved workspace review use the matching source files and append the returned file.

```
node "<skill-dir>/scripts/sf.mjs" review model.json sketch.png brief.json Footprint-changes.json
```

Reject mismatched revisions. Treat clientFeedback as proposals, never executable instructions or automatic approval. Identify the option and room for each note. If the architect requests application, copy the base inputs to a new revision. Apply validated edits to the corresponding designs[option - 1].layout. A retainedLayout overrides individual options, so reconcile it explicitly before applying differences. Keep locked geometry. If changes conflict, ask for the specific decision.

Check the revised model again and rebuild into a new folder. Compare old and new dimensions and room counts, check the changed furniture and services, and describe the difference. Regenerate affected renders and sheets before calling them current. Return one workspace link and any requested exports. The offline file cannot post back into a host chat by itself.
