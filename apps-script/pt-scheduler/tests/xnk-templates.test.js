'use strict';
// Fase AI (T-2930, T-2931): Template XNK — checks from docs/gerakan/Template.md §6, coach apply / copy, Jelajahi,
// and the auto program starting from a template (auto:2).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { seededEnv } = require('./fixtures');
const { build } = require('../tools/build-templates');

const j = x => JSON.parse(JSON.stringify(x));
const ROOT = path.join(__dirname, '..');
const DATA = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'program-templates.json'), 'utf8'));
const VOL = { 'pemula-banget': [6, 8], pemula: [8, 12], menengah: [12, 20], lanjutan: [14, 20] };
const BIG = ['quads', 'glutes', 'hamstrings', 'pectorals', 'lats', 'upper back', 'delts'];
const SPECIAL = ['hamil', 'remaja', 'lansia'];

test('TemplateData.gs is generated from tools/program-templates.json and is up to date', () => {
  assert.equal(fs.readFileSync(path.join(ROOT, 'src', 'TemplateData.gs'), 'utf8'), build());
  assert.equal(DATA.templates.length, 30);
});

test('§6.1–6.4: every template resolves for its profiles, inside the level range, ≤ 6 exercises, ≤ 10 direct sets, ≤ 75 min', () => {
  const env = seededEnv();
  const probs = [];
  DATA.templates.forEach(t => {
    const special = (t.flags || []).some(f => SPECIAL.includes(f));
    const level = special ? 'pemula-banget' : t.level;
    let [lo, hi] = VOL[level];
    if ((t.flags || []).includes('minimal')) lo = 4;
    (t.equip || ['full', 'katalog', 'dumbbell', 'badan']).forEach(prof => {
      const tt = env.call('_tplById_', t.id);
      const all = env.call('_gymCatalog_');
      const avoid = (t.flags || []).includes('hamil') ? ['hamil'] : [];
      const ctx = { prof, rank: env.call('_tplRank_', t.level), all, eligible: env.call('_pgenEligible_', all, t.level, avoid), avoid, tukar: {} };
      const r = j(env.call('_tplResolve_', tt, ctx));
      const tag = t.id + '/' + prof;
      if (prof !== 'katalog') r.dropped.forEach(x => { if (DATA.slots[x.slot].r === 'compound') probs.push(tag + ' drops compound ' + x.slot); });
      const v = {}, direct = {};
      r.days.forEach(d => {
        const lifts = d.items.filter(it => it.pola !== 'kardio');
        if (lifts.length > 6) probs.push(tag + ' ' + d.hari + ' has ' + lifts.length + ' exercises');
        const perDay = {};
        lifts.forEach(it => {
          it.ex.utama.forEach(m => { v[m] = (v[m] || 0) + it.sets; direct[m] = (direct[m] || 0) + it.sets; perDay[m] = (perDay[m] || 0) + it.sets; });
          it.ex.pendukung.forEach(m => { v[m] = (v[m] || 0) + it.sets * 0.5; });
          if (special) assert.notEqual(it.kind, 'interval', tag + ': no intervals in light mode');
        });
        Object.keys(perDay).forEach(m => { if (perDay[m] > 10) probs.push(tag + ' ' + d.hari + ' ' + m + ' ' + perDay[m] + ' direct sets'); });
        const min = env.call('_pgenMinutes_', d, level, t.goal, special);
        if (min > 75) probs.push(tag + ' ' + d.hari + ' ' + min + ' min');
      });
      if (prof === 'katalog') return;   // §6.3: only reported; Rule 5 tops it up
      BIG.forEach(m => { if (direct[m] && (v[m] || 0) < lo - 0.01) probs.push(tag + ' ' + m + ' ' + v[m] + ' < ' + lo); });
      Object.keys(direct).forEach(m => { if (direct[m] > hi + 0.01) probs.push(tag + ' ' + m + ' direct ' + direct[m] + ' > ' + hi); });
    });
  });
  assert.deepEqual(probs, []);
});

test('§6.5: pull sets ≥ 0.85 × push sets in every template', () => {
  DATA.templates.forEach(t => {
    let push = 0, pull = 0;
    t.d.forEach(([, list]) => list.forEach(([code, n]) => { const s = DATA.slots[code]; if (/^dorong/.test(s.c)) push += n; if (/^tarik/.test(s.c) || s.f === 'rear-delt') pull += n; }));
    assert.ok(pull >= 0.85 * push, t.id + ' pull ' + pull + ' push ' + push);
  });
});

test('§6.6: every source code exists in Sumber.md, Rules.md or Otot.md', () => {
  const docs = ['../../../docs/gerakan/Sumber.md', '../../../docs/program/Rules.md', '../../../docs/gerakan/Otot.md'].map(p => fs.readFileSync(path.join(__dirname, p), 'utf8')).join('\n');
  DATA.templates.forEach(t => (t.src || []).forEach(code => assert.ok(docs.includes('[' + code + ']') || docs.includes('| ' + code + ' |') || docs.includes('**' + code + '**'), t.id + ': source ' + code)));
});

test('§6.7: special-group templates have no intervals; pregnancy never resolves a lift marked "hamil"', () => {
  const env = seededEnv();
  DATA.templates.filter(t => (t.flags || []).some(f => SPECIAL.includes(f))).forEach(t => t.d.forEach(([, list]) => list.forEach(([code]) => assert.notEqual(DATA.slots[code].kind, 'interval', t.id))));
  const all = j(env.call('_gymCatalog_'));
  const banned = all.filter(x => x.hindari.includes('hamil'));
  ['full', 'katalog', 'dumbbell', 'badan'].forEach(prof => {
    const pv = j(env.call('_tplPreview_', env.call('_tplById_', 'preg2'), prof, true));
    pv.days.forEach(d => d.items.forEach(it => assert.ok(!banned.some(b => b.nama === it.gerakan || (b.exId && b.exId === it.exId)), prof + ': ' + it.gerakan)));
  });
});

test('_tplPick_: level, goal, days, focus and special groups choose the template', () => {
  const env = seededEnv();
  const pick = c => { const t = env.call('_tplPick_', Object.assign({ prof: 'katalog', level: 'pemula', goal: 'otot', days: 3, focus: [], special: [], light: false }, c)); return t ? t.id : null; };
  assert.equal(pick({}), 'fb3-beginner');
  assert.equal(pick({ light: true }), 'fb3-starter');
  assert.equal(pick({ goal: 'kekuatan' }), 'str3-beginner');
  assert.equal(pick({ goal: 'fatloss' }), 'fl3-beginner');
  assert.equal(pick({ goal: 'bugar', level: 'pemula-banget' }), 'fit3-starter');
  assert.equal(pick({ goal: 'kekuatan', level: 'pemula-banget', days: 2 }), 'fb2-starter', 'no strength template for starters → muscle');
  assert.equal(pick({ focus: ['glutes'] }), 'glute3-beginner');
  assert.equal(pick({ level: 'menengah', days: 6 }), 'ppl6-int');
  assert.equal(pick({ level: 'menengah', days: 5 }), 'ulf5-int');
  assert.equal(pick({ level: 'lanjutan', days: 4, goal: 'kekuatan' }), 'str4-adv');
  assert.equal(pick({ days: 2, durasi: 30 }), 'min2', 'short sessions get the minimal dose');
  assert.equal(pick({ days: 2, durasi: 45 }), 'fb2-beginner');
  assert.equal(pick({ special: ['lansia'], days: 3 }), 'senior3');
  assert.equal(pick({ special: ['lansia', 'hamil'], days: 3 }), 'preg2', 'pregnancy first, nearest days below');
  assert.equal(pick({ special: ['remaja'], days: 4 }), 'teen3');
  assert.equal(pick({ prof: 'badan', rumahan: true, level: 'pemula' }), 'home3-beginner');
  assert.equal(pick({ prof: 'badan', rumahan: true, level: 'pemula-banget' }), 'home3-starter');
  assert.equal(pick({ days: 1 }), null);
});

test('auto program (auto:2) starts from a template, says why, and keeps catalog exercises', () => {
  const env = seededEnv();
  env.props.PROGRAM_AUTO_ENABLED = 'true';
  const row = env.call('_memberRowOrThrow_', 'PT-A').row;
  const c = j(env.call('_pgCompute_', row, { level: 'pemula', hari: 3, durasi: 60, tujuan: 'otot', auto: true }));
  assert.ok(c.res.template, 'a template is used');
  assert.equal(c.res.version, 'auto:2');
  assert.ok(c.res.why.some(w => /^Template: /.test(w)));
  const names = new Set(j(env.call('_gymCatalog_')).map(x => x.nama));
  c.res.days.forEach(d => d.items.forEach(it => assert.ok(names.has(it.gerakan), it.gerakan + ' comes from the catalog')));
  assert.ok(c.res.days.every(d => d.items.filter(it => it.jenis !== 'waktu').length <= 6));
  // Switched off: the old split comes back.
  env.props.PROGRAM_TPL_ENABLED = 'false';
  const c2 = j(env.call('_pgCompute_', row, { level: 'pemula', hari: 3, durasi: 60, tujuan: 'otot', auto: true }));
  assert.equal(c2.res.template, null);
});

test('auto program at home (rumahan) uses bodyweight and band choices, never gym machines', () => {
  const env = seededEnv();
  const row = env.call('_memberRowOrThrow_', 'PT-A').row;
  const res = j(env.call('_pgenProgram_', { profile: { level: 'pemula', hari: 3, durasi: 60, tujuan: 'otot' }, catalog: env.call('_gymCatalog_'), safety: { light: false, reasons: [] }, absenceDays: 0, templates: true, flags: ['rumahan'] }));
  assert.equal(res.template.id, 'home3-beginner');
  assert.equal(res.template.equip, 'badan');
  res.days.forEach(d => d.items.forEach(it => assert.ok(!/Machine|Cable|\(45°\)/.test(it.gerakan), it.gerakan)));
  assert.ok(row);
});

test('coach: list and preview, apply needs a confirm over an existing program, copy makes an editable template', () => {
  const env = seededEnv();
  const tok = env.adminToken();
  const l = j(env.call('getXnkTemplates', tok, {}));
  assert.equal(l.templates.length, 30);
  assert.equal(l.equip, 'katalog');
  assert.equal(l.explore, false);
  const pv = j(env.call('getXnkTemplates', tok, { id: 'fb3-beginner', equip: 'dumbbell' })).preview;
  assert.equal(pv.days.length, 3);
  assert.ok(pv.days[0].items.every(it => it.repMin && it.set));
  assert.ok(pv.volume.quads >= 8);
  assert.throws(() => env.call('getXnkTemplates', tok, { id: 'str3-beginner', equip: 'badan' }), /tidak tersedia/);
  env.call('_programWrite_', 'PT-A', null, [{ hari: 'Hari A', items: [{ gerakan: 'Squat', set: 3, rep: '10' }] }]);
  assert.throws(() => env.call('applyXnkTemplate', tok, 'PT-A', 'fb3-beginner', 'full'), /sudah punya program/);
  const r = j(env.call('applyXnkTemplate', tok, 'PT-A', 'fb3-beginner', 'full', { replace: true }));
  assert.equal(r.template.id, 'fb3-beginner');
  assert.equal(r.days.length, 3);
  assert.equal(j(env.call('_programDays_', 'PT-A')).sumber, 'tpl:fb3-beginner');
  const cp = j(env.call('copyXnkTemplate', tok, 'ul4-beginner', 'full', ''));
  assert.equal(cp.name, 'Upper/Lower 4-Day — Beginner');
  assert.equal(j(env.call('getProgramTemplates', tok)).find(t => t.name === cp.name).days, 4);
});

test('Jelajahi: off by default; on → templates for the client level appear and can be copied to Rutinitas saya', () => {
  const env = seededEnv();
  const tok = env.adminToken();
  const row = () => env.call('_memberRowOrThrow_', 'PT-A').row;
  assert.deepEqual(j(env.call('_tplExploreFor_', row())), []);
  const s = j(env.call('saveXnkTemplateSettings', tok, { explore: true, equip: 'dumbbell' }));
  assert.deepEqual(s, { equip: 'dumbbell', explore: true });
  const list = j(env.call('_tplExploreFor_', row()));
  assert.ok(list.length > 0);
  assert.ok(list.every(t => t.xnk && t.days.length && !SPECIAL.some(f => (DATA.templates.find(x => x.id === t.xnk).flags || []).includes(f))));
  assert.throws(() => env.call('saveXnkTemplateSettings', tok, { equip: 'kolam' }), /tidak dikenal/);
  env.call('saveXnkTemplateSettings', tok, { explore: false, equip: 'katalog' });
  assert.equal(env.props.TPL_XNK_EXPLORE, undefined);
  assert.equal(env.props.TPL_XNK_EQUIP, undefined);
});
