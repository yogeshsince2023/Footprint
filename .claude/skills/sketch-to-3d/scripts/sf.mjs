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

  // Self-test: validate a template, then build a viewer from it.
  const tmpl = path.join(target, "assets", "templates", "two-storey.json");
  const out = path.join(os.tmpdir(), `sketch-to-3d-selftest-${process.pid}.html`);
  const c = run(venvPy(target), [path.join(target, "scripts", "check_model.py"), tmpl], { stdio: "pipe" });
  if (c.status !== 0) die(`Self-test failed (check):\n${c.stdout}${c.stderr}`);
  const b = run(process.execPath, [path.join(target, "scripts", "build_viewer.mjs"), tmpl, out]);
  if (b.status !== 0 || !fs.existsSync(out) || fs.statSync(out).size < 50_000) die(`Self-test failed (build):\n${b.stdout}${b.stderr}`);
  fs.rmSync(out, { force: true });
  console.log(`\nOK. Skill ready at ${target}\nOpen the project in your image-capable agent and attach the sketch. Ask it to use Footprint.`);
}

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === "setup") setup(rest);
else if (cmd === "mcp") {
  const { serveStdio } = await import("./mcp.mjs");
  serveStdio();
}
else if (cmd === "sync") {
  const { callTool } = await import("./mcp.mjs");
  if (!rest[0]) die("Usage: node sf.mjs sync <presentation> [new-folder]");
  try { console.log(JSON.stringify(await callTool("sync_presentation", { dir: rest[0], outDir: rest[1] }), null, 2)); }
  catch (error) { die(error.message); }
}
else if (cmd === "budget") {
  const { estimateBudget, budgetCsv } = await import("./budget.mjs");
  const { propose } = await import("./layout.mjs");
  const { planServices } = await import("./services.mjs");
  const pos = [];
  const opts = {};
  for (let i = 0; i < rest.length; i++) {
    if (rest[i].startsWith("--")) opts[rest[i].slice(2)] = rest[++i];
    else pos.push(rest[i]);
  }
  if (!pos[0]) die("Usage: node sf.mjs budget <model.json> [--layout layout.json] [--tier economy|standard|premium] [--csv out.csv]");
  const model = JSON.parse(fs.readFileSync(pos[0], "utf8"));
  const layout = opts.layout ? JSON.parse(fs.readFileSync(opts.layout, "utf8")) : propose(model, 0).layout;
  const services = planServices(model);
  const est = estimateBudget(model, { layout, services, tier: opts.tier ?? "standard" });
  if (opts.csv) fs.writeFileSync(opts.csv, budgetCsv(est));
  console.log(JSON.stringify(est, null, 2));
}
else if (cmd === "live" || cmd === "changes") {
  const { serve, changes } = await import("./live.mjs");
  try {
    if (cmd === "live") {
      const session = await serve(...rest);
      console.log("Footprint live (private to this computer) " + session.url);
      console.log("Keep this process open while editing. Stop with Ctrl+C.");
    } else console.log(JSON.stringify(changes(...rest),null,2));
  } catch(error) { die(error.message); }
}
else if (cmd === "review") {
  const {review} = await import("./review.mjs");
  try { console.log(JSON.stringify(review(rest),null,2)); }
  catch(error) { die(error.message); }
}
else if (cmd === "export" || cmd === "render") {
  const args = cmd === "export"
    ? ["run","--script",path.join(here,"scripts","drawings.py")]
    : ["run","--no-project","--python","3.13","--with","bpy==5.3.1","--with","mcp==1.30.0","python",path.join(here,"scripts","render_house.py")];
  const result = run("uv", [...args,...rest], {stdio:"inherit"});
  if(result.error) die("Install uv for optional architecture tools. "+result.error.message);
  process.exit(result.status ?? 1);
}
else if (cmd === "present") {
  const {present} = await import("./present.mjs");
  try { present(rest); } catch(error) { die(error.message); }
}
else if (cmd === "check" || cmd === "build") {
  const script = cmd === "check" ? path.join(here, "scripts", "check_model.py") : path.join(here, "scripts", "build_viewer.mjs");
  let r;
  if (cmd === "check") {
    const p = fs.existsSync(venvPy(here)) ? venvPy(here) : findPython()?.cmd;
    if (!p || (p !== venvPy(here) && run(p, ["-c", "import pydantic, jsonschema"], { stdio: "pipe" }).status !== 0)) die("Python env missing. Run: node sf.mjs setup --here");
    r = run(p, [script, ...rest], { stdio: "inherit" });
  } else r = run(process.execPath, [script, ...rest], { stdio: "inherit" });
  process.exit(r.status ?? 1);
} else die("usage: node sf.mjs live <presentation> [relative-viewer.html] | changes <presentation> | review <model> <image> <brief> [feedback] | export <presentation> <new-folder> [--option 1] [--images render-folder] | render <glb> <new-folder> --lat N --north N [--interior interior-1.json] | setup [--dest DIR] [--here] | present <model.json> <image> <new-folder> <brief.json> | check <model.json> | build <model.json> <out.html> [--city X --lat N --title T]", 2);
