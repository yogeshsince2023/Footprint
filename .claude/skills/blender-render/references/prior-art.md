# Prior art: Blender agents and 3D asset generation (researched 2026-12-08)

| Repo | What it is | Use for SketchForge |
|---|---|---|
| [ahujasid/blender-mcp](https://github.com/ahujasid/blender-mcp) (~34k★, also published as `mcp-for-blender` on PyPI) | MCP server + Blender add-on: Claude runs Python in Blender, fetches Poly Haven / Sketchfab assets, Hyper3D and Hunyuan3D generation | Interactive look development before scripting it in `render_glb.py` |
| [DeemosTech/blender-mcp-rodin-integration](https://github.com/DeemosTech/blender-mcp-rodin-integration) | Blender MCP with Rodin (Hyper3D) text/image-to-3D | Generating one-off furniture or decor assets; check output licence |
| [arjun988/blender-skills](https://github.com/arjun988/blender-skills) | 94 Blender skills for Claude Code, Cursor, Codex (blockout to engine export) via Blender MCP | General Blender technique reference (lighting, materials, camera) |
| EL4CTEO/blender-skills | Blender 5.x workflows as agent skills | Same, newer Blender API |
| [zhuyansen/awesome-3d-skills](https://github.com/zhuyansen/awesome-3d-skills) | Index of MCP servers and skills for Blender, Unity, Godot, Unreal, CAD, three.js, 3D generation, security-graded | Find a vetted tool before writing one |
| Hunyuan3D (Tencent), TRELLIS (Microsoft) | Open image-to-3D mesh models | Furniture from a product photo; not for the building shell (it must come from the HouseModel) |

Rule carried from all of these: generated or downloaded meshes are *assets placed in* the model (furniture, trees, people), never a replacement for HouseModel geometry, because only the HouseModel is dimension-correct and editable.
