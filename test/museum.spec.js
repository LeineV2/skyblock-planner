const { test, expect, _electron } = require('@playwright/test');
const http = require('node:http');
const path = require('node:path');
const zlib = require('node:zlib');
const nbt = require('prismarine-nbt');

const UUID = 'd'.repeat(32);
const KEY = '12345678-1234-1234-1234-123456789abc';

const item = (id, extra = {}) => ({
  id: nbt.short(1),
  Count: nbt.byte(1),
  Damage: nbt.short(0),
  tag: nbt.comp({ display: nbt.comp({ Name: nbt.string(id) }), ExtraAttributes: nbt.comp({ id: nbt.string(id), ...extra }) }),
});
function container(...items) {
  const data = nbt.writeUncompressed({ name: '', ...nbt.comp({ i: nbt.list(nbt.comp([...items, {}])) }) });
  return { type: 0, data: zlib.gzipSync(data).toString('base64') };
}

const member = {
  leveling: { experience: 500 },
  player_data: {},
  inventory: { inv_contents: container(item('ROGUE_SWORD'), ...['HELMET', 'CHESTPLATE', 'LEGGINGS', 'BOOTS'].map((part) => item(`YOUNG_DRAGON_${part}`)), item('WISE_DRAGON_BOOTS'),
    // Back from the museum: a sword, a drill that may have been donated as an earlier one, and a piece of two sets.
    ...['ASPECT_OF_THE_JERRY', 'MITHRIL_DRILL_2', 'BLAZE_BELT'].map((id) => item(id, { donated_museum: nbt.byte(1) }))) },
};

let server, url, museumDown, keyExpired, donated;

test.beforeAll(async () => {
  const profiles = [{ profile_id: 'main', cute_name: 'Apple', selected: true, members: { [UUID]: member } }];
  const routes = {
    'api.mojang.com': () => ({ id: UUID, name: 'Tester' }),
    'sessionserver.mojang.com': () => ({ id: UUID, name: 'Tester', properties: [] }),
    'raw.githubusercontent.com': () => ({}),
    'hypixel.odtheking.com': () => ({ success: true, profiles }),
    'api.hypixel.net': ({ pathname }) => {
      if (pathname.endsWith('/items')) return { success: true, items: [] };
      if (pathname.endsWith('/museum')) return keyExpired ? 403 : museumDown ? 502 : { success: true, members: { [UUID]: { value: 1, items: Object.fromEntries(donated.map((id) => [id, { donated_time: 1, borrowing: id === 'SUPERIOR_DRAGON', items: container() }])), special: [] } } };
      return { success: true };
    },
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
  museumDown = keyExpired = false;
  donated = ['PUMPKIN_DICER_2', 'SUPERIOR_DRAGON', 'STARRED_SHADOW_FURY'];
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

const row = (page, name) => page.locator('.museum-row', { has: page.getByRole('checkbox', { name: `${name} donated`, exact: true }) });
const box = (page, name) => row(page, name).locator('input');
const fact = (page, name) => page.locator('.museum-facts > div', { hasText: name }).locator('strong');

test('the museum lists every donation with its XP and counts progress', async ({}, info) => {
  const { app, page, errors } = await open(info.outputPath('profile'));
  await page.locator('[data-skill="museum"]').click();
  await expect(page.locator('.museum-row')).toHaveCount(647);
  await expect(page.locator('.museum-count')).toHaveText('0 / 647 donated');
  await expect(fact(page, 'SkyBlock XP')).toHaveText('0 / 3,698');
  await expect(page.locator('.museum-next')).toHaveText('100 XP to milestone 1: +1% Bits, +2% bank interest.');
  await expect(row(page, 'Sponge Armor')).toContainText('+5 XP');
  await expect(row(page, "Divan's Armor")).toContainText('+20 XP');
  await expect(row(page, "Divan's Armor").locator('.museum-pieces button')).toHaveCount(4);

  // An upgrade counts for the tiers before it: 4 + 5 + 8.
  await expect(row(page, 'Pumpkin Dicer Mk. III')).toContainText('+17 with earlier tiers');
  await box(page, 'Pumpkin Dicer Mk. III').check();
  await expect(box(page, 'Pumpkin Dicer Mk. I')).toBeChecked();
  await expect(box(page, 'Pumpkin Dicer Mk. I')).toBeDisabled();
  await expect(row(page, 'Pumpkin Dicer Mk. I')).toContainText('Counts through Pumpkin Dicer Mk. III');
  await expect(fact(page, 'SkyBlock XP')).toHaveText('17 / 3,698');
  await expect(fact(page, 'SkyBlock levels')).toHaveText('0.17 / 36.98');
  await expect(page.locator('.museum-count')).toHaveText('3 / 647 donated');

  await page.locator('.museum-category', { hasText: 'Farming' }).click();
  await expect(page.locator('.museum-row')).toHaveCount(102);
  await page.getByText('Not donated yet').click();
  await expect(page.locator('.museum-row')).toHaveCount(99);
  await expect(page.locator('.museum-shown')).toHaveText('99 entries · 427 XP left in this list');
  await page.locator('.museum-category', { hasText: 'All' }).click();
  await page.getByLabel('Order').selectOption('xp');
  const xp = await page.locator('.museum-xp strong').allTextContents();
  const numbers = xp.map((text) => Number(text.match(/\d+/)[0]));
  expect(numbers).toEqual([...numbers].sort((a, b) => b - a));

  // Ticks are kept, and can be taken back.
  await page.reload();
  await page.locator('[data-skill="museum"]').click();
  await expect(page.locator('.museum-count')).toHaveText('3 / 647 donated');
  await box(page, 'Pumpkin Dicer Mk. III').uncheck();
  await expect(page.locator('.museum-count')).toHaveText('0 / 647 donated');
  await row(page, 'Rogue Sword').locator('.museum-item').click();
  await expect(page.locator('#v7View h1')).toHaveText('Rogue Sword');
  expect(errors).toEqual([]);
  await app.close();
});

test('the XP from the game sets the total, and a whole list can be ticked', async ({}, info) => {
  const { app, page, errors } = await open(info.outputPath('profile'));
  await page.locator('[data-skill="museum"]').click();
  const field = page.getByLabel('Museum XP in the game');
  await field.fill('9999');
  await field.press('Enter');
  await field.blur();
  await expect(fact(page, 'SkyBlock XP')).toHaveText('0 / 3,698');
  await field.fill('2.561');
  await field.blur();
  await expect(field).toHaveValue('2,561');
  await expect(fact(page, 'SkyBlock XP')).toHaveText('2,561 / 3,698');
  await expect(fact(page, 'SkyBlock levels')).toHaveText('25.61 / 36.98');
  await expect(fact(page, 'Milestone')).toHaveText('25 / 40');
  await expect(page.locator('.museum-next')).toContainText('39 XP to milestone 26');
  await expect(page.locator('.museum-count')).toHaveText('0 / 647 ticked');

  await box(page, 'Rogue Sword').check();
  await page.locator('.museum-category', { hasText: 'Hunting' }).click();
  await page.getByRole('button', { name: 'Tick all shown' }).click();
  await expect(page.locator('.museum-count')).toHaveText('26 / 647 ticked');
  await expect(page.locator('.museum-game')).toContainText('Your ticks add up to 109 XP, so 2,452 XP of donations are not ticked yet.');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.museum-count')).toHaveText('1 / 647 ticked');

  await page.reload();
  await page.locator('[data-skill="museum"]').click();
  await expect(fact(page, 'SkyBlock XP')).toHaveText('2,561 / 3,698');
  await field.fill('');
  await field.blur();
  await expect(fact(page, 'SkyBlock XP')).toHaveText('1 / 3,698');
  expect(errors).toEqual([]);
  await app.close();
});

test('the museum syncs with the player saved in the settings', async ({}, info) => {
  const { app, page, errors } = await open(info.outputPath('profile'));
  const panel = page.locator('.museum-player');
  const count = page.locator('.museum-count');
  await page.locator('[data-skill="museum"]').click();
  await expect(panel).toContainText('No player saved');
  await expect(page.getByText('Ready to donate', { exact: true })).toBeHidden();
  await panel.getByRole('button', { name: 'Open settings' }).click();
  await page.keyboard.type('tester');
  await page.keyboard.press('Enter');

  // Without a key only the marked items are known.
  await expect(panel).toContainText('Apple · synced just now');
  await expect(panel).toContainText('only shows a museum to apps with an API key');
  await expect(count).toHaveText('2 / 647 donated');
  await expect(box(page, 'Aspect of the Jerry')).toBeChecked();
  await expect(box(page, 'Mithril Drill SX-R226')).toBeChecked();
  await expect(box(page, 'Mithril Drill SX-R326')).not.toBeChecked();
  await expect(row(page, 'Mithril Drill SX-R326')).toContainText('tick it if it was this one');
  await expect(box(page, 'Blaze Armor')).not.toBeChecked();
  await expect(row(page, 'Rogue Sword')).toContainText('ready to donate');
  await page.keyboard.press('Escape');
  await page.getByText('Ready to donate', { exact: true }).click();
  await expect(page.locator('.museum-row .museum-item strong')).toHaveText(['Rogue Sword', 'Young Dragon Armor']);
  await page.getByText('Ready to donate', { exact: true }).click();
  // A mark can be taken back.
  await box(page, 'Aspect of the Jerry').uncheck();
  await expect(count).toHaveText('1 / 647 donated');

  // With a key the museum counts too. What was taken out of it is still registered.
  await panel.getByRole('button', { name: 'Add API key' }).click();
  await panel.getByLabel('Hypixel API key').fill(KEY);
  await panel.getByRole('button', { name: 'Save key' }).click();
  await expect(panel).toContainText('3 donated items and sets are ticked from Apple’s museum. 2 more were found on items you took out again.');
  await expect(panel.getByRole('button', { name: 'Add API key' })).toBeHidden();
  await expect(panel.locator('.player-key')).toHaveCount(0);
  for (const name of ['Pumpkin Dicer Mk. II', 'Pumpkin Dicer Mk. I', 'Superior Dragon Armor', 'Shadow Fury']) {
    await expect(box(page, name)).toBeChecked();
    await expect(box(page, name)).toBeDisabled();
  }
  await expect(box(page, 'Pumpkin Dicer Mk. III')).not.toBeChecked();
  await expect(box(page, 'Mithril Drill SX-R226')).toBeChecked();
  await expect(count).toHaveText('5 / 647 donated');
  await box(page, 'Aspect of the Jerry').check();
  await expect(count).toHaveText('6 / 647 donated');

  // The first tier explains the mark on its upgrade, and an item that leaves the museum stays registered.
  donated = ['MITHRIL_DRILL_1', 'PUMPKIN_DICER_2'];
  await panel.getByRole('button', { name: 'Sync now' }).click();
  await expect(panel).toContainText('4 donated items and sets are ticked');
  await expect(row(page, 'Mithril Drill SX-R326')).not.toContainText('tick it if it was this one');
  await expect(box(page, 'Superior Dragon Armor')).toBeChecked();
  await expect(count).toHaveText('6 / 647 donated');

  // It stays when it can't be loaded for once, and an expired key is explained.
  museumDown = true;
  await panel.getByRole('button', { name: 'Sync now' }).click();
  await expect(panel).toContainText('could not be updated just now');
  await expect(count).toHaveText('6 / 647 donated');
  keyExpired = true;
  await panel.getByRole('button', { name: 'Sync now' }).click();
  await expect(panel).toContainText('It may have expired');
  await expect(panel.getByRole('button', { name: 'Add API key' })).toBeVisible();
  await expect(count).toHaveText('6 / 647 donated');
  expect(errors).toEqual([]);
  await app.close();
});
