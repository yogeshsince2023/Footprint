import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildCadPackage } from "./cad.mjs";
import { checkLayout, components, propose } from "./layout.mjs";
import { siteFromBrief } from "./plot.mjs";
import { planSvgs } from "./plan_svg.mjs";
const load = (p) => JSON.parse(fs.readFileSync(fileURLToPath(new URL(p, import.meta.url))));
const hand = load("../../../../examples/hand-2bhk/model.json");
const brief = load("../assets/examples/hand-brief.json");
for (const [id, model] of Object.entries({
  hand,
  single: load("../assets/templates/single-storey.json"),
  two: load("../assets/templates/two-storey.json"),
})) {
  test(id + " proposals are reproducible and furniture fits on every level", () => {
    const before = structuredClone(model);
    const results = new Set();
    for (let i = 0; i < 3; i++) {
      const options = id === "hand" ? { ...brief, ...brief.designs[i] } : {};
      const { layout } = propose(model, i, options);
      results.add(JSON.stringify(layout));
      assert.deepEqual(layout, propose(model, i, options).layout);
      const items = checkLayout(model, layout);
      assert.ok(items.length > 0);
      const drawings = planSvgs(model, items);
      assert.equal(drawings.length, model.levels.length);
      for (const p of components(items)) {
        const ref = items[p.index];
        assert.ok(
          p.x0 >= ref.x0 - 1e-6 &&
            p.x1 <= ref.x1 + 1e-6 &&
            p.z0 >= ref.z0 - 1e-6 &&
            p.z1 <= ref.z1 + 1e-6 &&
            p.h > 0,
        );
        assert.ok(p.x1 > p.x0 && p.z1 > p.z0);
      }
    }
    assert.equal(results.size, 3);
    assert.deepEqual(before, model);
  });
}
test("an alternative must respect walls, collisions and entry clearance", () => {
  const [sofa] = propose(hand).layout;
  assert.throws(() => checkLayout(hand, [sofa, sofa]), /Overlapping/);
  assert.throws(() => checkLayout(hand, [{ ...sofa, rect: [0, 0, 1234, 2345] }]), /outside/);
  const model = structuredClone(hand);
  model.openings = [{ kind: "door", wall: "w_1", offset: 1000, width: 900 }];
  assert.throws(
    () => checkLayout(model, [{ kind: "desk", room: "r_2", rect: [900, 120, 2000, 600] }]),
    /doorway/,
  );
});
test("orientation preferences use confirmed north only", () => {
  const m = structuredClone(hand),
    b = { vastu: { alignFurniture: true } };
  assert.equal(propose(m, 0, b).layout[0].side, "N");
  m.north = { angle: 0, source: "user" };
  assert.equal(propose(m, 0, b).layout.find((f) => f.kind === "bed").side, "S");
  m.north.angle = 90;
  assert.equal(propose(m, 0, b).layout.find((f) => f.kind === "bed").side, "W");
});
test("lot features have bounded footprints in plan coordinates", () => {
  const site = {
    plot: [-5000, -3000, 14000, 12000],
    pool: [9000, 0, 13000, 6000],
    fence: [[-5000, -3000, 14000, -3000]],
    trees: [[-2000, 0, 3500, 1000]],
  };
  const result = siteFromBrief(hand, site);
  assert.equal(result.pool.z0, -6);
  assert.equal(result.trees[0].r, 1);
  assert.throws(() => siteFromBrief(hand, { ...site, driveway: [0, 0, 1500, 2000] }), /overlaps/);
  assert.throws(() => siteFromBrief(hand, { ...site, patio: [0, 10000, 1200, 14000] }), /outside/);
});
test("buildCadPackage outputs house.glb, layouts, interiors, SVGs and BOQ (with services opt-in)", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fp-cad-test-"));
  const outDir = path.join(dir, "pkg");
  const modelPath = fileURLToPath(new URL("../assets/templates/two-storey.json", import.meta.url));
  const summary = await buildCadPackage([modelPath, outDir, "--no-export"]);
  assert.equal(summary.rooms > 0, true);
  for (const name of ["house.glb", "model.json", "brief.json", "layout-1.json", "interior-1.json", "plan-1-floor-1.svg", "sun.json", "budget.json", "boq.csv"]) {
    assert.ok(fs.statSync(path.join(outDir, name)).size > 0, `missing ${name}`);
  }
  assert.equal(fs.existsSync(path.join(outDir, "services.json")), false, "services.json should be omitted unless asked");
  assert.ok(fs.statSync(path.join(outDir, "house.glb")).size > 5000, "house.glb too small");

  const svcDir = path.join(dir, "pkg-svc");
  await buildCadPackage([modelPath, svcDir, "--services", "--no-export"]);
  assert.ok(fs.statSync(path.join(svcDir, "services.json")).size > 0, "expected services.json when --services is set");
});
