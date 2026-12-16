'use strict';
// T-3134 part 2: usage watch for the Free plan and grouped error alerts.
const test = require('node:test');
const assert = require('node:assert');
const U = require('../adapters/usage.js');

const MB = 1024 * 1024;

test('levels: percent of each Free limit, 70 / 90 reached', () => {
  const all = U.levels({ db: 360 * MB, storage: 100 * MB, calls: 460000, egress: 0 });
  const by = Object.fromEntries(all.map(x => [x.key, x]));
  assert.equal(by.db.pct, 72);
  assert.equal(by.db.level, 70);
  assert.equal(by.calls.level, 90);
  assert.equal(by.storage.level, 0);
  assert.equal(by.egress.pct, 0);
});

test('toAlert: only a level higher than the one already sent this month', () => {
  const all = U.levels({ db: 360 * MB, storage: 0, calls: 460000, egress: 0 });
  assert.deepEqual(U.toAlert(all, {}).map(x => x.key), ['db', 'calls']);
  assert.deepEqual(U.toAlert(all, { db: 70, calls: 70 }).map(x => x.key), ['calls']);
  assert.deepEqual(U.toAlert(all, { db: 70, calls: 90 }), []);
});

test('wib: day, month and hour in Jakarta time', () => {
  assert.deepEqual(U.wib(new Date('2026-12-31T18:30:00Z')), { day: '2027-01-01', month: '2027-01', hour: 1 });
});

test('alert texts hold numbers and coach names only', () => {
  const all = U.levels({ db: 460 * MB, storage: 0, calls: 1000, egress: 0 });
  const m = U.usageMail(U.toAlert(all, {}), all, [{ tenant: 'xnk', bytes: 300 * MB }], '2026-12-07');
  assert.match(m.subject, /90 %/);
  assert.match(m.text, /Database: 460 MB dari 500 MB \(92 %\)/);
  assert.match(m.text, /xnk: 300 MB/);
  const e = U.errorMail([{ where: 'request', tenant: 'xnk', n: 3 }], new Date('2026-12-07T00:00:00Z'), new Date('2026-12-07T00:30:00Z'));
  assert.match(e.subject, /3 kesalahan/);
  assert.match(e.text, /request · xnk: 3×/);
});

test('health email (D112): daily for 14 days after a move, then Mondays, from 07:00 WIB', () => {
  const at = iso => new Date(iso);
  const moved = Date.parse('2026-12-09T15:16:49Z');
  const due = iso => U.healthDue(U.wib(at(iso)), at(iso), [moved]);
  assert.equal(due('2026-12-09T23:30:00Z'), false, '06:30 WIB: too early');
  assert.equal(due('2026-12-10T00:05:00Z'), true, '07:05 WIB the day after the move');
  assert.equal(due('2026-12-23T00:05:00Z'), true, 'day 13');
  assert.equal(due('2026-12-25T00:05:00Z'), false, 'Friday after two weeks');
  assert.equal(due('2026-12-28T00:05:00Z'), true, 'Monday');
  assert.equal(U.healthDue(U.wib(at('2026-12-28T00:05:00Z')), at('2026-12-28T00:05:00Z'), []), true, 'no move: Mondays only');
});

test('health email text: numbers and coach names only, says when all is well', () => {
  const items = U.levels({ db: 20 * MB, storage: 0, calls: 1500, egress: 10 * MB });
  const base = { day: '2026-12-11', yesterday: '2026-12-10', calls: 380, bytes: 2 * MB, items,
    coaches: [{ tenant: 'xnk', reminder: Date.parse('2026-12-11T08:40:00Z'), mails: 3, copy: 0 }] };
  const ok = U.healthMail(Object.assign({ errors: [] }, base));
  assert.match(ok.subject, /baik/);
  assert.match(ok.text, /Kesalahan: tidak ada/);
  assert.match(ok.text, /xnk: pengingat terakhir 2026-12-11 15:40 WIB, email hari ini 3, salinan ke Sheet belum pernah/);
  const bad = U.healthMail(Object.assign({ errors: [{ where: 'tick-stopped', tenant: '', n: 2 }] }, base));
  assert.match(bad.subject, /2 kesalahan/);
  assert.match(bad.text, /tick-stopped · -: 2×/);
  assert.doesNotMatch(bad.text + ok.text, /@|\+62|08\d{8}/);
});

test('push stats (Fase AL Wave 5): runs add up per WIB day, 14 days kept, 7-day totals', () => {
  let d = U.pushAdd({}, '2026-12-16', { sent: 3, failed: 1, gone: 0 });
  d = U.pushAdd(d, '2026-12-16', { sent: 2, failed: 0, gone: 1 });
  assert.deepEqual(d['2026-12-16'], [5, 1, 1]);
  for (let i = 1; i <= 20; i++) d = U.pushAdd(d, '2026-11-' + String(i).padStart(2, '0'), { sent: 1 });
  assert.equal(Object.keys(d).length, U.PUSH_KEEP_DAYS);
  assert.ok(d['2026-12-16'], 'newest day kept');
  const w = U.pushWeek({ '2026-12-09': [100, 0, 0], '2026-12-10': [4, 2, 1], '2026-12-16': [5, 1, 1], '2026-12-17': [9, 9, 9] }, '2026-12-16');
  assert.deepEqual(w, { sent: 9, failed: 3, gone: 2 });
});

if (process.env.XNK_PG_URL) {
  const postgres = require('postgres');
  const { applySchema } = require('./pg-schema.js');
  const sql = postgres(process.env.XNK_PG_URL, { max: 2, onnotice: () => {} });

  test('postgres: counts calls, alerts once per level per month, errors grouped at most every 30 minutes', async () => {
    await applySchema(sql);
    // These tables are global (one per project); this test is their only writer in the suite.
    await sql`truncate usage_daily, usage_errors, usage_state`;
    const t = new Date('2026-12-07T02:00:00Z');   // 09:00 WIB
    await U.record(sql, t, 1000);
    await U.record(sql, t, 500);
    const d = await sql`select calls, bytes from usage_daily where day = '2026-12-07'`;
    assert.deepEqual([Number(d[0].calls), Number(d[0].bytes)], [2, 1500]);

    const mails = [];
    const send = async m => { mails.push(m); return 'ok'; };
    const tiny = { db: 1, storage: 1024 * MB, calls: 500000, egress: 5 * 1024 * MB };
    // Database "limit" of 1 byte for the test: always over 90 %.
    const watch = (now) => U.watch(sql, { now, send, to: 'owner@example.com', limits: tiny });
    const r1 = await watch(t);
    assert.equal(r1.usage.alerted, true);
    assert.equal(mails.length, 1);
    assert.equal(mails[0].to, 'owner@example.com');
    assert.match(mails[0].text, /Database/);
    // Same day: not measured again. Next day, same month, same level: measured, no new email.
    assert.equal((await watch(new Date('2026-12-07T05:00:00Z'))).usage, undefined);
    const r2 = await watch(new Date('2026-12-08T02:00:00Z'));
    assert.equal(r2.usage.alerted, false);
    assert.equal(mails.length, 1);
    // Before 08:00 WIB nothing is measured.
    assert.equal((await watch(new Date('2026-12-08T23:00:00Z'))).usage, undefined);   // 06:00 WIB on the 9th

    // Errors: grouped into one email, then quiet for 30 minutes.
    const at = new Date('2026-12-09T02:50:00Z');
    await U.recordError(sql, 'request', 'xnk', at);
    await U.recordError(sql, 'request', 'xnk', at);
    await U.recordError(sql, 'tick', 'budi', at);
    const e1 = await watch(new Date('2026-12-09T03:00:00Z'));
    assert.equal(e1.errors, 3);
    assert.equal(mails.length, 2, 'usage level already sent this month: only the error email');
    assert.match(mails[1].text, /request · xnk: 2×/);
    assert.match(mails[1].text, /tick · budi: 1×/);
    await U.recordError(sql, 'request', 'xnk', new Date('2026-12-09T03:10:00Z'));
    assert.equal((await watch(new Date('2026-12-09T03:20:00Z'))).errors, undefined, 'quiet for 30 minutes');
    assert.equal((await watch(new Date('2026-12-09T03:31:00Z'))).errors, 1, 'then the new one');
    assert.equal(mails.length, 3);
    // A new month alerts again.
    const r3 = await watch(new Date('2027-01-01T02:00:00Z'));
    assert.equal(r3.usage.alerted, true);
    // Without a mailer nothing is sent and nothing breaks.
    await U.recordError(sql, 'request', 'xnk', new Date('2027-01-02T01:00:00Z'));
    const r4 = await U.watch(sql, { now: new Date('2027-01-02T02:00:00Z'), limits: tiny });
    assert.equal(r4.usage.alerted, false);
  });
  test('postgres: a stopped tick is counted; health email once a day with the moved coach', async () => {
    await applySchema(sql);
    await sql`truncate usage_daily, usage_errors, usage_state`;
    await U.tickStart(sql, new Date('2026-12-10T00:00:00Z'));
    await U.tickStart(sql, new Date('2026-12-10T00:05:00Z'));   // the first one never ended
    await U.tickEnd(sql, new Date('2026-12-10T00:05:05Z'));
    await U.tickStart(sql, new Date('2026-12-10T00:10:00Z'));
    const er = await sql`select where_ from usage_errors`;
    assert.deepEqual(er.map(r => r.where_), ['tick-stopped']);

    await sql`delete from props where tenant_id = 'hx1'`;
    await sql`insert into tenant_state (tenant_id) values ('hx1') on conflict do nothing`;
    await sql`insert into props (tenant_id, key, value) values ('hx1', 'XNK_LIVE', 'true'), ('hx1', 'RMD_LAST_tick', '1796881202676'),
      ('hx1', 'XNK_CUTOVER', ${JSON.stringify({ done: true, log: [{ step: 'done', t: '2026-12-09T15:16:49Z' }] })})`;
    await U.exportSeen(sql, 'hx1', new Date('2026-12-10T19:00:00Z'));
    const mails = [];
    const send = async m => { mails.push(m); };
    const h = now => U.health(sql, { now, send, to: 'owner@example.com' });
    assert.equal(await h(new Date('2026-12-10T23:00:00Z')), null, '06:00 WIB');
    assert.equal((await h(new Date('2026-12-11T00:05:00Z'))).sent, true);
    assert.equal(await h(new Date('2026-12-11T00:10:00Z')), null, 'once a day');
    assert.equal(mails.length, 1);
    assert.match(mails[0].text, /tick-stopped/);
    assert.match(mails[0].text, /hx1: pengingat terakhir 2026-12-10 12:40 WIB, email hari ini 0, salinan ke Sheet 2026-12-11 02:00 WIB/);
    assert.ok(!/Cadangan malam coach baru/.test(mails[0].text), 'no signed-up coaches yet: no line');
    // Signed-up coaches' nightly backups (adapters/night.js): one fresh, one stale.
    await sql`delete from usage_state where key like 'backup:%'`;
    await U.backupSeen(sql, 'baru1', new Date('2026-12-11T19:30:00Z'));
    await U.backupSeen(sql, 'baru2', new Date('2026-12-09T19:30:00Z'));
    await sql`delete from usage_state where key = 'health'`;
    await h(new Date('2026-12-12T00:05:00Z'));
    assert.match(mails[1].text, /Cadangan malam coach baru: 1 dari 2 coach diambil dalam 26 jam \(! tertua 2026-12-10 02:30 WIB\)\./);
    await sql`delete from usage_state where key like 'backup:%'`;
    await sql`delete from props where tenant_id = 'hx1'`;
    await sql`delete from tenant_state where tenant_id = 'hx1'`;
  });
  test.after(() => sql.end());

  test('postgres: push stats per coach (devices from PushSubs, 7-day delivery)', async () => {
    await applySchema(sql);
    const T = 'pushstat-t1', now = new Date('2026-12-16T03:00:00Z');
    await sql`delete from sheet_rows where tenant_id = ${T}`;
    await sql`delete from usage_state where key = ${'push:' + T}`;
    const rows = [['Sub ID', 'Peran'], ['a1', 'admin', '', 'https://fcm.googleapis.com/x'], ['m1', 'member', 'M1', 'fcm:tok'], ['m2', 'member', 'M2', 'https://web.push.apple.com/y'], ['', '']];
    for (let i = 0; i < rows.length; i++) await sql`insert into sheet_rows (tenant_id, sheet, row_no, cells) values (${T}, 'PushSubs', ${i + 1}, ${sql.json(rows[i])})`;
    await U.pushSeen(sql, T, { sent: 4, failed: 1, gone: 0 }, now);
    await U.pushSeen(sql, T, { sent: 0, failed: 0, gone: 0 }, now);   // nothing sent: no write
    await U.pushSeen(sql, T, { sent: 1, failed: 0, gone: 2 }, now);
    const v = (await U.pushView(sql, now))[T];
    assert.deepEqual(v, { coach: 1, client: 2, app: 1, sent: 5, failed: 1, gone: 2 });
  });
}
