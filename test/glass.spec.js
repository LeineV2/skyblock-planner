const { test, expect } = require('@playwright/test');
const { launch, native, showForm } = require('./app.js');

async function open(userData) {
  const app = await launch(userData);
  const page = await app.firstWindow();
  await page.waitForLoadState('load');
  return { app, page };
}

const theme = (page) => page.evaluate(() => document.documentElement.dataset.mpTheme || 'ember');

async function choose(page, name) {
  if (!(await page.locator('#themes').isVisible())) await page.locator('#settings summary').click();
  await page.locator(`[data-theme=${name}]`).click();
}

async function setOpacity(page, percent) {
  await page.locator('#glassOpacity').fill(String(percent));
  await expect(page.locator('#glassPercent')).toHaveText(`${percent}%`);
}

test('Glass keeps the opened page, the progress and the timer, and is remembered', async ({}, info) => {
  const profile = info.outputPath('profile');
  let { app, page } = await open(profile);
  await page.evaluate(() => { state.notifications = { on: false }; state.pins = [Object.keys(D)[0]]; save(); select('Titanium Drill DR-X555'); });
  const pins = await page.evaluate(() => state.pins);
  const [timer] = await Promise.all([app.waitForEvent('window'), page.locator('#timerButton').click()]);

  await choose(page, 'glass');
  expect(await theme(page)).toBe('glass');
  await expect(page.locator('#title')).toHaveText('Titanium Drill DR-X555');
  await expect(page.locator('#windowClose')).toBeVisible();
  await expect(page.locator('#glassOpacity')).toBeVisible();
  expect(await page.evaluate(() => state.pins)).toEqual(pins);
  expect(timer.isClosed()).toBe(false);
  await expect(page.locator('#timerButton')).toHaveAttribute('aria-pressed', 'true');
  // Only the part below the top bar scrolls, and going back still returns to the same place.
  await page.evaluate(() => { document.querySelector('main').scrollTop = 300; v7Detail('Scatha'); });
  expect(await page.evaluate(() => document.querySelector('main').scrollTop)).toBe(0);
  await page.locator('#historyBack').click();
  expect(await page.evaluate(() => document.querySelector('main').scrollTop)).toBeGreaterThan(250);
  await page.locator('#settings summary').click();
  await setOpacity(page, 60);
  await Promise.all([timer.waitForEvent('close'), page.locator('#timerButton').click()]);

  const quit = app.waitForEvent('close');
  await page.locator('#windowClose').click().catch(() => {});
  await quit;
  ({ app, page } = await open(profile));
  expect(await theme(page)).toBe('glass');
  await page.locator('#settings summary').click();
  await expect(page.locator('#glassPercent')).toHaveText('60%');

  await choose(page, 'burgundy');
  expect(await theme(page)).toBe('burgundy');
  await expect(page.locator('#windowClose')).toBeHidden();
  await expect(page.locator('#glassOpacity')).toBeHidden();
  await page.locator('[data-theme=ember]').click(); // Between these two, the window stays.
  expect(await theme(page)).toBe('ember');
  await app.close();
});

test('the color wheel tints the glass, also in an open timer, and is remembered', async ({}, info) => {
  const profile = info.outputPath('profile');
  let { app, page } = await open(profile);
  await page.evaluate(() => { state.notifications = { on: false }; save(); });
  await choose(page, 'glass');
  const [timer] = await Promise.all([app.waitForEvent('window'), page.locator('#timerButton').click()]);
  await timer.waitForLoadState('load');
  const accent = (target) => target.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--glass-accent'));
  const standard = await accent(page);
  await page.locator('#settings summary').click();
  const wheel = page.locator('#glassWheel');
  await expect(wheel).toHaveAttribute('aria-valuetext', 'Default color');

  // Dragging to the right edge, and past it, is the full color a quarter around the wheel.
  const box = await wheel.boundingBox();
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(middle.x, middle.y);
  await page.mouse.down();
  await page.mouse.move(middle.x + box.width, middle.y, { steps: 4 });
  await page.mouse.up();
  await expect(wheel).toHaveAttribute('aria-valuetext', 'Hue 90°, strength 100%');
  const chosen = await accent(page);
  expect(chosen).not.toBe(standard);
  await expect.poll(() => accent(timer)).toBe(chosen);
  await wheel.press('ArrowRight');
  await wheel.press('ArrowDown');
  await expect(wheel).toHaveAttribute('aria-valuetext', 'Hue 95°, strength 95%');
  await app.close();

  ({ app, page } = await open(profile));
  await page.locator('#settings summary').click();
  await expect(page.locator('#glassWheel')).toHaveAttribute('aria-valuetext', 'Hue 95°, strength 95%');
  await page.locator('#glassColorReset').click();
  expect(await accent(page)).toBe(standard);
  await app.close();
});

test('the screen behind a Glass window shows through it', async ({}, info) => {
  const { app, page } = await open(info.outputPath('profile'));
  await page.evaluate(() => { state.notifications = { on: false }; save(); });
  await choose(page, 'glass');
  const title = `SkyBlock Planner ${(await page.evaluate(() => plannerUpdates.state())).current}`;
  const wall = await showForm({ focus: false });
  native('move', title, 40, 40, 900, 640);

  // What arrives of the green in an empty spot of the page, from what is really on the screen. How much more green than
  // red there is, because a white window would be just as green.
  const green = () => {
    const [red, green] = native('pixel', 300, 112);
    return green - red;
  };
  await setOpacity(page, 5);
  await expect.poll(green).toBeGreaterThan(130);
  await page.screenshot({ path: info.outputPath('page.png') });
  await setOpacity(page, 100);
  await expect.poll(green).toBeLessThan(30);

  // Windows doesn't do these by itself for a see-through window.
  await page.locator('#windowMaximize').click();
  await expect(page.locator('#windowMaximize')).toHaveAttribute('title', 'Restore');
  // Windows puts the invisible frame of a maximized window off the screen, so what counts is the page.
  const maximized = native('window', title);
  expect(maximized.page).toEqual(maximized.workArea);
  await page.locator('#windowMaximize').click();
  await expect(page.locator('#windowMaximize')).toHaveAttribute('title', 'Maximize');
  expect(native('window', title).bounds[2]).toBe(900);
  await page.locator('#windowMinimize').click();
  await expect.poll(() => native('window', title).minimized).toBe(true);
  wall.kill();
  await app.close();
});
