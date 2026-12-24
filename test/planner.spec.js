const { test, expect, _electron } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

// PLANNER_EXE runs the same tests against an installed copy.
function launch(userData) {
  const args = [`--user-data-dir=${userData}`];
  if (process.platform === 'linux') args.push('--no-sandbox');
  const env = { ...process.env, PLANNER_UPDATE_URL: 'http://127.0.0.1:9/' }; // Nothing there: test this version, not a published one.
  return process.env.PLANNER_EXE
    ? _electron.launch({ executablePath: process.env.PLANNER_EXE, args, env })
    : _electron.launch({ args: [path.join(__dirname, '..'), ...args], env });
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

test('search shows each pet once and its page lists every rarity', async ({}, info) => {
  const { app, page, errors } = await open(info.outputPath('profile'));
  const results = page.locator('#v7matches');
  const pet = results.locator('button', { hasText: 'Snail Pet' });
  await page.locator('#v7query').fill('snail');
  await expect(pet).toHaveCount(1);
  await expect(pet).toContainText('LEGENDARY');

  // The library page lists all five rarities and opens the one that is picked.
  await pet.click();
  const rarities = page.locator('#v7View section').filter({ has: page.locator('h2', { hasText: 'Rarities' }) }).locator('button');
  await expect(rarities).toHaveCount(5);
  await rarities.filter({ hasText: /PetRARE$/ }).click();
  await expect(page.locator('#v7View .active')).toHaveText('Snail PetRARE');

  // So does the recipe page behind the sidebar search.
  await page.locator('#search').evaluate((input) => { input.value = 'snail'; input.oninput(); });
  const recipe = page.locator('#nav button', { hasText: 'Snail Pet' });
  await expect(recipe).toHaveCount(1);
  await recipe.evaluate((button) => button.click());
  await expect(page.locator('#petRarities button')).toHaveCount(5);
  await page.locator('#petRarities button', { hasText: 'Epic' }).click();
  await expect(page.locator('#title')).toHaveText('Snail Pet — Epic');

  // No search finds the same pet twice, a pasted ID keeps its rarity, and other items are untouched.
  const found = await page.evaluate(() => {
    const query = document.querySelector('#v7query');
    const names = (text) => {
      query.value = text;
      query.oninput();
      return [...document.querySelectorAll('#v7matches button')].map((button) => button.textContent);
    };
    const pets = [...new Set(Object.values(GUIDES_DB.items).map((item) => item.n).filter((n) => / Pet$/.test(n)))];
    return {
      count: pets.length,
      wrong: pets.filter((n) => names(n).filter((text) => text.startsWith(n) && !text.includes('Blueprint')).length !== 1),
      id: names('SNAIL;2')[0],
      blueprint: names('Gold Golem Pet Blueprint')[0],
      perk: v7Find('mole'),
    };
  });
  expect(found.count).toBeGreaterThan(70);
  expect(found.wrong).toEqual([]);
  expect(found.id).toBe('Snail PetRARE');
  expect(found.blueprint).toContain('Blueprint');
  expect(found.perk).toContain('Mole');
  expect(errors).toEqual([]);
  await app.close();
});

test('item library has no placeholder icons and lists each item once', async ({}, info) => {
  const { app, page, errors } = await open(info.outputPath('profile'));
  const found = await page.evaluate(() => {
    const { items, alias } = window.GUIDES_DB;
    const entries = Object.entries(items);
    const pictured = (id) => LIBRARY_ICONS.img[LIBRARY_ICONS.id[id]] || source26(items[id].n);
    return {
      placeholders: entries.filter(([id, item]) => item.m === 'skull' && !pictured(id)).map(([id]) => id),
      brokenAliases: Object.entries(alias).filter(([from, to]) => items[from] || !items[to]),
      mobsWithoutStats: mobCatalog.filter((mob) => mob.stats?.length !== 3).map((mob) => mob.n),
      dropsWithoutIcon: mobCatalog.flatMap((mob) => mob.drops).filter((drop) => !source26(drop.name)).map((drop) => drop.name),
    };
  });
  expect(found).toEqual({ placeholders: [], brokenAliases: [], mobsWithoutStats: [], dropsWithoutIcon: [] });

  // Search shows an item from the library once, not again as a mining entry.
  await page.locator('#v7query').fill('drill motor');
  const names = await page.locator('#v7matches .tile9 span').allTextContents();
  expect(names.filter((name) => name === 'Drill Motor')).toHaveLength(1);
  expect(errors).toEqual([]);
  await app.close();
});

test('the item icons are files of the app, and none is missing or left over', async ({}, info) => {
  const { app, page, errors } = await open(info.outputPath('profile'));
  const used = await page.evaluate(() => [...new Set([...dataIcons26, ...LIBRARY_ICONS.img, ...Object.values(icons26)])].filter((icon) => typeof icon === 'string'));
  const files = fs.readdirSync(path.join(__dirname, '..', 'src', 'icons')).map((name) => `/icons/${name}`);
  expect(used.sort()).toEqual(files.sort());

  // From the app itself, which is packed when it is installed.
  await page.evaluate(() => v7Detail('Drill Motor'));
  const icon = page.locator('#v7View img[src^="/icons/"]').first();
  await expect.poll(() => icon.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
  expect(errors).toEqual([]);
  await app.close();
});

test('an item saved under a merged id is still saved', async ({}, info) => {
  const profile = info.outputPath('profile');
  const first = await open(profile);
  const kept = await first.page.evaluate(() => {
    const [from, to] = Object.entries(window.GUIDES_DB.alias)[0];
    state.atlas9.pins = [from, to];
    save();
    return to;
  });
  await first.app.close();

  const second = await open(profile);
  expect(await second.page.evaluate(() => state.atlas9.pins)).toEqual([kept]);
  await second.app.close();
});
