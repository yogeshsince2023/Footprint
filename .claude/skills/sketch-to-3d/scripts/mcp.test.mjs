import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildCadPackage } from "./cad.mjs";
import { TOOLS, callTool, handleMessage } from "./mcp.mjs";

const root = fileURLToPath(new URL("../../../..", import.meta.url));
const sfPath = fileURLToPath(new URL("./sf.mjs", import.meta.url));
const fixtureModel = path.join(root, "examples/villa-3bhk/model.json");
const fixtureBrief = path.join(root, "examples/villa-3bhk/brief.json");
const hasCheckerEnv = spawnSync(process.execPath, [sfPath, "check", fixtureModel], { encoding: "utf8" }).status === 0;

test("MCP handshake and tool catalog expose CAD workflow tools", async () => {
  const init = await handleMessage({ jsonrpc: "2.0", id: 1, method: "initialize" });
  assert.equal(init.result.serverInfo.name, "footprint");
  const list = await handleMessage({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  const names = new Set(list.result.tools.map((t) => t.name));
  assert.equal(names.size, TOOLS.length);
  for (const required of [
    "get_project",
    "check_design",
    "move_furniture",
    "update_room",
    "edit_opening",
    "edit_wall",
    "estimate_budget",
    "sync_cad",
    "export_drawings",
  ]) {
    assert.ok(names.has(required), `missing tool ${required}`);
  }
});

test("move_furniture updates layout & budget and survives sync_cad regeneration", async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "fp-mcp-"));
  const dir = path.join(base, "pkg");
  await buildCadPackage([fixtureModel, dir, "--brief-json", fixtureBrief, "--no-export"]);

  const proj = await callTool("get_project", { dir });
  assert.ok(proj.rooms.length > 0);
  assert.ok(proj.wallsCount > 0);

  const layout1 = JSON.parse(fs.readFileSync(path.join(dir, "layout-1.json"), "utf8"));
  const idx = layout1.findIndex((item) => Array.isArray(item.rect) && item.rect.length === 4);
  assert.ok(idx >= 0, "expected at least one furniture item");
  const beforeRect = [...layout1[idx].rect];

  const moved = await callTool("move_furniture", { dir, option: 1, index: idx, dxMm: 50, dyMm: 0 });
  assert.equal(moved.moved.rect[0], beforeRect[0] + 50);

  const est = await callTool("estimate_budget", { dir, option: 1, tier: "premium" });
  assert.ok(est.totalINR > 0);
  assert.match(est.csvPreviewLines[0], /Category/i);

  const revDir = path.join(base, "rev-2");
  const synced = await callTool("sync_cad", { dir, outDir: revDir, option: 1, noExport: true });
  assert.equal(synced.outDir, revDir);
  const afterSync = JSON.parse(fs.readFileSync(path.join(revDir, "layout-1.json"), "utf8"));
  assert.equal(afterSync[idx].rect[0], beforeRect[0] + 50);
  assert.ok(fs.statSync(path.join(revDir, "house.glb")).size > 5000);
});

test("edit_wall and update_room validate via sf check", { skip: !hasCheckerEnv }, async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "fp-mcp-chk-"));
  const dir = path.join(base, "pkg");
  await buildCadPackage([fixtureModel, dir, "--brief-json", fixtureBrief, "--no-export"]);

  const checkRes = await callTool("check_design", { dir, vastu: true });
  assert.ok(checkRes.rulesOutput);

  const proj = await callTool("get_project", { dir });
  const unlocked = proj.rooms.find((r) => !r.locked);
  assert.ok(unlocked, "expected unlocked room");
  const renamed = await callTool("update_room", { dir, roomId: unlocked.id, name: "Studio Study" });
  assert.equal(renamed.room.name, "Studio Study");

  const addedWall = await callTool("edit_wall", {
    dir,
    action: "add",
    start: [1000, 1000],
    end: [2500, 1000],
    kind: "partition",
  });
  assert.equal(addedWall.wallsCount, proj.wallsCount + 1);
});
