// The button that opens and closes the timer overlay. app/timer.js owns that window.
(() => {
  const timer = window.plannerTimer;
  if (!timer) return; // Opened in a normal browser.
  const button = document.getElementById('timerButton');
  const show = (open) => button.setAttribute('aria-pressed', String(open));
  button.hidden = false;
  button.onclick = () => timer.toggle();
  timer.onChange(show);
  timer.isOpen().then(show);
})();
