const { test, expect, _electron } = require('@playwright/test');
const http = require('node:http');
const path = require('node:path');
const zlib = require('node:zlib');
const nbt = require('prismarine-nbt');

const UUID = 'd'.repeat(32);
const FRIEND = 'e'.repeat(32);

function item(id, count = 1, extra = {}) {
  return {
    id: nbt.short(1),
    Count: nbt.byte(count),
    Damage: nbt.short(0),
    tag: nbt.comp({ display: nbt.comp({ Name: nbt.string(id) }), ExtraAttributes: nbt.comp({ id: nbt.string(id), ...extra }) }),
  };
}

function container(...items) {
  const data = nbt.writeUncompressed({ name: '', ...nbt.comp({ i: nbt.list(nbt.comp([...items, {}])) }) });
  return { type: 0, data: zlib.gzipSync(data).toString('base64') };
}

const drill = item('DIVAN_DRILL', 1, {
  rarity_upgrades: nbt.int(1),
  drill_part_engine: nbt.string('amber_polished_drill_engine'),
  enchantments: nbt.comp({ efficiency: nbt.int(10), fortune: nbt.int(3) }),
});

// 360 Enchanted Diamonds: 64 in a backpack and the rest in the sacks.
const makeMember = () => ({
  leveling: { experience: 500 },
  player_data: { experience: { SKILL_MINING: 1000 }, perks: { eager_miner: 3, inc_zealots_odds: 1 } },
  currencies: { coin_purse: 1000, essence: { DIAMOND: { current: 40 } } },
  attributes: { stacks: { mossy_box: 5 } },
  collection: { MITHRIL_ORE: 1000 },
  skill_tree: { nodes: { mining: { mining_speed: 30 } } },
  inventory: {
    inv_contents: container(drill),
    backpack_contents: { 0: container(item('ENCHANTED_DIAMOND', 64)) },
    bag_contents: { talisman_bag: container(item('TITANIUM_ARTIFACT')) },
    sacks_counts: { ENCHANTED_DIAMOND: 296 },
  },
});

let server, url, member, down;

test.beforeAll(async () => {
  const routes = {
    'api.mojang.com': ({ pathname }) => (pathname.endsWith('/tester') ? { id: UUID, name: 'Tester' } : 404),
    'sessionserver.mojang.com': () => ({ id: UUID, name: 'Tester', properties: [] }),
    'raw.githubusercontent.com': () => ({}),
    'hypixel.odtheking.com': () => (down ? 502 : {
      success: true,
      profiles: [
        { profile_id: 'main', cute_name: 'Apple', selected: true, members: { [UUID]: member, [FRIEND]: { collection: { MITHRIL_ORE: 500 } } } },
        { profile_id: 'old', cute_name: 'Banana', members: { [UUID]: { player_data: {}, inventory: { inv_contents: container() } } } },
      ],
    }),
    'api.hypixel.net': () => ({ success: true, items: [] }),
  };
  server = http.createServer((request, response) => {
    const [, host, ...rest] = request.url.split('/');
    const answer = routes[host]?.(new URL(rest.join('/'), 'http://x/')) ?? 404;
    if (typeof answer === 'number') response.writeHead(answer).end('{}');
    else response.end(JSON.stringify(answer));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  url = `http://127.0.0.1:${server.address().port}/`;
});
test.afterAll(() => server.close());
test.beforeEach(() => {
  member = makeMember();
  down = false;
});

async function open(userData) {
  const args = [`--user-data-dir=${userData}`];
  if (process.platform === 'linux') args.push('--no-sandbox');
  const env = { ...process.env, PLANNER_UPDATE_URL: 'http://127.0.0.1:9/', PLANNER_PLAYERS_URL: url, PLANNER_PLAYER_SERVER: '', PLANNER_PROXY_WAIT: '50' };
  const app = process.env.PLANNER_EXE
    ? await _electron.launch({ executablePath: process.env.PLANNER_EXE, args, env })
    : await _electron.launch({ args: [path.join(__dirname, '..'), ...args], env });
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.waitForLoadState('load');
  return { app, page, errors };
}

const settings = (page) => page.locator('#settings > summary').click();

async function savePlayer(page, name = 'tester') {
  await settings(page);
  await page.getByLabel('Your player name').fill(name);
  await page.locator('#mySync').getByRole('button', { name: 'Save' }).click();
}

const card = (page, name) => page.locator('#homeView .pin-card', { has: page.locator('h3', { hasText: name }) });

test('pinned recipes share the player’s items by priority', async ({}, info) => {
  const { app, page, errors } = await open(info.outputPath('profile'));
  await page.evaluate(() => {
    togglePin('Refined Diamond');
    itemLibrary.togglePin('ENCHANTED_DIAMOND_BLOCK');
  });
  await expect(page.locator('#homeView .pin-hint')).toContainText('Save your player name');
  await savePlayer(page);
  await expect(page.locator('#mySync')).toContainText('Apple · synced just now');

  // 320 of the 360 go into the Refined Diamond, so 40 are left for a block that needs 160.
  await expect(card(page, 'Refined Diamond')).toContainText('You can craft this');
  await expect(card(page, 'Refined Diamond')).toContainText('Make first: Enchanted Diamond Block');
  const block = card(page, 'Enchanted Diamond Block');
  await expect(block).toContainText('Only enough for the recipes above');
  await expect(block.locator('.pin-missing')).toHaveText('120 × Enchanted Diamond');
  await expect(block.locator('.pin-taken')).toHaveText('#1 gets 320 × Enchanted Diamond');
  await expect(page.locator('#homeView .pin-hint')).toContainText('You can craft #1 now.');

  // The other way round, 200 are left: enough for one of the two blocks.
  await block.getByRole('button', { name: 'Higher priority' }).click();
  await expect(page.locator('#homeView .pin-card h3')).toHaveText(['Enchanted Diamond Block', 'Refined Diamond']);
  await expect(block).toContainText('You can craft this');
  await expect(card(page, 'Refined Diamond')).toContainText('Only enough for the recipes above');
  await expect(card(page, 'Refined Diamond').locator('.pin-missing')).toHaveText('1 × Enchanted Diamond Block');
  await card(page, 'Refined Diamond').getByRole('button', { name: 'Open recipe' }).click();
  await expect(page.locator('#recipeStock')).toContainText('Only enough for the recipes above');
  await expect(page.locator('#totals .qty')).toHaveText('1 / 2 ×');

  // With more diamonds there is enough for both.
  member.inventory.sacks_counts.ENCHANTED_DIAMOND = 500;
  await settings(page);
  await page.getByRole('button', { name: 'Sync now' }).click();
  await expect(page.locator('#recipeStock')).toContainText('You can craft this');
  await expect(page.locator('#totals input')).toBeChecked();
  await expect(page.locator('#totals input')).toBeDisabled();
  await page.locator('#homeNav').click();
  await expect(page.locator('#homeView .pin-hint')).toContainText('enough for #1, #2 together');
  expect(errors).toEqual([]);
  await app.close();
});

test('a pinned item has a quantity', async ({}, info) => {
  const profile = info.outputPath('profile');
  let { app, page, errors } = await open(profile);
  await page.evaluate(() => {
    togglePin('Refined Diamond');
    itemLibrary.togglePin('ENCHANTED_DIAMOND_BLOCK');
  });
  await savePlayer(page);
  const block = card(page, 'Enchanted Diamond Block');
  await expect(block.locator('.pin-missing')).toHaveText('120 × Enchanted Diamond');
  await page.locator('h1').first().click(); // Closes the settings.

  // Two blocks need 320 of the 40 that are left.
  await expect(block.getByRole('button', { name: 'One less' })).toBeDisabled();
  await block.getByRole('button', { name: 'One more' }).click();
  await expect(block.getByLabel('Quantity of')).toHaveValue('2');
  await expect(block.locator('.pin-missing')).toHaveText('280 × Enchanted Diamond');
  await expect(block.getByRole('button', { name: 'One more' })).toBeFocused();

  // First in line, the 360 are enough for two of five.
  await block.getByRole('button', { name: 'Higher priority' }).click();
  await expect(block).toContainText('You can craft all 2');
  await block.getByLabel('Quantity of').fill('5');
  await block.getByLabel('Quantity of').press('Enter');
  await expect(block).toContainText('You can craft 2 of 5');
  await expect(card(page, 'Refined Diamond')).toContainText('Only enough for the recipes above');

  // The recipe page multiplies too, and has the same control.
  await card(page, 'Refined Diamond').getByRole('button', { name: 'One more' }).click();
  await card(page, 'Refined Diamond').getByRole('button', { name: 'Open recipe' }).click();
  await expect(page.locator('#totals .qty')).toHaveText('0 / 4 ×');
  await page.locator('#recipeView').getByRole('button', { name: 'One more' }).click();
  await expect(page.locator('#totals .qty')).toHaveText('0 / 6 ×');
  await app.close();

  ({ app, page, errors } = await open(profile));
  await expect(card(page, 'Refined Diamond').getByLabel('Quantity of')).toHaveValue('3');
  await card(page, 'Refined Diamond').getByRole('button', { name: 'Unpin' }).click();
  await page.evaluate(() => togglePin('Refined Diamond'));
  await expect(card(page, 'Refined Diamond').getByLabel('Quantity of')).toHaveValue('1');
  expect(errors).toEqual([]);
  await app.close();
});

test('accessories, gear and levels come from the profile', async ({}, info) => {
  const { app, page, errors } = await open(info.outputPath('profile'));
  await page.evaluate(() => v7Set('Haste Ring', true)); // Ticked by hand.
  await savePlayer(page);
  await expect(page.locator('#mySync')).toContainText('Apple');

  await page.evaluate(() => v7Go('accessories'));
  const box = (name) => page.locator(`#v7View input[aria-label="${name}"]`);
  // The artifact was made from the talisman and the ring.
  for (const name of ['Titanium Talisman', 'Titanium Ring', 'Titanium Artifact']) {
    await expect(box(name)).toBeChecked();
    await expect(box(name)).toBeDisabled();
  }
  await expect(box('Titanium Relic')).not.toBeChecked();
  await expect(box('Haste Ring')).toBeChecked();
  await expect(box('Haste Ring')).toBeEnabled();

  const got = await page.evaluate(() => ({
    recomb: v7Own("Divan's Drill / Recombobulator 3000"),
    engine: v7Own("Divan's Drill / Amber-Polished Drill Engine"),
    efficiency: v7Own("Divan's Drill / Efficiency X"),
    fortune: v7Own("Divan's Drill / Fortune IV"),
    miner: [2, 3, 4].map((tier) => v7Own(`Eager Miner / Tier ${tier}`)),
    zealuck: v7Own('Zealuck / Tier 1'),
    speed: v7N('Mining Speed'),
    box: v7N('Mossy Box'),
    mining: state.atlas9.progress.MINING,
    mithril: state.atlas9.done.collectionMITHRIL_ORE,
    // The drill was made from the one before it.
    owned: [ownedInGame("Divan's Drill"), ownedInGame('Titanium Drill DR-X655'), ownedInGame('Gemstone Gauntlet')],
  }));
  expect(got).toMatchObject({
    recomb: true, engine: true, efficiency: true, fortune: false, miner: [true, true, false], zealuck: true,
    speed: 30, box: 2, mithril: 1500, owned: [true, true, false],
  });
  expect(got.mining.lv).toBeGreaterThan(0);

  // The profile without anything takes the ticks away again, but not the one made by hand.
  await settings(page);
  await page.getByLabel('Your SkyBlock profile').selectOption('old');
  await expect(box('Titanium Artifact')).not.toBeChecked();
  await expect(box('Haste Ring')).toBeChecked();
  expect(errors).toEqual([]);
  await app.close();
});

test('the player is kept after a restart, also without a connection', async ({}, info) => {
  const profile = info.outputPath('profile');
  let { app, page, errors } = await open(profile);
  await savePlayer(page, 'nobody');
  await expect(page.locator('#mySync')).toContainText('no Minecraft player');
  await page.getByLabel('Your player name').fill('tester');
  await page.locator('#mySync').getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('#mySync')).toContainText('synced just now');
  await app.close();

  down = true;
  ({ app, page, errors } = await open(profile));
  await settings(page);
  await expect(page.locator('#mySync')).toContainText('Tester');
  await expect(page.locator('#mySync')).toContainText('Showing the items from');
  expect(await page.evaluate(() => profileSync.count('ENCHANTED_DIAMOND'))).toBe(360);
  await page.getByRole('button', { name: 'Remove player' }).click();
  await expect(page.getByLabel('Your player name')).toBeVisible();
  expect(await page.evaluate(() => profileSync.count('ENCHANTED_DIAMOND'))).toBe(0);
  expect(errors).toEqual([]);
  await app.close();
});

test('every recipe says how many of its items the player has', async ({}, info) => {
  const { app, page, errors } = await open(info.outputPath('profile'));
  const owned = (root) => root.locator('.owned-count:visible');
  const how = page.locator('#v7View .route9').first();
  const tile = (name) => how.locator('.tile9', { hasText: name });
  member.inventory.sacks_counts.WORM_MEMBRANE = 60;
  member.inventory.sacks_counts.GEMSTONE_MIXTURE = 2;

  // Without a player there is nothing to say.
  await page.evaluate(() => itemLibrary.open('GEMSTONE_CHAMBER'));
  await expect(tile('Worm Membrane')).toBeVisible();
  await expect(owned(page)).toHaveCount(0);

  // The open page fills in once the player is there.
  await savePlayer(page);
  await expect(owned(tile('Worm Membrane'))).toHaveText('You have 60');
  await expect(owned(tile('Worm Membrane'))).not.toHaveClass(/enough/);
  await expect(owned(tile('Gemstone Mixture'))).toHaveText('You have 2');
  await expect(owned(tile('Gemstone Mixture'))).toHaveClass(/enough/);
  await expect(how).toContainText('25,000 × SKYBLOCK COINYou have 1,000');
  await expect(owned(page.locator('#v7View .info-page > .nine').first())).toHaveText('You have 0');

  // And changes with the next sync, without opening the page again.
  member.inventory.sacks_counts.WORM_MEMBRANE = 1100;
  await page.getByRole('button', { name: 'Sync now' }).click();
  await expect(owned(tile('Worm Membrane'))).toHaveText('You have 1,100');
  await expect(owned(tile('Worm Membrane'))).toHaveClass(/enough/);

  // The planner's own recipe, its encyclopedia page and Kat.
  await page.evaluate(() => select('Refined Diamond'));
  await expect(owned(page.locator('#totals'))).toHaveText(['You have 0']);
  await expect(owned(page.locator('#recipeView .line26', { hasText: 'Enchanted Diamond Block' }))).toHaveText('You have 0');
  await page.evaluate(() => v7Detail('Gemstone Chamber'));
  await expect(owned(page.locator('#v7View .line26'))).toHaveText(['You have 1,100', 'You have 2', 'You have 1,000']);
  await expect(page.locator('.e79-card', { hasText: 'Recipe / required materials' }).locator('.v7-row', { hasText: 'Worm Membrane' }).first()).toContainText('You have 1,100');
  member.inventory.sacks_counts.ENCHANTED_RAW_CHICKEN = 7;
  await page.evaluate(() => v7Go('kat'));
  await settings(page);
  await page.getByRole('button', { name: 'Sync now' }).click();
  await expect(page.locator('.kat-item', { hasText: 'Enchanted Raw Chicken' }).first()).toContainText('You have 7');

  // Currencies the profile doesn't count stay without a number.
  expect(await page.evaluate(() => profileSync.owned('SKYBLOCK_BIT', 5).hidden)).toBe(true);
  expect(errors).toEqual([]);
  await app.close();
});

test('the Catacombs page has a bar for the total XP', async ({}, info) => {
  member.dungeons = { dungeon_types: { catacombs: { experience: 2000 } }, player_classes: { mage: { experience: 500 } } };
  const { app, page, errors } = await open(info.outputPath('profile'));
  const total = page.locator('#v7View .panel', { has: page.getByRole('heading', { name: 'Total Catacombs XP' }) });
  const show = async () => {
    await page.locator('#homeNav').click();
    await page.locator('#skills9 [data-skill="CATACOMBS"]').click();
  };
  await show();
  await expect(total).toContainText('Level 0 / 50 · 0%');

  await savePlayer(page);
  await expect(page.locator('#mySync')).toContainText('synced just now');
  await settings(page);
  await show();
  await expect(total.locator('b')).toHaveText(/^2.000 \/ 569.809.640 XP$/);
  await expect(total.locator('progress')).toHaveJSProperty('value', 2000);
  await page.screenshot({ path: info.outputPath('synced.png') });

  // Typing moves the bar, and tracking a class does not change whose XP it shows.
  await page.getByLabel('XP into level').fill('0');
  await expect(total.locator('progress')).toHaveJSProperty('value', 1425);
  await page.getByLabel('Track').selectOption('Mage');
  await expect(total.locator('progress')).toHaveJSProperty('value', 1425);

  // XP keeps counting after level 50.
  member.dungeons.dungeon_types.catacombs.experience = 600_000_000;
  await settings(page);
  await page.getByRole('button', { name: 'Sync now' }).click();
  await expect.poll(() => page.evaluate(() => state.atlas9.progress.Catacombs.lv)).toBe(50);
  await settings(page);
  await show();
  await expect(total).toContainText(/600.000.000 \/ 569.809.640 XP/);
  await expect(total).toContainText(/30.190.360 XP past level 50/);
  expect(errors).toEqual([]);
  await app.close();
});
