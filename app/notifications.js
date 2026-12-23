// Pop-ups for upcoming events: a small window in the corner that stays on top of the game.
// Windows holds back its own notifications while a game runs in fullscreen, so these don't use them.
// src/js/notifications.js decides when to show one, src/js/notification.js draws them.
const { BrowserWindow, ipcMain, screen } = require('electron');

const WIDTH = 340;
const ROW = 76; // The height of one pop-up with its gap, as in src/css/notification.css.
const MAX = 5;
const SHOWN_MS = 5_000;

module.exports = function startNotifications({ planner, url }) {
  let popup = null;
  let notes = []; // { id, title, text, sound }
  let nextId = 1;

  function bounds() {
    const area = screen.getPrimaryDisplay().workArea;
    const height = notes.length * ROW;
    return { x: area.x + area.width - WIDTH - 16, y: area.y + area.height - height - 8, width: WIDTH, height };
  }

  function open() {
    const created = new BrowserWindow({
      ...bounds(),
      title: 'SkyBlock Planner Notifications',
      frame: false,
      transparent: true,
      resizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      focusable: false, // The game keeps the keyboard.
      show: false,
      webPreferences: {
        preload: `${__dirname}/preload.js`,
        backgroundThrottling: false,
        autoplayPolicy: 'no-user-gesture-required', // Nobody clicks before the sound.
      },
    });
    popup = created;
    created.setAlwaysOnTop(true, 'screen-saver');
    created.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    created.webContents.on('will-navigate', (event) => event.preventDefault());
    const reveal = () => {
      if (!created.isDestroyed() && !created.isVisible()) created.showInactive();
    };
    created.once('ready-to-show', reveal);
    // On Linux with Wayland a hidden window is never drawn, so ready-to-show never comes.
    if (process.platform === 'linux') created.webContents.once('did-finish-load', reveal);
    created.on('closed', () => {
      if (popup === created) popup = null;
    });
    created.loadURL(url);
  }

  function update() {
    if (!notes.length) {
      popup?.close();
      popup = null;
    } else if (!popup) open();
    else {
      popup.setBounds(bounds());
      popup.webContents.send('notifications-current', notes);
    }
  }

  function dismiss(ids) {
    const kept = notes.filter(({ id }) => !ids.includes(id));
    if (kept.length === notes.length) return;
    notes = kept;
    update();
  }

  ipcMain.on('notifications-show', (event, list, sound) => {
    if (!list.length) return;
    // One sound for all that arrive together.
    const added = list.map(({ title, text }, i) => ({ id: nextId++, title, text, sound: Boolean(sound) && i === 0 }));
    notes = [...notes, ...added].slice(-MAX);
    update();
    setTimeout(() => dismiss(added.map(({ id }) => id)), SHOWN_MS);
  });
  ipcMain.handle('notifications-current', () => notes);
  ipcMain.on('notifications-dismiss', (event, id) => dismiss([id]));
  // The pop-up would otherwise keep the app running without the planner.
  planner.on('closed', () => {
    notes = [];
    update();
  });
};
