const { app, net, protocol } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const startNotifications = require('./notifications.js');
const startPlayers = require('./players.js');
const startTimer = require('./timer.js');
const startUpdater = require('./updater.js');
const openPlanner = require('./window.js');
const updateSettings = require('./update-settings.js');
const { version } = require('../package.json'); // app.getVersion() is the installed version, not a downloaded one.

const SRC = path.join(__dirname, '..', 'src');
// Saved progress (localStorage) belongs to this address. Changing it would make users lose their data.
const ORIGIN = 'app://planner';

function serveSource(request) {
  const { host, pathname } = new URL(request.url);
  const file = path.join(SRC, decodeURIComponent(pathname));
  if (host !== 'planner' || !file.startsWith(SRC + path.sep)) return new Response('Not found', { status: 404 });
  return net.fetch(pathToFileURL(file).toString());
}

// Called by boot.js.
module.exports = function main(updates) {
  const older = updateSettings.goBackFrom(version, updates);
  if (older) {
    try {
      return require(older)(updates);
    } catch (error) {
      console.error('The older version does not start:', error);
    }
  }

  protocol.registerSchemesAsPrivileged([
    { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  ]);

  // A focused game can take the whole graphics card, and the timer overlay would then only be redrawn
  // every few seconds. Drawing on the processor keeps it going, and leaves the graphics card to the game.
  app.disableHardwareAcceleration();
  // Windows also slows down windows that are covered or not in use.
  app.commandLine.appendSwitch('disable-renderer-backgrounding');
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');

  if (!app.requestSingleInstanceLock()) {
    app.quit();
  } else {
    let planner;
    app.on('second-instance', () => planner?.focus());
    app.on('window-all-closed', () => app.quit());
    app.whenReady().then(() => {
      protocol.handle('app', serveSource);
      startPlayers();
      planner = openPlanner({ origin: ORIGIN, title: `SkyBlock Planner ${version}` });
      startTimer({ planner, url: `${ORIGIN}/timer.html` });
      startNotifications({ planner, url: `${ORIGIN}/notification.html` });
      startUpdater({ planner, version, updates });
    });
  }
};
