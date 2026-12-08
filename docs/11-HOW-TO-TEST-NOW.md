# 11 — How to test SketchForge right now

_Last updated: 2026-12-03_

This runs the whole product on your own machine: upload a sketch photo, answer the questions, look at it in 3D, export.

## 1. One-time setup

Needs Node 20+, pnpm 9+, Python 3.12 and `uv`.

```powershell
pnpm install
```

```powershell
uv sync --all-packages
```

## 2. Start the two servers (two terminals)

API (analysis, questions, solver, DXF):

```powershell
uv run --directory apps/api uvicorn app.main:app --port 8000 --reload
```

Web studio:

```powershell
pnpm --filter @sketchforge/web dev
```

Open http://localhost:3000.

### Optional: real AI reading of labels and dimensions

Without a key the API runs in **offline mode**: walls and rooms come from image tracing only, so rooms are unnamed and you are asked what each room is and how wide the building is. With a key, the vision model also reads room names and written dimensions, so you get fewer questions.

```powershell
$env:ANTHROPIC_API_KEY = "<your key>"; uv run --directory apps/api uvicorn app.main:app --port 8000 --reload
```

The studio header shows which mode analysed the sketch ("offline analysis" or "read by <model>").

## 3. What to try

1. **Try a sample sketch** (landing page). It runs the bundled hand-drawn 2BHK (`apps/web/public/samples/hand-2bhk.jpg`) through the real pipeline.
2. Answer the first question: the building's outside width, e.g. `40'` or `12.2m`. Lengths accept ft-in (`10'6"`, `12'-0"`) or metric (`3.2m`, `3200mm`).
3. Click a room type chip for each room. The matching room is highlighted in the plan.
4. Switch **Plan / Split / 3D** in the header. In 3D, press **Cutaway** to hide the roof and see the rooms.
5. **Inspect** tab: click any wall, room or opening; rename rooms, lock (AI never changes locked elements), delete.
6. **Style & export** tab: change the style preset, then export GLB (3D), DXF (2D plan) or the HouseModel JSON.
7. Upload your own photo: shoot from straight above, dark pen on white paper, closed wall corners, room names and at least one overall dimension written on it.

Keyboard: `V` select, `W` wall, `D` door, `N` window, `Ctrl+Z` / `Ctrl+Shift+Z` undo/redo.

**Open a finished model** loads a demo 1BHK with no server, for checking the 3D and export only.

## 4. Automated checks

```powershell
uv run pytest -q
```

```powershell
uv run ruff check .
```

```powershell
pnpm typecheck
```

```powershell
pnpm test
```

## 5. Known limits today

- Offline mode does not find doors or windows (that needs the vision model); add them with the `D` / `N` tools.
- Storage is in memory: restarting the API forgets projects.
- Do not run `pnpm build` in `apps/web` while `next dev` is running: both use `.next/` and the dev server breaks (404 on chunks) until it is restarted. Build into another folder instead: `$env:NEXT_DIST_DIR=".next-build"; pnpm --filter @sketchforge/web build`. Next then adds that folder to `apps/web/tsconfig.json` and `next-env.d.ts`; revert those two files afterwards (`git checkout -- apps/web/tsconfig.json apps/web/next-env.d.ts`).
