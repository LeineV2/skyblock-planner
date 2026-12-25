// Adds the AppImage to the update.json of a build, so that the update button also works for it.
// Usage: node scripts/add-appimage.js <update.json> <AppImage>
const fs = require('node:fs');
const path = require('node:path');
const { describe } = require('./make-update.js');

const [manifest, appimage] = process.argv.slice(2);
const update = JSON.parse(fs.readFileSync(manifest));
update.appimage = describe(path.basename(appimage), fs.readFileSync(appimage));
fs.writeFileSync(manifest, JSON.stringify(update, null, 2));
