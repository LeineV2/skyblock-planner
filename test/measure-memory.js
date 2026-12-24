// Temporary: how much memory every process of the app uses, with different settings.
const { execSync } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { launch } = require('./app.js');
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const apps = { released: process.env.OLD_EXE, new: undefined };
fs.writeFileSync('mem.ps1', `
$all = Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe' OR Name='SkyBlock Planner.exe'"
$perf = @{}; Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | ForEach-Object { $perf[[int]$_.IDProcess] = $_ }
@($all | ForEach-Object { $p = $perf[[int]$_.ProcessId]; [pscustomobject]@{ kind = $(if ($_.CommandLine -match '--type=([a-z-]+)') { $matches[1] + $(if ($_.CommandLine -match '--utility-sub-type=(\\w+)') { ':' + $matches[1] }) } elseif ($_.Name -like 'msedge*') { 'browser' } else { 'app' }); private = [int]($p.WorkingSetPrivate / 1MB); total = [int]($p.WorkingSet / 1MB); commit = [int]($p.PrivateBytes / 1MB) } }) | ConvertTo-Json -Compress`);
const memory = () => {
  const list = [].concat(JSON.parse(execSync('powershell -NoProfile -ExecutionPolicy Bypass -File mem.ps1').toString()));
  const sum = (key) => list.reduce((all, one) => all + one[key], 0);
  return `private ${sum('private')} working ${sum('total')} commit ${sum('commit')} | ${list.map((one) => `${one.kind} ${one.private}`).join(', ')}`;
};
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
(async () => {
  const dirs = {}, times = { released: [], new: [] };
  for (let round = 0; round < 9; round++) for (const [name, exe] of Object.entries(apps)) {
    dirs[name] ??= fs.mkdtempSync(path.join(os.tmpdir(), 'mem-'));
    const from = Date.now();
    const app = await launch(dirs[name], {}, exe);
    const page = await app.firstWindow();
    await page.waitForFunction(() => performance.getEntriesByType('navigation')[0]?.loadEventEnd > 0);
    times[name].push(Math.round(await page.evaluate(() => performance.timeOrigin + performance.getEntriesByType('navigation')[0].loadEventEnd) - from));
    if (round === 8) {
      await wait(6000);
      console.log(`MEM ${name} start: ${memory()}`);
      for (const text of ['Kat pet care', 'Museum', 'Item library', 'Overview']) {
        const before = Date.now();
        await page.locator('aside button', { hasText: text }).first().click();
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
        console.log(`MEM ${name} ${text} took ${Date.now() - before} ms`);
        await wait(700);
      }
      console.log(`MEM ${name} used: ${memory()}`);
      await page.evaluate(() => window.plannerWindow.minimize());
      await wait(5000);
      console.log(`MEM ${name} minimized: ${memory()}`);
      await wait(60000);
      console.log(`MEM ${name} minimized for a minute: ${memory()}`);
    }
    await app.close();
  }
  for (const name in times) console.log(`MEM ${name} starts in ${median(times[name].slice(1))} ms: ${times[name]}`);
})().catch((error) => { console.log(error); process.exit(1); });
