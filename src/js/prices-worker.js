// Fetches live prices from Hypixel's public API, away from the page so that it never stutters.
// The page sends { bazaar, auctions, sales, live }: which of the three to keep up to date, and whether someone is
// looking at them. If not, they are only for the price alerts, and loading less is worth more than the last few seconds.
const API = 'https://api.hypixel.net/v2/skyblock/';
const SWEEP_EVERY = 10 * 60_000; // Cancelled auctions only show by their absence, so read the whole list again now and then.
const SWEEP_UNSEEN = 60 * 60_000;
const BAZAAR_UNSEEN = 60_000;
const PARALLEL = 6;
const PET_TIERS = ['COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY', 'MYTHIC'];

let live = false;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function get(path) {
  const response = await fetch(API + path, { cache: 'no-store', signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Hypixel answered ${response.status}`);
  return response.json();
}

// ---- Which item is it? Auctions only say so inside the packed item data (gzipped NBT). ----

async function unpack(base64) {
  const stream = new DecompressionStream('gzip');
  const writer = stream.writable.getWriter();
  writer.write(Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))).catch(() => {});
  writer.close().catch(() => {});
  return new Response(stream.readable).arrayBuffer();
}

function readNbt(buffer) {
  const view = new DataView(buffer);
  const utf8 = new TextDecoder();
  let at = 0;
  const skip = (size) => { at += size; return at - size; };
  const text = () => {
    const length = view.getUint16(skip(2));
    return utf8.decode(new Uint8Array(buffer, skip(length), length));
  };
  const array = (size) => { skip(view.getInt32(skip(4)) * size); };
  const read = {
    1: () => view.getInt8(skip(1)),
    2: () => view.getInt16(skip(2)),
    3: () => view.getInt32(skip(4)),
    4: () => view.getBigInt64(skip(8)),
    5: () => view.getFloat32(skip(4)),
    6: () => view.getFloat64(skip(8)),
    7: () => array(1),
    8: text,
    9: () => {
      const type = view.getUint8(skip(1));
      const length = view.getInt32(skip(4));
      return Array.from({ length: Math.max(0, length) }, () => read[type]());
    },
    10: () => {
      const compound = {};
      for (let type; (type = view.getUint8(skip(1))); ) {
        const name = text();
        compound[name] = read[type]();
      }
      return compound;
    },
    11: () => array(4),
    12: () => array(8),
  };
  skip(1);
  text();
  return read[10]();
}

// The id that the item library uses, or null for an item that the library has no single entry for.
function libraryId(attributes) {
  const single = (values) => {
    const list = Object.entries(values || {});
    return list.length === 1 ? list[0] : null;
  };
  if (attributes.id === 'PET') {
    const pet = JSON.parse(attributes.petInfo);
    return `${pet.type};${PET_TIERS.indexOf(pet.tier)}`;
  }
  if (attributes.id === 'ENCHANTED_BOOK') {
    const book = single(attributes.enchantments);
    return book && `${book[0].toUpperCase()};${book[1]}`;
  }
  if (attributes.runes && /RUNE$/.test(attributes.id)) {
    const rune = single(attributes.runes);
    return rune && `${rune[0]}_RUNE;${rune[1]}`;
  }
  return attributes.id.replaceAll(':', '-');
}

// Stacks are sold as one, so prices are divided down to a single item.
async function identify(base64) {
  try {
    const [item] = readNbt(await unpack(base64)).i;
    return { id: libraryId(item.tag.ExtraAttributes), count: Math.max(1, item.Count) };
  } catch {
    return { id: null, count: 1 }; // One unreadable item must not stop the rest.
  }
}

// ---- Bazaar ----

async function updateBazaar() {
  const { lastUpdated, products } = await get('bazaar');
  const prices = {};
  // Hypixel names both lists after what the player does: "sell" holds the buy orders, best first, "buy" the sell offers.
  for (const [id, { sell_summary: orders, buy_summary: offers }] of Object.entries(products)) {
    prices[id] = [orders[0]?.pricePerUnit ?? null, offers[0]?.pricePerUnit ?? null];
  }
  postMessage({ type: 'bazaar', at: lastUpdated, prices });
  return lastUpdated;
}

// ---- Auction House ----

const auctions = new Map(); // every running "Buy It Now" auction: uuid -> { id, price, end }
let auctionsAt = 0;
let sweptAt = 0;

async function addPage({ auctions: list }, seen) {
  await Promise.all(list.map(async (auction) => {
    if (!auction.bin) return;
    seen?.add(auction.uuid);
    if (auctions.has(auction.uuid)) return;
    const { id, count } = await identify(auction.item_bytes);
    auctions.set(auction.uuid, { id, price: auction.starting_bid / count, end: auction.end });
  }));
}

async function sweep(first) {
  const seen = new Set();
  let done = 0;
  let next = 1;
  const progress = () => {
    done++;
    if (!sweptAt) postMessage({ type: 'loading', part: done / first.totalPages });
  };
  await addPage(first, seen);
  progress();
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    while (next < first.totalPages) {
      await addPage(await get(`auctions?page=${next++}`), seen);
      progress();
    }
  }));
  for (const uuid of auctions.keys()) if (!seen.has(uuid)) auctions.delete(uuid);
  sweptAt = Date.now();
}

async function updateAuctions() {
  let page = await get('auctions?page=0');
  const { lastUpdated, totalPages } = page;
  if (lastUpdated === auctionsAt) return lastUpdated;

  if (Date.now() - sweptAt > (live ? SWEEP_EVERY : SWEEP_UNSEEN)) {
    await sweep(page);
  } else {
    // The list starts with the latest changes, so read on only until it reaches what is known already.
    for (let number = 0; ; ) {
      await addPage(page);
      if (page.auctions.some((auction) => auction.last_updated < auctionsAt) || ++number >= totalPages) break;
      page = await get(`auctions?page=${number}`);
    }
  }
  auctionsAt = lastUpdated;
  postAuctions();
  return lastUpdated;
}

function postAuctions() {
  const prices = {};
  for (const [uuid, { id, price, end }] of auctions) {
    if (end <= auctionsAt) {
      auctions.delete(uuid);
      continue;
    }
    if (!id) continue;
    const range = (prices[id] ??= { low: price, high: price, count: 0 });
    range.low = Math.min(range.low, price);
    range.high = Math.max(range.high, price);
    range.count++;
  }
  postMessage({ type: 'auctions', at: auctionsAt, prices });
}

// ---- Sales: Hypixel only lists those of the last minute. ----

let salesAt = 0;

async function updateSales() {
  const { lastUpdated, auctions: ended } = await get('auctions_ended');
  if (lastUpdated === salesAt) return lastUpdated;
  if (lastUpdated - salesAt > 90_000) sweptAt = 0; // Missed a minute, so some sold auctions may still be in the list.
  salesAt = lastUpdated;
  const sales = await Promise.all(ended.map(async (auction) => {
    const { id, count } = await identify(auction.item_bytes);
    return [id, auction.price / count, auction.timestamp];
  }));
  let removed = false;
  for (const { auction_id: uuid } of ended) removed = auctions.delete(uuid) || removed;
  postMessage({ type: 'sales', sales: sales.filter(([id]) => id) });
  if (removed && auctionsAt) postAuctions();
  return lastUpdated;
}

// ---- Fetch each one right after Hypixel has made a new version ----

function keepUpdated(name, update, period, delay, unseen = 0) {
  let on = false;
  let running = false;
  let wake = () => {};
  async function run() {
    running = true;
    while (on) {
      let pause = 15_000;
      try {
        const age = Date.now() - (await update());
        postMessage({ type: 'ok', name });
        // A wrong PC clock gives an impossible age. Then simply wait one period.
        pause = age < 0 || age > 3 * period ? period : Math.max(3000, period + delay - age);
        if (!live) pause = Math.max(pause, unseen);
      } catch (error) {
        console.warn(`No new ${name} prices:`, error);
        postMessage({ type: 'failed', name });
      }
      if (on) await Promise.race([wait(pause), new Promise((resolve) => { wake = resolve; })]);
    }
    running = false;
  }
  return (wanted, now) => {
    if (wanted === on) {
      if (now) wake();
      return;
    }
    on = wanted;
    if (!on) wake();
    else if (!running) run();
  };
}

const loops = {
  bazaar: keepUpdated('bazaar', updateBazaar, 20_000, 2000, BAZAAR_UNSEEN),
  sales: keepUpdated('sales', updateSales, 60_000, 12_000),
  auctions: keepUpdated('auctions', updateAuctions, 60_000, 12_000),
};

onmessage = ({ data }) => {
  const opened = data.live && !live; // Don't make someone who just opened the page wait for the slower pace to end.
  live = data.live;
  for (const [name, set] of Object.entries(loops)) set(data[name], opened);
};
