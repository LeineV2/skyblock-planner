// Temporary: how much memory every process of the app uses, with different settings.
const { execSync } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { launch } = require('./app.js');
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const off = (more = '') => `--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection${more}`;
const rest = '--disable-renderer-backgrounding --disable-backgrounding-occluded-windows --disable-background-timer-throttling --autoplay-policy=no-user-gesture-required';
const base = `${off()} --disable-gpu ${rest}`;
const variants = {
  now: {}, now2: {},
  low: { MEASURE_LOW: '1' },
  gpu: { MEASURE_ARGS: `${off()} ${rest}` },
  js: { MEASURE_ARGS: `${base} --js-flags=--optimize-for-size` },
  lite: { MEASURE_ARGS: `${base} --js-flags=--lite-mode` },
  lowend: { MEASURE_ARGS: `${base} --enable-low-end-device-mode` },
  noise: { MEASURE_ARGS: `${off(',msEdgeSidebarV2,Translate,OptimizationHints,MediaRouter,AutofillServerCommunication,SpareRendererForSitePerProcess')} --disable-gpu ${rest} --disable-extensions --disable-component-update --disable-background-networking --disable-sync --disable-breakpad --no-pings` },
  onegpu: { MEASURE_ARGS: `${base} --in-process-gpu` },
};
fs.writeFileSync('mem.ps1', `
$all = Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe' OR Name='SkyBlock Planner.exe'"
$perf = @{}; Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | ForEach-Object { $perf[[int]$_.IDProcess] = $_ }
@($all | ForEach-Object { $p = $perf[[int]$_.ProcessId]; [pscustomobject]@{ kind = $(if ($_.CommandLine -match '--type=([a-z-]+)') { $matches[1] + $(if ($_.CommandLine -match '--utility-sub-type=(\\w+)') { ':' + $matches[1] }) } elseif ($_.Name -like 'msedge*') { 'browser' } else { 'app' }); private = [int]($p.WorkingSetPrivate / 1MB); total = [int]($p.WorkingSet / 1MB); commit = [int]($p.PrivateBytes / 1MB) } }) | ConvertTo-Json -Compress`);
const memory = () => {
  const list = [].concat(JSON.parse(execSync('powershell -NoProfile -ExecutionPolicy Bypass -File mem.ps1').toString()));
  const sum = (key) => list.reduce((all, one) => all + one[key], 0);
  return `private ${sum('private')} working ${sum('total')} commit ${sum('commit')} | ${list.map((one) => `${one.kind} ${one.private}`).join(', ')}`;
};
(async () => {
  for (const [name, env] of Object.entries(variants)) {
    try {
      const app = await launch(fs.mkdtempSync(path.join(os.tmpdir(), 'mem-')), env);
      const page = await app.firstWindow();
      await page.waitForLoadState('load');
      await wait(6000);
      console.log(`MEM ${name} start: ${memory()}`);
      for (const text of ['Kat pet care', 'Museum', 'Item library', 'Overview']) { await page.locator('aside button', { hasText: text }).first().click(); await wait(700); }
      console.log(`MEM ${name} used: ${memory()}`);
      await page.evaluate(() => window.plannerWindow.minimize());
      await wait(5000);
      console.log(`MEM ${name} minimized: ${memory()}`);
      await app.close();
    } catch (error) { console.log(`MEM ${name} failed: ${error.message.split('\n')[0]}`); execSync('taskkill /F /IM "SkyBlock Planner.exe" & exit 0', { shell: 'cmd.exe' }); }
  }
})();
