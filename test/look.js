// Temporary: pictures of the Glass theme on a real Windows desktop.
const { execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { launch, native } = require('./app.js');
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const ps = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'look.ps1')];
const shot = (name) => console.log(execFileSync('powershell', [...ps, 'shot', name], { encoding: 'utf8' }));
const variants = JSON.parse(process.env.VARIANTS);
(async () => {
  const wall = spawn('powershell', [...ps, 'wall'], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((done) => wall.stdout.once('data', done));
  for (const [name, accent] of Object.entries(variants)) {
    try {
      const app = await launch(fs.mkdtempSync(path.join(os.tmpdir(), 'look-')), accent ? { MEASURE_ACCENT: accent } : {});
      const page = await app.firstWindow();
      await page.waitForLoadState('load');
      await page.evaluate(() => { state.notifications = { on: false }; save(); });
      await page.locator('#settings summary').click();
      await page.locator('[data-theme=glass]').click();
      await page.locator('#glassOpacity').fill('15');
      const title = `SkyBlock Planner ${(await page.evaluate(() => plannerUpdates.state())).current}`;
      native('move', title, 40, 40, 900, 640);
      await wait(1500);
      shot(`${name}-menu`);
      await page.locator('#settings summary').click();
      await wait(500);
      shot(name);
      await app.close();
    } catch (error) { console.log(name, error); }
  }
  wall.kill();
  process.exit(0);
})();
