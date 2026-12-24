// Starts the app for a test and connects Playwright to its pages. Works on Windows, where the pages run in Edge's
// WebView2, which Playwright can talk to. PLANNER_EXE: test an installed copy instead of the one that was just built.
const { chromium } = require('@playwright/test');
const { execFileSync, spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');

const EXE = process.env.PLANNER_EXE || path.join(__dirname, '..', 'src-tauri', 'target', 'release', 'SkyBlock Planner.exe');

const freePort = () => new Promise((done) => {
  const server = net.createServer().listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    server.close(() => done(port));
  });
});

// Finds the pages of the app that listens on this port.
async function connect(port, closed = () => false) {
  for (const end = Date.now() + 30_000; ;) {
    try {
      return await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { timeout: 5000 });
    } catch (error) {
      if (Date.now() > end || closed()) throw error;
    }
    await new Promise((done) => setTimeout(done, 100));
  }
}

async function launch(userData, env = {}) {
  const port = await freePort();
  const child = spawn(EXE, [`--user-data-dir=${userData}`, `--remote-debugging-port=${port}`], {
    env: {
      ...process.env,
      PLANNER_UPDATE_URL: 'http://127.0.0.1:9/', // Nothing there: test this version, not a published one.
      ...env,
    },
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  const closed = new Promise((done) => child.once('exit', done));

  const browser = await connect(port, () => child.exitCode !== null);
  const context = browser.contexts()[0];

  return {
    pid: child.pid,
    port,
    context: () => context,
    async firstWindow() {
      // The window can be there before it has opened its page.
      for (const end = Date.now() + 30_000; ;) {
        const page = context.pages().find((one) => one.url().endsWith('/index.html'));
        if (page) return page;
        if (Date.now() > end) throw new Error(`The planner did not open: ${context.pages().map((one) => one.url()).join(', ') || 'no window'}`);
        await new Promise((done) => setTimeout(done, 20));
      }
    },
    async waitForEvent(name) {
      if (name === 'close') return closed;
      const page = await context.waitForEvent('page');
      await page.waitForURL((url) => url.href !== 'about:blank');
      return page;
    },
    async close() {
      const page = context.pages().find((one) => one.url().endsWith('/index.html'));
      page?.evaluate(() => window.plannerWindow.close()).catch(() => {});
      const late = setTimeout(() => child.kill(), 10_000);
      await closed;
      clearTimeout(late);
      await browser.close().catch(() => {});
    },
  };
}

const powershell = (name, args) => ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, name), ...args.map(String)];

// What only Windows knows, see native.ps1.
const native = (...args) => JSON.parse(execFileSync('powershell', powershell('native.ps1', args), { encoding: 'utf8' }));

// A green window over the whole screen, in place of a game or a wallpaper.
async function showForm({ focus }) {
  const form = spawn('powershell', powershell('form.ps1', [focus ? 'focus' : 'behind']), { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((done) => form.stdout.once('data', done));
  return form;
}

module.exports = { EXE, connect, launch, native, showForm };
