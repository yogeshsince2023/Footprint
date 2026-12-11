import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { makeRouter, pathLength } from "./routing.mjs";
import { planServices } from "./services.mjs";

const villa = JSON.parse(fs.readFileSync(new URL("../../../../examples/villa-3bhk/model.json", import.meta.url)));

test("routes are right-angled and end exactly on their points", () => {
  const r = makeRouter(villa, villa.levels[0].id);
  const a = [8387, 3778], b = [2326, 9985], p = r.route("supply", a, b);
  assert.deepEqual(p[0], a); assert.deepEqual(p.at(-1), b);
  for (let i = 1; i < p.length; i++) assert.ok(p[i][0] === p[i - 1][0] || p[i][1] === p[i - 1][1]);
});

test("a second run of the same family joins the first instead of running alone", () => {
  const r = makeRouter(villa, villa.levels[0].id), src = [8387, 3778];
  const one = pathLength(r.route("wire", src, [1485, 11968], "t")), two = pathLength(r.route("wire", src, [1485, 10968], "t"));
  assert.ok(two < one, "branch reuses the trunk");
});

test("villa services: every run is orthogonal, drains reach a chamber, water has a riser and design notes", () => {
  const s = planServices(villa, {});
  for (const run of s.runs) for (let i = 1; i < run.path.length; i++) assert.ok(run.path[i][0] === run.path[i - 1][0] || run.path[i][1] === run.path[i - 1][1], run.kind);
  assert.ok(s.runs.some((x) => x.kind === "riser"));
  assert.ok(s.runs.some((x) => x.kind === "drain" && /chamber/.test(x.label)));
  assert.ok(s.runs.some((x) => x.kind === "wire" && x.sub === "lf") && s.runs.some((x) => x.kind === "wire" && x.sub === "sock"));
  assert.ok(s.design.length >= 4 && s.totals.supplyM > 0 && s.totals.drainM > 0);
});

test("two storeys: one stack through both floors, one riser per stack, rising main beside the stair, upper runs on the upper floor", () => {
  const duplex = JSON.parse(fs.readFileSync(new URL("../../../../examples/duplex-3bhk/model.json", import.meta.url)));
  const s = planServices(duplex, {});
  assert.ok(s.stacks.length && s.stacks.every((k) => k.levels.length === 2), "stacks run through both floors");
  assert.equal(s.runs.filter((r) => r.kind === "riser").length, s.stacks.length);
  assert.ok(s.runs.some((r) => r.sub === "rise" && r.toLevel === "L1"));
  for (const k of ["supply", "drain", "wire"]) assert.ok(s.runs.some((r) => r.kind === k && r.level === "L1"), k + " on L1");
  assert.equal(s.items.find((i) => i.kind === "tank").level, "L1", "tank on the top roof");
  assert.ok(s.items.filter((i) => i.kind === "chamber").length <= s.stacks.length);
});
