import { describe, expect, it } from "vitest";
import { formatLength } from "../src/lib/units";
import { useModelStore } from "../src/store/modelStore";
import type { HouseModel } from "@sketchforge/schema";

const TEST_MODEL: HouseModel = {
  schemaVersion: "1.0",
  id: "hm_w",
  projectId: "prj_w",
  region: "IN",
  displayUnits: "ft_in",
  conventions: { roomSizes: "clear" },
  levels: [
    { id: "L0", name: "G", index: 0, elevation: 450, floorToFloor: 3050, slabThickness: 150, isRoof: false },
  ],
  walls: [
    { id: "w_1", level: "L0", start: [0, 0], end: [4000, 0], thickness: 230, kind: "exterior" },
  ],
  openings: [],
  rooms: [],
};

describe("apps/web units and store", () => {
  it("formats lengths in ft-in and metric", () => {
    expect(formatLength(3658, "ft_in")).toBe("12'");
    expect(formatLength(3810, "ft_in")).toBe("12'-6\"");
    expect(formatLength(3600, "metric")).toBe("3.60 m");
  });

  it("supports undo/redo and locked wall protection", () => {
    const s = useModelStore.getState();
    s.setModel(TEST_MODEL, false);
    s.addWall([0, 0], [0, 3000]);
    expect(useModelStore.getState().model?.walls.length).toBe(2);

    useModelStore.getState().undo();
    expect(useModelStore.getState().model?.walls.length).toBe(1);

    useModelStore.getState().redo();
    expect(useModelStore.getState().model?.walls.length).toBe(2);

    useModelStore.getState().toggleLock("w_1");
    useModelStore.getState().deleteElement("w_1");
    expect(useModelStore.getState().model?.walls.some((w) => w.id === "w_1")).toBe(true);
  });
});
