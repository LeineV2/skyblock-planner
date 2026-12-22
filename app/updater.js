// Downloads new versions of the planner. An update is one data file that boot.js loads on the next
// start. No installer runs, so Windows has nothing to block or ask about.
const { app, ipcMain, net, shell } = require('electron');
const fs = require('original-fs'); // Electron's own fs treats .asar files as folders.
const path = require('node:path');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const gunzip = promisify(require('node:zlib').gunzip);
const settings = require('./update-settings.js');

const RELEASES = 'https://github.com/verplent/skyblock-planner/releases/';
const FEEDS = process.env.PLANNER_UPDATE_URL || RELEASES;
// GitHub only hands out the files of an Actions run to people who are signed in, so build.yml also
// puts the newest build in a pre-release that anyone can download.
const CHANNELS = {
  releases: { feed: 'latest/download/', page: 'latest' },
  actions: { feed: 'download/actions-build/', page: 'tag/actions-build' },
};

module.exports = function startUpdater({ window, version, updates }) {
  // status: idle, checking, latest, downloading, ready, installer or error
  let state = {
    status: updates.enabled ? 'idle' : 'off',
    current: version,
    channel: settings.read().channel === 'actions' ? 'actions' : 'releases',
  };
  let running = null;

  function set(change) {
    state = { ...state, ...change };
    if (!window.isDestroyed()) window.webContents.send('update-state', state);
  }

  const fetchFile = (file) =>
    net.fetch(new URL(CHANNELS[state.channel].feed + file, FEEDS).toString(), { cache: 'no-store' });

  async function download(file, size) {
    const response = await fetchFile(file);
    if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
    const parts = [];
    let received = 0;
    for await (const part of response.body) {
      parts.push(part);
      received += part.length;
      const progress = Math.min(100, Math.floor((received / size) * 100));
      if (progress !== state.progress) set({ progress });
    }
    return Buffer.concat(parts);
  }

  async function check() {
    set({ status: 'checking' });
    const response = await fetchFile('update.json');
    if (!response.ok) throw new Error(`update.json: HTTP ${response.status}`);
    const latest = await response.json();
    if (!/^\d+\.\d+\.\d+$/.test(latest.version)) throw new Error('update.json has no valid version');

    removeVersionsAfter(latest.version);
    // Someone who leaves the Actions builds goes back to the latest release, which can be older.
    const back = state.channel === 'releases' && updates.isNewer(version, latest.version);
    if (!back && !updates.isNewer(latest.version, version)) return set({ status: 'latest' });
    // A new Electron is part of the .exe, so that rare update does need the installer. So does
    // going back to before the installed version.
    const electron = process.versions.electron.split('.')[0];
    if (latest.electron !== electron || updates.isNewer(app.getVersion(), latest.version)) {
      return set({ status: 'installer', version: latest.version });
    }

    const file = path.join(updates.dir, `${latest.version}.asar`);
    if (latest.version !== app.getVersion() && !fs.existsSync(file)) {
      set({ status: 'downloading', version: latest.version, progress: 0 });
      const packed = await download(latest.file, latest.size);
      const hash = crypto.createHash('sha512').update(packed).digest('base64');
      if (hash !== latest.sha512) throw new Error('The download is damaged');
      fs.mkdirSync(updates.dir, { recursive: true });
      // Renamed only once complete, so boot.js never sees half a file.
      fs.writeFileSync(`${file}.part`, await gunzip(packed));
      fs.renameSync(`${file}.part`, file);
    }
    settings.write({ back: back ? { from: version, to: latest.version } : undefined });
    set({ status: 'ready', version: latest.version, back });
  }

  function run() {
    running ??= check()
      .catch((error) => {
        console.error('Update failed:', error.message);
        set({ status: 'error' });
      })
      .finally(() => { running = null; });
    return running;
  }

  // One click takes the user all the way to the newest version.
  async function install() {
    if (!updates.enabled) return;
    if (state.status !== 'ready') await run();
    if (state.status === 'installer') shell.openExternal(RELEASES + CHANNELS[state.channel].page);
    if (state.status !== 'ready') return;
    app.relaunch();
    app.quit();
  }

  async function setChannel(channel) {
    if (!updates.enabled || !Object.hasOwn(CHANNELS, channel)) return;
    settings.write({ channel, back: undefined });
    // A check that is still running belongs to the old choice.
    while (running) await running;
    set({ channel });
    run();
  }

  // Builds the user no longer wants, downloaded but never started. The next start would run them.
  function removeVersionsAfter(latest) {
    if (!fs.existsSync(updates.dir)) return;
    for (const name of fs.readdirSync(updates.dir)) {
      if (name === `${version}.asar` || !updates.isNewer(name.replace(/\.asar$/, ''), latest)) continue;
      try {
        fs.rmSync(path.join(updates.dir, name), { force: true });
      } catch {
        // Windows keeps the version that boot.js started locked. It stays unused, see goBackFrom().
      }
    }
  }

  function removeOldVersions() {
    if (!fs.existsSync(updates.dir)) return;
    for (const name of fs.readdirSync(updates.dir)) {
      const old = name.endsWith('.part') || !updates.isNewer(name.replace(/\.asar$/, ''), version);
      if (old && name !== `${version}.asar`) fs.rmSync(path.join(updates.dir, name), { force: true });
    }
  }

  ipcMain.handle('update-state', () => state);
  ipcMain.on('update-install', install);
  ipcMain.on('update-channel', (event, channel) => setChannel(channel));
  if (updates.enabled) {
    removeOldVersions();
    run();
  }
};
