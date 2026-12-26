'use strict';
// Temporary proof (T-3752): does a client app (Trusted Web Activity) show our picture, the coach photo and buttons?
const { execFileSync } = require('child_process');
const fs = require('fs');
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 64e6 }).trim();
const sh = c => adb('shell', c);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const shot = n => fs.writeFileSync('shots/' + n + '.png', execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64e6 }));
const PKG = 'id.web.xnk.app', HOME = 'https://app.xnkcoach.id/';
async function page(expr) {
  adb('forward', 'tcp:9222', 'localabstract:chrome_devtools_remote');
  const list = await (await fetch('http://127.0.0.1:9222/json/list')).json();
  const p = list.find(x => x.type === 'page' && x.url.startsWith(HOME));
  if (!p) throw new Error('no page: ' + list.map(x => x.url).join(' '));
  return new Promise((ok, no) => {
    const ws = new WebSocket(p.webSocketDebuggerUrl);
    const t = setTimeout(() => { ws.close(); no(new Error('timeout')); }, 40000);
    ws.onerror = () => no(new Error('socket'));
    ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true } }));
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id !== 1) return; clearTimeout(t); ws.close();
      m.error || m.result.exceptionDetails ? no(new Error(JSON.stringify(m.error || m.result.exceptionDetails).slice(0, 500))) : ok(m.result.result.value); };
  });
}
async function until(fn, ms) { const end = Date.now() + ms; let err; for (;;) { try { const v = await fn(); if (v) return v; } catch (e) { err = e; } if (Date.now() > end) { console.log('  gave up:', err && err.message); return null; } await sleep(2000); } }
const SHOW = kind => `(async () => {
  const reg = await navigator.serviceWorker.ready;
  const c = new OffscreenCanvas(1024, 512), g = c.getContext('2d');
  g.fillStyle = '#161616'; g.fillRect(0, 0, 1024, 512); g.fillStyle = '#fff'; g.font = '900 260px sans-serif'; g.fillText('10.00', 60, 340);
  const p = new OffscreenCanvas(192, 192), q = p.getContext('2d');
  q.fillStyle = '#cfcfcb'; q.fillRect(0, 0, 192, 192); q.fillStyle = '#3a3a38'; q.beginPath(); q.arc(96, 76, 36, 0, 7); q.fill(); q.beginPath(); q.arc(96, 200, 72, 0, 7); q.fill();
  const url = async b => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
  const B = await c.convertToBlob(), P = await p.convertToBlob({ type: 'image/png' });
  const image = '${kind}' === 'data' ? await url(B) : '${kind}' === 'blob' ? URL.createObjectURL(B) : 'https://xnk.my.id/icon-512.png';
  await reg.showNotification('Coach Zan', { body: 'Besok jam 10.00 ya, Kak Sari', icon: await url(P), badge: '/badge-96.png', image,
    tag: 'uji-${kind}', data: { url: '/?uji=1', kind: 'uji' }, actions: [{ action: 'datang', title: 'Saya datang' }, { action: 'ubah', title: 'Ubah jadwal' }] });
  await new Promise(r => setTimeout(r, 1500));
  return JSON.stringify((await reg.getNotifications()).map(n => [n.tag, String(n.image).slice(0, 30), n.actions.length]));
})()`;
(async () => {
  fs.mkdirSync('shots', { recursive: true });
  adb('root'); adb('wait-for-device'); await sleep(3000);
  sh('echo "_ --disable-fre --no-default-browser-check --no-first-run" > /data/local/tmp/chrome-command-line');
  sh('am set-debug-app --persistent com.android.chrome');
  sh('settings put global hide_error_dialogs 1');
  console.log(sh('dumpsys package com.android.chrome | grep -m1 versionName'));
  adb('install', '-r', 'app.apk');
  sh('pm grant ' + PKG + ' android.permission.POST_NOTIFICATIONS'); sh('pm grant com.android.chrome android.permission.POST_NOTIFICATIONS');
  sh('am start -W -n ' + PKG + '/id.my.xnkbooking.book.MainActivity');
  console.log('page', await until(() => page('location.href'), 120000));
  await sleep(8000);
  if (!(await page('navigator.serviceWorker.getRegistration().then(r => !!r)'))) {
    await page('setTimeout(() => { location.href = "/xnk/klien/"; }, 50); 1'); await sleep(10000);
  }
  console.log('worker', await until(() => page('navigator.serviceWorker.getRegistration().then(r => r && r.active && r.scope)'), 60000), 'permission', await page('Notification.permission'));
  if (await page('Notification.permission') !== 'granted') {
    page('Notification.requestPermission()').catch(() => {}); await sleep(5000); shot('ask'); sh('rm -f /sdcard/u.xml; uiautomator dump /sdcard/u.xml');
    const q = sh('cat /sdcard/u.xml').match(/text="Allow"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/); if (q) sh('input tap ' + ((+q[1] + +q[3]) >> 1) + ' ' + ((+q[2] + +q[4]) >> 1)); await sleep(3000); shot('ask2');
    console.log('permission now', await page('Notification.permission'));
  }
  for (const kind of ['data', 'blob', 'https']) {
    try { console.log(kind, await page(SHOW(kind))); } catch (e) { console.log(kind, 'FAIL', e.message); }
    await sleep(3000);
    const d = sh('dumpsys notification --noredact');
    fs.writeFileSync('shots/' + kind + '-dumpsys.txt', d);
    const rec = d.split('NotificationRecord(').slice(1).filter(x => x.includes('uji-' + kind))[0] || '';
    console.log(kind, 'pkg', (rec.match(/pkg=(\S+)/) || [])[1], 'template', (rec.match(/template=(\S+.*)/) || [])[1], 'picture', (rec.match(/android\.picture=(.*)/) || [])[1],
      'largeIcon', (rec.match(/android\.largeIcon=(.*)/) || [])[1], 'actions', (rec.match(/actions=\{?([\s\S]{0,160})/) || [])[1]);
    sh('cmd statusbar expand-notifications'); await sleep(2500); shot(kind);
    if (kind !== 'data') { sh('cmd statusbar collapse'); await page('navigator.serviceWorker.ready.then(r => r.getNotifications()).then(l => l.forEach(n => n.close()))').catch(e => console.log(e.message)); await sleep(1500); continue; }
    const at = () => { sh('rm -f /sdcard/u.xml; uiautomator dump /sdcard/u.xml'); return sh('cat /sdcard/u.xml'); };
    const x = at(); const b = x.match(/content-desc="Expand"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    console.log('labels', [...x.matchAll(/text="([^"]+)"/g)].map(m => m[1]).join(' | '));
    if (b) { sh('input tap ' + ((+b[1] + +b[3]) >> 1) + ' ' + ((+b[2] + +b[4]) >> 1)); await sleep(2000); shot(kind + '-open'); }
    sh('cmd statusbar collapse'); sh('input keyevent KEYCODE_POWER'); await sleep(1500); sh('input keyevent KEYCODE_WAKEUP'); await sleep(2500); shot('lock');
    sh('wm dismiss-keyguard'); await sleep(1500); sh('cmd statusbar expand-notifications'); await sleep(2000);
    const y = at(); const a = y.match(/text="Saya datang"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/i);
    console.log('button on screen', !!a);
    if (a) { sh('input tap ' + ((+a[1] + +a[3]) >> 1) + ' ' + ((+a[2] + +a[4]) >> 1)); await sleep(5000); shot('after-button');
      console.log('still shown after button', sh('dumpsys notification --noredact').includes('uji-data'), 'page', await page('location.href').catch(e => e.message)); }
    sh('cmd statusbar collapse');
  }
})().catch(e => { console.error(e); process.exitCode = 1; try { shot('error'); } catch (x) { /* none */ } });
