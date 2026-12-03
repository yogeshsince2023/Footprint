import * as THREE from "three";
import type { HouseModel, Level, Point2D, Polygon2D } from "@sketchforge/schema";
import { getStylePreset } from "@sketchforge/materials";
import { getThreeMaterial } from "./materialsCache.js";

function extrudePolygon2D(
  poly: Polygon2D,
  holes: Polygon2D[],
  yBottom: number,
  thickness: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  poly.forEach((pt, idx) => {
    if (idx === 0) shape.moveTo(pt[0], pt[1]);
    else shape.lineTo(pt[0], pt[1]);
  });
  shape.closePath();

  for (const h of holes) {
    const holePath = new THREE.Path();
    h.forEach((pt, idx) => {
      if (idx === 0) holePath.moveTo(pt[0], pt[1]);
      else holePath.lineTo(pt[0], pt[1]);
    });
    holePath.closePath();
    shape.holes.push(holePath);
  }

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    steps: 1,
  });
  geom.rotateX(-Math.PI / 2);
  geom.translate(0, yBottom, 0);
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

function computeLevelOutlineBBox(model: HouseModel, levelId: string): Polygon2D | null {
  const levelWalls = model.walls.filter((w) => w.level === levelId);
  if (levelWalls.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const w of levelWalls) {
    const pad = w.thickness / 2;
    minX = Math.min(minX, w.start[0] - pad, w.end[0] - pad);
    minY = Math.min(minY, w.start[1] - pad, w.end[1] - pad);
    maxX = Math.max(maxX, w.start[0] + pad, w.end[0] + pad);
    maxY = Math.max(maxY, w.start[1] + pad, w.end[1] + pad);
  }
  const poly: Point2D[] = [
    [minX, minY],
    [maxX, minY],
    [maxX, maxY],
    [minX, maxY],
  ];
  return poly;
}

export function buildLevelFloorsAndSlabs(model: HouseModel, level: Level): THREE.Group {
  const group = new THREE.Group();
  group.name = `slabs_${level.id}`;

  const preset = getStylePreset(model.style?.preset);

  // Room finish floors (20 mm)
  for (const room of model.rooms) {
    if (room.level !== level.id) continue;
    const mat = getThreeMaterial(room.floorMaterial ?? preset.slots.floor);
    const geom = extrudePolygon2D(room.polygon, [], level.elevation - 20, 20);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.receiveShadow = true;
    mesh.userData = { elementId: room.id, elementType: "room", levelId: level.id };
    group.add(mesh);
  }

  // Explicit slabs
  const explicitSlabs = (model.slabs ?? []).filter((s) => s.level === level.id);
  for (const s of explicitSlabs) {
    const mat = getThreeMaterial(s.material ?? "concrete");
    const geom = extrudePolygon2D(s.polygon, s.holes ?? [], level.elevation - s.thickness, s.thickness);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { elementId: s.id, elementType: "slab", levelId: level.id };
    group.add(mesh);
  }

  // Plinth for ground level (index === 0)
  if (level.index === 0 && level.elevation > 0) {
    const outline = explicitSlabs[0]?.polygon ?? computeLevelOutlineBBox(model, level.id);
    if (outline) {
      const mat = getThreeMaterial("concrete");
      const geom = extrudePolygon2D(outline, explicitSlabs[0]?.holes ?? [], 0, level.elevation);
      const mesh = new THREE.Mesh(geom, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = { elementId: `plinth_${level.id}`, elementType: "plinth", levelId: level.id };
      group.add(mesh);
    }
  } else if (explicitSlabs.length === 0) {
    // Auto structural slab under upper levels
    const outline = computeLevelOutlineBBox(model, level.id);
    if (outline) {
      const mat = getThreeMaterial("concrete");
      const geom = extrudePolygon2D(
        outline,
        [],
        level.elevation - level.slabThickness,
        level.slabThickness,
      );
      const mesh = new THREE.Mesh(geom, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = { elementId: `slab_auto_${level.id}`, elementType: "slab", levelId: level.id };
      group.add(mesh);
    }
  }

  return group;
}
