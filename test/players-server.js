// Players as Hypixel describes them, and a server in place of Mojang, Hypixel and the price list.
const http = require('node:http');
const path = require('node:path');
const zlib = require('node:zlib');
const nbt = require('prismarine-nbt');

const KEY = '01234567-89ab-cdef-0123-456789abcdef';
const UUID = 'a'.repeat(32);
const FRIEND = 'b'.repeat(32);

// ---- Players as Hypixel describes them ----

const text = (value) => nbt.string(value);
const EMPTY = {};

function item(id, name, { count = 1, lore = [], extra = {} } = {}) {
  return {
    id: nbt.short(1),
    Count: nbt.byte(count),
    Damage: nbt.short(0),
    tag: nbt.comp({
      display: nbt.comp({ Name: text(name), Lore: nbt.list(nbt.string(lore)) }),
      ExtraAttributes: nbt.comp({ id: text(id), ...extra }),
    }),
  };
}

function container(items, size = items.length) {
  const slots = [...items, ...Array(size - items.length).fill(EMPTY)];
  const data = nbt.writeUncompressed({ name: '', ...nbt.comp({ i: nbt.list(nbt.comp(slots)) }) });
  return { type: 0, data: zlib.gzipSync(data).toString('base64') };
}

const hyperion = item('HYPERION', '§dHeroic Hyperion', { lore: ['§7Damage: §c+260', '§d§lMYTHIC DUNGEON SWORD'] });
const pet = (type, extra) => ({ type, tier: 'LEGENDARY', exp: 30_000_000, active: false, heldItem: null, candyUsed: 0, skin: null, ...extra });

const member = {
  leveling: { experience: 25_042 },
  profile: { first_join: 1_600_000_000_000, bank_account: 5_000_000 },
  currencies: { coin_purse: 1_234_567, essence: { WITHER: { current: 1500 } } },
  player_data: { experience: { SKILL_COMBAT: 111_672_425, SKILL_FARMING: 111_672_425, SKILL_MINING: 60 }, death_count: 12 },
  jacobs_contest: { perks: { farming_level_cap: 3 } },
  slayer: { slayer_bosses: { zombie: { xp: 20_500, boss_kills_tier_3: 40 } } },
  dungeons: {
    dungeon_types: { catacombs: { experience: 2000, tier_completions: { 1: 5, total: 5 }, fastest_time_s_plus: { 1: 95_000 } }, master_catacombs: {} },
    player_classes: { mage: { experience: 400 } },
    selected_dungeon_class: 'mage',
    secrets: 321,
  },
  skill_tree: {
    experience: { mining: 12_500 },
    selected_skill_tree_slot: { mining: 2 },
    mining_2: { custom_name: 'Gemstones' },
    nodes: {
      mining: { mining_speed: 50, toggle_mining_speed: true, efficient_miner: 100, core_of_the_mountain: 10 },
      mining_2: { mining_speed: 50, mining_fortune: 40, luck_of_the_cave: 45, miners_blessing: 1, anomalous_desire: 1, core_of_the_mountain: 10 },
      mining_3: { core_of_the_mountain: 10 },
    },
  },
  mining_core: { powder_mithril: 1000, powder_spent_mithril: 4000 },
  accessory_bag_storage: { highest_magical_power: 900, selected_power: 'silky' },
  collection: { WHEAT: 5000 },
  loadout: { armor: { 1: { HELMET: container([item('WARDEN_HELMET', '§6Warden Helmet')]) } } },
  inventory: {
    inv_contents: container([hyperion, item('ENCHANTED_DIAMOND', '§aEnchanted Diamond', { count: 64 })], 36),
    inv_armor: container(['BOOTS', 'LEGGINGS', 'CHESTPLATE', 'HELMET'].map((part) => item(`SUPERIOR_DRAGON_${part}`, `§6Superior ${part}`))),
    ender_chest_contents: container([item('TERMINATOR', '§dTerminator')], 90),
    backpack_contents: { 0: container([item('ASPECT_OF_THE_END', '§9Aspect of the End')], 27), 10: container([], 9) },
    backpack_icons: { 0: container([item('LARGE_BACKPACK', '§5Large Backpack')]) },
  },
  pets_data: { pets: [pet('TIGER', { active: true, heldItem: 'PET_ITEM_TIER_BOOST' }), pet('SNAIL', { tier: 'RARE', exp: 0 })] },
};
const profiles = [
  { profile_id: 'old', cute_name: 'Banana', selected: false, game_mode: 'ironman', members: { [UUID]: { player_data: {}, leveling: { experience: 100 } } } },
  { profile_id: 'main', cute_name: 'Apple', selected: true, banking: { balance: 50_000_000 }, members: { [UUID]: member, [FRIEND]: {} } },
];
// A player who hides everything they can.
const hiddenProfiles = [{ profile_id: 'secret', cute_name: 'Kiwi', selected: true, members: { [FRIEND]: { leveling: { experience: 500 } } } }];

// ---- The server ----

// What a test can change: limited, noPrices, proxyDown and proxyBusy. calls lists what the app asked for.
async function startServer() {
  const is = { calls: [], limited: false, noPrices: false, proxyDown: false, proxyBusy: 0 };
  const names = { tester: UUID, friend: FRIEND, newbie: 'c'.repeat(32) };
  const routes = {
    'api.mojang.com': (route) => {
      const id = names[path.basename(route.pathname)];
      return id ? { id, name: 'x' } : 404;
    },
    'sessionserver.mojang.com': (route) => {
      const id = path.basename(route.pathname);
      return { id, name: id === UUID ? 'Tester' : 'Friend', properties: [] };
    },
    'raw.githubusercontent.com': () => (is.noPrices ? 500 : { HYPERION: 1_000_000_000, TERMINATOR: 500_000_000, ENCHANTED_DIAMOND: 1000, LEGENDARY_TIGER: 9_000_000, LVL_1_LEGENDARY_TIGER: 9_000_000, LVL_100_LEGENDARY_TIGER: 20_000_000 }),
    // The keyless proxy that Stray uses: Hypixel's answer, without a key.
    'hypixel.odtheking.com': (route) => {
      if (is.proxyDown) return 502;
      if (is.proxyBusy > 0) {
        is.proxyBusy--;
        return 429;
      }
      const uuid = path.basename(route.pathname);
      return { success: true, profiles: uuid === UUID ? profiles : uuid === FRIEND ? hiddenProfiles : null };
    },
    'api.hypixel.net': (route, key) => {
      if (route.pathname.endsWith('/resources/skyblock/items')) return { success: true, items: [{ id: 'HYPERION', name: 'Hyperion', tier: 'LEGENDARY', category: 'SWORD' }] };
      if (key !== KEY) return 403;
      if (is.limited) return 429;
      if (route.pathname.endsWith('/counts')) return { success: true };
      if (route.pathname.endsWith('/museum')) return { success: true, members: {} };
      return { success: true, profiles: route.searchParams.get('uuid') === UUID ? profiles : hiddenProfiles };
    },
  };
  const server = http.createServer((request, response) => {
    const [, host, ...rest] = request.url.split('/');
    is.calls.push(request.url);
    const answer = routes[host]?.(new URL(rest.join('/'), 'http://x/'), request.headers['api-key']) ?? 404;
    if (typeof answer === 'number') response.writeHead(answer).end('{}');
    else response.end(JSON.stringify(answer));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return { is, url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() };
}

module.exports = { KEY, UUID, member, profiles, startServer };
