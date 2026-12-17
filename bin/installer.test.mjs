import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

function fixture(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'footprint test '));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const cwd = path.join(base, 'project');
  const file = (name, body = '') => {
    const dest = path.join(base, name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, body, { mode: 0o755 });
  };
  fs.mkdirSync(cwd);
  file('package.json', JSON.stringify({version:'0.3.0'}));
  fs.mkdirSync(path.join(base, 'bin'));
  fs.copyFileSync(new URL('footprint.mjs', import.meta.url), path.join(base, 'bin/footprint.mjs'));
  const skill = '.claude/skills/sketch-to-3d/';
  file(skill + 'SKILL.md', 'test');
  file(skill + 'commands/plan.md', 'command');
  file(skill + 'scripts/sf.mjs', 'console.log("SETUP", process.argv.slice(2).join(" "));');
  const run = (input, ...args) => spawnSync(process.execPath, [path.join(base, 'bin/footprint.mjs'), ...args], {
    cwd, encoding: 'utf8', input, env: {
      ...process.env, HOME: cwd, USERPROFILE: cwd, CODEX_HOME: '', PATH: path.join(base, 'bin'),
      ...(process.platform === 'win32' ? { Path: path.join(base, 'bin') } : {})
    }
  });
  return { run, file, cwd, base };
}

test('no detection, invalid choice, cancellation and closed stdin write nothing', t => {
  const {run, cwd} = fixture(t);
  const result = run('detected\n7\n\n', 'install');
  assert.equal(result.status, 0);
  assert.match(result.stdout, /No platforms detected/);
  assert.match(result.stdout, /Unknown platform/);
  assert.match(result.stdout, /Cancelled/);
  assert.equal(run('', 'install').status, 0);
  assert.equal(run('', 'install', 'constructor').status, 1);
  assert.deepEqual(fs.readdirSync(cwd), []);
});

test('local markers and PATH detect platforms without running commands', t => {
  const {run, file, cwd} = fixture(t);
  file('project/.codex/config.toml');
  file('project/.gemini/antigravity/settings');
  file('bin/' + (process.platform === 'win32' ? 'cursor.cmd' : 'cursor'));
  const result = run('detected\n', 'install');
  assert.equal(result.status, 0, result.stderr);
  for (const label of ['Codex', 'Cursor', 'Antigravity']) assert.ok(result.stdout.includes(label + ' [detected]'));
  assert.deepEqual(fs.readdirSync(cwd).sort(), ['.agents', '.codex', '.cursor', '.gemini']);
  assert.equal(result.stdout.match(/SETUP setup --here/g).length, 2);
  const cfg = JSON.parse(run('', 'mcp-config').stdout);
  assert.ok(fs.existsSync(cfg.mcpServers.footprint.args[0]));
});

test('all six platforms use five destinations and only Claude gets commands', t => {
  const {run, cwd} = fixture(t);
  const result = run('all\n', 'install');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.match(/SETUP/g).length, 5);
  for (const root of ['.agents', '.claude', '.windsurf', '.cursor', '.github']) {
    assert.ok(fs.existsSync(path.join(cwd, root, 'skills/sketch-to-3d/SKILL.md')));
    assert.equal(fs.existsSync(path.join(cwd, root, 'commands/plan.md')), root === '.claude');
  }
});

test('manual multi-select, deduplication and legacy explicit names', t => {
  const {run, cwd} = fixture(t);
  assert.equal(run('0\n1,3 1\n', 'install').status, 0);
  assert.deepEqual(fs.readdirSync(cwd), ['.agents']);
  assert.equal(run('', 'install', 'claude-code', 'cursor').status, 0);
  assert.equal(run('', 'install', 'cursor').status, 1);
});

test('later conflicts block all writes and preserve local commands', t => {
  const {run, file, cwd} = fixture(t);
  file('project/.claude/commands/plan.md', 'mine');
  assert.equal(run('1,2\n', 'install').status, 1);
  assert.equal(fs.readFileSync(path.join(cwd, '.claude/commands/plan.md'), 'utf8'), 'mine');
  assert.deepEqual(fs.readdirSync(cwd), ['.claude']);
});

test('linked roots are rejected before installation', t => {
  const {run, cwd, base} = fixture(t);
  fs.symlinkSync(base, path.join(cwd, '.cursor'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal(run('', 'install', 'cursor').status, 1);
  assert.equal(fs.existsSync(path.join(base, 'skills')), false);
});

test('upgrade protects edits and backs up the previous copy before replacing it', t => {
  const {run,file,cwd} = fixture(t);
  const target = '.agents/skills/sketch-to-3d/';
  assert.equal(run('','install','codex').status,0);
  file('package.json', JSON.stringify({version:'0.3.1'}));
  file('.claude/skills/sketch-to-3d/SKILL.md','new');
  file('project/'+target+'SKILL.md','custom');
  assert.equal(run('','update').status,1);
  assert.equal(fs.readFileSync(path.join(cwd,target,'SKILL.md'),'utf8'),'custom');
  file('project/'+target+'SKILL.md','test');
  assert.equal(run('','update').status,0);
  assert.match(run('','status').stdout,/0\.3\.1 installer 0\.3\.1/);
  assert.equal(fs.readFileSync(path.join(cwd,target,'SKILL.md'),'utf8'),'new');
  const dir = path.join(cwd,'.footprint-backups');
  assert.equal(fs.readFileSync(path.join(dir,fs.readdirSync(dir)[0],'skill/SKILL.md'),'utf8'),'test');
  file('package.json', JSON.stringify({version:'0.3.2'}));
  file('.claude/skills/sketch-to-3d/scripts/sf.mjs','process.exit(1)');
  assert.equal(run('','update').status,1);
  assert.match(run('','status').stdout,/0\.3\.1 installer 0\.3\.2/);
});
