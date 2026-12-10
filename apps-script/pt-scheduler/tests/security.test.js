'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv, KEY_A, KEY_B, ADMIN_PIN, inDays, wibSlot } = require('./fixtures');

// Every top-level function without a trailing "_" can be called from any
// browser through google.script.run. Each one must be classified here, so a
// new server function added without a guard makes this test fail.
const { PUBLIC, ADMIN, MEMBER, OWNER, TRIGGER } = require('./api-lists');

const AUTH = /AUTH_REQUIRED/;

test('every browser-callable server function is classified', () => {
  const env = seededEnv();
  const callable = Object.keys(env.context)
    .filter(k => typeof env.context[k] === 'function' && !k.endsWith('_'))
    .sort();
  const known = [...PUBLIC, ...ADMIN, ...MEMBER, ...OWNER, ...TRIGGER].sort();
  assert.deepEqual(callable, known);
});

test('admin functions reject missing, bogus, member and tampered tokens', () => {
  const env = seededEnv();
  const admin = env.adminToken();
  const member = env.memberToken(KEY_A);
  const [body, sig] = admin.split('.');
  const tampered = body + '.' + (sig[0] === 'a' ? 'b' : 'a') + sig.slice(1);
  for (const fn of ADMIN) {
    for (const bad of [undefined, null, '', 'nope', member, tampered]) {
      assert.throws(() => env.call(fn, bad, 'x', 'y', 'z'), AUTH, `${fn} accepted token ${String(bad).slice(0, 12)}`);
    }
  }
});

test('admin token expires and is revoked by changing ADMIN_PIN', () => {
  const env = seededEnv();
  const { _issueToken_, _adminPinVersion_ } = env.context;
  const expired = _issueToken_({ r: 'admin', v: _adminPinVersion_(), exp: Date.now() - 1000 });
  assert.throws(() => env.call('checkAdminSession', expired), AUTH);

  const token = env.adminToken();
  assert.deepEqual(env.call('checkAdminSession', token), { ok: true });
  env.props.ADMIN_PIN = '999999';
  assert.throws(() => env.call('checkAdminSession', token), AUTH);
});

test('adminLogin: requires ADMIN_PIN, rejects wrong PIN, locks after 10 failures', () => {
  const env = seededEnv();
  delete env.props.ADMIN_PIN;
  assert.throws(() => env.call('adminLogin', '0000'), /PIN admin belum diatur/);

  env.props.ADMIN_PIN = ADMIN_PIN;
  for (let i = 0; i < 10; i++) assert.throws(() => env.call('adminLogin', '000000'), /PIN salah/);
  assert.throws(() => env.call('adminLogin', ADMIN_PIN), /Terlalu banyak/);
  assert.ok(env.fetches.some(f => JSON.parse(f.options.payload).text.includes('LOGIN ADMIN DIKUNCI')));
  // D109: one email to the coach when the lock starts (not on every later try)
  const locks = env.mails.filter(m => /Login panel dikunci 10 menit/.test(m.subject));
  assert.equal(locks.length, 1);
  assert.match(locks[0].body, /10 kali PIN salah/);
  assert.match(locks[0].body, /WIB/);
  assert.doesNotMatch(locks[0].body, /000000/);

  env.cache = {}; // lock expired
  assert.ok(env.call('adminLogin', ADMIN_PIN).token);
});

test('adminLogin lock email (D109): a mail error never breaks the lock, an empty quota skips it', () => {
  const env = seededEnv();
  env.mailError = 'quota';
  for (let i = 0; i < 10; i++) assert.throws(() => env.call('adminLogin', '000000'), /PIN salah/);
  assert.throws(() => env.call('adminLogin', ADMIN_PIN), /Terlalu banyak/);
  assert.equal(env.mails.length, 0);
  const env2 = seededEnv();
  env2.mailQuota = 0;
  for (let i = 0; i < 10; i++) assert.throws(() => env2.call('adminLogin', '000000'), /PIN salah/);
  assert.equal(env2.mails.length, 0);
});

test('changeAdminPin needs the old PIN, min 6 chars, and returns a fresh token', () => {
  const env = seededEnv();
  const token = env.adminToken();
  assert.throws(() => env.call('changeAdminPin', token, 'wrong', '1234567'), /PIN lama salah/);
  assert.throws(() => env.call('changeAdminPin', token, ADMIN_PIN, '123'), /minimal 6/);
  const res = env.call('changeAdminPin', token, ADMIN_PIN, '13579246');
  assert.equal(env.props.ADMIN_PIN, '13579246');
  assert.deepEqual(env.call('checkAdminSession', res.token), { ok: true });
  assert.throws(() => env.call('checkAdminSession', token), AUTH);
});

test('member functions reject missing and admin tokens', () => {
  const env = seededEnv();
  const admin = env.adminToken();
  for (const fn of MEMBER) {
    for (const bad of [undefined, 'nope', admin]) {
      assert.throws(() => env.call(fn, bad, 'x', 'y', 'z'), AUTH, `${fn} accepted ${String(bad).slice(0, 12)}`);
    }
  }
});

test('owner-only maintenance functions refuse web visitors', () => {
  const env = seededEnv(); // anonymous visitor: active user email is blank
  for (const fn of OWNER) {
    assert.throws(() => env.call(fn), /hanya bisa dijalankan pemilik/, fn);
  }
  const owner = seededEnv({ activeUserEmail: 'owner@example.com' });
  assert.doesNotThrow(() => owner.call('testNotif'));
});

test('trigger handlers cannot be spammed', () => {
  const env = seededEnv();
  env.call('sendDailyReminderEmail');
  env.call('sendDailyReminderEmail');
  env.call('sendDailyReminderEmail');
  assert.equal(env.mails.length, 1);
});

test('clients log in with their WhatsApp number in any common format', () => {
  const env = seededEnv();
  // PT-A is stored as 6281111111111, PT-B as 081222222222.
  for (const phone of ['6281111111111', '081111111111', '81111111111', '+62 811-1111-1111']) {
    assert.equal(env.call('memberLoginByPhone', phone).member.id, 'PT-A', phone);
  }
  assert.equal(env.call('memberLoginByPhone', '6281222222222').member.id, 'PT-B');

  const login = env.call('memberLoginByPhone', '081111111111');
  assert.equal(login.member.name, 'Ani Anggraini');
  assert.equal(JSON.stringify(login).includes(KEY_A), false, 'login must not echo the session key');
  assert.equal(env.call('getMemberProfile', login.token).usedSessions, 5);
});

test('phone login: unknown or invalid numbers are refused', () => {
  const env = seededEnv();
  assert.throws(() => env.call('memberLoginByPhone', '6289999999999'), /tidak ditemukan/);
  assert.throws(() => env.call('memberLoginByPhone', '123'), /tidak valid/);
  assert.throws(() => env.call('memberLoginByPhone', ''), /tidak valid/);
});

test('phone login locks for everyone after 30 unknown numbers, and alerts Telegram', () => {
  const env = seededEnv();
  for (let i = 0; i < 30; i++) {
    assert.throws(() => env.call('memberLoginByPhone', '62899000000' + String(i).padStart(2, '0')), /tidak ditemukan/);
  }
  assert.throws(() => env.call('memberLoginByPhone', '6281111111111'), /Terlalu banyak percobaan/);
  assert.ok(env.fetches.some(f => JSON.parse(f.options.payload).text.includes('LOGIN KLIEN DIKUNCI')));
  env.now = Date.now() + 11 * 60 * 1000;
  assert.equal(env.call('memberLoginByPhone', '6281111111111').member.id, 'PT-A');
});

test('phone login gives old clients a session key, and changing it ends their sessions', () => {
  const env = seededEnv();
  const login = env.call('memberLoginByPhone', '6283333333333'); // PT-C has no key yet
  const key = env.memberRow('PT-C')[13];
  assert.match(key, /^[a-f0-9]{32}$/);
  assert.equal(env.call('getMemberProfile', login.token).id, 'PT-C');
  // Same key on the next login.
  env.call('memberLoginByPhone', '6283333333333');
  assert.equal(env.memberRow('PT-C')[13], key);
  // Owner clears / changes the key in the sheet: old sessions stop working.
  env.memberRow('PT-C')[13] = 'd'.repeat(32);
  assert.throws(() => env.call('getMemberProfile', login.token), AUTH);
});

test('old ?k= links still log in', () => {
  const env = seededEnv();
  assert.throws(() => env.call('memberLoginByKey', 'x'.repeat(32)), AUTH);
  assert.throws(() => env.call('memberLoginByKey', 'c'.repeat(32)), AUTH);
  const login = env.call('memberLoginByKey', KEY_A);
  assert.equal(login.member.id, 'PT-A');
  assert.equal(env.call('getMemberProfile', login.token).id, 'PT-A');
});

test('getMembers (admin) never returns link keys', () => {
  const env = seededEnv();
  const list = env.call('getMembers', env.adminToken());
  assert.equal(list.length, 3);
  assert.ok(!JSON.stringify(list).includes(KEY_A));
});

test('public schedules hide other clients; own bookings come back in full', () => {
  const env = seededEnv();
  const anon = env.call('getPublicSchedules');
  assert.equal(anon.length, 2);
  for (const s of anon) {
    assert.deepEqual(Object.keys(s).sort(), ['coachId', 'coachName', 'end', 'start', 'status']);
  }
  const asAni = env.call('getPublicSchedules', env.memberToken(KEY_A));
  const own = asAni.find(s => s.id === 'SCH-A1');
  assert.equal(own.notes, 'Rahasia Ani');
  assert.equal(own.memberId, 'PT-A');
  assert.equal(own.phone, undefined);
  const other = asAni.find(s => s.id !== 'SCH-A1');
  assert.equal(other.notes, undefined);
  assert.equal(other.memberId, undefined);
  // A bad token just means "not logged in", not an error.
  assert.equal(env.call('getPublicSchedules', 'garbage').length, 2);
});

test('clientBookSchedule books as the token owner, ignoring forged identity', () => {
  const env = seededEnv();
  const res = env.call('clientBookSchedule', env.memberToken(KEY_A), {
    memberId: 'PT-B', memberName: 'Budi', phone: '081222222222',
    start: wibSlot(5).start, end: wibSlot(5).end, duration: 60, notes: '<script>x</script>',
  });
  const row = env.sheet('Schedules').rows.find(r => r[0] === res.id);
  assert.equal(row[1], 'PT-A');
  assert.equal(row[2], 'Ani Anggraini');
  assert.equal(row[3], '6281111111111');
  assert.equal(row[7], 'unread');
  assert.ok(env.mails.length === 1 && !env.mails[0].htmlBody.includes('<script>'));
  assert.equal(env.mails[0].to, 'owner@example.com');
});

test('clientBookSchedule validates the slot', () => {
  const env = seededEnv();
  const t = env.memberToken(KEY_A);
  assert.throws(() => env.call('clientBookSchedule', t, { start: 'x', end: 'y' }), /tidak valid/);
  assert.throws(() => env.call('clientBookSchedule', t, { start: inDays(5), end: inDays(4) }), /tidak valid/);
  assert.throws(() => env.call('clientBookSchedule', t, { start: inDays(5), end: inDays(6) }), /maksimal 4 jam/);
});

test("clients can only reschedule their own sessions", () => {
  const env = seededEnv();
  const ani = env.memberToken(KEY_A);
  const slot = wibSlot(6);
  assert.throws(() => env.call('clientRescheduleSchedule', ani, 'SCH-B1', slot.start, slot.end), /bukan milik Anda/);
  const newStart = slot.start;
  env.call('clientRescheduleSchedule', ani, 'SCH-A1', newStart, slot.end);
  assert.equal(env.sheet('Schedules').rows.find(r => r[0] === 'SCH-A1')[4], newStart);
});

test('clientBookRecurring books for the token owner as unread', () => {
  const env = seededEnv();
  // The fixture sessions sit at "now + 2 days" and "now + 3 days", so book at an hour at least 2 h away from the
  // current WIB hour (07:00, or 11:00 when it is about 07:00 now); otherwise the test fails around that hour.
  // Both are inside opening hours on every weekday, Sunday (06–12) included.
  const nowH = Number(new Date().toLocaleString('en-GB', { timeZone: 'Asia/Jakarta', hour: '2-digit', hour12: false }));
  const hh = Math.abs(nowH - 7) >= 2 ? '07' : '11';
  const wibDay = new Date(Date.now() + 2 * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  const startDate = wibDay;   // the series date and time are WIB, as the portal sends them
  const res = env.call('clientBookRecurring', env.memberToken(KEY_B),
    { memberId: 'PT-A', startDate, time: hh + ':00', duration: 60, notes: 'x' },
    { weekdays: [0, 1, 2, 3, 4, 5, 6], occurrences: 3 });
  assert.equal(res.count, 3);
  const rows = env.sheet('Schedules').rows.filter(r => r[11] === res.groupId);
  assert.equal(rows.length, 3);
  assert.ok(rows.every(r => r[1] === 'PT-B' && r[7] === 'unread'));
});

test('updateMemberPhoto only accepts Drive photo URLs and only for yourself', () => {
  const env = seededEnv();
  const t = env.memberToken(KEY_A);
  assert.throws(() => env.call('updateMemberPhoto', t, 'javascript:alert(1)'), /tidak valid/);
  env.call('updateMemberPhoto', t, 'https://lh3.googleusercontent.com/d/abc_123');
  assert.equal(env.memberRow('PT-A')[5], 'https://lh3.googleusercontent.com/d/abc_123');
  assert.equal(env.memberRow('PT-B')[5], '');
});

test('uploadMemberPhoto rejects non-images and oversize files', () => {
  const env = seededEnv();
  const t = env.memberToken(KEY_A);
  assert.throws(() => env.call('uploadMemberPhoto', t, 'aGVsbG8=', 'a.html', 'text/html'), /gambar/);
  assert.throws(() => env.call('uploadMemberPhoto', t, 'A'.repeat(7000001), 'a.png', 'image/png'), /5 MB/);
  const res = env.call('uploadMemberPhoto', t, 'aGVsbG8=', 'a.png', 'image/png');
  assert.equal(env.memberRow('PT-A')[5], res.url);
});

test('doGet serves only real pages; unknown views fall back to Index', () => {
  const env = seededEnv();
  const index = env.call('doGet', { parameter: {} }).content;
  for (const view of ['Admin', 'Booking', 'PTBooking', 'public', '../x']) {
    assert.equal(env.call('doGet', { parameter: { view } }).content, index, view);
  }
  assert.notEqual(env.call('doGet', { parameter: { view: 'Landing' } }).content, index);
});

test('doGet?view=prices serves public package JSON only', () => {
  const env = seededEnv();
  const out = env.call('doGet', { parameter: { view: 'prices' } });
  assert.equal(out.mime, 'JSON');
  const data = JSON.parse(out.content);
  assert.deepEqual(data.categories.map(c => c.id), ['student', 'college', 'regular', 'premium', 'core']);
  assert.ok(data.packages.length > 0);
  assert.ok(data.packages.every(p => p.aktif && !('phone' in p)));
  assert.ok(!data.packages.some(p => p.namaPaket === 'Lama'));   // inactive hidden
});

test('doGet sets the tab icon per site, and the landing draws the real X mark (no chevron)', () => {
  const env = seededEnv();
  assert.equal(env.call('doGet', { parameter: { view: 'Landing' } }).faviconUrl, 'https://xnkbooking.my.id/favicon.ico');
  assert.equal(env.call('doGet', { parameter: {} }).faviconUrl, 'https://xnk.my.id/favicon.ico');
  const landing = env.call('doGet', { parameter: { view: 'Landing' } }).content;
  assert.ok(!landing.includes('M7 11l5-5 5 5'), 'chevron path is gone');
  assert.equal((landing.match(/fill-rule="evenodd" d="M/g) || []).length, 3, 'nav, intro and footer use the X mark');
});

test('doPost gateway: member token still required, unknown and non-API names refused', () => {
  const env = seededEnv();
  const post = body => JSON.parse(env.call('doPost', { postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).content);
  assert.equal(post('not json').ok, false);
  assert.equal(post({ fn: 'getMembers', args: [env.adminToken()] }).ok, true);    // admin fn reachable, with the admin token
  assert.equal(post({ fn: 'getMembers', args: [env.memberToken(KEY_A)] }).auth, true);
  assert.equal(post({ fn: 'getMembers', args: [] }).auth, true);
  assert.equal(post({ fn: 'constructor', args: [] }).ok, false);
  const noAuth = post({ fn: 'getPortalMore', args: ['nope'] });
  assert.equal(noAuth.ok, false);
  assert.equal(noAuth.auth, true);
  assert.equal(post({ fn: 'getPortalMore', args: [env.adminToken()] }).auth, true);
  const ok = post({ fn: 'getPortalMore', args: [env.memberToken(KEY_A)] });
  assert.equal(ok.ok, true);
  assert.ok(ok.data);
  assert.equal(post({ fn: 'getMyProgressPhoto', args: [env.memberToken(KEY_A), 'PHT-x'] }).error, 'Foto tidak ditemukan.');
  assert.equal(post({ fn: 'deleteMyProgressPhoto', args: ['nope', 'PHT-x'] }).auth, true);
  assert.equal(post({ fn: 'getPortalMore', args: ['x'.repeat(250000)] }).ok, false);   // only uploads may be large
  assert.equal(post({ fn: 'uploadMyProgressPhoto', args: [env.memberToken(KEY_A), 'x'.repeat(250000), 'image/gif', 'depan'] }).error, 'Foto harus berupa JPG, PNG, atau WEBP.');
  assert.equal(post({ fn: 'getMyShareData', args: ['nope', 'minggu'] }).auth, true);
  assert.equal(post({ fn: 'memberLoginByPhone', args: ['081111111111'] }).data.member.id, 'PT-A');
});

test('doPost gateway: every admin and member function refuses a bad token with auth:true', () => {
  const env = seededEnv();
  const post = body => JSON.parse(env.call('doPost', { postData: { contents: JSON.stringify(body) } }).content);
  for (const fn of [...ADMIN, ...MEMBER]) {
    const r = post({ fn, args: ['nope'] });
    assert.equal(r.ok, false, fn);
    assert.equal(r.auth, true, fn + ' must answer AUTH_REQUIRED through doPost');
  }
  const mt = env.memberToken(KEY_A);
  for (const fn of ADMIN) assert.equal(post({ fn, args: [mt] }).auth, true, fn + ' must refuse a member token');
});

test('doPost gateway: owner, trigger, entry points and helpers are not reachable', () => {
  const env = seededEnv();
  const post = body => JSON.parse(env.call('doPost', { postData: { contents: JSON.stringify(body) } }).content);
  const names = [...OWNER, ...TRIGGER, 'doGet', 'doPost', 'include', 'sanitizeValue', 'escapeHtmlTelegram', '_apiTable_', '_appApi_', 'requireAdmin_', 'hasOwnProperty', 'toString', '__proto__'];
  for (const fn of names) {
    const r = post({ fn, args: [] });
    assert.equal(r.ok, false, fn);
    assert.equal(r.error, 'Permintaan tidak valid.', fn);
  }
});

test('doPost gateway: an unknown function says so (code unknown_fn) without revealing more; getServerInfo is public and data-free (T-2220)', () => {
  const env = seededEnv();
  const post = body => JSON.parse(env.call('doPost', { postData: { contents: JSON.stringify(body) } }).content);
  const r = post({ fn: 'fungsiDariVersiBaru', args: [] });
  assert.deepEqual([r.ok, r.error, r.code, r.auth], [false, 'Permintaan tidak valid.', 'unknown_fn', false]);
  assert.equal(post({ fn: 42 }).code, 'bad_request');
  const info = post({ fn: 'getServerInfo', args: [] });
  assert.equal(info.ok, true);
  assert.deepEqual(info.data, { api: info.v, lib: null }, 'production has no Library build stamp');
});

test('doPost gateway: public functions work without a token; admin login round trip; replies carry the API version', () => {
  const env = seededEnv();
  const raw = body => JSON.parse(env.call('doPost', { postData: { contents: JSON.stringify(body) } }).content);
  assert.equal(raw({ fn: 'getPriceListPublic', args: [] }).ok, true);
  assert.equal(raw({ fn: 'getCoaches', args: [] }).ok, true);
  const bad = raw({ fn: 'adminLogin', args: ['000000'] });
  assert.equal(bad.ok, false);
  assert.equal(bad.v, 1);
  const good = raw({ fn: 'adminLogin', args: [ADMIN_PIN] });
  assert.equal(good.ok, true);
  assert.equal(good.v, 1);
  assert.equal(raw({ fn: 'checkAdminSession', args: [good.data.token] }).ok, true);
  assert.equal(raw({ fn: 'nope', args: [] }).v, 1);
});

test('doPost gateway: size limits per function', () => {
  const env = seededEnv();
  const post = body => JSON.parse(env.call('doPost', { postData: { contents: JSON.stringify(body) } }).content);
  const mt = env.memberToken(KEY_A);
  const big = 'x'.repeat(1700000);
  // progress photos stay at 1.6 MB (resized in the browser); other uploads may be larger and reach their own checks
  assert.equal(post({ fn: 'uploadMyProgressPhoto', args: [mt, big, 'image/jpeg', 'depan'] }).error, 'Permintaan tidak valid.');
  assert.notEqual(post({ fn: 'uploadMemberPhoto', args: [mt, big, 'a.gif', 'image/gif'] }).error, 'Permintaan tidak valid.');
  assert.equal(post({ fn: 'getMemberProfile', args: [mt, big] }).error, 'Permintaan tidak valid.');
  assert.equal(post({ fn: 'uploadMemberPhoto', args: [mt, 'x'.repeat(7300000), 'a.gif', 'image/gif'] }).error, 'Permintaan tidak valid.');
});
