#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOTS = {
  codex: ".agents",
  antigravity: ".agents",
  "claude-code": ".claude",
  cursor: ".cursor",
  windsurf: ".windsurf",
};

const [command, agent, ...extra] = process.argv.slice(2);
if (command === "mcp-config") {
  const dir = path.resolve(agent || ".claude/skills/sketch-to-3d");
  const entry = path.join(dir, "scripts", "sf.mjs");
  console.log(JSON.stringify({
    mcpServers: {
      footprint: {
        command: "node",
        args: [entry, "mcp"],
      },
    },
  }, null, 2));
  process.exit(0);
}
if (command !== "install" || !ROOTS[agent] || extra.length) {
  console.log("Usage: footprint install <codex|claude-code|antigravity|cursor|windsurf> | footprint mcp-config [skill-dir]");
  process.exit(command && command !== "--help" ? 1 : 0);
}

const source = fileURLToPath(new URL('../.claude/skills/sketch-to-3d/', import.meta.url));
const root = ROOTS[agent];
const target = path.join(root, 'skills', 'sketch-to-3d');
const commands = path.join(root, 'commands');
const files = agent === 'claude-code' ? fs.readdirSync(path.join(source, 'commands')) : [];
const stat = p => fs.lstatSync(p, { throwIfNoEntry: false });
for (const dir of [root, path.dirname(target), ...(files.length ? [commands] : [])]) {
  if (stat(dir)?.isSymbolicLink()) {
    console.error('Refusing to install through a linked directory:', dir);
    process.exit(1);
  }
}
for (const dest of [target, ...files.map(f => path.join(commands, f))]) {
  if (stat(dest)) {
    console.error('Already exists, leaving project unchanged:', dest);
    process.exit(1);
  }
}
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.cpSync(source, target, {
  recursive: true, force: false, errorOnExist: true,
  filter: p => !['.venv', '__pycache__', '.pytest_cache'].includes(path.basename(p))
});
if (files.length) fs.mkdirSync(commands, { recursive: true });
for (const f of files) {
  fs.copyFileSync(path.join(target, 'commands', f), path.join(commands, f), fs.constants.COPYFILE_EXCL);
}
const entry = path.join(target, 'scripts', 'sf.mjs');
const setup = spawnSync(process.execPath, [entry, 'setup', '--here'], { stdio: 'inherit' });
if (setup.status !== 0) {
  console.error('To retry setup, run: node ' + entry + ' setup --here');
  process.exit(1);
}
