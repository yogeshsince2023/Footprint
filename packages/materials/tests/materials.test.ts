import { describe, expect, it } from "vitest";
import { MATERIAL_MANIFEST, STYLE_PRESETS, getMaterialSpec, getStylePreset } from "../src/index.js";

describe("packages/materials", () => {
  it("resolves every style preset slot to a material in manifest", () => {
    const ids = new Set(MATERIAL_MANIFEST.map((m) => m.id));
    for (const preset of Object.values(STYLE_PRESETS)) {
      for (const matId of Object.values(preset.slots)) {
        expect(ids.has(matId), `Missing material '${matId}' in preset '${preset.id}'`).toBe(true);
      }
    }
  });

  it("falls back to plaster_white for unknown material id", () => {
    expect(getMaterialSpec("nonexistent").id).toBe("plaster_white");
    expect(getStylePreset("nonexistent").id).toBe("contemporary_indian");
  });
});
