import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { handleMessage, TOOLS } from "./mcp.mjs";
import { propose } from "./layout.mjs";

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
