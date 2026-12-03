import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { validateHouseModel } from "../src/validate.js";
import type { HouseModel } from "../src/types.js";

function makeMinimalModel(): HouseModel {
  return {
    schemaVersion: "1.0",
    id: "hm_test",
    projectId: "prj_test",
    region: "IN",
    displayUnits: "ft_in",
    conventions: { roomSizes: "clear" },
    levels: [
      {
        id: "L0",
        name: "Ground Floor",
        index: 0,
        elevation: 450,
        floorToFloor: 3050,
        slabThickness: 150,
        isRoof: false,
      },
    ],
    walls: [
      { id: "w_1", level: "L0", start: [0, 0], end: [4000, 0], thickness: 230, kind: "exterior" },
      { id: "w_2", level: "L0", start: [4000, 0], end: [4000, 3500], thickness: 230, kind: "exterior" },
      { id: "w_3", level: "L0", start: [4000, 3500], end: [0, 3500], thickness: 230, kind: "exterior" },
      { id: "w_4", level: "L0", start: [0, 3500], end: [0, 0], thickness: 230, kind: "exterior" },
    ],
    openings: [
      {
        id: "o_1",
        wall: "w_1",
        kind: "door",
        subtype: "single",
        offset: 1000,
        offsetMode: "absolute",
        width: 900,
        height: 2100,
        sill: 0,
        swing: "left_in",
      },
    ],
    rooms: [
      {
        id: "r_1",
        level: "L0",
        name: "Bedroom",
        type: "bedroom",
        polygon: [
          [115, 115],
          [3885, 115],
          [3885, 3385],
          [115, 3385],
        ],
        boundaryWalls: ["w_1", "w_2", "w_3", "w_4"],
      },
    ],
  };
}

describe("validateHouseModel", () => {
  it("accepts a valid minimal HouseModel", () => {
    const res = validateHouseModel(makeMinimalModel());
    expect(res.valid).toBe(true);
    expect(res.errors).toHaveLength(0);
  });

  it("rejects opening wider than wall or at wall end", () => {
    const m = makeMinimalModel();
    m.openings[0]!.offset = 3200;
    const res = validateHouseModel(m);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.code === "OPENING_OUT_OF_WALL")).toBe(true);
  });

  it("rejects adjacent openings < 50 mm apart", () => {
    const m = makeMinimalModel();
    m.openings.push({
      id: "o_2",
      wall: "w_1",
      kind: "window",
      subtype: "casement",
      offset: 1920,
      offsetMode: "absolute",
      width: 1200,
      height: 1200,
      sill: 900,
    });
    const res = validateHouseModel(m);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.code === "OPENINGS_OVERLAP")).toBe(true);
  });

  it("rejects clockwise room polygon", () => {
    const m = makeMinimalModel();
    m.rooms[0]!.polygon.reverse();
    const res = validateHouseModel(m);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.code === "ROOM_POLYGON_NOT_CCW")).toBe(true);
  });

  it("rejects non-increasing level elevations", () => {
    const m = makeMinimalModel();
    m.levels.push({
      id: "L1",
      name: "First Floor",
      index: 1,
      elevation: 450,
      floorToFloor: 3050,
      slabThickness: 150,
      isRoof: false,
    });
    const res = validateHouseModel(m);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.code === "LEVEL_ELEVATION_NOT_INCREASING")).toBe(true);
  });

  it("validates all 10 fixture HouseModels", () => {
    const fixturesDir = path.resolve(__dirname, "../../../tests/fixtures/models");
    const files = fs.readdirSync(fixturesDir).filter((f) => f.endsWith(".json")).sort();
    expect(files.length).toBe(10);
    for (const file of files) {
      const raw = JSON.parse(fs.readFileSync(path.join(fixturesDir, file), "utf-8"));
      const res = validateHouseModel(raw);
      expect(res.errors, `Fixture ${file} errors: ${JSON.stringify(res.errors)}`).toHaveLength(0);
      expect(res.valid).toBe(true);
    }
  });
});
