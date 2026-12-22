// Loads SkyBlock players for src/js/players.js: their profiles, items and networth.
// Hypixel wants an API key for this. The planner's own server (see server/) has one. Without that server,
// people use their own key, which stays in this file and on this PC and is only sent to Hypixel.
const { app, ipcMain, net, safeStorage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const TEST_SERVER = process.env.PLANNER_PLAYERS_URL; // Stands in for every host below.
const SERVER = process.env.PLANNER_PLAYER_SERVER ?? ''; // Its address, like https://name.vercel.app. Empty: there is none.
const PRICES = 'https://raw.githubusercontent.com/SkyHelperBot/Prices/main/pricesV2.json';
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
    enchantments: extra.id === 'ENCHANTED_BOOK' ? extra.enchantments : undefined,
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
  if (!SERVER && !readKey()) throw new PlayerError('no-key');
  const search = String(name).trim().toLowerCase();
  const player = known.get(search) || (await findPlayer(search));
  known.set(search, player);

  const { value: answer, at } = await kept(player.uuid, () => load({ uuid: player.uuid }, `/v2/skyblock/profiles?uuid=${player.uuid}`), refresh);
  const profiles = (answer.profiles || []).filter((profile) => profile.members?.[player.uuid]);
  if (!profiles.length) throw new PlayerError('no-profiles');
  const profile = profiles.find((item) => item.profile_id === profileId) || profiles.find((item) => item.selected) || profiles[0];
  const member = profile.members[player.uuid];

  // The museum only adds to the networth, so the rest is shown without it too.
  const museum = await kept(`museum ${player.uuid} ${profile.profile_id}`, () => load(
    { uuid: player.uuid, profile: profile.profile_id },
    `/v2/skyblock/museum?profile=${profile.profile_id}`,
  ), refresh)
    .then(({ value }) => value.members?.[player.uuid], () => null);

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
  ipcMain.handle('player-has-key', answer(() => ({ saved: Boolean(readKey()), needed: !SERVER })));
  ipcMain.handle('player-save-key', answer(saveKey));
  ipcMain.handle('player-remove-key', answer(removeKey));
};
