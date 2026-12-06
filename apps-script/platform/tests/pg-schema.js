'use strict';
// Applies adapters/schema.sql one process at a time. node --test runs test
// files in parallel, and two concurrent "create table if not exists" race on
// pg_type, so every test that needs the schema goes through this lock.
const fs = require('fs');
const path = require('path');

const SCHEMA = fs.readFileSync(path.join(__dirname, '..', 'adapters', 'schema.sql'), 'utf8');

function applySchema(sql) {
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(7311)`;
    await tx.unsafe(SCHEMA);
  });
}

module.exports = { applySchema };
