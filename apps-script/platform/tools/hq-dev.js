'use strict';
// New XNK HQ, wave 2: the page on this computer with sample data, for building and screenshots (tools/hq-check.js).
// Runs the real servers (adapters/hq.js + hq2.js) on a local Postgres in its own schema "hqdev"; coach engines, email
// and usage numbers are faked. Nothing leaves the machine.
//   XNK_PG_URL=postgres://… node apps-script/platform/tools/hq-dev.js [port]   → http://localhost:<port>/adminxnk/  (PIN 123456)
const fs = require('fs');
const path = require('path');
const http = require('http');
const HERE = path.join(__dirname, '..');
const { createHq, pure } = require(path.join(HERE, 'adapters', 'hq.js'));
const { createPay, crc16 } = require(path.join(HERE, 'adapters', 'hq-pay.js'));
const { createHq2, rules } = require(path.join(HERE, 'adapters', 'hq2.js'));
const { applySql } = require(path.join(HERE, 'tests', 'pg-schema.js'));
const { hqFiles } = require(path.join(__dirname, 'build-hq.js'));
const U = require(path.join(HERE, 'adapters', 'usage.js'));
const { createHealth } = require(path.join(HERE, 'adapters', 'health.js'));

const PIN = '123456';
const SCH = 'hqdev';
const ENG = s => 'https://abcdefghijklmnopqrst.supabase.co/functions/v1/xnk-engine/' + s;
const SECRET = n => String(n).repeat(40);
const DAY = 864e5;
const wib = (t, d) => new Date(t + 7 * 3600e3 + (d || 0) * DAY).toISOString().slice(0, 10);
// A small grey "photo" for the proof sheet (PNG, 2×2).
const PROOF = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGNkYGD4z8DAwMDAxMDAAAAMBgEDf6rXqgAAAABJRU5ErkJggg==';

async function seed(sql, legacy, now) {
  await sql.unsafe('create schema if not exists ' + SCH);
  await applySql(sql, 'set search_path to ' + SCH + ';\n' + fs.readFileSync(path.join(HERE, 'adapters', 'schema.sql'), 'utf8') + '\n' + fs.readFileSync(path.join(HERE, 'adapters', 'hq.sql'), 'utf8'));
  for (const t of ['hq_pay_in', 'hq_pay_orders', 'hq_chat_templates', 'hq_notes', 'hq_use', 'hq_log', 'hq_banners', 'hq_referrals', 'hq_code_uses', 'hq_codes', 'hq_perks', 'hq_history', 'hq_payments', 'hq_plans', 'hq_subs', 'hq_coaches', 'hq_settings', 'props', 'tenant_state', 'tenants', 'sheet_meta', 'sheet_rows', 'usage_daily', 'usage_errors', 'usage_state']) {
    await sql.unsafe('delete from ' + SCH + '.' + t);
  }
  const pin = await legacy.hashSecret(PIN);
  await sql`insert into hq_settings (key, value) values ('SESSION_SECRET', ${sql.json('s'.repeat(64))}), ('PIN_HASH', ${sql.json(pin)}), ('LIVE', ${sql.json('1')}),
    ('PAY_INFO', ${sql.json({ bank: 'BRI', account: '0123 4567 8901', holder: 'XNK Coach' })}), ('PAY_INFO_USD', ${sql.json({ swift: 'BRINIDJA' })}), ('PUSAT_EMAIL', ${sql.json('laporan@xnkcoach.id')}), ('DAILY_DAY', ${sql.json(wib(now))})`;
  // [slug, brand, email, days since sign-up, MemberData rows, last active (days ago), source]
  const C = [
    ['xnk', 'XNK Personal Training', 'pemilik@xnkcoach.id', 330, 64, 0, ''],
    ['claudia', 'Claudia', 'claudia@contoh.id', 34, 6, 1, 'signup'],
    ['vinna', 'Vinna', 'vinna@contoh.id', 30, 19, 0, ''],
    ['sari', 'Sari Fit Studio', 'sari@contoh.id', 22, 27, 2, 'signup'],
    ['andi', 'Andi', 'andi@contoh.id', 12, 2, 2, 'signup'],
    ['rina', 'Rina', 'rina@contoh.id', 2, 3, 0, 'signup'],
    ['dimas', 'Dimas', 'dimas@contoh.id', 4, 0, 0, 'signup'],
  ];
  for (const [i, c] of C.entries()) {
    const at = new Date(now - c[3] * DAY);
    await sql`insert into hq_coaches (slug, exec, secret, source, registered_at) values (${c[0]}, ${ENG(c[0])}, ${SECRET(i + 1)}, ${c[6]}, ${at})`;
    await sql`insert into tenants (tenant_id, brand, email, created_at) values (${c[0]}, ${c[1]}, ${c[2]}, ${at})`;
    await sql`insert into tenant_state (tenant_id, version, updated_at) values (${c[0]}, 5, ${new Date(now - c[5] * DAY - 3600e3)})`;
    await sql`insert into sheet_meta (tenant_id, sheet, version, n_rows) values (${c[0]}, 'MemberData', 1, ${c[4] + 1})`;
    await sql`insert into props (tenant_id, key, value) values (${c[0]}, 'ADMIN_PIN', '111111')`;
    // Coach profile (name, WhatsApp) for the chat button; made-up numbers. Dimas has none.
    await sql`insert into sheet_rows (tenant_id, sheet, row_no, cells) values (${c[0]}, 'Coaches', 1, ${sql.json(['ID', 'Nama Coach', 'No WA', 'Status Aktif'])}),
      (${c[0]}, 'Coaches', 2, ${sql.json(['c1', 'Coach ' + c[1].split(' ')[0], c[0] === 'dimas' ? '' : '08120000000' + i, true])})`;
    // Panel use: Claudia went quiet 9 days ago.
    const used = c[0] === 'claudia' ? 9 : c[5];
    await sql`insert into hq_use (slug, day, fn, n, last_at) values (${c[0]}, ${wib(now, -used)}, 'getAdminBootstrap', 4, ${new Date(now - used * DAY - 3600e3)})`;
  }
  const sub = (slug, tier, price, due, email, trial) => sql`insert into hq_subs (slug, tier, cycle, price, due, email, trial) values (${slug}, ${tier}, 'bulanan', ${price}, ${due}, ${email}, ${trial || ''})`;
  await sub('xnk', 'gratis', 0, '', 'pemilik@xnkcoach.id');
  await sub('claudia', 'pro30', 249000, wib(now, 27), 'claudia@contoh.id');
  await sub('vinna', 'pro', 399000, wib(now, 3), 'vinna@contoh.id');
  await sub('sari', 'studio', 699000, wib(now, 80), 'sari@contoh.id');
  await sub('andi', 'free', 0, '', 'andi@contoh.id', wib(now, 9));
  await sub('rina', 'free', 0, '', 'rina@contoh.id');
  await sub('dimas', 'free', 0, '', 'dimas@contoh.id', wib(now, 13));
  await sql`insert into hq_plans (slug, pushed) values ('rina', ${sql.json({ at: new Date(now).toISOString(), usage: { clients: { used: 3, max: 3 } } })})`;
  await sql`insert into hq_plans (slug, pushed) values ('claudia', ${sql.json({ at: new Date(now).toISOString(), usage: { clients: { used: 6, max: 30 } } })})`;
  const pay = (slug, d, amount, method, note) => sql`insert into hq_payments (slug, at, date, amount, kind, due, next, note, method) values (${slug}, ${new Date(now - d * DAY).toISOString()}, ${wib(now, -d)}, ${amount}, 'langganan', '', '', ${note || ''}, ${method})`;
  await pay('claudia', 34, 249000, 'transfer'); await pay('vinna', 27, 399000, 'qris'); await pay('claudia', 4, 249000, 'transfer');
  await pay('rina', 74, 149000, 'transfer'); await pay('rina', 44, 149000, 'transfer'); await pay('sari', 50, 699000, 'transfer', 'Studio bulan pertama'); await pay('vinna', 57, 399000, 'transfer');
  // Sari: free Studio for 2 months (then billed); Vinna: 20 % for 3 bills.
  await sql`insert into hq_perks (slug, kind, tier, until, after, reason, notify) values ('sari', 'free', 'studio', ${wib(now, 79)}, 'bill', 'Gym mitra', true)`;
  await sql`insert into hq_perks (slug, kind, disc_kind, disc_value, bills, notify) values ('vinna', 'discount', 'pct', 20, 3, true)`;
  await sql`insert into hq_codes (code, kind, value, bills, max_uses, plans, until) values ('FOUNDING20', 'pct', 20, 6, 20, '[]', ${wib(now, 46)}), ('GYMPWT', 'months', 1, null, 10, '[]', '')`;
  await sql`insert into hq_codes (code, kind, value, bills, max_uses, plans, until, is_on) values ('LEBARAN', 'rp', 50000, 1, null, '["starter"]', '', false)`;
  await sql`insert into hq_code_uses (code, slug) values ('FOUNDING20', 'claudia'), ('GYMPWT', 'sari')`;
  await sql`insert into hq_referrals (invited, inviter, signed_at, paid_at) values ('andi', 'claudia', ${new Date(now - 5 * DAY)}, ''), ('rina', 'claudia', ${new Date(now - 2 * DAY)}, '')`;
  await sql`insert into hq_banners (text, target, until) values ('Malam ini 22:00 ada perawatan 15 menit.', 'all', ${wib(now, 4)})`;
  const log = (slug, what, by, d, n) => sql`insert into hq_log (at, slug, what, by, notified) values (${new Date(now - d * 3600e3)}, ${slug}, ${what}, ${by}, ${!!n})`;
  await log('claudia', 'Coach daftar lewat undangan', 'sistem', 34 * 24); await log('claudia', 'Bayar Rp 249.000 dicatat (kode FOUNDING20)', 'owner', 4 * 24, true);
  await log('claudia', 'Mengundang rina', 'sistem', 48); await log('vinna', 'Diskon 20% · 3 tagihan', 'owner', 60, true);
  await log('sari', 'Akses gratis: Studio sampai ' + wib(now, 79) + ', lalu ditagih Studio (Gym mitra)', 'owner', 30, true);
  await sql`insert into hq_notes (slug, text, follow, created_at) values ('sari', 'Tanya jadwal pindah ke paket Studio berbayar.', ${wib(now)}, ${new Date(now - 6 * DAY)}),
    ('vinna', 'Mau tambah coach kedua bulan depan.', ${wib(now, 12)}, ${new Date(now - 2 * DAY)}), ('vinna', 'Suka fitur Kirim program.', '', ${new Date(now - 9 * DAY)})`;
  // A proof waiting from Claudia's panel (Bayar / naik paket).
  await sql`insert into props (tenant_id, key, value) values ('claudia', 'PLAN_PAY_REQ', ${JSON.stringify({ id: 'r1', status: 'menunggu', tier: 'pro30', cycle: 'bulanan', amount: 249000, at: new Date(now - 5 * 3600e3).toISOString() })})`;
}

// T-3552: sample data for Kesehatan. sick = a stopped clock, one old backup and a burst of errors.
async function seedHealth(sql, now, sick) {
  const ago = min => now - min * 60000;
  await U.setState(sql, 'tick', { start: ago(sick ? 41 : 2) - 700, end: ago(sick ? 41 : 2) });
  await U.setState(sql, 'usage', { day: wib(now) });
  const slugs = ['xnk', 'claudia', 'vinna', 'sari', 'andi', 'rina', 'dimas'];
  for (const [i, s] of slugs.entries()) {
    const old = sick && s === 'vinna';
    const at = ago((old ? 75 : 9) * 60 + i * 2);
    if (i < 3 && s !== 'claudia') await U.setState(sql, 'export:' + s, { at, full: at });
    else await U.setState(sql, 'backup:' + s, { at });
  }
  const err = (min, where, tenant) => sql`insert into usage_errors (at, where_, tenant) values (${new Date(ago(min))}, ${where}, ${tenant})`;
  await err(26 * 60, 'fn:saveWorkoutLog', 'vinna'); await err(26 * 60 + 4, 'fn:saveWorkoutLog', 'vinna'); await err(3 * 24 * 60, 'tick', 'claudia');
  if (sick) for (let i = 0; i < 14; i++) await err(3 + i * 3, 'fn:getPortalMore', 'sari');
  for (let i = 0; i < 7; i++) await sql`insert into usage_daily (day, calls, bytes) values (${wib(now, -i)}, ${[1240, 2110, 1980, 2304, 1650, 890, 1020][i]}, 1000000)`;
  const sub = (t, n, kind, who) => sql`insert into sheet_rows (tenant_id, sheet, row_no, cells) values (${t}, 'PushSubs', ${n}, ${sql.json(['s' + n, kind, who, 'https://push.example/' + n])})`;
  // Vinna's use: sessions and workouts over 8 weeks, and some features (made-up IDs, no names).
  const rowIn = (sheet, n, cells) => sql`insert into sheet_rows (tenant_id, sheet, row_no, cells) values ('vinna', ${sheet}, ${n}, ${sql.json(cells)})`;
  let rn = 2;
  for (let w = 0; w < 8; w++) for (let i = 0; i < [18, 16, 19, 12, 14, 9, 11, 7][w]; i++) {
    const at = now - (w * 7 + i % 7) * DAY - 3600e3;
    await rowIn('Schedules', rn, ['s' + rn, 'm' + i % 9, '', '', new Date(at).toISOString(), '', '', 'completed']);
    if (i % 3) await rowIn('WorkoutLog', rn, ['w' + rn, 'm' + i % 9, wib(at, 0)]);
    rn++;
  }
  for (const [fn, d] of [['completeSession', 12], ['saveWorkoutLog', 9], ['saveMemberProgram', 4], ['saveMemberMeasurement', 2], ['savePayment', 3], ['getPosterSlots', 1]]) {
    for (let i = 0; i < d; i++) await sql`insert into hq_use (slug, day, fn, n) values ('vinna', ${wib(now, -i * 2)}, ${fn}, 1) on conflict do nothing`;
  }
  await sub('xnk', 2, 'admin', 'owner'); await sub('xnk', 3, 'member', 'm1'); await sub('xnk', 4, 'member', 'm2'); await sub('vinna', 2, 'admin', 'c'); await sub('sari', 2, 'member', 'm9');
  await U.setState(sql, 'push:xnk', { days: { [wib(now)]: [38, 1, 0], [wib(now, -2)]: [51, 0, 1] } });
  await U.setState(sql, 'push:vinna', { days: { [wib(now, -1)]: [12, 0, 0] } });
}
// T-4200: clients (dates only matter) and completed sessions, so every kind of line in "Hari ini" can show.
async function seedSteps(sql, now) {
  const dmy = d => wib(now, -d).split('-').reverse().map(Number).join('/');
  for (const [slug, clients, days] of [['rina', [2, 2, 1], [1, 1, 1, 0]], ['andi', [12, 9], []], ['claudia', [30, 25, 20, 15, 12, 9], [30, 26, 20, 18, 12]], ['sari', [20, 18, 15], [1, 2, 3, 4, 9, 10]]]) {
    for (const [i, d] of clients.entries()) await sql`insert into sheet_rows (tenant_id, sheet, row_no, cells) values (${slug}, 'MemberData', ${i + 2}, ${sql.json(['k' + i, '', '', '', dmy(d)])})`;
    for (const [i, d] of days.entries()) await sql`insert into sheet_rows (tenant_id, sheet, row_no, cells) values (${slug}, 'Schedules', ${i + 2}, ${sql.json(['j' + i, 'k0', '', '', new Date(now - d * DAY - 3600e3).toISOString(), '', '', 'completed'])})`;
  }
}
// T-4207: a phone that reports, one QR on screen, one payment that turned on by itself and one without a match (made-up QRIS).
async function seedPay(sql, hq2, now) {
  const t = (k, v) => k + String(v.length).padStart(2, '0') + v;
  const b = t('00', '01') + t('01', '11') + t('26', t('00', 'ID.CONTOH.WWW') + t('01', '936000000000000001')) + t('53', '360') + t('58', 'ID') + t('59', 'TOKO CONTOH') + t('60', 'KOTA') + '6304';
  const h = async (fn, ...a) => { const r = await hq2.handle(JSON.stringify({ fn, args: a })); if (!r.ok) throw new Error(fn + ': ' + r.error); return r.data; };
  const tok = (await h('__login')).token;
  await h('hqPaySet', tok, { qris: b + crc16(b) });
  const key = (await h('hqPayReader', tok, true)).key;
  await h('hqPaySet', tok, { on: true });
  await h('hqPayIn', key, { ok: true, items: [] });
  const a = await hq2.pay.order('andi', { tier: 'pro30', cycle: 'bulanan' });
  await h('hqPayIn', key, { ok: true, items: [{ fp: 'a'.repeat(32), amount: a.amount, at: now - 60000 }] });
  await hq2.pay.order('rina', { tier: 'pro', cycle: 'bulanan' });
  await h('hqPayIn', key, { ok: true, items: [{ fp: 'b'.repeat(32), amount: 399000, at: now - 30000 }] });
}
const HEAD = 'b7e41c9d0a2f4e6b8c1d3f5a7b9c0d2e4f6a8b1c';
const fakeVersions = async (url) => {
  const j = String(url).includes('api.github.com') ? { ahead_by: 2, files: [{ filename: 'apps-script/platform/adapters/usage.js' }], commits: [{ sha: HEAD }] }
    : String(url).includes('app-latest') ? { code: 34, at: new Date(Date.now() - 30 * 3600e3).toISOString() }
      : { commit: HEAD, built: new Date(Date.now() - 2 * 3600e3).toISOString() };
  return { ok: true, json: async () => j };
};

async function main() {
  const PG = process.env.XNK_PG_URL;
  if (!PG) throw new Error('Set XNK_PG_URL (a local Postgres).');
  const port = Number(process.argv[2]) || 8790;
  const postgres = require('postgres');
  const sql = postgres(PG, { max: 4, onnotice: () => {}, connection: { search_path: SCH } });
  const P = pure(fs.readFileSync(path.join(HERE, '..', 'xnk-pusat', 'src', 'Pusat.gs'), 'utf8'));
  const R = rules(P);
  const mails = [];
  const fetch = async (url, init) => {
    init = init || {};
    let body = { ok: true, data: {} };
    if (init.method === 'POST') {
      const q = JSON.parse(init.body || '{}');
      if (q.fn === 'hubPlan') body = { ok: true, data: { plan: { clients: { used: 3, max: 30 }, coaches: { used: 1, max: 1 } } } };
      else if (q.fn === 'hubReadonly') body = { ok: true, data: { on: q.args[1] === true } };
      else if (q.fn === 'hubPayProof') {
        const slug = String(url).split('/').pop();
        const r = (await sql`select value from props where tenant_id = ${slug} and key = 'PLAN_PAY_REQ'`)[0];
        body = { ok: true, data: { req: r ? JSON.parse(r.value) : null, dataUrl: PROOF } };
      } else if (q.fn === 'hubPayDecide') {
        const slug = String(url).split('/').pop();
        await sql`update props set value = ${JSON.stringify({ status: 'selesai' })} where tenant_id = ${slug} and key = 'PLAN_PAY_REQ'`;
      }
    }
    const text = JSON.stringify(body);
    return { status: 200, ok: true, headers: { get: () => null }, text: async () => text, json: async () => body };
  };
  const mail = { send: async (m) => { mails.push(m); console.log('mail →', m.to, m.subject); return 'ok'; } };
  const legacy = createHq({ sql, pure: P, fetch, mail, ownerEmail: 'pemilik@xnkcoach.id', rules: R });
  await seed(sql, legacy, Date.now());
  await seedHealth(sql, Date.now(), process.env.HQ_DEV_SICK === '1');
  await seedSteps(sql, Date.now());
  const health = createHealth({ sql, usage: U, mail, ownerEmail: 'pemilik@xnkcoach.id', fetch: fakeVersions, engineSha: '01bb33d783da845d39d65d0a0df35d7a7a8942d0', repo: 'xnkzzxd/XNK',
    sites: [{ key: 'klien', url: 'https://app.example/version.json' }, { key: 'coach', url: 'https://coach.example/version.json' }], androidUrl: 'https://example/app-latest/version.json' });
  const hq2 = createHq2({ sql, pure: P, legacy, mail, health, createPay, ownerEmail: 'pemilik@xnkcoach.id',
    addCoach: async (f) => {
      await sql`insert into hq_coaches (slug, exec, secret, source) values (${f.slug}, ${ENG(f.slug)}, ${SECRET(9)}, 'signup')`;
      await sql`insert into tenants (tenant_id, brand, email) values (${f.slug}, ${f.name}, ${f.email})`;
      await sql`insert into hq_subs (slug, tier, email, trial) values (${f.slug}, 'free', ${f.email}, ${wib(Date.now(), 14)})`;
      return { slug: f.slug, pin: '482915' };
    },
    measure: async () => ({ nums: { db: 38 * 1048576, storage: 210 * 1048576, calls: 41000, egress: 620 * 1048576 }, coaches: [] }),
    limits: { db: 500 * 1048576, storage: 1024 * 1048576, calls: 500000, egress: 5 * 1024 * 1048576 } });
  await seedPay(sql, { pay: hq2.pay, handle: async (b) => { const q = JSON.parse(b); return q.fn === '__login' ? legacy.handle(JSON.stringify({ fn: 'pusatLogin', args: [PIN] })) : hq2.handle(b); } }, Date.now());
  const engine = 'http://localhost:' + port + '/functions/v1/xnk-engine/';
  const files = hqFiles({ engine }).files;
  const slow = Number(process.env.HQ_DEV_SLOW || 0);
  http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/functions/v1/xnk-engine/hq' && req.method === 'POST') {
      let body = ''; for await (const ch of req) body += ch;
      if (slow) await new Promise(r => setTimeout(r, slow));
      let fn = ''; try { fn = JSON.parse(body).fn; } catch (e) { /* bad body */ }
      const r = hq2.owns(fn) ? await hq2.handle(body) : await legacy.handle(body);
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(r)); return;
    }
    if (u.pathname === '/adminxnk') { res.writeHead(301, { location: '/adminxnk/' }); res.end(); return; }
    const name = u.pathname === '/adminxnk/' ? 'adminxnk/index.html' : u.pathname.replace(/^\//, '');
    const f = files[name];
    if (!f) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'content-type': name.endsWith('.css') ? 'text/css' : name.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(f);
  }).listen(port, () => console.log('XNK HQ dev: http://localhost:' + port + '/adminxnk/  (PIN ' + PIN + ')'));
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { seed, seedHealth, PIN };
