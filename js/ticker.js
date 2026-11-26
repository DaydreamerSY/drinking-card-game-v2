// One requestAnimationFrame loop for the whole game.
// Subscribers return true while they still need frames; when nobody does,
// the loop sleeps until wake() is called. It also sleeps while the tab is hidden.
const subs = new Set();
let running = false;
let last = 0;
let frameTimes = [];
let slowWindows = 0;
export const perf = { avg: 16.7, lowPower: false };

function frame(now) {
  if (!running) return;
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
  last = now;

  // adaptive quality: if frames are slow for a while, switch to low power mode
  frameTimes.push(dt * 1000);
  if (frameTimes.length >= 60) {
    perf.avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
    frameTimes = [];
    // 3 slow windows in a row (~3 s of < 40 fps) => low power mode
    slowWindows = perf.avg > 25 ? slowWindows + 1 : 0;
    if (!perf.lowPower && slowWindows >= 3) perf.lowPower = true;
  }

  let alive = false;
  for (const fn of subs) if (fn(dt, now / 1000)) alive = true;
  if (alive && !document.hidden) requestAnimationFrame(frame);
  else running = false;
}

export function wake() {
  if (running || document.hidden) return;
  running = true;
  last = performance.now();
  requestAnimationFrame(frame);
}

export function subscribe(fn) {
  subs.add(fn);
  wake();
  return () => subs.delete(fn);
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) { frameTimes = []; slowWindows = 0; wake(); }
});
