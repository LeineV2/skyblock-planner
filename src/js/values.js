// The item value tracker: live Bazaar and Auction House prices of the items you pick.
const itemValues = (() => {
  const { items, alias, shards } = window.GUIDES_DB;
  const SALES_KEY = 'verplent-item-sales';
  const SALES_KEPT = 7 * 24 * 60 * 60_000;
  const view = $('v7View');

  // ---- Names and ids ----

  const plain = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, '');
  const idsByName = new Map();
  for (const [id, item] of Object.entries(items)) {
    if (!['MOB', 'NPC'].includes(item.category)) idsByName.set(plain(item.n), id); // Pets end up at their highest rarity.
  }

  // The library id behind a name from the planner pages, if it is an item.
  function idOf(name) {
    const pet = /^(.+ Pet)(?: — | drop \()(\w+)/.exec(name) || /^(?<rarity>Common) (.+ Pet)$/.exec(name);
    const id = idsByName.get(plain((pet ? (pet.groups ? pet[2] : pet[1]) : name).replace(/ \(extra\)$/, '')));
    if (!pet || !id) return id;
    const exact = id.replace(/\d$/, RARITIES.indexOf(pet.groups ? pet[1] : pet[2]));
    return items[exact] ? exact : id;
  }

  // Everything Hypixel may call this item: its own id and those of merged duplicates.
  const sources = {};
  for (const [from, to] of Object.entries(alias)) (sources[to] ??= [to]).push(from);
  const sourcesOf = (id) => sources[id] || [id];

  const shardProducts = Object.fromEntries(shards.attributes.map((shard) => [shard.internalName, shard.bazaarName]));
  const bazaarNames = (id) => [
    ...sourcesOf(id),
    'ENCHANTMENT_' + id.replace(';', '_'),
    shardProducts[id] || 'SHARD_' + items[id].n.replace(/ Shard$/, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_'),
  ];

  // ---- Tracked items ----

  const tracked = () => (Array.isArray(state.values) ? state.values : []).filter((id) => items[id]);
  const isTracked = (id) => tracked().includes(id);

  function toggle(id) {
    if (isTracked(id)) delete alerts()[id];
    state.values = isTracked(id) ? tracked().filter((other) => other !== id) : [...tracked(), id];
    save();
    saveSales();
    request();
    for (const button of document.querySelectorAll('.track-value')) button.refresh();
    if (onTrackerPage()) draw();
  }

  function trackButton(id) {
    const button = btn('', () => toggle(id), 'track-value');
    button.refresh = () => {
      button.textContent = isTracked(id) ? '✓ Value tracked' : 'Track value';
      button.setAttribute('aria-pressed', String(isTracked(id)));
    };
    button.refresh();
    return button;
  }

  // ---- Prices ----

  let bazaar = null; // { at, prices: { product: [best buy order, best sell offer] } }
  let auctions = null; // { at, prices: { id: { low, high, count } } }
  let loading = 0;
  const failed = new Set();
  let sales = {}; // id -> [[price, time], …]
  try {
    sales = JSON.parse(localStorage.getItem(SALES_KEY)) || {};
  } catch {}

  function saveSales() {
    const kept = {};
    for (const id of tracked()) for (const source of sourcesOf(id)) if (sales[source]) kept[source] = sales[source];
    try {
      localStorage.setItem(SALES_KEY, JSON.stringify(kept));
    } catch {}
  }

  function addSales(list) {
    for (const [id, price, time] of list) (sales[id] ??= []).push([price, time]);
    const oldest = Date.now() - SALES_KEPT;
    for (const id of Object.keys(sales)) {
      sales[id] = sales[id].filter(([, time]) => time > oldest).slice(-2000);
      if (!sales[id].length) delete sales[id];
    }
    saveSales();
  }

  const bazaarPrice = (id) => bazaar?.prices[bazaarNames(id).find((name) => bazaar.prices[name])];

  function auctionPrice(id) {
    const found = sourcesOf(id).map((source) => auctions?.prices[source]).filter(Boolean);
    if (!found.length) return null;
    return {
      low: Math.min(...found.map((range) => range.low)),
      high: Math.max(...found.map((range) => range.high)),
      count: found.reduce((sum, range) => sum + range.count, 0),
    };
  }

  function salePrice(id) {
    const prices = sourcesOf(id).flatMap((source) => sales[source] || []).map(([price]) => price);
    return prices.length ? { low: Math.min(...prices), high: Math.max(...prices), count: prices.length } : null;
  }

  // ---- Price alerts ----

  const PRICES = { instaBuy: 'Insta-buy', instaSell: 'Insta-sell', low: 'Lowest auction' };
  const canNotify = Boolean(window.plannerNotifications); // Missing when opened in a normal browser.

  // id -> { price: a key of PRICES, value, up, reached }. "up" says from which side the price has to come. It is
  // missing until the first price is there. "reached" is { at, value } once it has popped up, which it does only once.
  function alerts() {
    const saved = state.valueAlerts;
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : (state.valueAlerts = {});
  }

  // Prices from an earlier visit to the page say nothing about now. New ones come at least every minute or so.
  const FRESH = 3 * 60_000;
  const fresh = (data) => Boolean(data) && performance.now() - data.received < FRESH;

  const alertsOn = () => canNotify && state.notifications?.on !== false;
  const waiting = () => tracked().filter((id) => PRICES[alerts()[id]?.price] && !alerts()[id].reached);

  function currentPrice(id, price) {
    if (price === 'low') return fresh(auctions) ? auctionPrice(id)?.low : null;
    return fresh(bazaar) ? bazaarPrice(id)?.[price === 'instaBuy' ? 1 : 0] : null;
  }

  function checkAlerts() {
    if (!alertsOn()) return;
    const reached = [];
    let changed = false;
    for (const id of waiting()) {
      const alert = alerts()[id];
      const now = currentPrice(id, alert.price);
      if (now == null) continue;
      if (alert.up === undefined) {
        alert.up = now < alert.value;
        changed = true;
      }
      if (alert.up ? now < alert.value : now > alert.value) continue;
      alert.reached = { at: Date.now(), value: now };
      reached.push({ title: items[id].n, text: `${PRICES[alert.price]} is ${coins(now)}` });
    }
    if (!reached.length && !changed) return;
    save();
    if (!reached.length) return;
    window.plannerNotifications.show(reached, state.notifications?.sound !== false);
    request(); // Maybe nothing has to be loaded any more.
  }

  function setAlert(id, alert) {
    if (alert) alerts()[id] = alert;
    else delete alerts()[id];
    save();
    checkAlerts();
    refresh();
  }

  function refresh() {
    request();
    if (onTrackerPage()) fill();
  }

  // ---- The connection to Hypixel ----

  let worker;
  const onTrackerPage = () => page === 'v7' && v7Page === 'values';

  // Live prices are only loaded while someone can see them or an alert waits for them. Sales are collected all the
  // time, because Hypixel never shows older ones.
  function request() {
    const any = tracked().length > 0;
    if (!any && !worker) return;
    if (!worker) {
      worker = new Worker('js/prices-worker.js');
      worker.onmessage = receive;
    }
    const live = any && onTrackerPage() && !document.hidden;
    const wanted = alertsOn() ? waiting().map((id) => alerts()[id].price) : [];
    worker.postMessage({
      live,
      bazaar: live || wanted.some((price) => price !== 'low'),
      auctions: live || wanted.includes('low'),
      sales: any,
    });
  }

  function receive({ data }) {
    data.received = performance.now();
    if (data.type === 'bazaar') bazaar = data;
    if (data.type === 'auctions') auctions = data;
    if (data.type === 'loading') loading = data.part;
    if (data.type === 'sales') addSales(data.sales);
    if (data.type === 'failed') failed.add(data.name);
    if (data.type === 'ok') failed.delete(data.name);
    if (data.type === 'bazaar' || data.type === 'auctions') checkAlerts();
    if (onTrackerPage()) fill();
  }

  // ---- The page ----

  let cards = [];
  let status;

  const coins = (price) => (price == null ? '—' : price.toLocaleString('en-US', { maximumFractionDigits: 1 }));

  function ago(time) {
    const seconds = Math.max(0, Math.round((Date.now() - time) / 1000));
    if (seconds < 120) return `${seconds} s ago`;
    if (seconds < 7200) return `${Math.round(seconds / 60)} min ago`;
    return new Date(time).toLocaleString();
  }

  function alertBox(id) {
    const root = el('form', 'value-group value-alert');
    const price = el('select');
    const value = el('input');
    const set = el('button', '', 'Set');
    const text = el('p', 'small');
    const remove = btn('Remove alert', () => {
      value.value = '';
      setAlert(id, null);
    }, 'value-alert-remove');
    price.setAttribute('aria-label', `Price to watch for ${items[id].n}`);
    value.type = 'text';
    value.placeholder = 'Value, like 1.5m';
    value.setAttribute('aria-label', `Notify me at this value for ${items[id].n}`);
    value.oninput = () => value.setCustomValidity('');
    if (alerts()[id]) value.value = coins(alerts()[id].value);
    remove.type = 'button';
    text.setAttribute('role', 'status');
    const row = el('div', 'value-alert-row');
    row.append(price, value, set);
    root.append(el('h3', '', 'Price alert'), row, text, remove);
    root.onsubmit = (event) => {
      event.preventDefault();
      const amount = calculator.amount(value.value);
      if (!(amount > 0 && Number.isFinite(amount))) {
        value.setCustomValidity('Type an amount of coins, like 1500000, 1.5m or 900k');
        value.reportValidity();
        return;
      }
      value.value = coins(amount);
      setAlert(id, { price: price.value, value: amount });
    };

    const fillAlert = () => {
      const alert = alerts()[id];
      // Only the prices that this item has. Before they are loaded, only the one that is already picked.
      const known = !bazaar ? [] : bazaarPrice(id) ? ['instaBuy', 'instaSell'] : ['low'];
      const names = Object.keys(PRICES).filter((name) => known.includes(name) || alert?.price === name);
      if (names.join() !== [...price.options].map((option) => option.value).join()) {
        const picked = price.value || alert?.price;
        price.replaceChildren(...names.map((name) => new Option(PRICES[name], name)));
        price.value = names.includes(picked) ? picked : names[0] ?? '';
      }
      price.disabled = set.disabled = !canNotify || !names.length;
      const target = alert && `${PRICES[alert.price]?.toLowerCase()} ${alert.up === undefined ? 'reaches' : alert.up ? 'rises to' : 'falls to'} ${coins(alert.value)}`;
      const line = !canNotify ? 'Price alerts only work in the app.'
        : alert?.reached ? `Reached ${coins(alert.reached.value)} on ${new Date(alert.reached.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}. Click Set to use it again.`
          : alert && !alertsOn() ? 'Paused, because notifications are turned off in the settings menu.'
            : alert ? `Pops up once when the ${target}.`
              : names.length ? 'Get a pop-up when the price hits your value.' : 'Waiting for prices…';
      if (text.textContent !== line) text.textContent = line;
      root.classList.toggle('value-reached', Boolean(alert?.reached));
      remove.hidden = !alert;
    };
    return { root, fill: fillAlert };
  }

  function card(id) {
    const root = el('article', 'panel value-card');
    const head = el('div', 'value-head');
    const name = btn('', () => itemLibrary.open(id), 'value-name');
    name.dataset.libraryItem = id;
    name.append(itemLibrary.pic(id), el('span', '', items[id].n), itemLibrary.tier(id));
    const remove = btn('×', () => toggle(id), 'value-remove');
    remove.title = 'Stop tracking ' + items[id].n;
    remove.setAttribute('aria-label', remove.title);
    head.append(name, remove);
    root.append(head);

    const cells = {};
    const groups = {};
    const group = (title, key, rows) => {
      const box = groups[key] = el('section', 'value-group');
      const heading = el('h3', '', title);
      cells[key] = el('span', 'small');
      heading.append(cells[key]);
      box.append(heading);
      for (const [cell, label, hint] of rows) {
        const row = el('div', 'value-row');
        row.title = hint;
        cells[cell] = el('strong');
        row.append(el('span', '', label), cells[cell]);
        box.append(row);
      }
      root.append(box);
    };
    group('Bazaar', 'bazaar', [
      ['instaSell', 'Insta-sell', 'What you get for one right away: the highest buy order'],
      ['sellOffer', 'Sell offer', 'The lowest sell offer. Yours has to match or undercut it'],
      ['instaBuy', 'Insta-buy', 'What one costs right away: the lowest sell offer'],
      ['buyOrder', 'Buy order', 'The highest buy order. Yours has to match or outbid it'],
    ]);
    group('Auction House · insta-buy', 'listed', [
      ['low', 'Lowest', 'The cheapest Buy It Now auction right now'],
      ['high', 'Highest', 'The most expensive Buy It Now auction right now'],
    ]);
    group('Auction House · sold for', 'sold', [
      ['soldLow', 'Lowest', 'The lowest price someone paid'],
      ['soldHigh', 'Highest', 'The highest price someone paid'],
    ]);
    const alert = alertBox(id);
    root.append(alert.root);
    return { id, root, cells, groups, alert };
  }

  function fill() {
    for (const { id, cells, groups, alert } of cards) {
      alert.fill();
      const product = bazaarPrice(id);
      const [order, offer] = product || [];
      const listed = auctionPrice(id);
      const sold = salePrice(id);
      const text = {
        bazaar: bazaar ? (product ? '' : 'Not sold here') : failed.has('bazaar') ? 'Not reachable' : 'Loading…',
        instaSell: coins(order),
        sellOffer: coins(offer),
        instaBuy: coins(offer),
        buyOrder: coins(order),
        listed: auctions
          ? listed ? `${fmt(listed.count)} listed` : 'None listed'
          : failed.has('auctions') ? 'Not reachable' : `Loading… ${Math.floor(loading * 100)}%`,
        low: coins(listed?.low),
        high: coins(listed?.high),
        sold: sold ? `${fmt(sold.count)} sold` : 'No sale seen yet',
        soldLow: coins(sold?.low),
        soldHigh: coins(sold?.high),
      };
      for (const [key, value] of Object.entries(text)) if (cells[key].textContent !== value) cells[key].textContent = value;
      // Without a price, the line that says why is enough.
      groups.bazaar.classList.toggle('value-none', !product);
      groups.listed.classList.toggle('value-none', !listed);
      groups.sold.classList.toggle('value-none', !sold);
    }
    tick();
  }

  function tick() {
    if (!onTrackerPage() || !status) return;
    const part = (name, title, data) =>
      `${title}: ${data ? ago(data.at) : failed.has(name) ? '' : 'loading…'}${failed.has(name) ? ' Hypixel is not reachable, trying again' : ''}`;
    status.hidden = !cards.length;
    status.textContent = `${part('bazaar', 'Bazaar', bazaar)}  ·  ${part('auctions', 'Auction House', auctions)}`;
    status.classList.toggle('value-failed', failed.has('bazaar') || failed.has('auctions'));
  }

  function draw() {
    const head = el('header', 'hero');
    status = el('p', 'value-status');
    head.append(
      el('h1', '', 'Item value tracker'),
      el('p', '', 'Prices for one item in coins, before tax, straight from Hypixel.'),
      status,
    );
    const grid = el('div', 'value-grid');
    cards = tracked().map(card);
    grid.append(...cards.map(({ root }) => root));
    if (!cards.length) grid.append(el('p', 'panel empty-home', 'No items yet. Right-click any item in the planner and choose “Track value”.'));
    const note = el('p', 'small', 'Hypixel publishes new Bazaar prices every 20 seconds and new Auction House prices every minute. “Sold for” covers the sales of the last 7 days that happened while this app was open. Auctions include upgraded and enchanted versions of an item.');
    view.replaceChildren(head, grid, note);
    fill();
  }

  // ---- Hooks into the planner ----

  const renderPage = v7Render;
  v7Render = function () {
    if (v7Page === 'values') draw();
    else renderPage();
  };

  const renderAll = render;
  render = function () {
    renderAll();
    if (page === 'recipe') {
      document.querySelector('.recipe-actions .track-value')?.remove();
      const id = idOf(state.selected);
      if (id) $('pinRecipe').after(trackButton(id));
    } else if (page === 'v7') {
      const route = atlasRoute.get();
      const id = v7Page === 'atlas' && route.k === 'item' ? route.id : v7Page === 'localDetail' ? idOf(s78DetailName) : null;
      if (id && !['MOB', 'NPC'].includes(items[id].category)) view.querySelector('.banner9,.e79-title')?.append(trackButton(id));
    }
    request();
  };

  document.addEventListener('visibilitychange', request);
  setInterval(tick, 1000);
  request();

  return { idOf, isTracked, toggle, refresh };
})();
