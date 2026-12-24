#!/usr/bin/env node
// One cross-platform entry point (Windows, macOS, Linux). Needs Node 18+ and Python 3.10+.
//   node sf.mjs setup [--dest <skills-dir>] [--here] [--self-test]   install the skill and its Python env
//   node sf.mjs check <model.json>                                   validate + design-rule findings
//   node sf.mjs build <model.json> <out.html> [--city X --lat N --title T]
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const win = process.platform === "win32";
const venvPy = (dir) => path.join(dir, ".venv", win ? "Scripts" : "bin", win ? "python.exe" : "python");
const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { encoding: "utf8", ...opts });
const die = (msg, code = 1) => { console.error(msg); process.exit(code); };

function pyVersion(cmd, pre = []) {
  const r = run(cmd, [...pre, "-c", "import sys;print('%d.%d' % sys.version_info[:2])"]);
  if (r.status !== 0) return null;
  const [maj, min] = r.stdout.trim().split(".").map(Number);
  return maj === 3 && min >= 10 ? { cmd, pre, ver: r.stdout.trim() } : null;
}
function findPython() {
  const candidates = [["python3", []], ["python", []], ["py", ["-3"]], ["python3.13", []], ["python3.12", []], ["python3.11", []], ["python3.10", []]];
  for (const [c, pre] of candidates) { const p = pyVersion(c, pre); if (p) return p; }
  return null;
}

function setup(args) {
  const major = Number(process.versions.node.split(".")[0]);
  if (major < 18) die(`Node ${process.versions.node} is too old. Install Node 18 or newer (https://nodejs.org).`);
  const destIdx = args.indexOf("--dest");
  const skillsDir = destIdx >= 0 ? path.resolve(args[destIdx + 1]) : path.join(os.homedir(), ".claude", "skills");
  const target = args.includes("--here") ? here : path.join(skillsDir, "sketch-to-3d");

  if (path.resolve(target) !== here) {
    fs.mkdirSync(target, { recursive: true });
    fs.cpSync(here, target, { recursive: true, filter: (s) => !s.split(path.sep).includes(".venv") && !s.includes("__pycache__") });
    console.log(`Copied skill to ${target}`);
    // Slash commands live in ~/.claude/commands (a sibling of the skills folder).
    const cmdSrc = path.join(here, "commands"), cmdDest = path.join(path.dirname(skillsDir), "commands");
    if (fs.existsSync(cmdSrc)) {
      fs.mkdirSync(cmdDest, { recursive: true });
      for (const f of fs.readdirSync(cmdSrc)) fs.copyFileSync(path.join(cmdSrc, f), path.join(cmdDest, f));
      console.log(`Installed commands: ${fs.readdirSync(cmdSrc).map((f) => "/" + f.replace(/\.md$/, "")).join(", ")}`);
    }
  }

  const py = findPython();
  const uv = run("uv", ["--version"]).status === 0;
  const venv = path.join(target, ".venv");
  if (!fs.existsSync(venvPy(target))) {
    let r;
    if (py) r = run(py.cmd, [...py.pre, "-m", "venv", venv], { stdio: "inherit" });
    else if (uv) r = run("uv", ["venv", "--python", "3.12", venv], { stdio: "inherit" });
    else die("No Python 3.10+ found.\n  macOS:   brew install python@3.12\n  Windows: winget install Python.Python.3.12\n  Linux:   sudo apt install python3 python3-venv\nThen run this again.");
    if (r.status !== 0) die("Could not create the Python environment (on Debian/Ubuntu: sudo apt install python3-venv).");
  }
  console.log(`Python: ${py ? py.ver : "via uv"}; installing pydantic and jsonschema...`);
  let r = run(venvPy(target), ["-m", "pip", "install", "--quiet", "--disable-pip-version-check", "pydantic>=2.10", "jsonschema>=4.23"], { stdio: "inherit" });
  if (r.status !== 0 && uv) r = run("uv", ["pip", "install", "--python", venvPy(target), "pydantic>=2.10", "jsonschema>=4.23"], { stdio: "inherit" });
  if (r.status !== 0) die("pip install failed. Check your internet connection and run setup again.");

  // Self-test: validate a template, then build a CAD/3D package (GLB + SVGs + BOQ) from it.
  const tmpl = path.join(target, "assets", "templates", "two-storey.json");
  const out = path.join(os.tmpdir(), `sketch-to-3d-selftest-${process.pid}`);
  const c = run(venvPy(target), [path.join(target, "scripts", "check_model.py"), tmpl], { stdio: "pipe" });
  if (c.status !== 0) die(`Self-test failed (check):\n${c.stdout}${c.stderr}`);
  const b = run(process.execPath, [path.join(target, "scripts", "sf.mjs"), "cad", tmpl, out, "--no-export"], { stdio: "pipe" });
  if (b.status !== 0 || !fs.existsSync(path.join(out, "house.glb")) || fs.statSync(path.join(out, "house.glb")).size < 5_000) die(`Self-test failed (cad):\n${b.stdout}${b.stderr}`);
  fs.rmSync(out, { recursive: true, force: true });
  console.log(`\nOK. Skill ready at ${target}\nOpen your project in an image-capable agent, attach a sketch, and generate AutoCAD (.dxf), Blender (.glb/.obj), BIM (.ifc) & BOQ (.xlsx) files.`);
}

const [cmd, ...rest] = process.argv.slice(2);
if (["cad","build","present","sync"].includes(cmd) && fs.existsSync(path.join(here,'.footprint-install.json'))) {
  const {refresh} = await import('./update.mjs');
  const updated = await refresh(here).catch(e => {
    console.error("Footprint update skipped. Continuing with the installed copy.",e.message);
    return false;
  });
  if (updated) {
    const result = run(process.execPath,process.argv.slice(1),{stdio:"inherit",env:{...process.env,FOOTPRINT_NO_UPDATE:"1"}});
    process.exit(result.status ?? 1);
  }
}
if (cmd === "setup") setup(rest);
else if (cmd === "mcp") {
  const { serveStdio } = await import("./mcp.mjs");
  serveStdio();
}
else if (cmd === "sync" || cmd === "cad" || cmd === "build" || cmd === "present") {
  const { buildCadPackage } = await import("./cad.mjs");
  try {
    if (cmd === "present") {
      if (rest.length < 4) die("Usage: node sf.mjs present <model.json> <sketch> <new-folder> <brief.json>");
      console.log(JSON.stringify(await buildCadPackage([rest[0], rest[2], "--sketch", rest[1], "--brief-json", rest[3], ...rest.slice(4)]), null, 2));
    } else if (cmd === "sync") {
      const { callTool } = await import("./mcp.mjs");
      if (!rest[0]) die("Usage: node sf.mjs sync <project-folder> [new-folder]");
      console.log(JSON.stringify(await callTool("sync_presentation", { dir: rest[0], outDir: rest[1] }), null, 2));
    } else {
      const out = await buildCadPackage(rest);
      console.log(JSON.stringify(out, null, 2));
      if (out.exportError) die("\nCAD export (DXF, IFC, PDF, XLSX) did NOT run: " + out.exportError + "\nFix it, then run: node sf.mjs export " + out.outDir + " <new-folder>", 2);
    }
  } catch (error) { die(error.message); }
}
else if (cmd === "budget") {
  const { estimateBudget, budgetCsv } = await import("./budget.mjs");
  const { propose } = await import("./layout.mjs");
  const { planServices } = await import("./services.mjs");
  const wantsServices = rest.includes("--services");
  const pos = [];
  const opts = {};
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === "--services") continue;
    if (rest[i].startsWith("--")) opts[rest[i].slice(2)] = rest[++i];
    else pos.push(rest[i]);
  }
  if (!pos[0]) die("Usage: node sf.mjs budget <model.json> [--layout layout.json] [--tier economy|standard|premium] [--services] [--csv out.csv]");
  const model = JSON.parse(fs.readFileSync(pos[0], "utf8"));
  const layout = opts.layout ? JSON.parse(fs.readFileSync(opts.layout, "utf8")) : propose(model, 0).layout;
  const services = wantsServices ? planServices(model) : null;
  const est = estimateBudget(model, { layout, services, tier: opts.tier ?? "standard" });
  if (opts.csv) fs.writeFileSync(opts.csv, budgetCsv(est));
  console.log(JSON.stringify(est, null, 2));
}
else if (cmd === "review") {
  const {review} = await import("./review.mjs");
  try { console.log(JSON.stringify(review(rest),null,2)); }
  catch(error) { die(error.message); }
}
else if (cmd === "export" || cmd === "render") {
  const { uvRun } = await import("./uv_run.mjs");
  // Relative folders mean "relative to where you ran the command", whichever tool opens them.
  const pathArgs = cmd === "export" ? 2 : 2;
  const abs = rest.map((a, i) => (i < pathArgs && !a.startsWith("--") ? path.resolve(a) : a));
  const args = cmd === "export"
    ? ["run","--script",path.join(here,"scripts","drawings.py")]
    : ["run","--no-project","--python","3.13","--with","bpy==5.3.1","--with","mcp==1.30.0","python",path.join(here,"scripts","render_house.py")];
  const result = uvRun([...args,...abs]);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) die("Install uv for optional architecture tools. "+result.error.message);
  process.exit(result.status ?? 1);
}
else if (cmd === "quick") {
  // node sf.mjs quick <spec.json> <model.json>: expand the short room-list spec into a full HouseModel
  if (rest.length < 2) die("Usage: node sf.mjs quick <spec.json> <model.json>");
  const { expandQuick } = await import("./quick.mjs");
  const base = JSON.parse(fs.readFileSync(path.join(here, "assets/templates/single-storey.json"), "utf8"));
  try { fs.writeFileSync(rest[1], JSON.stringify(expandQuick(JSON.parse(fs.readFileSync(rest[0], "utf8")), base), null, 1)); } catch (e) { die(e.message); }
  console.log("wrote " + rest[1]);
}
else if (cmd === "tour") {
  // node sf.mjs tour <walk.html> <out.mp4>: record a 15 s video of the walk-through to send to someone
  const { spawnSync } = await import("node:child_process");
  const r = spawnSync(process.execPath, [fileURLToPath(new URL("./tour.mjs", import.meta.url)), ...rest], { stdio: "inherit" });
  process.exit(r.status ?? 1);
}
else if (cmd === "correct") {
  // node sf.mjs correct <model.json> [--sketch image] [--out page.html]: a page to compare the sketch with the parsed plan and fix it
  const { buildCorrectionPage, } = await import("./correct_page.mjs");
  const file = rest.find((a) => !a.startsWith("--")); if (!file) die("Usage: node sf.mjs correct <model.json> [--sketch image] [--out page.html]");
  const opt = (n) => { const i = rest.indexOf("--" + n); return i >= 0 ? rest[i + 1] : undefined; };
  const model = JSON.parse(fs.readFileSync(file, "utf8")), img = opt("sketch");
  const mime = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif" }[img?.split(".").pop().toLowerCase()];
  if (img && !mime) die("--sketch must be a png, jpg, webp or gif image");
  const out = opt("out") ?? file.replace(/\.json$/i, "") + ".correct.html";
  fs.writeFileSync(out, buildCorrectionPage({ model, sketch: img ? `data:${mime};base64,` + fs.readFileSync(img).toString("base64") : "", title: model.id ?? "Check the plan" }));
  console.log("wrote " + out + ". Open it, fix what the reader got wrong, download model.corrected.json, then rebuild.");
}
else if (cmd === "furniture") {
  // node sf.mjs furniture <model.json> <furniture.json> [--out fitted.json]: keep what fits, say what was dropped and why
  const { fitFurniture } = await import("./layout.mjs");
  if (rest.length < 2) die("Usage: node sf.mjs furniture <model.json> <furniture.json> [--out fitted.json]");
  const read = (f) => JSON.parse(fs.readFileSync(path.resolve(f), "utf8"));
  const { kept, dropped } = fitFurniture(read(rest[0]), read(rest[1]));
  const o = rest.indexOf("--out");
  if (o >= 0) fs.writeFileSync(path.resolve(rest[o + 1]), JSON.stringify(kept, null, 1));
  console.log(`${kept.length} pieces fit, ${dropped.length} dropped`);
  for (const d of dropped) console.log(`  dropped ${d.item.kind} in ${d.item.room} ${JSON.stringify(d.item.rect)}: ${d.reason}`);
  process.exit(dropped.length ? 2 : 0);
}
else if (cmd === "check") {
  const script = path.join(here, "scripts", "check_model.py");
  const p = fs.existsSync(venvPy(here)) ? venvPy(here) : findPython()?.cmd;
  if (!p || (p !== venvPy(here) && run(p, ["-c", "import pydantic, jsonschema"], { stdio: "pipe" }).status !== 0)) die("Python env missing. Run: node sf.mjs setup --here");
  const r = run(p, [script, ...rest], { stdio: "inherit" });
  process.exit(r.status ?? 1);
} else die("usage: node sf.mjs setup [--dest DIR] [--here] | check <model.json> | quick <spec.json> <model.json> | tour <walk.html> <out.mp4> | correct <model.json> [--sketch image] [--out page.html] | furniture <model.json> <furniture.json> [--out fitted.json] | cad <model.json> <new-folder> [--brief-json brief.json --sketch img] | export <project-folder> <new-folder> [--option 1] | render <glb> <new-folder> --lat N --north N | budget <model.json> | review <model> <image> <brief> | mcp", 2);
