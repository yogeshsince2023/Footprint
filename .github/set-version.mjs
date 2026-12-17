import fs from 'node:fs';
const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Expected a stable release version');
for (const file of ['package.json','.claude-plugin/plugin.json']) {
  const data = fs.readFileSync(file,'utf8');
  const old = JSON.parse(data).version;
  if (old === version) continue;
  if (version.localeCompare(old,'en',{numeric:true}) < 0) throw Error('Cannot downgrade ' + file);
  const next = data.replace(/"version"\s*:\s*"[^"]+"/, '"version": "' + version + '"');
  if (JSON.parse(next).version !== version) throw Error('Missing version in ' + file);
  fs.writeFileSync(file,next);
}
