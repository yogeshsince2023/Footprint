import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { refresh } from "./update.mjs";

test("refresh does nothing without an install receipt or when updates are switched off", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fp-upd-"));
  assert.equal(await refresh(dir), false);
  fs.writeFileSync(path.join(dir, ".footprint-install.json"), "{}");
  process.env.FOOTPRINT_NO_UPDATE = "1";
  assert.equal(await refresh(dir), false);
  delete process.env.FOOTPRINT_NO_UPDATE;
  fs.rmSync(dir, { recursive: true });
});

test("refresh skips copies outside an agent skills folder (no network call)", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fp-upd-"));
  fs.writeFileSync(path.join(dir, ".footprint-install.json"), '{"version":"0.0.1"}');
  assert.equal(await refresh(dir), false);
  fs.rmSync(dir, { recursive: true });
});
