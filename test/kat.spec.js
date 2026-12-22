const { test, expect, _electron } = require('@playwright/test');
const path = require('node:path');

async function open(userData) {
  const args = [`--user-data-dir=${userData}`];
  if (process.platform === 'linux') args.push('--no-sandbox');
  const env = { ...process.env, PLANNER_UPDATE_URL: 'http://127.0.0.1:9/' };
  const app = process.env.PLANNER_EXE
    ? await _electron.launch({ executablePath: process.env.PLANNER_EXE, args, env })
    : await _electron.launch({ args: [path.join(__dirname, '..'), ...args], env });
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.waitForLoadState('load');
  return { app, page, errors };
}

test('Kat page lists upgrade costs, stats at level 1 and 100 and bonus effects', async ({}, info) => {
  const { app, page, errors } = await open(info.outputPath('profile'));
  await page.locator('[data-skill="kat"]').click();
  const pets = page.locator('.kat-pet');
  expect(await pets.count()).toBe(64);

  await page.locator('.kat-filter .search').fill('tiger');
  const tiger = pets.first();
  await expect(tiger).toContainText('14,000,000 coins');
  await expect(tiger).toContainText('1,024 × Enchanted Raw Chicken');
  await expect(tiger).toContainText('12d');
  await tiger.locator('.kat-name').click();
  const legendary = page.locator('.kat-details:visible tbody tr').last();
  await expect(legendary.locator('td').nth(0)).toContainText('Strength+5.1');
  await expect(legendary.locator('td').nth(1)).toContainText('Strength+15');
  await expect(legendary).toContainText('Merciless SwipeGain +0.3% → 30% Ferocity.');
  await expect(legendary.locator('.kat-abilities .kw-red', { hasText: 'Ferocity' }).first()).toBeVisible();

  // Pets Kat can't upgrade are one click away, and every pet can be opened.
  await page.locator('.kat-filter .search').fill('');
  await page.locator('.kat-filter input[type=checkbox]').uncheck();
  await expect(pets).toHaveCount(89);
  await page.locator('.kat-filter button').click();
  await expect(page.locator('.kat-levels')).toHaveCount(89);
  expect(errors).toEqual([]);
  await app.close();
});

test('pet pages show their Kat table and agree with it', async ({}, info) => {
  const { app, page, errors } = await open(info.outputPath('profile'));
  const wrong = await page.evaluate(() => {
    const { items } = GUIDES_DB;
    const wrong = [];
    for (const [pet, { rarities }] of Object.entries(KAT_PETS)) {
      for (const [rarity, { id, kat }] of Object.entries(rarities)) {
        if (!items[id]) wrong.push(`${pet} ${rarity}: no icon`);
        if (!kat) continue;
        const [coins, time, materials] = kat;
        for (const [name] of materials) if (items[itemValues.idOf(name)]?.n !== name) wrong.push(`${pet} ${rarity}: ${name}`);
        const same = (list) => JSON.stringify([...list].sort()) === JSON.stringify([...materials].sort());
        const route = items[id].routes?.find(([type]) => type === 'Kat');
        const used = route?.[2].filter(([item]) => !/;\d$/.test(item)).map(([item, amount]) => [items[item].n, amount]);
        // Megalodon's lower rarities are not in the item library yet.
        if (route && items[id].tier === rarity.toUpperCase() && !(route[1] === coins && route[3] === time && same(used))) wrong.push(`${pet} ${rarity}: library`);
        const recipe = R[`${pet} Pet — ${rarity}`];
        if (recipe && !same(recipe.slice(1).filter(([name]) => name !== 'Coins'))) wrong.push(`${pet} ${rarity}: recipe`);
        if (recipe && coins !== (recipe.find(([name]) => name === 'Coins')?.[1] || 0)) wrong.push(`${pet} ${rarity}: recipe coins`);
      }
    }
    return wrong;
  });
  expect(wrong).toEqual([]);

  await page.evaluate(() => itemLibrary.open('ENDERMAN;4'));
  await expect(page.locator('#v7View .kat-section')).toContainText('Enderman Cortex Rewriter');
  await page.evaluate(() => select('Scatha Pet — Epic'));
  await expect(page.locator('#recipeView .kat-section')).toContainText('Gemstone Mixture');
  await page.evaluate(() => select('Titanium Drill DR-X555'));
  await expect(page.locator('.kat-section')).toHaveCount(0);
  expect(errors).toEqual([]);
  await app.close();
});
