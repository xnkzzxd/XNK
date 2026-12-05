// Phase V: the server code the engine runs = every pt-scheduler/src/*.gs in name order, joined (same order as
// clasp and tests/harness.js). Shared by the tests and build-worker.js (T-3112).
'use strict';
const fs = require('fs');
const path = require('path');
const SRC = path.join(__dirname, '..', '..', 'pt-scheduler', 'src');
function gsSource() {
  return fs.readdirSync(SRC).filter(f => f.endsWith('.gs')).sort()
    .map(f => '// ── ' + f + '\n' + fs.readFileSync(path.join(SRC, f), 'utf8')).join('\n;\n');
}
module.exports = { gsSource, SRC };
