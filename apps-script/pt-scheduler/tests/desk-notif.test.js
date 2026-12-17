// Panel coach di aplikasi desktop (Pake / WebView2): notifikasi sistem dari lonceng (part 15, dn*), 2026-12-17.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '../parts/app/15-notifikasi-web-push-fase-x.part'), 'utf8');
function fn(name) {
  const a = src.indexOf('  function ' + name + '(');
  assert.ok(a >= 0, name);
  const b = src.indexOf('\n  }\n', a);
  // tzHour (Scripts.html, Fase AM): jam di zona coach; bawaan Jakarta = UTC+7.
  const tzHour = t => new Date(t + 7 * 3600e3).getUTCHours();
  return new Function('tzHour', src.slice(a, b + 4) + '\nreturn ' + name + ';')(tzHour);
}
const dnPick = fn('dnPick'), dnQuietNow = fn('dnQuietNow');
const prefs = { on: true, off: ['aktivitas'], quiet: '21-6' };
const data = {
  items: [
    { at: '2026-12-17T01:00:00.000Z', g: 'booking', title: 'Booking baru', body: 'Sari, Jumat 08:00' },
    { at: '2026-12-17T02:00:00.000Z', g: 'aktivitas', title: 'Sesi selesai', body: 'Bima' },
    { at: '2026-12-17T03:00:00.000Z', g: 'batal', title: 'Sesi dihapus', body: 'Dewi' },
    { at: '2026-12-16T23:00:00.000Z', g: 'klien', title: 'Klien baru', body: 'Raka' }
  ],
  pengingat: [{ at: '2026-12-17T02:30:00.000Z', title: 'Hidup sehat', items: [{}, {}] }]
};

test('only newer items, kinds switched off are skipped, oldest first', () => {
  const r = dnPick(data, '2026-12-17T00:00:00.000Z', prefs);
  assert.deepStrictEqual(r.map(x => x.title), ['Booking baru', 'Kirim pengingat', 'Sesi dihapus']);
  assert.strictEqual(r[1].body, 'Hidup sehat · 2 klien');
  assert.strictEqual(dnPick(data, '2026-12-17T03:00:00.000Z', prefs).length, 0);
  assert.strictEqual(dnPick(data, '2026-12-17T00:00:00.000Z', { off: ['pengingat', 'booking'] }).length, 2);
  assert.deepStrictEqual(dnPick(null, '', prefs), []);
});

test('quiet hours in WIB', () => {
  const at = (wibHour) => Date.UTC(2026, 11, 17, (wibHour - 7 + 24) % 24, 30);
  assert.strictEqual(dnQuietNow('21-6', at(22)), true);
  assert.strictEqual(dnQuietNow('21-6', at(3)), true);
  assert.strictEqual(dnQuietNow('21-6', at(6)), false);
  assert.strictEqual(dnQuietNow('21-6', at(12)), false);
  assert.strictEqual(dnQuietNow('off', at(23)), false);
});

test('desktop app is detected before Web Push is tried (WebView2 has none)', () => {
  assert.match(src, /window\.chrome && window\.chrome\.webview/);
  assert.match(src, /if \(!pxNative\(\) && pxShell\(\)\) return pxShellHtml\(\);/);
});

test('Windows app keeps running in the tray so alerts still arrive', () => {
  const yml = fs.readFileSync(path.join(__dirname, '../../../.github/workflows/apps.yml'), 'utf8');
  assert.match(yml, /pake-cli@[\d.]+ .*--hide-on-close true --show-system-tray/);
});

test('alerts go straight to the Tauri notification plugin, Pake command and web Notification as fallbacks', async () => {
  const a = src.indexOf('  function dnInvoke('), b = src.indexOf('\n  function dnTick(');
  const calls = [];
  const make = (fail) => new Function('window', 'Notification', src.slice(a, b) + '\nreturn dnShow;')(
    { __TAURI__: { core: { invoke: (cmd, args) => { calls.push([cmd, args]); return fail.includes(cmd) ? Promise.reject(new Error(cmd + ' failed')) : Promise.resolve(); } } } },
    function () { calls.push(['web']); });
  await make([])('Booking baru', 'Sari');
  assert.deepStrictEqual(calls[0], ['plugin:notification|notify', { options: { title: 'Booking baru', body: 'Sari' } }]);
  calls.length = 0;
  await make(['plugin:notification|notify'])('T', '');
  assert.deepStrictEqual(calls.map(c => c[0]), ['plugin:notification|notify', 'send_notification']);
  await assert.rejects(make(['plugin:notification|notify', 'send_notification'])('T', ''), /notify failed \/ send_notification failed/);
});
