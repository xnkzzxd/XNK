'use strict';
// T-3181: xnkcoach.id/bantuan/ (tools/build-bantuan.js) and the "Bantuan" card in the coach panel.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { bantuanPage, bantuanFiles, TEXT } = require('../tools/build-bantuan.js');

const PT = path.join(__dirname, '..', '..', 'pt-scheduler');
const src = ['App.html', 'Index.html'].map(f => fs.readFileSync(path.join(PT, 'src', f), 'utf8')).join('\n').replace(/&amp;/g, '&');
const questions = t => t.sections.flatMap(s => s[2]);
const flat = a => (Array.isArray(a) ? a.join('\n') : a);

test('the page: filled, one card per question, unique ids, contact link, no pills', () => {
  const html = bantuanFiles({ contact: 'https://wa.me/628123' })['bantuan/index.html'];
  assert.ok(!/__[A-Z_]+__|\{pin\}|\*\*/.test(html));
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'ids are unique');
  assert.equal((html.match(/<details /g) || []).length, questions(TEXT.id).length);
  assert.match(html, /<details id="lupa-pin">.*href="https:\/\/wa\.me\/628123\?text=Halo%20XNK%20Coach/);
  assert.match(html, /<link rel="canonical" href="https:\/\/xnkcoach\.id\/bantuan\/">/);
  assert.ok(!/border-radius:\s*999px/.test(html));
  assert.match(bantuanFiles({})['bantuan/index.html'], /<details id="lupa-pin">.*href="\/syarat\/#s14"/);
  assert.match(bantuanFiles({ contact: 'javascript:alert(1)' })['bantuan/index.html'], /href="\/syarat\/#s14"/);
  assert.throws(() => bantuanPage({ lang: 'xx', url: 'https://xnkcoach.id/x/' }), /bahasa/);
});

test('every name in bold is on a screen of the app, so a renamed button fails here', () => {
  for (const q of questions(TEXT.id).concat([['chat', '', TEXT.id.chat]])) {
    for (const m of flat(q[2]).matchAll(/\*\*(.+?)\*\*/g)) for (const name of m[1].split(' → ')) {
      if (name === '⋯') continue;
      assert.ok(src.includes(name), q[0] + ': "' + name + '" is not in the app');
    }
  }
});

test('answers stay short, and every language has the same questions', () => {
  for (const [lang, t] of Object.entries(TEXT)) {
    for (const q of questions(t)) assert.ok(flat(q[2]).length <= 240, lang + '/' + q[0] + ' is too long: ' + flat(q[2]).length);
    assert.deepEqual(t.sections.map(s => [s[0], s[2].map(q => q[0])]), TEXT.id.sections.map(s => [s[0], s[2].map(q => q[0])]), lang);
  }
});

test('the numbers in the answers are the app\'s own', () => {
  const kode = fs.readFileSync(path.join(PT, 'src', 'Kode.gs'), 'utf8'), pilih = fs.readFileSync(path.join(PT, 'src', 'PilihKlien.gs'), 'utf8');
  const plan = fs.readFileSync(path.join(PT, 'src', 'Plan.gs'), 'utf8');
  assert.match(kode, /const RESCHEDULE_CUTOFF_HOURS = 2;/);
  assert.match(kode, /const BOOKING_MAX_DAYS_AHEAD = 60;/);
  assert.match(kode, /const LOGIN_LOCK_SECONDS = 600;/);
  assert.match(pilih, /PICK_DAYS = 3;/);
  assert.match(plan, /free: \{ name: 'Free', clients: 3,/);
  assert.equal(require('../adapters/signup.js').TRIAL_DAYS || 14, 14);
});

test('panel: "Chat XNK" only during the trial and on paid plans, never for a coach login', () => {
  const part = fs.readFileSync(path.join(PT, 'parts', 'app', '47-bantuan.part'), 'utf8').replace(/\}\)\(\);\s*<\/script>\s*$/, '');
  const card = (plan, coach) => {
    const window = { adminPlan: plan, isCoachRole: () => !!coach, brandName: () => 'Coach Ani' };
    new Function('window', 'h', 'icon', part)(window, s => String(s).replace(/&/g, '&amp;'), () => '');
    return window.helpCardHtml();
  };
  const wa = { upgradeWa: '628123' };
  for (const [p, on] of [[{ tier: 'pro', trialUntil: '2027-01-01', ...wa }, true], [{ tier: 'starter', ...wa }, true], [{ tier: 'studio', ...wa }, true],
    [{ tier: 'free', ...wa }, false], [{ tier: 'pro' }, false], [null, false]]) {
    const html = card(p);
    assert.match(html, /href="https:\/\/xnkcoach\.id\/bantuan\/"/);
    assert.equal(html.includes('id="help-chat"'), on, JSON.stringify(p));
  }
  assert.ok(card({ tier: 'pro', ...wa }).includes('https://wa.me/628123?text=Halo%20XNK%2C%20saya%20Coach%20Ani'));
  assert.ok(!card({ tier: 'pro', ...wa }, true).includes('help-chat'));
});

test('English page (Phase AM): every name in bold is what the English app shows, links stay on the English site', () => {
  const en = Object.values(require('../../pt-scheduler/i18n/en.json'));
  for (const q of questions(TEXT.en).concat([['chat', '', TEXT.en.chat]])) {
    for (const m of flat(q[2]).matchAll(/\*\*(.+?)\*\*/g)) for (const name of m[1].split(' → ')) {
      if (name === '⋯') continue;
      assert.ok(en.includes(name), q[0] + ': "' + name + '" is not a text of the English app');
    }
  }
  const html = require('../tools/build-bantuan.js').helpEnFiles({ support: 'help@example.com' })['en/help/index.html'];
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<link rel="canonical" href="https:\/\/xnkcoach\.id\/en\/help\/">/);
  assert.match(html, /<details id="lupa-pin">.*href="mailto:help@example\.com"/);
  assert.match(require('../tools/build-bantuan.js').helpEnFiles({})['en/help/index.html'], /<details id="lupa-pin">.*href="\/en\/terms\/#t14"/);
  for (const m of html.matchAll(/<a href="(\/[^"]*)"/g)) assert.ok(m[1].startsWith('/en/'), 'English page links to ' + m[1]);
});

test('panel: the English copy opens the English help page', () => {
  const part = fs.readFileSync(path.join(PT, 'parts', 'app', '47-bantuan.part'), 'utf8').replace(/\}\)\(\);\s*<\/script>\s*$/, '');
  const window = { XNK_CONFIG: { lang: 'en' }, adminPlan: null, isCoachRole: () => false };
  new Function('window', 'h', 'icon', part)(window, s => String(s), () => '');
  assert.match(window.helpCardHtml(), /href="https:\/\/xnkcoach\.id\/en\/help\/"/);
});
