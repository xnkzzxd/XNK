'use strict';
// Panduan langkah pertama coach baru (T-3181).
const test = require('node:test');
const assert = require('node:assert/strict');
const { seededEnv, KEY_A } = require('./fixtures');

const j = x => JSON.parse(JSON.stringify(x));

test('tour: an account that never got the guide has none, and saving changes nothing', () => {
  const env = seededEnv(), tok = env.adminToken();
  assert.equal(env.call('getAdminBootstrap', tok).tour, null);
  assert.equal(env.call('saveCoachTour', tok, ['klien']).tour, null);
  assert.equal(env.props.COACH_TOUR, undefined);
});

test('tour: steps are kept on the server, never come back, and unknown names are ignored', () => {
  const env = seededEnv(), tok = env.adminToken();
  env.props.COACH_TOUR = 'baru';
  assert.deepEqual(j(env.call('getAdminBootstrap', tok).tour), { done: [], end: false });
  env.call('saveCoachTour', tok, ['klien', 'x|bagikan']);
  assert.equal(env.props.COACH_TOUR, 'baru|klien');
  env.call('saveCoachTour', tok, []);
  assert.deepEqual(j(env.call('getAdminBootstrap', tok).tour), { done: ['klien'], end: false });
  env.call('saveCoachTour', tok, ['jam', 'bagikan']);
  assert.equal(env.props.COACH_TOUR, 'selesai');
  assert.equal(env.call('getAdminBootstrap', tok).tour.end, true);
  env.call('saveCoachTour', tok, ['klien']);
  assert.equal(env.props.COACH_TOUR, 'selesai');
});

test('tour: only the account owner can save it', () => {
  const env = seededEnv();
  env.props.COACH_TOUR = 'baru';
  assert.throws(() => env.call('saveCoachTour', env.memberToken(KEY_A), ['klien']));
  assert.throws(() => env.call('saveCoachTour', 'x', ['klien']));
  assert.equal(env.props.COACH_TOUR, 'baru');
});
