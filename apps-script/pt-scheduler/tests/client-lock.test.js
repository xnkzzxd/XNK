'use strict';
// Fase AH (docs/lock/): kunci fitur untuk klien. Penyimpanan = daftar kunci (kolom 49), kosong = terbuka, jadi klien lama
// tidak berubah. Penegak: _lockGate_ di doPost, bagian getPortalMore dikosongkan, pengingat dilewati. Saklar mati = tidak aktif.
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./api-lists');
const { seededEnv, KEY_A, KEY_B, wibSlot } = require('./fixtures');

const j = x => JSON.parse(JSON.stringify(x));
const post = (env, fn, args) => JSON.parse(env.call('doPost', { postData: { contents: JSON.stringify({ fn, args: args || [] }) } }).content);
// Saklar dinyalakan lewat properti (bukan bawaan kode), supaya tes yang sama lolos di Library (bawaan nyala).
const lockEnv = (on) => { const env = seededEnv(); env.props.CLIENT_LOCK_ENABLED = on === false ? 'false' : 'true'; return env; };
const cell = (env, id) => String((env.memberRow(id) || [])[48] || '');
const newClient = (env, tok, extra) => env.call('addMember', tok, Object.assign({ name: 'Klien Baru', phone: '6281299990001', goal: 'x', packageId: 'P1' }, extra || {}));
const strip = o => { const c = j(o); delete c.ms; delete c.at; delete c.ver; return c; };

test('bawaan kode: saklar utama mati di produksi (Library menggantinya jadi nyala)', () => {
  const env = seededEnv();
  assert.equal(env.context.LOCK_DEFAULT_ON, false);
  assert.equal(env.call('_lockEnabled_'), false);
  env.props.CLIENT_LOCK_ENABLED = 'true'; assert.equal(env.call('_lockEnabled_'), true);
  env.props.CLIENT_LOCK_ENABLED = 'false'; assert.equal(env.call('_lockEnabled_'), false);
});

test('murni: _lockEffective_ dan penanda k1', () => {
  const env = seededEnv();
  const row = (cellV, total, used) => { const r = new Array(49).fill(''); r[8] = total; r[9] = used; r[48] = cellV; return r; };
  const eff = (r, up, hold) => j(env.call('_lockEffective_', r, up, hold));
  assert.deepEqual(eff(row('', 8, 8), false, false), { keys: [], stored: [], expired: false }, 'klien lama tanpa penanda tidak pernah habis');
  assert.deepEqual(eff(row('k1', 8, 3), false, false).keys, []);
  assert.deepEqual(eff(row('k1,makan', 8, 3), false, false).keys, ['makan']);
  const exp = eff(row('k1,booking', 8, 8), false, false);
  assert.equal(exp.expired, true);
  assert.deepEqual(exp.keys, ['makan', 'latihan', 'progres', 'booking', 'info']);
  assert.equal(eff(row('k1', 8, 8), true, false).expired, false, 'ada booking mendatang');
  assert.equal(eff(row('k1', 8, 8), false, true).expired, false, 'sedang cuti');
  assert.equal(eff(row('k1', 0, 0), false, false).expired, false, 'tanpa batas sesi tidak habis');
  assert.deepEqual(eff(row('ngawur,latihan,k1', 8, 1), false, false).stored, ['latihan']);
});

test('klien lama (sel kosong): jawaban sama persis dengan saklar mati, dan semua fungsi jalan', () => {
  const on = lockEnv(true), off = lockEnv(false);
  const a = on.memberToken(KEY_A), b = off.memberToken(KEY_A);
  assert.deepEqual(strip(on.call('getPortalMore', a)), strip(off.call('getPortalMore', b)));
  const bo = j(on.call('getPortalBootstrap', a)), bf = j(off.call('getPortalBootstrap', b));
  assert.equal(bo.lockOn, true);
  assert.deepEqual(bo.locks, { keys: [], expired: false });
  for (const k of ['profile', 'lockOn', 'locks', 'ms', 'moreVer', 'schedules']) { delete bo[k]; delete bf[k]; }
  assert.deepEqual(bo, bf);
  for (const fn of ['getMyNutrition', 'getMyWorkout', 'getMyProgram', 'getMyContent', 'getMyClassGroup', 'getMyProgramProfile', 'getMyMealToday']) {
    assert.equal(post(on, fn, [a]).ok, true, fn);
  }
});

test('saklar mati = tidak ada apa-apa: tanpa penanda, tanpa gerbang, tanpa field baru', () => {
  const env = lockEnv(false);
  const tok = env.adminToken();
  const r = newClient(env, tok);
  assert.equal(cell(env, r.id), '', 'klien baru tidak diberi k1 atau kunci paket');
  assert.equal(env.memberRow(r.id).length <= 48, true, 'baris tidak diperlebar');
  env.call('setMemberLocks', tok, 'PT-A', ['makan']);   // tersimpan, tapi diabaikan
  const mt = env.memberToken(KEY_A);
  assert.equal(post(env, 'getMyNutrition', [mt]).ok, true);
  const bs = j(env.call('getPortalBootstrap', mt));
  assert.equal(bs.lockOn, false); assert.equal(bs.locks, null); assert.equal('locks' in bs.profile, false);
  assert.equal('locks' in j(env.call('getMembers', tok))[0], false);
  assert.equal(env.call('getPortalMore', mt).nutrition.enabled !== false, true);
  assert.equal('lock' in j(env.call('getPortalMore', mt)), false);
  assert.equal(j(env.call('getPriceList')).some(p => 'locked' in p), false);
  assert.equal(j(env.call('getAdminBootstrap', tok)).lockOn, false);
  assert.equal(j(env.call('getAppSettings', tok)).clientLockEnabled, false);
});

test('klien baru dari paket terkunci mendapat salinan (k1 + kunci); mengubah paket tidak menyentuh klien yang ada', () => {
  const env = lockEnv(true);
  const tok = env.adminToken();
  env.call('savePackage', tok, { id: 'P1', namaPaket: 'Regular 8', kategori: 'regular', harga: 800000, jumlahSesi: 8, durasi: '1 Bulan', deskripsi: 'desc', benefit: ['a', 'b'], kunci: ['makan', 'booking'] });
  assert.deepEqual(j(env.call('getPriceListAdmin', tok)).packages.find(p => p.id === 'P1').kunci, ['makan', 'booking']);
  assert.deepEqual(j(env.call('getPriceList')).find(p => p.id === 'P1').locked, ['Makan', 'Booking'], 'katalog: hanya label');
  const r = newClient(env, tok);
  assert.equal(cell(env, r.id), 'k1,makan,booking');
  assert.deepEqual(j(env.call('getMembers', tok)).find(m => m.id === r.id).locks, ['makan', 'booking']);
  // paket diubah: klien yang ada tidak berubah; klien lama (PT-A) tetap kosong
  env.call('savePackage', tok, { id: 'P1', namaPaket: 'Regular 8', kategori: 'regular', harga: 800000, jumlahSesi: 8, durasi: '1 Bulan', deskripsi: 'desc', benefit: ['a', 'b'], kunci: ['latihan'] });
  assert.equal(cell(env, r.id), 'k1,makan,booking');
  assert.equal(cell(env, 'PT-A'), '');
  // menyimpan paket tanpa field kunci tidak mengubahnya
  env.call('savePackage', tok, { id: 'P1', namaPaket: 'Regular 8', kategori: 'regular', harga: 800000, jumlahSesi: 8, durasi: '1 Bulan', deskripsi: 'desc', benefit: ['a', 'b'] });
  assert.deepEqual(j(env.call('getPriceListAdmin', tok)).packages.find(p => p.id === 'P1').kunci, ['latihan']);
  assert.throws(() => env.call('savePackage', tok, { id: 'P1', namaPaket: 'x', kategori: 'regular', harga: 1, kunci: 'makan' }), /tidak valid/);
  // paket tanpa kunci: klien baru hanya mendapat penanda
  const r2 = newClient(env, tok, { phone: '6281299990002', packageId: 'P2' });
  assert.equal(cell(env, r2.id), 'k1');
  assert.equal(env.call('savePackage', tok, { id: 'P2', namaPaket: 'Flex', kategori: 'premium', harga: 1500000, durasi: '1 Bulan', kunci: ['info'] }).kunci[0], 'info');
});

test('perpanjang tidak pernah menulis kolom kunci; pendaftaran sendiri juga mendapat salinan paket', () => {
  const env = lockEnv(true);
  const tok = env.adminToken();
  env.call('savePackage', tok, { id: 'P1', namaPaket: 'Regular 8', kategori: 'regular', harga: 800000, jumlahSesi: 8, durasi: '1 Bulan', deskripsi: 'desc', benefit: ['a'], kunci: ['progres'] });
  const r = newClient(env, tok);
  env.call('setMemberLocks', tok, r.id, ['makan']);
  assert.equal(cell(env, r.id), 'k1,makan');
  const again = newClient(env, tok);
  assert.equal(again.renewed, true);
  assert.equal(cell(env, r.id), 'k1,makan', 'perpanjang menyimpan kunci klien');
  // klien lama diperpanjang: tetap tanpa penanda
  env.call('addMember', tok, { name: 'Ani', phone: '6281111111111', goal: 'x', packageId: 'P1' });
  assert.equal(cell(env, 'PT-A'), '');
  const reg = env.call('registerNewClient', { name: 'Daftar Sendiri', phone: '6281277770001', goal: 'x', packageId: 'P1' });
  assert.equal(cell(env, reg.id || reg.memberId || env.sheet('MemberData').rows.slice(-1)[0][0]), 'k1,progres');
});

test('setMemberLocks: kunci tidak dikenal ditolak, penanda k1 dijaga, klien lama tidak diberi penanda, versi data naik', () => {
  const env = lockEnv(true);
  const tok = env.adminToken(), mt = env.memberToken(KEY_A);
  const v0 = j(env.call('getPortalBootstrap', mt)).moreVer;
  assert.throws(() => env.call('setMemberLocks', tok, 'PT-A', ['makan', 'ngawur']), /tidak dikenal/);
  assert.throws(() => env.call('setMemberLocks', tok, 'NOPE', ['makan']), /tidak ditemukan/);
  assert.throws(() => env.call('setMemberLocks', 'x', 'PT-A', ['makan']), /./);
  const res = j(env.call('setMemberLocks', tok, 'PT-A', ['info', 'makan', 'makan']));
  assert.deepEqual(res.locks, ['makan', 'info']);
  assert.equal(cell(env, 'PT-A'), 'makan,info', 'klien lama: tanpa k1, tidak akan pernah "paket habis"');
  assert.equal(env.sheet('MemberData').rows[0][48], 'Fitur Terkunci');
  assert.notEqual(j(env.call('getPortalBootstrap', mt)).moreVer, v0, 'versi data klien naik');
  env.call('setMemberLocks', tok, 'PT-A', []);
  assert.equal(cell(env, 'PT-A'), '');
});

test('fungsi klien terkunci ditolak di doPost dengan code locked; klien lain, admin, dan fungsi bebas tidak terpengaruh', () => {
  const env = lockEnv(true);
  const tok = env.adminToken();
  env.call('setMemberLocks', tok, 'PT-A', ['makan', 'latihan', 'progres', 'booking', 'info']);
  const a = env.memberToken(KEY_A), b = env.memberToken(KEY_B);
  const r = post(env, 'getMyNutrition', [a]);
  assert.equal(r.ok, false); assert.equal(r.code, 'locked'); assert.equal(r.lock, 'makan'); assert.equal(r.reason, 'coach');
  assert.match(r.error, /dikunci oleh coach/);
  for (const [fn, key] of Object.entries(env.context.LOCK_FN)) {
    const x = post(env, fn, [a]);
    assert.equal(x.code, 'locked', fn); assert.equal(x.lock, key, fn);
  }
  assert.equal(post(env, 'getMyNutrition', [b]).ok, true, 'klien lain terbuka');
  assert.equal(post(env, 'getClientNutrition', [tok, 'PT-A']).ok, true, 'coach tetap melihat data klien');
  // tidak pernah dikunci
  for (const fn of ['getPortalMore', 'getMyProgress', 'getMyRenewal', 'getMyCoach', 'getMyTasks', 'getMyBills', 'markNotifSeen']) assert.notEqual(post(env, fn, [a]).code, 'locked', fn);
  assert.equal(post(env, 'saveMyMeasurement', [a, { berat: 70 }]).code === 'locked', false, 'ukur tubuh tidak pernah dikunci');
  // memanggil fungsi langsung (di dalam server) tidak melewati gerbang
  assert.equal(env.call('getMyNutrition', a).enabled !== undefined, true);
});

test('LOCK_FN: nama ada di API, tanpa fungsi ukur / perpanjang / cuti / profil / kontak coach', () => {
  const env = seededEnv();
  for (const fn of Object.keys(env.context.LOCK_FN)) {
    assert.ok(L.MEMBER.includes(fn), fn + ' harus fungsi klien');
    assert.ok(env.context.LOCK_FEATURES.includes(env.context.LOCK_FN[fn]), fn);
  }
  for (const fn of ['saveMyMeasurement', 'deleteMyMeasurement', 'getMyProgress', 'requestRenewal', 'getMyRenewal', 'requestMyHold', 'cancelMyHoldRequest', 'endMyHold',
    'uploadMemberPhoto', 'updateMemberPhoto', 'saveMyProfileCard', 'getMyCoach', 'getMyTasks', 'completeMyTask', 'markGuideSeen', 'markNotifSeen', 'getMyBills', 'getPortalMore']) {
    assert.equal(fn in env.context.LOCK_FN, false, fn);
  }
});

test('getPortalMore: bagian terkunci dikosongkan; getClientBundle (coach) tidak', () => {
  const env = lockEnv(true);
  const tok = env.adminToken();
  env.call('setMemberLocks', tok, 'PT-A', ['makan', 'latihan', 'progres', 'info']);
  const mt = env.memberToken(KEY_A);
  const more = j(env.call('getPortalMore', mt));
  assert.deepEqual(more.nutrition, { enabled: false });
  for (const k of ['meal', 'program', 'workout', 'programGen', 'share', 'content', 'classGroup']) assert.equal(more[k], null, k);
  assert.ok(more.progress && !more.progress.error, 'ukuran tubuh tetap ada');
  assert.deepEqual(more.lock, { keys: ['makan', 'latihan', 'progres', 'info'], expired: false });
  const bs = j(env.call('getPortalBootstrap', mt));
  assert.equal(bs.shareEnabled, false); assert.equal(bs.feedbackEnabled, false); assert.equal(bs.info.latestAt, '');
  assert.deepEqual(bs.locks, { keys: ['makan', 'latihan', 'progres', 'info'], expired: false });
  assert.deepEqual(bs.profile.locks, ['makan', 'latihan', 'progres', 'info']);
  assert.ok(Array.isArray(bs.openSlots) && bs.openSlots.length > 0, 'booking terbuka: jam kosong dikirim');
  const bundle = j(env.call('getClientBundle', tok, 'PT-A'));
  assert.notEqual(bundle.nutrition, null); assert.ok(bundle.workout, 'coach tetap memegang datanya');
});

test('booking terkunci: jam kosong tidak dikirim', () => {
  const env = lockEnv(true);
  env.call('setMemberLocks', env.adminToken(), 'PT-A', ['booking']);
  const bs = j(env.call('getPortalBootstrap', env.memberToken(KEY_A)));
  assert.deepEqual(bs.openSlots, []); assert.deepEqual(bs.openSlotsByCoach, {});
  const s = wibSlot(2);
  const r = post(env, 'clientBookSchedule', [env.memberToken(KEY_A), { start: s.start, end: s.end }, { soft: true }]);
  assert.equal(r.code, 'locked');
});

test('paket habis (klien baru): terkunci kecuali booking dan yang tak pernah dikunci; perpanjang membuka lagi', () => {
  const env = lockEnv(true);
  const tok = env.adminToken();
  const r = newClient(env, tok, { packageId: '', totalSessions: 2, usedSessions: 2 });
  assert.equal(cell(env, r.id), 'k1');
  const mt = env.call('memberLoginByPhone', '6281299990001').token;
  const bs = j(env.call('getPortalBootstrap', mt));
  assert.equal(bs.locks.expired, true);
  assert.deepEqual(bs.locks.keys, ['makan', 'latihan', 'progres', 'info']);
  const x = post(env, 'getMyNutrition', [mt]);
  assert.equal(x.code, 'locked'); assert.equal(x.reason, 'expired'); assert.match(x.error, /Paket habis/);
  assert.notEqual(post(env, 'getMyRenewal', [mt]).code, 'locked');
  assert.deepEqual(j(env.call('getPortalMore', mt)).nutrition, { enabled: false });
  // booking mendatang atau cuti = belum habis
  env.call('addSchedule', tok, { memberId: r.id, title: 'Klien Baru', phone: '6281299990001', start: wibSlot(3).start, end: wibSlot(3).end, status: 'unread' });
  assert.equal(j(env.call('getPortalBootstrap', mt)).locks.expired, false);
  env.sheet('Schedules').rows.splice(env.sheet('Schedules').rows.length - 1, 1);
  env.call('_bumpMember_', r.id);
  assert.equal(j(env.call('getPortalBootstrap', mt)).locks.expired, true);
  // perpanjang: kuota baru, kunci tersimpan klien kembali, data tetap
  env.call('addMember', tok, { name: 'Klien Baru', phone: '6281299990001', goal: 'x', totalSessions: 8, usedSessions: 0 });
  const bs2 = j(env.call('getPortalBootstrap', mt));
  assert.equal(bs2.locks.expired, false); assert.deepEqual(bs2.locks.keys, []);
  assert.equal(post(env, 'getMyNutrition', [mt]).ok, true);
});

test('klien lama yang sesinya habis tidak pernah terkunci "paket habis"', () => {
  const env = lockEnv(true);
  env.memberRow('PT-B')[9] = 10;   // 10 dari 10
  const bs = j(env.call('getPortalBootstrap', env.memberToken(KEY_B)));
  assert.deepEqual(bs.locks, { keys: [], expired: false });
});

test('pengingat dan push: jenis milik fitur terkunci dilewati, yang lain jalan', () => {
  const env = lockEnv(true);
  env.call('setMemberLocks', env.adminToken(), 'PT-A', ['makan', 'latihan']);
  const rows = env.sheet('MemberData').rows.slice(1);
  const pools = j(env.call('_buildClientPools_', rows, [], new Date(), {}));
  const a = pools.all.find(c => c.id === 'PT-A'), b = pools.all.find(c => c.id === 'PT-B');
  assert.deepEqual(a.lock, ['makan', 'latihan']); assert.equal('lock' in b, false);
  const off = (c, k, p) => env.call('_rmdIsOff_', c, k, p);
  assert.equal(off(a, 'makan-pagi'), true); assert.equal(off(a, 'makan-sore', true), true); assert.equal(off(a, 'pr'), true);
  assert.equal(off(a, 'sesi-besok'), false); assert.equal(off(a, 'booking-habis'), false); assert.equal(off(a, 'hidup-sehat'), false);
  assert.equal(off(b, 'makan-pagi'), false);
  // saklar mati: pool tanpa kunci
  env.props.CLIENT_LOCK_ENABLED = 'false';
  assert.equal('lock' in j(env.call('_buildClientPools_', rows, [], new Date(), {})).all.find(c => c.id === 'PT-A'), false);
});

test('applyPackageLocks: pemilik saja, simulasi menyebut jumlah dan nama, menerapkan kunci paket dan menjaga penanda', () => {
  const env = lockEnv(true);
  const tok = env.adminToken();
  env.call('savePackage', tok, { id: 'P1', namaPaket: 'Regular 8', kategori: 'regular', harga: 800000, jumlahSesi: 8, durasi: '1 Bulan', deskripsi: 'desc', benefit: ['a'], kunci: ['makan', 'latihan'] });
  const baru = newClient(env, tok);   // k1,makan,latihan
  env.call('setMemberLocks', tok, baru.id, []);
  assert.equal(cell(env, baru.id), 'k1');
  const dry = j(env.call('applyPackageLocks', tok, 'P1', ['PT-A', 'PT-B', baru.id], true));
  assert.equal(dry.count, 3); assert.equal(dry.applied, false);
  assert.deepEqual(dry.names.slice().sort(), ['Ani Anggraini', 'Budi', 'Klien Baru']);
  assert.deepEqual(dry.keys, ['makan', 'latihan']);
  assert.equal(cell(env, 'PT-A'), '', 'simulasi tidak menulis');
  const done = j(env.call('applyPackageLocks', tok, 'P1', ['PT-A', 'PT-B', baru.id], false));
  assert.equal(done.applied, true);
  assert.equal(cell(env, 'PT-A'), 'makan,latihan', 'klien lama: tanpa penanda');
  assert.equal(cell(env, baru.id), 'k1,makan,latihan');
  assert.throws(() => env.call('applyPackageLocks', tok, 'NOPE', ['PT-A'], true), /Paket tidak ditemukan/);
  assert.throws(() => env.call('applyPackageLocks', tok, 'P1', [], true), /Pilih klien/);
  env.props.CLIENT_LOCK_ENABLED = 'false';
  assert.throws(() => env.call('applyPackageLocks', tok, 'P1', ['PT-A'], false), /belum dinyalakan/);
});

test('lingkup coach: boleh mengunci kliennya sendiri, tidak klien coach lain, dan tidak bisa menerapkan kunci paket', () => {
  const env = lockEnv(true);
  env.ss.seed('Coaches', [
    ['ID', 'Nama Coach', 'No WA', 'Spesialisasi', 'Foto URL', 'Bio', 'Pengalaman', 'Status Aktif'],
    ['C-1', 'Rizky', '6281112223334', 'Strength', '', '', '', true],
    ['C-2', 'Dewi', '6281112229999', 'Yoga', '', '', '', true],
  ]);
  env.sheet('MemberData').rows.find(r => r[0] === 'PT-A')[10] = 'C-1';
  env.sheet('MemberData').rows.find(r => r[0] === 'PT-B')[10] = 'C-2';
  const owner = env.adminToken();
  env.call('setCoachPin', owner, 'C-1', '111111');
  const tokA = post(env, 'adminLogin', ['111111']).data.token;
  assert.equal(post(env, 'setMemberLocks', [tokA, 'PT-A', ['makan']]).ok, true);
  assert.equal(cell(env, 'PT-A'), 'makan');
  const other = post(env, 'setMemberLocks', [tokA, 'PT-B', ['makan']]);
  assert.equal(other.ok, false); assert.equal(cell(env, 'PT-B'), '');
  const apply = post(env, 'applyPackageLocks', [tokA, 'P1', ['PT-A'], false]);
  assert.equal(apply.ok, false); assert.equal(cell(env, 'PT-A'), 'makan');
  assert.equal(post(env, 'updateAppSettings', [tokA, { clientLockEnabled: false }]).ok, false);
});

test('Pengaturan: saklar utama tersimpan eksplisit dan menang atas bawaan kode', () => {
  const env = seededEnv();
  const tok = env.adminToken();
  const s = j(env.call('updateAppSettings', tok, { clientLockEnabled: true }));
  assert.equal(s.clientLockEnabled, true); assert.equal(env.props.CLIENT_LOCK_ENABLED, 'true');
  assert.equal(j(env.call('updateAppSettings', tok, { clientLockEnabled: false })).clientLockEnabled, false);
  assert.equal(env.props.CLIENT_LOCK_ENABLED, 'false');
});

test('api: fungsi baru terdaftar sebagai admin + tulis; pencatat kunci tidak ada di daftar baca', () => {
  for (const fn of ['setMemberLocks', 'applyPackageLocks']) {
    assert.ok(L.ADMIN.includes(fn), fn); assert.ok(L.WRITE.includes(fn), fn); assert.ok(!L.READ_OK.includes(fn), fn);
  }
});
