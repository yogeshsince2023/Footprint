import * as THREE from "three";
import type { Level, Roof } from "@sketchforge/schema";
import { getStylePreset } from "@sketchforge/materials";
import { getThreeMaterial } from "./materialsCache.js";

export function buildLevelRoofs(
  level: Level,
  roofs: Roof[],
  stylePresetId?: string,
): THREE.Group {
  const group = new THREE.Group();
  group.name = `roofs_${level.id}`;

  const preset = getStylePreset(stylePresetId);
  const roofY = level.elevation + level.floorToFloor - level.slabThickness;

  for (const rf of roofs) {
    if (rf.level !== level.id) continue;
    const mat = getThreeMaterial(rf.materials?.cover ?? preset.slots.roofCover);

    const shape = new THREE.Shape();
    rf.polygon.forEach((pt, idx) => {
      if (idx === 0) shape.moveTo(pt[0], pt[1]);
      else shape.lineTo(pt[0], pt[1]);
    });
    shape.closePath();

    // Roof slab
    const slabGeom = new THREE.ExtrudeGeometry(shape, {
      depth: level.slabThickness,
      bevelEnabled: false,
      steps: 1,
    });
    slabGeom.rotateX(-Math.PI / 2);
    slabGeom.translate(0, roofY, 0);
    const slabMesh = new THREE.Mesh(slabGeom, mat);
    slabMesh.castShadow = true;
    slabMesh.receiveShadow = true;
    slabMesh.userData = { elementId: rf.id, elementType: "roof", levelId: level.id };
    group.add(slabMesh);

    // Parapet walls for flat roof
    const parapetH = rf.parapetHeight ?? 1000;
    if (rf.kind === "flat" && parapetH > 0) {
      const parapetMat = getThreeMaterial(preset.slots.parapet);
      const pts = rf.polygon;
      const pThick = 150;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i]!;
        const b = pts[(i + 1) % pts.length]!;
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const len = Math.hypot(dx, dy);
        if (len < 10) continue;

        const pMesh = new THREE.Mesh(new THREE.BoxGeometry(len, parapetH, pThick), parapetMat);
        pMesh.position.set(
          (a[0] + b[0]) / 2,
          roofY + level.slabThickness + parapetH / 2,
          -(a[1] + b[1]) / 2,
        );
        pMesh.rotation.y = Math.atan2(dy, dx);
        pMesh.castShadow = true;
        pMesh.receiveShadow = true;
        pMesh.userData = { elementId: rf.id, elementType: "parapet", levelId: level.id };
        group.add(pMesh);
      }
    }
  }

  return group;
}
