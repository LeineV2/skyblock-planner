const { test, expect, _electron } = require('@playwright/test');
const path = require('node:path');

async function open(info) {
  const args = [`--user-data-dir=${info.outputPath('profile')}`];
  if (process.platform === 'linux') args.push('--no-sandbox');
  const env = { ...process.env, PLANNER_UPDATE_URL: 'http://127.0.0.1:9/' };
  const app = await (process.env.PLANNER_EXE
    ? _electron.launch({ executablePath: process.env.PLANNER_EXE, args, env })
    : _electron.launch({ args: [path.join(__dirname, '..'), ...args], env }));
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.waitForLoadState('load');
  return { app, page, errors };
}

test('Rift items say how to get them', async ({}, info) => {
  const { app, page, errors } = await open(info);
  const obtain = page.locator('.obtain9');

  // An item without a recipe, shop or drop: only the text.
  await page.evaluate(() => itemLibrary.open('AGARICUS_CAP'));
  await expect(obtain).toContainText('Wand of Farming');
  await expect(page.getByText('No structured recipe')).toHaveCount(0);

  // The text stands above the shop and the recipe.
  await page.evaluate(() => itemLibrary.open('WYLD_BOOTS'));
  await expect(obtain).toContainText('(-136, 88, 114)');
  await expect(page.locator('.obtain9 + .route9')).toContainText('Argofay Trafficker 2');
  await page.evaluate(() => itemLibrary.open('EON_PICKAXE'));
  await expect(page.locator('.obtain9 + .route9')).toContainText('Crafting table');

  // The Mountaintop: how to solve it and, on another line, how to get there.
  await page.evaluate(() => itemLibrary.open('RIFT_TROPHY_MOUNTAIN'));
  await expect(obtain).toContainText('press 2, 5, 6 and 7');
  await expect(obtain).toContainText("Shen's Ringalia");
  expect(await obtain.evaluate((text) => text.innerText.split('\n').length)).toBe(2);

  // Other items stay as they were.
  await page.evaluate(() => itemLibrary.open('HYPERION'));
  await expect(page.getByRole('heading', { name: 'How to obtain' })).toBeVisible();
  await expect(obtain).toHaveCount(0);

  // Every text belongs to an item, and no Rift accessory, tool or armor in the library is without one.
  const { unknown, silent } = await page.evaluate(() => {
    const { items, alias } = GUIDES_DB;
    const rift = Object.keys(items).filter((id) => /Rift Time:|Rift-Transferable/.test((items[id].l || []).join(' ')));
    return {
      unknown: Object.keys(RIFT_OBTAINING).filter((id) => !items[id] || alias[id]),
      silent: rift.filter((id) => !RIFT_OBTAINING[id] && !items[id].routes?.length),
    };
  });
  expect(unknown).toEqual([]);
  expect(silent).toEqual([]);
  expect(errors).toEqual([]);
  await app.close();
});
