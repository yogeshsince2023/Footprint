---
name: blender-render
description: Make photoreal stills (and later walkthrough video) of a SketchForge house with Blender Cycles - export the HouseModel to GLB in Node, render it headless with sun + sky, ground, camera framing, denoising - or drive a running Blender from Claude through Blender MCP. Use this whenever the user wants a "realistic render", "photoreal image", "client presentation image", "4K render", "exterior view", "make it look real", a server-side render endpoint, or anything involving Blender, Cycles, Eevee, bpy or Blender MCP for this project, even if they only say "the 3D doesn't look realistic enough".
---

# Photoreal renders with Blender

The browser viewer is real-time PBR (tier 1 of decision D8). For images an architect sends to a client, render the same geometry in Blender Cycles (tier 3). The geometry always comes from the HouseModel via the shared TS core, so the render can never drift from the model.

## Pipeline

```
HouseModel JSON ──(Node, packages/geometry)──▶ house.glb ──(Blender, headless Cycles)──▶ render.png
```

1. **GLB in Node** (no browser needed, works on a server):
   ```
   pnpm --filter @sketchforge/geometry build
   node .claude/skills/blender-render/scripts/export_glb.mjs tests/fixtures/models/04-g1-duplex.json house.glb
   ```
   It uses `buildScene` exactly as the viewer does and polyfills `FileReader` for `GLTFExporter`. A GLB downloaded from the studio (Style & export → 3D model · GLB) works too.
2. **Render**:
   - With Blender installed: `blender -b -P .claude/skills/blender-render/scripts/render_glb.py -- house.glb render.png --samples 128 --size 1600x1000 --view three_quarter`
   - Without Blender, the `bpy` wheel from PyPI (Python 3.11, large download, throwaway env):
     `uv run --no-project --python 3.11 --with bpy python .claude/skills/blender-render/scripts/render_glb.py house.glb render.png`
     On Windows, if uv cannot move its Python install across drives or lock its cache, set `UV_PYTHON_INSTALL_DIR` and `UV_CACHE_DIR` to folders on the same drive as the project.
   - Views: `three_quarter` (default, the classic exterior shot), `front`, `top`.
3. **Look at the image** before handing it over. Check for clipped whites (white plaster under sun + sky blows out; the script sets exposure −0.8), black openings (glass needs transmission in the material), floating house (ground plane sits 2 mm below the lowest point).

Measured on the G+1 duplex fixture: 32 samples at 960×600 renders in about 15 s on CPU via the `bpy` wheel; 128 samples at 1600×1000 is several times longer, so a product endpoint must run in the job queue (decision D11), never in the request.

## Making it look better (in order of payoff)

1. **Materials**: map style-preset material ids (`packages/materials/manifest.json`) to Blender node setups by name after import: plaster with slight bump, wood with a texture, glass with transmission 1 and roughness 0. Use CC0 textures (Poly Haven, ambientCG) stored with the app, not fetched at render time.
2. **Light**: Nishita sky + sun at a real time of day and the site's `north` angle from the HouseModel, so shadows point the right way.
3. **Context**: a lawn/road ground, a few CC0 trees, chajjas and parapets already come from the geometry.
4. **Camera**: two-point perspective for exteriors (vertical lines stay vertical: camera level, shift Y instead of tilting).
5. **Interiors**: cutaway plus area lights per room. GLTFExporter writes each mesh's `userData` as glTF extras and Blender's importer keeps them as custom properties, so hide objects whose `elementType` is `roof`, `parapet` or `slab`.

## Blender MCP (interactive, for a person exploring in Blender)

[ahujasid/blender-mcp](https://github.com/ahujasid/blender-mcp) (about 34k stars, the most popular Blender ↔ LLM bridge) lets Claude run Python inside a running Blender: import our GLB, try materials, set up cameras, and pull assets from Poly Haven, Sketchfab, Hyper3D or Hunyuan3D. Use it to prototype a look, then copy the working Python into `render_glb.py` so the server path stays reproducible. Read its README and the add-on code before installing it; it executes arbitrary Python in Blender, so connect it only to a local Blender session you control.

See `references/prior-art.md` for Blender skill packs and image-to-3D model repos relevant to furniture and context assets.
