// Phase AM (Wave 4d): optional client email (MemberData column 54 "Email"), only for the coach (getMembers),
// never in the client's own profile, plus SMS / email buttons in the client ⋯ sheet for accounts outside Indonesia.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { seededEnv, KEY_A } = require('./fixtures');

test('addMember stores a cleaned email in column 54 (made once); without email nothing is written', () => {
  const env = seededEnv();
  const tok = env.adminToken();
  const md = env.sheet('MemberData');
  env.call('addMember', tok, { name: 'Nina', phone: '081300000001', goal: 'x', totalSessions: 8, usedSessions: 0 });
  assert.ok(md.rows[0].length < 54, 'no email = no new column');
  env.call('addMember', tok, { name: 'Tom', phone: '+44 7911 123456', goal: 'x', totalSessions: 8, usedSessions: 0, email: ' Tom@Example.COM ' });
  assert.equal(md.rows[0][53], 'Email');
  const row = md.rows.find(r => r[1] === 'Tom');
  assert.equal(row[53], 'tom@example.com');
  const list = env.call('getMembers', tok);
  assert.equal(list.find(m => m.name === 'Tom').email, 'tom@example.com');
  assert.equal('email' in list.find(m => m.name === 'Nina'), false);
  assert.throws(() => env.call('addMember', tok, { name: 'Bad', phone: '081300000002', goal: 'x', totalSessions: 8, usedSessions: 0, email: 'not an email' }), /Email tidak valid/);
  assert.equal(md.rows.some(r => r[1] === 'Bad'), false, 'a bad email saves nothing');
});

test('updateMemberProfile sets and clears the email; leaving it out keeps it', () => {
  const env = seededEnv();
  const tok = env.adminToken();
  const m = env.call('getMembers', tok).find(x => x.id === 'PT-A');
  const base = { id: 'PT-A', name: m.name, phone: m.phone, goal: m.goal, totalSessions: m.totalSessions, usedSessions: m.usedSessions };
  env.call('updateMemberProfile', tok, Object.assign({ email: 'ani@mail.co' }, base));
  assert.equal(env.memberRow('PT-A')[53], 'ani@mail.co');
  env.call('updateMemberProfile', tok, base);
  assert.equal(env.memberRow('PT-A')[53], 'ani@mail.co', 'no email field = unchanged');
  assert.throws(() => env.call('updateMemberProfile', tok, Object.assign({ email: 'a@b' }, base)), /Email tidak valid/);
  env.call('updateMemberProfile', tok, Object.assign({ email: '' }, base));
  assert.equal(String(env.memberRow('PT-A')[53]), '');
});

test('the client never receives the email in the portal profile', () => {
  const env = seededEnv();
  const tok = env.adminToken();
  const m = env.call('getMembers', tok).find(x => x.id === 'PT-A');
  env.call('updateMemberProfile', tok, { id: 'PT-A', name: m.name, phone: m.phone, goal: m.goal, totalSessions: m.totalSessions, usedSessions: m.usedSessions, email: 'ani@mail.co' });
  const boot = env.call('getPortalBootstrap', env.memberToken(KEY_A));
  assert.equal(JSON.stringify(boot).indexOf('ani@mail.co'), -1);
});

test('browser: email field and SMS / email rows only outside Indonesia or when an email exists', () => {
  const part = fs.readFileSync(path.join(__dirname, '../parts/app/41-bahasa.part'), 'utf8');
  assert.match(part, /window\.worldOn = function \(\) \{ return langOn\(\) \|\| \(window\.XNK_CUR \|\| 'IDR'\) !== 'IDR' \|\| \(window\.XNK_CC \|\| 'ID'\) !== 'ID'; \}/);
  assert.match(part, /'sms:\+' \+ d/);
  const more = fs.readFileSync(path.join(__dirname, '../parts/app/20-halaman-klien-fase-ac.part'), 'utf8');
  assert.match(more, /window\.worldOn && window\.worldOn\(\) && mm\.phone \? row\('sms'/);
  assert.match(more, /mm\.email \? row\('email'/);
  const html = fs.readFileSync(path.join(__dirname, '../src/Index.html'), 'utf8');
  assert.match(html, /<div class="field hide" id="member-email-f">/);
  assert.match(html, /<div class="field hide" id="edit-member-email-f">/);
});
