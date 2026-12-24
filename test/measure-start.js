// Temporary: how long the Rust app and the two Electron versions take to start, on the same machine and in turns.
const { execSync } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { launch } = require('./app.js');
const apps = Object.entries({ rust: process.env.PLANNER_EXE, published: process.env.OLD_EXE, fixed: process.env.FIXED_EXE })
  .map(([name, exe]) => ({ name, exe, dir: fs.mkdtempSync(path.join(os.tmpdir(), 'start-')), runs: [] }));
const ps = (command) => execSync(`powershell -NoProfile -Command "${command}"`).toString().trim();
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
(async () => {
  for (let round = 0; round < 8; round++) {
    for (const one of apps) {
      const from = Date.now();
      const app = await launch(one.dir, {}, one.exe);
      const page = await app.firstWindow();
      await page.waitForFunction(() => performance.getEntriesByType('navigation')[0]?.loadEventEnd > 0);
      const [origin, html, scripts, load] = await page.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0];
        return [performance.timeOrigin, nav.responseEnd, Math.max(...performance.getEntriesByType('resource').map((r) => r.responseEnd)), nav.loadEventEnd];
      });
      one.runs.push([origin - from, html, scripts, load, origin + load - from].map(Math.round));
      if (round === 7) {
        const names = one.name === 'rust' ? "'SkyBlock Planner',msedgewebview2" : "'SkyBlock Planner'";
        one.memory = ps(`[int]((Get-Process ${names} | Measure-Object WorkingSet64 -Sum).Sum / 1MB)`);
      }
      await app.close();
    }
  }
  for (const { name, runs, memory } of apps) {
    const later = [0, 1, 2, 3, 4].map((i) => median(runs.slice(1).map((run) => run[i])));
    console.log(`START ${name}: first ${runs[0]} | median ${later} (page begins, html, files, page loaded, total) | ${memory} MB | totals ${runs.map((run) => run[4])}`);
  }
})().catch((error) => {
  console.log(error);
  process.exit(1);
});
