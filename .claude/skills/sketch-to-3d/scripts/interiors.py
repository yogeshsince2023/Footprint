"""Convert the selected preview's Y-up, metre-scale design to Blender Z-up objects."""

import json
from pathlib import Path

import bpy
from mathutils import Vector


def linear(color):
    return tuple((((color >> shift) & 255) / 255) ** 2.2 for shift in (16, 8, 0))


def furnish(filename):
    data = json.loads(Path(filename).read_text(encoding="utf8"))
    concept = data["concept"]
    colors = concept["furn"]
    cache = {}

    def finish(color, style):
        key = (color, style)
        if key in cache:
            return cache[key]
        mat = bpy.data.materials.new(style)
        mat.use_nodes = True
        mat.diffuse_color = (*linear(color), 1)
        tree = mat.node_tree
        shader = tree.nodes["Principled BSDF"]
        shader.inputs["Base Color"].default_value = mat.diffuse_color
        shader.inputs["Roughness"].default_value = 0.75 if style == "fabric" else 0.42
        noise = tree.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 95 if style == "fabric" else 7
        bump = tree.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.2
        bump.inputs["Distance"].default_value = 0.005 if style == "fabric" else 0.002
        tree.links.new(noise.outputs["Fac"], bump.inputs["Height"])
        tree.links.new(bump.outputs["Normal"], shader.inputs["Normal"])
        cache[key] = mat
        return mat

    def box(part, color, style):
        center = (
            (part["x0"] + part["x1"]) / 2,
            -(part["z0"] + part["z1"]) / 2,
            part["y0"] + part["h"] / 2,
        )
        bpy.ops.mesh.primitive_cube_add(size=1, location=center)
        obj = bpy.context.object
        obj.name = part.get("kind", "Accent")
        obj.dimensions = (part["x1"] - part["x0"], part["z1"] - part["z0"], part["h"])
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        bevel = obj.modifiers.new("Soft edges", "BEVEL")
        bevel.width = min(min(obj.dimensions) * 0.18, 0.045 if style == "fabric" else 0.008)
        bevel.segments = 4
        obj.data.materials.append(finish(color, style))

    for part in data["parts"]:
        kind = part["kind"]
        tint = "wood" if kind in ("desk", "bed", "table") else kind
        box(
            part,
            colors.get(tint, part["color"]),
            "fabric" if kind in ("sofa", "chair") else "cabinet",
        )
    cameras = []
    for geo, design in zip(data["rooms"], concept["rooms"], strict=True):
        poly = geo["poly"]
        y = geo["y"]
        mesh = bpy.data.meshes.new("Floor")
        mesh.from_pydata([(u, v, y + 0.005) for u, v in poly], [], [list(range(len(poly)))])
        obj = bpy.data.objects.new(geo["name"], mesh)
        bpy.context.collection.objects.link(obj)
        mesh.materials.append(finish(design["floor"]["color"], "floor"))
        if design["accent"]:
            box(design["accent"], design["accent"]["color"], "plaster")
        light = design["light"]
        bpy.ops.object.light_add(type="AREA", location=(light["x"], -light["z"], light["y"]))
        lamp = bpy.context.object.data
        lamp.energy = 150
        lamp.color = linear(light["color"])
        lamp.shape = "DISK"
        lamp.size = 1.8
        xs, ys = zip(*poly, strict=True)
        x0, x1 = min(xs), max(xs)
        y0, y1 = min(ys), max(ys)
        if min(x1 - x0, y1 - y0) < 1.7 or len(poly) != 4:
            continue
        target = Vector(((x0 + x1) / 2, (y0 + y1) / 2, y + 0.88))
        obstacles = [
            p for p in data["parts"] if p["room"] == geo["id"] and p["y0"] + p["h"] > y + 1.1
        ]
        positions = [(u, v) for u in (x0 + 0.28, x1 - 0.28) for v in (y0 + 0.28, y1 - 0.28)]

        def view_score(pos, obstacles=obstacles, design=design, x0=x0, x1=x1, y0=y0, y1=y1):
            u, v = pos
            away = min(
                (max(p["x0"] - u, u - p["x1"], p["z0"] + v, -v - p["z1"]) for p in obstacles),
                default=5,
            )
            side = (design["accent"] or {}).get("side", "N")
            return min(away, 1) + ({"N": y1 - v, "W": u - x0, "S": v - y0, "E": x1 - u}[side]) * 0.2

        u, v = max(positions, key=view_score)
        bpy.ops.object.camera_add(location=(u, v, y + 1.58))
        cam = bpy.context.object
        cam.name = geo["name"] + " interior"
        cam.data.lens = 17
        cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
        cameras.append(cam)
    return cameras
