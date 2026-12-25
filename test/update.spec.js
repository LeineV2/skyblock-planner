const { test, expect } = require('@playwright/test');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { EXE, connect, launch } = require('./app.js');
const { makeUpdate } = require('../scripts/make-update.js');

const NEW = '99.0.0';
const ACTIONS = '99.0.1'; // The newest Actions build, which is not released yet.
let feeds, server, url, app;

// Real updates with the pages of this app, only with higher versions, on a local update server.
test.beforeAll(async ({}, info) => {
  const work = info.outputPath('update');
  fs.mkdirSync(work, { recursive: true });
  execFileSync(EXE, [`--export-pages=${path.join(work, 'pages')}`]);
  feeds = { [NEW]: path.join(work, 'releases'), [ACTIONS]: path.join(work, 'actions') };
  for (const [version, feed] of Object.entries(feeds)) makeUpdate(path.join(work, 'pages'), version, feed);

  server = http.createServer((request, response) => {
    const [, folder, name] = /^\/(latest\/download|download\/actions-build)\/([^/]+)$/.exec(request.url) ?? [];
    if (!name) return response.writeHead(404).end();
    const feed = feeds[folder === 'latest/download' ? NEW : ACTIONS];
    if (name === 'update.json') {
      const manifest = JSON.parse(fs.readFileSync(path.join(feed, name)));
      return response.end(JSON.stringify(feed === feeds[NEW] ? { ...manifest, ...changes } : manifest));
    }
    fs.createReadStream(path.join(feed, name)).on('error', () => response.writeHead(404).end()).pipe(response);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  url = `http://127.0.0.1:${server.address().port}/`;
});
test.afterAll(() => server.close());

let changes = {};
test.beforeEach(() => { changes = {}; });
test.afterEach(() => app.close());

async function start(profile, env = {}) {
  app = await launch(profile, { PLANNER_UPDATE_URL: url, ...env });
  const page = await app.firstWindow();
  await page.waitForLoadState('load');
  return page;
}

const button = (page) => page.locator('#updateButton');
const actionsBuilds = (page) => page.locator('#actionsBuilds');
const installed = async (page) => (await page.evaluate(() => window.plannerUpdates.state())).current;

// Only the pages change, so the window stays and loads the new ones.
async function clickUpdate(page, text, version) {
  await expect(button(page)).toHaveText(text, { timeout: 60_000 });
  await page.evaluate(() => { window.before = true; });
  await button(page).click();
  await page.waitForFunction(() => !window.before && document.readyState === 'complete' && window.plannerUpdates, null, { timeout: 60_000 });
  await expect.poll(() => installed(page)).toBe(version);
  await expect(button(page)).toHaveText('Up to date');
}

test('the button switches to the new version and keeps the progress', async ({}, info) => {
  const page = await start(info.outputPath('profile'));
  expect(await installed(page)).not.toBe(NEW);
  const pins = await page.evaluate(() => { state.pins = [Object.keys(D)[0]]; save(); return state.pins; });
  await clickUpdate(page, `Update to ${NEW}`, NEW);
  await expect(page.locator('#homeView')).toBeVisible();
  expect(await page.evaluate(() => state.pins)).toEqual(pins);
});

test('without a click, the next start runs the new version', async ({}, info) => {
  const profile = info.outputPath('profile');
  let page = await start(profile);
  await expect(button(page)).toHaveText(`Update to ${NEW}`, { timeout: 60_000 });
  await app.close();
  page = await start(profile);
  expect(await installed(page)).toBe(NEW);
  await expect(page.locator('#homeView')).toBeVisible();
});

test('a damaged download is refused, and one click updates once it is fixed', async ({}, info) => {
  changes = { sha512: 'wrong' };
  const profile = info.outputPath('profile');
  const page = await start(profile);
  await expect(button(page)).toHaveText('Update failed, try again', { timeout: 60_000 });
  expect(fs.existsSync(path.join(profile, 'updates', `${NEW}.pages`))).toBe(false);
  changes = {};
  await clickUpdate(page, 'Update failed, try again', NEW);
});

test('a version that cannot start is dropped, and a change of the app itself asks for the installer', async ({}, info) => {
  changes = { native: 999 };
  const profile = info.outputPath('profile');
  const broken = path.join(profile, 'updates', '98.0.0.pages');
  fs.mkdirSync(path.dirname(broken), { recursive: true });
  fs.writeFileSync(broken, 'not an update');
  const page = await start(profile);
  expect(await installed(page)).not.toBe('98.0.0');
  expect(fs.existsSync(broken)).toBe(false);
  await expect(button(page)).toHaveText(`Download ${NEW}`);
});

test('one click also installs a change of the app itself, and the planner comes back', async ({}, info) => {
  test.skip(!process.env.PLANNER_EXE, 'Installs the app on this PC');
  test.setTimeout(240_000);
  const bundle = path.join(__dirname, '..', 'src-tauri', 'target', 'release', 'bundle', 'nsis');
  const setup = path.join(bundle, fs.readdirSync(bundle).find((name) => name.endsWith('-setup.exe')));
  fs.copyFileSync(setup, path.join(feeds[NEW], 'setup.exe'));
  const { installer } = makeUpdate(path.join(feeds[NEW], `SkyBlock-Planner-Update-${NEW}.pages`), NEW, info.outputPath('made'), setup);
  changes = { native: 999, installer: { ...installer, file: 'setup.exe' } };

  const page = await start(info.outputPath('my profile'));
  const pins = await page.evaluate(() => { state.pins = [Object.keys(D)[0]]; save(); return state.pins; });
  const license = path.join(path.dirname(EXE), 'LICENSE');
  fs.rmSync(license); // Only the installer brings it back.
  await expect(button(page)).toHaveText(`Update to ${NEW}`, { timeout: 60_000 });
  await button(page).click();
  await app.waitForEvent('close');

  await expect.poll(() => fs.existsSync(license), { timeout: 90_000 }).toBe(true);
  const browser = await connect(app.port);
  const planner = () => browser.contexts()[0].pages().find((one) => one.url().endsWith('/index.html'));
  await expect.poll(() => Boolean(planner()), { timeout: 30_000 }).toBe(true);
  await planner().waitForLoadState('load');
  expect(await planner().evaluate(() => state.pins)).toEqual(pins);
  // This is still the same version, as if the installer had been stopped. The button must not go in circles.
  if ((await planner().evaluate(() => window.plannerUpdates.state())).version === NEW) await expect(button(planner())).toHaveText(`Download ${NEW}`);
  const gone = new Promise((done) => browser.once('disconnected', done));
  await planner().evaluate(() => window.plannerWindow.close()).catch(() => {});
  await gone;
});

test('the setting switches to the newest Actions build, and back to the latest release', async ({}, info) => {
  const profile = info.outputPath('profile');
  let page = await start(profile);
  await expect(button(page)).toHaveText(`Update to ${NEW}`, { timeout: 60_000 });
  await page.locator('#settings summary').click();
  await expect(actionsBuilds(page)).not.toBeChecked();
  await actionsBuilds(page).check();
  await clickUpdate(page, `Update to ${ACTIONS}`, ACTIONS);
  await expect(actionsBuilds(page)).toBeChecked();

  await page.locator('#settings summary').click();
  await actionsBuilds(page).uncheck();
  await clickUpdate(page, `Go back to ${NEW}`, NEW);

  // It stays on the release, and can still change to the Actions build again.
  await app.close();
  page = await start(profile);
  expect(await installed(page)).toBe(NEW);
  await page.locator('#settings summary').click();
  await expect(actionsBuilds(page)).toBeEnabled();
  await actionsBuilds(page).check();
  await clickUpdate(page, `Update to ${ACTIONS}`, ACTIONS);
});

test('going back works when the latest release is the installed version', async ({}, info) => {
  const profile = info.outputPath('profile');
  let page = await start(profile);
  const first = await installed(page);
  changes = { version: first };
  await expect(button(page)).toHaveText(`Update to ${NEW}`, { timeout: 60_000 });
  await page.locator('#settings summary').click();
  await actionsBuilds(page).check();
  await clickUpdate(page, `Update to ${ACTIONS}`, ACTIONS);
  await page.locator('#settings summary').click();
  // The page starts with the box empty and ticks it once it knows the setting.
  await expect(actionsBuilds(page)).toBeChecked();
  await expect(actionsBuilds(page)).toBeEnabled();
  await actionsBuilds(page).uncheck();
  await clickUpdate(page, `Go back to ${first}`, first);
  await app.close();
  page = await start(profile);
  expect(await installed(page)).toBe(first);
});

test('the first start takes over what the old app saved, and only that one', async ({}, info) => {
  const profile = info.outputPath('profile');
  const old = { PLANNER_OLD_DATA: path.join(__dirname, 'electron-profile') };
  let page = await start(profile, old);
  expect(await page.evaluate(() => [state.pins, state.note])).toEqual([['Titanium Drill DR-X555'], 'Größe ✓']);
  expect(await page.evaluate(() => document.documentElement.dataset.mpTheme)).toBe('burgundy');
  await expect(actionsBuilds(page)).toBeChecked();
  await page.evaluate(() => { state.pins = []; save(); localStorage.removeItem('verplent-mining-planner-theme-desktop'); });
  await app.close();
  page = await start(profile, old);
  expect(await page.evaluate(() => [state.pins, document.documentElement.dataset.mpTheme])).toEqual([[], undefined]);
});
