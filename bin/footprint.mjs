#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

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
const pkg = fileURLToPath(new URL('../package.json',import.meta.url));
const version = stat(pkg) ? JSON.parse(fs.readFileSync(pkg)).version : '0.0.0';
const marker = '.footprint-install.json';
// Original, unmodified npm archives predate installation receipts.
const legacy = new Map([
  ['7489f27dadd5e107f79da996e0ccfbbfd977f172da63c29d24085b3acdf5b2ed','0.1.0'],
  ['d2c91af11c89254538fb61f36c0bf6f57886ad9adbcde5fa80b3de6076269e78','0.2.0']
]);
function digest(dir) {
  const hash = createHash('sha256');
  function visit(folder, prefix) {
    for (const name of fs.readdirSync(folder).sort()) {
      if (['.venv','__pycache__','.pytest_cache',marker].includes(name)) continue;
      const file = path.join(folder,name);
      const info = stat(file);
      if (info.isDirectory()) visit(file, prefix + name + '/');
      else if (info.isFile()) hash.update(prefix + name + '\0').update(fs.readFileSync(file)).update('\0');
      else throw Error('Unexpected link: ' + file);
    }
  }
  visit(dir,'');
  return hash.digest('hex');
}
function installed(dir) {
  const file = path.join(dir,marker);
  if (!stat(dir)?.isDirectory()) throw Error('Expected a local skill directory: ' + dir);
  const hash = digest(dir);
  if (!stat(file)) return legacy.get(hash);
  if (!stat(file).isFile()) throw Error('Invalid installation marker');
  const saved = JSON.parse(fs.readFileSync(file));
  return saved.hash === hash ? saved.version : null;
}
const skill = root => path.join(root, 'skills', 'sketch-to-3d');
const usage = 'npx footprint-ai install [' + platforms.map(p => p[0]).join('|') +
  ' ...]\nnpx footprint-ai@latest update [agent]\nnpx footprint-ai@latest status\nnpx footprint-ai mcp-config [skill-dir]';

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

function install(selected, update = false) {
  const roots = [...new Set(selected.map(p => p[2]))];
  const files = roots.includes('.claude') ? fs.readdirSync(path.join(source, 'commands')) : [];
  const commands = path.join('.claude', 'commands');
  // Check every destination before writing the first file.
  for (const dir of [...roots, ...roots.map(r => path.dirname(skill(r))), ...(files.length ? [commands] : [])]) {
    const info = stat(dir);
    if (info && !info.isDirectory()) throw Error('Refusing linked or non-directory path: ' + dir);
  }
  const pending = [];
  for (const root of roots) {
    const dest = skill(root);
    if (!stat(dest)) {
      if (update) throw Error('No copy at ' + dest + '. Use install first.');
    } else {
      if (!update) throw Error('Already exists: ' + dest + '. Run npx footprint-ai@latest update');
      const old = installed(dest);
      if (!old) throw Error('Unrecognized or edited skill, left unchanged: ' + dest);
      if (old === version) { console.log(dest + ' is current (' + version + ')'); continue; }
      if (old.localeCompare(version,'en',{numeric:true}) > 0) throw Error('Refusing downgrade from ' + old);
    }
    pending.push(root);
  }
  if (pending.includes('.claude')) for (const f of files) {
    const dest = path.join(commands,f);
    const original = path.join(skill('.claude'),'commands',f);
    if (stat(dest) && !(update && stat(dest).isFile() && stat(original)?.isFile() &&
      fs.readFileSync(dest).equals(fs.readFileSync(original)))) throw Error('Existing command left unchanged: ' + dest);
  }
  for (const root of pending) {
    const target = skill(root);
    const retired = [];
    const copied = [];
    let backup;
    if (update) {
      if (root === '.claude') for (const name of fs.readdirSync(path.join(target,'commands'))) {
        if (files.includes(name)) continue;
        const dest = path.join(commands,name);
        const previous = path.join(target,'commands',name);
        if (stat(dest)?.isFile() && fs.readFileSync(dest).equals(fs.readFileSync(previous))) retired.push(name);
      }
      const dir = '.footprint-backups';
      if (stat(dir) && !stat(dir).isDirectory()) throw Error('Refusing linked backup folder');
      fs.mkdirSync(dir,{recursive:true});
      backup = fs.mkdtempSync(path.join(dir,root.slice(1)+'-'));
      fs.renameSync(target,path.join(backup,'skill'));
      console.log('Previous copy backed up in ' + backup);
    }
    try {
    console.log('Installing ' + selected.filter(p => p[2] === root).map(p => p[1]).join(' + ') + ' in ' + target);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.cpSync(source, target, {
      recursive: true, force: false, errorOnExist: true,
      filter: p => !['.venv', '__pycache__', '.pytest_cache'].includes(path.basename(p))
    });
    const entry = path.join(target, 'scripts', 'sf.mjs');
    const setup = spawnSync(process.execPath, [entry, 'setup', '--here'], { stdio: 'inherit' });
    if (setup.status !== 0) throw Error('Setup stopped. Retry with node ' + entry + ' setup --here');
    if (root === '.claude') {
      fs.mkdirSync(commands,{recursive:true});
      for (const name of retired) fs.renameSync(path.join(commands,name),path.join(backup,name));
      for (const f of files) {
        const dest = path.join(commands,f);
        if (backup && stat(dest)) fs.renameSync(dest,path.join(backup,f));
        fs.copyFileSync(path.join(target,'commands',f),dest,fs.constants.COPYFILE_EXCL);
        copied.push(f);
      }
    }
    fs.writeFileSync(path.join(target,marker), JSON.stringify({version,hash:digest(target)}));
    console.log('Footprint ' + version + ' installed.');
    } catch (error) {
      if (backup) {
        if (stat(target)) fs.renameSync(target,path.join(backup,'failed'));
        fs.renameSync(path.join(backup,'skill'),target);
        if (root === '.claude') for (const f of [...files,...retired]) {
          if (copied.includes(f)) fs.renameSync(path.join(commands,f),path.join(backup,'failed-'+f));
          if (stat(path.join(backup,f))) fs.renameSync(path.join(backup,f),path.join(commands,f));
        }
        throw Error('Previous skill restored. ' + error.message);
      }
      throw error;
    }
  }
}

async function main([command, ...args]) {
  if (command === '--version') return console.log(version);
  if (command === 'update' || command === 'status') {
    const targets = args.length ? parse(args.join(' '),[]) : platforms.filter(p => stat(skill(p[2])));
    if (!targets.length) throw Error('No project copy found. Use npx footprint-ai install');
    if (command === 'status') {
      for (const root of new Set(targets.map(p=>p[2]))) {
        const dir = skill(root);
        console.log(dir, installed(dir) || 'modified or unmanaged', 'installer', version);
      }
      return;
    }
    return install(targets,true);
  }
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
