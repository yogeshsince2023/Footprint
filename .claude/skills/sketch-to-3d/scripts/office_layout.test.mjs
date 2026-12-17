import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { propose } from "./layout.mjs";
import { commercialKind } from "./office_layout.mjs";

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
