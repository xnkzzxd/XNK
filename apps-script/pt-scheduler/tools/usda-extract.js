#!/usr/bin/env node
// Phase AM Wave 5: read the USDA FoodData Central "SR Legacy" CSV files (public domain, U.S. Department of
// Agriculture) and write one compact JSON with every food: name, category, nutrients per 100 g and household
// portions. Runs in GitHub Actions (workflow usda-foods.yml), because the USDA host is not reachable from every
// machine. The app list is built from this file by tools/build-foods-usda.js.
//   node tools/usda-extract.js <dir with food.csv …> <out.json>
'use strict';
const fs = require('fs');
const path = require('path');

function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
function table(dir, name) {
  const rows = parseCsv(fs.readFileSync(path.join(dir, name), 'utf8'));
  const head = rows.shift();
  return rows.filter(r => r.length > 1).map(r => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}
// FDC nutrient ids → our short keys (same keys as foods.min.json).
const NUT = { 1008: 'kal', 1003: 'p', 1004: 'l', 1005: 'k', 1079: 's', 1087: 'ca', 1089: 'fe', 1093: 'na', 2000: 'gula' };

function extract(dir) {
  const cats = Object.fromEntries(table(dir, 'food_category.csv').map(r => [r.id, r.description]));
  const foods = new Map();
  table(dir, 'food.csv').forEach(r => foods.set(r.fdc_id, { fdc: Number(r.fdc_id), n: r.description, cat: cats[r.food_category_id] || '', nut: {}, por: [] }));
  table(dir, 'food_nutrient.csv').forEach(r => {
    const k = NUT[r.nutrient_id], f = foods.get(r.fdc_id);
    if (k && f && r.amount !== '') f.nut[k] = Math.round(Number(r.amount) * 100) / 100;
  });
  const units = fs.existsSync(path.join(dir, 'measure_unit.csv')) ? Object.fromEntries(table(dir, 'measure_unit.csv').map(r => [r.id, r.name])) : {};
  table(dir, 'food_portion.csv').forEach(r => {
    const f = foods.get(r.fdc_id), g = Number(r.gram_weight);
    if (!f || !(g > 0)) return;
    const unit = units[r.measure_unit_id] && units[r.measure_unit_id] !== 'undetermined' ? units[r.measure_unit_id] : '';
    const desc = [r.amount && r.amount !== '' ? Number(r.amount) : '', unit, r.modifier || r.portion_description || ''].filter(x => x !== '').join(' ').replace(/\s+/g, ' ').trim();
    if (desc) f.por.push([desc, Math.round(g * 10) / 10]);
  });
  return [...foods.values()].filter(f => f.nut.kal != null).sort((a, b) => a.fdc - b.fdc);
}

if (require.main === module) {
  const [dir, out] = process.argv.slice(2);
  if (!dir || !out) { console.error('usage: usda-extract.js <csv dir> <out.json>'); process.exit(1); }
  const list = extract(dir);
  fs.writeFileSync(out, JSON.stringify({ source: 'USDA FoodData Central, SR Legacy (public domain)', total: list.length, items: list }) + '\n');
  console.log('foods:', list.length);
}
module.exports = { parseCsv, extract };
