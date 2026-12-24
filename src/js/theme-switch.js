// The theme choice in the settings menu, and what the Glass theme adds: its opacity, its color and the window buttons.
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
    document.getElementById('glassColor').hidden = current !== 'glass';
    document.getElementById('windowButtons').hidden = current !== 'glass';
    // A background picture would cover what is behind the window.
    for (const id of ['bg', 'bgReset']) document.getElementById(id).hidden = current === 'glass';
  }

  function choose(theme) {
    const wasGlass = root.dataset.mpTheme === 'glass';
    save('verplent-mining-planner-theme-desktop', theme);
    const scrolled = plannerHistory.scroller().scrollTop;
    if (theme === 'ember') delete root.dataset.mpTheme;
    else root.dataset.mpTheme = theme;
    if (wasGlass !== (theme === 'glass')) {
      api.setGlass(!wasGlass); // With or without the title bar of Windows.
      plannerHistory.scroller().scrollTop = scrolled; // Another part of the page scrolls now.
    }
    show();
  }

  for (const button of buttons) button.onclick = () => choose(button.dataset.theme);
  document.querySelector('[data-theme=glass]').hidden = !api;

  function showOpacity() {
    document.getElementById('glassPercent').textContent = `${slider.value}%`;
  }
  slider.value = glassLook.get().opacity;
  slider.oninput = () => {
    glassLook.set({ opacity: Number(slider.value) });
    showOpacity();
  };
  showOpacity();

  // The color wheel: the angle is the hue, the distance from the middle is how strong the color is.
  const wheel = document.getElementById('glassWheel');
  const reset = document.getElementById('glassColorReset');
  function showColor() {
    const { color } = glassLook.get();
    const { hue, strength } = color || { hue: 0, strength: 0 };
    const angle = (hue * Math.PI) / 180;
    const dot = wheel.firstElementChild;
    dot.style.left = `${50 + 50 * strength * Math.sin(angle)}%`;
    dot.style.top = `${50 - 50 * strength * Math.cos(angle)}%`;
    dot.hidden = !color;
    wheel.setAttribute('aria-valuenow', Math.round(hue));
    wheel.setAttribute('aria-valuetext', color ? `Hue ${Math.round(hue)}°, strength ${Math.round(strength * 100)}%` : 'Default color');
    reset.disabled = !color;
  }
  function setColor(color) {
    glassLook.set({ color });
    showColor();
  }
  function pick(event) {
    const box = wheel.getBoundingClientRect();
    const x = event.clientX - box.x - box.width / 2;
    const y = event.clientY - box.y - box.height / 2;
    setColor({
      hue: ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360,
      strength: Math.min(1, Math.hypot(x, y) / (box.width / 2)),
    });
  }
  wheel.onpointerdown = (event) => {
    if (event.button) return;
    wheel.setPointerCapture(event.pointerId);
    pick(event);
  };
  wheel.onpointermove = (event) => {
    if (wheel.hasPointerCapture(event.pointerId)) pick(event);
  };
  wheel.onkeydown = (event) => {
    const step = { ArrowRight: [5, 0], ArrowLeft: [-5, 0], ArrowUp: [0, 0.05], ArrowDown: [0, -0.05] }[event.key];
    if (!step || event.altKey) return;
    event.preventDefault();
    const { hue, strength } = glassLook.get().color || { hue: 0, strength: 0.5 };
    setColor({ hue: (hue + step[0] + 360) % 360, strength: Math.min(1, Math.max(0, strength + step[1])) });
  };
  reset.onclick = () => setColor(null);
  showColor();
  show();

  if (!api) return;
  root.dataset.platform = api.platform;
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
  api.setGlass(root.dataset.mpTheme === 'glass');
})();
