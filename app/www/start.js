/* Nook start: show the crow splash, restore the session, then reveal the right screen. */
'use strict';
(async function start() {
  const t0 = Date.now(); let ok = false;
  try { ok = await boot(); } catch { /* fall through to the sign-in screen */ }
  if (!ok) authEl.classList.remove('hidden');
  setTimeout(() => { const s = $('#splash'); s.classList.add('out'); setTimeout(() => s.remove(), 400); }, Math.max(0, 900 - (Date.now() - t0)));
})();
