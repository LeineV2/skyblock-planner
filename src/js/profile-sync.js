// The player saved in the settings: loads their SkyBlock profile and fills in the planner's progress.
// js/priority.js uses the items for the pinned recipes, players-worker/index.js loads the data.
const profileSync = (() => {
  const { items: library, alias, cols, shards, skills, bosses } = window.GUIDES_DB;
  const api = window.plannerPlayers;
  const SAVED = 'verplent-synced-profile'; // The last answer, so that a start without internet still knows the items.
  const EVERY = 5 * 60_000;
  const STALE = 2 * 60_000;
  const GEAR = new Set(('ACCESSORY HELMET CHESTPLATE LEGGINGS BOOTS NECKLACE CLOAK BELT GLOVES BRACELET SWORD LONGSWORD BOW WAND AXE PICKAXE '
    + 'DRILL GAUNTLET CHISEL SPADE SHEARS VACUUM FARMING_TOOL WATERING_CAN FISHING_ROD FISHING_NET LASSO DEPLOYABLE').split(' '));
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  // Essence upgrades that Hypixel calls something else than their name.
  const PERKS = {
    catacombs_boss_luck: 'Boss Luck', catacombs_looting: 'Looting', catacombs_health: 'Health Essence', catacombs_defense: 'Defense Essence',
    catacombs_strength: 'Strength Essence', catacombs_intelligence: 'Intelligence Essence', catacombs_crit_damage: 'Critical Essence',
    permanent_health: 'Forbidden Health', permanent_defense: 'Forbidden Defense', permanent_speed: 'Forbidden Speed',
    permanent_intelligence: 'Forbidden Intelligence', permanent_strength: 'Forbidden Strength', inc_zealots_odds: 'Zealuck',
    combat_wisdom_in_end: 'Ender Training', treasures_of_the_earth: 'Treasure of the Earth', headstart_kuudra: 'Headstart',
    fresh_tools_kuudra: 'Fresh Tools', strongarm_kuudra: 'Strongarm', master_kuudra: 'Kuudra Master',
  };

  const slug = (name) => name.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '_');
  const isGear = (id) => GEAR.has(library[id]?.category);

  // ---- The saved player ----

  // state.me: { uuid, name, skin, profile }. profile is null for the one last played on.
  const me = () => (/^[0-9a-f]{32}$/.test(state.me?.uuid) ? state.me : null);
  let data = null; // What read() made of the last answer.
  let busy = false;
  let tried = 0; // When the last request started.
  let error = null;
  let turn = 0; // Only the answer to the newest request counts.
  try {
    data = JSON.parse(localStorage.getItem(SAVED));
  } catch {}

  const current = () => (data && me()?.uuid === data.uuid && (!me().profile || me().profile === data.profile.id) ? data : null);

  // ---- Reading a profile ----

  function read(player) {
    const { items, member, pets, bank } = player;
    const stock = {};
    const put = (id, count) => { if (id && count > 0) stock[id] = (stock[id] || 0) + count; };
    const everything = [
      ...['inventory', 'enderChest', 'vault', 'accessories', 'armor', 'equipment', 'fishing', 'potions', 'quiver', 'sacks'].flatMap((name) => items[name] || []),
      ...[...(items.backpacks || []), ...(items.wardrobe || [])].flatMap((box) => box.items),
    ].filter(Boolean);
    const upgrades = {}; // id -> what is applied to the items with this id
    const installed = new Set(); // Drill parts inside a drill: owned, but not free to craft with.
    for (const item of everything) {
      const id = playerInspector.stockId(item);
      put(id, item.count);
      if (item.applied) (upgrades[id] ??= []).push(item.applied);
      for (const part of item.applied?.parts || []) installed.add(alias[part] || part);
    }
    for (const [name, count] of Object.entries(member.sacks || {})) put(playerInspector.stockId({ id: name }), count);
    for (const pet of pets) put(playerInspector.stockId({ pet }), 1);
    for (const [type, { current: amount }] of Object.entries(member.currencies?.essence || {})) put(`ESSENCE_${type}`, amount);
    put('COINS', Math.floor((bank || 0) + (member.currencies?.coin_purse || 0) + (member.profile.bank_account || 0)));
    return {
      uuid: player.uuid,
      at: player.at,
      profile: player.profile,
      profiles: player.profiles,
      hidden: !items.inventory,
      museum: player.museum, // Ids of the donated items and sets, or null when there is a museumError.
      museumError: player.museumError,
      donated: [...new Set(everything.filter(({ donated }) => donated).map(playerInspector.stockId))], // Items that were in the museum.
      stock,
      installed: [...installed],
      live: checklists(player, stock, installed, upgrades),
    };
  }

  // Everything the trails and checklists can tick: key -> true, or a level.
  function checklists({ member, pets }, stock, installed, upgrades) {
    const live = {};
    const rows = v7Flat([...Object.values(v7Groups), ...Object.values(v7ExtraCond)].flat());
    const owned = (name) => {
      const id = itemValues.idOf(name);
      return Boolean(id && isGear(id) && stock[id]);
    };

    // Accessories: a better one of the same family replaces the ones before it.
    const rarity = (row) => ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Mythic', 'Divine'].indexOf(row[1]);
    for (const row of V7A) if (V7A.some((other) => other[2] === row[2] && rarity(other) >= rarity(row) && owned(other[0]))) live[row[0]] = true;

    const topPets = new Set(pets.filter(({ tier, level }) => ['LEGENDARY', 'MYTHIC'].includes(tier) && level >= 100).map(({ type }) => type));
    for (const { key, max } of rows) {
      if (max) continue;
      const pet = /^(.+ Pet)(?: \/ Legendary)?$/.exec(key);
      const [owner, upgrade] = key.split(' / ');
      if (pet) {
        if (topPets.has(itemValues.idOf(pet[1])?.split(';')[0])) live[key] = true;
      } else if (!upgrade) {
        if (owned(key)) live[key] = true;
      } else if ((upgrades[itemValues.idOf(owner)] || []).some((applied) => hasUpgrade(applied, upgrade))) live[key] = true;
    }

    // Heart of the Mountain, attributes, the Mining level and collections.
    const tree = member.hotm?.find(({ active }) => active) || member.hotm?.[0];
    if (tree) for (const { name, max } of HOTM) {
      const level = tree.nodes[slug(name)] || 0;
      if (rows.some((row) => row.key === name && !row.max)) {
        if (level >= max) live[name] = true;
      } else live[name] = level;
    }
    if (tree?.nodes.mole >= 200) live['Mole max'] = true;
    if (member.attributes) for (const { abilityName, rarity: tier } of shards.attributes) {
      const steps = shards.attribute_levelling[tier];
      if (!steps) continue;
      let left = member.attributes[slug(abilityName)] || 0;
      live[abilityName] = steps.findIndex((step) => (left -= step) < 0);
      if (live[abilityName] < 0) live[abilityName] = steps.length;
    }
    const collected = member.sharedCollection;
    if (collected) for (const { items } of Object.values(cols)) for (const [id, { name, tiers }] of Object.entries(items)) {
      for (const { tier, amountRequired } of tiers) if (collected[id] >= amountRequired) live[`${name} collection ${tier}`] = true;
    }

    const bySlug = Object.fromEntries(Object.keys(ess26).map((name) => [slug(name), name]));
    for (const [id, level] of Object.entries(member.perks || {})) {
      const name = PERKS[id] || bySlug[id];
      for (let tier = 1; name && tier <= level; tier++) live[`${name} / Tier ${tier}`] = true;
    }
    return live;
  }

  function hasUpgrade(applied, name) {
    if (name === 'Recombobulator 3000') return applied.recombobulated;
    if (name === 'Divan\'s Powder Coating') return applied.coated;
    if (/^Polarvoid Book \d$/.test(name)) return applied.polarvoid >= Number(name.at(-1));
    if (applied.parts.includes(itemValues.idOf(name))) return true;
    const enchantment = /^(.+) ([IVX]+)$/.exec(name);
    if (!enchantment) return false;
    const id = slug(enchantment[1]);
    return (applied.enchantments?.[id] || applied.enchantments?.[`ultimate_${id}`] || 0) >= ROMAN.indexOf(enchantment[2]) + 1;
  }

  const topLevel = (id) => skills[id]?.maxLevel || bosses[id]?.[0].length || 50;

  // The level pages have fields to type in. A sync writes the real numbers into them.
  function fillLevels(player) {
    const atlas = (state.atlas9 ??= { pins: [], progress: {}, done: {} });
    const levels = playerInspector.levels(player);
    for (const { id, level, partial, total } of levels) {
      atlas.progress[id] ??= { rate: 0, stage: 0, goal: topLevel(id) };
      Object.assign(atlas.progress[id], { lv: level, partial, ...(total && { total }) });
    }
    const mining = levels.find(({ id }) => id === 'MINING');
    if (mining) data.live['Mining level'] = mining.level;
    const { sharedCollection, attributes, dungeons } = player.member;
    if (sharedCollection) for (const { items } of Object.values(cols)) for (const id of Object.keys(items)) atlas.done[`collection${id}`] = sharedCollection[id] || 0;
    if (attributes) for (const { abilityName, shardId } of shards.attributes) atlas.done[`shard${shardId}`] = attributes[slug(abilityName)] || 0;
    for (const [type, letter] of [['catacombs', 'F'], ['master_catacombs', 'M']]) {
      for (const [floor, count] of Object.entries(dungeons?.types?.[type]?.tier_completions || {})) {
        if (/^\d$/.test(floor) && count) atlas.done[floor === '0' ? 'floorEntrance' : `floor${letter}${floor}`] = true;
      }
    }
  }

  // ---- How many the player has, next to the items of a recipe ----

  // Bits, copper, medals and the like are not in the profile data that read() counts, so nothing is said about them.
  const UNCOUNTED = /^SKYBLOCK_/;

  // id: a library id. need: how many the recipe takes, to color the number.
  function owned(id, need) {
    const line = el('span', 'owned-count');
    if (id === 'SKYBLOCK_COIN') id = 'COINS';
    if (id && !UNCOUNTED.test(id)) line.dataset.owned = id;
    if (need) line.dataset.need = need;
    fillOwned(line);
    return line;
  }
  const ownedByName = (name, need) => owned(/^(Skyblock )?Coins?$/.test(name) ? 'COINS' : itemValues.idOf(name), need);

  function fillOwned(line) {
    const now = current();
    const { owned: id, need } = line.dataset;
    line.hidden = !id || !now || now.hidden;
    const count = line.hidden ? 0 : now.stock[id] || 0;
    line.textContent = line.hidden ? '' : `You have ${fmt(Math.floor(count))}`;
    line.classList.toggle('enough', Boolean(need) && count >= Number(need));
  }

  function updateOwned() {
    for (const line of document.querySelectorAll('.owned-count')) fillOwned(line);
  }

  // ---- Syncing ----

  function apply() {
    v7Live = current()?.live || {};
  }

  // Pages with fields or folded lists are only updated in place, so that nobody loses what they are doing.
  function show() {
    apply();
    if (['home', 'recipe'].includes(page) || (page === 'v7' && v7Page === 'pinned')) render();
    else {
      nav();
      v7Update();
      updateOwned();
    }
    drawSettings();
  }

  // who: a name to save, or nothing for the saved player.
  // force: also while another request is running, whose answer is then dropped.
  async function sync({ who, refresh = false, force = false } = {}) {
    if (!api || (!who && !me())) return;
    if (busy && !who && !force) return;
    const mine = ++turn;
    const { uuid, profile } = me() || {};
    busy = true;
    tried = Date.now();
    error = null;
    drawSettings();
    const result = await api.load(who || uuid, who ? null : profile, refresh);
    if (mine !== turn) return;
    busy = false;
    if (!result.ok) {
      error = result.code;
      drawSettings();
      return;
    }
    const player = result.value;
    const chosen = !who && player.profiles.some(({ id }) => id === profile) ? profile : null; // It may have been deleted.
    state.me = { uuid: player.uuid, name: player.name, skin: player.skin, profile: chosen };
    const before = data;
    data = read(player);
    // A donation is for good. The known ones stay when an item is taken out or the museum can't be loaded this time.
    if (before?.uuid === data.uuid && before.profile.id === data.profile.id) {
      if (data.museum || before.museum) data.museum = [...new Set([...(before.museum || []), ...(data.museum || [])])];
      data.donated = [...new Set([...data.donated, ...(before.donated || [])])];
    }
    fillLevels(player);
    try {
      localStorage.setItem(SAVED, JSON.stringify(data));
    } catch {}
    save();
    show();
  }

  function forget() {
    turn++;
    busy = false;
    error = data = null;
    delete state.me;
    localStorage.removeItem(SAVED);
    save();
    show();
  }

  // ---- The settings ----

  const root = document.getElementById('mySync');
  const ago = (at) => {
    const minutes = Math.floor((Date.now() - at) / 60_000);
    return minutes < 1 ? 'just now' : minutes < 60 ? `${minutes} min ago` : new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  };

  function status() {
    if (busy) return 'Loading the profile…';
    const now = current();
    if (error) return playerInspector.explain(error) + (now ? ` Showing the items from ${ago(now.at)}.` : '');
    if (!now) return me() ? 'Not synced yet.' : 'Your items, accessories, skills and collections then show up in the planner.';
    if (now.hidden) return 'Your items are hidden. In the game, open SkyBlock Menu → Settings → API Settings and turn everything on.';
    return `${now.profile.name} · synced ${ago(now.at)}`;
  }

  function drawSettings() {
    const player = me();
    const typed = root.querySelector('input');
    const [text, focused] = [typed?.value || '', typed && typed === document.activeElement];
    root.replaceChildren(el('div', 'eyebrow', 'Your player'));
    if (player) {
      const row = root.appendChild(el('div', 'my-player'));
      row.append(playerInspector.face(player.skin), el('strong', '', player.name));
      const profiles = current()?.profiles || [];
      if (profiles.length > 1) {
        const select = row.appendChild(el('select'));
        select.setAttribute('aria-label', 'Your SkyBlock profile');
        select.add(new Option('Last played', ''));
        for (const { id, name } of profiles) select.add(new Option(name, id));
        select.value = player.profile || '';
        select.onchange = () => {
          state.me = { ...player, profile: select.value || null };
          save();
          updateOwned(); // The old profile's numbers go away until the new one is here.
          busy = false; // Another profile must not wait for the answer about the old one.
          sync();
        };
      }
      const again = root.appendChild(btn('Sync now', () => sync({ refresh: true })));
      again.disabled = busy;
      root.append(btn('Remove player', forget));
    } else {
      const form = root.appendChild(el('form', 'my-player'));
      const input = form.appendChild(el('input', 'search'));
      input.placeholder = 'Minecraft name…';
      input.maxLength = 16;
      input.spellcheck = false;
      input.autocomplete = 'off';
      input.setAttribute('aria-label', 'Your player name');
      input.value = text;
      const button = form.appendChild(el('button', 'player-main', 'Save'));
      button.disabled = busy;
      form.onsubmit = (event) => {
        event.preventDefault();
        if (input.value.trim()) sync({ who: input.value.trim() });
      };
      if (focused) input.focus();
    }
    const line = root.appendChild(el('div', 'small', status()));
    line.setAttribute('role', 'status');
    if (page === 'v7' && v7Page === 'museum') v7Update(); // It shows the player too.
  }

  const drawPage = render;
  render = function () {
    apply(); // An imported backup may name another player.
    drawPage();
  };

  if (api) {
    root.hidden = false;
    drawSettings();
    sync();
    setInterval(() => sync(), EVERY);
    addEventListener('focus', () => {
      if (Date.now() - tried > STALE) sync();
    });
    document.getElementById('settings').addEventListener('toggle', drawSettings);
  }

  return {
    current,
    me,
    sync,
    status,
    busy: () => busy,
    count: (id) => current()?.stock[id] || 0,
    // Whether the player has this item, also as a part inside a drill.
    owns: (id) => Boolean(current() && (current().stock[id] || current().installed.includes(id))),
    isGear,
    owned,
    ownedByName,
  };
})();
