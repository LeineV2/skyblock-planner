// Loads SkyBlock players for the planner, so that its users need no Hypixel API key of their own.
// The key is only in this server's HYPIXEL_KEY setting. See ../README.md.
//
// /api/player?uuid=<player>                    the player's profiles
// /api/player?uuid=<player>&profile=<profile>  the player's museum on that profile
// /                                            says whether the server works

const HYPIXEL = 'https://api.hypixel.net';
const PER_MINUTE = 30; // Requests by one address. Opening a player takes two.
const FRESH = 120; // Seconds that Vercel answers with a kept copy instead of asking Hypixel again.

class Refusal extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

// Both only count what this copy of the server sees. Vercel's firewall can limit all of them together.
let visitors = new Map();
let minute = 0;
let pausedUntil = 0; // Hypixel's limit is used up until then.

function countVisitor(request) {
  const now = Math.floor(Date.now() / 60_000);
  if (now !== minute) {
    minute = now;
    visitors = new Map();
  }
  const address = request.headers.get('x-real-ip') || 'unknown';
  const count = (visitors.get(address) || 0) + 1;
  visitors.set(address, count);
  if (count > PER_MINUTE) throw new Refusal(429, 'too-many-requests');
}

async function hypixel(route) {
  const key = process.env.HYPIXEL_KEY?.trim();
  if (!key) throw new Refusal(503, 'no-key');
  if (Date.now() < pausedUntil) throw new Refusal(429, 'hypixel-limit');
  let response;
  try {
    response = await fetch(HYPIXEL + route, { headers: { 'API-Key': key }, signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new Refusal(502, 'hypixel-down');
  }
  const reset = Number(response.headers.get('ratelimit-reset')) || 60;
  if (response.status === 429 || response.headers.get('ratelimit-remaining') === '0') pausedUntil = Date.now() + reset * 1000;
  if (response.status === 429) throw new Refusal(429, 'hypixel-limit');
  // Hypixel itself always answers with JSON. Anything else comes from the protection in front of it.
  if (!response.headers.get('content-type')?.includes('json')) throw new Refusal(502, response.status === 403 ? 'blocked' : 'hypixel-down');
  if (response.status === 403) throw new Refusal(503, 'bad-key');
  if (!response.ok) throw new Refusal(502, 'hypixel-down');
  return response.json();
}

// Sent in pieces, because Vercel refuses whole answers above 4.5 MB.
function send(data) {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  let sent = 0;
  const body = new ReadableStream({
    pull(controller) {
      if (sent >= bytes.length) return controller.close();
      controller.enqueue(bytes.subarray(sent, (sent += 65_536)));
    },
  });
  return new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, s-maxage=${FRESH}` } });
}

// Only the player that was asked for. The others on a shared profile are left empty.
async function loadProfiles(uuid) {
  const { profiles } = await hypixel(`/v2/skyblock/profiles?uuid=${uuid}`);
  return {
    profiles: (profiles || []).map((profile) => ({
      ...profile,
      members: Object.fromEntries(Object.entries(profile.members || {}).map(([id, member]) => [id, id === uuid ? member : {}])),
    })),
  };
}

async function loadMuseum(uuid, profile) {
  const { members } = await hypixel(`/v2/skyblock/museum?profile=${profile}`);
  return { members: members?.[uuid] ? { [uuid]: members[uuid] } : {} };
}

const STATUS = {
  ok: 'The player server works.',
  'no-key': 'The HYPIXEL_KEY setting is missing. Add it in Vercel, then redeploy.',
  'bad-key': 'Hypixel does not accept the key. It may have expired. Change HYPIXEL_KEY in Vercel, then redeploy.',
  blocked: 'Hypixel blocks requests from this server.',
  'hypixel-limit': 'The limit of the key is used up. Try again in a few minutes.',
  'hypixel-down': 'Hypixel does not answer right now. Try again later.',
};

async function showStatus() {
  const code = await hypixel('/v2/counts').then(() => 'ok', (error) => error.code || 'hypixel-down');
  return new Response(STATUS[code], {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, s-maxage=20' },
  });
}

export async function GET(request) {
  try {
    countVisitor(request);
    const query = [...new URL(request.url).searchParams];
    if (!query.length) return await showStatus();
    // Nothing but these exact forms, so that no variation gets past the kept copies.
    const [[first, uuid], [second, profile] = []] = query;
    const valid = first === 'uuid' && /^[0-9a-f]{32}$/.test(uuid)
      && (query.length === 1 || (query.length === 2 && second === 'profile' && /^[0-9a-f-]{32,36}$/.test(profile)));
    if (!valid) throw new Refusal(400, 'bad-request');
    return send(profile ? await loadMuseum(uuid, profile) : await loadProfiles(uuid));
  } catch (error) {
    if (!(error instanceof Refusal)) console.error(error);
    const { status = 500, code = 'unknown' } = error instanceof Refusal ? error : {};
    return Response.json({ error: code }, { status, headers: { 'Cache-Control': 'no-store' } });
  }
}
