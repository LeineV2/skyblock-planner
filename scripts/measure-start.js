// Temporary: how long the installed app takes to start.
const { _electron } = require('@playwright/test');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'start-')), times = [];
  for (let i = 0; i < 10; i++) {
    const from = Date.now();
    const app = await _electron.launch({ executablePath: process.argv[2], args: [`--user-data-dir=${dir}`], env: { ...process.env, PLANNER_UPDATE_URL: 'http://127.0.0.1:9/' } });
    const page = await app.firstWindow();
    await page.waitForLoadState('load');
    times.push(Date.now() - from);
    if (i === 9) console.log('memory MB', await app.evaluate(({ app }) => Math.round(app.getAppMetrics().reduce((sum, m) => sum + m.memory.workingSetSize / 1024, 0))));
    await app.close();
  }
  console.log(`START ${process.argv[3]} first ${times[0]} median ${times.slice(1).sort((a, b) => a - b)[4]} all ${times.join(' ')}`);
})();
