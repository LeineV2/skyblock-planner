// The theme choice in the settings menu, and what the Glass theme adds: its opacity and the window buttons.
(() => {
  const root = document.documentElement;
  const api = window.plannerWindow;
  const buttons = [...document.querySelectorAll('[data-theme]')];
  const slider = document.getElementById('glassOpacity');

  function save(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Then it lasts until the planner is closed.
    }
  }

  function show() {
    const current = root.dataset.mpTheme || 'ember';
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.theme === current));
    document.getElementById('glassSettings').hidden = current !== 'glass';
    document.getElementById('windowButtons').hidden = current !== 'glass';
    // A background picture would cover what is behind the window.
    for (const id of ['bg', 'bgReset']) document.getElementById(id).hidden = current === 'glass';
  }

  function choose(theme) {
    const wasGlass = root.dataset.mpTheme === 'glass';
    save('verplent-mining-planner-theme-desktop', theme);
    // This needs another window (app/window.js), which then opens with the new theme.
    if (wasGlass !== (theme === 'glass')) return api.setGlass(!wasGlass, plannerHistory.place());
    if (theme === 'ember') delete root.dataset.mpTheme;
    else root.dataset.mpTheme = theme;
    show();
  }

  for (const button of buttons) button.onclick = () => choose(button.dataset.theme);
  document.querySelector('[data-theme=glass]').hidden = !api;

  function showOpacity() {
    root.style.setProperty('--glass', slider.value / 100);
    document.getElementById('glassPercent').textContent = `${slider.value}%`;
  }
  slider.value = Math.round(root.style.getPropertyValue('--glass') * 100);
  slider.oninput = () => {
    showOpacity();
    save('skyblock-planner-glass-opacity', slider.value);
  };
  showOpacity();
  show();

  if (!api) return;
  document.getElementById('windowMinimize').onclick = () => api.minimize();
  document.getElementById('windowClose').onclick = () => api.close();
  const maximize = document.getElementById('windowMaximize');
  maximize.onclick = () => api.maximize();
  api.onMaximized((maximized) => {
    root.toggleAttribute('data-maximized', maximized);
    maximize.title = maximized ? 'Restore' : 'Maximize';
    maximize.setAttribute('aria-label', maximize.title);
  });
  // The window and the theme are saved in two places. If they ever differ, the theme counts.
  api.setGlass(root.dataset.mpTheme === 'glass', null);
})();
