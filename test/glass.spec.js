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
  await page.waitForLoadState('load');
  return { app, page };
}

const theme = (page) => page.evaluate(() => document.documentElement.dataset.mpTheme || 'ember');

// Choosing or leaving Glass replaces the window.
async function choose(app, page, name) {
  if (!(await page.locator('#themes').isVisible())) await page.locator('#settings summary').click();
  const gone = page.waitForEvent('close');
  // The old window can be gone before Playwright finishes the click.
  const [next] = await Promise.all([app.waitForEvent('window'), page.locator(`[data-theme=${name}]`).click().catch(() => {})]);
  await next.waitForLoadState('load');
  await gone;
  return next;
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

  page = await choose(app, page, 'glass');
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

  page = await choose(app, page, 'burgundy');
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
  page = await choose(app, page, 'glass');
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
  test.skip(process.platform !== 'win32', 'Needs a desktop that blends windows');
  let { app, page } = await open(info.outputPath('profile'));
  await page.evaluate(() => { state.notifications = { on: false }; save(); });
  page = await choose(app, page, 'glass');
  const window = await app.browserWindow(page);
  await app.evaluate(async ({ BrowserWindow, screen }) => {
    const wall = new BrowserWindow({ ...screen.getPrimaryDisplay().bounds, frame: false, focusable: false, show: false });
    await wall.loadURL('data:text/html,<body style="margin:0;background:linear-gradient(120deg,%2300ff00 50%25,%2300c800 50%25)">');
    wall.showInactive();
  });
  await window.evaluate((win) => { win.setBounds({ x: 40, y: 40, width: 900, height: 640 }); win.moveTop(); });

  // How much of the green arrives in an empty spot of the page, from what is really on the screen.
  const green = () => app.evaluate(async ({ desktopCapturer, screen }) => {
    const { bounds, scaleFactor } = screen.getPrimaryDisplay();
    const size = { width: Math.round(bounds.width * scaleFactor), height: Math.round(bounds.height * scaleFactor) };
    const [source] = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
    const spot = { x: Math.round(300 * scaleFactor), y: Math.round(112 * scaleFactor), width: 1, height: 1 };
    return source.thumbnail.crop(spot).toBitmap()[1];
  });
  await setOpacity(page, 5);
  await expect.poll(green).toBeGreaterThan(170);
  await page.screenshot({ path: info.outputPath('page.png') });
  await setOpacity(page, 100);
  await expect.poll(green).toBeLessThan(60);

  // Windows doesn't do these by itself for a see-through window.
  await page.locator('#windowMaximize').click();
  await expect(page.locator('#windowMaximize')).toHaveAttribute('title', 'Restore');
  const [full, area] = [await window.evaluate((win) => win.getBounds()), await app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea)];
  expect(full).toEqual(area);
  await page.locator('#windowMaximize').click();
  await expect(page.locator('#windowMaximize')).toHaveAttribute('title', 'Maximize');
  expect(await window.evaluate((win) => [win.getBounds().width, win.isResizable()])).toEqual([900, true]);
  await page.locator('#windowMinimize').click();
  await expect.poll(() => window.evaluate((win) => win.isMinimized())).toBe(true);
  await app.close();
});
