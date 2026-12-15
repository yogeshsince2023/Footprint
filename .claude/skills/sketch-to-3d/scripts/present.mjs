import { review } from "./review.mjs";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export function present(args) {
  if (args.length !== 4)
    throw Error("Usage: sf.mjs present model.json sketch.jpg new-folder brief.json");
  const [model, image, dir, briefPath] = args.map((p) => path.resolve(p));
  const brief = JSON.parse(fs.readFileSync(briefPath, "utf8"));
  if (!fs.statSync(image).isFile() || !/[.](png|jpe?g)$/i.test(image))
    throw Error("Provide a PNG or JPEG sketch");
  const start = performance.now();
  const cli = fileURLToPath(new URL("./sf.mjs", import.meta.url));
  const log = [];
  function run(...params) {
    const r = spawnSync(process.execPath, [cli, ...params], { encoding: "utf8" });
    if (r.error) throw r.error;
    if (r.status !== 0) throw Error(r.stderr + r.stdout);
    log.push(r.stdout.trim());
  }
  const file = (n) => path.join(dir, n);
  const checked = review([model,image,briefPath]);
  if (fs.existsSync(dir)) throw Error("Choose a new folder to preserve prior approvals");
  fs.mkdirSync(dir, { recursive: true });
  const write = (name, data) => fs.writeFileSync(file(name), data, { flag: "wx" });
  write("model.json", fs.readFileSync(model));
  write("brief.json", fs.readFileSync(briefPath));
  write("sketch" + (/[.]png$/i.test(image) ? ".png" : ".jpg"), fs.readFileSync(image));
  const views = [], presentations = [];
  function build(input, folder, variant) {
    const out = (n) => path.join(folder, n);
    const report = variant ? review([input,image,briefPath]) : checked;
    log.push(report.checks);
    fs.writeFileSync(out("review.json"),JSON.stringify(report,null,2),{flag:"wx"});
    const flags = [
      "--review-json", out("review.json"),
      "--pitch",
      out("pitch.html"),
      "--sketch",
      image,
      "--title",
      String(brief.title ?? "Home study") + (variant ? " · Alternative" : ""),
      "--brief-json",
      briefPath,
      "--package-dir",
      folder,
      "--glb",
      out("house.glb"),
      "--sun-json",
      out("sun.json"),
      "--services-json",
      out("services.json"),
    ];
    if (brief.site === false) flags.push("--no-site");
    if (brief.latitude != null) flags.push("--lat", String(brief.latitude));
    if (brief.city) flags.push("--city", brief.city);
    if (brief.vastu) {
      const prefs = brief.vastu;
      const v = ["--vastu", "--report", out("vastu.json")];
      if (prefs.strict) v.push("--strict");
      if (prefs.entrance) v.push("--entrance", prefs.entrance);
      if (prefs.variant && !variant) v.push("--variant", file("alternative.json"));
      run("check", input, ...v);
      flags.push("--vastu-json", out("vastu.json"));
    }
    if (!variant && brief.designs) {
      write("designs.json", JSON.stringify(brief.designs, null, 2));
      flags.push("--design-json", file("designs.json"));
    }
    if (!variant && brief.retainedLayout) {
      write("confirmed.json", JSON.stringify(brief.retainedLayout, null, 2));
      flags.push("--furniture-json", file("confirmed.json"));
    }
    run("build", input, out("viewer.html"), ...flags);
    presentations.push(path.relative(dir, out("pitch.html")));
    views.push(path.relative(dir, out("viewer.html")));
  }
  build(model, dir, false);
  if (fs.existsSync(file("alternative.json"))) {
    fs.mkdirSync(file("alternative"));
    build(file("alternative.json"), file("alternative"), true);
  }
  write("checks.txt", log.join("\n\n"));
  const cost = brief.usage;
  let estimate = null;
  if (cost) {
    const values = ["inputTokens", "outputTokens", "inputPerMillionUSD", "outputPerMillionUSD"].map(
      (k) => cost[k],
    );
    if (values.some((v) => !Number.isFinite(v) || v < 0))
      throw Error("Provide nonnegative token counts and rates");
    estimate = (values[0] * values[2] + values[1] * values[3]) / 1e6;
  }
  const result = {
    views,
    presentations,
    review: "review.json",
    issues: checked.issues,
    localProcessingSeconds: Number(((performance.now() - start) / 1000).toFixed(2)),
    localApiCalls: 0,
    estimatedModelUSD: estimate,
    usage: cost ?? null,
    excludes: "Host agent conversation time, subscriptions, power, browser video and optional Blender",
  };
  write("run.json", JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
  console.log("Present " + file("pitch.html"));
  console.log("Open " + file("viewer.html"));
}
