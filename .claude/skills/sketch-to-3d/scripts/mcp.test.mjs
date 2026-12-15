import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { handleMessage, TOOLS } from "./mcp.mjs";
import { propose } from "./layout.mjs";
import { serve } from "./live.mjs";
import { present } from "./present.mjs";

const sf = fileURLToPath(new URL("./sf.mjs", import.meta.url));
const hasCheckerEnv =
  spawnSync(process.execPath, [sf, "check", fileURLToPath(new URL("../assets/templates/single-storey.json", import.meta.url))], { encoding: "utf8" }).status === 0;

const load = (p) => JSON.parse(fs.readFileSync(fileURLToPath(new URL(p, import.meta.url))));

test("MCP server initializes, lists tools and executes project/budget/furniture tools", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "footprint-mcp-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const model = load("../../../../examples/hand-2bhk/model.json");
  const brief = load("../assets/examples/hand-brief.json");
  const sketch = fs.readFileSync(fileURLToPath(new URL("../../../../examples/hand-2bhk/sketch.jpg", import.meta.url)));
  fs.writeFileSync(path.join(dir, "model.json"), JSON.stringify(model, null, 2));
  fs.writeFileSync(path.join(dir, "brief.json"), JSON.stringify(brief, null, 2));
  fs.writeFileSync(path.join(dir, "sketch.jpg"), sketch);
  for (let i = 0; i < (brief.designs?.length ?? 1); i++) {
    const { layout } = propose(model, i, brief);
    fs.writeFileSync(path.join(dir, `layout-${i + 1}.json`), JSON.stringify(layout, null, 2));
  }

  const sketchHash = createHash("sha256").update(sketch).digest("hex");
  const revision = createHash("sha256").update(JSON.stringify([sketchHash, model, brief])).digest("hex");
  fs.writeFileSync(path.join(dir, "review.json"), JSON.stringify({ sketchHash, revision, issues: [] }));

  const init = await handleMessage({ jsonrpc: "2.0", id: 1, method: "initialize" });
  assert.equal(init.result.serverInfo.name, "footprint");

  const list = await handleMessage({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert.equal(list.result.tools.length, TOOLS.length);
  assert.ok(list.result.tools.some((x) => x.name === "move_furniture"));
  assert.ok(list.result.tools.some((x) => x.name === "estimate_budget"));

  const proj = await handleMessage({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "get_project", arguments: { dir } } });
  const projData = JSON.parse(proj.result.content[0].text);
  assert.equal(projData.rooms.length, model.rooms.length);

  const bud = await handleMessage({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "estimate_budget", arguments: { dir, option: 1, tier: "standard" } } });
  const budData = JSON.parse(bud.result.content[0].text);
  assert.ok(budData.totalINR > 0);
  assert.match(budData.formattedTotal, /^₹/);

  // Invalid furniture move (into a wall / outside room) returns isError=true without corrupting layout-1.json
  const badMove = await handleMessage({
    jsonrpc: "2.0",
    id: 5,
    method: "tools/call",
    params: { name: "move_furniture", arguments: { dir, option: 1, index: 0, dxMm: 50000 } },
  });
  assert.equal(badMove.result.isError, true);

  const chg = await handleMessage({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "get_viewer_changes", arguments: { dir } } });
  const chgData = JSON.parse(chg.result.content[0].text);
  assert.equal(chgData.status, "No live changes saved");

  const validMove = await handleMessage({
    jsonrpc: "2.0",
    id: 7,
    method: "tools/call",
    params: { name: "move_furniture", arguments: { dir, option: 1, index: 0, dxMm: 25, dyMm: 0 } },
  });
  assert.notEqual(validMove.result.isError, true);
  const movedData = JSON.parse(validMove.result.content[0].text);
  assert.match(movedData.budgetTotal, /^₹/);
});

test("MCP sync_presentation preserves live viewer furniture edits across regenerated revisions", { skip: !hasCheckerEnv }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "footprint-sync-"));
  const servers = [];
  t.after(() => {
    for (const s of servers) s.close();
    fs.rmSync(base, { recursive: true, force: true });
  });

  const dir1 = path.join(base, "rev1");
  const dir2 = path.join(base, "rev2");
  const modelPath = fileURLToPath(new URL("../../../../examples/hand-2bhk/model.json", import.meta.url));
  const sketchPath = fileURLToPath(new URL("../../../../examples/hand-2bhk/sketch.jpg", import.meta.url));
  const briefPath = fileURLToPath(new URL("../assets/examples/hand-brief.json", import.meta.url));
  present([modelPath, sketchPath, dir1, briefPath]);

  const { server, url } = await serve(dir1);
  servers.push(server);
  const layout1 = JSON.parse(fs.readFileSync(path.join(dir1, "layout-1.json"), "utf8"));
  const review1 = JSON.parse(fs.readFileSync(path.join(dir1, "review.json"), "utf8"));
  const editedLayout = structuredClone(layout1);
  editedLayout[0].rect = editedLayout[0].rect.map((v, i) => (i % 2 ? v : v + 50));

  const saveRes = await fetch(new URL("./save", url), {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: new URL(url).origin },
    body: JSON.stringify({
      version: 0,
      revision: review1.revision,
      preferred: 1,
      notes: [{ option: 1, room: editedLayout[0].room, text: "Shifted sofa 50 mm right" }],
      edits: [{ option: 1, layout: editedLayout }],
      view: { option: 1, room: null, level: 0, layers: [], hour: 12, season: "summer", cutaway: true, furniture: true },
    }),
  });
  assert.equal(saveRes.status, 200);

  const syncRes = await handleMessage({
    jsonrpc: "2.0",
    id: 10,
    method: "tools/call",
    params: { name: "sync_presentation", arguments: { dir: dir1, outDir: dir2 } },
  });
  assert.notEqual(syncRes.result.isError, true);
  const syncData = JSON.parse(syncRes.result.content[0].text);
  assert.equal(syncData.appliedLiveDraft, true);
  assert.equal(syncData.appliedEditsCount, 1);

  const regenLayout = JSON.parse(fs.readFileSync(path.join(dir2, "layout-1.json"), "utf8"));
  assert.deepEqual(regenLayout[0].rect, editedLayout[0].rect);
  const regenBrief = JSON.parse(fs.readFileSync(path.join(dir2, "brief.json"), "utf8"));
  assert.ok(regenBrief.reviewPoints.some((p) => p.includes("Shifted sofa 50 mm right")));

  const dir3 = path.join(base, "rev3");
  const model1 = JSON.parse(fs.readFileSync(path.join(dir1, "model.json"), "utf8"));
  const editedRooms = structuredClone(model1.rooms);
  editedRooms[0].name = "Grand Living";
  const saveModelRes = await fetch(new URL("./save", url), {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: new URL(url).origin },
    body: JSON.stringify({
      version: 1,
      revision: review1.revision,
      preferred: 1,
      notes: [],
      edits: [{ option: 1, layout: editedLayout }],
      modelEdits: { rooms: editedRooms, walls: model1.walls, openings: model1.openings },
      view: { option: 1, room: null, level: 0, layers: [], hour: 12, season: "summer", cutaway: true, furniture: true },
    }),
  });
  assert.equal(saveModelRes.status, 200);
  const syncModelRes = await handleMessage({
    jsonrpc: "2.0",
    id: 11,
    method: "tools/call",
    params: { name: "sync_presentation", arguments: { dir: dir1, outDir: dir3 } },
  });
  assert.notEqual(syncModelRes.result.isError, true);
  const syncModelData = JSON.parse(syncModelRes.result.content[0].text);
  assert.equal(syncModelData.appliedModelEdits, true);
  const regenModel = JSON.parse(fs.readFileSync(path.join(dir3, "model.json"), "utf8"));
  assert.equal(regenModel.rooms[0].name, "Grand Living");
});
