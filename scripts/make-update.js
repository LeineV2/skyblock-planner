// Turns the pages of a built app into the two files that src-tauri/src/updater.rs downloads.
// Usage: node scripts/make-update.js <pages file> <version> <output folder>
// "SkyBlock Planner.exe" --export-pages=<pages file> writes the pages file.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { native } = require('../package.json');

function makeUpdate(pages, version, out) {
  const data = fs.readFileSync(pages);
  const file = `SkyBlock-Planner-Update-${version}.pages`;
  const update = {
    version,
    native,
    electron: 'none', // Versions up to 9.0 ran on Electron. This makes them ask for the installer.
    file,
    size: data.length,
    sha512: crypto.createHash('sha512').update(data).digest('base64'),
  };
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, file), data);
  fs.writeFileSync(path.join(out, 'update.json'), JSON.stringify(update, null, 2));
  return update;
}

module.exports = makeUpdate;
if (require.main === module) makeUpdate(...process.argv.slice(2));
