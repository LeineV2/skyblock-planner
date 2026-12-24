// Temporary: how long the installed app takes to start.
const { execSync } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { launch } = require('./app.js');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'start-')), times = [];
  for (let i = 0; i < 10; i++) {
    const from = Date.now();
    const app = await launch(dir);
    const page = await app.firstWindow();
    await page.waitForLoadState('load');
    times.push(Date.now() - from);
    const load = await page.evaluate(() => performance.timeOrigin + performance.getEntriesByType('navigation')[0].loadEventEnd);
    times[i] = Math.round(load - from);
    if (i === 9) console.log('memory', execSync(`powershell -Command "(Get-Process 'SkyBlock Planner',msedgewebview2 | Measure-Object WorkingSet64 -Sum).Sum / 1MB"`).toString());
    await app.close();
  }
  console.log(`START first ${times[0]} median ${times.slice(1).sort((a, b) => a - b)[4]} all ${times.join(' ')}`);
})().catch((error) => {
  console.log(error);
  console.log(execSync(`powershell -Command "Get-CimInstance Win32_Process | Where-Object Name -match 'SkyBlock|webview' | ForEach-Object CommandLine"`).toString());
  process.exit(1);
});
