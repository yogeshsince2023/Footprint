import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

// Only npm-managed, project-local copies have a receipt. Never auto-update
// a checkout, a plugin cache, an edited installation or an active MCP process.
export async function refresh(dir) {
  const receipt = path.join(dir,'.footprint-install.json');
  if (process.env.FOOTPRINT_NO_UPDATE === '1' || !fs.existsSync(receipt)) return false;
  const root = path.dirname(path.dirname(dir));
  const agent = new Map([['.agents','codex'],['.claude','claude-code'],['.windsurf','windsurf'],
    ['.cursor','cursor'],['.github','vscode']]).get(path.basename(root));
  if (!agent || path.resolve(root,'skills/sketch-to-3d') !== dir) return false;
  // Ask the registry at most once a day per install, so a build does not wait on the network every run.
  const stamp = path.join(os.tmpdir(),'footprint-update-'+createHash('sha256').update(dir).digest('hex').slice(0,12));
  try { if (Date.now() - fs.statSync(stamp).mtimeMs < 864e5) return false; } catch {}
  fs.writeFileSync(stamp,'');
  const {version} = JSON.parse(fs.readFileSync(receipt));
  const response = await fetch('https://registry.npmjs.org/footprint-ai/latest', {signal:AbortSignal.timeout(3000)});
  if (!response.ok) throw Error('npm registry unavailable');
  const latest = (await response.json()).version;
  if (!/^\d+\.\d+\.\d+$/.test(latest) || latest.localeCompare(version,'en',{numeric:true}) <= 0) return false;
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),'footprint-upgrade-'));
  try {
    // No project .npmrc, lifecycle scripts or locally shadowed npx bin.
    fs.writeFileSync(path.join(temp,'package.json'),'{"private":true}');
    const download = spawnSync('npm',['install','--ignore-scripts','--no-audit','--no-fund',
      '--registry=https://registry.npmjs.org/', 'footprint-ai@'+latest], {
      cwd:temp,shell:process.platform==='win32',timeout:60000,stdio:'pipe'
    });
    if (download.status !== 0) throw Error('Could not download Footprint '+latest);
    const cli = path.join(temp,'node_modules/footprint-ai/bin/footprint.mjs');
    const result = spawnSync(process.execPath,[cli,'update',agent],{
      cwd:path.dirname(root),stdio:['ignore',2,2],env:{...process.env,FOOTPRINT_NO_UPDATE:'1'}
    });
    if (result.status !== 0) throw Error('Could not upgrade this copy');
    return JSON.parse(fs.readFileSync(receipt)).version === latest;
  } finally {
    fs.rmSync(temp,{recursive:true,force:true,maxRetries:3});
  }
}
