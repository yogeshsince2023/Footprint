// Run `uv`, and on Windows retry with a plain cache when the default one cannot be used
// (uv fails with "os error 6000", the cache folder cannot be encrypted).
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";

const BAD_CACHE = /os error 6000|could not be encrypted|encrypt/i;

function systemPython() {
  for (const [cmd, pre] of [["python", []], ["python3", []], ["py", ["-3"]]]) {
    const r = spawnSync(cmd, [...pre, "-c", "import sys;print(sys.executable)"], { encoding: "utf8" });
    if (r.status === 0 && r.stdout.trim()) return r.stdout.trim();
  }
  return null;
}

/** Same result shape as spawnSync. stdout streams to the console; stderr is returned in `.stderr`. */
export function uvRun(args, opts = {}) {
  const base = { encoding: "utf8", stdio: ["inherit", "inherit", "pipe"], ...opts };
  let r = spawnSync("uv", args, base);
  if (r.status !== 0 && !r.error && BAD_CACHE.test(r.stderr ?? "")) {
    const home = path.join(os.tmpdir(), "footprint-uv");
    const env = { ...(opts.env ?? process.env), UV_CACHE_DIR: path.join(home, "cache"), UV_PYTHON_INSTALL_DIR: path.join(home, "python") };
    const py = systemPython();
    if (py) env.UV_PYTHON = py;
    r = spawnSync("uv", args, { ...base, env });
    if (r.status === 0) r.retried = true;
  }
  return r;
}
