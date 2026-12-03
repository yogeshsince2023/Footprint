import * as THREE from "three";
import type { Level, Opening, Wall } from "@sketchforge/schema";
import { getStylePreset } from "@sketchforge/materials";
import { getThreeMaterial } from "./materialsCache.js";

export function buildLevelOpenings(
  level: Level,
  walls: Wall[],
  openings: Opening[],
  stylePresetId?: string,
): THREE.Group {
  const group = new THREE.Group();
  group.name = `openings_${level.id}`;

  const preset = getStylePreset(stylePresetId);
  const wallMap = new Map(walls.map((w) => [w.id, w]));

  for (const op of openings) {
    const wall = wallMap.get(op.wall);
    if (!wall) continue;

    const dx = wall.end[0] - wall.start[0];
    const dy = wall.end[1] - wall.start[1];
    const wLen = Math.hypot(dx, dy);
    if (wLen < 1e-3) continue;

    const angle = Math.atan2(dy, dx);
    const absOffset = op.offsetMode === "ratio" ? op.offset * wLen : op.offset;
    const centerAlong = absOffset + op.width / 2;
    const cx = wall.start[0] + (dx / wLen) * centerAlong;
    const cy = wall.start[1] + (dy / wLen) * centerAlong;

    const opGroup = new THREE.Group();
    opGroup.name = op.id;
    // Plan (x, y) -> Three (x, yHeight, -y), rotation around Y by angle
    opGroup.position.set(cx, level.elevation + op.sill, -cy);
    opGroup.rotation.y = angle;
    opGroup.userData = { elementId: op.id, elementType: "opening", levelId: level.id };

    const frameMat = getThreeMaterial(op.materials?.frame ?? preset.slots.openingFrame);
    const shutterMat = getThreeMaterial(op.materials?.shutter ?? preset.slots.openingShutter);
    const glassMat = getThreeMaterial(op.materials?.glass ?? "glass_clear");

    const frameThick = 60;
    const frameDepth = Math.max(wall.thickness + 20, 100);

    // Frame: left, right, top jambs (and bottom sill for windows)
    if (op.kind !== "opening") {
      const leftJamb = new THREE.Mesh(
        new THREE.BoxGeometry(frameThick, op.height, frameDepth),
        frameMat,
      );
      leftJamb.position.set(-op.width / 2 + frameThick / 2, op.height / 2, 0);
      leftJamb.userData = { elementId: op.id, elementType: "opening", levelId: level.id };
      opGroup.add(leftJamb);

      const rightJamb = new THREE.Mesh(
        new THREE.BoxGeometry(frameThick, op.height, frameDepth),
        frameMat,
      );
      rightJamb.position.set(op.width / 2 - frameThick / 2, op.height / 2, 0);
      rightJamb.userData = { elementId: op.id, elementType: "opening", levelId: level.id };
      opGroup.add(rightJamb);

      const headJamb = new THREE.Mesh(
        new THREE.BoxGeometry(op.width, frameThick, frameDepth),
        frameMat,
      );
      headJamb.position.set(0, op.height - frameThick / 2, 0);
      headJamb.userData = { elementId: op.id, elementType: "opening", levelId: level.id };
      opGroup.add(headJamb);

      if (op.kind === "window" || op.kind === "ventilator") {
        const sillJamb = new THREE.Mesh(
          new THREE.BoxGeometry(op.width, frameThick, frameDepth),
          frameMat,
        );
        sillJamb.position.set(0, frameThick / 2, 0);
        sillJamb.userData = { elementId: op.id, elementType: "opening", levelId: level.id };
        opGroup.add(sillJamb);
      }
    }

    // Shutter / Glass
    const innerW = Math.max(100, op.width - 2 * frameThick);
    const innerH = Math.max(100, op.height - frameThick);

    if (op.kind === "door") {
      const shutter = new THREE.Mesh(new THREE.BoxGeometry(innerW, innerH, 35), shutterMat);
      shutter.position.set(0, innerH / 2, 0);
      shutter.castShadow = true;
      shutter.userData = { elementId: op.id, elementType: "opening", levelId: level.id };
      opGroup.add(shutter);
    } else if (op.kind === "window" || op.kind === "ventilator" || op.kind === "french_door" || op.kind === "sliding_door") {
      const paneH = op.kind === "window" || op.kind === "ventilator" ? Math.max(100, op.height - 2 * frameThick) : innerH;
      const paneY = op.kind === "window" || op.kind === "ventilator" ? op.height / 2 : innerH / 2;
      const glass = new THREE.Mesh(new THREE.BoxGeometry(innerW, paneH, 16), glassMat);
      glass.position.set(0, paneY, 0);
      glass.userData = { elementId: op.id, elementType: "opening", levelId: level.id };
      opGroup.add(glass);

      // Mullions every ~600 mm
      const panels = Math.max(1, Math.round(innerW / 600));
      for (let i = 1; i < panels; i++) {
        const mx = -innerW / 2 + (innerW * i) / panels;
        const mullion = new THREE.Mesh(new THREE.BoxGeometry(35, paneH, 50), frameMat);
        mullion.position.set(mx, paneY, 0);
        mullion.userData = { elementId: op.id, elementType: "opening", levelId: level.id };
        opGroup.add(mullion);
      }
    }

    // Chajja (sunshade)
    if (op.chajja && op.chajja.depth > 0) {
      const cw = op.width + 2 * op.chajja.overhangSides;
      const chajjaMat = getThreeMaterial("concrete");
      const chajjaMesh = new THREE.Mesh(
        new THREE.BoxGeometry(cw, 90, op.chajja.depth),
        chajjaMat,
      );
      chajjaMesh.position.set(0, op.height + 45, wall.thickness / 2 + op.chajja.depth / 2);
      chajjaMesh.castShadow = true;
      chajjaMesh.receiveShadow = true;
      chajjaMesh.userData = { elementId: op.id, elementType: "opening", levelId: level.id };
      opGroup.add(chajjaMesh);
    }

    group.add(opGroup);
  }

  return group;
}
