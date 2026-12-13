import { checkLayout } from "./layout.mjs";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const hash = (data) => createHash("sha256").update(data).digest("hex");

// Evidence comes from the person and their host agent. Never infer millimetres from pixels.
export function review([input, image, briefPath, response, ...rest]) {
  if (!briefPath || rest.length)
    throw Error(
      "Usage: sf.mjs review model.json sketch.png brief.json [Footprint-changes.json]",
    );
  const bytes = fs.readFileSync(image);
  if (
    !(
      bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" &&
      bytes.length > 32 &&
      bytes.subarray(12, 16).toString() === "IHDR"
    ) &&
    !(bytes.length > 32 && bytes.subarray(0, 3).toString("hex") === "ffd8ff")
  )
    throw Error("Use the actual PNG or JPEG sketch.");
  const cli = fileURLToPath(new URL("./sf.mjs", import.meta.url));
  const check = spawnSync(process.execPath, [cli, "check", input], {
    encoding: "utf8",
  });
  if (check.error) throw check.error;
  if (check.status !== 0) throw Error(check.stderr + check.stdout);
  const model = read(input),
    brief = read(briefPath);
  const sketchHash = hash(bytes);
  const revision = hash(JSON.stringify([sketchHash, model, brief]));
  const issues = [],
    add = (code, message) => issues.push({ code, message });
  for (const line of check.stdout.split(/\r?\n/)) {
    const m = line.match(/^(?:ERROR|WARN\w*)\s+(\S+)\s+(.*)/);
    if (m) add(m[1], m[2]);
  }
  const evidence = brief.sketchCheck ?? {};
  if (!model.north || model.north.source === "default")
    add(
      "NORTH",
      "North is assumed. Confirm it before relying on Vastu or sunlight.",
    );
  const counts = {
    rooms: model.rooms.length,
    openings: model.openings.length,
    levels: model.levels.length,
  };
  for (const key of Object.keys(counts)) {
    if (evidence[key] === undefined) continue;
    if (!Number.isInteger(evidence[key]) || evidence[key] < 0)
      throw Error("Invalid sketch count for " + key);
    if (evidence[key] !== counts[key])
      add(
        "COUNT",
        "Sketch reading lists " +
          evidence[key] +
          " " +
          key +
          "; the model contains " +
          counts[key] +
          ". Recheck the source.",
      );
  }
  const anchor = evidence.anchor;
  if (!anchor)
    add(
      "SCALE",
      "No measured wall reference recorded. Verify scale against a written dimension.",
    );
  else {
    const wall = model.walls.find((w) => w.id === anchor.wall);
    if (!wall || !Number.isFinite(anchor.mm) || anchor.mm <= 0)
      throw Error("Use an existing wall ID and positive anchor length in mm.");
    const actual = Math.hypot(
      wall.end[0] - wall.start[0],
      wall.end[1] - wall.start[1],
    );
    if (Math.abs(actual - anchor.mm) > 1)
      add(
        "SCALE",
        "Wall " +
          wall.id +
          " measures " +
          Math.round(actual) +
          " mm in the model versus " +
          anchor.mm +
          " mm recorded from the sketch.",
      );
  }
  const uncertain = [...model.rooms, ...model.walls, ...model.openings]
    .filter(
      (o) => o.source === "ai" && (o.confidence == null || o.confidence < 0.75),
    )
    .map(({ id, confidence }) => ({ id, confidence: confidence ?? null }));
  if (uncertain.length)
    add(
      "RECHECK",
      uncertain.length +
        " readings have low or missing confidence. Compare the flagged IDs with the drawing.",
    );
  for (const room of model.rooms)
    if (/unlabelled|unlabeled|unknown/i.test(room.name))
      add(
        "LABEL",
        "Confirm the use of " + room.id + " before assigning furniture.",
      );
  const result = {
    revision,
    sketchHash,
    counts,
    issues,
    uncertain,
    checks: check.stdout.trim(),
    visualCheck:
      "The host agent must compare the drawing to the model. Local checks cannot verify image interpretation.",
  };
  if (response)
    result.clientFeedback = validateFeedback(
      read(response),
      revision,
      model,
      brief,
    );
  return result;
}

export function validateFeedback(data, revision, model, brief) {
  if (data.revision !== revision)
    throw Error(
      "Revision mismatch. Find the original sketch, model and brief before applying comments.",
    );
  if (
    !Array.isArray(data.notes) ||
    data.notes.some(
      (n) =>
        typeof n?.text !== "string" ||
        n.text.length > 2500 ||
        !Number.isInteger(n.option) ||
        n.option < 1 ||
        n.option > (brief.designs?.length ?? 3) ||
        (n.room !== "" && !model.rooms.some((r) => r.id === n.room)),
    )
  )
    throw Error("Invalid review note, option or room.");
  if (
    data.preferred !== null &&
    (!Number.isInteger(data.preferred) ||
      data.preferred < 1 ||
      data.preferred > (brief.designs?.length ?? 3))
  )
    throw Error("Unknown preferred design.");
  const edits = data.edits ?? [];
  if (!Array.isArray(edits) || edits.length > (brief.designs?.length ?? 3))
    throw Error("Invalid layout changes.");
  const seen = new Set();
  const layouts = edits.map(({ option, layout }) => {
    if (
      !Number.isInteger(option) ||
      option < 1 ||
      option > (brief.designs?.length ?? 3) ||
      seen.has(option)
    )
      throw Error("Unknown or duplicate layout option.");
    seen.add(option);
    checkLayout(model, layout);
    return {
      option,
      layout: layout.map(({ room, kind, side, rect }) => ({
        room,
        kind,
        side,
        rect,
      })),
    };
  });
  return {
    edits: layouts,
    preferred: data.preferred,
    notes: data.notes.map(({ room, option, text }) => ({
      room,
      option,
      text,
    })),
  };
}
