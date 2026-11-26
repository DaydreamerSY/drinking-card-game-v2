// Tiny localStorage wrapper. Storage can be missing or throw (private mode,
// blocked site data), so every access is guarded and the game still runs.
const PREFIX = "dcg.";

export function load(key, fallback = null) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function remove(key) {
  try { localStorage.removeItem(PREFIX + key); } catch { /* ignore */ }
}

const DEFAULT_SETTINGS = {
  fx: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0.45 : 1,
  vibrate: true,
  wake: true,
  tolerance: 2,
  packs: ["Cơ bản", "Công sở"],
  mode: "group", // "group" | "toinai"
  adultOk: false,
};

export function loadSettings() {
  return { ...DEFAULT_SETTINGS, ...(load("settings") || {}) };
}

export function saveSettings(s) {
  save("settings", s);
}
