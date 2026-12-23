// The timer overlay: a small window that stays on top of the game. src/js/timer.js runs the timer itself.
const { app, BrowserWindow, ipcMain, screen } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SIZE = { width: 268, height: 116 };

module.exports = function startTimer({ planner, url }) {
  const saved = path.join(app.getPath('userData'), 'timer-position.json');
  let overlay = null;

  function position() {
    const main = screen.getPrimaryDisplay().workArea;
    const start = { x: main.x + main.width - SIZE.width - 24, y: main.y + 24 };
    try {
      const { x, y } = JSON.parse(fs.readFileSync(saved, 'utf8'));
      const middle = { x: x + SIZE.width / 2, y: y + SIZE.height / 2 };
      // The screen it was on can be gone by now.
      const visible = screen.getAllDisplays().some(({ bounds: b }) =>
        middle.x > b.x && middle.x < b.x + b.width && middle.y > b.y && middle.y < b.y + b.height);
      return visible ? { x: Math.round(x), y: Math.round(y) } : start;
    } catch {
      return start; // Never moved yet.
    }
  }

  function report() {
    planner.send('timer-open', Boolean(overlay));
  }

  // Windows favours the program in front, so the few processes that draw the timer get a higher priority.
  function prioritize(level) {
    if (process.platform !== 'win32') return;
    for (const { pid, type } of app.getAppMetrics()) {
      if (!['Browser', 'GPU', 'Tab'].includes(type)) continue;
      try {
        os.setPriority(pid, level);
      } catch (error) {
        console.error(`Priority of ${type} not changed:`, error.message);
      }
    }
  }

  function open() {
    overlay = new BrowserWindow({
      ...SIZE,
      ...position(),
      title: 'SkyBlock Planner Timer',
      frame: false,
      transparent: true,
      resizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      focusable: false, // Clicks and scrolling reach the timer, but the game keeps the keyboard.
      show: false,
      webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false },
    });
    overlay.setAlwaysOnTop(true, 'screen-saver');
    overlay.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    overlay.webContents.on('will-navigate', (event) => event.preventDefault());
    const shown = overlay;
    const reveal = () => {
      if (overlay !== shown || shown.isDestroyed() || shown.isVisible()) return;
      shown.showInactive();
      prioritize(os.constants.priority.PRIORITY_ABOVE_NORMAL);
    };
    overlay.once('ready-to-show', reveal);
    // On Linux with Wayland a hidden window is never drawn, so ready-to-show never comes.
    if (process.platform === 'linux') overlay.webContents.once('did-finish-load', reveal);
    overlay.on('close', () => {
      const [x, y] = overlay.getPosition();
      try {
        fs.writeFileSync(saved, JSON.stringify({ x, y }));
      } catch (error) {
        console.error('Timer position not saved:', error.message);
      }
    });
    overlay.on('closed', () => {
      overlay = null;
      prioritize(os.constants.priority.PRIORITY_NORMAL);
      report();
    });
    overlay.loadURL(url);
    report();
  }

  ipcMain.handle('timer-open', () => Boolean(overlay));
  ipcMain.on('timer-toggle', () => (overlay ? overlay.close() : open()));
  // The overlay belongs to the planner and would otherwise keep the app running without it.
  planner.on('closed', () => overlay?.close());
};
