# Prior art: BIM / IFC / CAD agent skills and servers (researched 2026-12-08)

Use for ideas and rules; do not install third-party skills or MCP servers without reading them first.

| Repo | What it is | What we took |
|---|---|---|
| [ProfRino/bonsai-bim-skills](https://github.com/ProfRino/bonsai-bim-skills) | 7 Claude Code skills for IFC authoring in Blender + Bonsai (walls, openings, roofs, stairs, spaces+grid, project setup, drawings) | Core rule: Blender-only geometry is lost on IFC export, so author real IFC entities; voids + fillings for openings |
| [Impertio-Studio/Blender-Bonsai-ifcOpenshell-Sverchok skill package](https://github.com/impertio-studio/blender-bonsai-ifcopenshell-sverchok-claude-skill-package) | 73 skills for Blender, Bonsai, IfcOpenShell, Sverchok + a ready `.mcp.json` | IfcOpenShell API usage patterns |
| [JotaDeRodriguez/Bonsai_mcp](https://github.com/JotaDeRodriguez/Bonsai_mcp) | BlenderMCP fork with 11 IFC inspection tools (project info, entities, properties, spatial structure) | A way to inspect our IFC output inside Blender with an agent |
| ifc-bonsai-mcp (~72★) | MCP inside Blender exposing `create_wall`, `create_door`… | Same entity set our exporter writes |
| [MeltFlexDevs/aibimtool-skills](https://github.com/MeltFlexDevs/aibimtool-skills) | Brief → IFC4 model skills with a hosted MCP | Shows the market treats "brief/sketch → IFC" as a product |
| [earthtojake/text-to-cad](https://github.com/earthtojake/text-to-cad) (dxf skill) | DXF generation skill for 2D profiles | ezdxf patterns; not architectural |
| alchaincyf/huashu-cad | Natural language and floor-plan image/PDF → DXF skill | Closest skill to our DXF path; compare layer conventions |
| [hasnizihar/sketch-to-cad](https://github.com/hasnizihar/sketch-to-cad) | Agent skill: rough residential sketch → layered DXF + PNG with human approval | Same human-in-the-loop idea as our question engine |
| benchflow-ai architectural-dxf-extraction | Reads existing architectural DXF as the source of truth | Future: import a DXF instead of a sketch |

Library docs: IfcOpenShell API reference at https://docs.ifcopenshell.org (check the version: argument names changed between 0.7 and 0.8, e.g. `product=` became `products=[...]`).
