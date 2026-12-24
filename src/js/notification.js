// Draws the event pop-ups in their own window. src-tauri/src/notifications.rs owns that window.
(() => {
  const box = document.getElementById('notes');
  let newest = 0; // The last one that was drawn, so each sound plays once.

  function chime() {
    const audio = new AudioContext();
    for (const [delay, pitch] of [[0, 660], [0.14, 990]]) {
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      const at = audio.currentTime + delay;
      tone.frequency.value = pitch;
      volume.gain.setValueAtTime(0.2, at);
      volume.gain.exponentialRampToValueAtTime(0.001, at + 0.35);
      tone.connect(volume).connect(audio.destination);
      tone.start(at);
      tone.stop(at + 0.36);
      tone.onended = () => { if (delay) audio.close(); };
    }
  }

  function draw(notes) {
    box.replaceChildren(...notes.map(({ id, title, text }) => {
      const note = document.createElement('div');
      note.className = 'note';
      const name = document.createElement('strong');
      name.textContent = title;
      const when = document.createElement('span');
      when.textContent = text;
      const close = document.createElement('button');
      close.textContent = '×';
      close.setAttribute('aria-label', `Close ${title}`);
      close.onclick = () => window.plannerNotifications.dismiss(id);
      note.append(name, when, close);
      return note;
    }));
    if (notes.some(({ id, sound }) => sound && id > newest)) chime();
    newest = Math.max(newest, ...notes.map(({ id }) => id));
  }

  window.plannerNotifications.onChange(draw);
  window.plannerNotifications.current().then(draw);
})();
