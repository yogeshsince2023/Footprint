import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { propose } from "./layout.mjs";
import { commercialKind, reviewCapacity } from "./office_layout.mjs";

test("all generated sample options meet staffing and meeting requirements", () => {
  const m = load("commercial-office");
  const brief = JSON.parse(fs.readFileSync(new URL("../../../../examples/commercial-office/brief.json", import.meta.url)));
  for (let i=0; i<3; i++) {
    const {layout} = propose(m, i, brief);
    const report = reviewCapacity(m,layout,brief);
    assert.deepEqual(report.actual, {staff:8,meeting:6});
    assert.deepEqual(report.issues, []);
    assert.equal(count(layout,"r_studio","desk"),count(layout,"r_studio","chair"));
    assert.equal(count(layout,"r_rec","sofa"),1);
  }
});

test("report unmet capacity and retained desks without a chair", () => {
  const m = load("commercial-office");
  const brief = {workstations:50,conferenceSeats:30};
  const {layout} = propose(m,0,brief);
  assert.equal(count(layout,"r_studio","desk"),count(layout,"r_studio","chair"));
  const report = reviewCapacity(m,layout.filter(i => i.room!=="r_studio" || i.kind!=="chair"),brief);
  assert.equal(report.actual.staff,0);
  assert.match(report.issues.join(" "),/without a nearby chair/);
  assert.match(report.issues.join(" "),/of 50 requested/);
  assert.match(report.issues.join(" "),/of 30 requested/);
});

const load = (n) => JSON.parse(fs.readFileSync(new URL(`../../../../examples/${n}/model.json`, import.meta.url), "utf8"));
const count = (layout, room, kind) => layout.filter((i) => i.room === room && i.kind === kind).length;

test("office: workspace gets several desks, conference gets a table and chairs, cabin a desk and visitors", () => {
  const m = load("commercial-office"), { layout } = propose(m, 0, {});
  assert.ok(count(layout, "r_studio", "desk") >= 4, "open workspace desks");
  assert.equal(count(layout, "r_conf", "table"), 1);
  assert.ok(count(layout, "r_conf", "chair") >= 4, "conference chairs");
  assert.equal(count(layout, "r_dir", "desk"), 1);
  assert.ok(count(layout, "r_dir", "chair") >= 2, "cabin chairs");
  assert.ok(count(layout, "r_rec", "counter") >= 1, "reception counter");
});

test("homes are untouched: a Guest Room stays a bedroom, a home study stays a study", () => {
  const home = load("villa-3bhk");
  for (const r of home.rooms) assert.equal(commercialKind(r, home), null, r.name);
  assert.equal(commercialKind({ name: "Guest Room", type: "bedroom" }, home), null);
});

import { fitFurniture } from "./layout.mjs";
test("fitFurniture keeps what fits and names why a piece was dropped", () => {
  const m = JSON.parse(fs.readFileSync(new URL("../../../../examples/commercial-office/model.json", import.meta.url), "utf8"));
  const r = m.rooms[0], xs = r.polygon.map((p) => p[0]), ys = r.polygon.map((p) => p[1]);
  const ok = { room: r.id, kind: "chair", side: "N", rect: [Math.min(...xs) + 1500, Math.min(...ys) + 1500, Math.min(...xs) + 1950, Math.min(...ys) + 1950] };
  const out = { room: r.id, kind: "desk", side: "N", rect: [-9000, -9000, -8000, -8300] };
  const { kept, dropped } = fitFurniture(m, [ok, out]);
  assert.equal(kept.length, 1);
  assert.equal(dropped.length, 1);
  assert.match(dropped[0].reason, /outside/);
});
