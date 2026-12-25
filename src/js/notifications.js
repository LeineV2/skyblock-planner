// Notifications for upcoming events: the settings page, and the check that shows the pop-ups.
// The times come from the event calendar in js/planner.js.
(() => {
  const api = window.plannerNotifications; // Missing when opened in a normal browser.
  const view = $('v7View');
  const SHOWN_KEY = 'skyblock-planner-notified'; // Event -> the start it was last shown for.
  const LATE = 90_000; // Still worth showing this long after the start.
  const LEADS = [[0, 'When it starts'], [5, '5 minutes before'], [10, '10 minutes before'], [15, '15 minutes before'], [30, '30 minutes before'], [60, '1 hour before']];

  // Off until someone turns them on, because they come at least every hour.
  const QUIET = ['Miria / Agatha contests', 'Mild weather', 'Extreme weather'];
  const HOURLY = ['Dark Auction', 'Jacob’s Farming Contest', 'Cult of the Fallen Star', ...QUIET];

  // Perks that last a whole term have no start of their own; they begin when the election ends.
  const events = [
    ...v7Schedule.map(([name, offsets, period]) => ({ name, offsets, period })),
    ...v7MayorSchedule.filter(([name, , , period]) => period && name !== 'Darker Auctions') // At the same time as the Dark Auction.
      .map(([name, perk, offsets, period]) => ({ name, perk, offsets, period })),
  ];
  const groups = [
    ['Every few hours or more often', events.filter(({ name }) => HOURLY.includes(name))],
    ['Once or twice per SkyBlock year', events.filter(({ name, perk }) => !perk && !HOURLY.includes(name))],
    ['Only with the right mayor or minister', events.filter(({ perk }) => perk)],
  ];

  // ---- Settings ----

  // Part of the saved progress, so backups contain them.
  function settings() {
    const saved = state.notifications || {};
    return {
      on: saved.on !== false,
      sound: saved.sound !== false,
      lead: LEADS.some(([minutes]) => minutes === saved.lead) ? saved.lead : 5,
      events: saved.events || {},
    };
  }

  function change(values) {
    state.notifications = { ...settings(), ...values };
    save();
    check();
    itemValues.refresh(); // Price alerts follow the main switch and its sound.
  }

  const isOn = (name) => settings().events[name] ?? !QUIET.includes(name);

  // ---- Times ----

  const termStart = (now) => v7TermEnd(now) - v7Year;
  // The perks stay the same for a whole term. Hypixel can take a moment to report a new mayor.
  const mayorKnown = (now) => Number(mayorData?.lastUpdated) > termStart(now) + 5 * 60_000;

  // The first start after `from`, or null while it isn't known.
  function nextStart({ perk, offsets, period }, from, now) {
    const start = Math.min(...offsets.map((offset) => {
      const first = v7Epoch + offset;
      return first + Math.ceil((from - first) / period) * period;
    }));
    if (perk && !(mayorKnown(now) && start < v7TermEnd(now) && v7Perks().some((name) => name.includes(perk)))) return null;
    return start;
  }

  const clock = (time) => new Date(time).toLocaleTimeString(undefined, { timeStyle: 'short' });

  function wait(ms) {
    const minutes = Math.ceil(ms / 60_000);
    if (minutes <= 0) return 'Now';
    const parts = [[Math.floor(minutes / 1440), 'd'], [Math.floor(minutes / 60) % 24, 'h'], [minutes % 60, 'min']];
    return `In ${parts.filter(([amount]) => amount).map(([amount, unit]) => `${amount} ${unit}`).join(' ')}`;
  }

  // ---- The check ----

  let shown = {};
  try {
    shown = JSON.parse(localStorage.getItem(SHOWN_KEY)) || {};
  } catch {}

  function check() {
    const now = Date.now();
    const { on, lead, sound } = settings();
    if (api && on) {
      if (navigator.onLine && !mayorKnown(now) && now - mayorLastAttempt > 5 * 60_000
        && events.some(({ name, perk }) => perk && isOn(name))) mayorFetch();
      const due = events
        .filter(({ name }) => isOn(name))
        .map((event) => ({ name: event.name, start: nextStart(event, now - LATE, now) }))
        .filter(({ name, start }) => start !== null && start - lead * 60_000 <= now && shown[name] !== start)
        .sort((a, b) => a.start - b.start);
      if (due.length) {
        for (const { name, start } of due) shown[name] = start;
        try {
          localStorage.setItem(SHOWN_KEY, JSON.stringify(shown));
        } catch {}
        api.show(due.map(({ name, start }) => ({ title: name, text: `${wait(start - now)} · ${clock(start)}` })), sound);
      }
    }
    if (page === 'v7' && v7Page === 'notifications') for (const line of view.querySelectorAll('.notify-next')) line.refresh();
  }

  // ---- The page ----

  function toggle(text, checked, onchange) {
    const label = el('label', 'notify-switch');
    const input = el('input');
    input.type = 'checkbox';
    input.setAttribute('role', 'switch');
    input.checked = checked;
    input.onchange = () => onchange(input.checked);
    label.append(text, input);
    return label;
  }

  function eventRow(event) {
    const text = el('span', 'notify-text');
    const next = el('span', 'small notify-next');
    next.refresh = () => {
      const now = Date.now();
      const start = nextStart(event, now, now);
      next.textContent = start !== null ? `${wait(start - now)} · ${v7Date(start)}`
        : mayorKnown(now) ? 'Not with the current mayor and minister' : 'The current mayor isn’t loaded yet';
    };
    next.refresh();
    text.append(el('strong', '', event.name), next);
    const row = toggle(text, isOn(event.name), (on) => change({ events: { ...settings().events, [event.name]: on } }));
    row.prepend(v713Icon(v7EventIcon(event.name)));
    row.dataset.event = event.name;
    return row;
  }

  function draw() {
    const { on, sound, lead } = settings();
    const head = el('header', 'hero');
    head.append(el('h1', '', 'Notifications'), el('p', '', 'A pop-up on top of the game before an event starts. Turn each one on or off. Price alerts are set in the item value tracker.'));

    const general = el('section', 'panel notify-general');
    const main = toggle(el('strong', '', 'Notifications'), on, (value) => {
      change({ on: value });
      draw();
    });
    main.dataset.setting = 'on';
    const sounds = toggle(el('span', '', 'Sound'), sound, (value) => change({ sound: value }));
    sounds.dataset.setting = 'sound';
    const when = el('label', 'notify-switch');
    const select = el('select');
    for (const [minutes, name] of LEADS) select.add(new Option(name, minutes));
    select.value = lead;
    select.onchange = () => change({ lead: Number(select.value) });
    when.append(el('span', '', 'Show them'), select);
    const test = btn('Show a test notification', () => api.show([{ title: 'Test notification', text: `Now · ${clock(Date.now())}` }], settings().sound));
    test.disabled = !api;
    general.append(main, when, sounds, test, el('p', 'small', api
      ? 'The planner has to be open, but it can be minimized. Minecraft has to run in a window or in borderless fullscreen.'
      : 'Notifications only work in the Windows app.'));

    const lists = groups.map(([title, list]) => {
      const section = el('section', on ? 'panel' : 'panel notify-off');
      const grid = el('div', 'notify-grid');
      grid.append(...list.map(eventRow));
      section.append(el('h2', '', title), grid);
      return section;
    });
    view.replaceChildren(head, general, ...lists);
  }

  const renderPage = v7Render;
  v7Render = function () {
    if (v7Page === 'notifications') draw();
    else renderPage();
    if (v7Page === 'calendar') view.querySelector('.hero').append(btn('Notifications', () => v7Go('notifications'), 'notify-link'));
  };

  $('notificationsButton').onclick = () => {
    $('settings').open = false;
    v7Go('notifications');
  };
  setTimeout(check, 5_000); // Not in the middle of starting up.
  setInterval(check, 10_000);
})();
