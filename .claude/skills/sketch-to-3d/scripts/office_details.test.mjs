import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { addOfficeDetails, prepareModel } from "./office_details.mjs";
import { walkData } from "./walk_viewer.mjs";
import { buildScene } from "./vendor/viewer_core.mjs";

const office = () => JSON.parse(fs.readFileSync(new URL("../../../../examples/commercial-office/model.json", import.meta.url), "utf8"));
const tagged = () => { const m = office(); for (const w of m.walls) if (w.id === "w_5" || w.id === "w_7") w.tags = ["glass"]; return m; };

test("floor N raises every level by N storeys and renames it", () => {
  const m = office(), base = m.levels[0].elevation, ftf = m.levels[0].floorToFloor;
  const { model } = prepareModel(m, { floor: 5 });
  assert.equal(model.levels[0].elevation, base + 5 * ftf);
  assert.match(model.levels[0].name, /floor 5/);
  assert.throws(() => prepareModel(m, { floor: -1 }), /whole number/);
});

test("glass partitions leave the solid scene and come back as glass, frames and door leaves", () => {
  const prep = prepareModel(tagged(), { falseCeiling: 300, led: true });
  assert.ok(!prep.forScene.walls.some((w) => w.id === "w_5"));
  assert.ok(!prep.forScene.openings.some((o) => o.wall === "w_5"), "door on a glass wall is drawn by the detail pass");
  const scene = buildScene(prep.forScene);
  const notes = addOfficeDetails(scene, prep, { falseCeiling: 300, led: true });
  const names = []; scene.traverse((o) => names.push(o.name));
  assert.ok(names.includes("glass_w_5") && names.includes("glass_w_7"));
  assert.ok(names.filter((n) => n.startsWith("ceiling_")).length >= 5, "a ceiling per room");
  assert.ok(notes.some((n) => /glass partition/.test(n)));
});

test("walk data: doors are gaps in the walls, windows are not", () => {
  const m = office(), d = walkData(m, []);
  const w6 = d.segments.filter((s) => Math.abs(s.x0 - 8500) < 1 && Math.abs(s.x1 - 8500) < 1);
  assert.equal(w6.length, 4, "wall w_6 has three doors, so four pieces");
  const w1 = d.segments.filter((s) => Math.abs(s.y0) < 1 && Math.abs(s.y1) < 1);
  const blocked = w1.reduce((n, s) => n + Math.abs(s.x1 - s.x0), 0);
  assert.ok(Math.abs(blocked - (12000 - 1500)) < 1, "only the 1500 mm french door is a gap; the sill-high window stays solid, got " + blocked);
});

test("office rooms get a light tile floor unless the drawing names one", () => {
  const m = office(); m.rooms[0].floorMaterial = "wood_teak";
  const { model } = prepareModel(m, {});
  assert.equal(model.rooms[0].floorMaterial, "wood_teak");
  assert.ok(model.rooms.slice(1).every((r) => r.floorMaterial === "vitrified_beige" || !["office", "cabin", "conference", "reception"].includes(r.type)));
});
