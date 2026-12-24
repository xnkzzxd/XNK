#!/usr/bin/env node
// Builds the offline demo (no Google account, sample data, resets on reload):
//   demo/index.html → https://xnk.my.id/demo/ (panel PT), …/demo/?klien (portal klien)
// The page is the real Index.html with the real server code (src/*.gs) running in
// the browser on fake Sheets (tools/demo-runtime.js). Rebuild after changing src/:
//
//   node apps-script/pt-scheduler/tools/build-demo.js
'use strict';
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src');
const OUT = path.join(__dirname, '..', '..', '..', 'demo');
const read = f => fs.readFileSync(path.join(SRC, f), 'utf8');

const gs = fs.readdirSync(SRC).filter(f => f.endsWith('.gs')).sort().map(read).join('\n;\n');
const runtime = fs.readFileSync(path.join(__dirname, 'demo-runtime.js'), 'utf8');
const page = read('Index.html').replace(/<\?!=\s*include\('([^']+)'\)\s*\?>/g, (_, f) => read(f.endsWith('.html') ? f : f + '.html'));
// Only real template tags; the "<?xml" string in the .xlsx export (part 18, T-2255) is plain text.
if (/<\?(?!xml\b)/.test(page)) throw new Error('Index.html has a template tag the demo build does not handle.');

// The charset comes first: with this much script in front, a browser no longer finds the one further down.
const js = runtime.replace("'/*__GS__*/", () => JSON.stringify(gs).replace(/<\//g, '<\\/') + " + '");
const head = '<meta charset="utf-8">\n<meta name="robots" content="noindex, nofollow">\n<script>\n' + js + '\n</script>\n';
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'index.html'), page.replace(/<head[^>]*>/i, m => m + '\n' + head));
console.log('wrote', path.relative(process.cwd(), path.join(OUT, 'index.html')));
