# HouseModel quick reference (millimetres)

Truth is `scripts/vendor/housemodel.schema.json`; `check_model.py` enforces it and mirrors the Pydantic model. Extra keys are rejected.

- **Plan axes:** x right, y up on the paper. Origin anywhere (usually the outer corner). Levels stack in z.
- **Walls** are centre-lines: `{id, level, start:[x,y], end:[x,y], thickness, kind}`. `kind`: `exterior | interior | partition | parapet | compound`. Typical thickness 230 exterior, 115 interior. Closed rooms need walls that meet at their ends; T-junctions are fine.
- **Written room size is usually clear (inside)**: centre-line spacing = clear size + wall thickness (half of each side). Set `conventions.roomSizes` to `clear` or `centre` to say which you used.
- **Openings** sit on a wall: `{id, wall, kind, subtype, offset, offsetMode:"absolute", width, height, sill, swing}`. `offset` is the distance from the wall's `start` to the opening's near edge. Door: sill 0, height 2100, width 900-1050. Window: sill 900, height 1200. `kind`: `door | window | ventilator | opening | french_door | sliding_door`.
- **Rooms:** `{id, level, name, type, polygon (clear interior), boundaryWalls, labelText}`. Types: bedroom, kitchen, living, dining, toilet, bath, wc, puja, store, utility, passage, lobby, balcony, sitout, porch, parking, staircase, duct, study, shop, office, cabin, conference, reception, unknown. Room `tags`: `windowless` silences the no-window warning; `compact` silences the small-room warnings. Record every label from the sketch in `dimensions` (kind, axis, value, measure clear/centre/outer) so the checker compares labels with the drawn geometry (DIM_MISMATCH, DIM_OVERALL).
- **Levels:** `{id, name, index, elevation, floorToFloor, slabThickness, isRoof}`. Ground: elevation 450, floorToFloor 3050, slab 150 (India defaults; 2700-3050 is normal).
- **Roofs:** `[{id, level, kind:"flat", polygon (outer edge, 115 past the wall centre), parapetHeight:1000}]` on the top level.
- **Stairs** (multi-storey): see `assets/templates/two-storey.json` (it has a staircase and two levels).
- **Style:** `{"preset":"contemporary_indian"}`; presets: `contemporary_indian`, `modern`, `minimal_white`, `traditional`, `kerala`, `mediterranean`, `industrial`.
- **North:** `"north": {"angle": 0, "source": "default"}`, degrees clockwise from plan +y. Use `"source":"sketch"` only if drawn.
- **Provenance:** element `source` is `ai | user | default | solver`: facts the user stated are `user`, things you read or assume from the image are `ai` with `confidence` 0-1, standard defaults are `default`. (`ocr` is only valid on Dimension entries.) Never set `locked` yourself.
- Every id is unique and every `wall`/`level` reference must exist.
