import { DatabaseSync } from "node:sqlite";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  project,
  validate,
  summarize,
  livePage,
} from "../.claude/skills/sketch-to-3d/scripts/live.mjs";

const token = () => randomBytes(32).toString("base64url");
const hash = (value) => createHash("sha256").update(value).digest("hex");
export function requireValue(test, status = 400, message = "Invalid input") {
  if (!test) throw Object.assign(new Error(message), { status });
}
function text(input, max = 90) {
  requireValue(
    typeof input === "string" && input.trim() && input.length <= max,
  );
  return input.trim();
}
export function imageType(b) {
  if (
    b.length >= 33 &&
    b.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" &&
    b.subarray(12, 16).toString() === "IHDR" &&
    b.subarray(-8, -4).toString() === "IEND"
  ) {
    const w = b.readUInt32BE(16),
      h = b.readUInt32BE(20);
    requireValue(
      w * h > 0 && w * h <= 40000000,
      400,
      "Drawing exceeds 40 megapixels",
    );
    return "image/png";
  }
  if (
    b.length > 32 &&
    b.readUInt16BE(0) === 0xffd8 &&
    b.readUInt16BE(b.length - 2) === 0xffd9
  ) {
    let i = 2;
    while (i + 9 < b.length && b[i] === 255) {
      const code = b[i + 1],
        len = b.readUInt16BE(i + 2);
      if ([192, 193, 194].includes(code)) {
        const pixels = b.readUInt16BE(i + 5) * b.readUInt16BE(i + 7);
        requireValue(
          pixels > 0 && pixels <= 40000000,
          400,
          "Drawing exceeds 40 megapixels",
        );
        return "image/jpeg";
      }
      if (len < 2) break;
      i += 2 + len;
    }
  }
  requireValue(false, 400, "Use a PNG or JPEG drawing.");
}

export class Store {
  constructor(folder) {
    fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(path.join(folder, "studio.sqlite"));
    this.db
      .exec(`PRAGMA foreign_keys=ON;PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;
  CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, studio TEXT NOT NULL, name TEXT NOT NULL, UNIQUE(studio,name));
  CREATE TABLE IF NOT EXISTS keys(digest TEXT PRIMARY KEY, member TEXT REFERENCES members, kind TEXT, expires INTEGER);
  CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY,studio TEXT NOT NULL,title TEXT,brief TEXT,created INTEGER,updated INTEGER,sketch BLOB,mime TEXT,archived INTEGER DEFAULT 0);
  CREATE TABLE IF NOT EXISTS releases(id TEXT PRIMARY KEY, project TEXT REFERENCES projects, created INTEGER, data TEXT, html TEXT, cover BLOB, pdf BLOB);
  CREATE INDEX IF NOT EXISTS releases_project ON releases(project);
  CREATE TABLE IF NOT EXISTS deliveries(release TEXT REFERENCES releases,name TEXT,content BLOB,PRIMARY KEY(release,name));
  CREATE TABLE IF NOT EXISTS reviews(id TEXT PRIMARY KEY, release TEXT REFERENCES releases, digest TEXT UNIQUE, issuer TEXT REFERENCES members, recipient TEXT, expires INTEGER, revoked INTEGER DEFAULT 0, decision TEXT, comment TEXT, responded INTEGER);
  CREATE TABLE IF NOT EXISTS edits(release TEXT REFERENCES releases,version INTEGER,member TEXT REFERENCES members,payload TEXT, PRIMARY KEY(release,version));`);
  }
  sql(q) {
    return this.db.prepare(q);
  }
  transaction(fn) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const out = fn();
      this.db.exec("COMMIT");
      return out;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  member(studio, name) {
    studio = text(studio);
    name = text(name);
    this.sql("INSERT OR IGNORE INTO members VALUES(?,?,?)").run(
      randomUUID(),
      studio,
      name,
    );
    return this.sql("SELECT * FROM members WHERE studio=? AND name=?").get(
      studio,
      name,
    );
  }
  key(id, kind, lifetime) {
    const value = token();
    this.sql("DELETE FROM keys WHERE expires<=?").run(Date.now());
    this.sql("INSERT INTO keys VALUES(?,?,?,?)").run(
      hash(value),
      id,
      kind,
      Date.now() + lifetime,
    );
    return value;
  }
  invite(studio, name) {
    return this.key(this.member(studio, name).id, "invite", 30 * 60000);
  }
  revoke(studio, name) {
    this.sql(
      "DELETE FROM keys WHERE member IN (SELECT id FROM members WHERE studio=? AND name=?)",
    ).run(studio, name);
  }
  login(value) {
    return this.transaction(() => {
      const row = this.sql(
        "DELETE FROM keys WHERE digest=? AND kind='invite' AND expires>? RETURNING member",
      ).get(hash(text(value)), Date.now());
      requireValue(
        row,
        401,
        "This sign-in link has expired or was already used.",
      );
      return this.key(row.member, "session", 12 * 3600000);
    });
  }
  user(key) {
    return this.sql(
      "SELECT members.* FROM members JOIN keys ON members.id=keys.member WHERE digest=? AND expires>? AND kind='session'",
    ).get(hash(key), Date.now());
  }
  logout(key) {
    this.sql("DELETE FROM keys WHERE digest=?").run(hash(key));
  }
  add(studio, title, brief, sketch) {
    const id = randomUUID(),
      now = Date.now();
    requireValue(
      typeof brief === "string" &&
        brief.length <= 3000 &&
        sketch.length <= 10 * 1024 * 1024,
    );
    this.sql(
      "INSERT INTO projects(id,studio,title,brief,created,updated,sketch,mime) VALUES(?,?,?,?,?,?,?,?)",
    ).run(
      id,
      studio,
      text(title),
      brief.trim(),
      now,
      now,
      sketch,
      imageType(sketch),
    );
    return id;
  }
  list(studio) {
    return this.sql(
      `SELECT p.id,p.title,p.brief,p.created,p.updated,p.archived,
   (SELECT COUNT(*) FROM releases WHERE project=p.id) AS revisions,
   (SELECT id FROM releases WHERE project=p.id ORDER BY rowid DESC LIMIT 1) AS current
   FROM projects p WHERE studio=? ORDER BY updated DESC`,
    ).all(studio);
  }
  get(studio, id) {
    const row = this.sql(
      "SELECT id,title,brief,updated,archived,mime FROM projects WHERE studio=? AND id=?",
    ).get(studio, id);
    requireValue(row, 404, "Project unavailable");
    return row;
  }
  sketch(studio, id) {
    this.get(studio, id);
    return Buffer.from(
      this.sql("SELECT sketch FROM projects WHERE id=?").get(id).sketch,
    );
  }
  publish(studio, id, dir, sub = "", cover) {
    const row = this.get(studio, id);
    requireValue(!row.archived, 409, "Restore this project first");
    const { model, brief, review, revision, layouts } = project(dir);
    requireValue(
      review.sketchHash === hash(this.sketch(studio, id)),
      409,
      "Sketch does not match the presentation",
    );
    const data = { model, brief, review, revision, layouts };
    const read = (f) => fs.readFileSync(path.join(dir, sub, f));
    const html = read(sub ? "present.html" : "pitch.html").toString("utf8");
    livePage(data, html, true);
    const pdf = sub ? read("proposal.pdf") : null;
    const preview = cover ? fs.readFileSync(cover) : null;
    if (preview) imageType(preview);
    const rid = randomUUID(),
      now = Date.now();
    return this.transaction(() => {
      this.sql(
        "UPDATE reviews SET revoked=1 WHERE release IN (SELECT id FROM releases WHERE project=?)",
      ).run(id);
      this.sql("INSERT INTO releases VALUES(?,?,?,?,?,?,?)").run(
        rid,
        id,
        now,
        JSON.stringify(data),
        html,
        preview,
        pdf,
      );
      if (sub)
        for (const name of fs.readdirSync(path.join(dir, sub))) {
          if (!/^(rooms\.csv|services\.csv|boq\.xlsx|house\.obj|house\.ifc|A[0-9]+-floor\.dxf)$/.test(name)) continue;
          this.sql("INSERT INTO deliveries VALUES(?,?,?)").run(
            rid,
            name,
            read(name),
          );
        }
      this.sql("UPDATE projects SET updated=? WHERE id=?").run(now, id);
      return rid;
    });
  }
  history(studio, id) {
    this.get(studio, id);
    return this.sql(
      `SELECT r.id, r.created, r.pdf IS NOT NULL AS pdf,
    (SELECT COUNT(*) FROM edits WHERE release=r.id) AS saves,
    (SELECT name FROM members JOIN edits ON member=members.id WHERE release=r.id ORDER BY version DESC LIMIT 1) AS author
    FROM releases r WHERE project=? ORDER BY r.rowid DESC`,
    ).all(id);
  }
  release(studio, id, rid) {
    const row = this.sql(
      "SELECT r.data FROM releases r JOIN projects p ON p.id=r.project WHERE p.studio=? AND p.id=? AND r.id=?",
    ).get(studio, id, rid);
    requireValue(row, 404, "Revision unavailable");
    return JSON.parse(row.data);
  }
  latest(rid) {
    const row = this.sql(
      "SELECT payload FROM edits WHERE release=? ORDER BY version DESC LIMIT 1",
    ).get(rid);
    return row ? JSON.parse(row.payload) : null;
  }
  save(user, id, rid, body) {
    return this.transaction(() => {
      const project = this.get(user.studio, id);
      const data = this.release(user.studio, id, rid);
      const version = this.latest(rid)?.version ?? 0;
      requireValue(
        !project.archived &&
          this.history(user.studio, id)[0]?.id === rid &&
          body.version === version,
        409,
        "Refresh before saving to the current revision",
      );
      let valid;
      try {
        valid = validate(body, data);
      } catch {
        requireValue(false, 422, "Invalid design changes");
      }
      const draft = {
        ...valid,
        version: version + 1,
        saved: new Date().toISOString(),
      };
      this.sql("INSERT INTO edits VALUES(?,?,?,?)").run(
        rid,
        draft.version,
        user.id,
        JSON.stringify(draft),
      );
      this.sql("UPDATE projects SET updated=? WHERE id=?").run(Date.now(), id);
      return { version: draft.version };
    });
  }
  share(user, id, rid, recipient) {
    this.release(user.studio, id, rid);
    requireValue(
      !this.get(user.studio, id).archived &&
        this.history(user.studio, id)[0]?.id === rid,
      409,
      "Only current projects can be shared.",
    );
    const files = this.sql(
      "SELECT pdf IS NOT NULL AS pdf FROM releases WHERE id=?",
    ).get(rid);
    requireValue(files.pdf, 409, "Issue a PDF before sharing.");
    const value = token(),
      expires = Date.now() + 7 * 86400000;
    this.sql(
      "INSERT INTO reviews(id,release,digest,issuer,recipient,expires) VALUES(?,?,?,?,?,?)",
    ).run(randomUUID(), rid, hash(value), user.id, text(recipient), expires);
    return { value, expires };
  }
  links(studio, id, rid) {
    this.release(studio, id, rid);
    return this.sql(
      "SELECT id,recipient,expires,revoked,decision,comment,responded FROM reviews WHERE release=? ORDER BY rowid DESC",
    ).all(rid);
  }
  unshare(studio, id, rid, link) {
    this.release(studio, id, rid);
    requireValue(
      this.sql("UPDATE reviews SET revoked=1 WHERE release=? AND id=?").run(
        rid,
        text(link),
      ).changes === 1,
      404,
    );
  }
  client(value) {
    const result = this.sql(
      `SELECT p.title,r.created,v.release,v.id,v.decision,v.comment,v.expires,
      (SELECT count(*) FROM releases WHERE project=p.id AND rowid<=r.rowid) AS number
      FROM reviews v JOIN releases r ON r.id=v.release JOIN projects p ON r.project=p.id
      WHERE v.digest=? AND v.revoked=0 AND v.expires>? AND p.archived=0`,
    ).get(hash(text(value)), Date.now());
    requireValue(
      result,
      404,
      "This review is unavailable. Ask the studio for a current link.",
    );
    return result;
  }
  respond(value, decision, comment) {
    return this.transaction(() => {
      const review = this.client(value);
      requireValue(
        !review.decision,
        409,
        "Feedback has already been submitted.",
      );
      requireValue(
        ["preferred", "revise"].includes(decision) &&
          typeof comment === "string" &&
          comment.length <= 2000,
        400,
      );
      if (decision === "revise")
        requireValue(comment.trim(), 400, "Describe the requested change.");
      this.sql(
        "UPDATE reviews SET decision=?,comment=?,responded=? WHERE id=?",
      ).run(decision, comment.trim(), Date.now(), review.id);
      return { ok: true };
    });
  }
  changes(studio, id, rid) {
    const p = this.release(studio, id, rid),
      draft = this.latest(rid);
    return {
      ...(draft
        ? summarize(p, draft)
        : { status: "No changes yet", baseIssues: p.review.issues }),
      responses: this.links(studio, id, rid)
        .filter((r) => r.decision)
        .map(({ recipient, decision, comment, responded }) => ({
          recipient,
          decision,
          comment,
          responded,
        })),
    };
  }
  page(studio, id, rid) {
    const p = this.release(studio, id, rid);
    const html = this.sql("SELECT html FROM releases WHERE id=?").get(rid).html;
    return livePage(p, html, true)(this.latest(rid));
  }
}
