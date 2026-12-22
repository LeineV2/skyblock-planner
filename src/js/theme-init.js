// Runs before the page is drawn, also in the timer overlay and the pop-ups.
(() => {
  const root = document.documentElement;
  const OPACITY = 'skyblock-planner-glass-opacity';
  const COLOR = 'skyblock-planner-glass-color'; // "hue strength", or nothing for the default color
  const look = { opacity: 35, color: null };

  function read() {
    try {
      look.opacity = Number(localStorage.getItem(OPACITY)) || 35;
      const [hue, strength] = (localStorage.getItem(COLOR) || '').split(' ').map(Number);
      look.color = Number.isFinite(hue) && Number.isFinite(strength) ? { hue, strength } : null;
    } catch {
      // Without storage it is the default look.
    }
  }

  // Only the hue and its strength are free. The brightness is fixed, so that the light text stays readable.
  function apply() {
    const { hue, strength } = look.color || {};
    const shade = (light, chroma) => `oklch(${light} ${(chroma * strength).toFixed(4)} ${hue.toFixed(1)})`;
    const colors = look.color
      ? { pane: shade(0.36, 0.15), popup: shade(0.27, 0.09), accent: shade(0.84, 0.13), tint: shade(0.87, 0.1), gold: shade(0.91, 0.07) }
      : { pane: 'rgb(13 18 28)', popup: 'rgb(20 27 40)', accent: '#8fd3ff', tint: '#a9ddff', gold: '#c4e7ff' };
    for (const [name, value] of Object.entries(colors)) root.style.setProperty(`--glass-${name}`, value);
    root.style.setProperty('--glass', look.opacity / 100);
  }

  window.glassLook = {
    get: () => look,
    set(change) {
      Object.assign(look, change);
      apply();
      try {
        localStorage.setItem(OPACITY, look.opacity);
        if (look.color) localStorage.setItem(COLOR, `${look.color.hue} ${look.color.strength}`);
        else localStorage.removeItem(COLOR);
      } catch {
        // Then it lasts until the planner is closed.
      }
    },
  };

  try {
    const theme = localStorage.getItem('verplent-mining-planner-theme-desktop');
    // Only the app's own window can be see-through, a browser tab can't.
    if (theme === 'burgundy' || (theme === 'glass' && window.plannerWindow)) root.dataset.mpTheme = theme;
  } catch {
    // Without storage it is the Ember theme.
  }
  read();
  apply();
  // An open timer overlay follows what is changed in the planner.
  window.addEventListener('storage', () => {
    read();
    apply();
  });
})();
