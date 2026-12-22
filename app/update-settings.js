// Where updates come from, and which version to go back to after leaving the Actions builds.
const { app } = require('electron');
const fs = require('original-fs'); // Electron's own fs treats .asar files as folders.
const path = require('node:path');

const file = () => path.join(app.getPath('userData'), 'update-settings.json');

function read() {
  try {
    return JSON.parse(fs.readFileSync(file(), 'utf8'));
  } catch {
    return {};
  }
}

function write(change) {
  fs.writeFileSync(file(), JSON.stringify({ ...read(), ...change }));
}

// boot.js always starts the newest version on this PC. A version that the user went back from
// calls this to find the older one that should run instead.
function goBackFrom(version, updates) {
  const { back } = read();
  if (!updates.enabled || back?.from !== version) return null;
  const root = back.to === app.getVersion() ? app.getAppPath() : path.join(updates.dir, `${back.to}.asar`);
  return fs.existsSync(root) ? path.join(root, 'app', 'main.js') : null;
}

module.exports = { read, write, goBackFrom };
