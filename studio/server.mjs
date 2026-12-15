import http from "node:http";
import fs from "node:fs";
import { Store, requireValue, imageType } from "./store.mjs";

async function receive(req, limit) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    requireValue(total <= limit, 413, "Upload too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function serve({
  folder,
  origin,
  port = 0,
  demo = false,
  bind = "127.0.0.1",
}) {
  if (
    origin &&
    (!origin.startsWith("https://") || new URL(origin).origin !== origin)
  )
    throw Error("Set an exact HTTPS public origin without a trailing slash.");
  if ((!origin && bind !== "127.0.0.1") || (origin && demo))
    throw Error("Only private loopback may use demo access or plain HTTP.");
  const store = new Store(folder);
  const cookie = origin
    ? "__Host-footprint"
    : "fp" + Math.random().toString(36).slice(2);
  const attrs = "; Path=/; HttpOnly; SameSite=Lax" + (origin ? "; Secure" : "");
  const assets = new Map([
    ["/", ["index.html", "text/html; charset=utf-8"]],
    ["/app.css", ["app.css", "text/css"]],
    ["/app.js", ["app.js", "text/javascript"]],
  ]);
  const server = http.createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; img-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    );
    const send = (type, value, status = 200) => {
      res.writeHead(status, { "Content-Type": type });
      res.end(value);
    };
    const data = (obj, status) =>
      send("application/json", JSON.stringify(obj), status);
    try {
      const route = req.url.split("?")[0];
      if (route === "/health" && req.method === "GET")
        return data({ ok: store.sql("SELECT 1 AS ok").get().ok === 1 });
      if (route === "/favicon.ico") {
        res.writeHead(204);
        res.end();
        return;
      }
      requireValue(req.headers.host === new URL(origin).host, 403);
      const post = req.method === "POST";
      requireValue(post || req.method === "GET", 405);
      if (!post && assets.has(route)) {
        const [file, type] = assets.get(route);
        return send(
          type,
          fs.readFileSync(new URL("./" + file, import.meta.url)),
        );
      }
      if (post)
        requireValue(
          req.headers.origin === origin,
          403,
          "Invalid request origin",
        );
      async function body() {
        requireValue(req.headers["content-type"] === "application/json", 415);
        const bytes = await receive(req, 1024 * 1024);
        try {
          return JSON.parse(bytes.toString("utf8"));
        } catch {
          requireValue(false);
        }
      }
      const key =
        (req.headers.cookie ?? "")
          .split(/; */)
          .find((v) => v.startsWith(cookie + "="))
          ?.slice(cookie.length + 1) ?? "";
      if (post && route === "/login") {
        const request = await body();
        const invite =
          demo && request.demo
            ? store.invite("Atelier", "Preview")
            : request.code;
        const session = store.login(invite);
        res.setHeader(
          "Set-Cookie",
          cookie + "=" + session + attrs + "; Max-Age=43200",
        );
        return data({ ok: true });
      }
      if (post && route === "/logout") {
        store.logout(key);
        res.setHeader("Set-Cookie", cookie + "=" + attrs + "; Max-Age=0");
        return data({ ok: true });
      }
      if (
        post &&
        ["/review", "/review/pdf", "/review/respond"].includes(route)
      ) {
        const reqBody = await body();
        const { code, decision, comment } = reqBody;
        if (route === "/review/respond")
          return data(store.respond(code, decision, comment));
        const info = store.client(code);
        if (route === "/review/pdf") {
          const pdf = store
            .sql("SELECT pdf FROM releases WHERE id=?")
            .get(info.release).pdf;
          return send("application/pdf", pdf);
        }
        const { title, created, number, expires } = info;
        return data({
          title,
          created,
          number,
          expires,
          decision: info.decision,
          comment: info.comment,
        });
      }
      const member = store.user(key);
      if (route === "/session" && !post)
        return data({ demo, member: member ?? null });
      requireValue(member, 401, "Sign in to this studio.");
      const { studio } = member;
      if (route === "/projects") {
        if (!post) return data(store.list(studio));
        requireValue(
          req.headers["content-type"] === "application/octet-stream",
          415,
        );
        const raw = await receive(req, 10 * 1024 * 1024 + 16000);
        const pos = raw.indexOf(10);
        requireValue(pos > 0 && pos <= 16000);
        let info;
        try {
          info = JSON.parse(raw.subarray(0, pos).toString());
        } catch {
          requireValue(false);
        }
        requireValue(
          store.list(studio).length < 100,
          409,
          "This pilot studio has reached its 100-project limit.",
        );
        return data(
          {
            id: store.add(
              studio,
              info.title,
              info.brief,
              raw.subarray(pos + 1),
            ),
          },
          201,
        );
      }
      const delivery = route.match(
        /^\/p\/([a-f0-9-]{36})\/([a-f0-9-]{36})\/(rooms\.csv|services\.csv|boq\.xlsx|house\.obj|house\.ifc|A[0-9]+-floor\.dxf)$/,
      );
      if (delivery && !post) {
        const [, projectId, releaseId, name] = delivery;
        store.release(studio, projectId, releaseId);
        const output = store
          .sql("SELECT content FROM deliveries WHERE release=? AND name=?")
          .get(releaseId, name);
        requireValue(output, 404);
        res.setHeader(
          "Content-Disposition",
          'attachment; filename="' + name + '"',
        );
        return send("application/octet-stream", output.content);
      }
      const match = route.match(
        /^\/p\/([a-f0-9-]+)\/(?:([a-f0-9-]{36})\/)?([a-z]*)$/,
      );
      requireValue(match, 404, "Page unavailable");
      const [, id, rid, action] = match;
      const row = store.get(studio, id);
      if (!rid) {
        if (!post && action === "")
          return data({ ...row, releases: store.history(studio, id) });
        if (!post && action === "sketch")
          return send(row.mime, store.sketch(studio, id));
        if (post && action === "archive") {
          const { archive } = await body();
          requireValue(typeof archive === "boolean");
          store.transaction(() => {
            if (archive)
              store
                .sql(
                  "UPDATE reviews SET revoked=1 WHERE release IN (SELECT id FROM releases WHERE project=?)",
                )
                .run(id);
            store
              .sql("UPDATE projects SET archived=? WHERE id=? AND studio=?")
              .run(Number(archive), id, studio);
          });
          return data({ ok: true });
        }
      } else {
        const p = store.release(studio, id, rid);
        if (!post && action === "reviews")
          return data(store.links(studio, id, rid));
        if (post && action === "share")
          return data(store.share(member, id, rid, (await body()).recipient));
        if (post && action === "revoke") {
          store.unshare(studio, id, rid, (await body()).id);
          return data({ ok: true });
        }
        if (post && action === "save")
          return data(store.save(member, id, rid, await body()));
        if (!post && action === "") {
          requireValue(
            !row.archived && store.history(studio, id)[0]?.id === rid,
            409,
            "Open the current revision from Projects.",
          );
          res.setHeader(
            "Content-Security-Policy",
            "default-src 'none'; connect-src 'self'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; img-src data: blob:; worker-src blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
          );
          return send("text/html; charset=utf-8", store.page(studio, id, rid));
        }
        if (!post && action === "changes")
          return data(store.changes(studio, id, rid));
        if (!post && action === "cover") {
          const bytes = store
            .sql("SELECT cover FROM releases WHERE id=?")
            .get(rid).cover;
          if (!bytes) return send(row.mime, store.sketch(studio, id));
          const image = Buffer.from(bytes);
          return send(imageType(image), image);
        }
        if (!post && action === "pdf") {
          const bytes = store
            .sql("SELECT pdf FROM releases WHERE id=?")
            .get(rid).pdf;
          requireValue(bytes, 404);
          return send("application/pdf", bytes);
        }
        if (!post && action === "summary") {
          const downloads = store
            .sql("SELECT name FROM deliveries WHERE release=? ORDER BY name")
            .all(rid)
            .map((r) => r.name);
          const hist = store.history(studio, id);
          const idx = hist.findIndex((h) => h.id === rid);
          const prevMeta = idx >= 0 && hist[idx + 1] ? store.release(studio, id, hist[idx + 1].id) : null;
          return data({
            downloads,
            revision: p.revision,
            counts: p.review.counts,
            previous: prevMeta ? { counts: prevMeta.review.counts, options: prevMeta.layouts.map((items, i) => ({ name: prevMeta.brief.designs?.[i]?.name ?? "Option " + (i + 1), pieces: items.length })) } : null,
            issues: p.review.issues,
            options: p.layouts.map((items, i) => ({
              name: p.brief.designs?.[i]?.name ?? "Option " + (i + 1),
              pieces: items.length,
            })),
          });
        }
      }
      requireValue(false, 404, "Page unavailable");
    } catch (e) {
      if (!e.status) console.error("Studio error", e.code ?? e.name);
      data(
        { error: e.status ? e.message : "Studio request failed." },
        e.status ?? 500,
      );
    }
  });
  await new Promise((ok, fail) => {
    server.once("error", fail);
    server.listen(port, bind, ok);
  });
  if (!origin) origin = "http://127.0.0.1:" + server.address().port;
  server.once("close", () => store.db.close());
  return { server, store, origin };
}
