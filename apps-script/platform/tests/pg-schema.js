'use strict';
// Applies adapters/schema.sql one process at a time. node --test runs test
// files in parallel, and two concurrent "create table if not exists" race on
// pg_type, so every test that needs the schema goes through this lock.
const fs = require('fs');
const path = require('path');

const SCHEMA = fs.readFileSync(path.join(__dirname, '..', 'adapters', 'schema.sql'), 'utf8');

// The schema also has "alter table … add column if not exists", which takes
// a table lock; when another test file is already writing, Postgres may pick
// this transaction as a deadlock victim (40P01). It is rolled back whole, so
// trying again is safe.
async function applySchema(sql, text) {
  for (let i = 0; ; i++) {
    try {
      return await sql.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(7311)`;
        await tx.unsafe(text || SCHEMA);
      });
    } catch (e) {
      if (e.code !== '40P01' || i >= 5) throw e;
      await new Promise((r) => setTimeout(r, 100 * (i + 1)));
    }
  }
}

// Other schema files (T-3177: adapters/hq.sql) go through the same lock, so they never race the main schema.
module.exports = { applySchema, applySql: (sql, text) => applySchema(sql, text) };
