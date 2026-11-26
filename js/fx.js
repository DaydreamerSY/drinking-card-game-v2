// Visual effects: particle canvas (finger trail, bubbles, hearts, lips, petals,
// sparkles) and the ambient layer: drunk sway, blinking eyelids, hiccups, tint,
// and in the 18+ modes a heartbeat with pulsing heat and steam.
import { subscribe, wake, perf } from "./ticker.js";
import { smoothstep } from "./drunk.js";

const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[(Math.random() * a.length) | 0];

/** Shared state read by other modules every frame.
 *  e = effective drunk/heat level (0..1), beat = heartbeat pulse (18+ modes) */
export const drunk = { d: 0, target: 0, scale: 1, e: 0, t: 0, mode: "group", beat: 0 };
export const isAdult = (mode) => mode === "toinai" || mode === "couple";

function sprite(size, draw) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d"), size);
  return c;
}
function glow(color) {
  return sprite(64, (g, s) => {
    const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(0.25, color);
    grd.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, s, s);
  });
}
function heartPath(g) {
  g.beginPath();
  g.moveTo(32, 54);
  g.bezierCurveTo(6, 38, 6, 14, 22, 12);
  g.bezierCurveTo(28, 11, 31, 15, 32, 19);
  g.bezierCurveTo(33, 15, 36, 11, 42, 12);
  g.bezierCurveTo(58, 14, 58, 38, 32, 54);
}

const SPRITES = {
  pink: () => glow("rgba(255,79,216,.9)"),
  cyan: () => glow("rgba(62,242,255,.9)"),
  heart: () => sprite(64, (g) => {
    g.fillStyle = "rgba(255,70,130,.95)";
    g.shadowColor = "rgba(255,60,120,1)";
    g.shadowBlur = 10;
    heartPath(g);
    g.fill();
  }),
  bubble: () => sprite(64, (g, s) => {
    g.strokeStyle = "rgba(255,235,170,.95)";
    g.lineWidth = 4;
    g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 4, 0, TAU); g.stroke();
    g.fillStyle = "rgba(255,255,255,.9)";
    g.beginPath(); g.arc(s * 0.36, s * 0.34, s * 0.09, 0, TAU); g.fill();
  }),
  // lipstick kiss mark
  lips: () => sprite(64, (g) => {
    g.translate(0, 12);
    g.fillStyle = "rgba(235,20,75,.92)";
    g.beginPath(); // upper lip with cupid's bow
    g.moveTo(3, 20); g.bezierCurveTo(11, 8, 22, 4, 28, 10); g.bezierCurveTo(30, 12, 34, 12, 36, 10);
    g.bezierCurveTo(42, 4, 53, 8, 61, 20); g.bezierCurveTo(50, 22, 40, 24, 32, 22); g.bezierCurveTo(24, 24, 14, 22, 3, 20);
    g.fill();
    g.fillStyle = "rgba(210,10,60,.92)";
    g.beginPath(); // lower lip
    g.moveTo(3, 21); g.bezierCurveTo(14, 25, 24, 27, 32, 26); g.bezierCurveTo(40, 27, 50, 25, 61, 21);
    g.bezierCurveTo(54, 34, 43, 39, 32, 39); g.bezierCurveTo(21, 39, 10, 34, 3, 21);
    g.fill();
    g.strokeStyle = "rgba(255,170,200,.5)";
    g.lineWidth = 1.2;
    for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(14 + i * 7, 27); g.lineTo(15 + i * 7, 35); g.stroke(); }
  }),
  // rose petal
  petal: () => sprite(64, (g) => {
    const grd = g.createLinearGradient(0, 8, 0, 56);
    grd.addColorStop(0, "rgba(255,90,140,.95)");
    grd.addColorStop(1, "rgba(160,0,50,.95)");
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(32, 6); g.bezierCurveTo(58, 18, 52, 50, 32, 58); g.bezierCurveTo(12, 50, 6, 18, 32, 6);
    g.fill();
  }),
  // 4-point twinkle
  sparkle: () => sprite(64, (g) => {
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 30);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(0.3, "rgba(255,150,210,.9)");
    grd.addColorStop(1, "rgba(255,80,160,0)");
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(32, 2); g.quadraticCurveTo(36, 28, 62, 32); g.quadraticCurveTo(36, 36, 32, 62);
    g.quadraticCurveTo(28, 36, 2, 32); g.quadraticCurveTo(28, 28, 32, 2);
    g.fill();
  }),
};
const ADDITIVE = new Set(["pink", "cyan", "bubble", "sparkle", "heart"]);

// ambient spawn recipes per mode: [kind, rate at e=0, extra rate at e=1]
const AMBIENT = {
  group: [["bubble", 0.6, 7]],
  toinai: [["heart", 0.6, 5], ["petal", 0.2, 1.6], ["sparkle", 0.6, 4]],
  couple: [["heart", 0.5, 3.5], ["lips", 0.15, 0.7], ["petal", 0.25, 1.8], ["sparkle", 0.5, 3]],
};

export class Particles {
  constructor(canvas) {
    this.cv = canvas;
    this.g = canvas.getContext("2d", { alpha: true });
    this.max = 260;
    this.p = [];
    for (let i = 0; i < this.max; i++) this.p.push({ on: false });
    this.sprites = Object.fromEntries(Object.entries(SPRITES).map(([k, f]) => [k, f()]));
    this.pointer = { x: 0, y: 0, down: false };
    this.emitAcc = 0;
    this.acc = {};
    this.dirty = false;
    this.enabled = true;
    this.resize();
    addEventListener("resize", () => this.resize());
    subscribe((dt) => this.tick(dt));
  }

  resize() {
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    this.dpr = dpr;
    this.w = innerWidth;
    this.h = innerHeight;
    this.cv.width = Math.round(this.w * dpr);
    this.cv.height = Math.round(this.h * dpr);
  }

  setPointer(x, y, down) {
    this.pointer.x = x;
    this.pointer.y = y;
    this.pointer.down = down;
    if (down) wake();
  }

  spawn(o) {
    for (const p of this.p) {
      if (!p.on) {
        Object.assign(p, { rot: 0, vr: 0, wob: 0, vx: 0, vy: 0 }, o, { on: true, age: 0 });
        return;
      }
    }
  }

  /** small particle shed by a flying card */
  emit(kind, x, y) {
    this.spawn({ kind, move: "fly", x, y, vx: rand(-60, 60), vy: rand(-80, 20), life: rand(0.5, 0.8), size: rand(12, 22), rot: rand(-0.4, 0.4) });
    wake();
  }

  /** hearts / lips / sparkles bursting outward from the card's edge (card reveal
   *  in 18+ modes); starting on the rim keeps the card text readable */
  burst(x, y, kinds, n = 18, rx = 0, ry = 0) {
    if (perf.lowPower) n = Math.ceil(n / 2);
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), sp = rand(160, 480);
      this.spawn({
        kind: pick(kinds), move: "fly", x: x + Math.cos(a) * rx, y: y + Math.sin(a) * ry,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120,
        life: rand(0.8, 1.3), size: rand(16, 34), rot: rand(-0.5, 0.5), vr: rand(-2, 2),
      });
    }
    wake();
  }

  ambient(dt, e, low) {
    if (e < 0.12) return;
    for (const [kind, base, extra] of AMBIENT[drunk.mode] || AMBIENT.group) {
      this.acc[kind] = (this.acc[kind] || 0) + dt * (base + extra * e) * (low ? 0.3 : 1);
      while (this.acc[kind] >= 1) {
        this.acc[kind]--;
        if (kind === "bubble" || kind === "heart") {
          this.spawn({ kind, move: "rise", x: rand(0, this.w), y: this.h + 20, vy: -rand(40, 130), life: rand(4, 8), size: rand(8, 18 + 10 * e), wob: rand(0, TAU) });
        } else if (kind === "petal") {
          this.spawn({ kind, move: "fall", x: rand(0, this.w), y: -20, vy: rand(40, 90), life: rand(7, 12), size: rand(12, 22), rot: rand(0, TAU), vr: rand(-1.6, 1.6), wob: rand(0, TAU) });
        } else if (kind === "lips") {
          this.spawn({ kind, move: "pop", x: rand(20, this.w - 20), y: rand(this.h * 0.12, this.h * 0.88), life: rand(1.4, 2.2), size: rand(30, 56), rot: rand(-0.5, 0.5) });
        } else if (kind === "sparkle") {
          this.spawn({ kind, move: "twinkle", x: rand(0, this.w), y: rand(0, this.h), life: rand(0.4, 0.9), size: rand(10, 26) });
        }
      }
    }
  }

  tick(dt) {
    const e = drunk.e;
    const low = perf.lowPower;
    let alive = false;

    if (this.enabled && this.pointer.down) {
      this.emitAcc += dt * (low ? 140 : 300);
      const hearts = isAdult(drunk.mode);
      while (this.emitAcc >= 1) {
        this.emitAcc--;
        const a = Math.random() * TAU, sp = rand(10, 60 + 160 * e);
        this.spawn({
          kind: hearts && Math.random() < 0.12 ? "heart" : Math.random() < 0.5 ? "pink" : "cyan",
          move: "trail", x: this.pointer.x + rand(-6, 6), y: this.pointer.y + rand(-6, 6),
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40 * e,
          life: rand(0.22, 0.32) + 0.35 * e, size: rand(18, 30),
        });
      }
    }
    if (this.enabled) this.ambient(dt, e, low);

    const g = this.g;
    const dpr = this.dpr;
    if (this.dirty) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, this.cv.width, this.cv.height);
      this.dirty = false;
    }
    let op = "";
    const beat = drunk.beat;

    for (const p of this.p) {
      if (!p.on) continue;
      p.age += dt;
      if (p.age >= p.life || p.y < -60 || p.y > this.h + 60) { p.on = false; continue; }
      alive = true;
      const k = p.age / p.life;
      let s = p.size, a = 1;
      switch (p.move) {
        case "rise":
          p.wob += dt * 2.2;
          p.x += Math.sin(p.wob) * 18 * dt;
          p.y += p.vy * dt;
          a = 0.35 * Math.min(1, (1 - k) * 3);
          if (p.kind === "heart") { a = 0.55 * Math.min(1, (1 - k) * 3); s *= 1 + beat * 0.25; }
          break;
        case "fall":
          p.wob += dt * 1.3;
          p.x += Math.sin(p.wob) * 30 * dt;
          p.y += p.vy * dt;
          p.rot += p.vr * dt;
          a = 0.55 * Math.min(1, (1 - k) * 4); // petals drift over the card: keep the text readable
          break;
        case "pop":
          s *= k < 0.12 ? 1.8 - (k / 0.12) * 0.8 : 1;
          a = k < 0.12 ? k / 0.12 : k > 0.6 ? (1 - k) / 0.4 : 1;
          a *= 0.7;
          break;
        case "twinkle":
          s *= Math.sin(Math.PI * k);
          a = 0.9;
          break;
        case "fly":
          p.vx *= Math.pow(0.12, dt); p.vy = p.vy * Math.pow(0.12, dt) + 260 * dt;
          p.x += p.vx * dt; p.y += p.vy * dt;
          p.rot += p.vr * dt;
          a = Math.min(1, (1 - k) * 2.5);
          s *= 0.6 + 0.4 * Math.min(1, k * 6);
          break;
        default: // finger trail
          p.vx *= 0.94; p.vy *= 0.94;
          p.x += p.vx * dt; p.y += p.vy * dt;
          a = 1 - k;
          s *= 0.54 * (1 - k);
      }
      const want = ADDITIVE.has(p.kind) ? "lighter" : "source-over";
      if (want !== op) { g.globalCompositeOperation = want; op = want; }
      g.globalAlpha = a;
      if (p.rot) {
        const c = Math.cos(p.rot) * dpr, sn = Math.sin(p.rot) * dpr;
        g.setTransform(c, sn, -sn, c, p.x * dpr, p.y * dpr);
        g.drawImage(this.sprites[p.kind], -s / 2, -s / 2, s, s);
      } else {
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.drawImage(this.sprites[p.kind], p.x - s / 2, p.y - s / 2, s, s);
      }
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
    this.dirty = alive;
    return alive || this.pointer.down;
  }
}

export class Ambience {
  constructor({ stage, bg, vignette, tint, lids, burp, meter, heat, steam, vibrate }) {
    Object.assign(this, { stage, bg, vignette, tint, lids, burpEl: burp, meter, heat, steam, vibrate });
    this.active = false;
    this.hy = 0; this.hv = 0;
    this.nextBlink = 0;
    this.nextHic = 0;
    this.lastVig = -1;
    this.clean = true;
    this.heatOn = false;
    this.blinks = [];
    this.lidsClosed = false;
    subscribe((dt, t) => this.tick(dt, t));
  }

  setActive(on) {
    this.active = on;
    if (on) wake();
  }

  setTarget(d, instant = false) {
    drunk.target = d;
    if (instant) drunk.d = d;
    wake();
  }

  burp(text) {
    const el = this.burpEl;
    el.textContent = text;
    el.classList.remove("show");
    void el.offsetWidth; // restart the CSS animation
    el.classList.add("show");
  }

  hiccup() {
    if (isAdult(drunk.mode)) {
      this.hv -= 120 + 160 * drunk.e;
      this.burp(pick(["Thình thịch!", "Nóng quá!", "Ực!"]));
      this.vibrate?.([40, 90, 40]);
    } else {
      this.hv -= 260 + 260 * drunk.e;
      this.burp("Hức!");
      this.vibrate?.(30);
    }
  }

  /** lub-dub pulse 0..1, faster as the heat rises (~55 -> ~110 bpm) */
  heartbeat(t, e) {
    const period = 1.1 - 0.55 * e;
    const ph = t % period;
    const bump = (x, w) => Math.exp(-(x * x) / (w * w));
    return bump(ph, 0.06) + 0.6 * bump(ph - 0.22, 0.06) + bump(ph - period, 0.06);
  }

  tick(dt, t) {
    drunk.t = t;
    drunk.d += (drunk.target - drunk.d) * (1 - Math.exp(-dt * 0.9));
    if (Math.abs(drunk.target - drunk.d) < 0.0005) drunk.d = drunk.target;
    const e = this.active ? drunk.d * drunk.scale : 0;
    drunk.e = e;
    const adult = this.active && isAdult(drunk.mode) && drunk.scale > 0;

    const vig = Math.round(smoothstep(0.05, 1, e) * 100) / 100;
    if (vig !== this.lastVig) {
      this.vignette.style.opacity = vig;
      this.lastVig = vig;
    }

    // 18+ modes: heartbeat drives a pulsing heat glow and the "steamy" fog
    let beat = 0;
    if (adult) {
      beat = this.heartbeat(t, e) * (0.35 + 0.65 * e);
      this.heat.style.opacity = ((0.12 + 0.55 * e) * (0.4 + 0.6 * beat)).toFixed(3);
      this.steam.style.opacity = (smoothstep(0.15, 1, e) * 0.7).toFixed(3);
      this.steam.style.transform = `translate3d(0,${(Math.sin(t * 0.45) * 8).toFixed(1)}px,0) scale(${(1 + Math.sin(t * 0.3) * 0.03).toFixed(3)})`;
      this.heatOn = true;
    } else if (this.heatOn) {
      this.heat.style.opacity = 0;
      this.steam.style.opacity = 0;
      this.heatOn = false;
    }
    drunk.beat = beat;

    if (!adult && e < 0.004 && Math.abs(this.hy) < 0.1 && Math.abs(this.hv) < 0.1) {
      if (!this.clean) {
        this.blinks = [];
        this.lidsClosed = false;
        this.lids.classList.remove("blink");
        this.stage.style.transform = "";
        this.bg.style.transform = "";
        this.tint.style.opacity = 0;
        this.meter.style.transform = "";
        this.clean = true;
      }
      return drunk.d !== drunk.target;
    }
    this.clean = false;

    // hiccup spring
    const k = 160, c = 9;
    this.hv += (-k * this.hy - c * this.hv) * dt;
    this.hy += this.hv * dt;

    // sway: sum of incommensurate sines reads as unsteady, not mechanical
    const w = 1 + e * 0.6;
    const amp = Math.pow(e, 1.25);
    const rot = amp * 2.6 * (Math.sin(t * 1.1 * w) * 0.7 + Math.sin(t * 2.37 + 1.3) * 0.3);
    const x = amp * 16 * Math.sin(t * 0.83 * w + 0.5) + amp * 5 * Math.sin(t * 3.1);
    const y = amp * 7 * Math.sin(t * 1.37 + 2.1) + this.hy;
    const sc = 1 + amp * 0.018 * Math.sin(t * 0.61) + beat * 0.008;
    this.stage.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) rotate(${rot.toFixed(3)}deg) scale(${sc.toFixed(4)})`;
    this.bg.style.transform = `translate3d(${(-x * 0.5).toFixed(2)}px,${(-y * 0.4).toFixed(2)}px,0) rotate(${(-rot * 0.3).toFixed(3)}deg) scale(${(1 + 0.03 * amp).toFixed(4)})`;
    this.tint.style.opacity = (e * (0.2 + 0.14 * Math.sin(t * 0.7))).toFixed(3);
    this.meter.style.transform = e > 0.2 ? `rotate(${(Math.sin(t * 3.3) * 7 * e).toFixed(2)}deg) scale(${(1 + beat * 0.08).toFixed(3)})` : beat ? `scale(${(1 + beat * 0.08).toFixed(3)})` : "";

    // eyelid blinks (timed from the frame clock, so throttled timers can't stretch them)
    if (e > 0.5 && this.active) {
      if (!this.nextBlink) this.nextBlink = t + rand(5, 12);
      if (t >= this.nextBlink) {
        const dur = 0.14 + 0.18 * e;
        this.blinks = [[t, t + dur]];
        if (Math.random() < e * 0.4) this.blinks.push([t + dur + 0.3, t + dur + 0.42]);
        this.nextBlink = t + rand(9, 20) / (0.4 + e);
      }
    } else this.nextBlink = 0;
    const closed = this.blinks.some(([a, b]) => t >= a && t < b);
    if (closed !== this.lidsClosed) {
      this.lids.classList.toggle("blink", closed);
      this.lidsClosed = closed;
    }

    // hiccups (18+ modes: heart skips a beat)
    if (e > 0.35 && this.active) {
      if (!this.nextHic) this.nextHic = t + rand(10, 25);
      if (t >= this.nextHic) {
        this.nextHic = t + rand(14, 34) * (1.5 - e);
        this.hiccup();
      }
    } else this.nextHic = 0;

    return true;
  }
}
