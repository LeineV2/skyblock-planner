// The museum: every item and set you can donate, the SkyBlock XP each one gives, and your progress.
// XP, categories and upgrades come with the items from Hypixel's item list.
(() => {
  const { items, alias } = window.GUIDES_DB;
  const { pic, open } = itemLibrary;
  const view = $('v7View');
  const CATEGORIES = {
    COMBAT: 'diamond_sword', FARMING: 'golden_hoe', MINING: 'diamond_pickaxe', FISHING: 'fishing_rod',
    FORAGING: 'golden_axe', DUNGEONEERING: 'trial_key', HUNTING: 'lead',
  };
  const PER_MILESTONE = 100;
  const MILESTONES = 40;
  // What a milestone gives on top of +1% Bits and +2% bank interest.
  const REWARDS = {
    3: 'Deluxe Bank Upgrade, Museum Appraisal Service', 5: 'Travel Scroll to Museum', 6: 'Super Deluxe Bank Upgrade', 8: 'The Hex',
    10: 'Dust the Fish, Premier Bank Upgrades, Shen’s Auction, Flower Minion XII recipe', 12: 'Collecting Top Hat Emblem',
    14: 'Luxurious Bank Upgrade', 18: 'Palatial Bank Upgrade', 20: 'Eon the Fish, Shen’s Special', 24: 'Golden Collecting Top Hat Emblem',
  };
  // Sets whose name in the game is not their id followed by "Armor".
  const SET_NAMES = {
    ARACHNE: "Arachne's Armor", ARMOR_OF_THE_PACK: 'Armor of the Pack', ARMOR_OF_YOG: 'Armor of Yog', BLOSSOM: 'Blossom Set',
    CHEAP_TUXEDO: 'Cheap Tuxedo', DIVER: "Diver's Armor", ELEGANT_TUXEDO: 'Elegant Tuxedo', FANCY_TUXEDO: 'Fancy Tuxedo',
    CRIMSON_HUNTER: 'Crimson Hunter Set', DIVAN: "Divan's Armor", DIVAN_EQUIPMENT: 'Pendant of Divan', ELEANOR: "Eleanor's Armor",
    END: 'Ender Armor', FARM_ARMOR: 'Haymaker Armor', FARM_SUIT: 'Farmhand Armor', FINWAVE: 'Finwave Set', FISHERMAN: 'Fisherman Set',
    FLAME_BREAKER: 'Flamebreaker Armor', FROZEN: 'Frozen Amulet', GEMSTONE: 'Gemstone Equipment', GILLSPLASH: 'Gillsplash Set',
    GROWTH: 'Armor of Growth', HONEYCOMB: 'Honeycomb Necklace', ICHTHYIC: 'Ichthyic Set', LOTUS: 'Peony Set', MANGROVE: 'Mangrove Equipment',
    MELON: 'Tater Armor', MINER_OUTFIT: 'Prospector Armor', MITHRIL: 'Mithril Equipment', MOLTEN: 'Molten Set', PARTY: 'Party Equipment',
    PERFECT_TIER_12: 'Perfect Armor - Tier XII', PERFECT_TIER_13: 'Perfect Armor - Tier XIII', PESTHUNTER: "Pesthunter's Set",
    POWER_WITHER: "Necron's Armor", PUMPKIN: 'Sprout Armor', ROSETTA: "Rosetta's Armor", SALMON_NEW: 'Salmon Armor',
    SEYMOUR: "Seymour's Special Armor", SPECKLED: 'Speckled Equipment', SPEED_WITHER: "Maxor's Armor", TANK_MINER: 'Miner Armor',
    TANK_WITHER: "Goldor's Armor", TITANIUM: 'Titanium Equipment', VANQUISHED: 'Vanquisher Set', WISE_WITHER: "Storm's Armor",
  };
  const SET_XP = { SPONGE: 5 }; // Hypixel lists 5 for some pieces and 6 for others. The museum gives 5.

  const words = (id) => id.toLowerCase().replaceAll('_', ' ').replace(/(^| )\w/g, (letter) => letter.toUpperCase());
  const clean = (name) => name.replace(/§./g, '');
  const add = (parent, tag, cls, text) => parent.appendChild(el(tag, cls, text));

  // ---- What can be donated ----

  const donations = new Map(); // The museum's id of an item or set -> what is known about it
  const byItem = new Map(); // Other ids of the same item, like the starred one from a dungeon -> the museum's id
  for (const [id, { museum_data: museum }] of Object.entries(items)) {
    if (!museum) continue;
    const sets = museum.armor_set_donation_xp;
    for (const [key, xp] of Object.entries(sets || { [id]: museum.donation_xp })) {
      if (!donations.has(key)) {
        const name = !sets ? clean(items[id].n) : SET_NAMES[key] || `${words(key.replace(/_ARMOR$/, ''))} Armor`;
        donations.set(key, { key, name, set: Boolean(sets), category: museum.category, xp: 0, ids: [], lower: [], upper: null });
      }
      const donation = donations.get(key);
      donation.xp = SET_XP[key] ?? Math.max(donation.xp, xp);
      donation.ids.push(id);
      donation.upper ??= museum.parent?.[key] || null;
    }
    for (const other of museum.mapped_item_ids || []) byItem.set(other, id);
  }
  for (const donation of donations.values()) {
    if (donations.has(donation.upper)) donations.get(donation.upper).lower.push(donation);
    else donation.upper = null;
    donation.ids = progression.sortBy(donation.ids, (id) => [progression.libraryPlace.get(id) ?? Infinity]);
  }
  const inOrder = progression.sortBy([...donations.values()], ({ ids, xp }) => [progression.libraryPlace.get(ids[0]) ?? Infinity, xp]);
  const xpOf = (list) => list.reduce((sum, { xp }) => sum + xp, 0);

  // ---- What is donated ----

  const ticked = () => (state.museum && typeof state.museum === 'object' ? state.museum : {});
  let synced = new Set(); // The museum's ids from the saved player's profile.
  function readSynced() {
    synced = new Set((profileSync.current()?.museum || []).map((id) => (donations.has(id) ? id : byItem.get(id) || alias[id] || id)));
  }

  const own = ({ key }) => synced.has(key) || ticked()[key] === true;
  // An upgrade counts for everything it is made from. This is the one that counts, or null.
  function through(donation) {
    for (let next = donations.get(donation.upper); next; next = donations.get(next.upper)) if (own(next)) return next;
    return null;
  }
  const isDone = (donation) => own(donation) || Boolean(through(donation));

  // The XP for donating this now, together with the earlier tiers that it also counts for.
  const gain = (donation) => (isDone(donation) ? 0 : donation.xp + donation.lower.reduce((sum, lower) => sum + gain(lower), 0));

  // Whether the player has all of it: for a set, one piece for every slot.
  function has({ ids }) {
    const slots = new Map();
    for (const id of ids) slots.set(items[id].category, slots.get(items[id].category) || Boolean(profileSync.count(id)));
    return [...slots.values()].every(Boolean);
  }

  // ---- The page ----

  const filter = { text: '', category: '', sort: 'path', open: false, have: false };
  const matches = (donation) => {
    const text = filter.text.trim().toLowerCase();
    return (!filter.category || donation.category === filter.category)
      && (!filter.open || !isDone(donation))
      && (!filter.have || (!isDone(donation) && has(donation)))
      && (!text || [donation.name, donation.key, ...donation.ids.map((id) => items[id].n)].join('\n').toLowerCase().includes(text));
  };

  function bar(label) {
    const root = el('div', 'bar');
    root.setAttribute('role', 'progressbar');
    root.setAttribute('aria-label', label);
    const fill = add(root, 'div');
    root.show = (now, max) => {
      const percent = Math.floor((now / max) * 100);
      root.setAttribute('aria-valuenow', percent);
      fill.style.width = `${percent}%`;
    };
    return root;
  }

  function summary() {
    const root = el('section', 'panel');
    const head = add(root, 'div', 'progresshead');
    add(head, 'h2', '', 'Progress');
    const count = add(head, 'strong', 'museum-count');
    const all = root.appendChild(bar('Museum XP'));
    const facts = add(root, 'div', 'museum-facts');
    const [xp, level, milestone] = ['SkyBlock XP', 'SkyBlock levels', 'Milestone'].map((name) => {
      const fact = add(facts, 'div');
      add(fact, 'div', 'small', name);
      return add(fact, 'strong');
    });
    const next = add(root, 'p', 'small museum-next');
    const source = add(root, 'p', 'small museum-source');
    const fold = add(root, 'details', 'fold9');
    add(fold, 'summary', '', 'All milestones and rewards');
    add(fold, 'p', 'small', `Every ${PER_MILESTONE} XP is a milestone. Each one gives +1% Bits and +2% bank interest. These give more:`);
    const list = add(fold, 'ul', 'museum-milestones');
    const rows = Object.entries(REWARDS).map(([number, reward]) => {
      const row = add(list, 'li');
      add(row, 'strong', '', `${number}`);
      add(row, 'span', '', reward);
      add(row, 'span', 'small', `${fmt(number * PER_MILESTONE)} XP`);
      return [Number(number), row];
    });
    const max = xpOf(inOrder);

    root.refresh = () => {
      const done = inOrder.filter(isDone);
      const now = xpOf(done);
      const reached = Math.min(MILESTONES, Math.floor(now / PER_MILESTONE));
      count.textContent = `${fmt(done.length)} / ${fmt(inOrder.length)} donated`;
      all.show(now, max);
      xp.textContent = `${fmt(now)} / ${fmt(max)}`;
      level.textContent = `${(now / 100).toFixed(2)} / ${(max / 100).toFixed(2)}`;
      milestone.textContent = `${reached} / ${MILESTONES}`;
      const left = (reached + 1) * PER_MILESTONE - now;
      next.textContent = now >= max
        ? 'Everything is donated.'
        : `${fmt(left)} XP to milestone ${reached + 1}: ${[REWARDS[reached + 1], '+1% Bits, +2% bank interest'].filter(Boolean).join(', ')}.`;
      for (const [number, row] of rows) row.classList.toggle('museum-done', number <= reached);
      const player = profileSync.current();
      source.textContent = player?.museum
        ? `Donated items come from ${player.profile.name}, your saved profile. You can also tick items yourself.`
        : 'Tick what you have donated. To fill it in by itself, save your player in the settings and add a Hypixel API key in the Player inspector.';
    };
    return root;
  }

  function categories(change) {
    const root = el('div', 'museum-categories');
    const cards = [['', 'gold_block', inOrder], ...Object.entries(CATEGORIES).map(([id, icon]) => [id, icon, inOrder.filter(({ category }) => category === id)])];
    const updates = cards.map(([id, icon, list]) => {
      const name = id ? words(id) : 'All';
      const button = add(root, 'button', 'museum-category');
      button.append(pic(icon), el('strong', '', name));
      const line = add(button, 'span', 'small');
      const progress = button.appendChild(bar(name));
      button.onclick = () => {
        filter.category = id;
        change();
      };
      return () => {
        const done = list.filter(isDone);
        line.textContent = `${done.length} / ${list.length} · ${fmt(xpOf(done))} / ${fmt(xpOf(list))} XP`;
        progress.show(xpOf(done), xpOf(list));
        button.setAttribute('aria-pressed', String(filter.category === id));
      };
    });
    root.refresh = () => { for (const update of updates) update(); };
    return root;
  }

  function donationRow(donation, change) {
    const row = el('div', 'museum-row');
    const box = add(row, 'input');
    box.type = 'checkbox';
    box.setAttribute('aria-label', `${donation.name} donated`);
    box.onchange = () => {
      state.museum = { ...ticked() };
      if (box.checked) state.museum[donation.key] = true;
      else delete state.museum[donation.key];
      save();
      change();
    };
    const [first] = donation.ids;
    const link = add(row, 'button', 'museum-item');
    link.append(pic(first));
    const text = add(link, 'span');
    add(text, 'strong', '', donation.name);
    const note = add(text, 'span', 'small');
    link.dataset.libraryItem = first;
    link.onclick = () => open(first);
    const pieces = add(row, 'div', 'museum-pieces');
    if (donation.ids.length > 1) for (const id of donation.ids) {
      const piece = add(pieces, 'button');
      piece.append(pic(id));
      piece.title = clean(items[id].n);
      piece.setAttribute('aria-label', piece.title);
      piece.dataset.libraryItem = id;
      piece.onclick = () => open(id);
    }
    const reward = add(row, 'div', 'museum-xp');
    add(reward, 'strong', '', `+${donation.xp} XP`);
    const more = add(reward, 'span', 'small');

    row.refresh = () => {
      const upgrade = through(donation);
      const done = own(donation) || Boolean(upgrade);
      const now = gain(donation);
      box.checked = done;
      box.disabled = synced.has(donation.key) || Boolean(upgrade);
      box.title = synced.has(donation.key) ? 'In your museum' : upgrade ? `Counts through ${upgrade.name}` : '';
      row.classList.toggle('museum-done', done);
      const ready = !done && has(donation);
      note.classList.toggle('museum-ready', ready);
      note.textContent = [
        words(donation.category),
        donation.ids.length > 1 ? `${donation.ids.length} pieces` : '',
        upgrade ? `Counts through ${upgrade.name}` : donation.upper && !done ? `${donations.get(donation.upper).name} counts for this too` : '',
        ready ? 'You have it, ready to donate' : '',
      ].filter(Boolean).join(' · ');
      more.textContent = now > donation.xp ? `+${now} with earlier tiers` : '';
    };
    return row;
  }

  function draw() {
    readSynced();
    const head = el('header', 'hero');
    head.append(el('h1', '', 'Museum'), el('p', '', 'Everything you can donate and the SkyBlock XP it gives. 100 XP is one SkyBlock level.'));

    const controls = el('div', 'kat-filter');
    const search = add(controls, 'input', 'search');
    search.type = 'search';
    search.placeholder = 'Find an item or a set…';
    search.setAttribute('aria-label', 'Find an item or a set');
    search.value = filter.text;
    const sort = add(controls, 'select');
    sort.setAttribute('aria-label', 'Order');
    for (const [id, name] of [['path', 'Progression path'], ['xp', 'Most XP first'], ['name', 'Name']]) sort.add(new Option(name, id));
    sort.value = filter.sort;
    const checkbox = (name, text) => {
      const label = add(controls, 'label', 'check9');
      const input = add(label, 'input');
      input.type = 'checkbox';
      input.checked = filter[name];
      input.onchange = () => { filter[name] = input.checked; fill(); };
      add(label, 'span', '', text);
      return label;
    };
    checkbox('open', 'Not donated yet');
    const have = checkbox('have', 'Ready to donate');
    have.title = 'Items you have on your saved profile and have not donated';
    const count = el('p', 'small museum-shown');
    count.setAttribute('role', 'status');
    const list = el('div', 'panel museum-list');

    // A tick only updates the rows, so that nothing jumps away under the mouse. A filter lists them anew.
    const refresh = () => {
      progress.refresh();
      cards.refresh();
      have.hidden = !profileSync.current() && !filter.have;
      for (const row of list.children) row.refresh?.();
      const left = found.filter((donation) => !isDone(donation));
      count.textContent = `${fmt(found.length)} ${found.length === 1 ? 'entry' : 'entries'} · ${fmt(xpOf(left))} XP left in this list`;
    };
    const progress = summary();
    let found = [];
    const fill = () => {
      found = inOrder.filter(matches);
      if (filter.sort === 'xp') found.sort((a, b) => b.xp - a.xp);
      if (filter.sort === 'name') found.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
      list.replaceChildren(...found.map((donation) => donationRow(donation, refresh)));
      if (!found.length) add(list, 'p', 'small', 'Nothing matches.');
      refresh();
    };
    const cards = categories(fill);
    search.oninput = () => { filter.text = search.value; fill(); };
    sort.onchange = () => { filter.sort = sort.value; fill(); };
    fill();

    v7Counters = [() => { // After a sync.
      readSynced();
      refresh();
    }];
    view.replaceChildren(head, progress, cards, controls, count, list, el('p', 'small', 'A set is donated as a whole. Special items can be donated too, but give no XP, so they are not listed.'));
  }

  const renderPage = v7Render;
  v7Render = function () {
    if (v7Page === 'museum') draw();
    else renderPage();
  };
})();
