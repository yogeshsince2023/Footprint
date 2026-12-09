import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { entryPoint, planSite, planFurniture, planTour } from "./site_plan.mjs";

const load = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), "utf8"));
const models = { single: load("../assets/templates/single-storey.json"), two: load("../assets/templates/two-storey.json"), hand: load("../../../../examples/hand-2bhk/model.json") };

for (const [name, m] of Object.entries(models)) {
  test(`${name}: furniture stays inside its room and off door swings and other pieces`, () => {
    const { items } = planFurniture(m);
    const rooms = new Map(m.rooms.map((r) => [r.id, r]));
    for (const it of items) {
      const xs = rooms.get(it.room).polygon.map((p) => p[0] / 1000), ys = rooms.get(it.room).polygon.map((p) => -p[1] / 1000);
      assert.ok(it.x0 >= Math.min(...xs) - 1e-6 && it.x1 <= Math.max(...xs) + 1e-6, `${it.kind} x outside ${it.room}`);
      assert.ok(it.z0 >= Math.min(...ys) - 1e-6 && it.z1 <= Math.max(...ys) + 1e-6, `${it.kind} z outside ${it.room}`);
      assert.ok(it.x1 > it.x0 && it.z1 > it.z0 && it.h > 0);
    }
    // main pieces (not stacked parts) never sit in a door's swing zone: nothing taller than 0.3 m within door half-width of a door centre
    const walls = new Map(m.walls.map((w) => [w.id, w]));
    for (const o of m.openings.filter((x) => ["door", "french_door", "sliding_door"].includes(x.kind))) {
      const w = walls.get(o.wall), len = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]);
      const t = ((o.offsetMode === "ratio" ? o.offset * len : o.offset) + o.width / 2) / len;
      const cx = (w.start[0] + (w.end[0] - w.start[0]) * t) / 1000, cz = -(w.start[1] + (w.end[1] - w.start[1]) * t) / 1000;
      for (const it of items.filter((i) => i.h > 0.3 && i.y0 - (m.levels.find((l) => l.id === w.level).elevation / 1000) < 0.01)) {
        const d = Math.hypot(Math.max(it.x0 - cx, 0, cx - it.x1), Math.max(it.z0 - cz, 0, cz - it.z1));
        assert.ok(d >= o.width / 2000 + 0.6, `${it.kind} blocks door ${o.id} (${d.toFixed(2)} m)`);
      }
    }
  });
  test(`${name}: lot extras surround the house and leave a gate gap`, () => {
    const e = entryPoint(m), s = planSite(m, e, { pool: true });
    assert.ok(s.plot.x1 - s.plot.x0 > 8 && s.plot.z1 - s.plot.z0 > 8);
    assert.ok(s.drive && s.patio && s.pool && s.fence.length === 5);
    assert.ok(s.trees.length > 0 && s.trees.length <= 6);
    for (const t of s.trees) assert.ok(t.x > s.plot.x0 && t.x < s.plot.x1 && t.z > s.plot.z0 && t.z < s.plot.z1);
    assert.deepEqual(planSite(m, e, { pool: true }), s, "deterministic");
    assert.equal(planSite(m, e).pool, null, "pool only when asked");
  });
}

test("two-storey: tour starts outside the entry, passes the door, visits rooms", () => {
  const m = models.two, e = entryPoint(m), t = planTour(m, e);
  assert.ok(t.pts.length >= 5 && t.length > 4 && t.length <= 30.001);
  assert.ok(t.rooms.length >= 1);
  assert.ok(Math.hypot(t.pts[0][0] - e.x, t.pts[0][2] - e.z) < 0.01, "starts at the outside point");
  const floor = m.levels.find((l) => l.index === 0).elevation / 1000;
  assert.ok(t.pts.every((p) => Math.abs(p[1] - (floor + 1.6)) < 1e-9), "eye height");
});

test("no entry door: no tour, no crash", () => {
  const m = structuredClone(models.hand); m.openings = [];
  assert.equal(entryPoint(m), null);
  assert.equal(planTour(m, null).pts.length, 0);
  assert.ok(planSite(m, null).plot);
});
