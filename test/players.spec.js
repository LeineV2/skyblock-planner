const { test, expect, _electron } = require('@playwright/test');
const http = require('node:http');
const path = require('node:path');
const zlib = require('node:zlib');
const nbt = require('prismarine-nbt');

const KEY = '01234567-89ab-cdef-0123-456789abcdef';
const UUID = 'a'.repeat(32);
const FRIEND = 'b'.repeat(32);

// ---- Players as Hypixel describes them ----

const text = (value) => nbt.string(value);
const EMPTY = {};

function item(id, name, { count = 1, lore = [], extra = {} } = {}) {
  return {
    id: nbt.short(1),
    Count: nbt.byte(count),
    Damage: nbt.short(0),
    tag: nbt.comp({
      display: nbt.comp({ Name: text(name), Lore: nbt.list(nbt.string(lore)) }),
      ExtraAttributes: nbt.comp({ id: text(id), ...extra }),
    }),
  };
}

function container(items, size = items.length) {
  const slots = [...items, ...Array(size - items.length).fill(EMPTY)];
  const data = nbt.writeUncompressed({ name: '', ...nbt.comp({ i: nbt.list(nbt.comp(slots)) }) });
  return { type: 0, data: zlib.gzipSync(data).toString('base64') };
}

const hyperion = item('HYPERION', '§dHeroic Hyperion', { lore: ['§7Damage: §c+260', '§d§lMYTHIC DUNGEON SWORD'] });
const pet = (type, extra) => ({ type, tier: 'LEGENDARY', exp: 30_000_000, active: false, heldItem: null, candyUsed: 0, skin: null, ...extra });

const member = {
  leveling: { experience: 25_042 },
  profile: { first_join: 1_600_000_000_000, bank_account: 5_000_000 },
  currencies: { coin_purse: 1_234_567, essence: { WITHER: { current: 1500 } } },
  player_data: { experience: { SKILL_COMBAT: 111_672_425, SKILL_FARMING: 111_672_425, SKILL_MINING: 60 }, death_count: 12 },
  jacobs_contest: { perks: { farming_level_cap: 3 } },
  slayer: { slayer_bosses: { zombie: { xp: 20_500, boss_kills_tier_3: 40 } } },
  dungeons: {
    dungeon_types: { catacombs: { experience: 2000, tier_completions: { 1: 5, total: 5 }, fastest_time_s_plus: { 1: 95_000 } }, master_catacombs: {} },
    player_classes: { mage: { experience: 400 } },
    selected_dungeon_class: 'mage',
    secrets: 321,
  },
  skill_tree: {
    experience: { mining: 12_500 },
    selected_skill_tree_slot: { mining: 2 },
    mining_2: { custom_name: 'Gemstones' },
    nodes: {
      mining: { mining_speed: 50, toggle_mining_speed: true, efficient_miner: 100, core_of_the_mountain: 10 },
      mining_2: { mining_speed: 50, mining_fortune: 40, luck_of_the_cave: 45, miners_blessing: 1, anomalous_desire: 1, core_of_the_mountain: 10 },
      mining_3: { core_of_the_mountain: 10 },
    },
  },
  mining_core: { powder_mithril: 1000, powder_spent_mithril: 4000 },
  accessory_bag_storage: { highest_magical_power: 900, selected_power: 'silky' },
  collection: { WHEAT: 5000 },
  loadout: { armor: { 1: { HELMET: container([item('WARDEN_HELMET', '§6Warden Helmet')]) } } },
  inventory: {
    inv_contents: container([hyperion, item('ENCHANTED_DIAMOND', '§aEnchanted Diamond', { count: 64 })], 36),
    inv_armor: container(['BOOTS', 'LEGGINGS', 'CHESTPLATE', 'HELMET'].map((part) => item(`SUPERIOR_DRAGON_${part}`, `§6Superior ${part}`))),
    ender_chest_contents: container([item('TERMINATOR', '§dTerminator')], 90),
    backpack_contents: { 0: container([item('ASPECT_OF_THE_END', '§9Aspect of the End')], 27), 10: container([], 9) },
    backpack_icons: { 0: container([item('LARGE_BACKPACK', '§5Large Backpack')]) },
  },
  pets_data: { pets: [pet('TIGER', { active: true, heldItem: 'PET_ITEM_TIER_BOOST' }), pet('SNAIL', { tier: 'RARE', exp: 0 })] },
};
const profiles = [
  { profile_id: 'old', cute_name: 'Banana', selected: false, game_mode: 'ironman', members: { [UUID]: { player_data: {}, leveling: { experience: 100 } } } },
  { profile_id: 'main', cute_name: 'Apple', selected: true, banking: { balance: 50_000_000 }, members: { [UUID]: member, [FRIEND]: {} } },
];
// A player who hides everything they can.
const hiddenProfiles = [{ profile_id: 'secret', cute_name: 'Kiwi', selected: true, members: { [FRIEND]: { leveling: { experience: 500 } } } }];

// ---- A server in place of Mojang, Hypixel and the price list ----

let server, url, calls, limited, noPrices, proxyDown, proxyBusy;

test.beforeAll(async () => {
  const names = { tester: UUID, friend: FRIEND, newbie: 'c'.repeat(32) };
  const routes = {
    'api.mojang.com': (route) => {
      const id = names[path.basename(route.pathname)];
      return id ? { id, name: 'x' } : 404;
    },
    'sessionserver.mojang.com': (route) => {
      const id = path.basename(route.pathname);
      return { id, name: id === UUID ? 'Tester' : 'Friend', properties: [] };
    },
    'raw.githubusercontent.com': () => (noPrices ? 500 : { HYPERION: 1_000_000_000, TERMINATOR: 500_000_000, ENCHANTED_DIAMOND: 1000, LEGENDARY_TIGER: 9_000_000, LVL_1_LEGENDARY_TIGER: 9_000_000, LVL_100_LEGENDARY_TIGER: 20_000_000 }),
    // The keyless proxy that Stray uses: Hypixel's answer, without a key.
    'hypixel.odtheking.com': (route) => {
      if (proxyDown) return 502;
      if (proxyBusy > 0) {
        proxyBusy--;
        return 429;
      }
      const uuid = path.basename(route.pathname);
      return { success: true, profiles: uuid === UUID ? profiles : uuid === FRIEND ? hiddenProfiles : null };
    },
    'api.hypixel.net': (route, key) => {
      if (route.pathname.endsWith('/resources/skyblock/items')) return { success: true, items: [{ id: 'HYPERION', name: 'Hyperion', tier: 'LEGENDARY', category: 'SWORD' }] };
      if (key !== KEY) return 403;
      if (limited) return 429;
      if (route.pathname.endsWith('/counts')) return { success: true };
      if (route.pathname.endsWith('/museum')) return { success: true, members: {} };
      return { success: true, profiles: route.searchParams.get('uuid') === UUID ? profiles : hiddenProfiles };
    },
  };
  server = http.createServer((request, response) => {
    const [, host, ...rest] = request.url.split('/');
    calls.push(request.url);
    const answer = routes[host]?.(new URL(rest.join('/'), 'http://x/'), request.headers['api-key']) ?? 404;
    if (typeof answer === 'number') response.writeHead(answer).end('{}');
    else response.end(JSON.stringify(answer));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  url = `http://127.0.0.1:${server.address().port}/`;
});
test.afterAll(() => server.close());
test.beforeEach(() => {
  calls = [];
  limited = noPrices = proxyDown = false;
  proxyBusy = 0;
});

async function open(userData, playerServer = '') {
  const args = [`--user-data-dir=${userData}`];
  if (process.platform === 'linux') args.push('--no-sandbox');
  const env = { ...process.env, PLANNER_UPDATE_URL: 'http://127.0.0.1:9/', PLANNER_PLAYERS_URL: url, PLANNER_PLAYER_SERVER: playerServer, PLANNER_PROXY_WAIT: '50' };
  const app = process.env.PLANNER_EXE
    ? await _electron.launch({ executablePath: process.env.PLANNER_EXE, args, env })
    : await _electron.launch({ args: [path.join(__dirname, '..'), ...args], env });
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.waitForLoadState('load');
  await page.locator('[data-skill="player"]').click();
  return { app, page, errors };
}

async function saveKey(page, key = KEY) {
  await page.getByLabel('Hypixel API key').fill(key);
  await page.getByRole('button', { name: 'Save key' }).click();
}

async function find(page, name) {
  await page.getByLabel('Minecraft name').fill(name);
  await page.getByRole('button', { name: 'Show player' }).click();
}

const tile = (page, name) => page.locator('.player-tiles .panel', { hasText: name }).first();
const level = (page, name) => page.locator('.player-level', { hasText: name }).locator('strong').first();

test('a player shows their stats, networth, bank and items', async ({}, info) => {
  const { app, page, errors } = await open(info.outputPath('profile'));
  // No key is needed: the keyless proxy answers.
  await expect(page.locator('.player-key')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'API key' })).toBeVisible();
  await find(page, 'Tester');
  await expect(page.locator('.player-error')).toHaveCount(0);

  await expect(page.locator('.player-head h2')).toHaveText('Tester');
  await expect(tile(page, 'Bank')).toContainText('50M');
  await expect(tile(page, 'Purse')).toContainText('1.23M');
  await expect(tile(page, 'SkyBlock level')).toContainText('250');
  await expect(tile(page, 'SkyBlock level')).toContainText('42 / 100 XP');
  // Hyperion, Terminator, 64 diamonds, a pet and all coins.
  const total = await tile(page, 'Networth').getAttribute('title');
  expect(Number(total.replace(/\D/g, ''))).toBeGreaterThan(1_556_000_000);

  await expect(level(page, 'Combat')).toHaveText('60');
  await expect(level(page, 'Farming')).toHaveText('53'); // As far as this player may level it.
  await expect(level(page, 'Mining')).toHaveText('1');
  await expect(level(page, 'Revenant Horror')).toHaveText('6');
  await expect(level(page, 'Catacombs')).toHaveText('7');
  await expect(level(page, 'Heart of the Mountain')).toHaveText('3');
  await expect(page.locator('.player-runs tbody tr')).toHaveText(['F151:35 S+']);

  await page.getByRole('button', { name: 'Items', exact: true }).click();
  await expect(page.locator('.player-container', { hasText: 'Armor' }).locator('button').first()).toHaveAttribute('aria-label', 'Superior HELMET');
  const sword = page.locator('button.player-slot[aria-label="Heroic Hyperion"]');
  await sword.hover();
  await expect(page.locator('.player-tip')).toContainText('Damage: +260');
  await expect(page.locator('.player-tip')).toContainText('Value: 1,000,000,000 coins');
  await page.getByRole('button', { name: 'Ender chest' }).click();
  await expect(page.locator('.player-container', { hasText: 'Page' })).toHaveCount(2);
  await expect(page.locator('[aria-label="Terminator"]')).toBeVisible();
  await page.getByRole('button', { name: 'Backpacks' }).click();
  await expect(page.locator('.player-container h3', { hasText: 'Backpack' })).toHaveText(['Backpack 1', 'Backpack 11']);
  await page.getByRole('button', { name: 'Wardrobe' }).click();
  await expect(page.locator('[aria-label="Warden Helmet"]')).toBeVisible();

  await page.getByRole('button', { name: 'Pets', exact: true }).click();
  await expect(page.locator('.player-pet')).toHaveCount(2);
  await expect(page.locator('.player-pet').first()).toContainText('Level 100');

  // An item leads to its own page, and back returns to the player.
  await page.locator('.player-pet').first().click();
  await expect(page.locator('#v7View h1')).toContainText('Tiger');
  await page.locator('#historyBack').click();
  await expect(page.locator('.player-head h2')).toHaveText('Tester');

  // The other profile has no bank and no items.
  await page.getByRole('button', { name: 'Stats', exact: true }).click();
  await page.getByLabel('Profile').selectOption('old');
  await expect(tile(page, 'Bank')).toContainText('Hidden');
  await expect(tile(page, 'SkyBlock level')).toContainText('1');
  expect(calls.filter((call) => call.includes('odtheking')).length).toBe(1); // Both came with one answer.
  expect(calls.filter((call) => call.includes('api.hypixel.net/v2/skyblock/')).length).toBe(0);
  expect(errors).toEqual([]);
  await app.close();
});

test('marked players open with one click, also after a restart', async ({}, info) => {
  const profile = info.outputPath('profile');
  let { app, page, errors } = await open(profile);
  await find(page, 'tester');
  await page.getByRole('button', { name: 'Mark player' }).click();
  await expect(page.locator('.player-mark')).toHaveText(['Tester×']);
  const saved = await page.evaluate(() => Object.values(localStorage).join());
  expect(saved).toContain(UUID);
  expect(saved).not.toContain(KEY); // A backup must not contain the key.
  await app.close();

  ({ app, page, errors } = await open(profile));
  const panel = page.locator('.player-key');
  await expect(page.locator('.player-mark')).toHaveCount(1);
  await expect(panel).toHaveCount(0);
  await page.locator('.player-mark-open').click();
  await expect(page.locator('.player-head h2')).toHaveText('Tester');
  await page.getByRole('button', { name: 'Remove Tester' }).click();
  await expect(page.locator('.player-mark')).toHaveCount(0);
  expect(errors).toEqual([]);
  await app.close();
});

test('hidden data, unknown names and Hypixel’s limit are explained', async ({}, info) => {
  const { app, page, errors } = await open(info.outputPath('profile'));
  noPrices = true;
  await find(page, 'friend');
  await expect(page.locator('.player-head h2')).toHaveText('Friend');
  await expect(tile(page, 'Networth')).toContainText('Prices could not be loaded');
  await expect(tile(page, 'Bank')).toContainText('Hidden');
  await expect(page.locator('.player-columns')).toContainText('Friend hides skills');
  await page.getByRole('button', { name: 'Items', exact: true }).click();
  await expect(page.locator('.player-body')).toContainText('Friend hides their items');

  await find(page, 'nobody_here');
  await expect(page.locator('.player-error')).toContainText('no Minecraft player');
  await find(page, 'no such name');
  await expect(page.locator('.player-error')).toContainText('no Minecraft player');
  await find(page, 'newbie');
  await expect(page.locator('.player-error')).toContainText('no SkyBlock profile');

  // When the proxy fails, the page offers the own key, which then does the work.
  proxyDown = true;
  await find(page, 'tester');
  await expect(page.locator('.player-error')).toContainText('player service does not answer');
  await expect(page.getByLabel('Hypixel API key')).toBeVisible();
  await saveKey(page, KEY.replace('0', '9'));
  await expect(page.locator('.player-key')).toContainText('Hypixel does not know this key');
  await saveKey(page);
  await expect(page.locator('.player-head h2')).toHaveText('Tester');
  await expect(page.locator('.player-error')).toHaveCount(0);
  limited = true;
  await page.getByRole('button', { name: 'Refresh' }).click(); // Past the kept answer.
  await expect(page.locator('.player-error')).toContainText('limit');
  expect(errors).toEqual([]);
  await app.close();
});

test('when the proxy fails, the planner’s own server steps in', async ({}, info) => {
  proxyDown = true;
  let status = 200;
  const queries = [];
  const own = http.createServer((request, response) => {
    const { pathname, searchParams } = new URL(request.url, 'http://x/');
    queries.push(request.url);
    if (status !== 200) return response.writeHead(status).end('{}');
    return response.end(JSON.stringify(pathname === '/api/player' && (searchParams.has('profile') ? { members: {} } : { profiles })));
  });
  await new Promise((done) => own.listen(0, '127.0.0.1', done));
  const { app, page, errors } = await open(info.outputPath('profile'), `http://127.0.0.1:${own.address().port}`);
  await expect(page.getByRole('button', { name: 'API key' })).toBeVisible();
  await expect(page.locator('.player-key')).toHaveCount(0);
  await find(page, 'tester');
  await expect(page.locator('.player-head h2')).toHaveText('Tester');
  await expect(tile(page, 'Bank')).toContainText('50M');
  expect(queries).toEqual([`/api/player?uuid=${UUID}`, `/api/player?uuid=${UUID}&profile=main`]);
  expect(calls.filter((call) => /profiles\?|museum/.test(call))).toEqual([]);

  // When the server fails, the page says so and offers the own key, which then does the work.
  status = 429;
  await find(page, 'friend');
  await expect(page.locator('.player-error')).toContainText('server is busy');
  status = 502;
  await find(page, 'friend');
  await expect(page.locator('.player-error')).toContainText('server does not answer');
  await saveKey(page);
  await expect(page.locator('.player-head h2')).toHaveText('Friend');
  await expect(page.locator('.player-error')).toHaveCount(0);
  expect(errors).toEqual([]);
  await app.close();
  own.close();
});

test('a player’s HOTM tree loads into the HOTM Calculator', async ({}, info) => {
  const { app, page, errors } = await open(info.outputPath('profile'));
  await find(page, 'tester');
  const buttons = page.locator('.player-hotm button');
  await expect(buttons).toHaveText(['Load tree 1 into HOTM Calculator', 'Load Gemstones into HOTM Calculator']); // The empty third is left out.
  await expect(buttons.nth(1)).toHaveClass(/player-main/); // The tree in use.
  await buttons.nth(1).click();
  await expect(page.locator('#hotmView')).toBeVisible();
  await expect(page.locator('#hotmMessage')).toContainText('Loaded Tester’s “Gemstones” into loadout 1. Tester’s “Gemstones” is from a HOTM 3 player with Core of the Mountain 10.');
  await expect(page.locator('#hotmMessage')).toContainText('Not in this calculator: anomalous desire.');
  await expect(page.locator('#hotmLoadoutInfo')).toContainText('from a HOTM 3 player'); // It stays with the loadout.
  const levels = await page.evaluate(() => state.hotmLoadouts[0].levels);
  expect(levels).toEqual({ 'Mining Speed': 50, 'Mining Fortune': 40, 'Luck of the Cave': 45, "Miner's Blessing": 1 });

  // The next tree goes into the next empty loadout, so nothing is overwritten.
  await page.locator('#historyBack').click();
  await page.locator('.player-hotm button').first().click();
  await expect(page.locator('#hotmMessage')).toContainText('into loadout 2.');
  expect(await page.evaluate(() => state.hotmLoadouts[1].levels)).toEqual({ 'Mining Speed': 50, 'Efficient Miner': 100 });
  expect(await page.evaluate(() => Object.keys(state.hotmLoadouts[0].levels).length)).toBe(4);
  expect(errors).toEqual([]);
  await app.close();
});

test('without HOTM XP, the tier is estimated from the perks', async ({}, info) => {
  const xp = member.skill_tree.experience;
  member.skill_tree.experience = { mining: 0 };
  try {
    const { app, page, errors } = await open(info.outputPath('profile'));
    await find(page, 'tester');
    await expect(level(page, 'Heart of the Mountain')).toHaveText('~8'); // Miner's Blessing is on tier 8.
    expect(errors).toEqual([]);
    await app.close();
  } finally {
    member.skill_tree.experience = xp;
  }
});

test('while Hypixel limits the proxy, it tries again, then says so', async ({}, info) => {
  const { app, page, errors } = await open(info.outputPath('profile'));
  proxyBusy = 2; // Limited twice, then it answers.
  await find(page, 'tester');
  await expect(page.locator('.player-head h2')).toHaveText('Tester');
  expect(calls.filter((call) => call.includes('odtheking')).length).toBe(3);

  proxyBusy = 99; // Limited for longer than the tries last.
  await find(page, 'friend');
  await expect(page.locator('.player-error')).toContainText('limit for the player service is reached');
  await expect(page.getByLabel('Hypixel API key')).toBeVisible();
  expect(errors).toEqual([]);
  await app.close();
});
