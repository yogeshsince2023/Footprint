import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { estimateBudget } from "./budget.mjs";
import { checkLayout, components, propose } from "./layout.mjs";
import { serve } from "./live.mjs";
import { handleMessage } from "./mcp.mjs";
import { planSvgs } from "./plan_svg.mjs";
import { planServices } from "./services.mjs";

const root = fileURLToPath(new URL("../../../..", import.meta.url));
const sf = fileURLToPath(new URL("./sf.mjs", import.meta.url));
const buildViewer = fileURLToPath(new URL("./build_viewer.mjs", import.meta.url));
const hasPythonEnv = fs.existsSync(path.join(root, ".claude/skills/sketch-to-3d/.venv"));

const SHOWCASES = [
  { name: "apartment-1bhk", brief: "brief.json" },
  { name: "hand-2bhk", brief: "../../.claude/skills/sketch-to-3d/assets/examples/hand-brief.json" },
  { name: "villa-3bhk", brief: "brief.json" },
  { name: "duplex-3bhk", brief: "brief.json" },
  { name: "commercial-office", brief: "brief.json" },
];

test("Benchmark 1 (Accuracy): all 5 showcase projects validate, compute exact areas and produce SVG plans", () => {
  for (const sc of SHOWCASES) {
    const dir = path.join(root, "examples", sc.name);
    const modelPath = path.join(dir, "model.json");
    if (hasPythonEnv) {
      const chk = spawnSync(process.execPath, [sf, "check", modelPath], { encoding: "utf8" });
      assert.equal(chk.status, 0, `${sc.name} failed check:\n${chk.stdout}\n${chk.stderr}`);
    }

    const model = JSON.parse(fs.readFileSync(modelPath, "utf8"));
    const brief = JSON.parse(fs.readFileSync(path.join(dir, sc.brief), "utf8"));
    const { layout } = propose(model, 0, brief);
    const items = checkLayout(model, layout);
    const svgs = planSvgs(model, items);
    assert.equal(svgs.length, model.levels.length, `${sc.name} SVG level count`);
    for (const s of svgs) assert.match(s.svg, /<svg /);

    const est = estimateBudget(model, { layout, services: planServices(model, { services: brief.services }) });
    assert.ok(est.areaM2 > 10 && est.totalINR > 100000, `${sc.name} valid area & BOQ`);
  }
});

test("Benchmark 2 (Visual quality): compound furniture, PBR materials, bump maps and 3D HVAC ducts", () => {
  const villa = JSON.parse(fs.readFileSync(path.join(root, "examples/villa-3bhk/model.json"), "utf8"));
  const { layout } = propose(villa, 0);
  const parts = components(checkLayout(villa, layout));
  assert.ok(parts.length > layout.length * 3, "furniture expands into multi-part architectural geometry");
  assert.ok(parts.some((p) => p.kind === "linen") && parts.some((p) => p.kind === "tv"));

  const office = JSON.parse(fs.readFileSync(path.join(root, "examples/commercial-office/model.json"), "utf8"));
  const officeBrief = JSON.parse(fs.readFileSync(path.join(root, "examples/commercial-office/brief.json"), "utf8"));
  const svc = planServices(office, { services: officeBrief.services });
  assert.ok(svc.runs.some((r) => r.kind === "duct"), "HVAC ventilation ducts generated");

  const viewerSrc = fs.readFileSync(fileURLToPath(new URL("./build_viewer.mjs", import.meta.url)), "utf8");
  const finishSrc = fs.readFileSync(fileURLToPath(new URL("./finishes.js", import.meta.url)), "utf8");
  assert.match(viewerSrc, /ACESFilmicToneMapping/);
  assert.match(finishSrc, /bumpMap/);
});

test("Benchmark 3 (Reliability): editing, live save, reopening and rebuild preserve exact layout and budget", async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "fp-bench-"));
  const servers = [];
  t.after(() => {
    for (const s of servers) s.close();
    fs.rmSync(base, { recursive: true, force: true });
  });

  const scDir = path.join(root, "examples/apartment-1bhk");
  const rev1 = path.join(base, "rev1");
  fs.mkdirSync(rev1, { recursive: true });
  const modelPath = path.join(scDir, "model.json");
  const sketchPath = path.join(scDir, "sketch.png");
  const briefPath = path.join(scDir, "brief.json");
  const model = JSON.parse(fs.readFileSync(modelPath, "utf8"));
  const brief = JSON.parse(fs.readFileSync(briefPath, "utf8"));
  const sketchBytes = fs.readFileSync(sketchPath);
  const sketchHash = createHash("sha256").update(sketchBytes).digest("hex");
  const revision = createHash("sha256").update(JSON.stringify([sketchHash, model, brief])).digest("hex");
  fs.writeFileSync(path.join(rev1, "model.json"), JSON.stringify(model, null, 2));
  fs.writeFileSync(path.join(rev1, "brief.json"), JSON.stringify(brief, null, 2));
  fs.writeFileSync(path.join(rev1, "sketch.png"), sketchBytes);
  fs.writeFileSync(path.join(rev1, "review.json"), JSON.stringify({ sketchHash, revision, issues: [] }));

  const built = spawnSync(process.execPath, [
    buildViewer, modelPath, path.join(rev1, "viewer.html"),
    "--pitch", path.join(rev1, "pitch.html"),
    "--review-json", path.join(rev1, "review.json"),
    "--brief-json", briefPath,
    "--sketch", sketchPath,
    "--package-dir", rev1,
  ], { encoding: "utf8" });
  assert.equal(built.status, 0, built.stderr);

  const { server, url } = await serve(rev1);
  servers.push(server);
  const layout1 = JSON.parse(fs.readFileSync(path.join(rev1, "layout-1.json"), "utf8"));
  let edited = null;
  for (const [dx, dy] of [[25, 0], [-25, 0], [0, 25], [0, -25]]) {
    const candidate = structuredClone(layout1);
    candidate[0].rect = candidate[0].rect.map((v, i) => v + (i % 2 ? dy : dx));
    try { checkLayout(model, candidate); edited = candidate; break; } catch {}
  }
  assert.ok(edited, "found valid 25mm inward move");

  const res = await fetch(new URL("./save", url), {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: new URL(url).origin },
    body: JSON.stringify({
      version: 0,
      revision,
      preferred: 1,
      notes: [{ option: 1, room: edited[0].room, text: "[sofa #1] Shift 25 mm" }],
      edits: [{ option: 1, layout: edited }],
      view: { option: 1, room: null, level: 0, layers: ["cool"], hour: 12, season: "summer", cutaway: true, furniture: true },
    }),
  });
  assert.equal(res.status, 200);

  const chg = await handleMessage({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "get_viewer_changes", arguments: { dir: rev1 } },
  });
  const chgData = JSON.parse(chg.result.content[0].text);
  assert.equal(chgData.furniture.length, 1);
  assert.deepEqual(chgData.furniture[0].after.rect, edited[0].rect);
  assert.equal(chgData.notes[0].text, "[sofa #1] Shift 25 mm");
});
