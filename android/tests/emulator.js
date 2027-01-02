'use strict';
// Android emulator pass for the XNK apps (T-3550), run by .github/workflows/apps.yml inside an emulator with adb root:
//   node android/tests/emulator.js <dir with release + debug APKs> <dir for screenshots>
// 1. The apps already installed (XNK, XNK Coach, XNK Panel) update in place from the release app-latest.
// 2. Every released app: launcher opens its address; in the WebView shell: the XNK bridges answer, a file saves to
//    Download/XNK, the update check answers, a WhatsApp link leaves the app, the back button goes back; Home, the icon and back
//    never load the open page again (T-3680).
// 2b. Notifications (T-3752): Pulse channels, silent ones and the rest countdown, in Chrome (Vinna) and in the WebView (XNK Coach).
// 3. With a newer version out, every app asks on opening; "Nanti" opens it, "Perbarui" reaches Android's installer.
// The pages are the live ones; nothing is logged in and nothing is written to them.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const { apps } = require('../apps.json');
const [apkDir, shotDir] = process.argv.slice(2);
const NS = 'id.my.xnkbooking.book';
const RELEASE = 'https://github.com/xnkzzxd/XNK/releases/download/app-latest/';
const released = apps.filter(a => a.apk);
const INSTALLED = ['xnk', 'coach', 'panel'];

const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
const sh = cmd => adb('shell', cmd);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rows = [];
let failed = 0;
function check(app, what, ok, detail) {
  rows.push([app, what, ok ? 'ok' : 'FAIL', detail || '']);
  console.log((ok ? 'ok   ' : 'FAIL ') + app + ' · ' + what + (detail ? ' · ' + detail : ''));
  if (!ok) failed++;
}
const top = () => (sh('dumpsys activity activities | grep -E "ResumedActivity" || true').split('\n')[0] || '').trim();
const topPkg = () => { const m = top().match(/ ([a-zA-Z0-9._]+)\/[a-zA-Z0-9._$]+/); return m ? m[1] : ''; };
const shot = name => {
  const png = execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64 * 1024 * 1024 });
  fs.writeFileSync(path.join(shotDir, name + '.png'), png);
};

async function until(fn, ms) {
  const end = Date.now() + ms;
  let last;
  for (;;) {
    try { const v = await fn(); if (v) return v; } catch (e) { last = e; }
    if (Date.now() > end) { if (last) console.log('  (' + last.message + ')'); return null; }
    await sleep(2000);
  }
}

/** DevTools over adb: the pages of a WebView (socket webview_devtools_remote_<pid>) or of Chrome. */
async function pages(socket) {
  adb('forward', 'tcp:9222', 'localabstract:' + socket);
  const r = await fetch('http://127.0.0.1:9222/json/list');
  return (await r.json()).filter(p => p.type === 'page');
}
function cdp(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const waiting = new Map();
    let n = 0;
    ws.onerror = () => reject(new Error('devtools socket'));
    ws.onmessage = e => { const m = JSON.parse(e.data); const w = waiting.get(m.id); if (w) { waiting.delete(m.id); w(m); } };
    ws.onopen = () => resolve({
      close: () => ws.close(),
      eval: expression => new Promise((ok, no) => {
        const id = ++n;
        const t = setTimeout(() => { waiting.delete(id); no(new Error('eval timeout')); }, 45000);
        waiting.set(id, m => {
          clearTimeout(t);
          if (m.error || m.result.exceptionDetails) return no(new Error(JSON.stringify(m.error || m.result.exceptionDetails).slice(0, 300)));
          ok(m.result.result.value);
        });
        // userGesture: counts as a tap. Without one the WebView marks the page as skippable and back closes the app.
        ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true, userGesture: true } }));
      }),
    });
  });
}

/** Run one expression on the app's current page (a fresh connection each time, so a navigation never breaks it). */
async function onPage(app, expression) {
  const pid = sh('pidof ' + app.id);
  const list = await pages('webview_devtools_remote_' + pid.split(' ')[0]);
  const c = await cdp(list[0].webSocketDebuggerUrl);
  try { return await c.eval(expression); } finally { c.close(); }
}
const here = app => onPage(app, 'location.href');
const loaded = app => until(async () => (await onPage(app, 'document.readyState')) === 'complete' && (await here(app)).startsWith('https://') && await here(app), 120000);

function install(file) { return adb('install', '-r', file); }
function uninstall(id) { try { adb('uninstall', id); } catch (e) { /* not installed */ } }

async function updates() {
  for (const app of released.filter(a => INSTALLED.includes(a.key))) {
    const old = path.join(apkDir, 'old-' + app.apk);
    try {
      execFileSync('curl', ['-fsSL', '-o', old, RELEASE + app.apk]);
      uninstall(app.id);
      install(old);
      const before = Number((sh('dumpsys package ' + app.id + ' | grep -m1 versionCode').match(/versionCode=(\d+)/) || [])[1]);
      const out = install(path.join(apkDir, app.apk));
      const after = Number((sh('dumpsys package ' + app.id + ' | grep -m1 versionCode').match(/versionCode=(\d+)/) || [])[1]);
      check(app.name, 'updates in place', /Success/.test(out) && after >= before, before + ' → ' + after);
    } catch (e) {
      check(app.name, 'updates in place', false, String(e.stderr || e.message).slice(0, 200));
    }
    uninstall(app.id);
  }
}

/** The emulator's own home screen sometimes shows "Pixel Launcher isn't responding". That dialog takes the back key
 *  and sits in the screenshots: hide such dialogs, and restart the home screen once to close one already open. Only
 *  once, at the start: a home screen that is still starting can push the app under test into the background. */
async function noDialogs() {
  sh('settings put global hide_error_dialogs 1');
  sh('am force-stop com.google.android.apps.nexuslauncher');
  sh('am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS');
  await sleep(10000);
}

/** Why an app closed or misbehaved: keep the system log beside the screenshots, print the lines about the app. */
function logcat(app) {
  try {
    const log = adb('logcat', '-d');
    fs.writeFileSync(path.join(shotDir, app.key + '-logcat.txt'), log);
    const about = new RegExp('FATAL|AndroidRuntime|lowmemorykiller|ANR in|(am_kill|am_proc_died|Killing|died).*' + app.id.replace(/\./g, '\\.'));
    console.log(log.split('\n').filter(l => about.test(l)).slice(-25).join('\n'));
    return log;
  } catch (e) { console.log('  (no system log: ' + e.message + ')'); return ''; }
}

/** A fresh emulator sometimes restarts Google Play services, and Android then closes every app that is using one of
 *  its providers (WebView apps use its font provider). Not a fault of the app under test. */
const closedByPlayServices = (log, app) => log.split('\n').some(l =>
  l.includes(':' + app.id + '/') && /Killing .*depends on provider com\.google\.android\.gms\//.test(l));

/** What a finger does: Home, then the icon (the launcher's own intent and flags). */
async function homeAndIcon(app) {
  sh('input keyevent KEYCODE_HOME');
  await until(() => topPkg() !== app.id && topPkg() !== 'com.android.chrome', 15000);
  await sleep(1500);
  icon(app);
  await sleep(4000);
}
const icon = app => sh('am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -f 0x10200000 -n ' + app.id + '/' + NS + '.MainActivity');

/** T-3680: the open page is still the same one (a mark in the page is gone after any reload). */
async function staysOpen(app) {
  await onPage(app, 'window.__hidup = 1');
  await homeAndIcon(app);
  check(app.name, 'Home and icon: same page, not loaded again', topPkg() === app.id && await onPage(app, 'window.__hidup') === 1, top());
  sh('input keyevent KEYCODE_BACK');
  const hidden = await until(() => topPkg() !== app.id && topPkg(), 20000);
  check(app.name, 'back on the first screen hides the app', !!hidden && !!sh('pidof ' + app.id + ' || true'), hidden || top());
  icon(app);
  await sleep(4000);
  check(app.name, 'and it opens again without loading', topPkg() === app.id && await onPage(app, 'window.__hidup') === 1, top());
}

/** TWA apps: the site is a page of Chrome. */
async function chromePage(app, expression) {
  const hit = (await pages('chrome_devtools_remote')).find(p => p.url.startsWith(app.home));
  if (!hit) return null;
  const c = await cdp(hit.webSocketDebuggerUrl);
  try { return await c.eval(expression); } finally { c.close(); }
}

async function launcher(app) {
  // Opened by the icon, and (TWA) opened another way first, like the installer's Open button or a notification.
  const byName = () => sh('am start -W -n ' + app.id + '/' + NS + '.MainActivity');
  if (!app.twa) { sh('am force-stop com.android.chrome'); byName(); return; }
  for (const [how, start] of [['icon', () => icon(app)], ['another way', byName]]) {
    for (let tries = 1; ; tries++) {
      sh('am force-stop com.android.chrome');
      sh('am force-stop ' + app.id);
      start();
      const url = await until(() => chromePage(app, 'location.href'), 90000);
      let same = false;
      if (url) {
        await sleep(4000);
        if (how === 'icon') shot(app.key + '-launch');
        await chromePage(app, 'window.__hidup = 1');
        await homeAndIcon(app);
        same = topPkg() === 'com.android.chrome' && await chromePage(app, 'window.__hidup') === 1;
      }
      if (!same) {
        console.log((await pages('chrome_devtools_remote')).map(p => '  page ' + p.url).join('\n'));
        console.log(sh('dumpsys activity activities | grep -E "Task\\{|Hist|Intent \\{" | head -40 || true'));
        // The same restart as in closedByPlayServices, but it took Chrome, which holds the page (2026-12-25).
        if (tries === 1 && closedByPlayServices(logcat(app), { id: 'com.android.chrome' })) {
          adb('logcat', '-c');
          console.log('  (Google Play services restarted and Android closed Chrome; testing ' + app.name + ' once more)');
          continue;
        }
      }
      check(app.name, 'opens its address (in Chrome, by ' + how + ')', !!url, url || 'front: ' + top());
      if (url) check(app.name, 'Home and icon: same page, not loaded again (in Chrome, by ' + how + ')', same, top());
      break;
    }
  }
  sh('am force-stop com.android.chrome');
  sh('am force-stop ' + app.id);
  sh('am start -W -n ' + app.id + '/' + NS + '.WebActivity');
}

async function webview(app, code) {
  const url = await loaded(app);
  check(app.name, 'opens its address', !!url && url.startsWith(app.home), url || 'front: ' + top());
  if (!url) return;
  await sleep(5000);
  shot(app.key);
  if (!app.twa) await staysOpen(app);

  check(app.name, 'XNK bridges answer', await onPage(app, 'window.XNKFiles && XNKFiles.ok()') === '1');
  const info = JSON.parse(await onPage(app, 'window.XNKApp ? XNKApp.info() : ""') || '{}');
  check(app.name, 'update card data', info.apk === true && info.code === code, JSON.stringify(info));
  const latest = await onPage(app, 'new Promise(function (res) { window.xnkAppCb = function (o) { res(JSON.stringify(o)); }; XNKApp.check(); })');
  check(app.name, 'update check answers', /"latest":\d+/.test(latest), latest);

  const file = 'uji-' + app.key + '.pdf';
  const saved = await onPage(app, 'XNKFiles.save(btoa("%PDF-1.4 uji"), ' + JSON.stringify(file) + ', "application/pdf")');
  check(app.name, 'file save', saved === '1' && sh('ls /sdcard/Download/XNK/').includes(file));

  await onPage(app, 'setTimeout(function () { location.href = "https://wa.me/6281200000000?text=uji"; }, 100), 1');
  const left = await until(async () => { const p = topPkg(); return p && p !== app.id && p; }, 30000);
  check(app.name, 'WhatsApp link opens outside', !!left, left || top());
  sh('am force-stop com.android.chrome');
  sh('am start -W -n ' + app.id + '/' + NS + '.WebActivity');
  await sleep(2000);
  const still = await here(app);
  check(app.name, 'page stays after WhatsApp', still.startsWith(app.home), still);

  // Marks in the page, not the address: XNK Konten tidies its address on every load. The page moves on a real tap:
  // after a scripted move the WebView may treat the first page as skippable, and back then leaves the app.
  await onPage(app, `(function () {
    window.__lama = 1;
    var d = document.createElement('div');
    d.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#fff';
    d.addEventListener('click', function () { var u = new URL(location.href); u.searchParams.set('uji', '1'); location.href = u.href; }, { once: true });
    (document.querySelector('dialog[open]') || document.body).appendChild(d);
    return 1;
  })()`);
  await sleep(1000);
  sh('input tap 540 1200');
  const moved = await until(() => onPage(app, 'document.readyState === "complete" && !window.__lama && (window.__baru = 1)'), 60000);
  // After a real tap the PIN field opens the keyboard, and the first back only closes that (as on every phone).
  const keyboard = () => /mInputShown=true/.test(sh('dumpsys input_method | grep -m1 mInputShown || true'));
  await sleep(4000);
  if (keyboard()) { sh('input keyevent KEYCODE_BACK'); await until(() => !keyboard(), 10000); await sleep(1000); }
  sh('input keyevent KEYCODE_BACK');
  const back = await until(() => onPage(app, 'document.readyState === "complete" && !window.__baru && location.href'), 30000);
  if (!back) shot(app.key + '-back');
  // Closed, not just on the wrong page: the run below finds out why (and repeats it only after a Play services restart).
  if (!back && !sh('pidof ' + app.id + ' || true').trim()) throw new Error('the app closed while testing the back button');
  if (!back) logcat(app);
  check(app.name, 'back button goes back', !!moved && !!back && back.startsWith(app.home) && !/[?&]uji=1/.test(back) && topPkg() === app.id, (moved ? 'moved' : 'did not move') + ' → ' + back);

  if (app.key === 'hq') {
    const gate = await onPage(app, 'var l = document.getElementById("login"); !!l && !l.classList.contains("hide") && !!document.getElementById("pin")');
    check(app.name, 'asks for the PIN', gate === true);
    // T-4208: the DANA reader is off until the person allows it, then Android connects it.
    const dana = async () => JSON.parse(await onPage(app, 'window.XNKDana ? XNKDana.state() : "{}"') || '{}');
    const off = await dana();
    sh('cmd notification allow_listener ' + app.id + '/' + NS + '.DanaListener');
    const on = await until(async () => { const d = await dana(); return d.allowed && d.connected && d; }, 30000);
    check(app.name, 'DANA reader: off at first, on when allowed', off.allowed === false && off.mine === false && !!on, JSON.stringify([off, on]));
  } else check(app.name, 'no DANA reader', await onPage(app, 'typeof window.XNKDana') === 'undefined');
}

// ── Notifications (T-3752): our channel with Pulse, silent ones, the rest countdown and its alarm ──
/** Our notifications as the system keeps them: one block of text per notification. */
const notes = app => sh('dumpsys notification --noredact').split(/\n(?=\s*NotificationRecord\()/).slice(1)
  .map(b => b.split(/\n\s*(?:mArchive|Snoozed|mSoundNotificationKey|mListeners|Notification listeners)/)[0]).filter(b => b.split('\n')[0].includes('pkg=' + app.id + ' '));
const note = (app, tag) => notes(app).find(b => b.split('\n')[0].includes(tag));
const channelOf = b => ((b || '').match(/channel=([\w-]+)/) || [])[1] || '';
const head = b => (b || 'no notification').split('\n')[0].trim().slice(0, 220);
async function lockShot(name) {
  sh('cmd statusbar collapse');
  sh('input keyevent KEYCODE_SLEEP'); await sleep(1500);
  sh('input keyevent KEYCODE_WAKEUP'); await sleep(2500);
  shot(name);
  sh('wm dismiss-keyguard'); await sleep(1500);
}
async function shadeShot(name) {
  sh('cmd statusbar expand-notifications'); await sleep(2500);
  shot(name);
  sh('cmd statusbar collapse'); await sleep(1000);
}

/** The coach app and the update path of every WebView app: window.XNKRest. */
async function restInApp(app) {
  if (app.key !== 'coach') return;
  const start = ms => onPage(app, 'XNKRest.start(JSON.stringify({ akhir: Date.now() + ' + ms + ', judul: "Istirahat", berikut: "Squat (Barbell) · set 3 · 80 kg × 8", selesai: "Set berikutnya!", tambah: "+15 detik", lewati: "Lewati", bunyi: true }))');
  check(app.name, 'rest timer: the phone takes over', await start(60000) === '1');
  await sleep(1500);
  let b = note(app, 'xnk-istirahat');
  check(app.name, 'rest timer: silent countdown', channelOf(b) === 'xnk-istirahat', head(b));
  await shadeShot(app.key + '-istirahat');
  await lockShot(app.key + '-istirahat-kunci');
  await start(9000);
  sh('input keyevent KEYCODE_HOME');
  b = await until(() => { const x = note(app, 'xnk-istirahat'); return channelOf(x) === 'xnk-set' && x; }, 25000);
  check(app.name, 'rest timer: "Set berikutnya!" with its own sound', !!b, head(b || note(app, 'xnk-istirahat')));
  await shadeShot(app.key + '-set');
  icon(app);
  await sleep(3000);
  await onPage(app, 'XNKRest.stop(), 1');
  check(app.name, 'rest timer: gone when the page is open again', !note(app, 'xnk-istirahat'));
}

/** Client app in Chrome (TWA): the page's notifications are handed to the app (XnkDelegation). */
async function notifInChrome(app) {
  if (app.key !== 'vinna') return;   // its first page is the portal, so it has the service worker
  icon(app);
  const url = await until(() => chromePage(app, 'location.href'), 90000);
  if (!url) return check(app.name, 'notifications: page open', false, top());
  await sleep(6000);
  const state = () => chromePage(app, 'Notification.permission');
  const links = sh('pm get-app-links ' + app.id).replace(/\s+/g, ' ').slice(0, 300);
  check(app.name, 'notifications: not asked on opening', await state() === 'default' && topPkg() === 'com.android.chrome', await state() + ' · ' + links);
  await chromePage(app, 'Notification.requestPermission(), 1');
  const asked = await until(() => { const x = screen(); return /send you notifications/.test(x) && x; }, 20000);
  if (asked) shot(app.key + '-izin');
  check(app.name, 'notifications: the phone asks in the name of the app', !!asked && asked.includes(app.name) && tap(asked, 'Allow'), top());
  const perm = await until(async () => (await state()) === 'granted' && 'granted', 20000);
  check(app.name, 'notifications: allowed through the app', perm === 'granted', String(await state()));
  if (!perm) { console.log(sh('logcat -d | grep -iE "TWAConnectionPool|TWAClient|DomainVerif|XNK" | tail -30 || true')); return; }
  const show = (title, opt) => chromePage(app, 'navigator.serviceWorker.ready.then(function (r) { return r.showNotification(' + JSON.stringify(title) + ', Object.assign(' +
    JSON.stringify(opt) + ', ' + (opt.ms ? '{ timestamp: Date.now() + ' + opt.ms + ' }' : '{}') + ')); }).then(function () { return 1; })');
  await show('Coach Vinna', { body: 'Besok 10.00 ya, Kak Sari', tag: 'sesi-uji' });
  let b = await until(() => note(app, 'sesi-uji'), 15000);
  check(app.name, 'notifications: under the app, session channel', channelOf(b) === 'xnk-sesi', head(b));
  await show('Info', { body: 'Tanpa suara', tag: 'info-uji', silent: true });
  b = await until(() => note(app, 'info-uji'), 15000);
  check(app.name, 'notifications: silent stays silent', channelOf(b) === 'xnk-senyap', head(b));
  await sleep(3000);   // the phone draws them now, and removes the ones it can't draw
  check(app.name, 'notifications: both are still there', !!note(app, 'sesi-uji') && !!note(app, 'info-uji'), notes(app).map(head).join(' | '));
  await shadeShot(app.key + '-pesan');
  const rest = ms => show('Istirahat · 10.42', { body: 'Squat (Barbell) · set 3 · 80 kg × 8', tag: 'xnk-istirahat', silent: true, renotify: false, ms,
    actions: [{ action: 'tambah', title: '+15 detik' }, { action: 'lewati', title: 'Lewati' }] });
  await rest(60000);
  b = await until(() => note(app, 'xnk-istirahat'), 15000);
  check(app.name, 'rest timer: silent countdown', channelOf(b) === 'xnk-istirahat', head(b));
  await shadeShot(app.key + '-istirahat');
  await lockShot(app.key + '-istirahat-kunci');
  await rest(9000);
  sh('input keyevent KEYCODE_HOME');
  b = await until(() => { const x = note(app, 'xnk-istirahat'); return channelOf(x) === 'xnk-set' && x; }, 25000);
  check(app.name, 'rest timer: "Set berikutnya!" with its own sound', !!b, head(b || note(app, 'xnk-istirahat')));
  await shadeShot(app.key + '-set');
  console.log(sh('dumpsys notification --noredact | grep -E "NotificationChannel.*xnk-" | head -20 || true'));
  console.log(sh('logcat -d -s XNK:* | tail -20 || true'));
  sh('am force-stop com.android.chrome');
}

/** "Versi baru tersedia" on opening (XnkUpdatePrompt): make the app believe a newer build is out. "Nanti" opens the app
 *  and keeps quiet; for one app, "Perbarui" goes on to Android's permission and install screens. */
// The old dump is removed first: a dump that fails (screen never idle) must not read the one before it.
const screen = () => { sh('rm -f /sdcard/ui.xml; uiautomator dump /sdcard/ui.xml'); return sh('cat /sdcard/ui.xml'); };
function tap(xml, label) {
  const m = xml.match(new RegExp('text="' + label + '"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"', 'i'));
  if (m) sh('input tap ' + ((Number(m[1]) + Number(m[3])) >> 1) + ' ' + ((Number(m[2]) + Number(m[4])) >> 1));
  return !!m;
}
async function openBehind(app) {
  sh('am force-stop com.android.chrome');
  sh('am force-stop ' + app.id);
  const now = Number(sh('date +%s')) * 1000;
  execFileSync('adb', ['shell', 'run-as ' + app.id + ' sh -c "mkdir -p shared_prefs && cat > shared_prefs/xnk.xml"'], {
    input: '<?xml version="1.0" encoding="utf-8" standalone="yes" ?>\n<map>\n<int name="updLatest" value="999999" />\n' +
      '<long name="updAt" value="' + now + '" />\n</map>\n',
  });
  sh('am start -W -n ' + app.id + '/' + NS + '.MainActivity');
  return until(() => { const x = screen(); return /Versi baru tersedia/.test(x) && x; }, 30000);
}
const inFront = app => (app.twa ? topPkg() === 'com.android.chrome' : /WebActivity/.test(top()));

async function updatePrompt(app) {
  let xml = await openBehind(app);
  check(app.name, 'asks to update when opened', !!xml, xml ? '' : 'front: ' + top());
  if (!xml) return;
  shot(app.key + '-update');
  check(app.name, '"Nanti" opens the app', tap(xml, 'Nanti') && !!(await until(() => inFront(app), 30000)), top());
  sh('am force-stop com.android.chrome');
  sh('am force-stop ' + app.id);
  sh('am start -W -n ' + app.id + '/' + NS + '.MainActivity');
  await sleep(6000);
  const again = await until(() => screen(), 20000);
  check(app.name, 'stays quiet after "Nanti"', !/Versi baru tersedia/.test(again || ''));

  if (app.key !== 'coach') return;
  xml = await openBehind(app);
  if (!xml || !tap(xml, 'Perbarui')) return check(app.name, '"Perbarui" installs', false, 'front: ' + top());
  const perm = await until(() => topPkg() === 'com.android.settings', 30000);
  check(app.name, '"Perbarui" first asks Android for permission', !!perm, top());
  sh('appops set ' + app.id + ' REQUEST_INSTALL_PACKAGES allow');
  sh('input keyevent KEYCODE_BACK');
  const installer = await until(() => {
    if (/packageinstaller/.test(topPkg())) return top();
    const x = screen();                       // Android may restart an app whose permission changed: it asks again
    if (/Versi baru tersedia/.test(x)) tap(x, 'Perbarui');
    return null;
  }, 120000);
  check(app.name, '"Perbarui" downloads and opens the installer', !!installer, installer || top());
  if (installer) shot(app.key + '-installer');
  sh('am force-stop com.google.android.packageinstaller');
}

(async () => {
  fs.mkdirSync(shotDir, { recursive: true });
  adb('root');
  adb('wait-for-device');
  await sleep(3000);
  // Chrome without its first-run screens, for the client apps that open in it.
  sh('echo "_ --disable-fre --no-default-browser-check --no-first-run --disable-digital-asset-link-verification-for-url=https://coachvin.my.id" > /data/local/tmp/chrome-command-line');
  sh('am set-debug-app --persistent com.android.chrome');
  sh('logcat -G 16M');   // Play services write a lot after a restart; the default buffer loses the reason within seconds
  sh('locksettings set-disabled false');
  await noDialogs();
  await updates();
  for (const app of released) {
    const file = path.join(apkDir, app.apk.replace(/\.apk$/, '-debug.apk'));
    for (let tries = 1; ; tries++) {
      const done = rows.length, failures = failed;
      let again = false;
      try {
        uninstall(app.id);
        install(file);
        adb('logcat', '-c');
        // Android asks Google to check the app's address, which can take a while (or fail on a test phone): settle it here.
        if (app.twa) sh('pm set-app-links --package ' + app.id + ' 1 all; pm set-app-links-user-selection --user 0 --package ' + app.id + ' true all');
        if (app.key !== 'vinna') sh('pm grant ' + app.id + ' android.permission.POST_NOTIFICATIONS');
        const code = Number((sh('dumpsys package ' + app.id + ' | grep -m1 versionCode').match(/versionCode=(\d+)/) || [])[1]);
        if (app.twa) await notifInChrome(app);
        sh('pm grant ' + app.id + ' android.permission.POST_NOTIFICATIONS');
        await launcher(app);
        await webview(app, code);
        await restInApp(app);
        await updatePrompt(app);
      } catch (e) {
        // TWA apps live in Chrome: when Chrome itself is the one closed, the page is gone in the middle of a step.
        const log = logcat(app);
        again = tries === 1 && (closedByPlayServices(log, app) || (app.twa && closedByPlayServices(log, { id: 'com.android.chrome' })));
        if (again) {
          rows.length = done; failed = failures;
          console.log('  (Google Play services restarted and Android closed ' + app.name + '; testing it once more)');
        } else {
          check(app.name, 'test run', false, String(e.stderr || e.message).slice(0, 300));
          try { shot(app.key + '-error'); } catch (x) { /* no screen */ }
        }
      }
      sh('am force-stop ' + app.id);
      uninstall(app.id);
      if (!again) break;
    }
  }
  const table = '| App | Check | Result | Detail |\n| --- | --- | --- | --- |\n' +
    rows.map(r => '| ' + r.map(c => String(c).replace(/\|/g, '/').replace(/\n/g, ' ')).join(' | ') + ' |').join('\n') + '\n';
  fs.writeFileSync(path.join(shotDir, 'results.md'), table);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, table);
  console.log(rows.length + ' checks, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
