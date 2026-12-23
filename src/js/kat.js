// Kat's pet care: what every rarity upgrade costs, and what each pet does at its first and last level.
(() => {
  const { items } = window.GUIDES_DB;
  const { pic, open } = itemLibrary;
  const view = $('v7View');
  const ORDER = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Mythic'];
  // The Taming level Kat asks for before she upgrades a pet to this rarity.
  const TAMING = { Uncommon: 1, Rare: 5, Epic: 10, Legendary: 20, Mythic: 25 };

  const petById = new Map();
  for (const [pet, { rarities }] of Object.entries(KAT_PETS)) {
    for (const { id } of Object.values(rarities)) petById.set(id.replace(/;\d$/, ''), pet);
  }

  const petOrder = progression.sortBy(Object.keys(KAT_PETS), (pet) => [progression.libraryPlace.get(Object.values(KAT_PETS[pet].rarities)[0].id) ?? Infinity]);

  const add = (parent, tag, cls, text) => parent.appendChild(el(tag, cls, text));
  const keyword = (color, text) => el('span', color ? `kw kw-${color}` : '', text);
  const upgrades = (pet) => Object.entries(KAT_PETS[pet].rarities).filter(([, row]) => row.kat);

  function rarity(name) {
    const label = el('span', 'v710-rname', name);
    label.dataset.rarity = name;
    return label;
  }

  function idOf(name) {
    const id = itemValues.idOf(name);
    return id && items[id] ? id : null;
  }

  function cost([coins, time, materials]) {
    const box = el('div', 'kat-cost');
    if (coins) add(box, 'span', 'kw kw-gold', `${fmt(coins)} coins`);
    for (const [name, amount] of materials) {
      const id = idOf(name);
      const button = add(box, 'button', 'kat-item');
      if (id) {
        button.append(pic(id));
        button.dataset.libraryItem = id;
        button.onclick = () => open(id);
      } else button.disabled = true;
      const text = add(button, 'span', '', `${fmt(amount)} × ${name}`);
      text.append(profileSync.owned(id, amount));
    }
    add(box, 'span', 'kat-time', `⏱ ${durationV5(time)}`);
    return box;
  }

  // ---- The tables ----

  function headRow(table, titles) {
    const row = add(add(table, 'thead'), 'tr');
    for (const title of titles) add(row, 'th', '', title).scope = 'col';
  }

  // One row with Kat's price for each step.
  function costRow(pet) {
    const row = el('tr', 'kat-pet');
    const steps = upgrades(pet);
    if (!steps.length) {
      const cell = add(row, 'td', 'small', 'Kat can’t upgrade this pet.');
      cell.colSpan = ORDER.length - 1;
      return row;
    }
    const special = steps.find(([name]) => !ORDER.includes(name));
    if (special) {
      const cell = add(row, 'td');
      cell.colSpan = ORDER.length - 1;
      cell.append(rarity(special[0]), cost(special[1].kat));
      return row;
    }
    for (const name of ORDER.slice(1)) {
      const cell = add(row, 'td');
      const step = steps.find(([to]) => to === name);
      if (step) cell.append(cost(step[1].kat));
      else cell.append(el('span', 'small', '–'));
    }
    return row;
  }

  function costHead(table, first) {
    headRow(table, [...first, ...ORDER.slice(1)]);
    [...table.tHead.rows[0].cells].slice(first.length).forEach((cell, i) => {
      cell.replaceChildren(el('span', 'small', 'to '), rarity(ORDER[i + 1]), el('div', 'small', `Taming ${TAMING[ORDER[i + 1]]}`));
    });
  }

  function stats(row, last) {
    const list = el('ul', 'kat-stats');
    for (const [name, color, from, to = from] of row.stats) {
      const item = add(list, 'li');
      item.append(keyword(color, name), el('strong', '', last ? to : from));
    }
    if (!row.stats.length) add(list, 'li', 'small', 'None');
    return list;
  }

  function abilities(row) {
    const list = el('ul', 'kat-abilities');
    for (const [name, text] of row.abilities) {
      const item = add(list, 'li');
      add(item, 'strong', 'kw kw-gold', name);
      const line = add(item, 'div');
      for (const [words, color, last] of text) {
        if (last === undefined) line.append(keyword(color, words));
        else {
          const value = add(line, 'span', `kat-value kw kw-${color || 'green'}`);
          value.append(words, el('i', '', ' → '), last);
        }
      }
    }
    return list;
  }

  function statTable(pet) {
    const scroll = el('div', 'kat-scroll');
    const table = add(scroll, 'table', 'kat-table kat-levels');
    const rows = Object.entries(KAT_PETS[pet].rarities);
    const [first, last = first] = rows[0][1].levels || [1, 100];
    const columns = first === last ? [`Stats at level ${last}`] : [`Stats at level ${first}`, `Stats at level ${last}`];
    headRow(table, ['Rarity', ...columns, first === last ? 'Bonus effects' : `Bonus effects, level ${first} → ${last}`]);
    const body = add(table, 'tbody');
    for (const [name, row] of rows) {
      const line = add(body, 'tr');
      const head = add(line, 'th');
      head.scope = 'row';
      head.append(rarity(name));
      if (row.name) add(head, 'div', 'small', row.name);
      if (first !== last) add(line, 'td').append(stats(row, false));
      add(line, 'td').append(stats(row, true));
      add(line, 'td').append(abilities(row));
    }
    if (first === 100 && last === 200) scroll.append(el('p', 'small', 'This pet is an egg until level 100. It has no stats or effects at level 1.'));
    if (first === last) scroll.append(el('p', 'small', 'This pet has the same stats at every level.'));
    return scroll;
  }

  // ---- The page with all pets ----

  const filter = { text: '', type: '', kat: true };
  const opened = new Set();
  const matches = (pet) => {
    const { type, rarities } = KAT_PETS[pet];
    const words = [pet, 'pet', type, ...Object.values(rarities).flatMap((row) => [row.name, ...(row.kat?.[2] || []).map(([name]) => name)])];
    return (!filter.type || type === filter.type) && (!filter.kat || upgrades(pet).length)
      && words.join(' ').toLowerCase().includes(filter.text.trim().toLowerCase());
  };

  function petRows(pet) {
    const row = costRow(pet);
    const head = el('th');
    head.scope = 'row';
    const button = add(head, 'button', 'kat-name');
    const { id } = Object.values(KAT_PETS[pet].rarities).at(-1);
    button.append(pic(id), el('span', '', pet), el('span', 'small', KAT_PETS[pet].type));
    row.prepend(head);
    const details = el('tr', 'kat-details');
    const cell = add(details, 'td');
    cell.colSpan = ORDER.length;
    const show = () => {
      const isOpen = opened.has(pet);
      button.setAttribute('aria-expanded', String(isOpen));
      button.title = `${isOpen ? 'Hide' : 'Show'} stats and bonus effects`;
      details.hidden = !isOpen;
      if (isOpen && !cell.firstChild) cell.append(statTable(pet));
    };
    button.onclick = () => {
      if (!opened.delete(pet)) opened.add(pet);
      show();
    };
    show();
    return [row, details];
  }

  function draw() {
    const head = el('header', 'hero');
    head.append(el('h1', '', 'Kat pet care'), el('p', '', 'What Kat needs to upgrade each pet. Click a pet for its stats and bonus effects.'));

    const notes = el('section', 'panel');
    const list = add(notes, 'ul', 'kat-notes');
    for (const parts of [
      ['Kat is in the ', ['Hub', 'green'], ' at ', ['10.5 / 72 / -53.5', 'aqua'], ' and takes care of ', ['one pet', 'green'], ' at a time.'],
      ['The ', ['coins', 'gold'], ' cost drops by ', ['0.3%', 'green'], ' per pet level, up to ', ['30%', 'green'], ' at level 100.'],
      ['A ', ['Kat Flower', 'light_purple'], ' skips ', ['1 day', 'yellow'], ', a ', ['Kat Bouquet', 'light_purple'], ' skips ', ['5 days', 'yellow'], '. The ', ['Kiwi Shard', 'light_purple'], ' attribute saves up to ', ['10%', 'green'], ' of the time.'],
      ['The pet keeps its ', ['XP', 'aqua'], ', so its ', ['level', 'aqua'], ' can drop after an upgrade.'],
    ]) add(list, 'li').append(...parts.map((part) => (Array.isArray(part) ? keyword(part[1], part[0]) : part)));

    const bar = el('div', 'kat-filter');
    const search = add(bar, 'input', 'search');
    search.type = 'search';
    search.placeholder = 'Find a pet or an upgrade item…';
    search.setAttribute('aria-label', 'Find a pet');
    search.value = filter.text;
    const type = add(bar, 'select');
    type.setAttribute('aria-label', 'Pet type');
    type.add(new Option('All types', ''));
    for (const name of [...new Set(Object.values(KAT_PETS).map((pet) => pet.type))].sort()) type.add(new Option(name, name));
    type.value = filter.type;
    const label = add(bar, 'label', 'check9');
    const onlyKat = add(label, 'input');
    onlyKat.type = 'checkbox';
    onlyKat.checked = filter.kat;
    add(label, 'span', '', 'Only pets Kat can upgrade');
    const all = add(bar, 'button');
    const count = el('p', 'small');

    const scroll = el('div', 'kat-scroll');
    const table = add(scroll, 'table', 'kat-table');
    costHead(table, ['Pet']);
    const body = add(table, 'tbody');
    const fill = () => {
      const named = (pet) => pet.toLowerCase().includes(filter.text.trim().toLowerCase());
      const pets = petOrder.filter(matches).sort((a, b) => named(b) - named(a)); // Names before items.
      const allOpen = pets.length > 0 && pets.every((pet) => opened.has(pet));
      body.replaceChildren(...pets.flatMap(petRows));
      count.textContent = `${pets.length} ${pets.length === 1 ? 'pet' : 'pets'}`;
      all.textContent = allOpen ? 'Hide all stats' : 'Show all stats';
      all.onclick = () => {
        for (const pet of pets) allOpen ? opened.delete(pet) : opened.add(pet);
        fill();
      };
    };
    search.oninput = () => { filter.text = search.value; fill(); };
    type.onchange = () => { filter.type = type.value; fill(); };
    onlyKat.onchange = () => { filter.kat = onlyKat.checked; fill(); };
    fill();

    view.replaceChildren(head, notes, bar, count, scroll);
  }

  // ---- The same tables on the page of a pet ----

  function section(pet) {
    const root = el('section', 'panel kat-section');
    add(root, 'h2', '', 'Kat pet care');
    const scroll = add(root, 'div', 'kat-scroll');
    if (upgrades(pet).length) {
      const table = add(scroll, 'table', 'kat-table');
      costHead(table, []);
      add(table, 'tbody').append(costRow(pet));
    } else add(scroll, 'p', 'small', 'Kat can’t upgrade this pet.');
    add(root, 'h2', '', 'Stats and bonus effects');
    root.append(statTable(pet));
    return root;
  }

  function shownPet() {
    if (page === 'recipe') return D[state.selected].pet;
    if (page !== 'v7') return null;
    if (v7Page === 'localDetail') return petOf26(s78DetailName);
    const route = atlasRoute.get();
    return v7Page === 'atlas' && route.k === 'item' ? petById.get(route.id.replace(/;\d$/, '')) : null;
  }

  const renderPage = v7Render;
  v7Render = function () {
    if (v7Page === 'kat') draw();
    else renderPage();
  };

  const renderAll = render;
  render = function () {
    renderAll();
    document.querySelector('.kat-section')?.remove();
    const pet = shownPet();
    if (pet && Object.hasOwn(KAT_PETS, pet)) (page === 'recipe' ? $('recipeView') : view).append(section(pet));
  };
})();
