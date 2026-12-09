import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { planFurniture } from "./site_plan.mjs";
import { planSvgs } from "./plan_svg.mjs";

const load = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), "utf8"));
const models = { single: load("../assets/templates/single-storey.json"), two: load("../assets/templates/two-storey.json"), hand: load("../../../../examples/hand-2bhk/model.json") };

for (const [name, m] of Object.entries(models)) {
  test(`${name}: one SVG per level with every room, door, window and dimension`, () => {
    const svgs = planSvgs(m, planFurniture(m).items);
    assert.equal(svgs.length, m.levels.length);
    for (const s of svgs) {
      assert.match(s.svg, /^<svg [^>]*viewBox="0 0 [\d.]+ [\d.]+"/);
      assert.ok(!/NaN|undefined|Infinity/.test(s.svg), "no NaN/undefined in the SVG");
      for (const r of m.rooms.filter((x) => x.level === s.level)) {
        assert.ok(s.svg.includes(`data-room="${r.id}"`), `room ${r.id} clickable`);
        assert.ok(s.svg.includes(`>${r.name.replace(/&/g, "&amp;")}</text>`), `room ${r.name} labelled`);
      }
      const walls = new Set(m.walls.filter((w) => w.level === s.level).map((w) => w.id));
      for (const o of m.openings.filter((o) => walls.has(o.wall))) assert.ok(s.svg.includes(`data-opening="${o.id}"`), `opening ${o.id} drawn`);
      assert.equal((s.svg.match(/class="dim"/g) ?? []).length, 2, "overall width and height");
      assert.ok(s.svg.includes(" m2<"), "areas shown");
    }
  });
}

test("vastu verdicts appear on room labels when given", () => {
  const m = models.hand, v = { rooms: m.rooms.map((r) => ({ room: r.id, zone: "NE", verdict: "avoid" })) };
  assert.match(planSvgs(m, [], { vastu: v })[0].svg, /Vastu NE: avoid/);
  assert.ok(!/Vastu /.test(planSvgs(m, [])[0].svg));
});
