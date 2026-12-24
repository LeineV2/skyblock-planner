// The order in which you get things in the game. Every list of the planner that has no order of its own uses it:
// what you can have early comes first, and an upgrade follows the item it is made from.
const progression = (() => {
  const { items, cols } = window.GUIDES_DB;
  const RARITIES = ['COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY', 'MYTHIC', 'DIVINE', 'SUPREME', 'SPECIAL', 'VERY_SPECIAL', 'UNOBTAINABLE'];
  const rarityRank = (tier) => {
    const rank = RARITIES.indexOf(String(tier || '').toUpperCase().replaceAll(' ', '_'));
    return rank < 0 ? RARITIES.length : rank;
  };
  const byName = new Intl.Collator('en', { numeric: true }).compare; // Much faster than localeCompare.
  // Position in a list. What the list doesn't have comes last.
  const place = (list, value) => (list.includes(value) ? list.indexOf(value) : list.length);
  const compareKeys = (a, b) => {
    const i = a.findIndex((value, at) => value !== b[at]);
    return i < 0 ? 0 : typeof a[i] === 'string' ? byName(a[i], b[i]) : a[i] - b[i];
  };
  // Array.prototype.sort is stable, so equal keys keep the order they had.
  const sortBy = (list, key) => list.map((value) => [key(value), value]).sort(([a], [b]) => compareKeys(a, b)).map(([, value]) => value);
  function reorder(object, keys) {
    for (const key of keys) {
      const value = object[key];
      delete object[key];
      object[key] = value;
    }
  }

  // ---- How far into the game an item belongs, from 0 to 6 ----

  // Hypixel gives the items of the museum one of these stages.
  const STAGES = ['STARTER', 'AMATEUR', 'INTERMEDIATE', 'SKILLED', 'EXPERT', 'PROFESSIONAL', 'MASTER'];
  // The others get the stage that museum items with the same requirement or rarity have on average.
  const HOTM_STAGE = [0, 1, 1.9, 2.1, 2.5, 3.3, 4.2, 4.5, 4.7, 5, 5.7];
  const RARITY_STAGE = [0.4, 1.5, 2.5, 3.1, 4, 5, 5.5, 6];
  const SLAYER_START = { zombie: 1, spider: 1, wolf: 1, enderman: 2.3, blaze: 3, vampire: 2 };
  const KUUDRA_STAGE = { NONE: 5, HOT: 5.2, BURNING: 5.4, FIERY: 5.6, INFERNAL: 6 };
  const TROPHY_STAGE = { BRONZE: 4, SILVER: 4.2, GOLD: 5, DIAMOND: 6 };
  function requirementStage(rule) {
    switch (rule.type) {
      case 'HEART_OF_THE_MOUNTAIN': return HOTM_STAGE[rule.tier] ?? 6;
      case 'SKILL': return 6 * (rule.level / 50) ** 0.7;
      case 'DUNGEON_SKILL': return Math.min(6, 1 + rule.level / 10);
      case 'DUNGEON_TIER': return Math.min(6, 1.5 + rule.tier / 2 + (rule.dungeon_type === 'MASTER_CATACOMBS' ? 2 : 0));
      case 'GARDEN_LEVEL': return 2 + rule.level / 12;
      case 'SLAYER': return Math.min(6, (SLAYER_START[rule.slayer_boss_type] ?? 1) + rule.level * 0.4);
      case 'KUUDRA_COMPLETION': return KUUDRA_STAGE[rule.kuudra_tier] ?? 5;
      case 'TROPHY_FISHING': return TROPHY_STAGE[rule.reward] ?? 4;
      case 'COLLECTION': return rule.tier * 0.4;
      default: return 0;
    }
  }
  function stage(id) {
    const { museum_data: museum, requirements = [], tier } = items[id];
    if (museum?.game_stage) return STAGES.indexOf(museum.game_stage);
    return Math.max(...requirements.map(requirementStage)) > 0
      ? Math.max(...requirements.map(requirementStage))
      : RARITY_STAGE[rarityRank(tier)] ?? 6;
  }

  // ---- Upgrade paths of the item library ----

  const SLOTS = ['HELMET', 'CHESTPLATE', 'LEGGINGS', 'BOOTS', 'NECKLACE', 'CLOAK', 'BELT', 'GLOVES', 'BRACELET'];
  const SIZES = ['PERSONAL', 'ROUGH', 'FLAWED', 'BEGINNER', 'FINE', 'SMALL', 'FLAWLESS', 'MEDIUM', 'PERFECT', 'LARGE', 'GREATER', 'JUMBO'];
  const isPet = (id) => /;\d$/.test(id) && / Pet$/.test(items[id].n);

  // The pieces of an armor set move along the path together, so they share one step.
  function stepOf(id) {
    const kuudra = /^(HOT|BURNING|FIERY|INFERNAL)_(.+)$/.exec(id);
    if (kuudra && items[kuudra[2]]) return `${kuudra[1]}_${stepOf(kuudra[2])}`;
    const [set] = Object.keys(items[id].museum_data?.armor_set_donation_xp || {});
    return set ? `${set} set` : id; // PUMPKIN is an armor set and also the crop.
  }
  const steps = new Map();
  for (const id of Object.keys(items)) {
    const step = stepOf(id);
    if (!steps.has(step)) steps.set(step, []);
    steps.get(step).push(id);
  }
  for (const [step, ids] of steps) steps.set(step, sortBy(ids, (id) => [place(SLOTS, items[id].category), items[id].n, id]));

  const before = new Map(); // step -> the step it is an upgrade of
  const link = (from, to) => {
    if (steps.has(from) && steps.has(to) && from !== to && !before.has(to)) before.set(to, from);
  };
  const KUUDRA = ['', 'HOT_', 'BURNING_', 'FIERY_', 'INFERNAL_'];
  for (const step of steps.keys()) {
    const kuudra = /^(HOT_|BURNING_|FIERY_|INFERNAL_)(.+)$/.exec(step);
    if (kuudra) link(KUUDRA[KUUDRA.indexOf(kuudra[1]) - 1] + kuudra[2], step);
    // COAL_GENERATOR_2 follows COAL_GENERATOR_1, and SNAIL;1 follows SNAIL;0.
    const number = /^(.+[;_])(\d+)$/.exec(step);
    if (number) for (let n = number[2] - 1; n >= 0 && !before.has(step); n--) link(number[1] + n, step);
    // FINE_RUBY_GEM follows FLAWED_RUBY_GEM, and LARGE_MINING_SACK follows MEDIUM_MINING_SACK.
    const size = /^([A-Z]+)(_.+(?:_GEM|_SACK|_BACKPACK))$/.exec(step);
    if (size) for (let n = SIZES.indexOf(size[1]) - 1; n >= 0 && !before.has(step); n--) link(SIZES[n] + size[2], step);
    link(step.replace(/^LARGE_ENCHANTED_(.+_SACK)$/, 'LARGE_$1'), step);
  }
  // What Hypixel's museum counts as an upgrade.
  const museumStep = (name) => (steps.has(`${name} set`) ? `${name} set` : name);
  for (const { museum_data: museum } of Object.values(items)) {
    for (const [from, to] of Object.entries(museum?.parent || {})) link(museumStep(from), museumStep(to));
  }
  // An item made from another one of its kind.
  for (const [id, { category, routes = [] }] of Object.entries(items)) {
    for (const route of routes) {
      if (route[0] !== 'crafting' && route[0] !== 'forge') continue;
      const parts = [...new Set(route[2].filter(Boolean).map(([part]) => part))].filter((part) => items[part]);
      const same = category
        ? parts.filter((part) => items[part].category === category)
        : id.startsWith('ENCHANTED_') && parts.length === 1 ? parts : [];
      const from = sortBy(same, (part) => [-stage(part), -rarityRank(items[part].tier), part])[0];
      if (from) link(stepOf(from), stepOf(id));
    }
  }

  const after = new Map();
  for (const [step, from] of before) {
    if (!after.has(from)) after.set(from, []);
    after.get(from).push(step);
  }
  // Gear first, then materials and other items, cosmetics, and people and mobs last.
  function kind(id) {
    const { category } = items[id];
    if (['NPC', 'MOB'].includes(category)) return 3;
    if (category === 'COSMETIC') return 2;
    return category || isPet(id) ? 0 : 1;
  }
  // The coins Kat asks to bring a pet to its last rarity. Pets she can't upgrade come after the others.
  const katCoins = new Map();
  for (const { rarities } of Object.values(KAT_PETS)) {
    const rows = Object.values(rarities);
    const steps = rows.filter((row) => row.kat);
    const coins = steps.length ? steps.reduce((sum, row) => sum + row.kat[0], 0) : Infinity;
    for (const { id } of rows) katCoins.set(id, coins);
  }
  // Plain tools and armor of the same stage, from the weakest material to the strongest.
  const MATERIALS = ['Wooden', 'Leather', 'Golden', 'Stone', 'Copper', 'Chainmail', 'Iron', 'Diamond'];
  const stepKey = (step) => {
    const [id] = steps.get(step);
    return [kind(id), stage(id), rarityRank(items[id].tier), isPet(id) ? katCoins.get(id) ?? Infinity : 0, place(MATERIALS, items[id].n.split(' ')[0]), items[id].n, id];
  };
  const library = [];
  const placed = new Set();
  function walk(step) {
    if (placed.has(step)) return;
    placed.add(step);
    library.push(...steps.get(step));
    for (const next of sortBy(after.get(step) || [], stepKey)) walk(next);
  }
  for (const step of sortBy([...steps.keys()].filter((name) => !before.has(name)), stepKey)) walk(step);
  for (const step of steps.keys()) walk(step); // Items that are only made from each other have no first one.

  const libraryPlace = new Map(library.map((id, i) => [id, i]));
  const namePlace = new Map();
  library.forEach((id, i) => { if (!namePlace.has(items[id].n)) namePlace.set(items[id].n, i); });
  // An armor set has the place of its first piece, found by its name in the museum or by the name of a piece.
  function placeOf(name) {
    const set = name.replace(/ Armor$/, '').replace(/^Armor of (?:the )?/, '').replace(/^Gold$/, 'Golden');
    const museum = [name, set, `${set} Armor`, set.replace("'s", '')].map((one) => `${one.toUpperCase().replaceAll("'", '').replaceAll(' ', '_')} set`).find((one) => steps.has(one));
    if (museum) return libraryPlace.get(steps.get(museum)[0]);
    const pieces = [`${set} Helmet`, `${name} Helmet`, `Armor of ${set} Helmet`, `Helmet of ${set}`, `Helmet of the ${set}`, `${set} Helmet - Tier I`, name];
    return namePlace.get(pieces.find((one) => namePlace.has(one))) ?? Infinity;
  }
  const compareNames = (a, b) => {
    const [first, second] = [placeOf(a), placeOf(b)];
    return first === second ? 0 : first - second;
  };

  // ---- The planner's own lists ----

  const COLLECTIONS = {
    FARMING: ['Wheat', 'Seeds', 'Carrot', 'Potato', 'Pumpkin', 'Melon Slice', 'Sugar Cane', 'Cactus', 'Cocoa Beans', 'Mushroom', 'Nether Wart', 'Feather', 'Leather', 'Raw Porkchop', 'Raw Chicken', 'Raw Mutton', 'Raw Rabbit', 'Sunflower', 'Moonflower', 'Wild Rose'],
    MINING: ['Cobblestone', 'Coal', 'Copper Ingot', 'Iron Ingot', 'Gold Ingot', 'Lapis Lazuli', 'Redstone Dust', 'Emerald', 'Diamond', 'Obsidian', 'Sand', 'Gravel', 'Ice', 'End Stone', 'Netherrack', 'Nether Quartz', 'Glowstone Dust', 'Mycelium', 'Red Sand', 'Sulphur', 'Mithril', 'Hard Stone', 'Gemstone', 'Umber', 'Tungsten', 'Glacite'],
    COMBAT: ['Rotten Flesh', 'Bone', 'String', 'Spider Eye', 'Gunpowder', 'Slimeball', 'Ender Pearl', 'Ghast Tear', 'Blaze Rod', 'Magma Cream', 'Chili Pepper'],
    FORAGING: ['Oak Log', 'Birch Log', 'Spruce Log', 'Dark Oak Log', 'Acacia Log', 'Jungle Log', 'Fig Log', 'Tender Wood', 'Mangrove Log', 'Vinesap', 'Lushlilac', 'Sea Lumies', 'Honeycomb', 'Helix Log', 'Ruby Veilshroom'],
    FISHING: ['Raw Cod', 'Raw Salmon', 'Tropical Fish', 'Pufferfish', 'Clay Ball', 'Lily Pad', 'Ink Sac', 'Sponge', 'Prismarine Shard', 'Prismarine Crystals', 'Magmafish', 'Lotus'],
    RIFT: ['Wilted Berberis', 'Agaricus Cap', 'Caducous Stem', 'Half-Eaten Carrot', 'Living Metal Heart', 'Hemovibe', 'Timite'],
  };
  for (const [skill, order] of Object.entries(COLLECTIONS)) {
    if (!cols[skill]) continue;
    const list = cols[skill].items;
    reorder(list, sortBy(Object.keys(list), (id) => [place(order, list[id].name)]));
  }

  // From the shops and collections you reach first to the pets of the Crystal Hollows and the Glacite Tunnels.
  const MINING_PETS = ['Rock', 'Silverfish', 'Wither Skeleton', 'Copper Golem', 'Iron Golem', 'Gold Golem', 'Endermite', 'Snail', 'Mithril Golem', 'Mole', 'Scatha', 'Armadillo', 'Bal', 'Glacite Golem', 'Goblin'].map((pet) => `${pet} Pet`);
  const CATEGORIES = ['Drill Parts', 'Gear', 'Tools', 'Mining Pets', 'Planning'];
  // Recipes: groups by their first Heart of the Mountain tier, and in each group one upgrade path after the other.
  function recipes(D, R) {
    const names = Object.keys(D);
    // Without a tier of its own, an item belongs to the first recipe that needs it.
    const tier = (name) => D[name].hotm ?? Math.min(11, ...names.filter((other) => D[other].hotm && R[other]?.some(([part]) => part === name)).map((other) => D[other].hotm));
    function pathOf(name) {
      const slot = D[name].group === 'Equipment' && items[library[placeOf(name)]]?.category;
      if (slot) return slot;
      let first = name;
      while (D[D[first].prev]) first = D[first].prev;
      return first;
    }
    const groupOf = (name) => `${D[name].cat}/${D[name].group}`;
    const start = { group: new Map(), path: new Map() }; // group or path -> [its lowest tier, its position]
    const note = (map, key, name, i) => map.set(key, map.has(key) ? [Math.min(map.get(key)[0], tier(name)), map.get(key)[1]] : [tier(name), i]);
    names.forEach((name, i) => {
      note(start.group, groupOf(name), name, i);
      note(start.path, pathOf(name), name, i);
    });
    reorder(D, sortBy(names, (name) => (D[name].cat === 'Mining Pets'
      ? [place(CATEGORIES, D[name].cat), place(MINING_PETS, D[name].group)]
      : [place(CATEGORIES, D[name].cat), D[name].method === 'Project' ? 1 : 0, ...start.group.get(groupOf(name)), ...start.path.get(pathOf(name)), D[name].cat === 'Planning' ? 0 : tier(name)])));
  }

  const ISLANDS = ['Deep Caverns', 'Dwarven Mines', 'Crystal Hollows', 'Glacite Mineshafts'];
  // Mobs: by island, then by level. "3 / 23" and "1,200–1,500" count with their first number.
  const mobs = (list) => list.splice(0, list.length, ...sortBy(list, (mob) => [place(ISLANDS, mob.island.split(' / ')[0]), parseInt(String(mob.stats[2]).replaceAll(',', ''), 10) || 0]));

  const TOOLS = ['PICKAXE', 'DRILL', 'GAUNTLET', 'FISHING_ROD', 'CHISEL'];
  // Pickaxes, then drills, then the other tools, each from the first to the last.
  const tools = (names) => sortBy(names, (name) => [/\bPickaxe\b/.test(name) ? 0 : place(TOOLS, items[library[placeOf(name)]]?.category), placeOf(name)]);

  // Accessories: [name, rarity, family, difficulty, …]. A family stays together, from its first tier to its last.
  function accessories(list) {
    const start = (family) => Math.min(...list.filter((row) => row[2] === family).map((row) => row[3]));
    const families = [...new Set(list.map((row) => row[2]))];
    return sortBy(list, (row) => [start(row[2]), families.indexOf(row[2]), row[3], rarityRank(row[1])]);
  }

  // Attribute shards: [shard, attribute, rarity, effect, source, difficulty].
  const shards = (list) => sortBy(list, (row) => [row[5], rarityRank(row[2])]);

  const ESSENCES = ['Undead', 'Wither', 'Spider', 'Dragon', 'Gold', 'Diamond', 'Ice', 'Crimson', 'Forest', 'Fossil', 'Safari', 'Sun Gecko'];
  const essences = (types) => sortBy(types, (type) => [place(ESSENCES, type)]);
  // Essence shops: name -> [essence, text, values, costs]. The cheapest upgrades of a shop come first.
  const essenceShops = (shops) => reorder(shops, sortBy(Object.keys(shops), (name) => [place(ESSENCES, shops[name][0]), shops[name][3].reduce((sum, cost) => sum + cost, 0)]));

  return { library, libraryPlace, compareNames, rarityRank, recipes, mobs, tools, accessories, shards, essences, essenceShops, sortBy };
})();
