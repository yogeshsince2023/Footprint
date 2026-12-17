// Exercise only the installed files, from an isolated project directory.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, statSync, readFileSync, mkdtempSync } from 'node:fs';
import { join, resolve } from 'node:path';

const skill = resolve('.agents/skills/sketch-to-3d');
const scripts = join(skill, 'scripts');
assert.ok(existsSync(join(scripts, 'cad.mjs')));
assert.ok(!existsSync(join(scripts, 'build_viewer.mjs')));
const model = join(skill, 'assets/templates/two-storey.json');
const tmp = mkdtempSync(resolve('export-test-'));
for (const services of [false, true]) {
  const out = join(tmp, services ? 'with-services' : 'default');
  execFileSync(process.execPath, [
    join(scripts, 'sf.mjs'), 'cad', model, out, ...(services ? ['--services'] : [])
  ], { stdio: 'inherit' });
  for (const file of ['house.glb', 'walk.html', 'capacity.json', 'cad/A001-floor.dxf', 'cad/house.ifc', 'cad/house.obj',
    'cad/boq.xlsx', 'cad/proposal.pdf', 'boq.csv']) {
    assert.ok(statSync(join(out, file)).size > 0, file);
  }
  assert.equal(readFileSync(join(out, 'house.glb')).toString('ascii', 0, 4), 'glTF');
  assert.match(readFileSync(join(out, 'cad/house.ifc'), 'utf8'), /IFCWALL\(/);
  for (const file of ['services.json', 'cad/services.csv']) {
    assert.equal(existsSync(join(out, file)), services, file);
  }
}
console.log('Verified CAD/BIM outputs and opt-in services in', tmp);
