# 04 — 3D Engine: HouseModel → Geometry → Realistic Rendering → Export

> Depends on: `05-DATA-MODEL-AND-API.md` (HouseModel). Decisions D2, D7, D8, D9 in `ARCHITECTURE.md`.

---

## 1. Principles

1. **Pure function**: `buildScene(houseModel, options) → THREE.Group`. Same input → same output. No hidden state.
2. **Incremental rebuild**: edits rebuild only affected elements (dirty-flag per element id; walls also dirty their openings and adjacent junctions).
3. **Same core everywhere**: `packages/geometry` runs in the browser (editor) and in Node (server GLB export for Blender renders). No DOM use inside it.
4. **Semantic meshes**: every mesh has `userData = { elementId, elementType, levelId }` so clicks map back to the model, and exports keep names.
5. **Units**: model in mm; three.js scene in metres (`scale = 0.001` at the root) so lighting/physics defaults behave.

---

## 2. Geometry generation

### 2.1 Coordinate system
- Plan X → three.js X, Plan Y → three.js −Z, height → +Y.
- Level elevation from `levels[].elevation` (mm, top of finished floor).

### 2.2 Walls
For each level:
1. Build the **wall graph** (nodes, edges with thickness).
2. **Junction resolution** — compute the 2D outline of each wall as a polygon whose ends are mitred/trimmed against neighbours:
   - Offset each centre-line by ±t/2 → two side lines.
   - At each node, sort incident walls by angle; intersect the left side of wall k with the right side of wall k+1 → corner points. This gives clean L/T/X joins without overlaps (same approach used by most BIM tools).
   - Free ends: square cap.
3. **Extrude** the outline polygon from `elevation` to `elevation + height` (`THREE.ExtrudeGeometry` or a custom prism builder for speed).
4. **Openings**: subtract boxes for each opening:
   - MVP approach (fast, robust): build the wall as **segments split at opening positions** — below-sill piece, above-lintel piece, and full-height pieces between openings — instead of boolean CSG. No CSG artefacts, very fast.
   - Non-rectangular openings (arches) → `three-bvh-csg` boolean subtract on that wall only.
5. **Parapets** = walls with type `parapet` on the roof level, height from roof spec (default 1000 mm).
6. **UVs**: world-space box mapping (u along wall length in metres, v height) so brick/tile textures stay correctly scaled across walls.

### 2.3 Openings (doors, windows)
Parametric components generated from `type/subtype/width/height/sill`:
- **Frame**: extruded profile (60×100 mm default) around the hole.
- **Door shutter**: panel (35 mm) hinged on the correct side; swing from `swing` (`left_in`, `right_out`…); optional open angle for renders.
- **Sliding door**: 2–4 panels on tracks.
- **Window**: casement / sliding / fixed; mullions by width (split every ≈ 600 mm); glass panes with `MeshPhysicalMaterial` (transmission, IOR 1.5, low roughness).
- **Grills** (India): pattern library (straight bars, square grid, decorative) as instanced bars.
- **Ventilator**: small high window (sill 2100 mm).
- **Chajja**: slab above lintel, projection 450–600 mm, width = opening + 2×150 mm.

### 2.4 Floors, ceilings, slabs
- Room floor: `ShapeGeometry` from room polygon (clear area) at level elevation, thickness of finish 20 mm.
- Structural slab per level: union of the building outline (outer face of exterior walls), thickness `slabThickness`, with holes for stairs and double-height areas (`OTS`).
- Plinth: outline extruded from ground (0) to plinth height; steps at main entry.

### 2.5 Stairs
Parametric from stair box + type:
- Straight / L / U / dog-leg; risers = ceil(floorHeight / maxRiser 175 mm); tread 250–300 mm; landing size = stair width.
- Generates steps (box per tread), waist slab, landing, railing (posts + handrail, instanced).
- Validation: if steps don't fit the drawn box, solver/question engine raises "stairs don't fit" (see 03 §9).

### 2.6 Roofs
| Type | Method |
|---|---|
| Flat + parapet | slab + parapet walls (MVP) |
| Gable / hip / shed | **straight skeleton** of the outline polygon (library: `polyskel`-style implementation or CGAL via server for complex shapes) → roof faces; pitch from spec; overhang offset |
| Mixed | per-zone roof specs (zone polygons) |
| Kerala-style | hip with steep pitch + tiles + wooden eaves (region preset) |

Roof tiles: textured; optional ridge caps, gutters.

### 2.7 Columns and beams (RCC frame, V1)
- Columns at detected/inferred positions (wall junctions on exterior + spans > 4.5 m); size 230×300 / 230×450 default; usually hidden inside walls, visible where free-standing (porch, parking).
- Beams along walls at lintel/slab level (visible only in open areas, porches).

### 2.8 Balconies, porches, compound wall, site
- Balcony: slab projection + railing type (MS, glass, concrete jaali).
- Porch / car porch: columns + slab.
- Compound wall: plot boundary, height 1500 mm, gate opening.
- Ground: plot polygon with materials (lawn, paving); road strip on the road side; simple kerb.

### 2.9 Furniture and props (V1/ADV)
- Low-poly GLB library (CC0 or own); placed by **room-type templates** (bedroom: bed against the longest wall without a door, wardrobe, side tables; kitchen: L/U counter along walls without openings, etc.).
- Instancing for repeated items (chairs, plants, trees).
- Optional: AI image-to-3D for custom props (licence check, see research §3.4).

### 2.10 Performance budget
- Typical G+2 house: < 200k triangles without furniture, < 600k with; < 300 draw calls (merge static geometry per material per level with `BufferGeometryUtils.mergeGeometries`, keep per-element picking via a separate id buffer / BVH).
- Rebuild one wall + openings: < 16 ms; full rebuild: < 200 ms.

---

## 3. Materials

### 3.1 Library
- Source: **ambientCG** and **Poly Haven** (CC0) PBR sets: base colour, normal, roughness, AO (packed ORM), optional displacement for server renders.
- Formats: KTX2 (Basis) compressed for the web; full-res PNG/EXR for Blender.
- Resolution tiers: 1K (editor), 2K (browser stills), 4K (server).
- Manifest (`packages/materials/manifest.json`):

```json
{ "id": "brick_exposed_red_01", "category": "wall_exterior", "region": ["IN", "*"],
  "tileSizeMm": [1000, 1000], "maps": {"base": "...", "normal": "...", "orm": "..."},
  "physical": {"roughness": 0.85, "metalness": 0}, "thumb": "..." }
```

### 3.2 Assignment
- Each element has `material` slots (e.g. wall: `exterior`, `interior`, `top`; opening: `frame`, `glass`, `shutter`). Default from style preset; user override per element or per group ("all exterior walls on level 1").
- Paint colours: tintable plaster material with `color` param (sRGB hex), optional colour code catalogue per region.

### 3.3 Style presets
A style = mapping of slots → materials + parameters (parapet type, window frame colour, grill pattern, chajja depth, roof tile). Presets: Modern, Contemporary Indian, Minimal White, Traditional, Kerala, Mediterranean, Industrial. Applying a style changes only unlocked, non-user-overridden slots.

---

## 4. Lighting and atmosphere

- **Sun**: `DirectionalLight` positioned from solar position (date, time, latitude/longitude, north offset) using the NOAA solar position algorithm (small TS function). Cascaded shadow maps (or `CSM` addon) for crisp, wide shadows.
- **Sky**: HDRI environment (Poly Haven CC0) matched to time of day; or procedural `Sky` shader. `scene.environment` for reflections.
- **Ambient occlusion**: SSAO / GTAO (postprocessing) in real time; baked AO for static geometry optional.
- **Tone mapping**: AgX or ACES Filmic, physically based exposure.
- **Interior/night**: point/spot/rect-area lights at ceilings (one per room by area); emissive windows for night exteriors.

---

## 5. Rendering tiers (D8)

| Tier | Where | Quality | Time | Use |
|---|---|---|---|---|
| T1 Real-time | browser, WebGL2 (WebGPU later) | PBR + shadows + SSAO + bloom | 60 fps | Editing, orbit |
| T2 Path-traced still | browser, `three-gpu-pathtracer` | Physically based GI, soft shadows, glass | 20–90 s | HD stills, free/Pro |
| T3 Server render | GPU worker, Blender Cycles (headless) | Production, 4K, displacement, vegetation | 1–5 min | Studio plan, print |
| T4 AI-enhanced | GPU worker, SDXL + ControlNet | Photo-real "wow", entourage | 20–60 s | Client presentations |

### 5.1 T2 — browser path tracing
- `WebGLPathTracer` from three-gpu-pathtracer; build BVH once per scene version; progressive samples, denoise with a simple bilateral/OIDN-WASM pass (optional).
- Pause when the camera moves; resume on stop.

### 5.2 T3 — Blender pipeline
1. Server (Node) runs `packages/geometry` → GLB with material ids.
2. Worker runs `blender -b -P render.py -- scene.glb job.json`.
3. `render.py`: import GLB, replace material ids with full-res Cycles materials from the library, add sun + sky (Nishita) from job, add vegetation scatter (geometry nodes) on lawn areas, set camera (two-point perspective: shift lens instead of tilting to keep verticals vertical), samples + OptiX denoise, output PNG/EXR.
4. Video: camera path (orbit or walkthrough spline) → frames → ffmpeg MP4 (H.264).

### 5.3 T4 — Geometry-locked AI enhancement (key differentiator)
1. From the chosen camera, render **control passes** from our scene: depth, normals, line art (edges), material/segmentation ID map, plus the T2/T3 beauty image.
2. Run SDXL (or another commercially licensed model) with **ControlNet depth + canny (+ seg)** and **img2img** from the beauty pass at moderate denoise (0.3–0.5). Prompt built from style + materials + time of day + region ("Indian residential street, afternoon light…").
3. **Consistency check**: compute edge-map IoU between output and our line-art pass; if below threshold (e.g. 0.75), lower denoise and retry, or reject → the window can't silently move.
4. Optional entourage: inpaint people/cars/plants only in masked non-building regions (ground/road/sky from segmentation).
5. Show "AI-enhanced" label on these images (honest marketing for client presentations).

Licensing: use weights that allow commercial use; avoid non-commercial checkpoints. Log model+version per render.

---

## 6. Interaction (editor)

- Stack: `@react-three/fiber` + `drei` (OrbitControls, Bounds, Environment, GizmoHelper), `three-mesh-bvh` for fast raycasting.
- Selection: click → `userData.elementId` → store selection → properties panel; hover outline (postprocessing `Outline`).
- Gizmos: drag walls perpendicular to themselves (constrained), drag openings along their wall, resize openings with handles; all edits produce **model patches** → solver (if dimensions involved) → rebuild.
- Section box / level isolation: clip planes per level; "explode levels" view for presentations.
- Measure tool: snap to vertices/edges; shows ft-in or mm.
- Cameras: presets (front elevation two-point, 3/4 corner, aerial, each room interior), saved custom views per project.
- Mobile: view-only + simple material changes (touch orbit).

---

## 7. Export

| Format | How | Content | Notes |
|---|---|---|---|
| **GLB** | `GLTFExporter` (browser or Node) | meshes, PBR materials (1K/2K textures), node names = element ids | Draco/meshopt compression option |
| **DAE (SketchUp)** | three.js `ColladaExporter` (addon) or Blender export on server | grouped per level/element type | SketchUp imports DAE natively; native SKP later via SketchUp C SDK |
| **OBJ/MTL** | `OBJExporter` | geometry + simple materials | legacy tools |
| **DXF** | server, `ezdxf` from the HouseModel (not from meshes) | per level: wall outlines (layer WALLS), openings with door swing arcs (DOORS/WINDOWS), room names + areas (TEXT), dimension chains (DIMS) | real scale in mm |
| **IFC4** | server, **IfcOpenShell** from the HouseModel | `IfcProject/Site/Building/BuildingStorey`, `IfcWall` (with `IfcMaterialLayerSet` thickness), `IfcOpening Element` + `IfcDoor`/`IfcWindow`, `IfcSlab`, `IfcStair`, `IfcRoof`, `IfcSpace` (room names, areas), `IfcColumn`/`IfcBeam` | validate with IfcOpenShell validate + open in BlenderBIM/xeokit viewer in CI |
| **PDF sheet** | server (HTML → PDF via Playwright) | plan(s), elevations (orthographic renders), renders, area table, branding | |
| **PNG/JPG/MP4** | renders | | watermark on free tier |

Exports are always generated from a **specific model version** and stored with that version id (reproducible).

---

## 8. Orthographic drawings (V1)

Generate 2D elevations/sections from the 3D model: orthographic camera + edge detection pass (or `three-edge-projection` / `EdgesGeometry` + hidden line removal) → SVG. Used in the PDF sheet and as a check against the user's elevation sketch.

---

## 9. Testing the engine

- Unit tests for junction resolution (L/T/X/angled), opening splitting, stair calculator, roof skeleton on known polygons (`packages/geometry`, Vitest).
- Snapshot tests: geometry hashes (vertex count + bounding boxes per element) for fixture models.
- Visual regression: Playwright screenshots of fixture models from fixed cameras; pixel diff threshold.
- Export validation: GLB via `gltf-validator`; IFC via IfcOpenShell validate; DXF re-read with ezdxf and compare lengths.

Details in `08-TESTING-AND-QUALITY.md`.
