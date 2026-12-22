// A click on an item in any list opens a small menu: open its page, pin it, or track its value.
(() => {
  const LISTED = '[data-library-item],.v7-link[data-item-name],label.label[data-item-name],[data-planner-item]';
  const menu = el('div', 'item-menu');
  menu.setAttribute('role', 'menu');
  menu.hidden = true;
  document.body.append(menu);
  let source = null; // the element whose menu is open
  let sourceTop = 0;
  let opening = false; // the click goes through to the item's page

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
    menu.hidden = true;
    if (refocus && source.isConnected) source.focus();
    source = null;
  }

  function show(element, item, event) {
    const box = element.getBoundingClientRect();
    const byMouse = event.detail > 0;
    source = element;
    sourceTop = box.top;

    const entry = (text, action) => {
      const button = btn(text, action);
      button.setAttribute('role', 'menuitem');
      return button;
    };
    const open = entry('Open', () => {
      close();
      opening = true;
      try {
        element.click();
      } finally {
        opening = false;
      }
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

  // Before the item's own click handler, which "Open" runs afterwards.
  document.addEventListener('click', (event) => {
    if (opening) return;
    const element = event.target.closest?.(LISTED);
    if (!element || event.target.closest('.pin26')) return;
    const item = itemAt(element);
    if (!item) return;
    event.preventDefault();
    event.stopPropagation();
    show(element, item, event);
  }, true);

  document.addEventListener('pointerdown', (event) => {
    if (!menu.contains(event.target)) close();
  });
  document.addEventListener('scroll', () => {
    // The search results hide once the menu has the focus, so those have no place on the page to scroll away from.
    if (source?.getClientRects().length && source.getBoundingClientRect().top !== sourceTop) close();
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
