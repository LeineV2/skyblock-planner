// Turns a built app.asar into the two files that app/updater.js downloads.
// Usage: node scripts/make-update.js <app.asar> <version> <output folder>
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

function makeUpdate(asar, version, out) {
  const packed = zlib.gzipSync(fs.readFileSync(asar));
  const file = `SkyBlock-Planner-Update-${version}.asar.gz`;
  const update = {
    version,
    electron: require('electron/package.json').version.split('.')[0],
    file,
    size: packed.length,
    sha512: crypto.createHash('sha512').update(packed).digest('base64'),
  };
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, file), packed);
  fs.writeFileSync(path.join(out, 'update.json'), JSON.stringify(update, null, 2));
  return update;
}

module.exports = makeUpdate;
if (require.main === module) makeUpdate(...process.argv.slice(2));
