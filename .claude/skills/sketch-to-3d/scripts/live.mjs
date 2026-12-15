import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { validateFeedback } from "./review.mjs";

const json = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const nonce = () => randomBytes(24).toString("hex");
const filename = ".footprint-live.json";

export function project(dir) {
  if (!dir) throw Error("Provide a Footprint presentation directory.");
  const root = fs.realpathSync(dir);
  const read = (name) => json(path.join(root, name));
  const model = read("model.json"),
    brief = read("brief.json"),
    review = read("review.json");
  const revision = createHash("sha256")
    .update(JSON.stringify([review.sketchHash, model, brief]))
    .digest("hex");
  if (review.revision !== revision)
    throw Error(
      "The project has changed. Rebuild this revision before connecting.",
    );
  const layouts = Array.from({ length: brief.designs?.length ?? 3 }, (_, i) =>
    read("layout-" + (i + 1) + ".json"),
  );
  return {
    root,
    model,
    brief,
    review,
    revision,
    layouts,
    file: path.join(root, filename),
  };
}

export function validate(data, p) {
  const feedback = validateFeedback(data, p.revision, p.model, p.brief);
  for (const edit of feedback.edits) {
    const base = p.layouts[edit.option - 1];
    if (
      base.length !== edit.layout.length ||
      edit.layout.some(
        (piece, i) =>
          piece.kind !== base[i].kind || piece.room !== base[i].room,
      )
    )
      throw Error("Furniture list differs from this project.");
  }
  const { option, room, level, layers, hour, season, cutaway, furniture } =
    data.view;
  if (
    typeof cutaway !== "boolean" ||
    typeof furniture !== "boolean" ||
    !Number.isInteger(option) ||
    option < 0 ||
    option > p.layouts.length ||
    (room !== null && !p.model.rooms.some((r) => r.id === room)) ||
    !Number.isInteger(level) ||
    level < 0 ||
    level >= p.model.levels.length ||
    !Array.isArray(layers) ||
    layers.length > 4 ||
    !layers.every((k) => ["elec", "water", "cool", "drain"].includes(k)) ||
    !Number.isFinite(hour) ||
    hour < 6 ||
    hour > 21 ||
    !["summer", "winter"].includes(season)
  )
    throw Error("Invalid viewer context.");
  let modelEdits;
  if (data.modelEdits != null) {
    const me = data.modelEdits;
    if (
      typeof me !== "object" ||
      !Array.isArray(me.rooms) ||
      !Array.isArray(me.walls) ||
      !Array.isArray(me.openings) ||
      !me.rooms.every((r) => r && typeof r.id === "string" && Array.isArray(r.polygon)) ||
      !me.walls.every((w) => w && typeof w.id === "string" && Array.isArray(w.start) && Array.isArray(w.end)) ||
      !me.openings.every((o) => o && typeof o.id === "string" && typeof o.wall === "string")
    )
      throw Error("Invalid structural model edits.");
    for (const r of p.model.rooms) {
      if (r.locked) {
        const cur = me.rooms.find((x) => x.id === r.id);
        if (!cur || cur.name !== r.name || cur.type !== r.type)
          throw Error("Locked room cannot be modified: " + r.id);
      }
    }
    modelEdits = { rooms: me.rooms, walls: me.walls, openings: me.openings };
  }
  return {
    revision: p.revision,
    ...feedback,
    ...(modelEdits ? { modelEdits } : {}),
    view: { option, room, level, layers, hour, season, cutaway, furniture },
  };
}

function latest(p) {
  if (!fs.existsSync(p.file)) return null;
  if (fs.lstatSync(p.file).isSymbolicLink())
    throw Error("Invalid draft location.");
  const data = json(p.file);
  if (!Number.isSafeInteger(data.version) || data.version < 1)
    throw Error("Invalid draft version.");
  return { ...validate(data, p), version: data.version, saved: data.saved };
}

export function readLiveDraft(dir) {
  const p = project(dir),
    draft = latest(p);
  return draft ? { ...draft, layouts: p.layouts, model: p.model, brief: p.brief } : null;
}

export function changes(dir) {
  const p = project(dir),
    draft = latest(p);
  if (!draft) return { status: "No live changes saved", revision: p.revision };
  return summarize(p, draft);
}

export function summarize(p, draft) {
  const furniture = [];
  for (const { option, layout } of draft.edits) {
    layout.forEach((item, index) => {
      const old = p.layouts[option - 1][index];
      if (
        item.rect.every((x, i) => x === old.rect[i]) &&
        item.side === old.side
      )
        return;
      furniture.push({
        option,
        index,
        room: item.room,
        kind: item.kind,
        before: { rect: old.rect, side: old.side },
        after: { rect: item.rect, side: item.side },
      });
    });
  }
  return {
    status: "Validated draft",
    revision: p.revision,
    version: draft.version,
    saved: draft.saved,
    view: draft.view,
    preferred: draft.preferred,
    notes: draft.notes,
    furniture,
    modelChanged: !!draft.modelEdits,
    modelEdits: draft.modelEdits ?? null,
    units: "mm",
    baseIssues: p.review.issues,
    draftFile: p.file,
  };
}

function persist(p, body) {
  const lock = p.file + ".lock",
    tmp = p.file + "." + nonce();
  const fd = fs.openSync(lock, "wx", 0o600);
  try {
    const version = latest(p)?.version ?? 0;
    if (body.version !== version) return null;
    const draft = {
      ...validate(body, p),
      version: version + 1,
      saved: new Date().toISOString(),
    };
    fs.writeFileSync(tmp, JSON.stringify(draft, null, 2), {
      flag: "wx",
      mode: 0o600,
    });
    fs.renameSync(tmp, p.file);
    return draft.version;
  } finally {
    fs.closeSync(fd);
    fs.rmSync(lock, { force: true });
    fs.rmSync(tmp, { force: true });
  }
}

export function livePage(p, html, studio = false) {
  const marker = "\n  /* FOOTPRINT_LIVE */";
  // Also support the preceding release's combined workspace without rewriting its file.
  const insertion = html.includes(marker)
    ? marker
    : /\}\r?\nmountPresentation\(\);/;
  if (
    !html.includes('"revision":"' + p.revision + '"') ||
    !html.includes("const changedLayouts") ||
    (!html.includes(marker) && !insertion.test(html))
  )
    throw Error("Use a matching unified viewer from this presentation.");
  const client = fs.readFileSync(
    new URL("./live-client.js", import.meta.url),
    "utf8",
  );
  return (draft) => {
    const source = client.replace(
      "const saved = null;",
      () =>
        "const saved = " +
        JSON.stringify(draft).replaceAll("<", "\\u003c") +
        ";",
    );
    return html.replace(
      insertion,
      (match) =>
        (studio ? "const footprintStudio = true;\n" : "") +
        source +
        "\n" +
        match,
    );
  };
}

export async function serve(dir, viewer = "pitch.html") {
  const p = project(dir);
  const file = fs.realpathSync(path.resolve(p.root, viewer));
  if (
    !file.startsWith(p.root + path.sep) ||
    !["pitch.html", "present.html"].includes(path.basename(file))
  )
    throw Error(
      "Choose pitch.html or an exported present.html inside this project.",
    );
  const html = fs.readFileSync(file, "utf8");
  const render = livePage(p, html);
  latest(p);
  const route = "/" + nonce() + "/";
  let origin, expiry;
  const touch = () => {
    clearTimeout(expiry);
    expiry = setTimeout(() => server.close(), 8 * 60 * 60 * 1000);
    expiry.unref();
  };
  const server = http.createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; connect-src 'self'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; img-src data: blob:; worker-src blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    );
    function send(status, value) {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(value));
    }
    try {
      if (req.headers.host !== origin.slice(7)) return send(403, {});
      if (req.method === "GET" && req.url === route) {
        touch();
        const draft = latest(p);
        const page = render(draft);
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(page);
        return;
      }
      if (req.url !== route + "save" || req.method !== "POST")
        return send(404, {});
      if (
        req.headers.origin !== origin ||
        req.headers["content-type"] !== "application/json"
      )
        return send(403, {});
      let total = 0;
      const chunks = [];
      for await (const chunk of req) {
        total += chunk.length;
        if (total > 1024 * 1024) return send(413, {});
        chunks.push(chunk);
      }
      const current = project(p.root);
      if (current.revision !== p.revision) return send(409, {});
      const version = persist(
        current,
        JSON.parse(Buffer.concat(chunks).toString()),
      );
      if (version) touch();
      send(version ? 200 : 409, { version });
    } catch (e) {
      send(e.code ? 500 : 422, { error: "Draft unavailable or invalid" });
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  origin = "http://127.0.0.1:" + server.address().port;
  server.once("close", () => clearTimeout(expiry));
  touch();
  return { server, url: origin + route };
}
