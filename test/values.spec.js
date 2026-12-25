const { test, expect } = require('@playwright/test');
const { gzipSync } = require('node:zlib');
const { launch } = require('./app.js');

async function open(userData) {
  const app = await launch(userData);
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.waitForLoadState('load');
  return { app, page, errors };
}

// ---- A small stand-in for Hypixel's API ----

function itemBytes(attributes, count = 1) {
  const text = (value) => {
    const bytes = Buffer.from(value);
    const length = Buffer.alloc(2);
    length.writeUInt16BE(bytes.length);
    return Buffer.concat([length, bytes]);
  };
  const tag = (value) => {
    if (typeof value === 'string') return [8, text(value)];
    if (typeof value === 'number') return [1, Buffer.from([value])];
    if (Array.isArray(value)) return [9, Buffer.concat([Buffer.from([10, 0, 0, 0, value.length]), ...value.map((entry) => tag(entry)[1])])];
    const entries = Object.entries(value).map(([name, entry]) => {
      const [type, body] = tag(entry);
      return Buffer.concat([Buffer.from([type]), text(name), body]);
    });
    return [10, Buffer.concat([...entries, Buffer.from([0])])];
  };
  const root = tag({ i: [{ id: 1, Count: count, tag: { ExtraAttributes: attributes } }] })[1];
  return gzipSync(Buffer.concat([Buffer.from([10, 0, 0]), root])).toString('base64');
}

function hypixel(now) {
  const auction = (uuid, attributes, price, more = {}) => ({
    uuid, bin: true, starting_bid: price, start: now - 1000, last_updated: now - 1000, end: now + 3_600_000,
    item_bytes: itemBytes(attributes, more.count), ...more,
  });
  const pet = (tier) => ({ id: 'PET', petInfo: JSON.stringify({ type: 'SCATHA', tier }) });
  return {
    bazaar: {
      lastUpdated: now,
      products: {
        ENCHANTED_DIAMOND: { sell_summary: [{ pricePerUnit: 1200.5 }, { pricePerUnit: 1100 }], buy_summary: [{ pricePerUnit: 1300.1 }, { pricePerUnit: 1400 }] },
        SHARD_SCATHA: { sell_summary: [], buy_summary: [{ pricePerUnit: 77 }] },
        ENCHANTMENT_SHARPNESS_6: { sell_summary: [{ pricePerUnit: 5 }], buy_summary: [{ pricePerUnit: 6 }] },
      },
    },
    pages: [
      [
        auction('a', { id: 'HYPERION' }, 900_000_000),
        auction('b', { id: 'HYPERION' }, 5, { bin: false }), // a bid is not an insta-buy price
        auction('c', { id: 'HYPERION' }, 7, { end: now - 1 }), // over
        auction('d', pet('LEGENDARY'), 400_000_000),
        auction('broken', { id: 'HYPERION' }, 1, { item_bytes: 'AAAA' }),
      ],
      [
        auction('e', { id: 'HYPERION' }, 1_200_000_000),
        auction('f', pet('RARE'), 30_000_000),
        auction('g', { id: 'INK_SACK:4' }, 640, { count: 64 }),
      ],
    ],
    ended: [
      { auction_id: 'x', price: 850_000_000, timestamp: now - 500, bin: true, item_bytes: itemBytes({ id: 'HYPERION' }) },
      { auction_id: 'y', price: 870_000_000, timestamp: now - 400, bin: true, item_bytes: itemBytes({ id: 'HYPERION' }) },
    ],
  };
}

async function serve(app, api) {
  const requests = [];
  await app.context().route('https://api.hypixel.net/**', (route) => {
    const url = new URL(route.request().url());
    const name = url.pathname.split('/').pop();
    requests.push(name);
    if (api.down) return route.abort();
    const { lastUpdated } = api.bazaar;
    const body = {
      bazaar: api.bazaar,
      auctions: { lastUpdated, totalPages: api.pages.length, auctions: api.pages[Number(url.searchParams.get('page'))] },
      auctions_ended: { lastUpdated, auctions: api.ended },
    }[name];
    return body
      ? route.fulfill({ json: body, headers: { 'access-control-allow-origin': '*' } })
      : route.abort();
  });
  return requests;
}

const card = (page, name) => page.locator('.value-card').filter({ has: page.locator('.value-name span', { hasText: name }) });
const values = (page, name) => card(page, name).locator('.value-row strong').allTextContents();

test('a left click opens an item, a right click offers to open, pin or track it', async ({}, info) => {
  const { app, page, errors } = await open(info.outputPath('profile'));
  await serve(app, hypixel(Date.now()));
  const menu = page.locator('.item-menu');
  const search = page.locator('#v7query');

  await search.fill('hyperion');
  await page.locator('#v7matches [data-library-item=HYPERION]').click({ button: 'right' });
  await expect(menu.locator('button')).toHaveText(['Open', 'Pin item', 'Track value']);
  await menu.getByText('Pin item').click();
  await expect(menu.locator('button').nth(1)).toHaveText('✓ Pinned · unpin');
  await menu.getByText('Track value').click();
  expect(await page.evaluate(() => [state.atlas9.pins, state.values])).toEqual([['HYPERION'], ['HYPERION']]);

  // The search results stay open behind the menu, and after it.
  const results = page.locator('#v7matches');
  await expect(results).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(results).toBeVisible();
  await search.fill('drill');
  await results.locator('.tile9').nth(1).click({ button: 'right' });
  await expect(menu).toBeVisible();
  await results.locator('.tile9').nth(2).click({ button: 'right' });
  await expect(menu).toBeVisible();
  await expect(results).toBeVisible();
  await results.click({ position: { x: 3, y: 3 } });
  await expect(menu).toBeHidden();
  await expect(results).toBeVisible();
  await page.mouse.click(700, 5);
  await expect(results).toBeHidden();

  // A left click on a search result opens the item right away.
  await search.fill('hyperion');
  await page.locator('#v7matches [data-library-item=HYPERION]').click();
  await expect(menu).toBeHidden();
  await expect(page.locator('#v7View h1')).toHaveText('Hyperion');
  await expect(page.locator('.banner9 .track-value')).toHaveText('✓ Value tracked');

  // The planner's own lists: sidebar recipes, the crafting tree and material links.
  await page.locator('#nav .navitem', { hasText: 'Titanium Drill DR-X555' }).dispatchEvent('contextmenu', { button: 2 });
  await menu.getByText('Pin item').click();
  expect(await page.evaluate(() => state.pins)).toContain('Titanium Drill DR-X555');
  await menu.getByText('Open', { exact: true }).click();
  await expect(page.locator('#title')).toHaveText('Titanium Drill DR-X555');
  const label = page.locator('#tree label.label').first();
  const name = await label.getAttribute('data-item-name');
  await label.click({ button: 'right', position: { x: 5, y: 5 } });
  await expect(menu.locator('.eyebrow')).toHaveText(name);
  await page.mouse.click(700, 5);
  await expect(menu).toBeHidden();

  // The menu key works on the focused item, and Enter picks "Open".
  await label.focus();
  await page.keyboard.press('Shift+F10');
  await expect(menu.locator('.eyebrow')).toHaveText(name);
  await page.keyboard.press('Enter');
  await expect(page.locator('#recipeView')).toBeHidden();
  await page.locator('#historyBack').click();

  // The pin next to a name still works directly.
  await label.locator('.pin26').click();
  await expect(menu).toBeHidden();

  // Perks and mobs aren't items, so they have no menu.
  await page.evaluate(() => { v7Go('mobs'); document.body.append(v7Link('Mole')); });
  await page.evaluate(() => document.body.lastChild.dispatchEvent(new MouseEvent('contextmenu', { button: 2, bubbles: true })));
  await expect(menu).toBeHidden();
  await page.evaluate(() => document.body.lastChild.click());
  await expect(page.locator('#v7View h1')).toContainText('Mole');
  expect(errors).toEqual([]);
  await app.close();
});

test('the tracker shows live Bazaar and Auction House prices', async ({}, info) => {
  const profile = info.outputPath('profile');
  const { app, page, errors } = await open(profile);
  const api = hypixel(Date.now());
  const requests = await serve(app, api);

  await page.locator('[data-skill=values]').click();
  await expect(page.locator('.value-grid')).toContainText('No items yet');
  expect(requests).toEqual([]); // Nothing tracked, nothing downloaded.

  await page.evaluate(() => {
    for (const name of ['Enchanted Diamond', 'Hyperion', 'Scatha Shard', 'Scatha Pet — Legendary', 'Lapis Lazuli', 'Enchanted Book (Sharpness VI)']) {
      itemValues.toggle(itemValues.idOf(name));
    }
  });
  await expect(card(page, 'Hyperion')).toContainText('2 sold');
  await expect(card(page, 'Hyperion')).toContainText('2 listed');
  // Insta-sell, sell offer, insta-buy, buy order, lowest and highest listed, lowest and highest sold.
  expect(await values(page, 'Enchanted Diamond')).toEqual(['1,200.5', '1,300.1', '1,300.1', '1,200.5', '—', '—', '—', '—']);
  expect(await values(page, 'Hyperion')).toEqual(['—', '—', '—', '—', '900,000,000', '1,200,000,000', '850,000,000', '870,000,000']);
  expect((await values(page, 'Scatha Shard')).slice(0, 4)).toEqual(['—', '77', '77', '—']);
  expect((await values(page, 'Scatha Pet')).slice(4, 6)).toEqual(['400,000,000', '400,000,000']);
  expect((await values(page, 'Lapis Lazuli')).slice(4, 6)).toEqual(['10', '10']);
  expect((await values(page, 'Sharpness VI')).slice(0, 4)).toEqual(['5', '6', '6', '5']);

  // New prices replace the old ones by themselves, on the next look at Hypixel.
  const next = hypixel(Date.now() + 1000);
  next.bazaar.products.ENCHANTED_DIAMOND.sell_summary[0].pricePerUnit = 1250;
  Object.assign(api, next);
  await expect(card(page, 'Enchanted Diamond')).toContainText('1,250', { timeout: 40_000 });

  // Without a connection the last prices stay, with a note.
  api.down = true;
  await expect(page.locator('.value-status')).toContainText('not reachable', { timeout: 40_000 });
  await expect(card(page, 'Enchanted Diamond')).toContainText('1,250');

  await card(page, 'Hyperion').locator('.value-remove').click();
  await expect(card(page, 'Hyperion')).toHaveCount(0);
  await card(page, 'Enchanted Diamond').locator('.value-name').click({ button: 'right' });
  await expect(page.locator('.item-menu button').nth(2)).toHaveText('✓ Value tracked · stop');
  expect(errors).toEqual([]);
  await app.close();

  const second = await open(profile);
  expect(await second.page.evaluate(() => state.values)).toHaveLength(5);
  await second.app.close();
});

test('sold and newly listed auctions change the prices without reading the whole list again', async ({}, info) => {
  const { app, page, errors } = await open(info.outputPath('profile'));
  const now = Date.now() - 58_000; // so the next version is due soon
  const api = hypixel(now);
  const requests = await serve(app, api);
  await page.evaluate(() => { itemValues.toggle('HYPERION'); v7Go('values'); });
  await expect(card(page, 'Hyperion')).toContainText('900,000,000');

  const next = hypixel(now + 60_000);
  const [first] = next.pages[0];
  next.pages[0] = [{ ...first, uuid: 'new', starting_bid: 880_000_000 }, { ...first, uuid: 'old', starting_bid: 890_000_000, last_updated: now - 5000 }];
  next.ended = [{ auction_id: 'a', price: 900_000_000, timestamp: now, bin: true, item_bytes: first.item_bytes }];
  const before = requests.filter((name) => name === 'auctions').length;
  Object.assign(api, next);
  await expect(card(page, 'Hyperion')).toContainText('880,000,000', { timeout: 40_000 });
  await expect.poll(() => values(page, 'Hyperion')).toEqual(['—', '—', '—', '—', '880,000,000', '1,200,000,000', '850,000,000', '900,000,000']);
  await expect(card(page, 'Hyperion')).toContainText('3 listed'); // new, old and e; a is sold
  expect(requests.filter((name) => name === 'auctions').length).toBe(before + 1);
  expect(errors).toEqual([]);
  await app.close();
});

test('a price alert pops up once when the value is reached, also away from the tracker', async ({}, info) => {
  test.setTimeout(240_000);
  const profile = info.outputPath('profile');
  const { app, page, errors } = await open(profile);
  const api = hypixel(Date.now());
  await serve(app, api);
  await page.evaluate(() => {
    state.notifications = { on: true, sound: false, events: Object.fromEntries([...v7Schedule, ...v7MayorSchedule].map(([name]) => [name, false])) };
    const { show } = plannerNotifications;
    window.shown = [];
    plannerNotifications.show = (notes, sound) => {
      window.shown.push(...notes.map(({ title, text }) => `${title}: ${text}`));
      return show(notes, sound);
    };
    for (const name of ['Enchanted Diamond', 'Hyperion', 'Scatha Shard']) itemValues.toggle(itemValues.idOf(name));
    v7Go('values');
  });
  const shown = () => page.evaluate(() => window.shown);
  const alert = (name) => card(page, name).locator('.value-alert');
  const set = async (name, value) => {
    await alert(name).locator('input').fill(value);
    await alert(name).getByText('Set', { exact: true }).click();
  };
  await expect(card(page, 'Hyperion')).toContainText('2 listed');
  await expect(alert('Hyperion').locator('option')).toHaveText(['Lowest auction']);
  await expect(alert('Enchanted Diamond').locator('option')).toHaveText(['Insta-buy', 'Insta-sell']);

  await set('Hyperion', 'cheap');
  expect(await page.evaluate(() => state.valueAlerts?.HYPERION)).toBeUndefined();
  await set('Hyperion', '890m');
  await expect(alert('Hyperion')).toContainText('lowest auction falls to 890,000,000');
  await alert('Enchanted Diamond').locator('select').selectOption('instaSell');
  await set('Enchanted Diamond', '1.25k');
  await expect(alert('Enchanted Diamond')).toContainText('insta-sell rises to 1,250');
  await set('Scatha Shard', '50');
  await alert('Scatha Shard').getByText('Remove alert').click();
  await expect(alert('Scatha Shard')).toContainText('Get a pop-up');

  // The main switch of the notifications pauses them.
  await page.evaluate(() => { state.notifications.on = false; itemValues.refresh(); });
  await expect(alert('Hyperion')).toContainText('Paused');
  await page.evaluate(() => { state.notifications.on = true; itemValues.refresh(); v7Go('mobs'); });
  expect(await shown()).toEqual([]);

  const next = hypixel(Date.now() + 1000);
  next.bazaar.products.ENCHANTED_DIAMOND.sell_summary[0].pricePerUnit = 1260;
  next.bazaar.products.SHARD_SCATHA.buy_summary[0].pricePerUnit = 40;
  next.pages[0].unshift({ ...next.pages[0][0], uuid: 'new', starting_bid: 880_000_000 });
  const popup = app.waitForEvent('window');
  Object.assign(api, next);
  await expect((await popup).locator('.note').first()).toContainText(' is ');
  await expect.poll(async () => (await shown()).sort(), { timeout: 90_000 })
    .toEqual(['Enchanted Diamond: Insta-sell is 1,260', 'Hyperion: Lowest auction is 880,000,000']);

  // Reached is reached: new prices don't show it again.
  await page.evaluate(() => v7Go('values'));
  await expect(alert('Hyperion')).toContainText('Reached 880,000,000');
  const later = hypixel(Date.now() + 2000);
  later.bazaar.products.ENCHANTED_DIAMOND.sell_summary[0].pricePerUnit = 1270;
  Object.assign(api, later);
  await expect(card(page, 'Enchanted Diamond')).toContainText('1,270', { timeout: 40_000 });
  expect(await shown()).toHaveLength(2);
  await card(page, 'Hyperion').locator('.value-remove').click();
  expect(await page.evaluate(() => Object.keys(state.valueAlerts))).toEqual(['ENCHANTED_DIAMOND']);
  expect(errors).toEqual([]);
  await app.close();
});
