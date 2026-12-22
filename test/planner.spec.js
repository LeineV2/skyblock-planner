const { test, expect, _electron } = require('@playwright/test');
const path = require('node:path');

// PLANNER_EXE runs the same tests against an installed copy.
function launch(userData) {
  const args = [`--user-data-dir=${userData}`];
  if (process.platform === 'linux') args.push('--no-sandbox');
  return process.env.PLANNER_EXE
    ? _electron.launch({ executablePath: process.env.PLANNER_EXE, args })
    : _electron.launch({ args: [path.join(__dirname, '..'), ...args] });
}

async function open(userData) {
  const app = await launch(userData);
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.waitForLoadState('load');
  return { app, page, errors };
}

test('planner loads and every sidebar page opens without errors', async ({}, info) => {
  const { app, page, errors } = await open(info.outputPath('profile'));
  await page.reload(); // so errors thrown while loading are recorded too
  await expect(page.locator('#homeView')).toBeVisible();
  expect(await page.title()).toContain('SkyBlock Planner');

  await page.locator('#nucleusNav').evaluate((button) => button.click());
  await expect(page.locator('#nucleusView')).toBeVisible();
  await page.locator('#hotmNav').evaluate((button) => button.click());
  await expect(page.locator('#hotmBoard > *').first()).toBeAttached();

  const count = await page.locator('#v7nav button').count();
  expect(count).toBeGreaterThan(5);
  for (let i = 0; i < count; i++) {
    await page.locator('#v7nav button').nth(i).evaluate((button) => button.click());
    await expect(page.locator('#v7View')).toBeVisible();
  }
  expect(errors).toEqual([]);
  await app.close();
});

test('progress is still there after a restart', async ({}, info) => {
  const profile = info.outputPath('profile');
  const first = await open(profile);
  await first.page.evaluate(() => { state.pins = [Object.keys(D)[0]]; save(); });
  const pins = await first.page.evaluate(() => state.pins);
  await first.app.close();

  const second = await open(profile);
  expect(await second.page.evaluate(() => state.pins)).toEqual(pins);
  await second.app.close();
});
