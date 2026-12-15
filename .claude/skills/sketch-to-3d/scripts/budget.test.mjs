import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { budgetCsv, estimateBudget, formatINR } from "./budget.mjs";
import { propose } from "./layout.mjs";
import { planServices } from "./services.mjs";

const load = (p) => JSON.parse(fs.readFileSync(fileURLToPath(new URL(p, import.meta.url))));
const hand = load("../../../../examples/hand-2bhk/model.json");

test("formatINR formats Indian lakh and crore grouping", () => {
  assert.equal(formatINR(85000), "₹85,000");
  assert.equal(formatINR(1005000), "₹10,05,000");
  assert.equal(formatINR(12500000), "₹1,25,00,000");
});

test("estimateBudget produces tiered INR BOQ and CSV from model, layout and services", () => {
  const { layout } = propose(hand, 0);
  const services = planServices(hand);
  const eco = estimateBudget(hand, { layout, services, tier: "economy" });
  const std = estimateBudget(hand, { layout, services, tier: "standard" });
  const prem = estimateBudget(hand, { layout, services, tier: "premium" });

  assert.equal(std.categories.length, 7);
  assert.ok(eco.totalINR < std.totalINR && std.totalINR < prem.totalINR);
  assert.ok(std.areaSqft > 500 && std.perSqftINR > 500);

  const custom = estimateBudget(hand, {
    layout,
    services,
    tier: "standard",
    rates: { paintingPerSqft: 100 },
  });
  assert.ok(custom.totalINR > std.totalINR);

  const csv = budgetCsv(std);
  assert.match(csv, /^Category,Item,Quantity,Unit,Rate \(INR\),Amount \(INR\)/);
  assert.match(csv, /"Flooring",/);
  assert.match(csv, /"Total",/);
});
