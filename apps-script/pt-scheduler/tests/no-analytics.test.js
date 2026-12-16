'use strict';
// Owner (2026-12-11): Google Analytics only on public pages, never in the logged-in panel or portal (Index.html).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

test('panel and portal page carries no Google Analytics', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'Index.html'), 'utf8');
  assert.ok(!/googletagmanager\.com|G-93SRTYH3SG|gtag\(/.test(html));
});
