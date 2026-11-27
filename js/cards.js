// Card pile: rendering, drag / flick, flip and throw animations.
// Every motion is driven from the shared ticker and only writes transforms.
// The drunker the table (drunk.e), the sloppier the hands:
//   flip  -> slower, overshoots and wobbles, may spin an extra turn or fail once ("lật hụt")
//   throw -> wobbly path, more spin, may slip and drop ("tuột tay"), may stall mid-air (hiccup)
//   drag  -> card lags behind the finger and shakes ("tay run")
//   idle  -> double vision ghost of the text and swimming letters
import { subscribe, wake, perf } from "./ticker.js";
import { drunk } from "./fx.js";
import { splitSpoiler } from "./content.js";
import { smoothstep } from "./drunk.js";

const rand = (a, b) => a + Math.random() * (b - a);
const BLUR_FADE_DRUNK = 1.4; // seconds; tuned so blurred time is ~half of the old flow
const DEPTH = 3; // cards rendered in the pile

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const easeOutBack = (k) => (x) => 1 + (k + 1) * Math.pow(x - 1, 3) + k * Math.pow(x - 1, 2);
const easeOutQuad = (x) => 1 - (1 - x) * (1 - x);
const easeOutBounce = (x) => {
  const n = 7.5625, d = 2.75;
  if (x < 1 / d) return n * x * x;
  if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75;
  if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375;
  return n * (x -= 2.625 / d) * x + 0.984375;
};

function glasses(level) {
  let h = "";
  for (let i = 1; i <= 5; i++) h += `<svg class="${i <= level ? "on" : "off"}"><use href="#i-glass"/></svg>`;
  return h;
}

function lenClass(n) {
  return n > 135 ? "len-xl" : n > 95 ? "len-l" : n > 60 ? "len-m" : "";
}

function frontHTML(card) {
  const { text, answer } = splitSpoiler(card.t);
  const spoiler = answer ? `<span class="spoiler" data-answer="${esc(answer)}">${esc(answer)}</span>` : "";
  return `
    <span class="chip">${esc(card.c)}</span>
    <p class="card-text ${lenClass(text.length)}"><span>${esc(text)}${spoiler ? "<br>" + spoiler : ""}</span></p>
    <div class="level"><span>ĐỘ ĐÔ</span><i>${glasses(card.l)}</i></div>
    <div class="kiss" aria-hidden="true"><svg viewBox="0 0 64 40"><use href="#i-lips"/></svg></div>`;
}

// Card back emblems. They are inline (not <use>) so their parts can be animated:
// the mug pours, clinks "DZÔ!" and gets downed in a loop; the heart beats; the lips pucker.
// CSS runs these only on the top card while it is still face down (.is-top:not(.is-front)).
const mugSVG = (id) => `
  <svg class="emblem-svg mug" viewBox="0 0 64 64" aria-hidden="true">
    <defs><clipPath id="mug-${id}"><path d="M14 18h26v35a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3z"/></clipPath></defs>
    <g transform="translate(4 0)"><!-- the heavy body sits left of the handle: nudge right so it reads centred -->
      <g clip-path="url(#mug-${id})">
        <g class="beer">
          <rect x="10" y="14" width="34" height="46" fill="#ffae2b" opacity=".9"/>
          <rect x="10" y="14" width="34" height="3" fill="#ffd27a" opacity=".95"/>
          <circle class="bub b1" cx="20" cy="54" r="1.6"/><circle class="bub b2" cx="27" cy="56" r="1.2"/>
          <circle class="bub b3" cx="34" cy="53" r="1.4"/><circle class="bub b4" cx="23" cy="57" r="1"/>
        </g>
      </g>
      <path d="M12 16h30v38a4 4 0 0 1-4 4H16a4 4 0 0 1-4-4z" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/>
      <path d="M42 24h6a6 6 0 0 1 6 6v10a6 6 0 0 1-6 6h-6" fill="none" stroke="currentColor" stroke-width="3.5"/>
      <g class="foam">
        <g class="foam-boil">
          <rect x="14" y="14.5" width="26" height="6.5" fill="#fff"/>
          <path d="M10 16c0-6 5-9 9-8 2-4 9-5 12-1 4-2 10 0 11 5 3 0 4 2 4 4z" fill="#fff" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>
        </g>
      </g>
      <!-- foam that spills over the rim and runs down the glass while the mug shakes -->
      <g class="drips">
        <g class="drip d1" style="--len:19px"><line x1="12.5" y1="16" x2="12.5" y2="35" pathLength="1"/><circle cx="12.5" cy="16" r="2.2"/></g>
        <g class="drip d2" style="--len:13px"><line x1="22" y1="18" x2="22" y2="31" pathLength="1"/><circle cx="22" cy="18" r="1.9"/></g>
        <g class="drip d3" style="--len:16px"><line x1="35" y1="17" x2="35" y2="33" pathLength="1"/><circle cx="35" cy="17" r="2.1"/></g>
      </g>
    </g>
  </svg>`;
const BACKS = {
  group: [(id) => mugSVG(id), "DZÔ!"],
  toinai: [() => `<svg class="emblem-svg heart" viewBox="0 0 64 64" aria-hidden="true"><use href="#i-heart"/></svg>`, "TỚI NÁI"],
  couple: [() => `<svg class="emblem-svg lips" viewBox="0 0 64 64" aria-hidden="true"><use href="#i-lips"/></svg>`, "ĐÔI TA"],
};
const backHTML = (mode, id) => {
  const [icon, word] = BACKS[mode] || BACKS.group;
  return `<div class="back-emblem"><span class="tap-ripple"></span><span class="tap-ripple r2"></span>${icon(id)}</div>
     <div class="back-word">${word}</div>`;
};

class CardView {
  constructor(card, index, mode) {
    this.card = card;
    this.index = index;
    const el = document.createElement("div");
    el.className = "card";
    el.dataset.cat = card.c;
    el.innerHTML = `
      <div class="card-inner">
        <div class="card-face card-back">${backHTML(mode, index)}</div>
        <div class="card-face card-front">${frontHTML(card)}</div>
      </div>
      <div class="card-ghost"><div class="card-face card-front">${frontHTML(card)}</div></div>`;
    this.el = el;
    this.inner = el.firstElementChild;
    this.text = el.querySelector(".card-inner .card-text");
    this.ghost = el.querySelector(".card-ghost");
    this.ghostShown = false;

    // current + target transform state, spring velocities
    this.s = { x: 0, y: 0, r: 0, sc: 1, fa: 0, tx: 0, ty: 0, lift: 0 };
    this.t = { x: 0, y: 0, r: 0, sc: 1, tx: 0, ty: 0 };
    this.v = { x: 0, y: 0, r: 0, sc: 0, tx: 0, ty: 0 };
    this.mode = "settle";
    this.front = false;
    this.messy = rand(-1, 1);
    this.last = "";
    this.lastInner = "";
  }

  render(jx = 0, jy = 0, mul = 1) {
    const s = this.s;
    const sc = s.sc * (1 + s.lift) * mul;
    const tr = `translate3d(${(s.x + jx).toFixed(1)}px,${(s.y + jy - s.lift * 160).toFixed(1)}px,0) rotate(${s.r.toFixed(2)}deg) scale(${sc.toFixed(4)})`;
    if (tr !== this.last) { this.el.style.transform = tr; this.last = tr; }
    const ti = `rotateX(${s.tx.toFixed(2)}deg) rotateY(${(s.fa + s.ty).toFixed(2)}deg)`;
    if (ti !== this.lastInner) { this.inner.style.transform = ti; this.lastInner = ti; }
  }
}

export class CardController {
  constructor({ pile, swipeHint, onReveal, onRemoved, onHint, onBurp, vibrate, particles }) {
    Object.assign(this, { pile, swipeHint, onReveal, onRemoved, onHint, onBurp, vibrate, particles });
    this.nudgeTimer = 0;
    this.nudgeDir = -1;
    this.deck = [];
    this.index = 0;
    this.views = []; // [top, below, ...]
    this.flying = new Set();
    this.drag = null;
    this.busy = false;
    this.size = { w: 300, h: 530 };
    this.measure();
    addEventListener("resize", () => this.measure());

    pile.addEventListener("pointerdown", (ev) => this.down(ev));
    pile.addEventListener("pointermove", (ev) => this.move(ev));
    pile.addEventListener("pointerup", (ev) => this.up(ev));
    pile.addEventListener("pointercancel", (ev) => this.up(ev, true));
    subscribe((dt, t) => this.tick(dt, t));
  }

  measure() {
    const r = this.pile.getBoundingClientRect();
    if (r.width) this.size = { w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
  }

  get top() { return this.views[0]; }

  setDeck(deck, index, revealed, mode = "group") {
    this.mode = mode;
    this.deck = deck;
    this.index = index;
    for (const v of this.views) v.el.remove();
    for (const v of this.flying) v.el.remove();
    this.flying.clear();
    this.views = [];
    this.measure();
    this.fill(true);
    if (revealed && this.top) {
      this.top.front = true;
      this.top.el.classList.add("is-front");
      this.armNudge();
      this.top.s.fa = 180;
      this.top.render();
    }
    wake();
  }

  /** keep DEPTH cards in the pile; deal-in animation for new ones */
  fill(dealIn = false) {
    while (this.views.length < DEPTH && this.index + this.views.length < this.deck.length) {
      const i = this.index + this.views.length;
      const v = new CardView(this.deck[i], i, this.mode);
      // alternate sides more often than not, so the pile never looks biased one way
      const side = Math.random() < 0.7 ? -Math.sign(this.lastMessy || 1) : Math.sign(this.lastMessy || 1);
      v.messy = side * rand(0.35, 1);
      this.lastMessy = v.messy;
      const k = this.views.length;
      this.pile.prepend(v.el); // lower cards first in DOM => behind
      this.views.push(v);
      if (dealIn) {
        v.s.y = -innerHeight * 0.6 - k * 60;
        v.s.r = rand(-25, 25);
        v.s.sc = 1.5;
      } else {
        v.s.y = 30; v.s.sc = 0.9;
      }
      this.layout(v, k);
      v.render();
    }
    this.views.forEach((v, k) => {
      this.layout(v, k);
      v.el.classList.toggle("is-top", k === 0); // only the top card animates its back emblem
    });
  }

  /** resting place of a card at depth k: messier as the table gets drunk */
  layout(v, k) {
    const e = drunk.e;
    v.t.x = k * v.messy * (3 + 10 * e);
    v.t.y = k * 7;
    v.t.r = k === 0 ? v.messy * (0.6 + 1.5 * e) : v.messy * (2.5 + 9 * e);
    v.t.sc = 1 - k * 0.035;
    v.t.tx = 0; v.t.ty = 0;
    if (v.mode !== "flip" && v.mode !== "drag") v.mode = "settle";
  }

  // ---------------------------------------------------------------- input
  local(ev) {
    return { x: ev.clientX - this.size.cx, y: ev.clientY - this.size.cy };
  }

  down(ev) {
    const v = this.top;
    if (!v || v.mode === "flip" || this.drag) return;
    if (ev.button > 0) return;
    this.measure();
    this.pile.setPointerCapture(ev.pointerId);
    const p = this.local(ev);
    this.drag = {
      id: ev.pointerId, v, start: p, startTime: performance.now(), x0: v.s.x, y0: v.s.y,
      gx: p.x - v.s.x, gy: p.y - v.s.y, p, samples: [{ x: p.x, y: p.y, t: performance.now() }], moved: 0,
    };
    v.mode = "drag";
    this.armNudge(); // any touch restarts the 10 s idle timer
    v.t.x = v.s.x; v.t.y = v.s.y;
    this.particles.setPointer(ev.clientX, ev.clientY, true);
    wake();
  }

  move(ev) {
    const d = this.drag;
    if (!d || ev.pointerId !== d.id) return;
    const p = this.local(ev);
    d.p = p;
    const now = performance.now();
    d.samples.push({ x: p.x, y: p.y, t: now });
    while (d.samples.length > 2 && now - d.samples[0].t > 100) d.samples.shift();
    d.moved = Math.max(d.moved, Math.hypot(p.x - d.start.x, p.y - d.start.y));
    this.particles.setPointer(ev.clientX, ev.clientY, true);
  }

  up(ev, cancel = false) {
    const d = this.drag;
    if (!d || ev.pointerId !== d.id) return;
    this.drag = null;
    this.particles.setPointer(ev.clientX, ev.clientY, false);
    const v = d.v;
    const dur = performance.now() - d.startTime;
    const first = d.samples[0], last = d.samples[d.samples.length - 1];
    const dt = Math.max(16, last.t - first.t) / 1000;
    const vx = (last.x - first.x) / dt, vy = (last.y - first.y) / dt;
    const speed = Math.hypot(vx, vy);
    const dx = v.s.x, dy = v.s.y;
    const dist = Math.hypot(dx, dy);

    v.mode = "settle";
    this.layout(v, 0);

    if (cancel) return;
    if (d.moved < 10 && dur < 400) return this.tap(v);
    if (!v.front) {
      this.onHint?.("Chạm vào lá bài để lật trước đã!");
      return;
    }
    if (speed > 700 || dist > this.size.w * 0.32) {
      let tvx = vx, tvy = vy;
      if (speed < 900) {
        const n = Math.hypot(dx, dy) || 1;
        tvx = (dx / n) * 1500; tvy = (dy / n) * 1500;
      }
      this.throwCard(v, tvx, tvy, d.gy);
    }
  }

  tap(v) {
    if (!v.front) return this.flip();
    // pointer capture retargets events to the pile, so any tap toggles the answer
    const s = v.el.querySelector(".card-inner .spoiler");
    if (s) {
      s.classList.toggle("show");
      v.el.querySelector(".card-ghost .spoiler")?.classList.toggle("show");
      return;
    }
    // little nudge so it feels alive, and remind how to continue
    v.v.r += (Math.random() < 0.5 ? -1 : 1) * 120;
    this.onHint?.("Vuốt lá bài đi để bốc lá tiếp theo");
  }

  // ---------------------------------------------------------------- actions
  /** primary action for keyboard / next button; dir 0 = random side */
  next(dir = 0) {
    const v = this.top;
    if (!v || v.mode === "flip") return;
    if (!v.front) return this.flip();
    if (!dir) dir = Math.random() < 0.5 ? -1 : 1;
    this.throwCard(v, dir * rand(1400, 1900), rand(-700, 250), rand(-50, 50));
  }

  flip() {
    const v = this.top;
    if (!v || v.front || v.mode === "flip") return;
    const e = drunk.e;
    const segs = [];
    const fumble = e > 0.6 && this.index > 2 && Math.random() < (e - 0.6) * 0.9;
    if (fumble) {
      segs.push({ from: 0, to: 100 + rand(-10, 15), dur: 0.26, ease: easeOutQuad });
      segs.push({ from: null, to: 0, dur: 0.42, ease: easeOutBounce, burp: "Lật hụt!" });
      segs.push({ pause: 0.12 });
    }
    const adult = this.mode !== "group";
    if (adult && !fumble) {
      segs.push({ from: 0, to: rand(28, 42), dur: 0.34, ease: easeOutQuad, tease: true });
      segs.push({ pause: 0.2 + 0.15 * Math.random() });
    }
    const spins = e > 0.45 && Math.random() < Math.min(0.6, (e - 0.45) * 1.3) ? 1 : 0;
    const final = 180 + 360 * spins;
    segs.push({ from: null, to: final, dur: 0.46 + 0.5 * e + spins * 0.25, ease: easeOutBack(1.1 + 2.6 * e), main: true });
    v.flipPlan = {
      segs, seg: 0, t: 0,
      tiltX: rand(-1, 1) * 30 * e,
      wobble: 24 * e, wobbleT: -1,
      rz: v.t.r + rand(-1, 1) * (2 + 10 * e),
    };
    v.mode = "flip";
    v.el.classList.add("is-flipping");
    const blur = e > 0.1 ? 1 + 7 * e : 0;
    v.text.style.transition = "none";
    v.text.style.filter = blur ? `blur(${blur.toFixed(1)}px)` : "";
    v.unblurred = false;
    this.vibrate?.(12);
    wake();
  }

  throwCard(v, vx, vy, grabY = 0) {
    const e = drunk.e;
    v.mode = "throw";
    const ph = {
      t: 0, vx, vy, g: 0,
      w: (vx / 22) * (grabY > 0 ? -1 : 1) * (1 + 2 * e) + rand(-1, 1) * 260 * e,
      wobA: 2600 * e, wobF: rand(7, 11), wobP: rand(0, 6.28),
      hicAt: Math.random() < 0.35 * e ? rand(0.08, 0.16) : -1, hicDur: 0.1,
    };
    if (e > 0.5 && Math.random() < (e - 0.5) * 0.6) {
      // slips out of the hand and falls
      ph.vx = vx * 0.22; ph.vy = 120; ph.g = 2800; ph.w = rand(-1, 1) * 420;
      this.onBurp?.("Tuột tay!");
    }
    v.phys = ph;
    v.ghost.style.opacity = 0;
    v.ghostShown = false;
    this.flying.add(v);
    this.stopNudge();
    this.views.shift();
    this.index++;
    this.vibrate?.(15);
    this.fill();
    this.onRemoved?.(this.index);
    wake();
  }

  // ---------------------------------------------------------------- frame
  tick(dt, t) {
    const e = drunk.e;
    let alive = this.flying.size > 0 || !!this.drag;

    for (const v of this.flying) {
      const p = v.phys;
      p.t += dt;
      if (this.mode !== "group" && !perf.lowPower) {
        p.trail = (p.trail || 0) + dt;
        if (p.trail > 0.035) {
          p.trail = 0;
          this.particles.emit(Math.random() < 0.7 ? "heart" : "sparkle", this.size.cx + v.s.x, this.size.cy + v.s.y);
        }
      }
      let step = dt;
      if (p.hicAt > 0 && p.t > p.hicAt && p.t < p.hicAt + p.hicDur) step = dt * 0.08;
      const n = Math.hypot(p.vx, p.vy) || 1;
      const a = p.wobA * Math.sin(p.t * p.wobF + p.wobP);
      p.vx += (-p.vy / n) * a * step;
      p.vy += ((p.vx / n) * a + p.g) * step;
      v.s.x += p.vx * step;
      v.s.y += p.vy * step;
      v.s.r += p.w * step;
      v.s.sc = Math.max(0.82, v.s.sc - 0.1 * step);
      v.render();
      const out = Math.abs(v.s.x) > innerWidth / 2 + this.size.w || v.s.y > innerHeight + this.size.h * 0.6 || v.s.y < -innerHeight - this.size.h * 0.6;
      if (out || p.t > 3) { v.el.remove(); this.flying.delete(v); }
    }

    this.views.forEach((v, k) => {
      if (v.mode === "drag") {
        alive = true;
        const d = this.drag;
        const rubber = v.front ? 1 : 0.22;
        const tx = d.x0 + (d.p.x - d.start.x) * rubber;
        const ty = d.y0 + (d.p.y - d.start.y) * rubber;
        const follow = 1 - Math.exp(-dt * (38 - 28 * e)); // drunk hands lag behind
        v.s.x += (tx - v.s.x) * follow;
        v.s.y += (ty - v.s.y) * follow;
        const sign = d.gy < 0 ? 1 : -1;
        v.s.r += (v.t.r + (v.s.x / this.size.w) * 16 * sign - v.s.r) * follow;
        const rx = -(d.p.y - v.s.y) / this.size.h * 24;
        const ry = (d.p.x - v.s.x) / this.size.w * 24;
        v.s.tx += (rx - v.s.tx) * follow;
        v.s.ty += (ry - v.s.ty) * follow;
        const jit = 6 * e;
        v.render(jit * Math.sin(t * 13.1) * Math.sin(t * 2.3), jit * Math.sin(t * 11.7 + 1) * Math.sin(t * 1.9));
      } else if (v.mode === "flip") {
        alive = true;
        this.stepFlip(v, dt);
      } else {
        if (this.spring(v, dt)) alive = true;
        // 18+ modes: the top card "breathes" with the heartbeat
        const breath = k === 0 && drunk.beat ? 1 + drunk.beat * (0.006 + 0.014 * e) : 1;
        if (k === 0 && v.front && e > 0.18 && !perf.lowPower) {
          // jitter of an unsteady hand while the card just sits there
          v.render(Math.sin(t * 1.7) * 2.5 * e, Math.sin(t * 1.3 + 2) * 2 * e, breath);
        } else v.render(0, 0, breath);
      }
    });

    // double vision + swimming text on the visible card
    const v = this.top;
    if (v && v.front && v.mode !== "flip") {
      const gOn = smoothstep(0.22, 0.95, e) * (perf.lowPower ? 0.6 : 1);
      if (gOn > 0.01) {
        alive = true;
        const amp = 3 + 13 * e;
        const gx = amp * Math.sin(t * 1.6) + amp * 0.4 * Math.sin(t * 4.1);
        const gy = amp * 0.45 * Math.cos(t * 1.25);
        v.ghost.style.opacity = (0.42 * gOn * (0.75 + 0.25 * Math.sin(t * 0.9))).toFixed(3);
        v.ghost.style.transform = `translate3d(${gx.toFixed(1)}px,${gy.toFixed(1)}px,0)`;
        v.ghostShown = true;
        const sk = Math.sin(t * 1.1) * 3.2 * e;
        const sy = 1 + Math.sin(t * 1.9) * 0.025 * e;
        v.text.style.transform = `skewX(${sk.toFixed(2)}deg) scaleY(${sy.toFixed(4)})`;
      } else if (v.ghostShown) {
        v.ghost.style.opacity = 0;
        v.text.style.transform = "";
        v.ghostShown = false;
      }
    }
    return alive;
  }

  /** damped springs toward the target; bouncier when drunk */
  spring(v, dt) {
    const e = drunk.e;
    const k = 210 - 90 * e;
    const zeta = 0.78 - 0.4 * e;
    const c = 2 * Math.sqrt(k) * zeta;
    let moving = false;
    for (const key of ["x", "y", "r", "sc", "tx", "ty"]) {
      const kk = key === "sc" ? k * 1.2 : k;
      v.v[key] += (-kk * (v.s[key] - v.t[key]) - c * v.v[key]) * dt;
      v.s[key] += v.v[key] * dt;
      if (Math.abs(v.s[key] - v.t[key]) > 0.02 || Math.abs(v.v[key]) > 0.05) moving = true;
      else { v.s[key] = v.t[key]; v.v[key] = 0; }
    }
    if (v.s.lift > 0.001) { v.s.lift *= Math.exp(-dt * 12); moving = true; } else v.s.lift = 0;
    return moving;
  }

  stepFlip(v, dt) {
    const plan = v.flipPlan;
    this.spring(v, dt);
    if (plan.seg < plan.segs.length) {
      const seg = plan.segs[plan.seg];
      plan.t += dt;
      if (seg.pause) {
        if (plan.t >= seg.pause) { plan.seg++; plan.t = 0; }
      } else {
        if (seg.from === null) seg.from = v.s.fa;
        if (seg.burp && !seg.burped) { seg.burped = true; this.onBurp?.(seg.burp); }
        const x = Math.min(1, plan.t / seg.dur);
        v.s.fa = seg.from + (seg.to - seg.from) * seg.ease(x);
        // very drunk (> 50%): start clearing the blur the moment the text side
        // turns into view instead of after the wobble -> text readable ~2x sooner
        if (seg.main && drunk.e > 0.5 && !v.unblurred && v.s.fa > 90) this.unblur(v, BLUR_FADE_DRUNK);
        const arc = Math.sin(Math.PI * Math.min(1, x));
        v.s.lift = arc * (0.06 + 0.08 * drunk.e);
        v.s.tx = plan.tiltX * arc;
        if (seg.main) v.t.r = v.t.r + (plan.rz - v.t.r) * Math.min(1, dt * 6);
        if (x >= 1) {
          plan.seg++; plan.t = 0;
          if (seg.main) { plan.wobbleT = 0; v.s.fa = 180; }
        }
      }
    } else if (plan.wobbleT >= 0) {
      // drunk wobble after landing
      plan.wobbleT += dt;
      const w = plan.wobble * Math.exp(-plan.wobbleT * 5) * Math.sin(plan.wobbleT * 17);
      v.s.fa = 180 + w;
      v.s.lift *= Math.exp(-dt * 10);
      if (plan.wobbleT > 0.8 || plan.wobble < 0.5) this.endFlip(v);
    }
    v.render();
  }

  // ---------------------------------------------------------------- swipe teaser
  // After 10 s on the content face without a swipe, the card leans toward one
  // side and springs back, with a glowing "Vuốt đi!" streak. Repeats every 3 s,
  // alternating sides, until the player touches the card.
  armNudge(delay = 10000, keepHint = false) {
    clearTimeout(this.nudgeTimer);
    if (!keepHint) this.swipeHint?.classList.remove("show");
    this.nudgeTimer = setTimeout(() => this.nudge(), delay);
  }

  stopNudge() {
    clearTimeout(this.nudgeTimer);
    this.swipeHint?.classList.remove("show");
  }

  nudge() {
    const v = this.top;
    if (!v || !v.front || this.drag || v.mode !== "settle" || document.hidden || !this.pile.offsetParent) {
      if (v && v.front) this.armNudge(4000, true);
      return;
    }
    const dir = (this.nudgeDir = -this.nudgeDir);
    v.v.x += dir * 650;
    v.v.r += dir * 60;
    v.v.ty += dir * 90; // a hint of 3D tilt, like a thumb pushing the edge
    wake();
    const h = this.swipeHint;
    if (h && drunk.scale > 0) {
      h.classList.remove("show", "left", "right");
      void h.offsetWidth; // restart the CSS animation
      h.classList.add("show", dir > 0 ? "right" : "left");
    }
    this.armNudge(3000, true);
  }

  /** fade the "blurry eyes" off the card text over `sec` seconds */
  unblur(v, sec) {
    v.unblurred = true;
    v.text.style.transition = `filter ${sec}s ease-out`;
    v.text.style.filter = "";
  }

  endFlip(v) {
    v.s.fa = 180;
    v.s.tx = 0;
    v.mode = "settle";
    v.front = true;
    v.flipPlan = null;
    if (!v.unblurred) this.unblur(v, 0.8);
    v.el.classList.remove("is-flipping");
    v.el.classList.add("is-front");
    this.armNudge();
    this.onReveal?.(v.card, v.index);
  }
}
