// Back and forward through the opened pages, like in a browser.
// Every page is drawn by render(), so a page that differs from the last one is a new entry.
(() => {
  const back = document.getElementById('historyBack');
  const forward = document.getElementById('historyForward');
  const settings = document.getElementById('settings');

  // The Glass theme only scrolls the part below the top bar, or the page would show through the bar.
  const scroller = () =>
    document.documentElement.dataset.mpTheme === 'glass' ? document.querySelector('main') : document.scrollingElement;

  function currentPage() {
    if (page === 'recipe') return { page, selected: state.selected };
    if (page !== 'v7') return { page };
    if (v7Page === 'atlas') return { page, v7Page, route: { ...atlasRoute.get() } };
    if (v7Page === 'localDetail') return { page, v7Page, detail: s78DetailName };
    if (v7Page === 'mobDetail') return { page, v7Page, mob: s78Mob.n };
    if (v7Page === 'player') return { page, v7Page, player: playerInspector.get() };
    return { page, v7Page };
  }

  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const entries = [{ place: currentPage(), name: 'Overview', scroll: 0 }];
  let position = 0;
  let travelling = false;

  function pageName() {
    if (page === 'home') return 'Overview';
    const view = { recipe: 'recipeView', nucleus: 'nucleusView', hotm: 'hotmView' }[page] || 'v7View';
    const heading = document.querySelector(`#${view} h1`);
    return heading?.querySelector('span:not(.v713-icon)')?.textContent || heading?.textContent || 'page';
  }

  function update() {
    for (const [button, label, entry] of [
      [back, 'Back', entries[position - 1]],
      [forward, 'Forward', entries[position + 1]],
    ]) {
      button.disabled = !entry;
      button.title = entry ? `${label} to ${entry.name}` : label;
      button.setAttribute('aria-label', button.title);
    }
  }

  const drawPage = render;
  render = function () {
    const place = currentPage();
    const opened = !travelling && !same(place, entries[position].place);
    if (opened) {
      entries[position].scroll = scroller().scrollTop;
      entries.splice(position + 1); // Opening a page drops the pages that were ahead.
      entries.push({ place, scroll: 0 });
      position++;
    }
    drawPage();
    entries[position].name = pageName();
    if (opened) {
      settings.open = false;
      scroller().scrollTop = 0;
    }
    update();
  };

  function travel(step) {
    const entry = entries[position + step];
    if (!entry) return;
    entries[position].scroll = scroller().scrollTop;
    position += step;
    open(entry.place);
    scroller().scrollTop = entry.scroll;
  }

  function open(place) {
    page = place.page;
    if (place.v7Page) v7Page = place.v7Page;
    if (place.selected) state.selected = place.selected;
    if (place.route) atlasRoute.set({ ...place.route });
    if (place.detail) s78DetailName = place.detail;
    if (place.mob) s78Mob = mobSelected = mobCatalog.find((mob) => mob.n === place.mob);
    if (v7Page === 'player') playerInspector.set(place.player);
    travelling = true;
    try {
      render();
    } finally {
      travelling = false;
    }
    document.getElementById('sidebar').classList.remove('open');
  }

  back.onclick = () => travel(-1);
  forward.onclick = () => travel(1);

  // The same shortcuts as in a browser: Alt + arrow keys and the side buttons of a mouse.
  document.addEventListener('keydown', (event) => {
    if (!event.altKey || event.ctrlKey || event.shiftKey || event.metaKey) return;
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    travel(step);
  });
  document.addEventListener('mouseup', (event) => {
    const step = { 3: -1, 4: 1 }[event.button];
    if (!step) return;
    event.preventDefault();
    travel(step);
  });

  // The settings menu closes like any other menu.
  document.addEventListener('pointerdown', (event) => {
    if (!settings.contains(event.target)) settings.open = false;
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') settings.open = false;
  });

  // A window that replaces another one (theme-switch.js) goes on where that one was.
  window.plannerHistory = { place: currentPage, scroller };
  if (location.hash.length > 1) {
    const place = JSON.parse(decodeURIComponent(location.hash.slice(1)));
    history.replaceState(null, '', location.pathname);
    if (place) {
      entries[0].place = place;
      open(place);
      settings.open = true;
    }
  }

  update();
})();
