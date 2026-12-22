const { test, expect } = require('@playwright/test');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const UUID = 'a'.repeat(32);
const FRIEND = 'b'.repeat(32);
const PROFILE = '01234567-89ab-cdef-0123-456789abcdef';
const realFetch = global.fetch;
let copies = 0;
let GET, asked, hypixel;

const json = (data, init) => Response.json(data, init);
const ask = (query = '', address = '1.1.1.1') => GET(new Request(`https://server.test/api/player${query}`, { headers: { 'x-real-ip': address } }));

test.beforeEach(async () => {
  process.env.HYPIXEL_KEY = 'secret-key';
  asked = [];
  hypixel = () => json({ success: true });
  global.fetch = async (url, { headers }) => {
    asked.push([url, headers['API-Key']]);
    return hypixel(url);
  };
  // A new copy each time, because it remembers its visitors.
  const file = pathToFileURL(path.join(__dirname, '../server/api/player.mjs'));
  ({ GET } = await import(`${file}?${++copies}`));
});
test.afterEach(() => {
  global.fetch = realFetch;
  delete process.env.HYPIXEL_KEY;
});

test('the server only passes on the player that was asked for', async () => {
  const big = 'x'.repeat(200_000);
  hypixel = () => json({ profiles: [{ profile_id: PROFILE, members: { [UUID]: { big }, [FRIEND]: { private: 1 } } }] });
  const profiles = await ask(`?uuid=${UUID}`);
  expect(await profiles.json()).toEqual({ profiles: [{ profile_id: PROFILE, members: { [UUID]: { big }, [FRIEND]: {} } }] });
  expect(profiles.headers.get('cache-control')).toBe('public, s-maxage=120');
  hypixel = () => json({ members: { [UUID]: { value: 1 }, [FRIEND]: { value: 2 } } });
  expect(await (await ask(`?uuid=${UUID}&profile=${PROFILE}`)).json()).toEqual({ members: { [UUID]: { value: 1 } } });
  expect(asked).toEqual([
    [`https://api.hypixel.net/v2/skyblock/profiles?uuid=${UUID}`, 'secret-key'],
    [`https://api.hypixel.net/v2/skyblock/museum?profile=${PROFILE}`, 'secret-key'],
  ]);
});

test('the server refuses everything else', async () => {
  for (const query of ['?uuid=x', `?uuid=${UUID}&x=1`, `?profile=${PROFILE}`, `?uuid=${UUID}&profile=../counts`, `?uuid=${UUID}&profile=${PROFILE}&x`]) {
    const answer = await ask(query);
    expect(answer.status, query).toBe(400);
    expect(answer.headers.get('cache-control')).toBe('no-store');
  }
  expect(asked).toEqual([]);
});

test('the server limits visitors and respects Hypixel’s limit', async () => {
  hypixel = () => json({ profiles: [] });
  const answers = [];
  for (let i = 0; i < 31; i++) answers.push((await ask(`?uuid=${UUID}`)).status);
  expect(answers.filter((status) => status === 200)).toHaveLength(30);
  expect(answers.at(-1)).toBe(429);
  expect((await ask(`?uuid=${UUID}`, '2.2.2.2')).status).toBe(200);

  hypixel = () => json({}, { status: 429, headers: { 'ratelimit-reset': '100' } });
  expect((await ask(`?uuid=${UUID}`, '2.2.2.2')).status).toBe(429);
  const before = asked.length;
  expect((await ask(`?uuid=${UUID}`, '2.2.2.2')).status).toBe(429);
  expect(asked).toHaveLength(before); // It waits until the limit is over.
});

test('the server says what is wrong without showing the key', async () => {
  const status = async () => (await ask()).text();
  expect(await status()).toBe('The player server works.');
  hypixel = () => json({ cause: 'Invalid API key' }, { status: 403 });
  expect(await status()).toContain('does not accept the key');
  hypixel = () => new Response('<title>Just a moment...</title>', { status: 403, headers: { 'content-type': 'text/html' } });
  expect(await status()).toContain('blocks requests');
  hypixel = () => { throw new Error('secret-key'); };
  expect(await status()).toContain('does not answer');
  expect(await (await ask(`?uuid=${UUID}`)).text()).toBe('{"error":"hypixel-down"}');
  delete process.env.HYPIXEL_KEY;
  expect(await status()).toContain('HYPIXEL_KEY setting is missing');
});
