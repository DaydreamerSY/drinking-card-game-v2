// Card content: bundled JSON (offline), cached copy, and live Google Sheet.
import { load, save } from "./store.js";

export const SHEET_ID = "1TIEmAhKgK1IX2-0EfAxEZ73ruPjLnO1KOa8HiZ4dJgQ";
export const SHEET_TAB = "Contents";
export const SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit`;
// gviz returns CSV with CORS headers, so a static page can read it directly
const CSV_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent(SHEET_TAB)}`;

export const CATEGORIES = ["Ai mà", "Chỉ định", "Cả bàn", "Minigame", "Thử thách", "Thật lòng", "Luật", "Giải lao"];
export const PACKS = ["Cơ bản", "Công sở", "18+", "Tới nái", "Couple"];
export const GROUP_PACKS = ["Cơ bản", "Công sở", "18+"];
export const MODE_PACKS = {
  toinai: ["Tới nái", "18+"], // couples or groups
  couple: ["Couple", "Tới nái"], // couples only: no group-oriented cards
};

/** card = { t: text, l: level 1-5, c: category, p: pack } */
function fromRow([t, l, c, p]) {
  return { t, l, c, p };
}

export async function loadInitialContent(bundledOnly = false) {
  const cached = load("content");
  if (!bundledOnly && cached && Array.isArray(cached.cards) && cached.cards.length > 20) {
    return { ...cached, cards: cached.cards.map(fromRow) };
  }
  const res = await fetch("data/cards.json");
  const data = await res.json();
  return { source: "offline", version: data.version, fetchedAt: null, cards: data.cards.map(fromRow) };
}

/** Fetch the sheet; returns content object or throws. */
export async function fetchSheet(timeoutMs = 9000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(CSV_URL, { signal: ctrl.signal, cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const cards = rowsToCards(parseCSV(await res.text()));
    if (cards.length < 20) throw new Error("Sheet có quá ít lá (" + cards.length + ")");
    const content = { source: "sheet", version: new Date().toISOString().slice(0, 10), fetchedAt: Date.now(), cards };
    save("content", { ...content, cards: cards.map((c) => [c.t, c.l, c.c, c.p]) });
    return content;
  } finally {
    clearTimeout(timer);
  }
}

export function sameCards(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i], y = b[i];
    if (x.t !== y.t || x.l !== y.l || x.c !== y.c || x.p !== y.p) return false;
  }
  return true;
}

// RFC 4180 CSV parser (quotes, escaped quotes, newlines inside quotes)
export function parseCSV(text) {
  const rows = [];
  let row = [], field = "", i = 0, q = false;
  if (text.charCodeAt(0) === 0xfeff) i = 1;
  for (; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else q = false;
      } else field += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const HEADERS = {
  t: ["content", "nội dung", "noi dung"],
  l: ["level", "độ đô", "do do", "đô"],
  c: ["category", "loại", "loai"],
  p: ["pack", "gói", "goi"],
};

function guessCategory(t) {
  const s = t.toLowerCase();
  if (s.startsWith("giải lao")) return "Giải lao";
  if (s.startsWith("thẻ") || s.startsWith("lá bài")) return "Luật";
  if (s.startsWith("ai ") || s.startsWith("hội ")) return "Ai mà";
  if (s.includes("cả bàn") || s.includes("tất cả")) return "Cả bàn";
  if (s.includes("?")) return "Thật lòng";
  if (s.includes("lần lượt") || s.includes("kể tên") || s.includes("đoán")) return "Minigame";
  return "Thử thách";
}

export function rowsToCards(rows) {
  if (!rows.length) return [];
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = {};
  for (const [k, names] of Object.entries(HEADERS)) col[k] = head.findIndex((h) => names.includes(h));
  if (col.t < 0) col.t = 0;
  const cards = [];
  const seen = new Set();
  for (const r of rows.slice(1)) {
    const t = (r[col.t] || "").replace(/\s+/g, " ").trim();
    if (!t || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    let l = parseInt(col.l >= 0 ? r[col.l] : "", 10);
    if (!(l >= 1 && l <= 5)) l = 2;
    let c = col.c >= 0 ? (r[col.c] || "").trim() : "";
    if (!CATEGORIES.includes(c)) c = guessCategory(t);
    let p = col.p >= 0 ? (r[col.p] || "").trim() : "";
    if (!PACKS.includes(p)) p = "Cơ bản";
    cards.push({ t, l, c, p });
  }
  return cards;
}

/** Split "text ||answer||" into parts */
export function splitSpoiler(t) {
  const m = t.match(/^(.*?)\s*\|\|(.+?)\|\|\s*$/s);
  return m ? { text: m[1], answer: m[2] } : { text: t, answer: null };
}
