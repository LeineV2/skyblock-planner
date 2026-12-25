const { test, expect } = require('@playwright/test');
const http = require('node:http');
const { launch } = require('./app.js');
const { KEY, UUID, member, profiles, startServer } = require('./players-server.js');

let server, is;

test.beforeAll(async () => {
  server = await startServer();
  is = server.is;
});
test.afterAll(() => server.close());
test.beforeEach(() => Object.assign(is, { calls: [], limited: false, noPrices: false, proxyDown: false, proxyBusy: 0 }));

async function open(userData, playerServer = '') {
  const env = { PLANNER_PLAYERS_URL: server.url, PLANNER_PLAYER_SERVER: playerServer, PLANNER_PROXY_WAIT: '50' };
  const app = await launch(userData, env);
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
  expect(is.calls.filter((call) => call.includes('odtheking')).length).toBe(1); // Both came with one answer.
  expect(is.calls.filter((call) => call.includes('api.hypixel.net/v2/skyblock/')).length).toBe(0);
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
  is.noPrices = true;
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
  is.proxyDown = true;
  await find(page, 'tester');
  await expect(page.locator('.player-error')).toContainText('player service does not answer');
  await expect(page.getByLabel('Hypixel API key')).toBeVisible();
  await saveKey(page, KEY.replace('0', '9'));
  await expect(page.locator('.player-key')).toContainText('Hypixel does not know this key');
  await saveKey(page);
  await expect(page.locator('.player-head h2')).toHaveText('Tester');
  await expect(page.locator('.player-error')).toHaveCount(0);
  is.limited = true;
  await page.getByRole('button', { name: 'Refresh' }).click(); // Past the kept answer.
  await expect(page.locator('.player-error')).toContainText('limit');
  expect(errors).toEqual([]);
  await app.close();
});

test('when the proxy fails, the planner’s own server steps in', async ({}, info) => {
  is.proxyDown = true;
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
  expect(is.calls.filter((call) => /profiles\?|museum/.test(call))).toEqual([]);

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
  is.proxyBusy = 2; // Limited twice, then it answers.
  await find(page, 'tester');
  await expect(page.locator('.player-head h2')).toHaveText('Tester');
  expect(is.calls.filter((call) => call.includes('odtheking')).length).toBe(3);

  is.proxyBusy = 99; // Limited for longer than the tries last.
  await find(page, 'friend');
  await expect(page.locator('.player-error')).toContainText('limit for the player service is reached');
  await expect(page.getByLabel('Hypixel API key')).toBeVisible();
  expect(errors).toEqual([]);
  await app.close();
});
