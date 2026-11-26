// Visual effects: particle canvas (finger trail + rising bubbles) and the
// ambient "drunk" layer (swaying table, blinking eyelids, hiccups, tint).
import { subscribe, wake, perf } from "./ticker.js";
import { smoothstep } from "./drunk.js";

const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);

/** Shared drunk state read by other modules every frame */
export const drunk = { d: 0, target: 0, scale: 1, e: 0, t: 0, mode: "group" };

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

export class Particles {
  constructor(canvas) {
    this.cv = canvas;
    this.g = canvas.getContext("2d", { alpha: true });
    this.max = 220;
    this.p = [];
    for (let i = 0; i < this.max; i++) this.p.push({ on: false });
    this.sprites = {
      pink: glow("rgba(255,79,216,.9)"),
      cyan: glow("rgba(62,242,255,.9)"),
      heart: sprite(64, (g, s) => {
        g.fillStyle = "rgba(255,70,130,.95)";
        g.shadowColor = "rgba(255,60,120,1)";
        g.shadowBlur = 10;
        g.beginPath();
        g.moveTo(32, 54);
        g.bezierCurveTo(6, 38, 6, 14, 22, 12);
        g.bezierCurveTo(28, 11, 31, 15, 32, 19);
        g.bezierCurveTo(33, 15, 36, 11, 42, 12);
        g.bezierCurveTo(58, 14, 58, 38, 32, 54);
        g.fill();
      }),
      bubble: sprite(64, (g, s) => {
        g.strokeStyle = "rgba(255,235,170,.95)";
        g.lineWidth = 4;
        g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 4, 0, TAU); g.stroke();
        g.fillStyle = "rgba(255,255,255,.9)";
        g.beginPath(); g.arc(s * 0.36, s * 0.34, s * 0.09, 0, TAU); g.fill();
      }),
    };
    this.pointer = { x: 0, y: 0, down: false };
    this.emitAcc = 0;
    this.bubbleAcc = 0;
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
      if (!p.on) { Object.assign(p, o, { on: true, age: 0 }); return; }
    }
  }

  tick(dt) {
    const e = drunk.e;
    const low = perf.lowPower;
    let alive = false;

    if (this.enabled && this.pointer.down) {
      this.emitAcc += dt * (low ? 140 : 300);
      while (this.emitAcc >= 1) {
        this.emitAcc--;
        const a = Math.random() * TAU, sp = rand(10, 60 + 160 * e);
        this.spawn({
          kind: Math.random() < 0.5 ? "pink" : "cyan",
          x: this.pointer.x + rand(-6, 6), y: this.pointer.y + rand(-6, 6),
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40 * e,
          life: rand(0.22, 0.32) + 0.35 * e, size: rand(18, 30),
        });
      }
    }

    // beer bubbles rise more the drunker the table gets
    if (this.enabled && e > 0.12) {
      this.bubbleAcc += dt * (0.6 + 7 * e) * (low ? 0.3 : 1);
      while (this.bubbleAcc >= 1) {
        this.bubbleAcc--;
        this.spawn({
          kind: drunk.mode === "toinai" ? "heart" : "bubble", x: rand(0, this.w), y: this.h + 20,
          vx: 0, vy: -rand(40, 130), life: rand(4, 8), size: rand(6, 18 + 10 * e),
          wob: rand(0, TAU),
        });
      }
    }

    const g = this.g;
    if (this.dirty) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, this.cv.width, this.cv.height);
      this.dirty = false;
    }
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.globalCompositeOperation = "lighter";

    for (const p of this.p) {
      if (!p.on) continue;
      p.age += dt;
      if (p.age >= p.life || p.y < -40) { p.on = false; continue; }
      alive = true;
      const k = p.age / p.life;
      if (p.kind === "bubble" || p.kind === "heart") {
        p.wob += dt * 2.2;
        p.x += Math.sin(p.wob) * 18 * dt;
        p.y += p.vy * dt;
        g.globalAlpha = 0.35 * Math.min(1, (1 - k) * 3);
      } else {
        p.vx *= 0.94; p.vy *= 0.94;
        p.x += p.vx * dt; p.y += p.vy * dt;
        g.globalAlpha = 1 - k;
      }
      const s = p.kind === "bubble" || p.kind === "heart" ? p.size : p.size * 0.54 * (1 - k);
      g.drawImage(this.sprites[p.kind], p.x - s / 2, p.y - s / 2, s, s);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
    this.dirty = alive;
    return alive || this.pointer.down;
  }
}

export class Ambience {
  constructor({ stage, bg, vignette, tint, lids, burp, meter, vibrate }) {
    Object.assign(this, { stage, bg, vignette, tint, lids, burpEl: burp, meter, vibrate });
    this.active = false;
    this.hy = 0; this.hv = 0;
    this.nextBlink = 0;
    this.nextHic = 0;
    this.lastVig = -1;
    this.clean = true;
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
    this.hv -= 260 + 260 * drunk.e;
    this.burp("Hức!");
    this.vibrate?.(30);
  }

  tick(dt, t) {
    drunk.t = t;
    drunk.d += (drunk.target - drunk.d) * (1 - Math.exp(-dt * 0.9));
    if (Math.abs(drunk.target - drunk.d) < 0.0005) drunk.d = drunk.target;
    const e = this.active ? drunk.d * drunk.scale : 0;
    drunk.e = e;

    const vig = Math.round(smoothstep(0.05, 1, e) * 100) / 100;
    if (vig !== this.lastVig) {
      this.vignette.style.opacity = vig;
      this.lastVig = vig;
    }

    if (e < 0.004 && Math.abs(this.hy) < 0.1 && Math.abs(this.hv) < 0.1) {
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
    const sc = 1 + amp * 0.018 * Math.sin(t * 0.61);
    this.stage.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) rotate(${rot.toFixed(3)}deg) scale(${sc.toFixed(4)})`;
    this.bg.style.transform = `translate3d(${(-x * 0.5).toFixed(2)}px,${(-y * 0.4).toFixed(2)}px,0) rotate(${(-rot * 0.3).toFixed(3)}deg) scale(${(1 + 0.03 * amp).toFixed(4)})`;
    this.tint.style.opacity = (e * (0.2 + 0.14 * Math.sin(t * 0.7))).toFixed(3);
    this.meter.style.transform = e > 0.2 ? `rotate(${(Math.sin(t * 3.3) * 7 * e).toFixed(2)}deg)` : "";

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

    // hiccups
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
