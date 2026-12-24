'use strict';
// Phase AP (T-3600): how-to steps for the program file. tools/langkah/*.txt → exercises/langkah.min.json.
// Text format per exercise: "<id> <name>" then three "- " lines (Indonesian) and three "= " lines (English).
// Files 01–08 shorten exercises/howto.min.json (or the library's own cues); 50–60 are written from each exercise's
// animation. Sources: docs/programfile/Langkah.md; never add a claim without one.
// Run: node apps-script/pt-scheduler/tools/build-langkah.js
const fs = require('fs');
const path = require('path');
const EX = path.join(__dirname, '..', '..', '..', 'exercises');
const OUT = path.join(EX, 'langkah.min.json');
const MAX = 90;

function parse(dir) {
  const out = {}, errors = [];
  for (const f of fs.readdirSync(dir).filter(x => /\.txt$/.test(x)).sort()) {
    let cur = '';
    fs.readFileSync(path.join(dir, f), 'utf8').split('\n').forEach((line, i) => {
      if (!line.trim()) return;
      const at = f + ':' + (i + 1);
      const m = /^([-=]) (.+)$/.exec(line);
      if (!m) { cur = line.split(' ')[0]; if (out[cur]) errors.push(at + ' ' + cur + ' appears twice'); out[cur] = [[], []]; return; }
      if (m[2].length > MAX) errors.push(at + ' longer than ' + MAX + ' characters');
      out[cur][m[1] === '-' ? 0 : 1].push(m[2].trim());
    });
  }
  return { out, errors };
}
function build() {
  const { out, errors } = parse(path.join(__dirname, 'langkah'));
  const ids = new Set(JSON.parse(fs.readFileSync(path.join(EX, 'exercises.min.json'), 'utf8')).items.map(x => x.id));
  for (const id of Object.keys(out)) {
    if (!ids.has(id)) errors.push(id + ' is not in the library');
    if (out[id][0].length !== 3 || out[id][1].length !== 3) errors.push(id + ' needs exactly 3 + 3 lines');
  }
  if (errors.length) throw new Error(errors.join('\n'));
  return JSON.stringify(Object.fromEntries(Object.keys(out).sort().map(k => [k, out[k]])));
}
module.exports = { build, OUT, MAX };
if (require.main === module) { const s = build(); fs.writeFileSync(OUT, s); console.log(Object.keys(JSON.parse(s)).length + ' exercises → exercises/langkah.min.json'); }
