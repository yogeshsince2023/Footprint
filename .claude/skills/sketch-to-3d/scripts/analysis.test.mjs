import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildScene } from "./vendor/viewer_core.mjs";
import { solarVector, sunlight } from "./sunlight.mjs";
import { sketchFurniture } from "./sketch_furniture.mjs";
const model = JSON.parse(
  fs.readFileSync(new URL("../assets/templates/two-storey.json", import.meta.url)),
);
test("Solar noon and compass rotation", () => {
  assert.ok(solarVector(0, 0, 81, 12)[1] > 0.999);
  assert.ok(solarVector(0, 0, 81, 6)[0] > 0.999);
  assert.ok(solarVector(0, 90, 81, 6)[2] > 0.999);
});
test("Open sky, closed building, glazed rooms and seasonal pool shade", () => {
  const scene = buildScene(model);
  const empty = scene.clone(false);
  const sky = sunlight(model, empty, 0);
  assert.equal(sky.summer[0].hours, 12);
  assert.equal(sky.winter[0].am, 6);
  const sealed = { ...model, openings: [] };
  assert.ok(sunlight(sealed, buildScene(sealed), 28.6).winter.every((r) => r.hours === 0));
  const report = sunlight(model, scene, 28.6, { x0: 0, x1: 2, z0: -12, z1: -10 });
  assert.ok(report.winter.slice(0, -1).some((r) => r.hours > 0));
  assert.ok(report.summer.at(-1).hours > report.winter.at(-1).hours);
  assert.throws(() => sunlight(model, scene, 95));
});
test("Confirmed footprints keep elevation and reject collisions and wall crossings", () => {
  const r = model.rooms.at(-1),
    x = Math.min(...r.polygon.map((p) => p[0])),
    y = Math.min(...r.polygon.map((p) => p[1]));
  const f = { kind: "bed", room: r.id, rect: [x, y, x + 1500, y + 2000] };
  const [item] = sketchFurniture(model, [f]).items;
  assert.equal(item.y0, model.levels.find((l) => l.id === r.level).elevation / 1000);
  assert.equal(item.z0, -(y + 2000) / 1000);
  assert.throws(() => sketchFurniture(model, [f, f]), /Overlapping/);
  assert.throws(
    () => sketchFurniture(model, [{ ...f, rect: [x - 1, y, x + 800, y + 800] }]),
    /outside/,
  );
  assert.deepEqual(sketchFurniture(model, []).items, []);
});
