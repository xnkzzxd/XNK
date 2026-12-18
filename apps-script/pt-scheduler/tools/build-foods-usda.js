#!/usr/bin/env node
// Phase AM Wave 5 (Zan 2026-12-18: "about 1,500 common foods"): picks plain, common foods from the USDA
// FoodData Central SR Legacy extract (tools/vendor/usda/sr-legacy.json, public domain, fetched by the workflow
// usda-foods.yml) and writes
//   foods/foods-world.min.json   the world list the app loads beside TKPI for coaches outside Indonesia
//   src/NutrisiDunia.gs          the server copy (name, numbers, portions) so logMyFood counts the same
// Never edit those two by hand; rerun: node apps-script/pt-scheduler/tools/build-foods-usda.js
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(__dirname, 'vendor/usda/sr-legacy.json');
const OUT_JSON = path.join(ROOT, '../../foods/foods-world.min.json');
const OUT_GS = path.join(ROOT, 'src/NutrisiDunia.gs');

// USDA category → [group label shown in the app, how many foods at most]. Categories not listed are left out
// (baby foods, fast food, restaurant foods, regional lists): they are brands or rarely logged.
const CATS = {
  'Vegetables and Vegetable Products': ['Vegetables', 220],
  'Fruits and Fruit Juices': ['Fruit', 160],
  'Dairy and Egg Products': ['Dairy & eggs', 120],
  'Finfish and Shellfish Products': ['Fish & seafood', 110],
  'Legumes and Legume Products': ['Beans & legumes', 90],
  'Cereal Grains and Pasta': ['Grains & pasta', 90],
  'Baked Products': ['Bread & baked', 90],
  'Poultry Products': ['Poultry', 70],
  'Beef Products': ['Meat', 70],
  'Nut and Seed Products': ['Nuts & seeds', 70],
  'Beverages': ['Drinks', 60],
  'Pork Products': ['Meat', 50],
  'Sweets': ['Sweets', 50],
  'Soups, Sauces, and Gravies': ['Soups & sauces', 40],
  'Spices and Herbs': ['Spices & herbs', 40],
  'Fats and Oils': ['Fats & oils', 35],
  'Breakfast Cereals': ['Breakfast cereals', 30],
  'Snacks': ['Snacks', 30],
  'Sausages and Luncheon Meats': ['Meat', 30],
  'Lamb, Veal, and Game Products': ['Meat', 25],
  'Meals, Entrees, and Side Dishes': ['Meals', 25],
  'Fast Foods': ['Meals', 30],
};

const clean = n => String(n).replace(/\s*\((?:Includes|includes) [^)]*\)/g, '').replace(/, broilers or fryers\b/g, '').replace(/\s+/g, ' ').trim();
// Brand names: an all-caps word (KELLOGG'S, MCDONALD'S) or two capitalised words before the first comma
// (Pillsbury Golden Layer …). "Beef, Australian" is fine: the capital comes after the comma.
function branded(n) {
  if (/\b(?!USDA\b)[A-Z]{2,}[A-Z'’]*\b/.test(n.replace(/\b(?:NFS|NS|USDA)\b/g, ''))) return true;
  const head = n.split(',')[0];
  return (head.match(/\b[A-Z][a-z]+/g) || []).length >= 2 || /®|™/.test(n);
}
const r1 = v => Math.round((Number(v) || 0) * 10) / 10;

function allergens(f) {
  const n = f.n.toLowerCase(), a = [];
  if (/\begg/.test(n)) a.push('telur');
  if (f.cat === 'Finfish and Shellfish Products' || /\b(fish|shrimp|crab|lobster|clam|oyster|mussel|squid|tuna|salmon|anchov)/.test(n)) a.push('seafood');
  if (!/coconut/.test(n) && (f.cat === 'Nut and Seed Products' && /\bnuts?\b/.test(n) || /\b(peanut|almond|cashew|walnut|pecan|hazelnut|pistachio|macadamia)/.test(n))) a.push('kacang');
  const dairyWord = /\b(milk|cheese|yogurt|cream|butter|whey)\b/.test(n.replace(/\b(coconut|soy|almond|rice|oat|peanut|sesame|nut|seed|apple|cocoa|shea) (milk|butter|cream)\b/g, ''));
  if ((f.cat === 'Dairy and Egg Products' && !/^egg/.test(n)) || dairyWord) a.push('susu');
  return Array.from(new Set(a));
}
const lactose = f => /\b(milk|cheese|yogurt|cream|ice cream|whey)\b/i.test(f.n) && !/lactose[- ]free|soy|almond|coconut|rice milk|oat/i.test(f.n);

// Common foods first. Staples people log every day get a big head start; then foods with many household measures
// (cup, slice, piece: common ones have many, rare ones one or two), simple preparations and short names.
const STAPLES = [
  /^rice, (white|brown), (long|medium|short)-grain, (regular, |enriched, )?cooked/, /^oats\b|oatmeal|cereals, oats, regular and quick/,
  /^bread, (white|whole-wheat|wheat|rye|multi-grain)/, /^pasta, (cooked|whole-wheat, cooked)/, /^spaghetti, cooked/, /^noodles, (egg|chinese)/,
  /^potatoes, (baked|boiled)/, /^sweet potato, (cooked|raw)/, /^tortillas/, /^couscous|^quinoa|^bulgur/,
  /^chicken, (broilers or fryers, )?(breast|thigh|drumstick|wing), meat only, (cooked|raw)/, /^chicken, ground/,
  /^beef, ground, (85|90|93)% lean/, /^pork, fresh, loin, (tenderloin|center loin)/, /^turkey, (ground|whole, breast)/, /^ham\b|^bacon\b/,
  /^egg, whole, (raw|cooked)/, /^egg, white, raw/, /^milk, (whole|reduced fat|lowfat|nonfat)/, /^yogurt, (greek|plain)/,
  /^cheese, (cheddar|mozzarella|parmesan|cottage|feta|swiss|cream)/, /^butter, (salted|without salt)/, /^cream, /,
  /salmon, atlantic|^fish, tuna, light, canned|tuna, (fresh|yellowfin)|^crustaceans, shrimp|^fish, cod|^fish, tilapia|^fish, sardine/,
  /^beans, (black|kidney|pinto|navy), mature seeds, cooked|^chickpeas|^lentils|^peas, green|^soybeans|^edamame|^tofu, (firm|raw)/,
  /^peanut butter, smooth|^peanuts, all types|^nuts, (almonds|cashew|walnuts|pistachio)|^seeds, (chia|sunflower|flaxseed|pumpkin)/,
  /^(apples|bananas|oranges|grapes|strawberries|blueberries|raspberries|pineapple|mangos|papayas|watermelon|pears|peaches|kiwifruit|avocados|lemons|limes|melons, cantaloupe|cherries|dates)\b, raw/,
  /^(broccoli|spinach|carrots|tomatoes, red|lettuce, (cos|iceberg)|cucumber|onions|peppers, sweet|cabbage|cauliflower|mushrooms, white|zucchini|squash, summer|corn, sweet|kale|green beans|beans, snap|asparagus|garlic|celery)\b/,
  /^oil, (olive|canola|vegetable|coconut|sunflower)|^margarine/, /^sugars?, granulated|^honey$|^jams and preserves|^syrups, maple/,
  /^beverages, coffee, brewed|^beverages, tea, (black|green), brewed|^beverages, (orange juice|carbonated, cola)|^alcoholic beverage, (beer, regular|wine, table)/,
  /^orange juice, raw|^apple juice/, /^fast foods?, (pizza|hamburger|cheeseburger|french fries|chicken)|^pizza/, /^cereals ready-to-eat, (corn flakes|granola)|^granola/,
  /^chocolate, dark|^ice creams, (vanilla|chocolate)|^cookies, chocolate chip/, /^ketchup|^mayonnaise|^sauce, (soy|tomato|pasta)|^salsa|^mustard/,
];
const RARE = /\b(emu|ostrich|babassu|bear|beaver|bison|buffalo|caribou|elk|moose|muskrat|opossum|raccoon|squirrel|seal|walrus|whale|game|proof|tukanaq|variety meats|by-products)\b/i;
const MIXES = /\b(unprepared|dry mix|frozen entree|as purchased|fortified with|imitation|year round average)\b/i;
function score(f) {
  const n = f.n.toLowerCase();
  return (STAPLES.some(r => r.test(n)) ? 20 : 0) + Math.min(6, f.por.length) - f.n.split(',').length +
    (/\b(raw|cooked|boiled|baked|roasted|brewed|grilled|steamed)\b/.test(n) ? 1 : 0) - (MIXES.test(f.n) ? 3 : 0) - (RARE.test(f.n) ? 10 : 0);
}
// "…, with salt" next to "…, without salt": keep only the one without salt.
const saltTwin = n => /\b(with salt|with added salt)\b/i.test(n);

function pick(items) {
  const byCat = {};
  items.forEach(f => {
    if (!CATS[f.cat]) return;
    const n = clean(f.n);
    if (branded(n) || saltTwin(n) || !(f.nut.kal >= 0) || f.nut.p == null || f.nut.l == null || f.nut.k == null) return;
    (byCat[f.cat] = byCat[f.cat] || []).push(Object.assign({}, f, { n }));
  });
  const out = [];
  Object.keys(CATS).forEach(cat => {
    const seen = new Set();
    (byCat[cat] || [])
      // Common foods first: fewer parts, then shorter; then a stable id order.
      .sort((a, b) => score(b) - score(a) || a.n.length - b.n.length || a.fdc - b.fdc)
      .forEach(f => {
        const key = f.n.toLowerCase();
        if (seen.has(key) || seen.size >= CATS[cat][1]) return;
        seen.add(key); out.push(f);
      });
  });
  return out.sort((a, b) => a.n.localeCompare(b.n, 'en'));
}

function item(f) {
  const por = f.por.filter(p => p[1] > 0 && p[1] <= 2000).slice(0, 4).map(p => [String(p[0]).replace(/\s*\([^)]*\)?\s*$/, '').replace(/\s*\([^)]*\)/g, '').slice(0, 32).trim(), r1(p[1])]);
  if (!por.length) por.push(['100 g', 100]);
  // Kept small for phones: no price level, tags or minerals (the menu builder uses TKPI only). a / lak only when set.
  const o = { id: 'U' + f.fdc, n: f.n, g: CATS[f.cat][0], kal: Math.round(f.nut.kal), p: r1(f.nut.p), l: r1(f.nut.l), k: r1(f.nut.k), s: r1(f.nut.s), por, u: 1 };
  const a = allergens(f); if (a.length) o.a = a;
  if (lactose(f)) o.lak = true;
  return o;
}

function build(src) {
  const list = pick(src.items).map(item);
  const json = { v: 1, source: 'USDA FoodData Central, SR Legacy (public domain, U.S. Department of Agriculture). Per 100 g edible portion.', total: list.length, items: list };
  const server = {};
  list.forEach(f => { server[f.id] = { n: f.n, kal: f.kal, p: f.p, l: f.l, k: f.k, por: f.por, u: true }; });
  const gs = '// GENERATED by tools/build-foods-usda.js from the USDA FoodData Central SR Legacy extract (public domain).\n' +
    '// Do not edit by hand. Phase AM Wave 5: world foods for coaches outside Indonesia.\n' +
    'var NUT_FOODS_WORLD = ' + JSON.stringify(server) + ';\n';
  return { json, gs, list };
}

if (require.main === module) {
  const { json, gs, list } = build(JSON.parse(fs.readFileSync(SRC, 'utf8')));
  const check = process.argv.includes('--check');
  const jsonText = JSON.stringify(json) + '\n';
  if (check) {
    const ok = fs.existsSync(OUT_JSON) && fs.readFileSync(OUT_JSON, 'utf8') === jsonText && fs.existsSync(OUT_GS) && fs.readFileSync(OUT_GS, 'utf8') === gs;
    if (!ok) { console.error('foods-world.min.json / NutrisiDunia.gs are stale: run tools/build-foods-usda.js'); process.exit(1); }
    console.log('world foods up to date:', list.length);
  } else {
    fs.writeFileSync(OUT_JSON, jsonText); fs.writeFileSync(OUT_GS, gs);
    const byG = {}; list.forEach(f => { byG[f.g] = (byG[f.g] || 0) + 1; });
    console.log('world foods:', list.length, byG, 'json', jsonText.length, 'bytes');
  }
}
module.exports = { build, branded, pick };
