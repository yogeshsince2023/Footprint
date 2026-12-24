import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { expandQuick, isQuick } from "./quick.mjs";

const base = JSON.parse(fs.readFileSync(new URL("../assets/templates/single-storey.json", import.meta.url), "utf8"));
const spec = { unit: "ft", rooms: [
  { name: "Cabin", type: "office", x: 0, y: 0, w: 10, d: 10, doors: ["E"], windows: ["N", "W"] },
  { name: "Hall", type: "corridor", x: 10, y: 0, w: 5, d: 20, doors: ["S"], glass: ["E"] },
  { name: "Store", type: "store", x: 0, y: 10, w: 10, d: 10, doors: [{ side: "E", at: 2 }] },
] };

test("expands rooms into walls, openings and a roof", () => {
  const m = expandQuick(spec, base);
  assert.equal(m.rooms.length, 3);
  assert.equal(m.rooms[0].polygon[0][0], 75);
  assert.equal(m.roofs.length, 1);
  const wallIds = new Set(m.walls.map((w) => w.id));
  for (const o of m.openings) assert.ok(wallIds.has(o.wall));
  for (const r of m.rooms) for (const w of r.boundaryWalls) assert.ok(wallIds.has(w));
});

test("a shared edge is one interior wall, split where a third room meets it", () => {
  const m = expandQuick(spec, base), x10 = m.walls.filter((w) => w.start[0] === 3048 && w.end[0] === 3048);
  assert.equal(x10.length, 2);
  assert.ok(x10.every((w) => w.kind === "interior"));
  assert.ok(m.walls.filter((w) => w.kind === "exterior").length >= 6);
});

test("windows only on outside walls; glass tags the wall; no duplicate door", () => {
  const m = expandQuick(spec, base);
  for (const o of m.openings.filter((o) => o.kind === "window")) assert.equal(m.walls.find((w) => w.id === o.wall).kind, "exterior");
  assert.ok(m.walls.some((w) => w.tags?.includes("glass")));
  assert.equal(m.openings.filter((o) => o.kind === "door").length, 3);
});

test("bad input is named, not a crash", () => {
  assert.throws(() => expandQuick({ rooms: [{ name: "X", x: 0, y: 0, w: "a", d: 3 }] }, base), /"X": give x, y, w, d/);
  assert.throws(() => expandQuick({ rooms: [{ name: "X", x: 0, y: 0, w: 3, d: 3, doors: ["Q"] }] }, base), /side must be/);
  assert.equal(isQuick(base), false);
  assert.equal(isQuick(spec), true);
});

test("an L-shaped room: inset outline and one wall per straight side", () => {
  const m = expandQuick({ unit: "mm", rooms: [
    { name: "L", type: "living", poly: [[0, 0], [6000, 0], [6000, 3000], [3000, 3000], [3000, 6000], [0, 6000]], doors: ["S"] },
    { name: "Nook", type: "store", x: 3000, y: 3000, w: 3000, d: 3000, windows: ["E"] },
  ] }, base);
  const L = m.rooms[0];
  assert.deepEqual(L.polygon[0], [75, 75]);
  assert.equal(L.polygon.length, 6);
  assert.equal(L.boundaryWalls.length, 6);
  assert.equal(m.walls.length, 8);
  assert.throws(() => expandQuick({ rooms: [{ name: "D", poly: [[0, 0], [3, 1], [0, 4]] }] }, base), /along x or y/);
});
