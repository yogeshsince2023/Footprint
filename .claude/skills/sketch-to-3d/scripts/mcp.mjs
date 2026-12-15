#!/usr/bin/env node
// Footprint MCP stdio server (JSON-RPC 2.0 over newline-delimited stdio).
// Gives Claude Code, Codex, Antigravity, Cursor and Windsurf direct access to CAD, BIM, Blender & BOQ workflows.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { budgetCsv, estimateBudget } from "./budget.mjs";
import { buildCadPackage } from "./cad.mjs";
import { checkLayout } from "./layout.mjs";
import { planServices } from "./services.mjs";

const cliPath = fileURLToPath(new URL("./sf.mjs", import.meta.url));
const readJson = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const writeJson = (p, d) => fs.writeFileSync(p, JSON.stringify(d, null, 2));

function resolveDir(dir) {
  if (!dir || typeof dir !== "string") throw Error("Provide a project directory.");
  const abs = path.resolve(dir);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) throw Error("Directory not found: " + dir);
  return fs.realpathSync(abs);
}

function runSf(...args) {
  const r = spawnSync(process.execPath, [cliPath, ...args], { encoding: "utf8" });
  if (r.error) throw r.error;
  if (r.status !== 0) throw Error((r.stderr || r.stdout || "Command failed").trim());
  return (r.stdout || "").trim();
}

function findSketch(dir, review) {
  for (const name of fs.readdirSync(dir)) {
    if (/^sketch\.(png|jpe?g)$/i.test(name)) return path.join(dir, name);
  }
  if (review?.sketchPath && fs.existsSync(review.sketchPath)) return review.sketchPath;
  return null;
}

export const TOOLS = [
  {
    name: "get_project",
    description: "Inspect a Footprint CAD project folder: rooms, walls, openings, options, services, budget and review status.",
    inputSchema: {
      type: "object",
      properties: { dir: { type: "string", description: "Path to the project directory" } },
      required: ["dir"],
    },
  },
  {
    name: "check_design",
    description: "Run HouseModel schema/rule checks, optional Vastu evaluation and MEP service clash warnings.",
    inputSchema: {
      type: "object",
      properties: {
        dir: { type: "string" },
        vastu: { type: "boolean" },
        strict: { type: "boolean" },
        entrance: { type: "string", enum: ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] },
        services: { type: "boolean", description: "Include conceptual electrical, plumbing and HVAC clash checks" },
      },
      required: ["dir"],
    },
  },
  {
    name: "move_furniture",
    description: "Move or rotate a furniture piece in a design option with collision & doorway clearance validation.",
    inputSchema: {
      type: "object",
      properties: {
        dir: { type: "string" },
        option: { type: "integer", minimum: 1, description: "1-based option index" },
        index: { type: "integer", minimum: 0, description: "0-based furniture item index" },
        rect: { type: "array", items: { type: "number" }, minItems: 4, maxItems: 4 },
        dxMm: { type: "number" },
        dyMm: { type: "number" },
        side: { type: "string", enum: ["N", "S", "E", "W"] },
      },
      required: ["dir", "option", "index"],
    },
  },
  {
    name: "update_room",
    description: "Rename or change the room type of an unlocked room in model.json and revalidate.",
    inputSchema: {
      type: "object",
      properties: {
        dir: { type: "string" },
        roomId: { type: "string" },
        name: { type: "string" },
        type: { type: "string" },
      },
      required: ["dir", "roomId"],
    },
  },
  {
    name: "edit_opening",
    description: "Add, update or remove a door or window on an existing wall in model.json and revalidate.",
    inputSchema: {
      type: "object",
      properties: {
        dir: { type: "string" },
        action: { type: "string", enum: ["add", "update", "remove"] },
        openingId: { type: "string" },
        wallId: { type: "string" },
        kind: { type: "string", enum: ["door", "window", "ventilator", "opening", "french_door", "sliding_door"] },
        offset: { type: "number" },
        width: { type: "number" },
        height: { type: "number" },
        sill: { type: "number" },
      },
      required: ["dir", "action"],
    },
  },
  {
    name: "edit_wall",
    description: "Add, move/resize or remove a wall on a level in model.json and revalidate.",
    inputSchema: {
      type: "object",
      properties: {
        dir: { type: "string" },
        action: { type: "string", enum: ["add", "update", "remove"] },
        wallId: { type: "string" },
        level: { type: "string" },
        start: { type: "array", items: { type: "number" }, minItems: 2, maxItems: 2 },
        end: { type: "array", items: { type: "number" }, minItems: 2, maxItems: 2 },
        thickness: { type: "number" },
        kind: { type: "string", enum: ["exterior", "interior", "partition", "parapet", "compound"] },
      },
      required: ["dir", "action"],
    },
  },
  {
    name: "estimate_budget",
    description: "Compute itemized Indian-market BOQ and cost estimate (INR) for a design option and tier.",
    inputSchema: {
      type: "object",
      properties: {
        dir: { type: "string" },
        option: { type: "integer", minimum: 1 },
        tier: { type: "string", enum: ["economy", "standard", "premium"] },
      },
      required: ["dir"],
    },
  },
  {
    name: "sync_cad",
    description: "Regenerate CAD (.dxf), BIM (.ifc), 3D (.glb, .obj), PDF sheets, SVGs and BOQ (.xlsx) into a fresh revision folder.",
    inputSchema: {
      type: "object",
      properties: {
        dir: { type: "string", description: "Source project directory with model.json and brief.json" },
        outDir: { type: "string", description: "Optional new output folder path" },
        option: { type: "integer", minimum: 1 },
        services: { type: "boolean", description: "Generate conceptual electrical, plumbing & HVAC layouts" },
      },
      required: ["dir"],
    },
  },
  {
    name: "export_drawings",
    description: "Export AutoCAD DXF, IFC4 BIM, Wavefront OBJ, A3 PDF sheets and boq.xlsx for a specific option.",
    inputSchema: {
      type: "object",
      properties: {
        dir: { type: "string" },
        outDir: { type: "string" },
        option: { type: "integer", minimum: 1 },
        imagesDir: { type: "string" },
      },
      required: ["dir", "outDir"],
    },
  },
];

export async function callTool(name, args = {}) {
  if (name === "get_project") {
    const dir = resolveDir(args.dir);
    const model = readJson(path.join(dir, "model.json"));
    const brief = fs.existsSync(path.join(dir, "brief.json")) ? readJson(path.join(dir, "brief.json")) : {};
    const review = fs.existsSync(path.join(dir, "review.json")) ? readJson(path.join(dir, "review.json")) : null;
    const budget = fs.existsSync(path.join(dir, "budget.json")) ? readJson(path.join(dir, "budget.json")) : null;
    const services = fs.existsSync(path.join(dir, "services.json")) ? readJson(path.join(dir, "services.json")) : null;
    return {
      dir,
      title: brief.title ?? model.id,
      levels: model.levels.map((l) => ({ id: l.id, name: l.name, elevation: l.elevation })),
      rooms: model.rooms.map((r) => ({ id: r.id, name: r.name, type: r.type, level: r.level, locked: !!r.locked })),
      openingsCount: model.openings.length,
      wallsCount: model.walls.length,
      optionsCount: brief.designs?.length ?? 3,
      reviewIssues: review?.issues ?? [],
      servicesSummary: services ? { electrical: services.electrical, water: services.water, clashes: services.clashes ?? [], notes: services.notes } : null,
      budgetSummary: budget ? { tier: budget.tier, totalINR: budget.totalINR, formattedTotal: budget.formattedTotal } : null,
    };
  }

  if (name === "check_design") {
    const dir = resolveDir(args.dir);
    const modelPath = path.join(dir, "model.json");
    const model = readJson(modelPath);
    const brief = fs.existsSync(path.join(dir, "brief.json")) ? readJson(path.join(dir, "brief.json")) : {};
    const rulesOutput = runSf("check", modelPath);
    let vastuReport = null;
    if (args.vastu) {
      const vArgs = ["check", modelPath, "--vastu", "--json"];
      if (args.strict) vArgs.push("--strict");
      if (args.entrance) vArgs.push("--entrance", args.entrance);
      vastuReport = JSON.parse(runSf(...vArgs));
    }
    const wantsServices = Boolean(args.services || brief.services || fs.existsSync(path.join(dir, "services.json")));
    const services = wantsServices
      ? planServices(model, { vastu: vastuReport, services: typeof brief.services === "object" ? brief.services : undefined })
      : null;
    return {
      rulesOutput,
      vastu: vastuReport,
      clashes: services?.clashes ?? [],
      serviceNotes: services?.notes ?? [],
      serviceTips: services?.tips ?? [],
    };
  }

  if (name === "move_furniture") {
    const dir = resolveDir(args.dir);
    const model = readJson(path.join(dir, "model.json"));
    const briefPath = path.join(dir, "brief.json");
    const brief = fs.existsSync(briefPath) ? readJson(briefPath) : {};
    const opt = Number(args.option);
    const layoutPath = path.join(dir, `layout-${opt}.json`);
    if (!fs.existsSync(layoutPath)) throw Error(`Option ${opt} layout not found.`);
    const layout = readJson(layoutPath);
    const piece = layout[args.index];
    if (!piece) throw Error(`Furniture index ${args.index} out of range.`);
    const next = structuredClone(layout);
    const target = next[args.index];
    if (Array.isArray(args.rect)) target.rect = args.rect.map(Number);
    else if (args.dxMm != null || args.dyMm != null) {
      const dx = Number(args.dxMm ?? 0), dy = Number(args.dyMm ?? 0);
      target.rect = target.rect.map((v, i) => v + (i % 2 ? dy : dx));
    }
    if (args.side) target.side = args.side;
    checkLayout(model, next);
    writeJson(layoutPath, next);
    if (Array.isArray(brief.designs) && brief.designs[opt - 1]) {
      brief.designs[opt - 1].layout = next;
      delete brief.retainedLayout;
      writeJson(briefPath, brief);
    } else {
      brief.retainedLayout = next;
      writeJson(briefPath, brief);
    }
    const services = fs.existsSync(path.join(dir, "services.json"))
      ? readJson(path.join(dir, "services.json"))
      : brief.services
        ? planServices(model, { services: typeof brief.services === "object" ? brief.services : undefined })
        : null;
    const est = estimateBudget(model, { layout: next, services, tier: brief.budget?.tier ?? "standard", rates: brief.budget?.rates ?? {} });
    return { option: opt, moved: target, layoutCount: next.length, budgetTotal: est.formattedTotal };
  }

  if (name === "update_room") {
    const dir = resolveDir(args.dir);
    const modelPath = path.join(dir, "model.json");
    const raw = fs.readFileSync(modelPath, "utf8");
    const model = JSON.parse(raw);
    const room = model.rooms.find((r) => r.id === args.roomId);
    if (!room) throw Error("Room not found: " + args.roomId);
    if (room.locked) throw Error("Room is locked by the user: " + args.roomId);
    if (args.name) room.name = args.name;
    if (args.type) room.type = args.type;
    room.source = "user";
    writeJson(modelPath, model);
    try {
      const rulesOutput = runSf("check", modelPath);
      return { room, rulesOutput };
    } catch (e) {
      fs.writeFileSync(modelPath, raw);
      throw e;
    }
  }

  if (name === "edit_opening") {
    const dir = resolveDir(args.dir);
    const modelPath = path.join(dir, "model.json");
    const raw = fs.readFileSync(modelPath, "utf8");
    const model = JSON.parse(raw);
    if (args.action === "remove") {
      const idx = model.openings.findIndex((o) => o.id === args.openingId);
      if (idx < 0) throw Error("Opening not found: " + args.openingId);
      model.openings.splice(idx, 1);
    } else if (args.action === "add") {
      if (!args.wallId || !model.walls.some((w) => w.id === args.wallId)) throw Error("Valid wallId required.");
      const id = args.openingId || "o_" + (model.openings.length + 1 + "_" + Date.now().toString(36).slice(-3));
      const kind = args.kind || "door";
      model.openings.push({
        id,
        wall: args.wallId,
        kind,
        offset: Number(args.offset ?? 300),
        offsetMode: "absolute",
        width: Number(args.width ?? (kind === "window" ? 1200 : 900)),
        height: Number(args.height ?? (kind === "window" ? 1200 : 2100)),
        sill: Number(args.sill ?? (kind === "window" ? 900 : 0)),
        source: "user",
      });
    } else if (args.action === "update") {
      const op = model.openings.find((o) => o.id === args.openingId);
      if (!op) throw Error("Opening not found: " + args.openingId);
      if (args.kind) op.kind = args.kind;
      if (args.offset != null) { op.offset = Number(args.offset); op.offsetMode = "absolute"; }
      if (args.width != null) op.width = Number(args.width);
      if (args.height != null) op.height = Number(args.height);
      if (args.sill != null) op.sill = Number(args.sill);
      op.source = "user";
    }
    writeJson(modelPath, model);
    try {
      const rulesOutput = runSf("check", modelPath);
      return { openingsCount: model.openings.length, rulesOutput };
    } catch (e) {
      fs.writeFileSync(modelPath, raw);
      throw e;
    }
  }

  if (name === "edit_wall") {
    const dir = resolveDir(args.dir);
    const modelPath = path.join(dir, "model.json");
    const raw = fs.readFileSync(modelPath, "utf8");
    const model = JSON.parse(raw);
    if (args.action === "remove") {
      const idx = model.walls.findIndex((w) => w.id === args.wallId);
      if (idx < 0) throw Error("Wall not found: " + args.wallId);
      model.walls.splice(idx, 1);
      model.openings = model.openings.filter((o) => o.wall !== args.wallId);
    } else if (args.action === "add") {
      const level = args.level || model.levels[0]?.id;
      if (!level || !model.levels.some((l) => l.id === level)) throw Error("Valid level required.");
      if (!Array.isArray(args.start) || !Array.isArray(args.end)) throw Error("start and end [x, y] required.");
      const id = args.wallId || "w_" + (model.walls.length + 1 + "_" + Date.now().toString(36).slice(-3));
      model.walls.push({
        id,
        level,
        start: args.start.map(Number),
        end: args.end.map(Number),
        thickness: Number(args.thickness ?? 115),
        kind: args.kind || "interior",
        source: "user",
      });
    } else if (args.action === "update") {
      const wall = model.walls.find((w) => w.id === args.wallId);
      if (!wall) throw Error("Wall not found: " + args.wallId);
      if (Array.isArray(args.start)) wall.start = args.start.map(Number);
      if (Array.isArray(args.end)) wall.end = args.end.map(Number);
      if (args.thickness != null) wall.thickness = Number(args.thickness);
      if (args.kind) wall.kind = args.kind;
      wall.source = "user";
    }
    writeJson(modelPath, model);
    try {
      const rulesOutput = runSf("check", modelPath);
      return { wallsCount: model.walls.length, rulesOutput };
    } catch (e) {
      fs.writeFileSync(modelPath, raw);
      throw e;
    }
  }

  if (name === "estimate_budget") {
    const dir = resolveDir(args.dir);
    const model = readJson(path.join(dir, "model.json"));
    const brief = fs.existsSync(path.join(dir, "brief.json")) ? readJson(path.join(dir, "brief.json")) : {};
    const opt = Number(args.option ?? 1);
    const layoutPath = path.join(dir, `layout-${opt}.json`);
    const layout = fs.existsSync(layoutPath) ? readJson(layoutPath) : [];
    const services = fs.existsSync(path.join(dir, "services.json"))
      ? readJson(path.join(dir, "services.json"))
      : brief.services
        ? planServices(model, { services: typeof brief.services === "object" ? brief.services : undefined })
        : null;
    const est = estimateBudget(model, {
      layout,
      services,
      tier: args.tier ?? brief.budget?.tier ?? "standard",
      rates: brief.budget?.rates ?? {},
    });
    return { ...est, csvPreviewLines: budgetCsv(est).split("\n").slice(0, 8) };
  }

  if (name === "sync_cad" || name === "sync_presentation") {
    const dir = resolveDir(args.dir);
    const review = fs.existsSync(path.join(dir, "review.json")) ? readJson(path.join(dir, "review.json")) : null;
    const sketch = findSketch(dir, review);
    const outDir = args.outDir ? path.resolve(args.outDir) : path.join(path.dirname(dir), `${path.basename(dir)}-rev-${Date.now()}`);
    const modelPath = path.join(dir, "model.json");
    const briefPath = path.join(dir, "brief.json");
    const cmdArgs = [modelPath, outDir, "--option", String(args.option ?? 1)];
    if (fs.existsSync(briefPath)) cmdArgs.push("--brief-json", briefPath);
    if (sketch) cmdArgs.push("--sketch", sketch);
    if (fs.existsSync(path.join(dir, "vastu.json"))) cmdArgs.push("--vastu-json", path.join(dir, "vastu.json"));
    if (args.services || fs.existsSync(path.join(dir, "services.json"))) cmdArgs.push("--services");
    if (args.noExport) cmdArgs.push("--no-export");
    return await buildCadPackage(cmdArgs);
  }

  if (name === "export_drawings") {
    const dir = resolveDir(args.dir);
    const outDir = path.resolve(args.outDir);
    const exArgs = ["export", dir, outDir, "--option", String(args.option ?? 1)];
    if (args.imagesDir) exArgs.push("--images", path.resolve(args.imagesDir));
    const output = runSf(...exArgs);
    return { outDir, output };
  }

  throw Error("Unknown tool: " + name);
}

export async function handleMessage(msg) {
  if (!msg || typeof msg !== "object") return null;
  const { id, method, params } = msg;
  if (id === undefined) return null;
  try {
    if (method === "initialize") {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "footprint", version: "0.1.0" },
        },
      };
    }
    if (method === "ping") return { jsonrpc: "2.0", id, result: {} };
    if (method === "tools/list") return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
    if (method === "tools/call") {
      const result = await callTool(params?.name, params?.arguments);
      return {
        jsonrpc: "2.0",
        id,
        result: { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] },
      };
    }
    return { jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found: " + method } };
  } catch (err) {
    if (method === "tools/call") {
      return {
        jsonrpc: "2.0",
        id,
        result: { isError: true, content: [{ type: "text", text: err.message }] },
      };
    }
    return { jsonrpc: "2.0", id, error: { code: -32603, message: err.message } };
  }
}

export function serveStdio() {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg;
    try { msg = JSON.parse(trimmed); } catch { return; }
    const res = await handleMessage(msg);
    if (res) process.stdout.write(JSON.stringify(res) + "\n");
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  serveStdio();
}
