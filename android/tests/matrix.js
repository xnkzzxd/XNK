'use strict';
// Build matrices for .github/workflows/apps.yml from android/apps.json: one Android APK per released app and one
// Windows (.msi) + one Mac (.dmg) file per app with a desktop entry.
const { apps } = require('../apps.json');

const android = apps.filter(a => a.apk).map(a => ({ key: a.key, out: a.apk }));
const desktop = [];
for (const a of apps) {
  if (!a.desktop) continue;
  desktop.push({ os: 'windows-latest', out: a.desktop.msi, url: a.home, name: a.desktop.name, icon: a.desktop.ico });
  desktop.push({ os: 'macos-15', out: a.desktop.dmg, url: a.home, name: a.desktop.name, icon: a.desktop.png });
}
// An app with "hold": true is built and tested but never uploaded to the release (address not confirmed yet).
const held = apps.filter(a => a.hold).flatMap(a => [a.apk, a.desktop && a.desktop.msi, a.desktop && a.desktop.dmg].filter(Boolean));
const notes = 'Aplikasi XNK untuk Android, Windows, dan macOS. Diperbarui otomatis oleh workflow apps.\n\n' +
  apps.filter(a => a.apk && !a.hold).map(a => '- ' + a.name + ' (' + [a.apk, a.desktop && a.desktop.msi, a.desktop && a.desktop.dmg].filter(Boolean).join(', ') + ') membuka ' + a.home).join('\n');

if (require.main === module) {
  console.log('android=' + JSON.stringify({ include: android }));
  console.log('desktop=' + JSON.stringify({ include: desktop }));
  console.log('held=' + held.join(' '));
  console.log('notes=' + Buffer.from(notes).toString('base64'));
}
module.exports = { android, desktop, held, notes };
