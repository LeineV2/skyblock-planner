// Starts the newest version on this PC: the installed one, or a newer one that updater.js downloaded.
// This file only changes when someone runs a new installer, so keep it small.
const { app } = require('electron');
const fs = require('original-fs'); // Electron's own fs treats .asar files as folders.
const path = require('node:path');

const isNewer = (a, b) => a.localeCompare(b, undefined, { numeric: true }) > 0;

const updates = {
  // Running from source never updates, unless a test names an update server.
  enabled: app.isPackaged || Boolean(process.env.PLANNER_UPDATE_URL),
  dir: path.join(app.getPath('userData'), 'updates'),
  isNewer,
};

function downloaded() {
  if (!updates.enabled || !fs.existsSync(updates.dir)) return [];
  return fs
    .readdirSync(updates.dir)
    .map((name) => /^(\d+\.\d+\.\d+)\.asar$/.exec(name)?.[1])
    .filter((version) => version && isNewer(version, app.getVersion()))
    .sort((a, b) => (isNewer(a, b) ? -1 : 1));
}

function start() {
  for (const version of downloaded()) {
    const file = path.join(updates.dir, `${version}.asar`);
    try {
      return require(path.join(file, 'app', 'main.js'))(updates);
    } catch (error) {
      console.error(`Version ${version} does not start:`, error);
      fs.rmSync(file, { force: true });
    }
  }
  return require('./main.js')(updates);
}

start();
