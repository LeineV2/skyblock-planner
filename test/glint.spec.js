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

test('the enchant glint stays inside its crafting slot', async ({}, info) => {
  const { app, page } = await open(info.outputPath('profile'));
  await page.evaluate(() => itemLibrary.open('WOLF_REPELLENT'));
  const slot = page.locator('.slots9 .shine9').last();
  await slot.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500); // the page fades in

  // Everything except the slots: it must look the same at every point of the animation.
  const at = (time, hideSlots) => page.evaluate(([time, hideSlots]) => {
    for (const animation of document.getAnimations()) {
      if (animation.animationName !== 'sheen9') continue;
      animation.pause();
      animation.currentTime = time;
    }
    for (const cover of document.querySelectorAll('.glint-cover')) cover.remove();
    if (!hideSlots) return;
    for (const slot of document.querySelectorAll('.slots9 .shine9')) {
      const { x, y, width, height } = slot.getBoundingClientRect();
      const cover = document.createElement('div');
      cover.className = 'glint-cover';
      cover.style.cssText = `position:fixed;z-index:99999;background:#000;left:${x - 1}px;top:${y - 1}px;width:${width + 2}px;height:${height + 2}px`;
      document.body.append(cover);
    }
  }, [time, hideSlots]);
  const shot = async (time, hideSlots) => { await at(time, hideSlots); return page.screenshot(); };

  expect((await shot(0, false)).equals(await shot(1400, false))).toBe(false); // the glint does move
  const before = await shot(0, true);
  for (const time of [500, 900, 1400, 1900, 2300]) {
    expect((await shot(time, true)).equals(before), `glint outside its slot at ${time} ms`).toBe(true);
  }
  await app.close();
});
