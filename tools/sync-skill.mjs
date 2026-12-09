// Rebuild the self-contained parts of the sketch-to-3d skill from the monorepo sources.
//   node tools/sync-skill.mjs          write files
//   node tools/sync-skill.mjs --check  exit 1 if the committed copies are stale (used by CI)
// Needs `pnpm install` (for esbuild + three). End users of the skill never run this.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const skill = path.join(root, ".claude/skills/sketch-to-3d");
const vendor = path.join(skill, "scripts/vendor");
const check = process.argv.includes("--check");
let stale = 0;

function put(dest, data) {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
  const old = fs.existsSync(dest) ? fs.readFileSync(dest) : null;
  // Compare ignoring CRLF so a Windows checkout does not look stale.
  const norm = (b) => (b ? b.toString("latin1").replace(/\r\n/g, "\n") : null);
  if (old && norm(old) === norm(buf)) return;
  if (check) { console.error("stale:", path.relative(root, dest)); stale++; return; }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, buf);
  console.log("wrote", path.relative(root, dest));
}
const copy = (src, dest) => put(path.join(skill, dest), fs.readFileSync(path.join(root, src)));

// Python: schema + rules checker (pure pydantic + jsonschema).
for (const f of ["__init__.py", "models.py", "validate.py"]) copy(`packages/schema/sketchforge_schema/${f}`, `scripts/vendor/sketchforge_schema/${f}`);
copy("packages/schema/housemodel.schema.json", "scripts/vendor/housemodel.schema.json");
copy("workers/sketchforge_workers/rules.py", "scripts/vendor/sketchforge_workers/rules.py");
copy("workers/sketchforge_workers/vastu.py", "scripts/vendor/sketchforge_workers/vastu.py");
put(path.join(vendor, "sketchforge_workers/__init__.py"), '"""Vendored subset: rules only."""\n');

// Templates the skill copies and edits.
for (const [n, f] of [["01-1bhk", "single-storey"], ["04-g1-duplex", "two-storey"]]) copy(`tests/fixtures/models/${n}.json`, `assets/templates/${f}.json`);

// JS: geometry core + three's GLTFExporter in one file, so the viewer builder needs only Node.
const req = createRequire(path.join(root, "package.json"));
const esbuildBin = fs.readdirSync(path.join(root, "node_modules/.pnpm")).find((d) => d.startsWith("esbuild@"));
const { build } = await import(pathToFileURL(path.join(root, "node_modules/.pnpm", esbuildBin, "node_modules/esbuild/lib/main.js")).href);
const entry = path.join(root, "packages/geometry/.viewer-core-entry.mjs");
fs.writeFileSync(entry, 'export { buildScene } from "./src/index.ts";\nexport { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";\n');
try {
  const alias = { "@sketchforge/materials": path.join(root, "packages/materials/src/index.ts"), "@sketchforge/schema": path.join(root, "packages/schema/src/index.ts") }; // sources, so no prior build is needed
  const out = await build({ alias, entryPoints: [entry], bundle: true, format: "esm", platform: "node", target: "node18", write: false, minify: true, legalComments: "none", logLevel: "error" });
  put(path.join(vendor, "viewer_core.mjs"), out.outputFiles[0].contents);
} finally { fs.rmSync(entry, { force: true }); }
// Build a local browser runtime. Only include the Three exports the viewer uses.
const geometry=path.join(root,"packages/geometry");
const viewerSources=["build_viewer.mjs","finishes.js","framing.js","studio_view.mjs"].map(f=>fs.readFileSync(path.join(skill,"scripts",f),"utf8")).join("\n");
const names=[...new Set([...viewerSources.matchAll(/THREE\.(\w+)/g)].map(m=>m[1]))].sort();
const runtime=await build({
  stdin:{resolveDir:geometry,contents:`export { ${names.join(",")} } from "three";
    export { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
    export { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";`},
  bundle:true,format:"iife",globalName:"THREE",platform:"browser",target:"es2020",write:false,minify:true,legalComments:"inline"
});
const license=fs.readFileSync(path.join(geometry,"node_modules/three/LICENSE"),"utf8");
put(path.join(vendor,"browser.js"),"/*!\n"+license+"\n*/\n"+runtime.outputFiles[0].text.replace(/[ \t]+$/gm,""));
void req;
if (stale) { console.error(`${stale} file(s) stale. Run: node tools/sync-skill.mjs`); process.exit(1); }
