// Connects the pages to the app (src-tauri). Runs before every other script. In a normal browser none of this exists.
(() => {
  if (!window.__TAURI__) return;
  const { invoke } = window.__TAURI__.core;
  const { platform, import: old } = window.plannerStart;
  const on = (name, listener) => window.__TAURI__.event.listen(name, ({ payload }) => listener(payload));

  // What was saved before the planner was rebuilt in Rust, see src-tauri/src/import.rs.
  if (old) {
    try {
      for (const [name, value] of Object.entries(old)) {
        if (localStorage.getItem(name) === null) localStorage.setItem(name, value);
      }
      invoke('import_done');
    } catch (error) {
      console.error('Import:', error);
    }
  }

  window.plannerUpdates = {
    state: () => invoke('update_state'),
    install: () => invoke('update_install'),
    useActions: (actions) => invoke('update_channel', { channel: actions ? 'actions' : 'releases' }),
    onChange: (listener) => on('update-state', listener),
  };

  window.plannerWindow = {
    platform,
    setGlass: (glass) => invoke('window_glass', { on: glass }),
    minimize: () => invoke('window_minimize'),
    maximize: () => invoke('window_maximize'),
    close: () => invoke('window_close'),
    onMaximized: (listener) => on('window-maximized', listener),
  };

  window.plannerTimer = {
    isOpen: () => invoke('timer_open'),
    toggle: () => invoke('timer_toggle'),
    onChange: (listener) => on('timer-open', listener),
  };

  window.plannerNotifications = {
    show: (notes, sound) => invoke('notifications_show', { notes, sound: Boolean(sound) }),
    // For the pop-up itself.
    current: () => invoke('notifications_current'),
    dismiss: (id) => invoke('notifications_dismiss', { id }),
    onChange: (listener) => on('notifications-current', listener),
  };

  // Every call answers { ok: true, value } or { ok: false, code }. The page never gets to see the API key.
  const answer = (work) => work.then((value) => ({ ok: true, value }), (code) => ({ ok: false, code: typeof code === 'string' ? code : 'unknown' }));
  let worker;
  let calls = 0;
  const waiting = new Map();
  window.plannerPlayers = {
    // players-worker/index.js. It is large, so it only starts once a player is loaded.
    load(name, profileId, refresh) {
      if (!worker) {
        worker = new Worker('js/players-worker.js');
        worker.onmessage = ({ data }) => {
          waiting.get(data.call)(data.answer);
          waiting.delete(data.call);
        };
        worker.onerror = (error) => {
          console.error('Player inspector:', error.message);
          for (const done of waiting.values()) done({ ok: false, code: 'unknown' });
          waiting.clear();
          worker = null;
        };
      }
      const call = ++calls;
      return new Promise((done) => {
        waiting.set(call, done);
        worker.postMessage({ call, name, profileId, refresh });
      });
    },
    hasKey: () => answer(invoke('player_has_key')),
    saveKey: (key) => answer(invoke('player_save_key', { key: String(key) })),
    removeKey: () => answer(invoke('player_remove_key')),
  };

  // The browser's own menu has nothing for an app, except in text boxes.
  addEventListener('contextmenu', (event) => {
    if (!event.target.closest('input, textarea')) event.preventDefault();
  });
  // Windows does this by itself, from -webkit-app-region in the styles.
  if (platform !== 'win32') {
    addEventListener('mousedown', (event) => {
      const glass = document.documentElement.dataset.mpTheme === 'glass';
      const bar = event.target.matches('.grip') || (glass && (event.target.matches('.top') || event.target.closest('.brand')));
      if (event.button === 0 && bar) invoke('window_drag');
    });
  }
})();
