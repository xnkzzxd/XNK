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
const { createHq2, rules } = require(path.join(HERE, 'adapters', 'hq2.js'));
const { applySql } = require(path.join(HERE, 'tests', 'pg-schema.js'));
const { hqFiles } = require(path.join(__dirname, 'build-hq.js'));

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
  for (const t of ['hq_log', 'hq_banners', 'hq_referrals', 'hq_code_uses', 'hq_codes', 'hq_perks', 'hq_history', 'hq_payments', 'hq_plans', 'hq_subs', 'hq_coaches', 'hq_settings', 'props', 'tenant_state', 'tenants', 'sheet_meta']) {
    await sql.unsafe('delete from ' + SCH + '.' + t);
  }
  const pin = await legacy.hashSecret(PIN);
  await sql`insert into hq_settings (key, value) values ('SESSION_SECRET', ${sql.json('s'.repeat(64))}), ('PIN_HASH', ${sql.json(pin)}), ('LIVE', ${sql.json('1')}),
    ('PAY_INFO', ${sql.json({ bank: 'BRI', account: '0123 4567 8901', holder: 'XNK Coach' })}), ('PUSAT_EMAIL', ${sql.json('laporan@xnkcoach.id')}), ('DAILY_DAY', ${sql.json(wib(now))})`;
  // [slug, brand, email, days since sign-up, MemberData rows, last active (days ago), source]
  const C = [
    ['xnk', 'XNK Personal Training', 'pemilik@xnkcoach.id', 330, 64, 0, ''],
    ['claudia', 'Claudia', 'claudia@contoh.id', 34, 6, 1, 'signup'],
    ['vinna', 'Vinna', 'vinna@contoh.id', 30, 19, 0, ''],
    ['sari', 'Sari Fit Studio', 'sari@contoh.id', 22, 27, 2, 'signup'],
    ['andi', 'Andi', 'andi@contoh.id', 5, 2, 2, 'signup'],
    ['rina', 'Rina', 'rina@contoh.id', 2, 3, 0, 'signup'],
    ['dimas', 'Dimas', 'dimas@contoh.id', 1, 0, 0, 'signup'],
  ];
  for (const [i, c] of C.entries()) {
    const at = new Date(now - c[3] * DAY);
    await sql`insert into hq_coaches (slug, exec, secret, source, registered_at) values (${c[0]}, ${ENG(c[0])}, ${SECRET(i + 1)}, ${c[6]}, ${at})`;
    await sql`insert into tenants (tenant_id, brand, email, created_at) values (${c[0]}, ${c[1]}, ${c[2]}, ${at})`;
    await sql`insert into tenant_state (tenant_id, version, updated_at) values (${c[0]}, 5, ${new Date(now - c[5] * DAY - 3600e3)})`;
    await sql`insert into sheet_meta (tenant_id, sheet, version, n_rows) values (${c[0]}, 'MemberData', 1, ${c[4] + 1})`;
    await sql`insert into props (tenant_id, key, value) values (${c[0]}, 'ADMIN_PIN', '111111')`;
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
  await pay('sari', 50, 699000, 'transfer', 'Studio bulan pertama'); await pay('vinna', 57, 399000, 'transfer');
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
  // A proof waiting from Claudia's panel (Bayar / naik paket).
  await sql`insert into props (tenant_id, key, value) values ('claudia', 'PLAN_PAY_REQ', ${JSON.stringify({ id: 'r1', status: 'menunggu', tier: 'pro30', cycle: 'bulanan', amount: 249000, at: new Date(now - 5 * 3600e3).toISOString() })})`;
}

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
  const hq2 = createHq2({ sql, pure: P, legacy, mail,
    addCoach: async (f) => {
      await sql`insert into hq_coaches (slug, exec, secret, source) values (${f.slug}, ${ENG(f.slug)}, ${SECRET(9)}, 'signup')`;
      await sql`insert into tenants (tenant_id, brand, email) values (${f.slug}, ${f.name}, ${f.email})`;
      await sql`insert into hq_subs (slug, tier, email, trial) values (${f.slug}, 'free', ${f.email}, ${wib(Date.now(), 14)})`;
      return { slug: f.slug, pin: '482915' };
    },
    measure: async () => ({ nums: { db: 38 * 1048576, storage: 210 * 1048576, calls: 41000, egress: 620 * 1048576 }, coaches: [] }),
    limits: { db: 500 * 1048576, storage: 1024 * 1048576, calls: 500000, egress: 5 * 1024 * 1048576 } });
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
module.exports = { seed, PIN };
