import { load, save, remove, loadSettings, saveSettings } from "./store.js";
import { loadInitialContent, fetchSheet, sameCards, GROUP_PACKS, MODE_PACKS } from "./content.js";
import { buildDeck } from "./deck.js";
import { TOLERANCES, drunkLevel, stageName } from "./drunk.js";
import { Particles, Ambience, drunk, isAdult } from "./fx.js";
import { CardController } from "./cards.js";
import { submitCard, FORM_URL } from "./contribute.js";
import { CATEGORIES } from "./content.js";

const $ = (id) => document.getElementById(id);
const app = $("app");
const settings = loadSettings();
drunk.scale = settings.fx;
// "Hiệu ứng: Tắt" also stops the decorative loops (card-back emblem, swipe hint)
const applyFxAttr = () => { app.dataset.fx = settings.fx === 0 ? "off" : "on"; };
applyFxAttr();

// ?xin=0.8 forces a minimum drunk level (handy to preview the effects)
// ?local=1 plays the bundled data/cards.json only (test content before it goes to the sheet)
const params = new URLSearchParams(location.search);
const FORCED_D = Math.min(1, Math.max(0, parseFloat(params.get("xin")) || 0));
const LOCAL_ONLY = params.has("local");
const currentD = () => (session ? Math.max(FORCED_D, drunkLevel(session.revealedCount, session.tol)) : 0);

let content = null;
let session = null; // { mode, tol, packs, index, revealed, revealedCount, startedAt }
let deck = [];

// ------------------------------------------------------------------ helpers
const vibrate = (ms) => { if (settings.vibrate) navigator.vibrate?.(ms); };

let toastTimer = 0;
function toast(msg, ms = 2600) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), ms);
}

let hintTimer = 0;
function hint(msg, temporary = true) {
  const el = $("hint");
  el.textContent = msg;
  clearTimeout(hintTimer);
  if (temporary) hintTimer = setTimeout(updateHint, 2400);
}
function updateHint() {
  if (!session) return;
  const v = cards.top;
  $("hint").textContent = !v ? "" : v.front ? "Vuốt để bỏ lá này" : "Chạm để lật bài";
}

// ------------------------------------------------------------------ effects
const ambience = new Ambience({
  stage: $("stage"), bg: $("bg"), vignette: $("vignette"), tint: $("tint"),
  lids: $("lids"), burp: $("burp"), meter: $("meter"), heat: $("heat"), steam: $("steam"), vibrate,
});
const particles = new Particles($("fx"));
const cards = new CardController({
  pile: $("pile"),
  swipeHint: $("swipeHint"),
  particles,
  vibrate,
  onReveal,
  onRemoved,
  onHint: (m) => hint(m),
  onBurp: (m) => ambience.burp(m),
});

// in-app confirm dialog (window.confirm blocks the page and looks out of place)
function askConfirm(title, body, yes = "Đồng ý", no = "Thôi") {
  return new Promise((resolve) => {
    const el = $("confirm");
    $("confirmTitle").textContent = title;
    $("confirmBody").textContent = body;
    $("confirmYes").textContent = yes;
    $("confirmNo").textContent = no;
    const done = (v) => {
      el.hidden = true;
      $("confirmYes").onclick = $("confirmNo").onclick = el.onclick = null;
      resolve(v);
    };
    $("confirmYes").onclick = () => done(true);
    $("confirmNo").onclick = () => done(false);
    el.onclick = (ev) => { if (ev.target === el) done(false); };
    el.hidden = false;
    $("confirmNo").focus();
  });
}

const AGE_TITLE = "Bạn đã đủ 18 tuổi?";
const AGE_BODY = "Game có uống rượu bia nên chỉ dành cho người từ 18 tuổi trở lên. Không ai bị ép uống: lá nào cũng có thể từ chối.";
const ADULT_TITLE = "Chỉ dành cho người lớn";
const ADULT_BODY = "Nội dung 18+ có đụng chạm và câu hỏi riêng tư. Mọi người đều trên 18 tuổi, và ai cũng được quyền từ chối bằng cách uống?";

const THEME_COLOR = { group: "#0b0216", toinai: "#1a0210", couple: "#1c0414" };
const MODE_NOTE = {
  toinai: 'Chơi nhóm thì "người ấy" là người bạn chọn khi bốc lá.',
  couple: "Chỉ dành cho 2 người đang yêu nhau. Mọi đụng chạm đều cần cả hai đồng ý.",
};

function applyMode(mode) {
  app.dataset.mode = mode;
  if (isAdult(mode)) app.dataset.adult = "";
  else delete app.dataset.adult;
  drunk.mode = mode;
  document.querySelector('meta[name="theme-color"]').content = THEME_COLOR[mode] || THEME_COLOR.group;
}

// ------------------------------------------------------------------ screens
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && settings.wake && "wakeLock" in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => { wakeLock = null; });
    } else if (!on && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch { wakeLock = null; }
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && app.dataset.screen === "game") keepAwake(true);
});

function setScreen(name) {
  app.dataset.screen = name;
  if (name !== "game") cards.stopNudge();
  ambience.setActive(name === "game");
  keepAwake(name === "game");
  if (name === "home") $("btnResume").hidden = !hasSavedSession();
}

// ------------------------------------------------------------------ session
function saveSession() {
  if (session) save("session.state", session);
}
function hasSavedSession() {
  const st = load("session.state");
  const d = load("session.deck");
  return !!(st && Array.isArray(d) && st.index < d.length);
}
function clearSession() {
  session = null;
  deck = [];
  remove("session.state");
  remove("session.deck");
}

// ------------------------------------------------------------------ donate corner
// Shown when a NEW game starts from the 2nd session on: everyone is still sober
// and remembers how fun the last game was. Never during a game, never a paywall.
const DONATE_FROM_SESSION = 2; // first time: the 2nd game on this device
const DONATE_EVERY = 3; // after "Để sau": again 3 games later
const DONATE_SNOOZE_DAYS = 45; // after "Đã donate": quiet for a while

function shouldAskDonate(sessionNo) {
  const d = settings.donate || {};
  if (sessionNo < DONATE_FROM_SESSION) return false;
  if (d.doneAt && Date.now() - d.doneAt < DONATE_SNOOZE_DAYS * 864e5) return false;
  return !d.shownAt || sessionNo - d.shownAt >= DONATE_EVERY;
}

function openDonate(auto = false) {
  return new Promise((resolve) => {
    const el = $("donate");
    $("donateText").textContent = auto
      ? "Ván trước vui chứ? Nhân lúc cả bàn còn tỉnh, tác giả xin khều nhẹ 1 ly trà đá (hoặc 1 két bia) để viết thêm bài mới. Không cho thì... thôi, vẫn chơi bình thường!"
      : "Game làm cuộc nhậu vui hơn chứ? Cho tác giả xin 1 ly trà đá nha, hứa sẽ viết thêm bài mới!";
    const done = (paid) => {
      el.hidden = true;
      el.onclick = $("donateLater").onclick = $("donateDone").onclick = null;
      if (paid) {
        settings.donate = { ...settings.donate, doneAt: Date.now() };
        saveSettings(settings);
        toast("Cảm ơn đại gia! Tác giả xin hứa có thêm bài mới ❤");
      }
      resolve(paid);
    };
    $("donateLater").onclick = () => done(false);
    $("donateDone").onclick = () => done(true);
    el.onclick = (ev) => { if (ev.target === el) done(false); };
    el.hidden = false;
    $("donateLater").focus();
  });
}

async function startGame() {
  const mode = settings.mode;
  if (isAdult(mode) && !settings.adultOk) {
    if (!(await askConfirm(ADULT_TITLE, ADULT_BODY, "Cả bàn 18+", "Thôi"))) return;
    settings.adultOk = true;
    saveSettings(settings);
  }
  const sessionNo = (settings.sessions || 0) + 1;
  if (shouldAskDonate(sessionNo)) {
    settings.donate = { ...settings.donate, shownAt: sessionNo };
    saveSettings(settings);
    await openDonate(true);
  }
  settings.sessions = sessionNo;
  saveSettings(settings);
  const tol = settings.tolerance;
  const packs = MODE_PACKS[mode] || settings.packs.filter((p) => GROUP_PACKS.includes(p));
  // couples get only their own water breaks; group-oriented ones ("cả bàn"...) would read oddly
  deck = buildDeck(content.cards, tol, packs, { baseWater: mode !== "couple" });
  if (deck.length < 10) {
    toast("Chưa có đủ lá cho chế độ này. Vào Cài đặt > Cập nhật từ Google Sheet nhé!");
    return;
  }
  session = { mode, tol, packs, index: 0, revealed: false, revealedCount: 0, startedAt: Date.now() };
  save("session.deck", deck.map((c) => [c.t, c.l, c.c, c.p]));
  saveSession();
  enterGame();
}

function resumeGame() {
  const st = load("session.state");
  const d = load("session.deck");
  if (!st || !d) return;
  session = st;
  deck = d.map(([t, l, c, p]) => ({ t, l, c, p }));
  enterGame();
}

function enterGame() {
  session.mode ||= "group";
  applyMode(session.mode);
  setScreen("game");
  const d = currentD();
  ambience.setTarget(d, true);
  // the game screen is display:flex now, so the pile can be measured right away
  cards.setDeck(deck, session.index, session.revealed, session.mode);
  updateHud();
  updateHint();
}

function onReveal(card, index) {
  if (!session) return;
  session.revealed = true;
  session.revealedCount++;
  session.index = index;
  const d = currentD();
  ambience.setTarget(d);
  saveSession();
  updateHud();
  updateHint();
  $("live").textContent = `${card.c}: ${card.t.replace(/\|\|.*\|\|/, "")}`;
  if (isAdult(session.mode)) sexyReveal();
}

function onRemoved(newIndex) {
  if (!session) return;
  session.index = newIndex;
  session.revealed = false;
  saveSession();
  updateHud();
  updateHint();
  if (newIndex >= deck.length) setTimeout(showEnd, 700);
}

// 18+ modes: lipstick stamp on the card, burst of hearts/lips, heartbeat buzz
function sexyReveal() {
  const v = cards.top;
  if (!v || drunk.scale === 0) return;
  const kiss = v.el.querySelector(".card-inner .kiss");
  if (kiss && Math.random() < 0.55 + 0.4 * drunk.e) {
    const corner = Math.random() < 0.5;
    kiss.style.left = `${corner ? 6 + Math.random() * 14 : 60 + Math.random() * 16}%`;
    kiss.style.top = `${Math.random() < 0.5 ? 12 + Math.random() * 10 : 68 + Math.random() * 10}%`;
    kiss.style.setProperty("--r", `${(Math.random() * 50 - 25).toFixed(0)}deg`);
    kiss.classList.add("show");
  }
  const kinds = session.mode === "couple" ? ["lips", "heart", "heart", "sparkle"] : ["heart", "heart", "sparkle", "petal"];
  particles.burst(cards.size.cx, cards.size.cy, kinds, 14 + Math.round(16 * drunk.e), cards.size.w * 0.5, cards.size.h * 0.48);
  vibrate([35, 90, 35]);
}

function updateHud() {
  if (!session) return;
  const d = currentD();
  $("meterBeer").style.transform = `scaleY(${d.toFixed(3)})`;
  $("meterLabel").textContent = stageName(d, session.mode);
  $("meterSub").textContent = `${isAdult(session.mode) ? "Độ nóng" : "Độ xỉn"} ${Math.round(d * 100)}%`;
  $("counter").textContent = `${Math.min(session.index + 1, deck.length)} / ${deck.length}`;
}

function showEnd() {
  if (!session) return;
  const mins = Math.max(1, Math.round((Date.now() - session.startedAt) / 60000));
  const d = currentD();
  $("endStats").innerHTML =
    `Đã chơi <b>${session.revealedCount}</b> lá trong <b>${mins}</b> phút<br>` +
    `Tửu lượng: <b>${TOLERANCES[session.tol].name}</b><br>` +
    `Trạng thái cuối: <b>${stageName(d, session.mode)}</b>`;
  clearSession();
  setScreen("end");
}

// ------------------------------------------------------------------ setup UI
function glassesHTML(n) {
  let h = "";
  for (let i = 1; i <= 5; i++) h += `<svg class="${i <= n ? "on" : "off"}"><use href="#i-glass"/></svg>`;
  return h;
}

function renderSetup() {
  applyMode(settings.mode);
  for (const b of $("modeList").children) b.setAttribute("aria-checked", String(b.dataset.mode === settings.mode));
  $("modeNote").hidden = !isAdult(settings.mode);
  $("modeNoteExtra").textContent = MODE_NOTE[settings.mode] || "";
  $("packBox").hidden = isAdult(settings.mode);
  const colors = ["var(--water)", "var(--green)", "var(--cyan)", "var(--pink)", "var(--orange)"];
  $("tolList").innerHTML = TOLERANCES.map((t) => `
    <button class="tol" role="radio" aria-checked="${t.id === settings.tolerance}" data-tol="${t.id}" style="--c:${colors[t.id]}">
      <span class="tol-glasses">${glassesHTML(t.glasses)}</span>
      <span><b>${t.name}</b><small>${t.desc} · xỉn sau ~${t.cardsToMax} lá</small></span>
    </button>`).join("");

  const counts = Object.fromEntries(GROUP_PACKS.map((p) => [p, content.cards.filter((c) => c.p === p).length]));
  const packColor = { "Cơ bản": "var(--cyan)", "Công sở": "var(--yellow)", "18+": "var(--red)" };
  $("packList").innerHTML = GROUP_PACKS.map((p) => {
    const base = p === "Cơ bản";
    const on = base || settings.packs.includes(p);
    return `<button class="pack" data-pack="${p}" aria-pressed="${on}" ${base ? 'aria-disabled="true"' : ""} style="--c:${packColor[p]}">
      ${p}<small>${counts[p] || 0} lá</small></button>`;
  }).join("");
}

$("tolList").addEventListener("click", (ev) => {
  const b = ev.target.closest(".tol");
  if (!b) return;
  settings.tolerance = +b.dataset.tol;
  saveSettings(settings);
  for (const el of $("tolList").children) el.setAttribute("aria-checked", el === b);
  vibrate(8);
});
$("modeList").addEventListener("click", (ev) => {
  const b = ev.target.closest(".mode");
  if (!b) return;
  settings.mode = b.dataset.mode;
  saveSettings(settings);
  renderSetup();
  vibrate(8);
});
$("packList").addEventListener("click", async (ev) => {
  const b = ev.target.closest(".pack");
  if (!b || b.dataset.pack === "Cơ bản") return;
  const p = b.dataset.pack;
  const on = !settings.packs.includes(p);
  if (on && p === "18+" && !settings.adultOk) {
    if (!(await askConfirm(ADULT_TITLE, ADULT_BODY, "Cả bàn 18+", "Thôi"))) return;
    settings.adultOk = true;
  }
  settings.packs = on ? [...settings.packs, p] : settings.packs.filter((x) => x !== p);
  if (!settings.packs.includes("Cơ bản")) settings.packs.unshift("Cơ bản");
  saveSettings(settings);
  b.setAttribute("aria-pressed", on);
});

// ------------------------------------------------------------------ sheets
function openSheet(id) {
  const el = $(id);
  el.hidden = false;
  el.querySelector("[data-close]")?.focus();
}
function closeSheets() {
  for (const el of document.querySelectorAll(".sheet")) {
    if (el.id === "confirm" && !el.hidden) $("confirmNo").click();
    if (el.id === "donate" && !el.hidden) $("donateLater").click();
    el.hidden = true;
  }
}
for (const el of document.querySelectorAll(".sheet:not(#confirm):not(#donate)")) {
  el.addEventListener("click", (ev) => {
    if (ev.target === el || ev.target.closest("[data-close]")) closeSheets();
  });
}

function renderSettings() {
  for (const b of $("fxSeg").children) b.setAttribute("aria-checked", String(+b.dataset.v === settings.fx));
  $("optVibrate").checked = settings.vibrate;
  $("optWake").checked = settings.wake;
  const src = content.source === "sheet"
    ? `Google Sheet, cập nhật ${new Date(content.fetchedAt).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })}`
    : `bản có sẵn (${content.version})`;
  $("contentInfo").textContent = `${content.cards.length} lá · nguồn: ${src}`;
  $("rowQuit").hidden = !session && !hasSavedSession();
}

$("fxSeg").addEventListener("click", (ev) => {
  const b = ev.target.closest("button");
  if (!b) return;
  settings.fx = +b.dataset.v;
  drunk.scale = settings.fx;
  applyFxAttr();
  saveSettings(settings);
  renderSettings();
});
$("optVibrate").addEventListener("change", (ev) => {
  settings.vibrate = ev.target.checked;
  saveSettings(settings);
  vibrate(20);
});
$("optWake").addEventListener("change", (ev) => {
  settings.wake = ev.target.checked;
  saveSettings(settings);
  keepAwake(settings.wake && app.dataset.screen === "game");
});
$("btnUpdate").addEventListener("click", async (ev) => {
  const b = ev.currentTarget;
  b.disabled = true;
  b.textContent = "Đang tải...";
  try {
    const fresh = await fetchSheet();
    const changed = !sameCards(fresh.cards, content.cards);
    content = fresh;
    toast(changed ? `Đã cập nhật ${fresh.cards.length} lá. Áp dụng từ ván mới.` : "Nội dung đã là mới nhất");
  } catch (err) {
    toast("Không tải được Google Sheet. Kiểm tra mạng nhé!");
  } finally {
    b.disabled = false;
    b.textContent = "Cập nhật từ Google Sheet";
    renderSettings();
  }
});
$("btnQuit").addEventListener("click", () => {
  closeSheets();
  if (session && session.revealedCount > 0) showEnd();
  else { clearSession(); setScreen("home"); }
});

function renderHistory() {
  const played = session ? deck.slice(0, session.index + (session.revealed ? 1 : 0)) : [];
  const list = $("historyList");
  if (!played.length) {
    list.innerHTML = `<li class="history-empty" style="display:block">Chưa lật lá nào</li>`;
    return;
  }
  list.innerHTML = played
    .map((c, i) => ({ c, i }))
    .reverse()
    .map(({ c, i }) => `<li data-cat="${c.c}" style="counter-set:h ${i + 1}">
      <span>${c.t.replace(/\s*\|\|(.+?)\|\|/, " (Đáp án: $1)").replace(/</g, "&lt;")}<small>${c.c} · độ đô ${c.l}</small></span></li>`)
    .join("");
}

// ------------------------------------------------------------------ wiring
$("btnPlay").addEventListener("click", async () => {
  if (!settings.ageOk) {
    if (!(await askConfirm(AGE_TITLE, AGE_BODY, "Tôi đủ 18 tuổi", "Chưa đủ"))) {
      toast("Hẹn bạn khi đủ 18 tuổi nhé!");
      return;
    }
    settings.ageOk = true;
    saveSettings(settings);
  }
  renderSetup();
  setScreen("setup");
});
$("btnHomeDonate").addEventListener("click", () => openDonate(false));

// ------------------------------------------------------------------ community submissions
function openContribute() {
  closeSheets();
  if (!$("cCategory").options.length) {
    $("cCategory").innerHTML = CATEGORIES.map((c) => `<option>${c}</option>`).join("");
    const packs = ["Cơ bản", "Công sở", "18+", "Tới nái", "Couple"];
    $("cPack").innerHTML = packs.map((p) => `<option>${p}</option>`).join("");
    $("cOpenForm").href = FORM_URL;
  }
  if (session?.mode === "couple") $("cPack").value = "Couple";
  else if (session?.mode === "toinai") $("cPack").value = "Tới nái";
  openSheet("contribute");
  setTimeout(() => $("cText").focus(), 250);
}
$("cText").addEventListener("input", (ev) => { $("cCount").textContent = ev.target.value.length; });
let lastSubmit = 0;
$("contributeForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const text = $("cText").value.replace(/\s+/g, " ").trim();
  if (text.length < 10) return toast("Viết dài thêm chút nữa nhé (ít nhất 10 ký tự)");
  if (Date.now() - lastSubmit < 15000) return toast("Từ từ thôi, đợi vài giây rồi gửi tiếp nhé!");
  const btn = $("cSubmit");
  btn.disabled = true;
  btn.textContent = "Đang gửi...";
  try {
    await submitCard({
      text, level: +$("cLevel").value, category: $("cCategory").value,
      pack: $("cPack").value, nick: $("cNick").value.trim(),
    });
    lastSubmit = Date.now();
    $("cText").value = "";
    $("cCount").textContent = "0";
    toast("Đã gửi! Tác giả sẽ duyệt rồi đưa vào game. Cảm ơn bạn ❤", 3200);
  } catch {
    toast("Gửi không được (mất mạng?). Thử lại hoặc bấm Mở Google Form nhé");
  } finally {
    btn.disabled = false;
    btn.textContent = "Gửi bài";
  }
});
$("btnSetContribute").addEventListener("click", openContribute);
$("btnHomeContribute").addEventListener("click", openContribute);
$("btnEndContribute").addEventListener("click", openContribute);
$("btnSetDonate").addEventListener("click", () => { closeSheets(); openDonate(false); });
$("btnResume").addEventListener("click", resumeGame);
$("btnSetupBack").addEventListener("click", () => setScreen("home"));
$("btnStart").addEventListener("click", startGame);
$("btnBack").addEventListener("click", () => {
  saveSession();
  session = null;
  setScreen("home");
});
$("btnNext").addEventListener("click", () => cards.next(0));
$("btnSettings").addEventListener("click", () => { renderSettings(); openSheet("settings"); });
$("btnHomeSettings").addEventListener("click", () => { renderSettings(); openSheet("settings"); });
$("btnHistory").addEventListener("click", () => { renderHistory(); openSheet("history"); });
$("meter").addEventListener("click", () => {
  if (!session) return;
  const d = currentD();
  toast(`${TOLERANCES[session.tol].name} · ${stageName(d)} (${Math.round(d * 100)}%)`);
});
$("btnEndAgain").addEventListener("click", () => { renderSetup(); setScreen("setup"); });
$("btnEndHome").addEventListener("click", () => setScreen("home"));

document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape") return closeSheets();
  if (app.dataset.screen !== "game" || document.querySelector(".sheet:not([hidden])")) return;
  if (ev.key === " " || ev.key === "Enter") { ev.preventDefault(); cards.next(0); }
  else if (ev.key === "ArrowRight") { ev.preventDefault(); cards.next(1); }
  else if (ev.key === "ArrowLeft") { ev.preventDefault(); cards.next(-1); }
});

// ------------------------------------------------------------------ boot
async function boot() {
  content = await loadInitialContent(LOCAL_ONLY);
  applyMode(settings.mode);
  setScreen("home");

  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }

  // refresh content from the sheet in the background; applies to the next game
  if (navigator.onLine !== false && !LOCAL_ONLY) {
    try {
      const fresh = await fetchSheet();
      if (!sameCards(fresh.cards, content.cards)) {
        const first = content.source !== "sheet";
        content = fresh;
        if (!first) toast(`Có nội dung mới: ${fresh.cards.length} lá`);
      } else content = fresh;
    } catch { /* offline: keep bundled / cached content */ }
  }
}

boot();
