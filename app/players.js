// Loads SkyBlock players for src/js/players.js: their profiles, items and networth.
// Profiles come from the same keyless Hypixel proxy that the Stray mod uses (hypixel.odtheking.com), so nobody
// needs an API key. If it can't answer, the planner's own server (see server/) or the user's own key steps in.
// That key stays in this file and on this PC and is only sent to Hypixel.
const { app, ipcMain, net, safeStorage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const TEST_SERVER = process.env.PLANNER_PLAYERS_URL; // Stands in for every host below.
const SERVER = process.env.PLANNER_PLAYER_SERVER ?? ''; // Its address, like https://name.vercel.app. Empty: there is none.
const PRICES = 'https://raw.githubusercontent.com/SkyHelperBot/Prices/main/pricesV2.json';
const PROXY = 'https://hypixel.odtheking.com/get/'; // As in Stray: Hypixel's /v2/skyblock/profiles answer, no key needed.
const PROXY_WAIT = Number(process.env.PLANNER_PROXY_WAIT ?? 15_000); // Between tries while Hypixel limits the proxy.
const PROXY_TRIES = 4;
const FRESH = 2 * 60_000; // Hypixel asks apps to keep answers for a while instead of asking again.

// The page turns these codes into a message.
class PlayerError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

async function request(address, headers = {}) {
  const url = new URL(address);
  const target = TEST_SERVER ? new URL(`${url.host}${url.pathname}${url.search}`, TEST_SERVER) : url;
  try {
    return await net.fetch(target.toString(), { headers, cache: 'no-store', signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new PlayerError('offline');
  }
}

async function json(address) {
  const response = await request(address);
  if (!response.ok) throw new Error(`${address}: HTTP ${response.status}`);
  return response.json();
}

// ---- The API key ----

const keyFile = () => path.join(app.getPath('userData'), 'hypixel-key');
let key;

function readKey() {
  if (key !== undefined) return key;
  try {
    key = safeStorage.decryptString(fs.readFileSync(keyFile()));
  } catch {
    key = null; // None saved, or saved by another Windows user.
  }
  return key;
}

async function saveKey(text) {
  const value = String(text).trim();
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) throw new PlayerError('bad-key');
  await hypixel('/v2/counts', value); // Fails if Hypixel does not know the key.
  key = value;
  // Without encryption the key only lasts until the app closes.
  if (safeStorage.isEncryptionAvailable()) fs.writeFileSync(keyFile(), safeStorage.encryptString(value));
}

function removeKey() {
  key = null;
  fs.rmSync(keyFile(), { force: true });
}

async function hypixel(route, withKey = readKey()) {
  if (!withKey) throw new PlayerError('no-key');
  const response = await request(`https://api.hypixel.net${route}`, { 'API-Key': withKey });
  if (response.status === 403) throw new PlayerError('bad-key');
  if (response.status === 429) throw new PlayerError('busy');
  if (!response.ok) throw new PlayerError('hypixel-down');
  return response.json();
}

async function fromServer(query) {
  const target = new URL(`/api/player?${new URLSearchParams(query)}`, SERVER);
  let response;
  try {
    response = await net.fetch(target.toString(), { cache: 'no-store', signal: AbortSignal.timeout(25_000) });
  } catch {
    throw new PlayerError('server-down');
  }
  if (!response.ok) throw new PlayerError(response.status === 429 ? 'server-busy' : 'server-down');
  return response.json();
}

// The player's profiles from the keyless proxy, null if it can't answer, or 'busy' while Hypixel limits it.
// All its users share one Hypixel key, so the limit is often reached for a moment. Then it tries again.
async function fromProxy(uuid) {
  for (let tries = 1; ; tries++) {
    const answer = await askProxy(uuid);
    if (answer !== 'busy' || tries >= PROXY_TRIES) return answer;
    await new Promise((done) => setTimeout(done, PROXY_WAIT));
  }
}

async function askProxy(uuid) {
  try {
    const response = await request(PROXY + uuid, { 'User-Agent': 'SkyBlock-Planner' });
    if (response.status === 429) return 'busy';
    if (!response.ok) return null;
    const answer = await response.json();
    if (answer?.success === false) return null;
    return { profiles: Array.isArray(answer?.profiles) ? answer.profiles : [] }; // null: no SkyBlock profile.
  } catch {
    return null;
  }
}

const canLoad = () => Boolean(SERVER || readKey());

// The keyless proxy first. If it fails, the server or the own key, when there is one.
async function loadProfiles(uuid) {
  const answer = await fromProxy(uuid);
  if (answer && answer !== 'busy') return answer;
  if (!canLoad()) throw new PlayerError(answer === 'busy' ? 'proxy-busy' : 'proxy-down');
  return load({ uuid }, `/v2/skyblock/profiles?uuid=${uuid}`);
}

// Asks the server, or Hypixel if the server can't answer and there is a key on this PC.
async function load(query, route) {
  if (!SERVER) return hypixel(route);
  try {
    return await fromServer(query);
  } catch (error) {
    if (!readKey()) throw error;
    return hypixel(route);
  }
}

// ---- Networth ----

let library;

// The networth library is only loaded once someone opens a player.
function loadLibrary() {
  if (library) return library;
  // It loads Hypixel's item list with axios. Send that through Electron, which knows the system's proxy.
  require('axios').get = async (url) => ({ data: await json(url) });
  // It also saves that list next to its own code, which is read-only in the app. The list is in use by then.
  const itemsMap = require('skyhelper-networth/constants/itemsMap');
  const { setItems } = itemsMap;
  itemsMap.setItems = (items) => {
    try {
      setItems(items);
    } catch {}
  };
  const manager = require('skyhelper-networth/managers/NetworthManager');
  manager.itemsPromise.catch(() => {}); // Handled in networthReady().
  manager.setItemsInterval(2 ** 31 - 1); // Never again by itself.
  library = {
    manager,
    ProfileNetworthCalculator: require('skyhelper-networth/calculators/ProfileNetworthCalculator'),
    ItemNetworthCalculator: require('skyhelper-networth/calculators/ItemNetworthCalculator'),
    PetNetworthHelper: require('skyhelper-networth/calculators/helpers/PetNetworthHelper'),
    decodeNbtData: require('skyhelper-networth/helper/decode').decodeNbtData,
  };
  return library;
}

let prices = { at: 0 };

// The current prices, or null if they or the item list can't be loaded.
async function networthReady() {
  const { manager } = loadLibrary();
  try {
    await manager.itemsPromise;
  } catch {
    manager.itemsPromise = manager.updateItems(0);
    manager.itemsPromise.catch(() => {});
    return null;
  }
  if (Date.now() - prices.at > 5 * 60_000) {
    try {
      prices = { at: Date.now(), list: await json(PRICES) };
    } catch (error) {
      console.error('No networth prices:', error.message);
    }
  }
  return prices.list || null;
}

async function profileNetworth(member, museum, bank, list) {
  const { ProfileNetworthCalculator } = loadLibrary();
  const result = await new ProfileNetworthCalculator(member, museum, bank).getNetworth({ prices: list });
  return {
    total: result.networth,
    unsoulbound: result.unsoulboundNetworth,
    groups: Object.entries(result.types)
      .filter(([, group]) => group.total > 0)
      .map(([name, group]) => ({
        name,
        total: group.total,
        top: group.items.slice(0, 10).map((item) => ({ name: item.name, count: item.count, price: item.price })),
      }))
      .sort((a, b) => b.total - a.total),
  };
}

async function itemValue(item, list) {
  if (!list) return null;
  try {
    const { ItemNetworthCalculator } = loadLibrary();
    return (await new ItemNetworthCalculator(item).getNetworth({ prices: list }))?.price || null;
  } catch {
    return null; // Not a SkyBlock item, or a new kind the library does not know.
  }
}

// ---- Items ----

function skinOf(value) {
  try {
    const { url } = JSON.parse(Buffer.from(value, 'base64').toString()).textures.SKIN;
    return /\/texture\/([0-9a-f]+)$/.exec(url)?.[1] || null;
  } catch {
    return null;
  }
}

async function readItem(item, list) {
  if (!item?.tag) return null; // An empty slot.
  const extra = item.tag.ExtraAttributes || {};
  let pet;
  try {
    pet = JSON.parse(extra.petInfo);
  } catch {}
  return {
    id: extra.id || null,
    name: item.tag.display?.Name || extra.id || 'Unknown item',
    lore: item.tag.display?.Lore || [],
    count: item.Count || 1,
    skin: skinOf(item.tag.SkullOwner?.Properties?.textures?.[0]?.Value),
    reskinned: Boolean(extra.skin),
    pet: pet && { type: pet.type, tier: pet.tier },
    runes: extra.runes,
    donated: Boolean(extra.donated_museum), // Was in the museum and got taken out again.
    enchantments: extra.id === 'ENCHANTED_BOOK' ? extra.enchantments : undefined,
    // What was applied to the item, for the checklists of the trails.
    applied: {
      recombobulated: extra.rarity_upgrades > 0,
      enchantments: extra.enchantments,
      parts: [extra.drill_part_engine, extra.drill_part_fuel_tank, extra.drill_part_upgrade_module].filter(Boolean).map((part) => part.toUpperCase()),
      polarvoid: extra.polarvoid || 0,
      coated: Boolean(extra.divan_powder_coating),
    },
    value: await itemValue(item, list),
  };
}

// The slots of a container, or null if the player hides it.
async function readContainer(container, list) {
  if (!container?.data) return null;
  const { i: items } = await loadLibrary().decodeNbtData(container.data);
  return items ? Promise.all(items.map((item) => readItem(item, list))) : null;
}

async function readBackpacks(inventory, list) {
  if (!inventory?.backpack_contents) return null;
  const slots = Object.keys(inventory.backpack_contents).sort((a, b) => a - b);
  return Promise.all(slots.map(async (slot) => ({
    slot: Number(slot) + 1,
    icon: (await readContainer(inventory.backpack_icons?.[slot], list))?.[0] || null,
    items: (await readContainer(inventory.backpack_contents[slot], list)) || [],
  })));
}

async function readWardrobe(member, list) {
  const sets = member.loadout?.armor;
  if (!sets) return null;
  const rows = await Promise.all(Object.keys(sets).sort((a, b) => a - b).map(async (slot) => ({
    slot: Number(slot),
    items: await Promise.all(['HELMET', 'CHESTPLATE', 'LEGGINGS', 'BOOTS'].map(
      async (part) => (await readContainer(sets[slot][part], list))?.[0] || null,
    )),
  })));
  return rows.filter(({ items }) => items.some(Boolean));
}

async function readItems(member, list) {
  const { inventory = {} } = member;
  const bags = inventory.bag_contents || {};
  const containers = {
    armor: inventory.inv_armor,
    equipment: inventory.equipment_contents,
    inventory: inventory.inv_contents,
    enderChest: inventory.ender_chest_contents,
    vault: inventory.personal_vault_contents,
    accessories: bags.talisman_bag,
    fishing: bags.fishing_bag,
    potions: bags.potion_bag,
    quiver: bags.quiver,
    sacks: bags.sacks_bag,
  };
  const read = Object.entries(containers).map(async ([name, data]) => [name, await readContainer(data, list)]);
  const items = Object.fromEntries(await Promise.all(read));
  items.armor?.reverse(); // Hypixel starts with the boots.
  items.backpacks = await readBackpacks(inventory, list);
  items.wardrobe = await readWardrobe(member, list);
  return items;
}

async function readPets(member, list) {
  const { PetNetworthHelper } = loadLibrary();
  const pets = (member.pets_data?.pets || []).map(async (pet) => {
    let level = null;
    try {
      level = new PetNetworthHelper(pet).level.level;
    } catch {}
    return {
      type: pet.type,
      tier: pet.tier,
      level,
      xp: pet.exp,
      active: Boolean(pet.active),
      held: pet.heldItem || null,
      candy: pet.candyUsed || 0,
      value: await itemValue({ ...pet }, list),
    };
  });
  return Promise.all(pets);
}

// ---- Players ----

// The HOTM tier of each perk, as in Stray, old ids included.
const HOTM_TIERS = Object.entries({
  1: 'mining_speed',
  2: 'mining_speed_boost precision_mining mining_fortune titanium_insanium pickaxe_toss pickobulus',
  3: 'random_event luck_of_the_cave efficient_miner forge_time quick_forge',
  4: 'daily_effect sky_mall old_school professional mole fortunate gem_lover mining_experience seasoned_mineman front_loaded',
  5: 'daily_grind special_0 core_of_the_mountain daily_powder',
  6: 'anomalous_desire blockhead subterranean_fisher keep_it_cool lonesome_miner great_explorer maniac_miner',
  7: 'mining_speed_2 speedy_mineman powder_buff mining_fortune_2 fortunate_mineman',
  8: 'miners_blessing no_stone_unturned strong_arm steady_hand warm_hearted warm_heart surveyor mineshaft_mayhem',
  9: 'metal_head rags_to_riches eager_adventurer',
  10: 'gemstone_infusion crystalline gifts_from_the_departed gifts_from_above mining_master hungry_for_more dead_mans_chest vanguard_seeker sheer_force',
}).reduce((tiers, [tier, ids]) => {
  for (const id of ids.split(' ')) tiers[id] = Number(tier);
  return tiers;
}, {});

// HOTM XP. Hypixel sometimes leaves it out or at 0 although the player has a tree. Then the tier is estimated,
// as Stray does: the highest perk the player has unlocked, or what their powder says at least.
function hotmProgress(member) {
  const tree = member.skill_tree || {};
  const core = member.mining_core || {};
  const xp = tree.experience?.mining || core.experience || 0;
  if (xp > 0) return { xp };
  let tier = 0;
  for (const [id, nodes] of Object.entries(tree.nodes || {})) {
    if (!/^mining(_\d+)?$/.test(id)) continue;
    for (const [perk, value] of Object.entries(nodes || {})) {
      if (typeof value === 'number' && value > 0 && HOTM_TIERS[perk]) tier = Math.max(tier, HOTM_TIERS[perk]);
    }
  }
  const powder = (name) => core[`powder_${name}`] || 0;
  const spent = (name) => core[`powder_spent_${name}`] || 0;
  if (core.received_free_tier || powder('mithril') || spent('mithril')) tier = Math.max(tier, 1);
  if (spent('mithril') >= 3000 || powder('mithril') >= 12_000) tier = Math.max(tier, 3);
  if (spent('mithril') >= 50_000) tier = Math.max(tier, 5);
  if (powder('glacite') || spent('glacite')) tier = Math.max(tier, 7);
  if (spent('glacite') >= 50_000 || powder('glacite') >= 1_000_000) tier = Math.max(tier, 10);
  return { xp: 0, estimate: tier };
}

// The player's HOTM trees: Hypixel keeps up to five, as mining, mining_2 and so on. Empty ones are left out.
function hotmTrees(tree) {
  const chosen = tree?.selected_skill_tree_slot?.mining ?? 1;
  return Object.entries(tree?.nodes || {})
    .filter(([id]) => /^mining(_\d+)?$/.test(id))
    .map(([id, nodes]) => {
      const slot = id === 'mining' ? 1 : Number(id.split('_')[1]);
      return {
        slot,
        name: tree[id]?.custom_name || null,
        active: slot === chosen,
        // Only the levels: the toggle_ entries say whether a perk is switched on.
        nodes: Object.fromEntries(Object.entries(nodes || {}).filter(([key, value]) => !key.startsWith('toggle_') && typeof value === 'number' && value > 0)),
      };
    })
    .filter(({ nodes }) => Object.keys(nodes).some((key) => key !== 'core_of_the_mountain'))
    .sort((a, b) => a.slot - b.slot);
}

// The co-op's collections: the game adds up what every member collected.
function sharedCollection(members) {
  const sums = {};
  for (const { collection } of Object.values(members)) {
    for (const [id, amount] of Object.entries(collection || {})) sums[id] = (sums[id] || 0) + amount;
  }
  return sums;
}

async function findPlayer(name) {
  const uuid = /^[0-9a-f]{32}$/.test(name) ? name : null;
  if (!uuid && !/^\w{1,16}$/.test(name)) throw new PlayerError('not-found');
  const response = await request(uuid
    ? `https://sessionserver.mojang.com/session/minecraft/profile/${uuid}`
    : `https://api.mojang.com/users/profiles/minecraft/${name}`);
  if ([204, 400, 404].includes(response.status)) throw new PlayerError('not-found');
  if (response.status === 429) throw new PlayerError('mojang-busy');
  if (!response.ok) throw new PlayerError('mojang-down');
  const player = await response.json();
  if (!uuid) return findPlayer(player.id); // This answer has the skin too.
  return { uuid, name: player.name, skin: skinOf(player.properties?.find((item) => item.name === 'textures')?.value) };
}

const cache = new Map();

async function kept(name, load, refresh) {
  const old = cache.get(name);
  if (old && !refresh && Date.now() - old.at < FRESH) return old;
  const entry = { at: Date.now(), value: await load() };
  cache.set(name, entry);
  return entry;
}

const known = new Map(); // Player names in lower case to players, so that opening one again asks Mojang only once.

// name: a Minecraft name or a uuid. profileId: null opens the profile the player last played on.
async function loadPlayer(name, profileId, refresh) {
  const search = String(name).trim().toLowerCase();
  const player = known.get(search) || (await findPlayer(search));
  known.set(search, player);

  const { value: answer, at } = await kept(player.uuid, () => loadProfiles(player.uuid), refresh);
  const profiles = (answer.profiles || []).filter((profile) => profile.members?.[player.uuid]);
  if (!profiles.length) throw new PlayerError('no-profiles');
  const profile = profiles.find((item) => item.profile_id === profileId) || profiles.find((item) => item.selected) || profiles[0];
  const member = profile.members[player.uuid];

  // The museum only adds to the networth and the Museum page, so the rest is shown without it too.
  // The keyless proxy has no museum, so it needs the server or a key.
  let museumError = canLoad() ? null : 'no-key';
  const museum = museumError ? null : await kept(`museum ${player.uuid} ${profile.profile_id}`, () => load(
    { uuid: player.uuid, profile: profile.profile_id },
    `/v2/skyblock/museum?profile=${profile.profile_id}`,
  ), refresh)
    .then(({ value }) => {
      const mine = value.members?.[player.uuid] || null;
      if (!mine?.items) museumError = 'no-museum'; // Nothing donated yet, or hidden by the player.
      return mine;
    }, (error) => {
      museumError = error.code || 'unknown';
      return null;
    });

  const list = await networthReady();
  const bank = profile.banking?.balance ?? null;
  const [networth, items, pets] = await Promise.all([
    list && profileNetworth(member, museum, bank, list).catch((error) => {
      console.error('No networth:', error.message);
      return null;
    }),
    readItems(member, list),
    readPets(member, list),
  ]);

  return {
    ...player,
    at,
    profiles: profiles.map((item) => ({
      id: item.profile_id,
      name: item.cute_name,
      mode: item.game_mode || null,
      selected: Boolean(item.selected),
    })),
    profile: { id: profile.profile_id, name: profile.cute_name, members: Object.keys(profile.members).length },
    bank,
    networth,
    museum: museum?.items ? Object.keys(museum.items) : null, // The ids of the donated items and sets.
    museumError, // Why there is none.
    items,
    pets,
    // Only the parts of Hypixel's answer that the page shows.
    member: {
      leveling: { experience: member.leveling?.experience },
      profile: { first_join: member.profile?.first_join, bank_account: member.profile?.bank_account },
      currencies: member.currencies,
      experience: member.player_data?.experience,
      farmingCap: member.jacobs_contest?.perks?.farming_level_cap,
      tamingCap: member.pets_data?.pet_care?.pet_types_sacrificed?.length,
      slayers: member.slayer?.slayer_bosses,
      dungeons: member.dungeons && {
        types: member.dungeons.dungeon_types,
        classes: member.dungeons.player_classes,
        selected: member.dungeons.selected_dungeon_class,
        secrets: member.dungeons.secrets,
      },
      trees: member.skill_tree?.experience || { mining: member.mining_core?.experience },
      mining: member.mining_core,
      hotm: hotmTrees(member.skill_tree),
      hotmProgress: hotmProgress(member),
      fairySouls: member.fairy_soul?.total_collected,
      magicalPower: member.accessory_bag_storage?.highest_magical_power,
      power: member.accessory_bag_storage?.selected_power,
      deaths: member.player_data?.death_count,
      minions: member.player_data?.crafted_generators?.length,
      stats: member.player_stats && {
        kills: member.player_stats.kills,
        highestCrit: member.player_stats.highest_critical_damage,
        fished: member.player_stats.items_fished?.total,
        seaCreatures: member.player_stats.sea_creature_kills,
      },
      collection: member.collection,
      sharedCollection: member.collection && sharedCollection(profile.members),
      sacks: member.inventory?.sacks_counts,
      attributes: member.attributes?.stacks,
      perks: member.player_data?.perks,
    },
  };
}

// ---- The connection to the page ----

const answer = (work) => async (event, ...args) => {
  try {
    return { ok: true, value: await work(...args) };
  } catch (error) {
    if (!(error instanceof PlayerError)) console.error('Player inspector:', error);
    return { ok: false, code: error instanceof PlayerError ? error.code : 'unknown' };
  }
};

module.exports = function startPlayers() {
  ipcMain.handle('player-load', answer(loadPlayer));
  ipcMain.handle('player-has-key', answer(() => ({ saved: Boolean(readKey()), needed: false })));
  ipcMain.handle('player-save-key', answer(saveKey));
  ipcMain.handle('player-remove-key', answer(removeKey));
};
