const { app, BrowserWindow, net, protocol, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const startNotifications = require('./notifications.js');
const startPlayers = require('./players.js');
const startTimer = require('./timer.js');
const startUpdater = require('./updater.js');
const updateSettings = require('./update-settings.js');
const { version } = require('../package.json'); // app.getVersion() is the installed version, not a downloaded one.

const SRC = path.join(__dirname, '..', 'src');
// Saved progress (localStorage) belongs to this address. Changing it would make users lose their data.
const ORIGIN = 'app://planner';

let win;

function serveSource(request) {
  const { host, pathname } = new URL(request.url);
  const file = path.join(SRC, decodeURIComponent(pathname));
  if (host !== 'planner' || !file.startsWith(SRC + path.sep)) return new Response('Not found', { status: 404 });
  return net.fetch(pathToFileURL(file).toString());
}

function createWindow() {
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 480,
    minHeight: 500,
    backgroundColor: '#0b111c',
    autoHideMenuBar: true,
    title: `SkyBlock Planner ${version}`,
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  // Keep the version in the title bar instead of the page's own title.
  win.on('page-title-updated', (event) => event.preventDefault());

  // Links open in the normal browser; the window itself only ever shows the planner.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(`${ORIGIN}/`)) event.preventDefault();
  });

  win.loadURL(`${ORIGIN}/index.html`);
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
    app.on('second-instance', () => {
      if (!win) return;
      if (win.isMinimized()) win.restore();
      win.focus();
    });
    app.on('window-all-closed', () => app.quit());
    app.whenReady().then(() => {
      protocol.handle('app', serveSource);
      startPlayers();
      createWindow();
      startTimer({ window: win, url: `${ORIGIN}/timer.html` });
      startNotifications({ window: win, url: `${ORIGIN}/notification.html` });
      startUpdater({ window: win, version, updates });
    });
  }
};
