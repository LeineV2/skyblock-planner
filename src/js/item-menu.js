// A right click on an item in any list opens a small menu: open its page, pin it, or track its value.
// A left click opens the page, as the item's own click handler does.
(() => {
  const LISTED = '[data-library-item],.v7-link[data-item-name],label.label[data-item-name],[data-planner-item]';
  const menu = el('div', 'item-menu');
  menu.setAttribute('role', 'menu');
  menu.hidden = true;
  document.body.append(menu);
  let source = null; // the element whose menu is open
  let sourceTop = 0;
  const searchBar = document.querySelector('.top-search'); // Shows its results only while it has the focus or this class.
  v7Matches.tabIndex = -1; // A click between two results keeps the focus, so they stay open.

  function itemAt(element) {
    if (element.dataset.libraryItem) {
      const id = element.dataset.libraryItem;
      return {
        id,
        name: GUIDES_DB.items[id].n,
        pinned: () => itemLibrary.isPinned(id),
        togglePin: () => itemLibrary.togglePin(id),
      };
    }
    const name = element.dataset.plannerItem || element.dataset.itemName;
    const id = itemValues.idOf(name);
    if (!id && !owns26(D, name)) return null; // A perk, mob or page, not an item.
    return { id, name, pinned: () => pinned26(name), togglePin: () => togglePin26(name) };
  }

  function close(refocus) {
    if (menu.hidden) return;
    // Focus goes back before the menu disappears with it, so the search results never lose it.
    if (searchBar.contains(source)) v7Q.focus({ preventScroll: true });
    else if (refocus && source.isConnected) source.focus();
    searchBar.classList.remove('menu-open');
    menu.hidden = true;
    source = null;
  }

  function show(element, item, event) {
    const box = element.getBoundingClientRect();
    const byMouse = event.button === 2; // The menu key on the keyboard sends the same event.
    source = element;
    sourceTop = box.top;
    searchBar.classList.toggle('menu-open', searchBar.contains(element));

    const entry = (text, action) => {
      const button = btn(text, action);
      button.setAttribute('role', 'menuitem');
      return button;
    };
    const open = entry('Open', () => {
      close();
      element.click();
    });
    const pin = entry('', () => { item.togglePin(); label(); });
    const track = entry('', () => { itemValues.toggle(item.id); label(); });
    const label = () => {
      pin.textContent = item.pinned() ? '✓ Pinned · unpin' : 'Pin item';
      if (item.id) track.textContent = itemValues.isTracked(item.id) ? '✓ Value tracked · stop' : 'Track value';
    };
    label();
    menu.setAttribute('aria-label', item.name);
    menu.replaceChildren(el('div', 'eyebrow', item.name), open, pin, ...(item.id ? [track] : []));

    menu.hidden = false;
    const x = byMouse ? event.clientX : box.left;
    const y = byMouse ? event.clientY + 6 : box.bottom + 4;
    menu.style.left = Math.max(8, Math.min(x, innerWidth - menu.offsetWidth - 8)) + 'px';
    menu.style.top = Math.max(8, Math.min(y, innerHeight - menu.offsetHeight - 8)) + 'px';
    open.focus({ preventScroll: true });
  }

  document.addEventListener('contextmenu', (event) => {
    const element = event.target.closest?.(LISTED);
    const item = element && itemAt(element);
    if (!item) return;
    event.preventDefault();
    show(element, item, event);
  });

  document.addEventListener('pointerdown', (event) => {
    if (!menu.contains(event.target)) close();
  });
  document.addEventListener('scroll', () => {
    if (source && source.getBoundingClientRect().top !== sourceTop) close();
  }, true);
  window.addEventListener('resize', () => close());
  document.addEventListener('keydown', (event) => {
    if (menu.hidden) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (event.key === 'Escape') close(true);
    else if (event.key === 'Tab') close();
    else if (step) {
      const buttons = [...menu.querySelectorAll('button')];
      buttons[(buttons.indexOf(document.activeElement) + step + buttons.length) % buttons.length].focus();
    } else return;
    if (event.key !== 'Tab') event.preventDefault();
  });
})();
