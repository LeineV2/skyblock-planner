// The timer in the overlay window. Scrolling over the hours, minutes or seconds changes them.
(() => {
  const $ = (id) => document.getElementById(id);
  const KEY = 'skyblock-planner-timer-seconds';
  const MAX = 99 * 3600 + 59 * 60 + 59;
  const RING_SECONDS = 30;
  const units = [...document.querySelectorAll('[data-unit]')];
  const saved = Number(localStorage.getItem(KEY));

  let length = saved > 0 && saved <= MAX ? saved : 300; // What Reset goes back to, in seconds.
  let full = length; // What the bar at the bottom counts as full.
  let left = length; // While the timer stands still, in seconds.
  let endsAt = null; // While it runs.
  let started = false; // Running or paused, so not a fresh timer.
  let ring = null;
  let audio = null;
  let shown = null; // The second on screen.

  const remaining = () => (endsAt === null ? left : Math.max(0, (endsAt - Date.now()) / 1000));

  function draw() {
    const seconds = shown = Math.ceil(remaining());
    const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
    units.forEach((unit, i) => { unit.textContent = i ? String(parts[i]).padStart(2, '0') : parts[i]; });
    $('left').style.width = `${Math.min(100, (remaining() / full) * 100)}%`;
    $('toggle').textContent = ring ? 'Stop' : endsAt !== null ? 'Pause' : started ? 'Resume' : 'Start';
    $('toggle').disabled = !ring && seconds === 0;
    $('timer').classList.toggle('done', Boolean(ring));
  }

  function beep() {
    for (const [delay, pitch] of [[0, 880], [0.18, 880], [0.36, 1175]]) {
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      const at = audio.currentTime + delay;
      tone.frequency.value = pitch;
      volume.gain.setValueAtTime(0.25, at);
      volume.gain.exponentialRampToValueAtTime(0.001, at + 0.16);
      tone.connect(volume).connect(audio.destination);
      tone.start(at);
      tone.stop(at + 0.17);
    }
  }

  function silence() {
    clearInterval(ring?.repeat);
    clearTimeout(ring?.end);
    ring = null;
  }

  function reset() {
    silence();
    endsAt = null;
    started = false;
    left = full = length;
    draw();
  }

  function finish() {
    endsAt = null;
    left = 0;
    beep();
    ring = { repeat: setInterval(beep, 1200), end: setTimeout(reset, RING_SECONDS * 1000) };
  }

  function toggle() {
    if (ring) return reset();
    if (endsAt !== null) {
      left = remaining();
      endsAt = null;
    } else {
      audio ??= new AudioContext(); // Browsers only allow sound after a click, like this one.
      if (!started) {
        length = left;
        localStorage.setItem(KEY, length);
      }
      started = true;
      endsAt = Date.now() + left * 1000;
    }
    draw();
  }

  function change(seconds) {
    if (ring) { // Scrolling at the end sets up a new timer from zero.
      silence();
      started = false;
    }
    const next = Math.min(MAX, Math.max(0, remaining() + seconds));
    if (endsAt !== null && next > 0) endsAt = Date.now() + next * 1000;
    else {
      endsAt = null;
      left = next;
      if (next === 0) started = false;
    }
    if (started) full = Math.max(full, next);
    else if (next > 0) {
      length = full = next;
      localStorage.setItem(KEY, length);
    }
    draw();
  }

  // A mouse wheel sends about 100 per notch, a touchpad many small amounts that have to add up first.
  let scrolled = 0;
  document.addEventListener('wheel', (event) => {
    event.preventDefault();
    if (event.ctrlKey) return;
    if (Math.sign(event.deltaY) !== Math.sign(scrolled)) scrolled = 0;
    scrolled += event.deltaY;
    if (Math.abs(scrolled) < 50) return;
    const notches = Math.sign(scrolled) * Math.max(1, Math.round(Math.abs(scrolled) / 100));
    scrolled = 0;
    // Next to the numbers, scrolling changes the minutes.
    const unit = Number(event.target.closest('[data-unit]')?.dataset.unit || 60);
    change(-notches * unit);
  }, { passive: false });

  $('toggle').onclick = toggle;
  $('reset').onclick = reset;
  $('close').onclick = () => window.plannerTimer.toggle();
  setInterval(() => {
    if (endsAt === null) return;
    if (remaining() === 0) finish();
    if (ring || Math.ceil(remaining()) !== shown) draw(); // Nothing to redraw within a second.
  }, 100);
  draw();
})();
