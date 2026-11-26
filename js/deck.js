// Deck order depends on the tolerance ("tửu lượng"):
// - content escalates from startLevel to peakLevel over rampCards, then keeps
//   a breathing wave (heavy cards followed by lighter ones)
// - weak tolerances push the heaviest cards to the end of the deck and get
//   "Giải lao" (water break) cards more often
// - consecutive cards avoid repeating the same category
import { TOLERANCES } from "./drunk.js";

export function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function targetLevel(i, tol) {
  const p = TOLERANCES[tol];
  const x = Math.min(1, i / p.rampCards);
  const ease = x * x * (3 - 2 * x);
  const base = p.startLevel + (p.peakLevel - p.startLevel) * ease;
  // breathing wave once the ramp is underway, period ~7 cards
  const wave = Math.sin(i * 0.9) * 0.55 * ease;
  return base + wave;
}

export function buildDeck(allCards, tol, packs, { seed = Date.now(), baseWater = true } = {}) {
  const rnd = mulberry32(seed);
  const p = TOLERANCES[tol];
  const pool = allCards.filter((c) => packs.includes(c.p) && c.c !== "Giải lao");
  // generic water breaks always join; mode-specific ones only with their pack
  const water = shuffle(allCards.filter((c) => c.c === "Giải lao" && (packs.includes(c.p) || (baseWater && c.p === "Cơ bản"))), rnd);
  const deck = [];
  let prevCat = null, prevCat2 = null;
  let sinceWater = 0;

  while (pool.length) {
    const i = deck.length;
    if (sinceWater >= p.waterEvery && water.length && i > 4) {
      deck.push(water.pop());
      sinceWater = 0;
      continue;
    }
    const T = targetLevel(i, p.id);
    let total = 0;
    const w = new Float64Array(pool.length);
    for (let k = 0; k < pool.length; k++) {
      const c = pool[k];
      const d = c.l - T;
      // heavier than target is penalised more than lighter
      const sigma = d > 0 ? 0.75 : 1.1;
      let wk = Math.exp(-(d * d) / (2 * sigma * sigma));
      if (c.c === prevCat) wk *= 0.3;
      else if (c.c === prevCat2) wk *= 0.7;
      wk *= 0.6 + 0.8 * rnd();
      w[k] = wk + 1e-9;
      total += w[k];
    }
    let r = rnd() * total, pick = 0;
    for (; pick < pool.length - 1; pick++) {
      r -= w[pick];
      if (r <= 0) break;
    }
    const card = pool.splice(pick, 1)[0];
    deck.push(card);
    prevCat2 = prevCat;
    prevCat = card.c;
    sinceWater++;
  }
  return deck;
}

function shuffle(a, rnd) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
