// The update button. src-tauri/src/updater.rs does the work and reports its state here.
(() => {
  const updates = window.plannerUpdates;
  if (!updates) return; // Opened in a normal browser.
  const button = document.getElementById('updateButton');
  const actions = document.getElementById('actionsBuilds');
  const labels = {
    idle: () => 'Check for updates',
    checking: () => 'Checking…',
    latest: () => 'Up to date',
    downloading: (state) => `Downloading ${state.progress}%`,
    ready: (state) => `${state.back ? 'Go back' : 'Update'} to ${state.version}`,
    installer: (state) => `Download ${state.version}`,
    error: () => 'Update failed, try again',
  };

  function show(state) {
    button.hidden = !labels[state.status];
    document.getElementById('updateSettings').hidden = button.hidden;
    if (button.hidden) return;
    actions.checked = state.channel === 'actions';
    button.textContent = labels[state.status](state);
    button.title = `Installed version: ${state.current}`;
    button.disabled = state.status === 'checking' || state.status === 'downloading';
    actions.disabled = button.disabled;
    button.classList.toggle('update-ready', state.status === 'ready' || state.status === 'installer');
  }

  button.onclick = () => updates.install();
  actions.onchange = () => updates.useActions(actions.checked);
  updates.onChange(show);
  updates.state().then(show);
})();
