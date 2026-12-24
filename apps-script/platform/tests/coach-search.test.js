// Phase AM Wave 6 (T-3406): coach search on xnkcoach.id: country list (2+ countries) and the "Online" choice
// (coaches who ticked "I also coach online"). Indonesian-only lists stay exactly as before.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const { buildXnkcoach } = require(path.join(ROOT, 'apps-script', 'pt-scheduler', 'tools', 'build-xnkcoach.js'));
const signup = require(path.join(ROOT, 'apps-script', 'platform', 'adapters', 'signup.js'));

function fakeHub() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-'));
  fs.writeFileSync(path.join(dir, 'hub.json'), JSON.stringify({
    contactUrl: 'https://wa.me/620000000000',
    coaches: [{
      slug: 'contoh', brand: 'Coach Contoh', exec: 'https://script.google.com/macros/s/AKfycbzTESTtestTESTtestTESTtestTESTtestTESTtest/exec',
      place: { name: 'Gym Contoh', city: 'Bandung' },
      moved: { app: 'https://app.xnkcoach.id/contoh/', exec: 'https://abcdefghijabcdefghij.supabase.co/functions/v1/xnk-engine/contoh' },
    }],
  }));
  return dir;
}
const ENGINE = 'https://abcdefghijabcdefghij.supabase.co/functions/v1/xnk-engine/';
function signups(list) {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'su-')), 'coaches.json');
  fs.writeFileSync(f, JSON.stringify({ coaches: list }));
  return f;
}
const read = (dir, f) => fs.readFileSync(path.join(dir, f), 'utf8');
const build = (list, extra) => buildXnkcoach(Object.assign({ outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'xc-')), hub: fakeHub(), engine: ENGINE, signups: list && signups(list) }, extra || {}));

test('Indonesian coaches only: no country list, no Online choice, no new card attributes', () => {
  const h = read(build([{ slug: 'budi', brand: 'Coach Budi', place: { name: '', city: 'Depok' } }]), 'index.html');
  assert.ok(!h.includes('id="countries"'));
  assert.ok(!h.includes('value="@online"'));
  assert.ok(!/data-cc=|data-online=/.test(h));
  assert.ok(h.includes('id="cities"'));
});

test('a foreign online coach: country list with counts and an Online choice in the city list', () => {
  const h = read(build([
    { slug: 'budi', brand: 'Coach Budi', place: { name: '', city: 'Depok' } },
    { slug: 'coach-ann', brand: 'Coach Ann', place: { name: 'Iron Gym', city: 'London' }, lang: 'en', country: 'GB', online: true },
  ]), 'index.html');
  assert.ok(/<select id="countries" aria-label="Saring per negara"><option value="">Semua negara \(3\)<\/option><option value="ID" data-cc>Indonesia \(2\)<\/option><option value="GB" data-cc>[^<]+ \(1\)<\/option><\/select>/.test(h), 'country list');
  assert.ok(h.includes('<option value="@online">Online (1)</option>'));
  assert.ok(/href="\/coach-ann\/"[^>]*data-cc="GB" data-online="1" data-q=/.test(h));
});

test('the English page shows English country names and labels', () => {
  const h = read(build([
    { slug: 'coach-ann', brand: 'Coach Ann', place: { name: '', city: 'London' }, lang: 'en', country: 'GB', online: true },
  ], { enSite: true }), 'en/index.html');
  assert.ok(h.includes('aria-label="Filter by country"'));
  assert.ok(h.includes('>All countries (2)<'));
  assert.ok(h.includes('<option value="GB" data-cc>United Kingdom (1)<'));
  assert.ok(h.includes('<option value="@online">Online (1)</option>'));
});

test('sign-up: the online tick is stored as COACH_ONLINE and read back by the public list', async () => {
  const base = { name: 'Coach Ann', wa: '0812 3456 7890', email: 'a@b.co', slug: 'coach-ann', city: 'Depok', pin: '482915', agree: true };
  assert.equal(signup.clean(Object.assign({ online: true }, base)).online, true);
  assert.ok(!('online' in signup.clean(base)));
  assert.ok(!('online' in signup.clean(Object.assign({ online: 'yes' }, base))));
  const props = signup.tenantProps(Object.assign(signup.clean(Object.assign({ online: true }, base))), { now: Date.now(), vapidPublic: '' });
  assert.equal(props.COACH_ONLINE, 'true');
  assert.ok(!('COACH_ONLINE' in signup.tenantProps(signup.clean(base), { now: Date.now(), vapidPublic: '' })));
  const sql = async () => [{ tenant_id: 'coach-ann', brand: 'Coach Ann', place: '', city: 'London', lang: 'en', country: 'GB', online: 'true' },
    { tenant_id: 'budi', brand: 'Coach Budi', place: '', city: 'Depok', lang: null, country: null, online: null }];
  const list = await signup.publicCoaches(sql);
  assert.equal(list[0].online, true);
  assert.equal(list[0].country, 'GB');
  assert.ok(!('online' in list[1]));
});

test('a coach name with $ or quotes is shown as typed and never changes the page around it', () => {
  const name = 'Fit $\' $` $& "x" onclick="a';
  const h = read(build([{ slug: 'dolar', brand: name, place: { name, city: 'Depok $\'' } }]), 'index.html');
  assert.equal(h.split('</html>').length, 2);
  assert.equal(h.split('<!doctype html>').length + h.split('<!DOCTYPE html>').length, 3);
  assert.ok(!/ onclick="a/.test(h));
  assert.ok(h.includes('Fit $\' $` $&amp; &quot;x&quot; onclick=&quot;a'));
});

test('every site is sent with headers that keep other sites from framing it', () => {
  assert.match(read(build(), '_headers'), /X-Frame-Options: SAMEORIGIN/);
});
