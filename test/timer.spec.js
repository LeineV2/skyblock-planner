const { test, expect } = require('@playwright/test');
const { launch, native, showForm } = require('./app.js');

const TITLE = 'SkyBlock Planner Timer';

async function open(userData) {
  const app = await launch(userData);
  const page = await app.firstWindow();
  await page.waitForLoadState('load');
  // An event pop-up would be another new window.
  await page.evaluate(() => { state.notifications = { on: false }; save(); });
  return { app, page };
}

async function openTimer(app, page) {
  const [timer] = await Promise.all([app.waitForEvent('window'), page.locator('#timerButton').click()]);
  await timer.waitForLoadState('load');
  await expect(page.locator('#timerButton')).toHaveAttribute('aria-pressed', 'true');
  return timer;
}

const time = (timer) => timer.locator('.time').evaluate((box) => box.textContent.replace(/\s/g, ''));
const seconds = async (timer) => (await time(timer)).split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
async function scroll(timer, unit, amount) {
  await timer.locator(`[data-unit="${unit}"]`).hover();
  await timer.mouse.wheel(0, amount);
}

test('scrolling changes the time, before and while the timer runs', async ({}, info) => {
  const { app, page } = await open(info.outputPath('profile'));
  let timer = await openTimer(app, page);
  expect(await time(timer)).toBe('0:05:00');

  await scroll(timer, 60, -100);
  await expect.poll(() => time(timer)).toBe('0:06:00');
  await scroll(timer, 1, -100);
  await expect.poll(() => time(timer)).toBe('0:06:01');
  await scroll(timer, 3600, -100);
  await expect.poll(() => time(timer)).toBe('1:06:01');
  await scroll(timer, 3600, 100);
  await scroll(timer, 1, 100);
  await expect.poll(() => time(timer)).toBe('0:06:00');
  await timer.locator('#reset').hover();
  await timer.mouse.wheel(0, 100);
  await expect.poll(() => time(timer)).toBe('0:05:00');

  await timer.locator('#toggle').click();
  await expect.poll(() => seconds(timer)).toBeLessThan(300);
  await scroll(timer, 60, -100);
  await expect.poll(() => seconds(timer)).toBeGreaterThan(340);
  await timer.locator('#toggle').click();
  await expect(timer.locator('#toggle')).toHaveText('Resume');
  await timer.locator('#reset').click();
  await expect(timer.locator('#toggle')).toHaveText('Start');
  expect(await time(timer)).toBe('0:05:00');

  // Closing it from the overlay releases the button, and the time is still there next time.
  await scroll(timer, 60, -100);
  await expect.poll(() => time(timer)).toBe('0:06:00');
  // The window can be gone before Playwright finishes the click, so only its closing counts.
  await Promise.all([timer.waitForEvent('close'), timer.locator('#close').click().catch(() => {})]);
  await expect(page.locator('#timerButton')).toHaveAttribute('aria-pressed', 'false');
  timer = await openTimer(app, page);
  expect(await time(timer)).toBe('0:06:00');
  await app.close();
});

test('the overlay stays on top, rings at zero and closes with the planner', async ({}, info) => {
  const { app, page } = await open(info.outputPath('profile'));
  const timer = await openTimer(app, page);
  await expect.poll(() => native('window', TITLE)).toMatchObject({ visible: true, onTop: true, focusable: false });
  await expect.poll(() => native('priorities', app.pid)).toEqual(['AboveNormal']);

  await scroll(timer, 60, 500);
  await expect.poll(() => time(timer)).toBe('0:00:00');
  await expect(timer.locator('#toggle')).toBeDisabled();
  await scroll(timer, 1, -200);
  await expect.poll(() => time(timer)).toBe('0:00:02');
  await timer.locator('#toggle').click();
  await expect(timer.locator('#timer')).toHaveClass('done');
  await timer.locator('#toggle').click();
  await expect(timer.locator('#timer')).not.toHaveClass('done');
  expect(await time(timer)).toBe('0:00:02');

  const quit = app.waitForEvent('close');
  await page.evaluate(() => plannerWindow.close()).catch(() => {});
  await quit;
});

test('every second shows while another fullscreen window is focused', async ({}, info) => {
  const { app, page } = await open(info.outputPath('profile'));
  const timer = await openTimer(app, page);
  await timer.locator('#toggle').click();
  const game = await showForm({ focus: true });
  // Counts what gets drawn, not only what the timer calculates.
  const drawn = await timer.evaluate(() => new Promise((done) => {
    const seen = [];
    const end = performance.now() + 6500;
    requestAnimationFrame(function frame() {
      const second = Number(document.querySelector('[data-unit="1"]').textContent);
      if (seen.at(-1) !== second) seen.push(second);
      if (performance.now() < end) requestAnimationFrame(frame);
      else done(seen);
    });
  }));
  expect(drawn.length).toBeGreaterThanOrEqual(6);
  drawn.slice(1).forEach((second, i) => expect((drawn[i] - second + 60) % 60).toBe(1));
  game.kill();
  await app.close();
});
