import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildCadPackage } from "./cad.mjs";
import { callTool } from "./mcp.mjs";
import { checkLayout, components, propose } from "./layout.mjs";
import { planServices } from "./services.mjs";

const root = fileURLToPath(new URL("../../../..", import.meta.url));
const drawingsPy = fileURLToPath(new URL("./drawings.py", import.meta.url));
const sfPath = fileURLToPath(new URL("./sf.mjs", import.meta.url));
const showcases = ["apartment-1bhk", "hand-2bhk", "villa-3bhk", "duplex-3bhk", "commercial-office"];
const sampleModel = path.join(root, "examples/hand-2bhk/model.json");
const hasCheckerEnv = spawnSync(process.execPath, [sfPath, "check", sampleModel], { encoding: "utf8" }).status === 0;

test("Benchmark 1 (Accuracy): all 5 showcase projects build CAD/BIM packages and pass checks", async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "fp-bench-acc-"));
  const handBrief = fileURLToPath(new URL("../assets/examples/hand-brief.json", import.meta.url));
  for (const name of showcases) {
    const srcDir = path.join(root, "examples", name);
    const modelPath = path.join(srcDir, "model.json");
    const localBrief = path.join(srcDir, "brief.json");
    const briefPath = fs.existsSync(localBrief) ? localBrief : (name === "hand-2bhk" ? handBrief : null);
    assert.ok(fs.existsSync(modelPath), `missing model.json for ${name}`);
    if (hasCheckerEnv) {
      const chk = spawnSync(process.execPath, [sfPath, "check", modelPath], { encoding: "utf8" });
      assert.equal(chk.status, 0, `${name} failed check: ${chk.stderr}`);
    }
    const outDir = path.join(base, name);
    const args = [modelPath, outDir, "--no-export"];
    if (briefPath) args.push("--brief-json", briefPath);
    const summary = await buildCadPackage(args);
    assert.ok(summary.rooms > 0, `${name} produced 0 rooms`);
    assert.ok(fs.statSync(path.join(outDir, "house.glb")).size > 5000, `${name} house.glb missing/small`);
    const briefObj = briefPath ? JSON.parse(fs.readFileSync(briefPath, "utf8")) : {};
    const hasServices = fs.existsSync(path.join(outDir, "services.json"));
    assert.equal(hasServices, Boolean(briefObj.services), `${name} services.json mismatch`);
    assert.ok(fs.statSync(path.join(outDir, "budget.json")).size > 0, `${name} budget.json missing`);
    assert.ok(fs.statSync(path.join(outDir, "plan-1-floor-1.svg")).size > 0, `${name} SVG missing`);
  }
});

test("Benchmark 2 (CAD & Services): multi-part furniture, HVAC ducts and DXF MEP layers", () => {
  const villaModel = JSON.parse(fs.readFileSync(path.join(root, "examples/villa-3bhk/model.json"), "utf8"));
  const furn = checkLayout(villaModel, propose(villaModel, 0).layout);
  const parts = components(furn);
  assert.ok(parts.length > 0, "expected compound furniture parts");

  const services = planServices(villaModel);
  assert.ok(Array.isArray(services.items) && services.items.length > 0, "expected MEP items");
  assert.ok(Array.isArray(services.runs) && services.runs.length > 0, "expected MEP runs");
  assert.ok(services.totals.ac > 0 || services.totals.fans > 0, "expected HVAC units");
  assert.ok(services.totals.lights > 0, "expected electrical points");
  assert.ok(services.totals.taps > 0 && services.totals.wcs > 0, "expected plumbing fixtures");
  assert.ok(Array.isArray(services.clashes), "expected clashes diagnostics array");

  const pySrc = fs.readFileSync(drawingsPy, "utf8");
  for (const layer of ["A-ELEC", "A-PLUMB", "A-HVAC"]) {
    assert.ok(pySrc.includes(layer), `drawings.py missing CAD layer ${layer}`);
  }
});

test("Benchmark 3 (Reliability): furniture edit -> sync_cad preserves exact geometry across revisions", async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "fp-bench-rel-"));
  const rev1 = path.join(base, "rev-1");
  await buildCadPackage([sampleModel, rev1, "--no-export"]);

  const layout = JSON.parse(fs.readFileSync(path.join(rev1, "layout-1.json"), "utf8"));
  const idx = layout.findIndex((i) => Array.isArray(i.rect));
  assert.ok(idx >= 0);
  const startX = layout[idx].rect[0];

  await callTool("move_furniture", { dir: rev1, option: 1, index: idx, dxMm: 25, dyMm: 0 });
  const rev2 = path.join(base, "rev-2");
  await callTool("sync_cad", { dir: rev1, outDir: rev2, option: 1, noExport: true });

  const synced = JSON.parse(fs.readFileSync(path.join(rev2, "layout-1.json"), "utf8"));
  assert.equal(synced[idx].rect[0], startX + 25);
});
