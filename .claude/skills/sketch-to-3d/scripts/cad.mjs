// Direct Sketch -> CAD / BIM / 3D / BOQ package generator (zero HTML / zero web server).
// Outputs native industry files for AutoCAD (.dxf), Blender (.glb, .obj), Revit/BIM (.ifc),
// print sheets (proposal.pdf, .svg), and Excel BOQ (boq.xlsx, .csv).
import { expandQuick, isQuick } from "./quick.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { budgetCsv, estimateBudget } from "./budget.mjs";
import { personalize, planConcepts } from "./concepts.mjs";
import { checkLayout, components, propose } from "./layout.mjs";
import { planSvgs } from "./plan_svg.mjs";
import { siteFromBrief } from "./plot.mjs";
import { review } from "./review.mjs";
import { buildWalkViewer } from "./walk_viewer.mjs";
import { buildSharePage } from "./share_page.mjs";
import { planServices } from "./services.mjs";
import { entryPoint, planFurniture, planSite } from "./site_plan.mjs";
import { sketchFurniture } from "./sketch_furniture.mjs";
import { addOfficeDetails, prepareModel, wantsDetails } from "./office_details.mjs";
import { sunlight } from "./sunlight.mjs";
import { uvRun } from "./uv_run.mjs";
import { reviewCapacity } from "./office_layout.mjs";

globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then((b) => { this.result = b; this.onloadend?.(); }); }
  readAsDataURL(blob) { blob.arrayBuffer().then((b) => { this.result = `data:${blob.type || "application/octet-stream"};base64,${Buffer.from(b).toString("base64")}`; this.onloadend?.(); }); }
};

export async function buildCadPackage(args) {
  const FLAGS = new Set(["pool", "no-site", "no-furniture", "services", "no-services", "no-export", "no-walk"]);
  const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
  const has = (name) => args.includes(`--${name}`);
  const pos = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith("--")) { if (!FLAGS.has(args[i].slice(2))) i++; } else pos.push(args[i]);
  }
  const [input, outDir] = pos;
  if (!input || !outDir) {
    throw Error("Usage: sf.mjs cad <model.json> <new-folder> [--brief-json brief.json] [--sketch img] [--vastu-json v.json] [--option 1] [--city X --lat N]");
  }
  const modelPath = path.resolve(input);
  const dir = path.resolve(outDir);
  if (fs.existsSync(dir)) throw Error("Choose a new output folder to preserve prior approvals: " + dir);

  const briefPath = opt("brief-json", null);
  const brief = briefPath ? JSON.parse(fs.readFileSync(path.resolve(briefPath), "utf8")) : {};
  let rawModel = JSON.parse(fs.readFileSync(modelPath, "utf8"));
  if (isQuick(rawModel)) rawModel = expandQuick(rawModel, JSON.parse(fs.readFileSync(new URL("../assets/templates/single-storey.json", import.meta.url), "utf8")));
  const prep = prepareModel(rawModel, brief);
  const model = prep.model;
  const sketchPath = opt("sketch", null) ? path.resolve(opt("sketch", null)) : null;

  let reviewData = null;
  if (sketchPath && briefPath) {
    reviewData = review([modelPath, sketchPath, path.resolve(briefPath)]);
  }

  fs.mkdirSync(dir, { recursive: true });
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), typeof data === "string" ? data : JSON.stringify(data, null, 2), { flag: "wx" });
  write("model.json", model);
  write("brief.json", brief);
  if (sketchPath) fs.copyFileSync(sketchPath, path.join(dir, "sketch" + (/\.png$/i.test(sketchPath) ? ".png" : ".jpg")));
  if (reviewData) write("review.json", reviewData);

  const { GLTFExporter, buildScene } = await import(new URL("./vendor/viewer_core.mjs", import.meta.url).href);
  const building = buildScene(prep.forScene);
  const detailNotes = wantsDetails(brief) || prep.glass.length ? addOfficeDetails(building, prep, brief) : [];
  if (prep.notes.length || detailNotes.length) write("details.json", { notes: [...prep.notes, ...detailNotes] });
  const glb = await new Promise((res, rej) => new GLTFExporter().parse(building, res, rej, { binary: true }));
  fs.writeFileSync(path.join(dir, "house.glb"), Buffer.from(glb), { flag: "wx" });

  const vastu = opt("vastu-json", null) ? JSON.parse(fs.readFileSync(path.resolve(opt("vastu-json", null)), "utf8")) : null;
  if (vastu) write("vastu.json", vastu);

  const entry = entryPoint(model);
  const wantsServices = !has("no-services") && (has("services") || Boolean(brief.services));
  const services = wantsServices
    ? planServices(model, { vastu, services: typeof brief.services === "object" ? brief.services : undefined })
    : null;
  if (services) write("services.json", services);

  const site = has("no-site") || brief.site === false
    ? null
    : brief.site ? siteFromBrief(model, brief.site) : planSite(model, entry, { pool: has("pool"), trees: Number(opt("trees", 6)) });
  const lat = Number(opt("lat", brief.latitude ?? 20));
  const exposure = sunlight(model, building, lat, site?.pool);
  write("sun.json", { latitude: lat, city: opt("city", brief.city ?? ""), north: model.north, exposure });

  const baseFurn = has("no-furniture")
    ? { items: [], notes: [] }
    : has("furniture-json")
      ? sketchFurniture(model, JSON.parse(fs.readFileSync(path.resolve(opt("furniture-json")), "utf8")))
      : brief.retainedLayout
        ? sketchFurniture(model, brief.retainedLayout)
        : planFurniture(model);

  const defaults = planConcepts(model, baseFurn.items);
  const choices = has("design-json") ? JSON.parse(fs.readFileSync(path.resolve(opt("design-json")), "utf8")) : brief.designs ?? null;
  const design = choices ? personalize(defaults, choices) : defaults;

  const options = design.concepts.map((concept, i) => {
    const choice = choices?.[i];
    const fixed = has("no-furniture")
      ? []
      : has("furniture-json")
        ? JSON.parse(fs.readFileSync(path.resolve(opt("furniture-json")), "utf8"))
        : brief.retainedLayout ?? choice?.layout;
    const option = fixed != null
      ? { layout: fixed, notes: [] }
      : propose(model, i, { ...brief, preferredSides: { ...brief.preferredSides, ...choice?.preferredSides } });
    const items = checkLayout(model, option.layout);
    option.capacity = reviewCapacity(model, option.layout, brief);
    option.notes.push(...option.capacity.issues);
    const variant = planConcepts(model, items);
    const updated = choice ? personalize(variant, [choice]).concepts[0] : variant.concepts[i];
    concept.rooms = updated.rooms;
    write(`layout-${i + 1}.json`, option.layout);
    write(`interior-${i + 1}.json`, { concept, rooms: design.rooms, walls: model.walls, openings: model.openings, parts: components(items), notes: option.notes });
    planSvgs(model, items, { vastu, services }).forEach((lv, k) => write(`plan-${i + 1}-floor-${k + 1}.svg`, lv.svg));
    return option;
  });

  const optIdx = Number(opt("option", 1));
  if (!Number.isInteger(optIdx) || !options[optIdx-1]) throw Error("Unknown design option");
  const capacity = options[optIdx-1].capacity;
  write("capacity.json", { selected: optIdx, options: options.map(o => o.capacity) });
  const selectedLayout = options[optIdx - 1]?.layout ?? options[0]?.layout ?? [];
  const selectedConcept = design.concepts[optIdx - 1] ?? design.concepts[0] ?? null;
  if (!has("no-walk")) {
    const fitted = checkLayout(model, selectedLayout);
    const plans = planSvgs(model, fitted, { vastu }).map((lv) => ({ name: lv.name ?? "", svg: lv.svg }));
    const walkHtml = buildWalkViewer({ model, glb, layout: selectedLayout, parts: components(fitted), services: services?.items ?? [], plans, title: brief.title ?? model.id ?? "House" });
    write("walk.html", walkHtml);
    // share.html: the same walk-through wrapped in a summary page that can be sent as one file
    write("share.html", buildSharePage({ model, walkHtml, planSvg: plans[0]?.svg ?? "", title: brief.title ?? model.id ?? "House", furniture: fitted.length }));
  }
  const est = estimateBudget(model, { layout: selectedLayout, concept: selectedConcept, services, tier: brief.budget?.tier ?? "standard", rates: brief.budget?.rates ?? {} });
  write("budget.json", est);
  write("boq.csv", budgetCsv(est));

  const files = ["house.glb", "model.json", "brief.json", "budget.json", "boq.csv", "sun.json", "capacity.json"];
  if (prep.notes.length || detailNotes.length) files.push("details.json");
  if (!has("no-walk")) files.push("walk.html", "share.html");
  if (services) files.push("services.json");

  let exportError = null;
  if (!has("no-export")) {
    const exportDir = path.join(dir, "cad");
    const drawingsPy = fileURLToPath(new URL("./drawings.py", import.meta.url));
    const pyResult = uvRun(["run", "--script", drawingsPy, dir, exportDir, "--option", String(optIdx)]);
    if (pyResult.status === 0 && fs.existsSync(exportDir)) {
      for (const f of fs.readdirSync(exportDir)) files.push(path.join("cad", f));
    } else {
      const why = pyResult.error ? pyResult.error.message : (pyResult.stderr ?? "").trim().split("\n").slice(-3).join(" | ");
      exportError = (pyResult.error?.code === "ENOENT" ? "uv is not installed (https://docs.astral.sh/uv/). " : "") + (why || "exit code " + pyResult.status);
    }
  }

  return {
    outDir: dir,
    option: optIdx,
    rooms: model.rooms.length,
    openings: model.openings.length,
    budgetTotal: est.formattedTotal,
    capacity,
    reviewRequired: !!exportError || capacity.issues.length > 0,
    files,
    ...(exportError ? { exportError } : {}),
  };
}
