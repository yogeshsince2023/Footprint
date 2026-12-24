import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { planServices, zoneOf } from "./services.mjs";
import { planSvgs } from "./plan_svg.mjs";
import { expandQuick } from "./quick.mjs";

const load = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), "utf8"));
const models = {
  single: load("../assets/templates/single-storey.json"),
  two: load("../assets/templates/two-storey.json"),
  hand: load("../../../../examples/hand-2bhk/model.json"),
  villa: load("../../../../examples/villa-3bhk/model.json"),
};

for (const [name, m] of Object.entries(models)) {
  test(`${name}: every room has a switchboard and light, every point is near the house`, () => {
    const s = planServices(m);
    assert.ok(!/NaN|undefined|Infinity/.test(JSON.stringify(s)), "no NaN in output");
    const xs = m.walls.flatMap((w) => [w.start[0], w.end[0]]), ys = m.walls.flatMap((w) => [w.start[1], w.end[1]]);
    for (const i of s.items) {
      assert.ok(i.x > Math.min(...xs) - 3500 && i.x < Math.max(...xs) + 3500 && i.y > Math.min(...ys) - 3500 && i.y < Math.max(...ys) + 3500, `${i.kind} ${i.label ?? ""} inside the plot area`);
    }
    for (const r of m.rooms.filter((x) => x.polygon.length && !["duct"].includes(x.type))) {
      assert.ok(s.items.some((i) => i.room === r.id && i.kind === "switchboard"), `${r.id} switchboard`);
      assert.ok(s.items.some((i) => i.room === r.id && i.kind === "light"), `${r.id} light`);
    }
    assert.deepEqual(planServices(m), s, "deterministic");
  });
}

test("bedrooms get a fan and an AC sized from area; a cooler replaces AC in a hot-dry brief", () => {
  const m = models.hand, ac = planServices(m);
  for (const r of ac.rooms.filter((x) => x.type === "bedroom")) { assert.ok(r.fans >= 1); assert.ok(r.ac && [1, 1.5, 2, 2.5, 3].includes(r.ac.tr)); }
  assert.equal(ac.circuits.filter((c) => /AC/.test(c.name)).length, ac.totals.ac, "one circuit per AC");
  const dry = planServices(m, { services: { climate: "hot-dry" } });
  assert.equal(dry.totals.ac, 0);
  assert.ok(dry.totals.coolers >= 3, "coolers in living and bedrooms");
  const fanOnly = planServices(m, { services: { cooling: "fan" } });
  assert.equal(fanOnly.totals.ac + fanOnly.totals.coolers, 0);
  assert.equal(planServices(m, { services: { cooling: "fan", ac: ["r_3"] } }).totals.ac, 1, "brief can name AC rooms");
});

test("water: tank and sump from occupants, every WC reaches a stack and an inspection chamber", () => {
  const m = models.villa, s = planServices(m, { services: { occupants: 6 } });
  assert.equal(s.water.litresPerDay, 810);
  assert.ok(s.water.overheadTank >= 405 && s.water.sump >= 810);
  const wcRooms = new Set(s.items.filter((i) => i.kind === "wc").map((i) => i.room));
  assert.equal(wcRooms.size, 2);
  for (const r of wcRooms) assert.ok(s.stacks.some((k) => k.rooms.includes(r)), `${r} has a stack`);
  assert.equal(s.items.filter((i) => i.kind === "chamber").length, s.stacks.length);
  assert.equal(s.items.filter((i) => i.kind === "tank").length, 1);
  assert.ok(planServices(m, { vastu: true }).notes.some((n) => /Vastu: overhead tank/.test(n)));
});

test("electrical: load, circuits and phase", () => {
  const s = planServices(models.villa);
  assert.ok(s.electrical.connectedW > 5000 && s.electrical.sanctionKw >= s.electrical.maxDemandKw);
  assert.equal(s.electrical.phase, s.electrical.sanctionKw > 5 ? 3 : 1);
  assert.ok(s.circuits.some((c) => /geyser/.test(c.name)));
  assert.ok(s.items.some((i) => i.kind === "db"));
  assert.equal(planServices(models.villa, { services: { phase: 1, geyser: "solar" } }).totals.geysers, 0);
});

test("compass zone uses the model north", () => {
  const m = { north: { angle: 90 } };
  assert.equal(zoneOf({ north: { angle: 0 } }, [0, 0], [0, 10]), "N");
  assert.equal(zoneOf(m, [0, 0], [10, 0]), "N");
  assert.equal(zoneOf(m, [0, 0], [0, 10]), "W");
});

test("plan SVG draws the services layer only when asked", () => {
  const m = models.villa, svc = planServices(m);
  const on = planSvgs(m, [], { services: svc })[0].svg;
  assert.match(on, /class="svc"/);
  assert.ok((on.match(/class="sym /g) ?? []).length > 50);
  assert.ok(!/NaN|undefined/.test(on));
  assert.ok(!/class="svc"/.test(planSvgs(m, [])[0].svg));
});

test("services planner returns clash diagnostics array", () => {
  const svc = planServices(models.villa);
  assert.ok(Array.isArray(svc.clashes));
  for (const cl of svc.clashes) {
    assert.ok(cl.kind && cl.message);
  }
});

test("office rooms get cassette AC markers and no ceiling fans", () => {
  const m = JSON.parse(fs.readFileSync(new URL("../../../../examples/commercial-office/model.json", import.meta.url), "utf8"));
  const r = planServices(m, { services: {} });
  assert.equal(r.totals.fans, 0);
  assert.ok(r.totals.ac >= m.rooms.filter((x) => ["office", "cabin", "conference", "reception"].includes(x.type)).length);
  assert.ok(r.rooms.every((x) => !x.ac || x.ac.cassette));
});

test("a kitchen with no outside wall ducts its exhaust out instead of crashing", () => {
  const m = expandQuick({ unit: "ft", rooms: [
    { name: "Hall", type: "living", x: 0, y: 0, w: 20, d: 10, doors: ["N"], windows: ["S"] },
    { name: "Kitchen", type: "kitchen", x: 6, y: 10, w: 8, d: 8, doors: ["S"] },
    { name: "Bed", type: "bedroom", x: 0, y: 10, w: 6, d: 8, doors: ["S"], windows: ["W"] },
    { name: "Bed 2", type: "bedroom", x: 14, y: 10, w: 6, d: 8, doors: ["S"], windows: ["E"] },
    { name: "Study", type: "study", x: 0, y: 18, w: 20, d: 4, doors: [{ side: "S", at: 1 }], windows: ["N"] },
  ] }, models.single);
  const s = planServices(m);
  assert.ok(s.items.some((i) => i.kind === "exhaust"));
});
