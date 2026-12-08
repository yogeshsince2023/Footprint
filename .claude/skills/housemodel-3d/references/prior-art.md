# Prior art: browser floor-plan editors and three.js skill packs (researched 2026-12-08)

Read for ideas; check each licence before copying code.

## Floor-plan → 3D editors

| Repo | Stack | Worth borrowing |
|---|---|---|
| [laanlabs/openPlan3D](https://github.com/laanlabs/openPlan3D) (MIT, many forks) | SvelteKit + three.js | Real-time 3D preview beside the 2D editor and a first-person walkthrough mode, which we do not have yet |
| [ecy88214/FloorPlan-3D-OpenSource](https://github.com/ecy88214/FloorPlan-3D-OpenSource) | Vue 3 + three.js | Furniture placement, material customisation, import/export of projects, all client-side |
| [aalavandhaann/blueprint-js](https://github.com/aalavandhaann/blueprint-js) (blueprint3d lineage) | three.js | Wall-drawing UX, corner snapping, GLTF export of the floor plan |
| [danishjavedcodes/AR-Floor-Plans](https://github.com/danishjavedcodes/AR-Floor-Plans) | Flask + three.js + WebXR | Viewing the house in AR on a phone, a strong sales demo |
| [CodeHole7/threejs-3d-room-designer](https://github.com/CodeHole7/threejs-3d-room-designer), [nickorzha/threejs-room-planner](https://github.com/nickorzha/threejs-room-planner) | React + three.js | Interior room planning patterns |

## three.js / R3F agent skill packs

| Repo | Notes |
|---|---|
| [CloudAI-X/threejs-skills](https://github.com/cloudai-x/threejs-skills) | Separate skills for loaders, materials, performance, post-processing, R3F, textures |
| [EnzeD/r3f-skills](https://github.com/EnzeD/r3f-skills) | R3F fundamentals, animation, post-processing, loaders, interaction, physics |
| freshtechbro/claudedesignskills (react-three-fiber skill, MIT) | R3F + drei patterns |

Our `housemodel-3d` skill covers the SketchForge-specific rules (units, axes, `userData`, disposal, schema checklist). These general packs are useful for broad three.js questions (post-processing, shader materials, performance tuning).

## Ideas not built yet

- First-person walkthrough (pointer-lock controls at eye height 1.6 m, collision with wall footprints).
- Furniture library placed per room type (GLB assets, licensed CC0 such as Poly Haven).
- AR view via WebXR for clients on phones.
