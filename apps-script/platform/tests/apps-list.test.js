'use strict';
// T-3550 (Phase AO): android/apps.json is the one list of XNK apps. Installed apps only update in place while their id
// and file name stay, and the release files are public, so the list may hold nothing secret.
const test = require('node:test');
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const list = JSON.parse(read('android/apps.json'));
const byKey = Object.fromEntries(list.apps.map(a => [a.key, a]));

test('ids and file names of the apps already installed never change', () => {
  const old = [['book', 'id.my.xnkbooking.book', ''], ['xnk', 'id.web.xnk.app', 'XNK-Android.apk'],
    ['coach', 'id.xnkcoach.coach', 'XNK-Coach-Android.apk'], ['panel', 'id.my.xnk.panel', 'XNK-Panel-Android.apk']];
  for (const [k, id, apk] of old) {
    assert.strictEqual(byKey[k].id, id, k);
    assert.strictEqual(byKey[k].apk || '', apk, k);
  }
  assert.deepStrictEqual([byKey.xnk.desktop.name, byKey.xnk.desktop.msi, byKey.xnk.desktop.dmg], ['XNK', 'XNK-Windows.msi', 'XNK-macOS.dmg']);
  assert.deepStrictEqual([byKey.panel.desktop.name, byKey.panel.desktop.msi, byKey.panel.desktop.dmg], ['XNKPanel', 'XNK-Panel-Windows.msi', 'XNK-Panel-macOS.dmg']);
});

test('the six apps of Phase AO each have an Android, Windows and Mac file, and every name is its own', () => {
  for (const k of ['xnk', 'coach', 'hq', 'konten', 'vinna-coach', 'vinna']) {
    const a = byKey[k];
    assert.ok(a.apk && a.desktop && a.desktop.msi && a.desktop.dmg, k);
  }
  const uniq = xs => assert.strictEqual(new Set(xs).size, xs.length, xs.join(', '));
  const released = list.apps.filter(a => a.apk);
  uniq(list.apps.map(a => a.id));
  uniq(list.apps.map(a => a.key));
  uniq(released.map(a => a.name));
  uniq(released.map(a => a.desktop.name));
  uniq(released.flatMap(a => [a.apk, a.desktop.msi, a.desktop.dmg]));
  for (const a of list.apps) assert.match(a.fcm, /^1:528264205813:android:[0-9a-f]+$/, a.key);
});

test('every icon exists', () => {
  for (const a of list.apps) {
    assert.ok(fs.existsSync(path.join(ROOT, 'android/app/src', a.icon, 'res/mipmap/ic_launcher.png')), a.key + ' launcher icon');
    if (a.desktop) for (const f of [a.desktop.ico, a.desktop.png]) assert.ok(fs.existsSync(path.join(ROOT, f)), a.key + ' ' + f);
  }
});

test('every app is listed for the Android app links', () => {
  const cfg = JSON.parse(read('apps-script/platform/app/android.json'));
  for (const a of list.apps) assert.ok(cfg.packages.includes(a.id), a.id);
});

test('the shells hold no secret: a plain https address the shell keeps inside, nothing else', () => {
  const java = read('android/app/src/main/java/id/my/xnkbooking/book/WebActivity.java');
  const allowed = [...java.matchAll(/site\(host, "([^"]+)"\)/g)].map(m => m[1]);
  const known = ['_', 'versionName', 'apps'];
  assert.deepStrictEqual(Object.keys(list).filter(k => !known.includes(k)), []);
  for (const a of list.apps) {
    assert.deepStrictEqual(Object.keys(a).filter(k => !['key', 'id', 'name', 'home', 'icon', 'twa', 'fcm', 'apk', 'desktop', 'hold'].includes(k)), [], a.key);
    const u = new URL(a.home);
    assert.strictEqual(u.protocol, 'https:', a.key);
    assert.ok(!u.username && !u.password && !u.search && !u.hash, a.key + ': ' + a.home);
    assert.ok(allowed.some(d => u.hostname === d || u.hostname.endsWith('.' + d)), a.key + ': ' + u.hostname + ' must open inside');
  }
  // Coach-side apps (and HQ, Konten) never run as a Trusted Web Activity (owner 2026-12-17).
  for (const a of list.apps) assert.strictEqual(a.twa, /\/klien\/$/.test(a.home) || a.home === 'https://app.xnkcoach.id/', a.key);
});

test('the in-app update card knows the client apps that run as a Trusted Web Activity', () => {
  const part = read('apps-script/pt-scheduler/parts/app/42-perbarui-aplikasi.part');
  for (const a of list.apps.filter(x => x.twa && x.apk)) {
    assert.ok(part.includes("'" + a.id + "': "), a.id);
  }
});

test('an app on hold is built but never uploaded to the release', () => {
  const m = require('../../../android/tests/matrix.js');
  assert.deepStrictEqual(m.held, ['XNK-Konten-Android.apk', 'XNK-Konten-Windows.msi', 'XNK-Konten-macOS.dmg']);
  assert.ok(!m.notes.includes('XNK-Konten'));
  const yml = read('.github/workflows/apps.yml');
  assert.match(yml, /HELD: \$\{\{ needs\.list\.outputs\.held \}\}/);
  assert.ok(yml.indexOf('rm -f "out/$f"') < yml.indexOf('gh release upload'));
});
