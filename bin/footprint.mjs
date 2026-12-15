#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const platforms = [
  ['codex', 'Codex', '.agents', 'codex', '.codex'],
  ['claude-code', 'Claude Code', '.claude', 'claude', '.claude'],
  ['antigravity', 'Antigravity', '.agents', 'antigravity', '.gemini/antigravity'],
  ['cursor', 'Cursor', '.cursor', 'cursor', '.cursor'],
  ['windsurf', 'Windsurf', '.windsurf', 'windsurf', '.windsurf'],
  ['vscode', 'VS Code / Copilot', '.github', 'code', '.vscode'],
];
const source = fileURLToPath(new URL('../.claude/skills/sketch-to-3d/', import.meta.url));
const stat = p => fs.lstatSync(p, { throwIfNoEntry: false });
const skill = root => path.join(root, 'skills', 'sketch-to-3d');
const usage = 'npx footprint-ai install [' + platforms.map(p => p[0]).join('|') +
  ' ...]\nnpx footprint-ai mcp-config [skill-dir]';

function detected([id, , root, cli, config]) {
  const home = os.homedir();
  if (stat(path.join(home, config)) || (id === 'codex' && process.env.CODEX_HOME && stat(process.env.CODEX_HOME))) return true;
  // Shared folders such as .agents and .github do not identify an application.
  if (id === 'vscode' ? stat('.vscode') : root !== '.agents' && stat(root)) return true;
  const dirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  const suffixes = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', '.ps1'] : [''];
  return dirs.some(d => suffixes.some(ext => {
    const file = path.join(d.replace(/^"|"$/g, ''), cli + ext);
    try {
      fs.accessSync(file, fs.constants.X_OK);
      return fs.statSync(file).isFile();
    } catch { return false; }
  }));
}

function parse(input, found) {
  const selection = input.trim().toLowerCase();
  if (selection === 'all') return platforms;
  if (selection === 'detected') {
    if (!found.length) throw Error('No platforms detected. Choose by number or name.');
    return found;
  }
  return [...new Set(selection.split(/[,\s]+/).map(token => {
    const match = platforms.find(([id], i) => id === token || String(i + 1) === token);
    if (!match) throw Error('Unknown platform "' + token + '". Choose 1–6 or a platform ID.');
    return match;
  }))];
}

async function choose(found) {
  console.log('\nFootprint • Install in ' + process.cwd());
  platforms.forEach((p, i) => console.log('  ' + (i + 1) + '. ' + p[1] +
    (found.includes(p) ? ' [detected]' : '') + '  ' + skill(p[2]) +
    (stat(skill(p[2])) ? ' [exists]' : '')));
  console.log('Detection uses local commands and settings folders. Codex and Antigravity share one copy.');
  if (!found.length) console.log('No platforms detected. You can still choose manually.');
  const prompt = () => process.stdout.write('Choose numbers (1,2), detected, or all. Enter cancels > ');
  const lines = readline.createInterface({ input: process.stdin, output: process.stdout });
  lines.on('SIGINT', () => lines.close());
  try {
    prompt();
    for await (const line of lines) {
      if (!line.trim() || /^(q|cancel)$/i.test(line.trim())) break;
      try { return parse(line, found); }
      catch (e) { console.log(e.message); prompt(); }
    }
  } finally { lines.close(); }
  console.log('Cancelled. No changes made.');
  return [];
}

function install(selected) {
  const roots = [...new Set(selected.map(p => p[2]))];
  const files = roots.includes('.claude') ? fs.readdirSync(path.join(source, 'commands')) : [];
  const commands = path.join('.claude', 'commands');
  // Check every destination before writing the first file.
  for (const dir of [...roots, ...roots.map(r => path.dirname(skill(r))), ...(files.length ? [commands] : [])]) {
    const info = stat(dir);
    if (info && !info.isDirectory()) throw Error('Refusing linked or non-directory path: ' + dir);
  }
  for (const dest of [...roots.map(skill), ...files.map(f => path.join(commands, f))]) {
    if (stat(dest)) throw Error('Already exists, leaving project unchanged: ' + dest + '. Select only new destinations.');
  }
  for (const root of roots) {
    const target = skill(root);
    console.log('Installing ' + selected.filter(p => p[2] === root).map(p => p[1]).join(' + ') + ' in ' + target);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.cpSync(source, target, {
      recursive: true, force: false, errorOnExist: true,
      filter: p => !['.venv', '__pycache__', '.pytest_cache'].includes(path.basename(p))
    });
    if (root === '.claude') {
      fs.mkdirSync(commands, { recursive: true });
      for (const f of files) fs.copyFileSync(path.join(target, 'commands', f), path.join(commands, f), fs.constants.COPYFILE_EXCL);
    }
    const entry = path.join(target, 'scripts', 'sf.mjs');
    const setup = spawnSync(process.execPath, [entry, 'setup', '--here'], { stdio: 'inherit' });
    if (setup.status !== 0) throw Error('Setup stopped. Retry with node ' + entry + ' setup --here');
  }
}

async function main([command, ...args]) {
  if (command === 'mcp-config') {
    const dir = args[0] || platforms.map(p => skill(p[2])).find(d => stat(path.join(d, 'scripts', 'sf.mjs'))) || skill('.claude');
    const entry = path.resolve(dir, 'scripts', 'sf.mjs');
    console.log(JSON.stringify({ mcpServers: { footprint: { command: 'node', args: [entry, 'mcp'] } } }, null, 2));
    return;
  }
  if (!command || command === '--help' || args.includes('--help')) return console.log(usage);
  if (command !== 'install') throw Error(usage);
  const found = platforms.filter(detected);
  const selected = args.length ? parse(args.join(' '), found) : await choose(found);
  if (selected.length) install(selected);
}
main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 1; });
