// The player inspector: a player's stats, networth and items by name. players-worker/index.js loads the data.
const playerInspector = (() => {
  const { items: library, alias, skills, bosses, cata } = window.GUIDES_DB;
  const api = window.plannerPlayers;
  const view = $('v7View');
  const TIERS = ['COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY', 'MYTHIC'];
  const TREE_XP = [0, 3000, 9000, 25000, 60000, 100000, 150000, 210000, 290000, 400000]; // Heart of the Mountain, per tier.
  const DUNGEON_XP_AFTER_50 = 200_000_000; // Per level.
  const SLAYERS = [
    ['Revenant_Horror', 'zombie', 'ROTTEN_FLESH'], ['Tarantula_Broodfather', 'spider', 'STRING'], ['Sven_Packmaster', 'wolf', 'MUTTON'],
    ['Voidgloom_Seraph', 'enderman', 'ENDER_PEARL'], ['Inferno_Demonlord', 'blaze', 'BLAZE_ROD'], ['Riftstalker_Bloodfiend', 'vampire', 'REDSTONE'],
  ];
  const COLORS = {
    0: 'dark_gray', 1: 'blue', 2: 'dark_green', 3: 'dark_aqua', 4: 'dark_red', 5: 'dark_purple', 6: 'gold', 7: 'white',
    8: 'dark_gray', 9: 'blue', a: 'green', b: 'aqua', c: 'red', d: 'light_purple', e: 'yellow', f: 'white',
  };
  const TIER_COLORS = { COMMON: 'f', UNCOMMON: 'a', RARE: '9', EPIC: '5', LEGENDARY: '6', MYTHIC: 'd', DIVINE: 'b' };
  const ERRORS = {
    'no-key': 'No player can be shown yet, because the planner has no Hypixel API key. Paste yours below and the player opens by itself.',
    'bad-key': 'Hypixel does not accept this API key. It may have expired. Add a new one.',
    busy: 'Hypixel’s limit for this key is reached. Try again in a few minutes.',
    'server-busy': 'The planner’s player server is busy. Try again in a few minutes, or use your own Hypixel API key.',
    'server-down': 'The planner’s player server does not answer right now. Try again later, or use your own Hypixel API key.',
    'hypixel-down': 'Hypixel’s API has a problem right now. Try again later.',
    'proxy-busy': 'Hypixel’s limit for the player service is reached right now. Try again in a minute, or use your own Hypixel API key.',
    'proxy-down': 'The player service does not answer right now. Try again later, or use your own Hypixel API key.',
    'mojang-busy': 'Too many name searches. Try again in a minute.',
    'mojang-down': 'Mojang’s name search has a problem right now. Try again later.',
    'not-found': 'There is no Minecraft player with this name.',
    'no-profiles': 'This player has no SkyBlock profile.',
    offline: 'No connection. Check your internet and try again.',
    unknown: 'This player could not be read. Try again, or report it if it keeps happening.',
  };

  const add = (parent, tag, cls, text) => parent.appendChild(el(tag, cls, text));
  const has = (value) => value !== null && value !== undefined;
  const words = (id) => String(id).toLowerCase().replaceAll('_', ' ').replace(/(^| )\w/g, (letter) => letter.toUpperCase());
  const whole = (number) => fmt(Math.round(number));

  function short(number) {
    for (const [size, unit] of [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'k']]) {
      if (number >= size) return (number / size).toLocaleString('en-US', { maximumFractionDigits: 2 }) + unit;
    }
    return whole(number);
  }

  // ---- What is open ----

  let hasKey = null; // null until the app answered.
  let needsKey = false; // Without the planner's own server, nothing loads until there is a key.
  let keyOpen = false;
  let wanted = null; // { name, profile } of the opened player
  let shown = null; // the loaded player
  let error = null;
  let loading = false;
  let turn = 0; // Only the answer to the newest request counts.
  let tab = 'stats';
  let storage = 'inventory';

  const onPage = () => page === 'v7' && v7Page === 'player';
  const refreshPage = () => { if (onPage()) draw(); };

  async function load(refresh = false) {
    const mine = ++turn;
    const { name, profile } = wanted;
    loading = true;
    error = null;
    refreshPage();
    const result = await api.load(name, profile, refresh);
    if (mine !== turn) return;
    loading = false;
    if (result.ok) {
      shown = result.value;
      const mark = marks().find(({ uuid }) => uuid === shown.uuid);
      if (mark && (mark.name !== shown.name || mark.skin !== shown.skin)) { // Players can rename themselves.
        Object.assign(mark, { name: shown.name, skin: shown.skin });
        save();
      }
    } else {
      error = result.code;
      if (['bad-key', 'no-key', 'server-busy', 'server-down', 'proxy-down', 'proxy-busy'].includes(error)) keyOpen = true;
    }
    refreshPage();
    if (error === 'no-key' && onPage()) view.querySelector('.player-key input')?.focus();
  }

  // Opens a player as a new page, so that the back button returns to the one before.
  function open(name, profile = null) {
    wanted = { name: name.trim(), profile };
    if (!wanted.name) return;
    if (shown && shown.uuid !== wanted.name) shown = null;
    v7Go('player');
    load();
  }

  // ---- Marked players ----

  const marks = () => (Array.isArray(state.players) ? state.players : []).filter((mark) => /^[0-9a-f]{32}$/.test(mark?.uuid));
  const isMarked = (uuid) => marks().some((mark) => mark.uuid === uuid);

  function toggleMark({ uuid, name, skin }) {
    state.players = isMarked(uuid) ? marks().filter((mark) => mark.uuid !== uuid) : [...marks(), { uuid, name, skin }];
    save();
    draw();
  }

  function markedPlayers() {
    const row = el('div', 'player-marks');
    if (!marks().length) {
      add(row, 'span', 'small', 'Open a player and choose “☆ Mark player” to keep them here.');
      return row;
    }
    for (const mark of marks()) {
      const chip = add(row, 'span', 'player-mark');
      const button = add(chip, 'button', 'player-mark-open');
      button.append(face(mark.skin), el('span', '', mark.name));
      button.onclick = () => open(mark.uuid);
      if (shown?.uuid === mark.uuid) button.setAttribute('aria-current', 'true');
      const remove = add(chip, 'button', 'player-mark-remove', '×');
      remove.title = `Remove ${mark.name}`;
      remove.setAttribute('aria-label', remove.title);
      remove.onclick = () => toggleMark(mark);
    }
    return row;
  }

  // ---- The API key ----

  // done: for a panel on another page, what happens after the key changed.
  function keyPanel(done) {
    const panel = el('form', 'panel player-key');
    add(panel, 'h2', '', 'Hypixel API key');
    if (!needsKey && !done) add(panel, 'p', 'small', 'You don’t need a key. If you add one, the planner uses it whenever the player service can’t answer, adds the museum to the networth and fills in your Museum page.');
    add(panel, 'p', 'small', `${needsKey ? 'Hypixel only shows player profiles to apps with a key. ' : ''}Yours is free, stays on this PC and is only sent to Hypixel. It is not part of your backups.`);
    const steps = add(panel, 'ol', 'small');
    const first = add(steps, 'li');
    const link = add(first, 'a', '', 'developer.hypixel.net');
    link.href = 'https://developer.hypixel.net/';
    link.target = '_blank';
    link.rel = 'noopener';
    first.prepend('Open ');
    first.append(' and sign in with your Hypixel account.');
    add(steps, 'li', '', 'Choose “Create API Key” for a key that works for 3 days, or “Create App” and “Personal API Key” for one that stays. Hypixel reviews the second kind first.');
    add(steps, 'li', '', 'Copy the key and paste it here.');
    const row = add(panel, 'div', 'player-search');
    const input = add(row, 'input', 'search');
    input.type = 'password';
    input.autocomplete = 'off';
    input.placeholder = 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx';
    input.setAttribute('aria-label', 'Hypixel API key');
    const submit = add(row, 'button', 'player-main', 'Save key');
    const status = add(panel, 'p', 'small');
    status.setAttribute('role', 'status');
    panel.onsubmit = async (event) => {
      event.preventDefault();
      submit.disabled = true;
      status.textContent = 'Checking the key…';
      const result = await api.saveKey(input.value);
      submit.disabled = false;
      if (!result.ok) {
        status.textContent = result.code === 'bad-key' ? 'Hypixel does not know this key. Copy the whole key and try again.' : ERRORS[result.code];
        return;
      }
      hasKey = true;
      keyOpen = false;
      error = null;
      profileSync.sync({ refresh: true, force: true }); // With a key there is a museum too.
      if (done) done();
      else if (wanted) load();
      else refreshPage();
    };
    if (hasKey) {
      const remove = add(row, 'button', '', 'Remove saved key');
      remove.type = 'button';
      remove.onclick = async () => {
        await api.removeKey();
        hasKey = false;
        if (done) done();
        else refreshPage();
      };
    }
    return panel;
  }

  // ---- Pictures ----

  // The front of a head: the face and the layer on top of it.
  function face(skin) {
    const canvas = el('canvas', 'player-face');
    canvas.width = canvas.height = 8;
    canvas.setAttribute('aria-hidden', 'true');
    if (!skin) return canvas;
    const image = new Image();
    image.onload = () => {
      const context = canvas.getContext('2d');
      context.drawImage(image, 8, 8, 8, 8, 0, 0, 8, 8);
      context.drawImage(image, 40, 8, 8, 8, 0, 0, 8, 8);
    };
    image.src = `https://textures.minecraft.net/texture/${skin}`;
    return canvas;
  }

  // The library id of an item. Pets, runes and books with one enchantment have their own ids there.
  function libraryId(item) {
    let { id } = item;
    if (!id) return null;
    if (item.pet) id = petId(item.pet);
    const [rune, ...moreRunes] = Object.entries(item.runes || {});
    if (/^(UNIQUE_)?RUNE$/.test(id) && rune && !moreRunes.length) id = `${rune[0]}_RUNE;${rune[1]}`;
    const [book, ...moreBooks] = Object.entries(item.enchantments || {});
    if (book && !moreBooks.length) id = `${book[0].toUpperCase()};${book[1]}`;
    id = alias[id] || id;
    return [id, id.replace(':', '-'), item.id].find((name) => library[name]) || null;
  }

  // The planner's id for an item a player has, also for one the library does not know. Unlike a picture, a pet must have the exact rarity.
  function stockId(item) {
    if (!item.pet) return libraryId(item) || item.id;
    const id = `${item.pet.type};${TIERS.indexOf(item.pet.tier)}`;
    return alias[id] || id;
  }

  // Skills, Slayers and dungeons as the planner's level pages count them: { id, level, partial }, and the total XP of Catacombs, which goes on after the last level.
  function levels({ member }) {
    const list = [];
    const put = (id, xp, sums, cap) => {
      const { level: number, max } = level(xp, sums, cap);
      list.push({ id, level: number, partial: max ? 0 : Math.floor(xp - (number ? sums[number - 1] : 0)) });
    };
    if (member.experience) {
      for (const id of Object.keys(skills)) {
        const { level: number, max } = skillLevel(id, member);
        const sums = skills[id].levels.map((step) => step.totalExpRequired);
        list.push({ id, level: number, partial: max ? 0 : Math.floor((member.experience[`SKILL_${id}`] || 0) - (number ? sums[number - 1] : 0)) });
      }
    }
    for (const [boss, id] of SLAYERS) if (member.slayers?.[id]) put(boss, member.slayers[id].xp || 0, bosses[boss][0]);
    const { types, classes } = member.dungeons || {};
    if (has(types?.catacombs?.experience)) {
      put('Catacombs', types.catacombs.experience, dungeonSums, 50);
      list.at(-1).total = Math.floor(types.catacombs.experience);
    }
    for (const [name, { experience = 0 }] of Object.entries(classes || {})) put(words(name), experience, dungeonSums, 50);
    return list;
  }

  function petId({ type, tier }) {
    const best = TIERS.indexOf(tier);
    const ids = [best, 5, 4, 3, 2, 1, 0].map((rarity) => `${type};${rarity}`);
    return ids.find((id) => library[id]) || ids[0];
  }

  function picture(item, id) {
    if (item.skin && (!id || item.reskinned)) return face(item.skin);
    return itemLibrary.pic(id || 'book');
  }

  // ---- Item slots and their tooltip ----

  // Text with Minecraft's color codes.
  function colored(text) {
    const line = el('span');
    let color = 'white';
    let bold = false;
    for (const part of String(text).split(/(§.)/)) {
      if (/^§.$/.test(part)) {
        const code = part[1].toLowerCase();
        if (COLORS[code]) [color, bold] = [COLORS[code], false];
        else if (code === 'l') bold = true;
        else if (code === 'r') [color, bold] = ['white', false];
      } else if (part) add(line, bold ? 'b' : 'span', `kw-${color}`, part.replace(/[\ue000-\uf8ff]/g, ''));
    }
    return line;
  }

  const tip = el('div', 'player-tip');
  tip.setAttribute('role', 'tooltip');
  tip.id = 'playerTip';
  tip.hidden = true;
  document.body.append(tip);
  document.addEventListener('scroll', () => { tip.hidden = true; }, true);

  function showTip(target, item) {
    tip.replaceChildren(colored(item.name), ...item.lore.map(colored));
    if (item.value) add(tip, 'span', 'player-tip-value', `Value: ${whole(item.value)} coins`);
    tip.hidden = false;
    const box = target.getBoundingClientRect();
    const right = box.right + 10;
    const left = right + tip.offsetWidth > innerWidth - 8 ? box.left - tip.offsetWidth - 10 : right;
    tip.style.left = `${Math.max(8, left)}px`;
    tip.style.top = `${Math.max(8, Math.min(box.top, innerHeight - tip.offsetHeight - 8))}px`;
  }

  function slot(item) {
    if (!item) return el('span', 'player-slot');
    const id = libraryId(item);
    const button = el('button', 'player-slot');
    button.append(picture(item, id));
    if (item.count > 1) add(button, 'span', 'player-count', item.count);
    button.setAttribute('aria-label', stripMc(item.name) + (item.count > 1 ? ` × ${item.count}` : ''));
    button.setAttribute('aria-describedby', tip.id);
    const code = /§([0-9a-f])/.exec(item.name)?.[1];
    if (code) button.classList.add(`kw-${COLORS[code]}`); // The border takes the color of the rarity.
    if (id) {
      button.dataset.libraryItem = id;
      button.onclick = () => itemLibrary.open(id);
    }
    button.onpointerenter = button.onfocus = () => showTip(button, item);
    button.onpointerleave = button.onblur = () => { tip.hidden = true; };
    return button;
  }

  function slots(items, columns = 9) {
    const grid = el('div', 'player-slots');
    grid.style.setProperty('--columns', columns);
    grid.append(...items.map(slot));
    return grid;
  }

  const worth = (items) => items.reduce((sum, item) => sum + (item?.value || 0), 0);

  // ---- Levels ----

  // sums: the XP needed in total for each level.
  function level(xp, sums, cap = sums.length) {
    let reached = 0;
    while (reached < cap && xp >= sums[reached]) reached++;
    const before = reached ? sums[reached - 1] : 0;
    const max = reached >= cap;
    return { level: reached, max, part: max ? 1 : (xp - before) / (sums[reached] - before), left: max ? 0 : sums[reached] - xp };
  }

  const running = (steps) => {
    let sum = 0;
    return steps.map((step) => (sum += step));
  };
  const dungeonSums = running([...cata, ...Array(50).fill(DUNGEON_XP_AFTER_50)]);
  const treeSums = running(TREE_XP);

  function skillLevel(id, member) {
    const sums = skills[id].levels.map((step) => step.totalExpRequired);
    const caps = {
      FARMING: 50 + (member.farmingCap || 0),
      TAMING: 50 + (member.tamingCap || 0),
      FORAGING: 50 + (member.experience.SKILL_FORAGING_extra_level_cap || 0),
    };
    return level(member.experience[`SKILL_${id}`] || 0, sums, Math.min(sums.length, caps[id] ?? sums.length));
  }

  function levelRow(name, icon, result, xp) {
    const row = el('div', `player-level${result.max ? ' player-max' : ''}`);
    row.title = `${whole(xp)} XP${result.max ? '' : ` · ${whole(result.left)} to level ${result.level + 1}`}`;
    if (icon) row.append(itemLibrary.pic(icon));
    const text = add(row, 'div');
    const head = add(text, 'div', 'progresshead');
    add(head, 'span', '', name);
    add(head, 'strong', '', String(result.level));
    const bar = add(text, 'div', 'bar');
    add(bar, 'div').style.width = `${result.part * 100}%`;
    return row;
  }

  // ---- Stats tab ----

  function panel(title, note) {
    const root = el('section', 'panel');
    const head = add(root, 'div', 'progresshead');
    add(head, 'h2', '', title);
    if (note) add(head, 'span', 'small', note);
    return root;
  }

  function hidden(root, what) {
    add(root, 'p', 'small', `${shown.name} hides ${what} in their SkyBlock API settings.`);
    return root;
  }

  function facts(list) {
    const box = el('dl', 'player-facts');
    for (const [name, value] of list) {
      if (!has(value)) continue;
      const row = add(box, 'div');
      add(row, 'dt', '', name);
      add(row, 'dd', '', value);
    }
    return box;
  }

  function tiles() {
    const { member, networth, bank } = shown;
    const { currencies = {}, profile, leveling } = member;
    const row = el('div', 'player-tiles');
    const tile = (name, value, note, title) => {
      const box = add(row, 'div', 'panel');
      add(box, 'div', 'eyebrow', name);
      add(box, 'strong', '', value);
      if (note) add(box, 'div', 'small', note);
      if (title) box.title = title;
    };
    const partly = !shown.items.inventory;
    if (networth) tile('Networth', short(networth.total), partly ? 'Without hidden items' : `${short(networth.unsoulbound)} unsoulbound`, `${whole(networth.total)} coins`);
    else tile('Networth', '—', 'Prices could not be loaded');
    if (has(bank)) tile('Bank', short(bank), shown.profile.members > 1 ? 'Shared by the co-op' : 'coins', `${whole(bank)} coins`);
    else tile('Bank', 'Hidden', 'Or not opened yet');
    if (profile.bank_account) tile('Personal bank', short(profile.bank_account), 'coins', `${whole(profile.bank_account)} coins`);
    tile('Purse', has(currencies.coin_purse) ? short(currencies.coin_purse) : '—', 'coins', has(currencies.coin_purse) ? `${whole(currencies.coin_purse)} coins` : '');
    if (has(leveling.experience)) tile('SkyBlock level', String(Math.floor(leveling.experience / 100)), `${Math.floor(leveling.experience % 100)} / 100 XP`);
    if (member.magicalPower) tile('Magical power', whole(member.magicalPower), member.power ? words(member.power) : 'Highest reached');
    return row;
  }

  function skillsPanel() {
    const { member } = shown;
    if (!member.experience) return hidden(panel('Skills'), 'skills');
    const levels = Object.keys(skills).map((id) => [id, skillLevel(id, member)]);
    const counted = levels.filter(([id]) => !['RUNECRAFTING', 'SOCIAL'].includes(id));
    const average = counted.reduce((sum, [, { level: number }]) => sum + number, 0) / counted.length;
    const root = panel('Skills', `Average ${average.toFixed(1)}`);
    const grid = add(root, 'div', 'player-levels');
    const icons = {
      FARMING: 'WHEAT', MINING: 'DIAMOND_PICKAXE', COMBAT: 'DIAMOND_SWORD', FORAGING: 'GOLD_AXE', FISHING: 'FISHING_ROD',
      ENCHANTING: 'ENCHANTED_BOOK', ALCHEMY: 'POTION', CARPENTRY: 'WORKBENCH', RUNECRAFTING: 'MAGMA_CREAM', SOCIAL: 'EMERALD',
      TAMING: 'BONE', HUNTING: 'PRISMARINE_SHARD',
    };
    for (const [id, result] of levels) grid.append(levelRow(skills[id].name, icons[id], result, member.experience[`SKILL_${id}`] || 0));
    return root;
  }

  function networthPanel() {
    const root = panel('Networth', 'SkyHelper prices');
    const { networth, member, bank } = shown;
    if (!networth) {
      add(root, 'p', 'small', 'The prices could not be loaded. Refresh to try again.');
      return root;
    }
    const names = { enderchest: 'Ender chest', storage: 'Backpacks', inventory: 'Inventory', museum: 'Museum' };
    const coins = (bank || 0) + (member.currencies?.coin_purse || 0) + (member.profile.bank_account || 0);
    const groups = [...networth.groups, { name: 'Coins', total: coins, top: [] }].sort((a, b) => b.total - a.total);
    for (const { name, total, top } of groups) {
      if (!total) continue;
      const row = add(root, 'details', 'player-worth');
      const head = add(row, 'summary');
      add(head, 'span', '', names[name] || words(name));
      add(head, 'span', 'small', `${((total / networth.total) * 100).toFixed(1)}%`);
      add(head, 'strong', '', short(total)).title = `${whole(total)} coins`;
      const list = add(row, 'ul');
      for (const item of top) {
        const line = add(list, 'li');
        line.append(el('span', '', stripMc(item.name) + (item.count > 1 ? ` × ${fmt(item.count)}` : '')), el('span', '', short(item.price)));
      }
      if (!top.length) add(list, 'li', '', 'Bank and purse');
    }
    return root;
  }

  function slayersPanel() {
    const root = panel('Slayers');
    const { slayers } = shown.member;
    if (!slayers || !Object.keys(slayers).length) {
      add(root, 'p', 'small', 'No Slayer data.');
      return root;
    }
    for (const [boss, id, icon] of SLAYERS) {
      const xp = slayers[id]?.xp || 0;
      const row = levelRow(words(boss), icon, level(xp, bosses[boss][0]), xp);
      const kills = bosses[boss][1].map((_, tier) => slayers[id]?.[`boss_kills_tier_${tier}`] || 0);
      add(row.lastChild, 'div', 'small', `${whole(xp)} XP · ${kills.map((count, tier) => `T${tier + 1}: ${fmt(count)}`).join(' · ')}`);
      root.append(row);
    }
    return root;
  }

  const time = (ms) => `${Math.floor(ms / 60_000)}:${String(Math.floor((ms % 60_000) / 1000)).padStart(2, '0')}`;

  function dungeonsPanel() {
    const { dungeons } = shown.member;
    const normal = dungeons?.types?.catacombs;
    const root = panel('Dungeons', dungeons?.selected && `Class: ${words(dungeons.selected)}`);
    if (!has(normal?.experience)) {
      add(root, 'p', 'small', 'Not played yet.');
      return root;
    }
    const grid = add(root, 'div', 'player-levels');
    grid.append(levelRow('Catacombs', 'WITHER_CATALYST', level(normal.experience, dungeonSums), normal.experience));
    for (const [name, { experience = 0 }] of Object.entries(dungeons.classes || {})) {
      grid.append(levelRow(words(name), null, level(experience, dungeonSums, 50), experience));
    }
    const runs = [];
    for (const [type, letter] of [['catacombs', 'F'], ['master_catacombs', 'M']]) {
      const data = dungeons.types[type];
      for (const [floor, count] of Object.entries(data?.tier_completions || {})) {
        if (!/^\d$/.test(floor) || !count) continue; // There is a total as well.
        const best = data.fastest_time_s_plus?.[floor] ?? data.fastest_time_s?.[floor] ?? data.fastest_time?.[floor];
        const grade = has(data.fastest_time_s_plus?.[floor]) ? 'S+' : has(data.fastest_time_s?.[floor]) ? 'S' : '';
        runs.push([floor === '0' ? 'Entrance' : letter + floor, fmt(count), best ? `${time(best)} ${grade}` : '—']);
      }
    }
    if (dungeons.secrets) root.append(facts([['Secrets found', fmt(dungeons.secrets)]]));
    if (runs.length) {
      const table = add(root, 'table', 'kat-table player-runs');
      const head = add(add(table, 'thead'), 'tr');
      for (const title of ['Floor', 'Runs', 'Fastest']) add(head, 'th', '', title).scope = 'col';
      const body = add(table, 'tbody');
      for (const cells of runs) {
        const line = add(body, 'tr');
        for (const cell of cells) add(line, 'td', '', cell);
      }
    }
    return root;
  }

  function miningPanel() {
    const { trees, mining = {} } = shown.member;
    const root = panel('Mining and foraging');
    const progress = shown.member.hotmProgress || { xp: trees.mining || 0 };
    const xp = progress.xp;
    const hotmTier = xp > 0 || !progress.estimate ? level(xp, treeSums).level : progress.estimate;
    if (xp > 0 || !progress.estimate) {
      root.append(levelRow('Heart of the Mountain', 'DIAMOND_PICKAXE', level(xp, treeSums), xp));
    } else {
      // Hypixel left out the XP, so the tier comes from the perks and powder.
      const tier = progress.estimate;
      const row = levelRow('Heart of the Mountain', 'DIAMOND_PICKAXE', { level: tier, max: tier >= 10, part: tier / 10, left: 0 }, 0);
      row.title = 'Estimated from the unlocked perks and powder, because Hypixel does not show this player’s HOTM XP.';
      row.querySelector('strong').textContent = `~${tier}`;
      root.append(row);
    }
    const hotm = shown.member.hotm || [];
    if (hotm.length && window.hotmImport) {
      const row = add(root, 'div', 'player-hotm');
      for (const tree of hotm) {
        const label = `${shown.name}’s ${tree.name ? `“${tree.name}”` : `tree ${tree.slot}`}`;
        const button = add(row, 'button', '', `Load ${tree.name || `tree ${tree.slot}`} into HOTM Calculator`);
        button.type = 'button';
        button.title = `${Object.keys(tree.nodes).length} perks${tree.active ? ' · the tree in use' : ''}`;
        if (tree.active) button.classList.add('player-main');
        button.onclick = () => window.hotmImport(tree.nodes, label, { hotm: hotmTier, core: tree.nodes.core_of_the_mountain || 0 });
      }
    }
    const powder = (name) => {
      const total = (mining[`powder_${name}`] || 0) + (mining[`powder_spent_${name}`] || 0);
      return total ? `${whole(total)} (${whole(mining[`powder_${name}`] || 0)} left)` : null;
    };
    if (trees.foraging) add(root, 'p', 'small', `Heart of the Forest: ${whole(trees.foraging)} XP`);
    root.append(facts([['Mithril powder', powder('mithril')], ['Gemstone powder', powder('gemstone')], ['Glacite powder', powder('glacite')]]));
    return root;
  }

  function morePanel() {
    const { member } = shown;
    const { stats, currencies, profile } = member;
    const essence = Object.entries(currencies?.essence || {}).filter(([, { current }]) => current);
    const root = panel('More');
    root.append(facts([
      ['Joined', profile.first_join && new Date(profile.first_join).toLocaleDateString()],
      ['Fairy souls', has(member.fairySouls) ? fmt(member.fairySouls) : null],
      ['Unique minions crafted', member.minions && fmt(member.minions)],
      ['Highest critical hit', stats?.highestCrit && short(stats.highestCrit)],
      ['Mobs killed', stats?.kills?.total && fmt(stats.kills.total)],
      ['Deaths', has(member.deaths) ? fmt(member.deaths) : null],
      ['Sea creatures killed', stats?.seaCreatures && fmt(stats.seaCreatures)],
      ['Items fished', stats?.fished && fmt(stats.fished)],
      ['Motes', currencies?.motes_purse && whole(currencies.motes_purse)],
      ...essence.map(([name, { current }]) => [`${words(name)} essence`, fmt(current)]),
    ]));
    return root;
  }

  function collectionsPanel() {
    const { collection } = shown.member;
    const root = panel('Collections', shown.profile.members > 1 && 'Only this player’s part');
    if (!collection) return hidden(root, 'collections');
    for (const { name, items } of Object.values(window.GUIDES_DB.cols)) {
      const found = Object.entries(items).filter(([id]) => collection[id]).sort(([a], [b]) => collection[b] - collection[a]);
      if (!found.length) continue;
      const group = add(root, 'details', 'player-worth');
      const head = add(group, 'summary');
      add(head, 'span', '', name);
      add(head, 'strong', '', `${found.length} / ${Object.keys(items).length}`);
      const list = add(group, 'ul');
      for (const [id, item] of found) add(list, 'li').append(el('span', '', item.name), el('span', '', fmt(collection[id])));
    }
    return root;
  }

  function statsTab() {
    const columns = el('div', 'player-columns');
    const left = add(columns, 'div');
    const right = add(columns, 'div');
    left.append(skillsPanel(), dungeonsPanel(), collectionsPanel());
    right.append(networthPanel(), slayersPanel(), miningPanel(), morePanel());
    return [tiles(), columns];
  }

  // ---- Items tab ----

  const STORAGE = [
    ['inventory', 'Inventory'], ['enderChest', 'Ender chest'], ['backpacks', 'Backpacks'], ['vault', 'Personal vault'],
    ['accessories', 'Accessories'], ['wardrobe', 'Wardrobe'], ['quiver', 'Quiver'], ['fishing', 'Fishing bag'], ['potions', 'Potion bag'], ['sacks', 'Sack of sacks'],
  ];

  function container(title, items, columns) {
    const box = el('div', 'player-container');
    const head = add(box, 'div', 'progresshead');
    add(head, 'h3', '', title);
    add(head, 'span', 'small', worth(items) ? `Worth ${short(worth(items))}` : items.some(Boolean) ? '' : 'Empty');
    box.append(slots(items, columns));
    return box;
  }

  function pages(title, items) {
    const list = [];
    for (let from = 0; from < items.length; from += 45) list.push(container(`${title} ${from / 45 + 1}`, items.slice(from, from + 45)));
    return list;
  }

  function storageContent(root) {
    const data = shown.items[storage];
    const name = STORAGE.find(([id]) => id === storage)[1];
    if (!data) {
      // Hypixel leaves out what is hidden and what was never used, and does not say which one it is.
      add(root, 'p', 'small', shown.items.inventory ? `${shown.name} has no ${name.toLowerCase()} on this profile.` : `${shown.name} hides their items in their SkyBlock API settings.`);
      return;
    }
    const grid = add(root, 'div', 'player-containers');
    if (storage === 'inventory') grid.append(container('Inventory', [...data.slice(9), ...data.slice(0, 9)])); // The hotbar comes first.
    else if (storage === 'enderChest') grid.append(...pages('Page', data));
    else if (storage === 'backpacks') grid.append(...data.map(({ slot: number, items }) => container(`Backpack ${number}`, items)));
    else if (storage === 'wardrobe') grid.append(...data.map(({ slot: number, items }) => container(`Set ${number}`, items, 4)));
    else grid.append(...(data.length > 45 ? pages('Page', data) : [container(name, data)]));
    if (!grid.children.length) add(root, 'p', 'small', 'Empty.');
  }

  function itemsTab() {
    const worn = panel('Armor and equipment');
    const { armor, equipment } = shown.items;
    if (armor || equipment) {
      const row = add(worn, 'div', 'player-containers');
      if (armor) row.append(container('Armor', armor, 4));
      if (equipment) row.append(container('Equipment', equipment, 4));
    } else hidden(worn, 'their items');

    const root = panel('Storage');
    const bar = add(root, 'div', 'player-tabs');
    for (const [id, name] of STORAGE) {
      const button = add(bar, 'button', '', name);
      button.setAttribute('aria-pressed', String(storage === id));
      button.onclick = () => {
        storage = id;
        draw();
      };
    }
    storageContent(root);
    add(root, 'p', 'small', 'Point at an item to see its stats and value. Click it to open its page in the planner.');
    return [worn, root];
  }

  // ---- Pets tab ----

  function petsTab() {
    const root = panel('Pets', shown.pets.length ? `${shown.pets.length} · worth ${short(worth(shown.pets))}` : '');
    if (!shown.pets.length) add(root, 'p', 'small', 'No pets.');
    const grid = add(root, 'div', 'player-pets');
    const order = (pet) => [pet.active, TIERS.indexOf(pet.tier), pet.level || 0];
    const sorted = [...shown.pets].sort((a, b) => {
      const [first, second] = [order(a), order(b)];
      const index = first.findIndex((value, i) => value !== second[i]);
      return index < 0 ? b.xp - a.xp : second[index] - first[index];
    });
    for (const pet of sorted) {
      const id = petId(pet);
      const card = add(grid, 'button', 'player-pet');
      card.append(itemLibrary.pic(id));
      const text = add(card, 'span');
      add(text, 'strong', `kw-${COLORS[TIER_COLORS[pet.tier]] || 'white'}`, words(pet.type));
      const details = [pet.level && `Level ${pet.level}`, pet.held && (library[pet.held]?.n || words(pet.held.replace(/^PET_ITEM_/, ''))), pet.value && short(pet.value)];
      add(text, 'span', 'small', details.filter(Boolean).join(' · '));
      if (pet.active) add(card, 'span', 'tag', 'Active');
      if (library[id]) {
        card.dataset.libraryItem = id;
        card.onclick = () => itemLibrary.open(id);
      } else card.disabled = true;
    }
    return [root];
  }

  // ---- The page ----

  const TABS = { stats: ['Stats', statsTab], items: ['Items', itemsTab], pets: ['Pets', petsTab] };

  function playerHead() {
    const root = el('section', 'panel player-head');
    root.append(face(shown.skin));
    const text = add(root, 'div');
    add(text, 'h2', '', shown.name);
    add(text, 'div', 'small', `Loaded at ${new Date(shown.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
    const tools = add(root, 'div', 'player-tools');
    const choose = add(tools, 'select');
    choose.setAttribute('aria-label', 'Profile');
    const modes = { ironman: 'Ironman', island: 'Stranded', bingo: 'Bingo' };
    for (const { id, name, mode, selected } of shown.profiles) {
      choose.add(new Option([name, modes[mode], selected && 'last played'].filter(Boolean).join(' · '), id));
    }
    choose.value = shown.profile.id;
    choose.onchange = () => {
      wanted = { name: shown.uuid, profile: choose.value };
      load();
    };
    const mark = add(tools, 'button', '', isMarked(shown.uuid) ? '★ Marked' : '☆ Mark player');
    mark.setAttribute('aria-pressed', String(isMarked(shown.uuid)));
    mark.onclick = () => toggleMark(shown);
    const refresh = add(tools, 'button', '', 'Refresh');
    refresh.onclick = () => {
      wanted = { name: shown.uuid, profile: shown.profile.id };
      load(true);
    };
    for (const control of [choose, refresh]) control.disabled = loading;
    return root;
  }

  function draw() {
    tip.hidden = true;
    const head = el('header', 'hero');
    add(head, 'h1', '', 'Player inspector');
    add(head, 'p', '', 'Stats, networth and items of any SkyBlock player.');

    const form = el('form', 'player-search');
    const input = add(form, 'input', 'search');
    input.placeholder = 'Minecraft name…';
    input.setAttribute('aria-label', 'Minecraft name');
    input.maxLength = 16;
    input.spellcheck = false;
    input.autocomplete = 'off';
    const typed = view.querySelector('.player-search input');
    input.value = typed?.value || '';
    const keepFocus = typed && typed === document.activeElement;
    add(form, 'button', 'player-main', 'Show player');
    form.onsubmit = (event) => {
      event.preventDefault();
      open(input.value);
    };
    if (hasKey || (hasKey === false && !needsKey)) {
      const keyButton = add(form, 'button', '', 'API key');
      keyButton.type = 'button';
      keyButton.setAttribute('aria-expanded', String(keyOpen));
      keyButton.onclick = () => {
        keyOpen = !keyOpen;
        draw();
      };
    }

    const parts = [head, form, markedPlayers()];
    if (!api) parts.push(el('p', 'panel', 'The player inspector only works in the Windows app.'));
    if (error) {
      const message = el('p', 'panel player-error', ERRORS[error] || ERRORS.unknown);
      message.setAttribute('role', 'alert');
      parts.push(message);
    }
    if (api && ((hasKey === false && needsKey) || (hasKey !== null && keyOpen))) parts.push(keyPanel());
    if (loading) {
      const status = el('p', 'small', 'Loading the player…');
      status.setAttribute('role', 'status');
      parts.push(status);
    }
    if (shown) {
      const bar = el('div', 'player-tabs');
      for (const [id, [name]] of Object.entries(TABS)) {
        const button = add(bar, 'button', '', name);
        button.setAttribute('aria-pressed', String(tab === id));
        button.onclick = () => {
          tab = id;
          draw();
        };
      }
      const body = el('div', loading ? 'player-body player-loading' : 'player-body');
      body.append(...TABS[tab][1]());
      parts.push(playerHead(), bar, body);
    }
    view.replaceChildren(...parts);
    if (keepFocus) input.focus();
  }

  api?.hasKey().then(({ value }) => {
    hasKey = value.saved;
    needsKey = value.needed;
    refreshPage();
  });

  const renderPage = v7Render;
  v7Render = function () {
    if (v7Page === 'player') draw();
    else renderPage();
  };

  const renderAll = render;
  render = function () {
    tip.hidden = true; // Its item may be gone.
    renderAll();
  };

  return {
    keyPanel, // For js/museum.js.
    // For js/profile-sync.js.
    face, stockId, levels, explain: (code) => ERRORS[code] || ERRORS.unknown,
    // For js/history.js: the opened player, and how to go back to one.
    get: () => (wanted ? { ...wanted } : null),
    set: (player) => {
      const before = wanted;
      wanted = player ? { ...player } : null;
      if (JSON.stringify(before) === JSON.stringify(wanted)) return;
      turn++;
      loading = false;
      error = null;
      shown = null;
      if (wanted) load();
    },
  };
})();
