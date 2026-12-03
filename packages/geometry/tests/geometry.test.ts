import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { HouseModel, Wall } from "@sketchforge/schema";
import { buildScene, computeStairParameters, resolveWallJunctions } from "../src/index.js";

function countMeshesAndVerifyNoNaN(group: THREE.Object3D): number {
  let count = 0;
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      count++;
      const pos = obj.geometry.attributes.position;
      expect(pos).toBeDefined();
      for (let i = 0; i < pos!.count; i++) {
        expect(Number.isFinite(pos!.getX(i))).toBe(true);
        expect(Number.isFinite(pos!.getY(i))).toBe(true);
        expect(Number.isFinite(pos!.getZ(i))).toBe(true);
      }
    }
  });
  return count;
}

describe("packages/geometry", () => {
  it("resolves L, T, X, and angled wall junctions without NaN", () => {
    const walls: Wall[] = [
      { id: "w1", level: "L0", start: [0, 0], end: [4000, 0], thickness: 230, kind: "exterior" },
      { id: "w2", level: "L0", start: [4000, 0], end: [4000, 4000], thickness: 230, kind: "exterior" },
      { id: "w3", level: "L0", start: [2000, 0], end: [2000, 4000], thickness: 115, kind: "interior" },
      { id: "w4", level: "L0", start: [0, 2000], end: [4000, 2000], thickness: 115, kind: "interior" },
      { id: "w5", level: "L0", start: [4000, 4000], end: [5500, 5500], thickness: 230, kind: "exterior" },
    ];
    const fps = resolveWallJunctions(walls);
    expect(fps.size).toBe(5);
    for (const fp of fps.values()) {
      expect(fp.polygon).toHaveLength(4);
      for (const [x, y] of fp.polygon) {
        expect(Number.isFinite(x)).toBe(true);
        expect(Number.isFinite(y)).toBe(true);
      }
    }
  });

  it("computes stair risers and treads for 3050 mm floor height", () => {
    const res = computeStairParameters(3050, 275);
    expect(res.risers).toBe(18);
    expect(res.actualRiser).toBeCloseTo(169.44, 1);
    expect(res.tread).toBe(275);
  });

  it("builds all 10 fixture HouseModels without NaN and under 200 ms", () => {
    const fixturesDir = path.resolve(__dirname, "../../../tests/fixtures/models");
    const files = fs.readdirSync(fixturesDir).filter((f) => f.endsWith(".json")).sort();
    expect(files.length).toBe(10);

    for (const file of files) {
      const hm = JSON.parse(fs.readFileSync(path.join(fixturesDir, file), "utf-8")) as HouseModel;
      const t0 = performance.now();
      const scene = buildScene(hm);
      const elapsed = performance.now() - t0;

      const meshCount = countMeshesAndVerifyNoNaN(scene);
      expect(meshCount, `Fixture ${file} should produce meshes`).toBeGreaterThan(0);
      expect(elapsed, `Fixture ${file} build took ${elapsed.toFixed(1)} ms`).toBeLessThan(200);
    }
  });
});
