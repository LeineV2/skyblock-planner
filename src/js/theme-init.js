// Runs before the page is drawn, also in the timer overlay and the pop-ups.
(() => {
  try {
    const root = document.documentElement;
    const theme = localStorage.getItem('verplent-mining-planner-theme-desktop');
    // Only the app's own window can be see-through, a browser tab can't.
    if (theme === 'burgundy' || (theme === 'glass' && window.plannerWindow)) root.dataset.mpTheme = theme;
    root.style.setProperty('--glass', Number(localStorage.getItem('skyblock-planner-glass-opacity') || 35) / 100);
  } catch {
    // Without storage it is the Ember theme.
  }
})();
