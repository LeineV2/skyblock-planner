// The pinned recipes in the order you want them. Your items go to the first recipe, and the next ones only get
// what is left, so an item that two recipes need never counts twice.
const pinPriority = (() => {
  const { items: library } = window.GUIDES_DB;
  const COINS = 'COINS';
  const idOf = (name) => (name === 'Coins' ? COINS : itemValues.idOf(name));
  const nameOf = (id) => (id === COINS ? 'Coins' : library[id]?.n || id);
  const routes = (id) => (library[id]?.routes || []).filter(([type]) => type === 'crafting' || type === 'forge');

  function ingredients(route) {
    const sum = new Map();
    for (const [id, count] of route[2].filter(Boolean)) sum.set(id, (sum.get(id) || 0) + count);
    return [...sum];
  }

  // Recipes with one ingredient, like Enchanted Diamond Block from Enchanted Diamonds.
  const simple = new Map();
  function simpleRoutes(id) {
    if (!simple.has(id)) {
      simple.set(id, routes(id).map((route) => ({ makes: route[1], from: ingredients(route) }))
        .filter(({ from }) => from.length === 1)
        .map(({ makes, from: [[from, count]] }) => ({ makes, from, count })));
    }
    return simple.get(id);
  }

  // An item and everything it can be made from through simple recipes.
  function family(id, found = new Set()) {
    if (found.has(id)) return found;
    found.add(id);
    for (const { from } of simpleRoutes(id)) family(from, found);
    return found;
  }

  // ---- The items that are still free ----

  function openStock(counts) {
    const left = new Map(Object.entries(counts));
    let log = []; // [id, change], to undo a try and to know what a recipe uses.
    const change = (id, by) => {
      if (!by) return;
      left.set(id, (left.get(id) || 0) + by);
      log.push([id, by]);
    };
    const undoTo = (mark) => {
      while (log.length > mark) {
        const [id, by] = log.pop();
        left.set(id, left.get(id) - by);
      }
    };

    // Takes up to `need` of the item itself.
    function direct(id, need) {
      const got = Math.min(need, Math.max(0, left.get(id) || 0));
      change(id, -got);
      return got;
    }

    // Takes up to `need` of an item, and makes missing ones from simpler items. Returns how many there are.
    function take(id, need, made, path = []) {
      let got = direct(id, need);
      for (const { makes, from, count } of simpleRoutes(id)) {
        if (got >= need || from === id || path.includes(from)) continue;
        const mark = log.length;
        const available = take(from, Infinity, null, [...path, id]);
        undoTo(mark);
        const times = Math.min(Math.ceil((need - got) / makes), Math.floor(available / count));
        if (!times) continue;
        take(from, times * count, made, [...path, id]);
        made?.add(id);
        const useful = Math.min(need - got, times * makes);
        change(id, times * makes - useful); // One craft can make more than needed.
        got += useful;
      }
      return got;
    }

    return {
      take,
      direct,
      used() { // Since the last call.
        const sum = new Map();
        for (const [id, by] of log) sum.set(id, (sum.get(id) || 0) - by);
        log = [];
        return sum;
      },
    };
  }

  // ---- The pinned recipes ----

  // A pin comes from a planner recipe, a marked planner item or the item library.
  // The same item from two of them is one entry.
  function entries() {
    const list = [];
    const add = (key, name, id, tree, open, unpin) => {
      const same = list.find((entry) => id && entry.id === id);
      if (same) {
        const unpinFirst = same.unpin;
        same.keys.push(key);
        same.unpin = () => { unpinFirst(); unpin(); };
      } else list.push({ keys: [key], name, id, tree, open, unpin });
    };
    for (const name of state.pins) {
      add(`recipe:${name}`, name, idOf(name), () => build(name).root, () => select(name), () => { state.pins = state.pins.filter((pin) => pin !== name); });
    }
    for (const name of state.bookmarks || []) {
      const id = idOf(name);
      if (lists('mark', name)) add(`mark:${name}`, name, id, () => libraryTree(id), () => v7Detail(name), () => { state.bookmarks = state.bookmarks.filter((mark) => mark !== name); });
    }
    for (const pin of state.atlas9?.pins || []) {
      const id = GUIDES_DB.alias[pin] || pin;
      if (lists('item', id)) add(`item:${id}`, nameOf(id), id, () => libraryTree(id), () => itemLibrary.open(id), () => { if (itemLibrary.isPinned(id)) itemLibrary.togglePin(id); });
    }
    const order = Array.isArray(state.pinOrder) ? state.pinOrder : [];
    const place = ({ keys }) => {
      const found = keys.map((key) => order.indexOf(key)).filter((index) => index >= 0);
      return found.length ? Math.min(...found) : Infinity; // New pins go last.
    };
    return list.map((entry) => [entry, place(entry)]).sort(([, a], [, b]) => (a === b ? 0 : a - b)).map(([entry]) => entry);
  }

  // Whether a marked or saved item has a recipe and so belongs to the pinned recipes.
  const lists = (kind, key) => {
    const id = kind === 'mark' ? idOf(key) : key;
    return Boolean(id && routes(id).length);
  };

  function libraryTree(id) {
    const [route] = routes(id);
    const children = ingredients(route).map(([from, num], index) => ({ n: nameOf(from), item: from, num, id: `r.${index}`, children: [] }));
    return { n: nameOf(id), num: 1, id: 'r', children };
  }

  const isRecipe = (entry) => entry.keys[0].startsWith('recipe:');
  const planned = (entry) => isRecipe(entry) && D[entry.name];

  // Gear counts as finished once the player has it. Materials don't: you can need more of them.
  function ownsGear(name, id = idOf(name)) {
    if (!id || !profileSync.current()) return false;
    const recipe = D[name];
    if (!recipe) return profileSync.isGear(id) && profileSync.owns(id);
    if (['Intermediate Materials', 'Upgrades', 'Omelettes'].includes(recipe.group) && !recipe.pet && !installedPart(id)) return false;
    // A later upgrade was made from this one.
    return profileSync.owns(id) || Object.keys(D).some((next) => D[next].prev === name && ownsGear(next));
  }
  const installedPart = (id) => profileSync.current().installed.includes(id);

  // Fills one recipe from the stock. nodes: node id -> { have, covered }, as js/planner.js shows them.
  function fill(entry, stock) {
    const root = entry.tree();
    const checks = planned(entry) ? getChecks(entry.name) : {};
    const nodes = new Map();
    const missing = new Map();
    const made = new Set();
    let ticked = 0;

    function need(node, count) {
      const id = node.item || idOf(node.n);
      const leaves = leafNodes(node);
      if (leaves.every((leaf) => checks[leaf.id])) {
        ticked += leaves.length;
        nodes.set(node.id, { have: node.num, covered: false });
        return true;
      }
      const leaf = !node.children.length;
      const got = !id ? 0 : leaf ? stock.take(id, count, made) : stock.direct(id, count);
      const left = count - got;
      if (left <= 1e-9) return cover(node);
      nodes.set(node.id, { have: node.num - left, covered: false });
      if (leaf) {
        missing.set(id || node.n, { id, name: node.n, count: (missing.get(id || node.n)?.count || 0) + left });
        return false;
      }
      // What is there already saves its share of the ingredients.
      return node.children.map((child) => need(child, (child.num * left) / node.num)).every(Boolean);
    }
    // An item that is there covers everything it is made of.
    function cover(node) {
      nodes.set(node.id, { have: node.num, covered: true });
      node.children.forEach(cover);
      return true;
    }

    const ready = root.children.map((child) => need(child, child.num)).every(Boolean);
    // A leaf that only has to cover a part counts as covered when nothing of it is missing.
    const leaves = leafNodes(root);
    for (const leaf of leaves) {
      const node = nodes.get(leaf.id);
      if (node && !checks[leaf.id] && node.have >= leaf.num - 1e-9) node.covered = true;
    }
    const done = leaves.filter((leaf) => checks[leaf.id] || nodes.get(leaf.id)?.covered).length;
    return { nodes, ready, missing: [...missing.values()], made: [...made], done, total: leaves.length, allTicked: ticked >= leaves.length };
  }

  function solve() {
    const counts = profileSync.current()?.stock || {};
    const stock = openStock(counts);
    const list = entries().map((entry) => {
      const finished = Boolean(planned(entry) && state.finished[entry.name]);
      const owned = !finished && ownsGear(entry.name, entry.id);
      // A finished recipe keeps nothing for itself.
      const result = fill(entry, finished || owned ? openStock(counts) : stock);
      return { ...entry, ...result, finished, owned, used: finished || owned ? new Map() : stock.used() };
    });
    for (const [index, entry] of list.entries()) {
      entry.alone = entry.ready || entry.finished || entry.owned || fill(entry, openStock(counts)).ready;
      // Which recipes above took items that this one is missing?
      entry.taken = entry.ready ? [] : entry.missing.flatMap(({ id }) => {
        const wanted = id ? family(id) : new Set();
        return list.slice(0, index).flatMap((before, at) => [...before.used]
          .filter(([used, count]) => count > 0 && wanted.has(used))
          .map(([used, count]) => ({ at, id: used, count })));
      }).filter((item, at, all) => all.findIndex((other) => other.at === item.at && other.id === item.id) === at);
    }
    return list;
  }

  function move(entry, to) {
    const list = entries();
    const from = list.findIndex(({ keys }) => keys[0] === entry.keys[0]);
    const target = Math.max(0, Math.min(list.length - 1, to));
    if (from < 0 || from === target) return;
    list.splice(target, 0, ...list.splice(from, 1));
    state.pinOrder = list.flatMap(({ keys }) => keys);
    save();
    render();
  }

  // ---- The cards ----

  const amount = (count, name) => `${fmt(Math.ceil(count - 1e-9))} ${name === 'Coins' ? 'coins' : `× ${name}`}`;

  function badge(entry) {
    if (entry.finished) return ['done', '✓ Marked complete'];
    if (entry.owned) return ['done', '✓ You own this'];
    if (entry.ready) return ['ready', entry.allTicked ? '✓ All materials ticked' : '✓ You can craft this'];
    if (entry.alone) return ['waiting', 'Only enough for the recipes above'];
    return null;
  }

  function card(entry, index, count) {
    const box = el('article', 'pin-card');
    box.dataset.pin = entry.keys[0];
    const head = box.appendChild(el('div', 'pin-head'));
    const place = head.appendChild(el('span', 'pin-place', String(index + 1)));
    place.title = `Priority ${index + 1}`;
    const state = badge(entry);
    head.append(el('span', `pin-state pin-${state?.[0] || 'missing'}`, state?.[1] || 'Not enough yet'));
    const order = head.appendChild(el('div', 'pin-order'));
    for (const [text, label, step] of [['↑', 'Higher', -1], ['↓', 'Lower', 1]]) {
      const button = order.appendChild(btn(text, () => {
        const key = entry.keys[0];
        move(entry, index + step);
        // The list was drawn again: stay on the same button.
        [...document.querySelectorAll('.pin-card')].find((other) => other.dataset.pin === key)?.querySelector(`[data-step="${step}"]`)?.focus();
      }));
      button.dataset.step = step;
      button.disabled = index + step < 0 || index + step >= count;
      button.title = `${label} priority`;
      button.setAttribute('aria-label', `${label} priority for ${entry.name}`);
    }

    const title = box.appendChild(el('h3', 'v713-pin-title', entry.name));
    title.prepend(itemIcon(entry.name));
    title.dataset.plannerItem = entry.name;
    title.onclick = entry.open;
    const percent = entry.finished || entry.owned ? 100 : entry.total ? Math.round((entry.done / entry.total) * 100) : 0;
    const row = box.appendChild(el('div', 'progresshead'));
    row.append(el('span', 'small', entry.finished || entry.owned ? '' : `${entry.done} / ${entry.total} materials`), el('strong', '', `${percent}%`));
    const bar = box.appendChild(el('div', 'bar'));
    bar.appendChild(el('div')).style.width = `${percent}%`;

    if (!entry.finished && !entry.owned) {
      const synced = profileSync.current();
      if (entry.ready && entry.made.length) box.append(el('div', 'small', `Make first: ${entry.made.map(nameOf).join(', ')}`));
      if (synced && entry.missing.length) {
        const list = box.appendChild(el('ul', 'pin-missing'));
        list.setAttribute('aria-label', `Still missing for ${entry.name}`);
        const first = entry.missing.slice(0, 5);
        for (const { name, count: left } of first) list.append(el('li', '', amount(left, name)));
        if (entry.missing.length > first.length) list.append(el('li', 'small', `and ${entry.missing.length - first.length} more`));
      }
      for (const { at, id, count: used } of entry.taken.slice(0, 3)) box.append(el('div', 'small pin-taken', `#${at + 1} gets ${amount(used, nameOf(id))}`));
    }
    const forge = forgeTimeLabel(entry.name);
    if (forge) box.append(forge);

    const actions = box.appendChild(el('div', 'pin-actions'));
    actions.append(btn('Open recipe →', entry.open), btn('Unpin', () => {
      entry.unpin();
      save();
      render();
    }));

    box.draggable = true;
    box.ondragstart = (event) => {
      event.dataTransfer.setData('text/plain', entry.name);
      event.dataTransfer.effectAllowed = 'move';
      dragged = entry;
      box.classList.add('pin-dragged');
    };
    box.ondragend = () => {
      dragged = null;
      box.classList.remove('pin-dragged');
    };
    box.ondragover = (event) => {
      if (!dragged) return;
      event.preventDefault();
      box.classList.add('pin-over');
    };
    box.ondragleave = () => box.classList.remove('pin-over');
    box.ondrop = (event) => {
      event.preventDefault();
      box.classList.remove('pin-over');
      if (dragged) move(dragged, index);
    };
    return box;
  }
  let dragged = null;

  function hint(list) {
    if (!profileSync.current()) return window.plannerPlayers ? 'Save your player name in the settings, and your items are counted here.' : '';
    const ready = list.map((entry, index) => [entry, index + 1]).filter(([entry]) => entry.ready && !entry.finished && !entry.owned);
    const text = ready.length === 0 ? 'You can’t craft any of these yet.'
      : ready.length === 1 ? `You can craft #${ready[0][1]} now.`
        : `You have enough for ${ready.map(([, place]) => `#${place}`).join(', ')} together.`;
    return `${text} Number 1 gets your items first.`;
  }

  function cards() {
    const list = solve();
    return { list, nodes: list.length ? [el('p', 'small pin-hint', hint(list)), ...list.map((entry, index) => card(entry, index, list.length))] : [] };
  }

  const drawHome = renderHome;
  renderHome = function () {
    drawHome();
    const grid = $('pinnedGrid');
    const { list, nodes } = cards();
    if (list.length) grid.querySelector('.empty-home')?.remove();
    grid.prepend(...nodes);
    const total = list.reduce((sum, entry) => sum + entry.total, 0);
    const done = list.reduce((sum, entry) => sum + (entry.finished || entry.owned ? entry.total : entry.done), 0);
    for (const [label, value] of [
      ['pinned', list.length],
      ['complete', list.filter((entry) => entry.finished || entry.owned).length],
      ['of materials', `${total ? Math.round((100 * done) / total) : 0}%`],
    ]) {
      const stat = $('homeStats').appendChild(el('div', 'panel stat'));
      stat.append(el('div', 'eyebrow', label), el('strong', '', value));
    }
  };

  const drawPinned = s78PinnedRender;
  s78PinnedRender = function () {
    drawPinned();
    const { list, nodes } = cards();
    const grid = el('div', 'pinned-grid');
    grid.append(...(list.length ? nodes : [el('p', 'small', 'No pinned recipes.')]));
    $('v7View').querySelector('h1').after(grid);
  };

  // ---- The recipe pages ----

  const unpinned = (name, player) => fill({ name, keys: [`recipe:${name}`], tree: () => build(name).root }, openStock(player.stock));

  // A pinned recipe shows its share by priority, any other one what all your items cover.
  recipeStock = (name) => {
    const player = profileSync.current();
    if (!player) return null;
    const pinned = state.pins.includes(name) && solve().find((entry) => entry.keys.includes(`recipe:${name}`));
    if (pinned) return pinned.nodes;
    return unpinned(name, player).nodes;
  };
  ownedInGame = (name) => ownsGear(name);

  function recipeLine(name) {
    const player = profileSync.current();
    if (!player) return null;
    const index = state.pins.includes(name) ? solve().findIndex((entry) => entry.keys.includes(`recipe:${name}`)) : -1;
    const entry = index < 0 ? { ...unpinned(name, player), finished: state.finished[name], owned: ownsGear(name) } : solve()[index];
    const [kind, text] = badge(entry) || ['missing', 'Something is still missing'];
    const line = el('div', `pin-state pin-${kind}`, text);
    if (index > 0) line.append(el('div', 'small', `Priority ${index + 1}: the pinned recipes above get your items first.`));
    return line;
  }

  const drawPage = render;
  render = function () {
    drawPage();
    $('recipeStock')?.remove();
    const line = page === 'recipe' && recipeLine(state.selected);
    if (!line) return;
    line.id = 'recipeStock';
    $('progDetail').after(line);
  };

  render();
  return { lists };
})();
