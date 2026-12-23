const { test, expect, _electron } = require('@playwright/test');
const path = require('node:path');

test('the search bar calculates, copies the result and still searches', async ({}, info) => {
  const args = [`--user-data-dir=${info.outputPath('profile')}`];
  if (process.platform === 'linux') args.push('--no-sandbox');
  const env = { ...process.env, PLANNER_UPDATE_URL: 'http://127.0.0.1:9/' };
  const app = process.env.PLANNER_EXE
    ? await _electron.launch({ executablePath: process.env.PLANNER_EXE, args, env })
    : await _electron.launch({ args: [path.join(__dirname, '..'), ...args], env });
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.waitForLoadState('load');
  const query = page.locator('#v7query');
  const result = page.locator('#v7matches .calc-result strong');

  const sums = {
    '2+3*4': '14',
    '(2+3)*4': '20',
    '10-2-3': '5',
    '-2^2': '-4',
    '2^3^2': '512',
    '0.1+0.2': '0.3',
    '64 x 1.5k': '96,000',
    '1,234,567 + 1': '1,234,568',
    '1,5 * 2': '3',
    '5m - 1.25%': '4,937,500',
    '200 * 5%': '10',
    '=2.5m': '2,500,000',
    '64 *': '64',
    '(2+3': '5',
    '1/0': 'No result',
  };
  for (const [text, answer] of Object.entries(sums)) {
    await query.fill(text);
    await expect(result, text).toHaveText(answer);
  }

  // Everything else is still a search, also item IDs and names with numbers or signs in them.
  for (const text of ['titanium', 'DR-X555', '5 *+ / 3', '1.2.3+1', '100', 'x', '-', '(', '=']) {
    await query.fill(text);
    await expect(result, text).toHaveCount(0);
  }

  // Enter copies the result and keeps it in the box, to go on from there.
  await query.fill('64*1.5k');
  await query.press('Enter');
  await expect(page.locator('.calc-result small')).toContainText('Copied');
  expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe('96000');
  await expect(query).toHaveValue('96000');
  await query.press('End');
  await query.pressSequentially('/2');
  await expect(result).toHaveText('48,000');
  await result.click();
  await expect(query).toHaveValue('48000');
  await expect(query).toBeFocused();
  await expect(page.locator('.calc-result small')).toContainText('Copied');
  await query.press('Escape');
  await expect(query).toHaveValue('');
  await expect(page.locator('#v7matches > *')).toHaveCount(0);

  await query.fill('snail');
  await page.locator('#v7matches button', { hasText: 'Snail Pet' }).click();
  await expect(page.locator('#v7View h1')).toContainText('Snail Pet');
  expect(errors).toEqual([]);

  if (process.env.SHOT) {
    await query.fill('64 * 1.5k + 5m - 1.25%');
    await page.screenshot({ path: process.env.SHOT });
  }
  await app.close();
});
