import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { planExterior } from "./exterior.mjs";

const load = (n) => JSON.parse(fs.readFileSync(new URL(`../../../../examples/${n}/model.json`, import.meta.url)));

test("villa: porch and parking get pillars, canopy, steps and a ramp; flat roof gets coping", () => {
  const e = planExterior(load("villa-3bhk"));
  assert.ok(e.columns.filter((c) => c.pillar).length >= 4);
  assert.ok(e.canopies.length >= 2);
  assert.ok(e.steps.length >= 2);
  assert.equal(e.ramps.length, 1);
  assert.ok(e.coping.length >= 4);
  assert.equal(e.roofs.length, 0);
});

test("pitched roofs: rectangular hip/gable/shed become roof solids and hide the parapet", () => {
  for (const kind of ["hip", "gable", "shed"]) {
    const m = load("hand-2bhk");
    m.roofs = m.roofs.map((r) => ({ ...r, kind, pitch: 25 }));
    const e = planExterior(m);
    assert.equal(e.roofs.length, m.roofs.length);
    assert.equal(e.roofs[0].kind, kind);
    assert.equal(e.hideParapet.length, m.roofs.length);
    assert.ok(e.roofs[0].overhang > 0);
  }
});

test("L-shaped pitched roof falls back to flat with a note", () => {
  const m = load("hand-2bhk");
  const b = m.roofs[0].polygon, [x0, x1] = [Math.min(...b.map((p) => p[0])), Math.max(...b.map((p) => p[0]))], [y0, y1] = [Math.min(...b.map((p) => p[1])), Math.max(...b.map((p) => p[1]))];
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  m.roofs = [{ ...m.roofs[0], kind: "gable", polygon: [[x0, y0], [x1, y0], [x1, my], [mx, my], [mx, y1], [x0, y1]] }];
  const e = planExterior(m);
  assert.equal(e.roofs.length, 0);
  assert.equal(e.notes.length, 1);
});
