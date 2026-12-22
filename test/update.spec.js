const { test, expect, chromium } = require('@playwright/test');
const { createPackage } = require('@electron/asar');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const makeUpdate = require('../scripts/make-update.js');

const ROOT = path.join(__dirname, '..');
const NEW = '99.0.0';
let feed, server, url, running;

// A real update of the current code, only with a higher version, on a local update server.
test.beforeAll(async ({}, info) => {
  const work = info.outputPath('update');
  for (const folder of ['app', 'src']) fs.cpSync(path.join(ROOT, folder), path.join(work, 'files', folder), { recursive: true });
  const pack = { ...require('../package.json'), version: NEW };
  fs.writeFileSync(path.join(work, 'files', 'package.json'), JSON.stringify(pack));
  await createPackage(path.join(work, 'files'), path.join(work, 'app.asar'));
  feed = path.join(work, 'feed');
  makeUpdate(path.join(work, 'app.asar'), NEW, feed);

  server = http.createServer((request, response) => {
    const name = path.basename(new URL(request.url, 'http://x').pathname);
    if (name === 'update.json') return response.end(JSON.stringify(manifest()));
    fs.createReadStream(path.join(feed, name)).on('error', () => response.writeHead(404).end()).pipe(response);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  url = `http://127.0.0.1:${server.address().port}/`;
});
test.afterAll(() => server.close());

let changes = {};
const manifest = () => ({ ...JSON.parse(fs.readFileSync(path.join(feed, 'update.json'))), ...changes });
test.beforeEach(() => { changes = {}; });
test.afterEach(() => quit());

// Started like a user does, not through Playwright, so that a real restart can be followed.
const PORT = 9377;
function start(profile, updateUrl = url) {
  const args = [`--user-data-dir=${profile}`, `--remote-debugging-port=${PORT}`];
  if (process.platform === 'linux') args.push('--no-sandbox');
  const command = process.env.PLANNER_EXE || require('electron');
  if (!process.env.PLANNER_EXE) args.unshift(ROOT);
  spawn(command, args, { env: { ...process.env, PLANNER_UPDATE_URL: updateUrl }, stdio: 'ignore' });
}

async function connect() {
  await expect(async () => {
    running = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`, { timeout: 2000 });
    expect(running.contexts()[0].pages()[0].url()).toContain('app://planner');
  }).toPass({ timeout: 60_000 });
  return running.contexts()[0].pages()[0];
}

const closed = () => new Promise((done) => (running?.isConnected() ? running.on('disconnected', done) : done()));

async function quit() {
  if (!running?.isConnected()) return;
  const gone = closed();
  const session = await running.newBrowserCDPSession();
  await session.send('Browser.close').catch(() => {});
  await gone;
}

const button = (page) => page.locator('#updateButton');
const installed = async (page) => (await page.evaluate(() => window.plannerUpdates.state())).current;

test('the button restarts the app into the new version and keeps the progress', async ({}, info) => {
  start(info.outputPath('profile'));
  let page = await connect();
  expect(await installed(page)).not.toBe(NEW);
  await expect(button(page)).toHaveText(`Update to ${NEW}`, { timeout: 60_000 });
  const pins = await page.evaluate(() => { state.pins = [Object.keys(D)[0]]; save(); return state.pins; });

  const gone = closed();
  await button(page).click();
  await gone;
  page = await connect();
  expect(await installed(page)).toBe(NEW);
  await expect(button(page)).toHaveText('Up to date');
  await expect(page.locator('#homeView')).toBeVisible();
  expect(await page.evaluate(() => state.pins)).toEqual(pins);
});

test('without a click, the next start runs the new version', async ({}, info) => {
  const profile = info.outputPath('profile');
  start(profile);
  let page = await connect();
  await expect(button(page)).toHaveText(`Update to ${NEW}`, { timeout: 60_000 });
  await quit();
  start(profile);
  page = await connect();
  expect(await installed(page)).toBe(NEW);
});

test('a damaged download is refused, and one click updates once it is fixed', async ({}, info) => {
  changes = { sha512: 'wrong' };
  const profile = info.outputPath('profile');
  start(profile);
  let page = await connect();
  await expect(button(page)).toHaveText('Update failed, try again', { timeout: 60_000 });
  expect(fs.existsSync(path.join(profile, 'updates', `${NEW}.asar`))).toBe(false);

  changes = {};
  const gone = closed();
  await button(page).click();
  await gone;
  page = await connect();
  expect(await installed(page)).toBe(NEW);
});

test('a version that cannot start is dropped, and a new Electron asks for the installer', async ({}, info) => {
  changes = { electron: '999' };
  const profile = info.outputPath('profile');
  const broken = path.join(profile, 'updates', '98.0.0.asar');
  fs.mkdirSync(path.dirname(broken), { recursive: true });
  fs.writeFileSync(broken, 'not an update');
  start(profile);
  const page = await connect();
  expect(await installed(page)).not.toBe('98.0.0');
  expect(fs.existsSync(broken)).toBe(false);
  await expect(button(page)).toHaveText(`Download ${NEW}`);
});
