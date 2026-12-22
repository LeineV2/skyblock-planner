// The update button. app/updater.js does the work and reports its state here.
(() => {
  const updates = window.plannerUpdates;
  if (!updates) return; // Opened in a normal browser.
  const button = document.getElementById('updateButton');
  const labels = {
    idle: () => 'Check for updates',
    checking: () => 'Checking…',
    latest: () => 'Up to date',
    downloading: (state) => `Downloading ${state.progress}%`,
    ready: (state) => `Update to ${state.version}`,
    installer: (state) => `Download ${state.version}`,
    error: () => 'Update failed, try again',
  };

  function show(state) {
    button.hidden = !labels[state.status];
    if (button.hidden) return;
    button.textContent = labels[state.status](state);
    button.title = `Installed version: ${state.current}`;
    button.disabled = state.status === 'checking' || state.status === 'downloading';
    button.classList.toggle('update-ready', state.status === 'ready' || state.status === 'installer');
  }

  button.onclick = () => updates.install();
  updates.onChange(show);
  updates.state().then(show);
})();
