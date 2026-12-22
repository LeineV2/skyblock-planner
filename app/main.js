const { app, BrowserWindow, net, protocol, shell } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const SRC = path.join(__dirname, '..', 'src');
// Saved progress (localStorage) belongs to this address. Changing it would make users lose their data.
const ORIGIN = 'app://planner';

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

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
    title: `SkyBlock Planner ${app.getVersion()}`,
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

// Downloads a new release in the background. It is installed when the app closes,
// so the next start runs the new version.
function checkForUpdates() {
  if (!app.isPackaged) return;
  autoUpdater.on('error', (error) => console.error('Update failed:', error.message));
  autoUpdater
    .checkForUpdatesAndNotify({
      title: 'SkyBlock Planner update ready',
      body: 'Version {version} will be installed when you close the app.',
    })
    .catch(() => {}); // Already logged by the error event; being offline must not stop the app.
}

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
    createWindow();
    checkForUpdates();
  });
}
