const { test, expect, _electron } = require('@playwright/test');
const path = require('node:path');

async function open(userData) {
  const args = [`--user-data-dir=${userData}`];
  if (process.platform === 'linux') args.push('--no-sandbox');
  const env = { ...process.env, PLANNER_UPDATE_URL: 'http://127.0.0.1:9/' }; // Nothing there: test this version, not a published one.
  const app = process.env.PLANNER_EXE
    ? await _electron.launch({ executablePath: process.env.PLANNER_EXE, args, env })
    : await _electron.launch({ args: [path.join(__dirname, '..'), ...args], env });
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.waitForLoadState('load');
  return { app, page, errors };
}

const HEADING = 'main > :not(.hidden):not(footer) h1';

test('back and forward move through the opened pages', async ({}, info) => {
  const { app, page, errors } = await open(info.outputPath('profile'));
  const back = page.locator('#historyBack');
  const forward = page.locator('#historyForward');
  const heading = page.locator(HEADING).first();
  await expect(back).toBeDisabled();
  await expect(forward).toBeDisabled();

  // Open one page of every kind.
  const visited = await page.evaluate((selector) => {
    const heading = () => document.querySelector(selector).textContent;
    const steps = [
      () => select('Titanium Drill DR-X555'),
      () => document.querySelector('[data-skill=FARMING]').click(),
      () => document.querySelector('[data-skill=index]').click(),
      () => v7Detail('Scatha Shard'),
      () => v7Detail('Scatha'),
      () => v7Detail('Goblin'),
      () => v7Go('speed'),
      () => document.getElementById('nucleusNav').click(),
      () => document.getElementById('hotmNav').click(),
    ];
    return [heading(), ...steps.map((step) => { step(); return heading(); })];
  }, HEADING);
  expect(new Set(visited).size).toBe(visited.length);

  for (const name of visited.slice(0, -1).reverse()) {
    await back.click();
    await expect(heading).toHaveText(name);
  }
  await expect(back).toBeDisabled();
  for (const name of visited.slice(1)) {
    await forward.click();
    await expect(heading).toHaveText(name);
  }
  await expect(forward).toBeDisabled();

  // The keyboard and mouse shortcuts of a browser.
  await page.keyboard.press('Alt+ArrowLeft');
  await expect(heading).toHaveText(visited.at(-2));
  await page.evaluate(() => document.body.dispatchEvent(new MouseEvent('mouseup', { button: 3, bubbles: true })));
  await expect(heading).toHaveText(visited.at(-3));

  // Opening another page drops the ones that were ahead, and drawing the same page again adds nothing.
  await page.evaluate(() => { v7Go('calendar'); render(); });
  await expect(forward).toBeDisabled();
  await back.click();
  await expect(heading).toHaveText(visited.at(-3));
  expect(errors).toEqual([]);
  await app.close();
});

test('going back returns to the same place on the page', async ({}, info) => {
  const { app, page } = await open(info.outputPath('profile'));
  await page.locator('[data-skill=index]').click();
  await page.evaluate(() => window.scrollTo(0, 400));
  await page.locator('#v7View .tile9').nth(24).click();
  await page.locator('.item-menu button', { hasText: 'Open' }).click();
  await expect(page.locator('#v7View .banner9 .eyebrow')).toHaveText('Item library');
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.locator('#historyBack').click();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
  await app.close();
});
