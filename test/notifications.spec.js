const { test, expect } = require('@playwright/test');
const { launch, native } = require('./app.js');

async function open(userData) {
  const app = await launch(userData);
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.waitForLoadState('load');
  // The tests decide what is due, not the time they run at.
  await page.evaluate(() => { state.notifications = { ...state.notifications, on: false }; save(); });
  return { app, page, errors };
}

async function openSettings(page) {
  await page.locator('#settings summary').click();
  await page.locator('#notificationsButton').click();
  await expect(page.locator('#v7View h1')).toHaveText('Notifications');
}

const row = (page, name) => page.locator(`[data-event="${name}"]`);
const minute = 60_000;
// SkyBlock day 2 of a year, 4 minutes before a farming contest. Nothing else starts within 5 minutes.
const contest = 1560275700000 + 500 * 372 * 20 * minute + 20 * minute;

test('every event has its own switch, and they are remembered', async ({}, info) => {
  const profile = info.outputPath('profile');
  let { app, page, errors } = await open(profile);
  await openSettings(page);
  await page.locator('[data-setting=on] input').check();
  await expect(row(page, 'Dark Auction').locator('input')).toBeChecked();
  await expect(row(page, 'Mild weather').locator('input')).not.toBeChecked();
  await row(page, 'Dark Auction').locator('input').uncheck();
  await expect(row(page, 'Jacob’s Farming Contest').locator('input')).toBeChecked();
  expect(errors).toEqual([]);
  await app.close();

  ({ app, page, errors } = await open(profile));
  await openSettings(page);
  await expect(row(page, 'Dark Auction').locator('input')).not.toBeChecked();
  await expect(row(page, 'Jacob’s Farming Contest').locator('input')).toBeChecked();
  expect(errors).toEqual([]);
  await app.close();
});

test('only a switched-on event pops up, once, on top of the game', async ({}, info) => {
  const { app, page, errors } = await open(info.outputPath('profile'));
  await page.evaluate(() => {
    const { show } = plannerNotifications;
    window.shown = [];
    plannerNotifications.show = (notes, sound) => {
      window.shown.push(notes);
      return show(notes, sound);
    };
  });
  const calls = () => page.evaluate(() => window.shown);
  await page.clock.setFixedTime(contest - 4 * minute);
  await openSettings(page);
  await page.evaluate(() => {
    state.notifications = { on: true, lead: 5, sound: true, events: { 'Jacob’s Farming Contest': false } };
    render();
  });
  await page.waitForTimeout(11_000); // One check for sure.
  expect(await calls()).toEqual([]);

  const [popup] = await Promise.all([app.waitForEvent('window'), row(page, 'Jacob’s Farming Contest').locator('input').check()]);
  const opened = Date.now();
  const closed = popup.waitForEvent('close', { timeout: 20_000 });
  await expect(popup.locator('.note')).toHaveCount(1);
  await expect(popup.locator('.note strong')).toHaveText('Jacob’s Farming Contest');
  await expect(popup.locator('.note span')).toContainText('In 4 min · ');
  await expect.poll(() => native('window', 'SkyBlock Planner Notifications')).toMatchObject({ visible: true, onTop: true, focusable: false });

  // It goes away by itself and does not come back for the same contest.
  await closed;
  expect(Date.now() - opened).toBeLessThan(7_000);
  await page.waitForTimeout(11_000);
  expect(await calls()).toHaveLength(1);

  // Two share one window, and × closes only its own.
  const [both] = await Promise.all([
    app.waitForEvent('window'),
    page.evaluate(() => plannerNotifications.show([{ title: 'First', text: '' }, { title: 'Second', text: '' }], false)),
  ]);
  await both.locator('.note button').first().click();
  await expect(both.locator('.note strong')).toHaveText(['Second']);
  expect(errors).toEqual([]);

  // An open pop-up doesn't keep the app running.
  await page.getByText('Show a test notification').click();
  const quit = app.waitForEvent('close');
  await page.evaluate(() => plannerWindow.close()).catch(() => {});
  await quit;
});

test('mayor events need the perk, and the calendar follows the wiki', async ({}, info) => {
  const { app, page } = await open(info.outputPath('profile'));
  const upcoming = (name, now) => page.evaluate(([name, now]) => {
    const [, offsets, period, duration] = v7Schedule.find((event) => event[0] === name);
    return v7Upcoming(name, offsets, period, duration, now).start;
  }, [name, now]);
  // From the countdowns on hypixelskyblock.minecraft.wiki/w/Weather.
  expect(await upcoming('Extreme weather', 1767267300000)).toBe(1767267300000);
  expect(await upcoming('Mild weather', 1767270900000)).toBe(1767270900000);
  expect(await upcoming('Mild weather', 1767270900000 + 30 * minute)).toBe(1767270900000 + 60 * minute);

  await page.clock.setFixedTime(contest);
  await page.evaluate((now) => {
    window.mayorFetch = mayorFetch = async () => {};
    mayorData = { lastUpdated: now, mayor: { name: 'Marina', perks: [{ name: 'Fishing Festival', description: '' }] } };
    v7Go('notifications');
  }, contest);
  await expect(row(page, 'Fishing Festival').locator('.notify-next')).toContainText('In 10 h');
  await expect(row(page, 'Stock Exchange').locator('.notify-next')).toHaveText('Not with the current mayor and minister');
  await app.close();
});
