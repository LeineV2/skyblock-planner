// Downloads new versions of the planner. An update is one data file that boot.js loads on the next
// start. No installer runs, so Windows has nothing to block or ask about.
const { app, ipcMain, net, shell } = require('electron');
const fs = require('original-fs'); // Electron's own fs treats .asar files as folders.
const path = require('node:path');
const { spawn } = require('node:child_process');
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

module.exports = function startUpdater({ planner, version, updates }) {
  // status: idle, checking, latest, downloading, ready, installer or error
  let state = {
    status: updates.enabled ? 'idle' : 'off',
    current: version,
    channel: settings.read().channel === 'actions' ? 'actions' : 'releases',
  };
  let running = null;

  function set(change) {
    state = { ...state, ...change };
    planner.send('update-state', state);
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

  // An AppImage can't be restarted by Electron: it runs from a folder that is removed when it closes,
  // and Electron starts the new app without the right to use fusermount, which opens an AppImage.
  // So a shell waits for this app to close and then opens the AppImage file again. It first closes
  // the files it got from this app, which would otherwise keep the old AppImage open.
  function restart() {
    if (!process.env.APPIMAGE) {
      app.relaunch();
      return app.quit();
    }
    const script = [
      'while kill -0 "$1" 2>/dev/null; do sleep 0.2; done',
      'for fd in /proc/$$/fd/*; do n=${fd##*/}; [ "$n" -gt 2 ] && eval "exec $n<&-"; done 2>/dev/null',
      'shift',
      'exec "$@"',
    ].join('\n');
    const env = { ...process.env };
    // The library folder of this AppImage is gone once it closes. The new one adds its own.
    const own = process.env.APPDIR;
    if (own && env.LD_LIBRARY_PATH) env.LD_LIBRARY_PATH = env.LD_LIBRARY_PATH.split(':').filter((dir) => !dir.startsWith(own)).join(':');
    for (const name of ['APPDIR', 'APPIMAGE', 'ARGV0', 'OWD']) delete env[name];
    if (!env.LD_LIBRARY_PATH) delete env.LD_LIBRARY_PATH;
    const args = ['-c', script, 'restart', String(process.pid), process.env.APPIMAGE, ...process.argv.slice(1)];
    // bash, because sh can only close the first ten files on some systems.
    const shell = spawn('bash', args, { cwd: process.env.OWD || app.getPath('home'), env, detached: true, stdio: 'ignore' });
    shell.on('error', (error) => console.error('Restart failed:', error.message));
    shell.unref();
    app.quit();
  }

  // One click takes the user all the way to the newest version.
  async function install() {
    if (!updates.enabled) return;
    if (state.status !== 'ready') await run();
    if (state.status === 'installer') shell.openExternal(RELEASES + CHANNELS[state.channel].page);
    if (state.status !== 'ready') return;
    restart();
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
