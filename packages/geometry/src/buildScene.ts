import * as THREE from "three";
import type { HouseModel } from "@sketchforge/schema";
import { buildLevelWalls } from "./walls.js";
import { buildLevelOpenings } from "./openings.js";
import { buildLevelFloorsAndSlabs } from "./slabs.js";
import { buildLevelRoofs } from "./roofs.js";
import { buildStairs } from "./stairs.js";

export interface BuildSceneOptions {
  visibleLevelIds?: string[];
}

export function buildScene(model: HouseModel, options: BuildSceneOptions = {}): THREE.Group {
  const root = new THREE.Group();
  root.name = `house_${model.id}`;
  // Convert mm -> metres at root
  root.scale.setScalar(0.001);

  const visibleSet = options.visibleLevelIds ? new Set(options.visibleLevelIds) : null;
  const stylePreset = model.style?.preset;

  for (const level of model.levels) {
    if (visibleSet && !visibleSet.has(level.id)) continue;

    const levelGroup = new THREE.Group();
    levelGroup.name = `level_${level.id}`;

    const levelWalls = model.walls.filter((w) => w.level === level.id);
    const levelWallIds = new Set(levelWalls.map((w) => w.id));
    const levelOpenings = model.openings.filter((o) => levelWallIds.has(o.wall));

    levelGroup.add(buildLevelFloorsAndSlabs(model, level));
    levelGroup.add(buildLevelWalls(level, levelWalls, levelOpenings, stylePreset));
    levelGroup.add(buildLevelOpenings(level, levelWalls, levelOpenings, stylePreset));
    levelGroup.add(buildLevelRoofs(level, model.roofs ?? [], stylePreset));

    root.add(levelGroup);
  }

  if ((model.stairs ?? []).length > 0) {
    root.add(buildStairs(model.stairs ?? [], model.levels));
  }

  return root;
}
