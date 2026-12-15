"""Convert the selected preview's Y-up, metre-scale design to Blender Z-up objects."""

import json
from pathlib import Path

import bpy
from mathutils import Vector


def inside(p, poly):
    x, y = p
    hits = 0
    for (a, b), (c, d) in zip(poly, poly[1:] + poly[:1]):
        if (b > y) != (d > y) and x < a + (y - b) * (c - a) / (d - b):
            hits += 1
    return hits % 2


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
        shader.inputs["Roughness"].default_value = {"fabric": 0.85, "floor": 0.28, "oak": 0.48, "cabinet": 0.36, "metal": 0.22}.get(style, 0.42)
        if style == "metal" and "Metallic" in shader.inputs:
            shader.inputs["Metallic"].default_value = 0.85
        noise = tree.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 95 if style == "fabric" else 7
        coords = tree.nodes.new("ShaderNodeTexCoord")
        mapping = tree.nodes.new("ShaderNodeMapping")
        tree.links.new(coords.outputs["Object"], mapping.inputs["Vector"])
        wood = style in ("cabinet", "oak")
        mapping.inputs["Scale"].default_value = (
            (1, 14, 1.4) if style == "oak" else ((12, 12, 1) if wood else (1, 1, 1))
        )
        tree.links.new(mapping.outputs["Vector"], noise.inputs["Vector"])
        noise.inputs["Detail"].default_value = 5
        ramp = tree.nodes.new("ShaderNodeValToRGB")
        for stop, k, v in zip(
            ramp.color_ramp.elements,
            (0.3, 0.7),
            (0.69 if wood else 0.93, 1.07),
            strict=True,
        ):
            stop.position = k
            stop.color = (*[c * v for c in linear(color)], 1)
        tree.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
        tree.links.new(ramp.outputs["Color"], shader.inputs["Base Color"])
        if style in ("floor", "oak"):
            tile = tree.nodes.new("ShaderNodeTexBrick")
            tile.offset = 0.33 if wood else 0
            for key, val in {
                "Scale": 1,
                "Mortar Size": 0.0017,
                "Mortar Smooth": 0.6,
                "Brick Width": 1.35 if wood else 0.8,
                "Row Height": 0.19 if wood else 0.8,
                "Mortar": (0.14, 0.115, 0.09, 1),
            }.items():
                tile.inputs[key].default_value = val
            tree.links.new(coords.outputs["Object"], tile.inputs["Vector"])
            tree.links.new(ramp.outputs["Color"], tile.inputs["Color1"])
            tile.inputs["Color2"].default_value = (
                *[c * 0.85 for c in linear(color)],
                1,
            )
            tree.links.new(tile.outputs["Color"], shader.inputs["Base Color"])
        if style == "fabric":
            shader.inputs["Sheen Weight"].default_value = 0.24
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
        bevel.width = min(
            min(obj.dimensions) * 0.18, 0.045 if style == "fabric" else 0.008
        )
        if style == "fabric":
            bevel.width = min(0.09, min(obj.dimensions) * 0.45)
        bevel.segments = 6
        bevel.harden_normals = True
        obj.modifiers.new("Face normals", "WEIGHTED_NORMAL")
        obj.data.materials.append(finish(color, style))

    for part in data["parts"]:
        kind = part["kind"]
        tint = "wood" if kind in ("desk", "bed", "table") else kind
        box(
            part,
            colors.get(tint, part["color"]),
            "fabric" if kind in ("sofa", "chair", "linen") else "cabinet",
        )
    from staging import joinery, stage

    joinery(data, box)
    cameras = []
    for geo, design in zip(data["rooms"], concept["rooms"], strict=True):
        poly = geo["poly"]
        y = geo["y"]
        mesh = bpy.data.meshes.new("Floor")
        mesh.from_pydata(
            [(u, v, y + 0.005) for u, v in poly], [], [list(range(len(poly)))]
        )
        obj = bpy.data.objects.new(geo["name"], mesh)
        bpy.context.collection.objects.link(obj)
        mesh.materials.append(
            finish(
                design["floor"]["color"],
                "oak" if design["type"] == "bedroom" else "floor",
            )
        )
        if design["type"] in ("parking", "porch"):
            # Give raised ground-level exterior finishes a solid edge down to grade.
            if 0 < y < 1 and y == min(r["y"] for r in data["rooms"]):
                if mesh.polygons[0].normal.z < 0:
                    mesh.flip_normals()
                obj.modifiers.new("Plinth", "SOLIDIFY").thickness = y + 0.005
            continue
        if design["accent"]:
            box(design["accent"], design["accent"]["color"], "plaster")

        stage(geo, design, data["parts"], finish, box)
        light = design["light"]
        bpy.ops.object.light_add(
            type="AREA",
            location=(light["x"], -light["z"], min(light["y"], y + geo["ceil"] - 0.49)),
        )
        lamp = bpy.context.object.data
        lamp.energy = 125
        lamp.color = linear(light["color"])
        lamp.shape = "DISK"
        lamp.size = 1.8
        xs, ys = zip(*poly, strict=True)
        x0, x1 = min(xs), max(xs)
        y0, y1 = min(ys), max(ys)
        if min(x1 - x0, y1 - y0) < 1.7 or design["type"] not in (
            "living",
            "bedroom",
            "dining",
            "kitchen",
            "office",
        ):
            continue
        target = Vector(((x0 + x1) / 2, (y0 + y1) / 2, y + 0.88))
        obstacles = [
            p
            for p in data["parts"]
            if p["room"] == geo["id"] and p["y0"] + p["h"] > y + 1.1
        ]
        positions = [
            (u, v) for u in (x0 + 0.28, x1 - 0.28) for v in (y0 + 0.28, y1 - 0.28)
        ]

        polygon = [Vector(p) for p in poly]
        positions = [p for p in positions if inside(p, polygon)]
        if not positions:
            continue

        def view_score(
            pos, obstacles=obstacles, design=design, x0=x0, x1=x1, y0=y0, y1=y1
        ):
            u, v = pos
            away = min(
                (
                    max(p["x0"] - u, u - p["x1"], p["z0"] + v, -v - p["z1"])
                    for p in obstacles
                ),
                default=5,
            )
            side = (design["accent"] or {}).get("side", "N")
            return (
                min(away, 1)
                + ({"N": y1 - v, "W": u - x0, "S": v - y0, "E": x1 - u}[side]) * 0.2
            )

        u, v = max(positions, key=view_score)
        bpy.ops.object.camera_add(location=(u, v, y + 1.58))
        cam = bpy.context.object
        cam.name = geo["name"] + " interior"
        cam.data.lens = 21 if design["type"] == "living" else 18
        focus = [
            p
            for p in data["parts"]
            if p["room"] == geo["id"]
            and p["kind"] in ("bed", "sofa", "table", "counter")
        ]
        if focus:
            for i, coord in enumerate(("x", "z")):
                values = [(p[coord + "0"] + p[coord + "1"]) / 2 for p in focus]
                target[i] = target[i] * 0.3 + (0.7 if i == 0 else -0.7) * sum(
                    values
                ) / len(values)
        cam.data.shift_y = -0.145 if design["type"] in ("living", "dining") else -0.10
        target.z = cam.location.z
        cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
        cameras.append(cam)
    return cameras
