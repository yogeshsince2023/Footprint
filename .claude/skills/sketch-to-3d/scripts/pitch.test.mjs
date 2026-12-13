import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

test("build keeps the editor separate and embeds a standalone client review", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "footprint-review-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const here = (name) => fileURLToPath(new URL(name, import.meta.url));
  const viewer = join(dir, "editor.html");
  const pitch = join(dir, "pitch.html");
  const brief = join(dir, "brief.json");
  writeFileSync(brief, JSON.stringify({reviewPoints:["Confirm <door> position"]}));
  const build = spawnSync(process.execPath, [
    here("./build_viewer.mjs"), here("../assets/templates/single-storey.json"),
    viewer, "--pitch", pitch, "--brief-json", brief, "--no-site", "--no-exterior",
  ], { encoding: "utf8" });
  assert.equal(build.status, 0, build.stderr);
  const client = readFileSync(pitch, "utf8");
  assert.doesNotMatch(readFileSync(viewer, "utf8"), /id="mast"/);
  assert.match(client, /id="mast"/);
  assert.match(client, /id="downloadReview"/);
  assert.match(client, /Confirm \\u003cdoor> position/);
  assert.doesNotMatch(client, /<script[^>]*\bsrc=|<link[^>]*stylesheet/i);
  const script = client.split('<script type="module">')[1].split("</script>")[0];
  const syntax = spawnSync(process.execPath, ["--check", "--input-type=module"], {
    input: script, encoding: "utf8",
  });
  assert.equal(syntax.status, 0, syntax.stderr.slice(-500));
});
