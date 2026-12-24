'use strict';
// Bug hunt 2026-12-24: names that silently replace each other, and errors that a try/catch hid.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { seededEnv, inDays } = require('./fixtures');

const SRC = path.join(__dirname, '..', 'src');
const twice = names => names.filter((n, i) => names.indexOf(n) !== i);

test('the server files have no two functions with the same name', () => {
  const names = fs.readdirSync(SRC).filter(f => f.endsWith('.gs')).flatMap(f => fs.readFileSync(path.join(SRC, f), 'utf8').match(/^function \w+/gm) || []);
  assert.deepEqual(twice(names), []);
});

test('updateScheduleData: the coach alert goes out, and emptied notes stay empty', () => {
  const env = seededEnv(), t = env.adminToken();
  const row = () => env.sheet('Schedules').rows.find(r => r[0] === 'SCH-A1');
  const sent = [];
  env.context.kirimNotifTelegram_ = (text, o) => { sent.push(o); };
  row()[6] = 'Lower body';
  env.call('updateScheduleData', t, { id: 'SCH-A1', start: inDays(5), end: inDays(5.04) });
  assert.equal(row()[6], 'Lower body', 'no notes sent = kept');
  assert.equal(sent.length, 1, 'the alert is built without an error');
  assert.equal(sent[0].push.title, 'Jadwal diubah');
  assert.match(sent[0].url, /buka=sesi&id=SCH-A1/);
  env.call('updateScheduleData', t, { id: 'SCH-A1', start: inDays(5), end: inDays(5.04), notes: '' });
  assert.equal(row()[6], '', 'cleared by the coach = cleared');
});
