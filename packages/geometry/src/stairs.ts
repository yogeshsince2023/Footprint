import * as THREE from "three";
import type { Level, Stair } from "@sketchforge/schema";
import { getThreeMaterial } from "./materialsCache.js";

export function computeStairParameters(riseTotalMm: number, treadMm = 275): {
  risers: number;
  actualRiser: number;
  tread: number;
} {
  const risers = Math.max(1, Math.ceil(riseTotalMm / 175));
  return {
    risers,
    actualRiser: riseTotalMm / risers,
    tread: treadMm,
  };
}

export function buildStairs(stairs: Stair[], levels: Level[]): THREE.Group {
  const group = new THREE.Group();
  group.name = "stairs";
  const levelMap = new Map(levels.map((l) => [l.id, l]));
  const mat = getThreeMaterial("concrete");

  for (const st of stairs) {
    const fromL = levelMap.get(st.fromLevel);
    const toL = levelMap.get(st.toLevel);
    if (!fromL || !toL) continue;
    const riseTotal = toL.elevation - fromL.elevation;
    if (riseTotal <= 0) continue;

    const { risers, actualRiser, tread } = computeStairParameters(riseTotal, st.tread ?? 275);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of st.box) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
    const cx = (minX + maxX) / 2;
    const startY = minY;

    const stairGroup = new THREE.Group();
    stairGroup.name = st.id;
    stairGroup.userData = { elementId: st.id, elementType: "stair", levelId: st.fromLevel };

    for (let i = 0; i < risers; i++) {
      const stepGeom = new THREE.BoxGeometry(st.width, actualRiser, tread);
      const stepMesh = new THREE.Mesh(stepGeom, mat);
      stepMesh.position.set(
        cx,
        fromL.elevation + (i + 0.5) * actualRiser,
        -(startY + (i + 0.5) * tread),
      );
      stepMesh.castShadow = true;
      stepMesh.receiveShadow = true;
      stepMesh.userData = { elementId: st.id, elementType: "stair", levelId: st.fromLevel };
      stairGroup.add(stepMesh);
    }

    group.add(stairGroup);
  }

  return group;
}
