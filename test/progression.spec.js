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

// The names are in the list in this order, whatever stands between them.
function expectOrder(list, names) {
  const places = names.map((name) => list.indexOf(name));
  expect(places, names.join(' → ')).not.toContain(-1);
  expect(places, names.join(' → ')).toEqual([...places].sort((a, b) => a - b));
}
// The names stand next to each other.
function expectPath(list, names) {
  const start = list.indexOf(names[0]);
  expect(list.slice(start, start + names.length)).toEqual(names);
}

test('recipes, trails and mining lists follow the progression path', async ({}, info) => {
  const { app, page, errors } = await open(info);
  const names = (selector) => page.locator(selector).evaluateAll((list) => list.map((item) => item.textContent));

  const recipes = await names('#nav .navname');
  expectPath(recipes, ['Mithril Necklace', 'Titanium Necklace', 'Amber Necklace', 'Pendant of Divan', 'Mithril Cloak']);
  expectPath(recipes, ['Chisel', 'Reinforced Chisel', 'Glacite-Plated Chisel', 'Perfect Chisel']);
  expectOrder(recipes, ['Drill Motor', 'Mithril-Plated Drill Engine', 'Amber-Polished Drill Engine', 'Mithril Engine + Fuel Tank']);
  expectOrder(recipes, ['Mithril Drill SX-R226', 'Ruby Drill TX-15', 'Titanium Drill DR-X355', "Divan's Drill"]);
  expectOrder(recipes, ['Rock Pet — Common', 'Rock Pet — Legendary', 'Mithril Golem Pet — Common', 'Glacite Golem Pet — Common']);

  await page.evaluate(() => v7Go('accessories'));
  const accessories = await names('#v7View .v7-link');
  expectPath(accessories, ['Titanium Talisman', 'Titanium Ring', 'Titanium Artifact', 'Titanium Relic']);
  expectPath(accessories, ['Powder of One', 'Powder of the Few', 'Powder of the Many', 'Powder of the People']);
  await page.locator('#v7View select').selectOption('difficulty');
  expectOrder(await names('#v7View .v7-link'), ['Titanium Talisman', 'Powder of One', 'Titanium Ring']);

  await page.evaluate(() => v7Go('speed'));
  expectOrder(await names('#v7View details.v7-card > summary > strong'), ['Heart of the Mountain', 'Yog Armor', 'Sapphire Cloak', 'Dwarven Handwarmers', 'Pendant of Divan', "Divan's Drill"]);
  const tools = await names('#v7View select[aria-label="Mining tool"] option');
  expect(tools[0]).toBe('None');
  expectOrder(tools, ['Wooden Pickaxe', 'Iron Pickaxe', 'Mithril Pickaxe', 'Titanium Pickaxe', 'Mithril Drill SX-R226', "Divan's Drill"]);

  await page.evaluate(() => v7Go('mobs'));
  expectOrder(await names('.mob-list strong'), ['Lapis Zombie', 'Miner Zombie', 'Goblin', 'Ghost', 'Thyst', 'Bal', 'Glacite Mutt', 'Littlefoot']);

  await page.evaluate(() => v7Go('essence'));
  expectOrder(await names('#v7View details.mp26 > summary > strong'), ['Forbidden Speed  ·  Wither Essence', 'Forbidden Blessing  ·  Wither Essence', 'Eager Miner  ·  Gold Essence', 'Dwarven Expertise  ·  Fossil Essence']);

  await page.evaluate(() => v7Go('kat'));
  expect(errors).toEqual([]);
  await app.close();
});

test('the item library follows the progression path and keeps every item', async ({}, info) => {
  const { app, page, errors } = await open(info);
  const library = await page.evaluate(() => ({
    names: progression.library.map((id) => GUIDES_DB.items[id].n),
    ids: progression.library,
    all: Object.keys(GUIDES_DB.items),
  }));
  expect([...library.ids].sort()).toEqual([...library.all].sort());
  expectPath(library.names, ['Wise Dragon Helmet', 'Wise Dragon Chestplate', 'Wise Dragon Leggings', 'Wise Dragon Boots']);
  expectPath(library.names, ['Revenant Falchion', 'Reaper Falchion', 'Halberd of the Shredded']);
  expectPath(library.ids, ['SNAIL;0', 'SNAIL;1', 'SNAIL;2', 'SNAIL;3', 'SNAIL;4']);
  expectOrder(library.names, ['Wooden Sword', 'Aspect of the End', 'Aspect of the Dragons', 'Hyperion']);

  await page.evaluate(() => document.querySelector('[data-skill="index"]').click());
  const type = page.locator('#v7View select').first();
  const rarity = page.locator('#v7View select').nth(1);
  expect((await rarity.locator('option').allTextContents()).slice(0, 6)).toEqual(['All', 'COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY']);
  await type.selectOption('DRILL');
  const drills = await page.locator('#v7View .results9 .tile9 > span').allTextContents();
  expect(drills.slice(0, 3)).toEqual(['Mithril Drill SX-R226', 'Mithril Drill SX-R326', 'Ruby Drill TX-15']);
  expect(drills.at(-1)).toBe("Divan's Drill");
  expect(errors).toEqual([]);
  await app.close();
});
