#!/usr/bin/env node
// Adds sugar, and fibre / sodium where TKPI has none, to the food data (T-3846).
//   node apps-script/pt-scheduler/tools/build-mikro.js
// Reads foods/foods.min.json (run build-foods.js first when TKPI changes), tools/foods-gizi.json (USDA values, copied) and the
// recipes in tools/foods-curated.json. Writes back foods.min.json: gu = total sugar, gt = free sugar, mi = fields filled from
// USDA, null = not known. Idempotent. The server does not need these: only the meal plan editor and the client's plan show them.
// Rules: sugar can never be more than the food's own carbohydrate; a food with <= 0.5 g carbohydrate has no sugar; a recipe is
// computed from its ingredients only when every ingredient is known. An unknown value stays null, never 0.
'use strict';
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../../..');
const r1 = v => v == null ? null : Math.round(v * 10) / 10;

function micro(lib, map, curated) {
  const byId = {};
  lib.items.forEach(f => { (f.mi || []).forEach(k => { f[k] = null; }); delete f.mi; delete f.gu; delete f.gt; byId[f.id] = f; });
  const add = (rule, g) => g == null ? null : rule === 'semua' ? g : Math.min(Number(rule) || 0, g);
  const of = function (id, karbo) {
    const d = map.langsung[id], m = map.peta[id], u = m && map.usda[m.usda];
    if (m && !u) throw new Error('USDA row missing: ' + m.usda);
    let g = d ? (d.g === 'karbo' ? karbo : d.g) : u ? u.g : karbo != null && karbo <= 0.5 ? 0 : null;
    if (g != null && karbo != null) g = Math.min(g, karbo);
    return { g: g, t: g == null && map.polos.indexOf(id) !== -1 ? 0 : add((d || m || {}).tambah, g), u: m && m.isi !== false ? u : null };
  };
  lib.items.forEach(function (f) {
    if (f.r) return;
    const x = of(f.id, f.k), mi = [];
    if (x.u) [['s', 's'], ['na', 'na']].forEach(function (k) { if (f[k[0]] == null && x.u[k[1]] != null) { f[k[0]] = r1(x.u[k[1]]); mi.push(k[0]); } });
    if (f.s == null && /^(Lauk hewani|Ikan & seafood|Telur & susu)$/.test(f.g) && f.k <= 0.5) { f.s = 0; mi.push('s'); }   // hewani polos: tanpa serat
    f.gu = r1(x.g); f.gt = r1(x.t);
    if (mi.length) f.mi = mi;
  });
  curated.resep.forEach(function (c) {
    const f = byId[c[0]]; if (!f) return;
    let g = 0, t = 0; const w = c[3][0][1];
    c[6].forEach(function (b) {
      const known = byId[b[0]], x = known ? { g: known.gu, t: known.gt } : of(b[0], null);
      g = g == null || x.g == null ? null : g + x.g * b[1] / w;
      t = t == null || x.t == null ? null : t + x.t * b[1] / w;
    });
    f.gu = r1(g); f.gt = r1(t);
  });
  Object.keys(map.peta).concat(Object.keys(map.langsung), map.polos).forEach(function (id) { if (!byId[id] && !curated.resep.some(c => c[6].some(b => b[0] === id))) throw new Error('unknown food id in foods-gizi.json: ' + id); });
  lib.v = 4;
  lib.gizi = 'Gula, dan serat/natrium di mi: USDA FoodData Central SR Legacy 2018 (CC0). gu = gula total, gt = gula tambahan.';
  return lib;
}
module.exports = { micro };

if (require.main === module) {
  const read = p => JSON.parse(fs.readFileSync(p, 'utf8')), dest = path.join(root, 'foods/foods.min.json');
  const out = micro(read(dest), read(path.join(__dirname, 'foods-gizi.json')), read(path.join(__dirname, 'foods-curated.json')));
  fs.writeFileSync(dest, JSON.stringify(out));
  const n = k => out.items.filter(f => f[k] != null).length;
  console.log(out.items.length + ' foods: serat ' + n('s') + ', natrium ' + n('na') + ', gula ' + n('gu') + ', gula tambahan ' + n('gt'));
}
