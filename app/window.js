// The planner's own window. The Glass theme needs a see-through one, and a window can only be made
// see-through when it is created, so switching to or from that theme replaces the window.
const { app, BrowserWindow, ipcMain, shell } = require('electron');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');

module.exports = function openPlanner({ origin, title }) {
  // Lets the other parts of the app talk to the planner, whichever window it is in right now.
  const planner = new EventEmitter(); // 'closed': the user closed the planner.
  const file = path.join(app.getPath('userData'), 'window-settings.json');
  let win;
  let glass = false;
  try {
    glass = JSON.parse(fs.readFileSync(file, 'utf8')).glass === true;
  } catch {
    // Never changed yet.
  }

  function create({ hash = '', bounds = { width: 1400, height: 900 }, maximized = false, replaces } = {}) {
    const created = new BrowserWindow({
      ...bounds,
      minWidth: 480,
      minHeight: 500,
      // Windows has no title bar for see-through windows. The page draws the buttons itself.
      ...(glass ? { transparent: true, frame: false } : { backgroundColor: '#0b111c' }),
      show: !replaces,
      autoHideMenuBar: true,
      title,
      webPreferences: { preload: path.join(__dirname, 'preload.js') },
    });
    win = created;
    // Keep the version in the title bar instead of the page's own title.
    created.on('page-title-updated', (event) => event.preventDefault());

    // Links open in the normal browser; the window itself only ever shows the planner.
    created.webContents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('https://')) shell.openExternal(url);
      return { action: 'deny' };
    });
    created.webContents.on('will-navigate', (event, url) => {
      if (!url.startsWith(`${origin}/`)) event.preventDefault();
    });

    if (glass) {
      const report = () => {
        const full = created.isMaximized();
        // Otherwise the edge of the screen would resize the window instead of reaching the scrollbar.
        // Not on Linux: there a tiled window counts as maximized, and a window that can't be resized
        // is taken out of the tiling, at a size that then can't be changed.
        if (process.platform !== 'linux') created.setResizable(!full);
        created.webContents.send('window-maximized', full);
      };
      for (const event of ['maximize', 'unmaximize', 'restore']) created.on(event, report);
      created.webContents.on('did-finish-load', report);
    }
    let shown = false;
    const reveal = () => {
      if (shown || created.isDestroyed()) return;
      shown = true;
      if (maximized) created.maximize();
      if (!replaces) return;
      created.show();
      replaces.destroy();
    };
    created.once('ready-to-show', reveal);
    // On Linux with Wayland a hidden window is never drawn, so ready-to-show never comes.
    if (process.platform === 'linux') created.webContents.once('did-finish-load', reveal);
    created.on('closed', () => {
      if (win === created) planner.emit('closed');
    });
    created.loadURL(`${origin}/index.html${hash}`);
  }

  // The new window opens at the same place in the planner.
  function setGlass(on, place) {
    if (on === glass) return;
    glass = on;
    try {
      fs.writeFileSync(file, JSON.stringify({ glass }));
    } catch (error) {
      console.error('Window setting not saved:', error.message);
    }
    const replaces = win;
    replaces.setEnabled(false); // A change made in the old window now would be lost.
    const maximized = replaces.isMaximized();
    create({ hash: `#${encodeURIComponent(JSON.stringify(place))}`, bounds: replaces.getNormalBounds(), maximized, replaces });
  }

  // A window that is being replaced no longer has a say.
  const fromPlanner = (action) => (event, ...values) => {
    if (!win.isDestroyed() && event.sender === win.webContents) action(...values);
  };
  ipcMain.on('window-glass', fromPlanner((on, place) => setGlass(Boolean(on), place ?? null)));
  ipcMain.on('window-minimize', fromPlanner(() => win.minimize()));
  ipcMain.on('window-maximize', fromPlanner(() => (win.isMaximized() ? win.unmaximize() : win.maximize())));
  ipcMain.on('window-close', fromPlanner(() => win.close()));

  planner.send = (channel, ...values) => {
    if (!win.isDestroyed()) win.webContents.send(channel, ...values);
  };
  planner.focus = () => {
    if (win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  };

  create();
  return planner;
};
