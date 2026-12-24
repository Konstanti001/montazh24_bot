// Admin panel (Telegram Mini App page). The server checks the admin's Telegram ID on every call.
// All names and texts from users are shown with textContent only, never as HTML.
const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();

const $ = (id) => document.getElementById(id);
/** Вне Telegram (компьютер, ярлык на экране «Домой») вместо initData идёт пропуск владельца, см. app/webpass.js. */
function browserPass() { try { return localStorage.getItem("factoryPass") || ""; } catch { return ""; } }
const initData = tg?.initData || browserPass();
const state = { tab: "stats", filter: "all", q: "", userId: null, user: null, timer: null };

async function api(path, opts = {}) {
  const res = await fetch(`/api/admin${path}`, {
    ...opts,
    headers: { "Content-Type": "application/json", "X-Telegram-Init-Data": initData },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(body.error || `HTTP ${res.status}`);
    e.status = res.status;
    throw e;
  }
  return body;
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = String(text);
  return e;
}
const fmtDate = (ms) => new Date(ms).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const fmtDay = (iso) => new Date(iso + "T00:00:00Z").toLocaleDateString("ru-RU", { day: "numeric", month: "numeric" });
// Вне Telegram (компьютер, ярлык) окна Telegram бросают ошибку: там обычные окна браузера.
const alertMsg = (m) => (tg?.initData && tg.showAlert ? tg.showAlert(m) : alert(m));
const confirmMsg = (m) => new Promise((r) => (tg?.initData && tg.showConfirm ? tg.showConfirm(m, r) : r(confirm(m))));
function openOutside(url) { if (tg?.openLink) tg.openLink(url); else window.open(url, "_blank"); }
function link(text, url) {
  const a = el("a", "", text);
  a.href = "#";
  a.onclick = (e) => { e.preventDefault(); openOutside(url); };
  return a;
}
// ---------- avatars ----------
/** Одна-две буквы из имени, иначе из @username, иначе «?». Знаки и эмодзи пропускаем. */
function initials(u) {
  const words = (s) => String(s || "").split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}]/gu, "")).filter(Boolean);
  const w = words(u.firstName);
  if (w.length) return (w[0][0] + (w[1] ? w[1][0] : "")).toUpperCase();
  const n = words(u.username);
  return n.length ? n[0].slice(0, 2).toUpperCase() : "?";
}
const AV_TONES = 6;
const photoCache = new Map(); // id → Promise<string|null> (адрес картинки или null, если фото нет)
function loadPhoto(id) {
  if (!photoCache.has(id)) {
    photoCache.set(id, fetch(`/api/admin/users/${id}/photo`, { headers: { "X-Telegram-Init-Data": initData } })
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => (b && b.size ? URL.createObjectURL(b) : null))
      .catch(() => null));
  }
  return photoCache.get(id);
}
function putPhoto(box, id) {
  loadPhoto(id).then((url) => {
    if (!url || box.dataset.uid !== String(id)) return;
    const img = new Image();
    img.alt = "";
    img.onload = () => img.classList.add("on");
    img.src = url;
    box.append(img);
  });
}
const avObserver = "IntersectionObserver" in window
  ? new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { avObserver.unobserve(e.target); putPhoto(e.target, Number(e.target.dataset.uid)); }
    }, { rootMargin: "200px" })
  : null;
/** Круглая аватарка: сразу буквы на цветном кружке, фото подгружается поверх, когда видно строку. */
function fillAvatar(box, u) {
  box.replaceChildren();
  box.className = `${box.id === "avatar" ? "avatar " : ""}av t${Math.abs(Number(u.id)) % AV_TONES}`;
  box.dataset.uid = String(u.id);
  box.textContent = initials(u);
  if (avObserver && box.id !== "avatar") avObserver.observe(box);
  else putPhoto(box, u.id);
  return box;
}

function userName(u) { return u.firstName || (u.username ? "@" + u.username : "ID " + u.id); }

// ---------- выход в приложение ----------
/**
 * Вход прямо в раздел с экранов приложения (Mi 2026-12-24: «пропала функция загрузить чтецов»): «Кто читает» и
 * «Контент-завод» открывают `/admin/?tab=reciters[&id=own.…]&back=<откуда пришли>`, и «Назад» ведёт туда же.
 * `back` — только страница самого приложения.
 */
const entry = new URLSearchParams(location.search);
const START_TAB = entry.get("tab") === "reciters" ? "reciters" : "stats";
const BACK = entry.get("back") || "";
const APP_URL = /^\/app\/[\w./?=&%~:-]*$/.test(BACK) ? BACK : "/app/";
async function exitAdmin() {
  // Имя чтеца, которое только что дописали, уходит на сервер до перехода (но не дольше 3 с).
  await Promise.race([window.recitersSaved?.(), new Promise((r) => setTimeout(r, 3000))]);
  tg?.BackButton?.hide?.();
  location.replace(APP_URL); // без следа в истории: на главной будет «Закрыть»
}
/** Системная кнопка «Назад» Telegram: из карточки человека к списку, иначе в приложение. */
function onTgBack() {
  if (state.tab === "user") show("users");
  else if (state.tab === "reciters" && window.recitersBack?.()) return;
  else exitAdmin();
}

// ---------- tabs ----------
function show(tab) {
  state.tab = tab;
  for (const s of document.querySelectorAll(".tab")) s.classList.add("hidden");
  $(`tab-${tab}`).classList.remove("hidden");
  for (const b of document.querySelectorAll("#nav button")) b.classList.toggle("on", b.dataset.tab === tab || (tab === "user" && b.dataset.tab === "users"));
  window.scrollTo(0, 0);
  tg?.BackButton?.show?.();
  if (tab === "stats" || tab === "errors") loadStats();
  if (tab === "stats") loadEleven();
  if (tab === "users") loadUsers();
  if (tab === "builds") loadBuilds();
  if (tab === "reciters") window.loadReciters?.();
}

// ---------- stats ----------
async function loadStats() {
  const s = await api(`/stats?days=${$("days").value}`);
  const tiles = $("tiles");
  tiles.replaceChildren();
  const t = s.totals;
  for (const [k, v] of [
    ["Зашли", t.activeUsers], ["Новых", t.newUsers], ["Всего людей", t.users],
    ["Роликов", t.videos], ["Ошибок", t.failedVideos], ["Минут видео", t.videoMinutes],
    ["Правок словами", t.textEdits], ["Расходы ≈", "$" + t.costUsd.toFixed(2)],
  ]) {
    const d = el("div", "tile");
    d.append(el("div", "k", k), el("div", "v", v));
    tiles.append(d);
  }

  const funnel = $("funnel");
  funnel.replaceChildren();
  const top = Math.max(1, ...s.funnel.map((f) => f.users));
  s.funnel.forEach((f, i) => {
    const row = el("div", "step");
    const head = el("div", "row");
    head.append(el("span", "", f.label), el("span", "muted", `${f.users} · ${Math.round((f.users / top) * 100)}%`));
    const bar = el("div", "bar");
    const fill = el("i");
    fill.style.width = `${(f.users / top) * 100}%`;
    bar.append(fill);
    row.append(head, bar);
    const prev = i ? s.funnel[i - 1].users : 0;
    if (i && i < s.funnel.length - 1 && prev > 0 && f.users < prev && (prev - f.users) / prev >= 0.2) row.append(el("div", "drop", `Ушли ${prev - f.users} из ${prev} на этом шаге`));
    funnel.append(row);
  });

  // Переходы по ссылкам и QR-кодам (Mi 2026-12-21): сколько пришло из QR в ролике, из описаний в YouTube, Pinterest, Telegram.
  const links = $("links");
  links.replaceChildren();
  const rows = s.links || [];
  const most = Math.max(1, ...rows.map((r) => r.clicks));
  for (const r of rows) {
    const row = el("div", "step");
    const head = el("div", "row");
    head.append(el("span", "", r.label), el("span", "muted", `${r.clicks} перех. · ${r.users} чел. · ${r.fresh} новых`));
    const bar = el("div", "bar");
    const fill = el("i");
    fill.style.width = `${(r.clicks / most) * 100}%`;
    bar.append(fill);
    row.append(head, bar);
    links.append(row);
  }
  if (!rows.some((r) => r.clicks)) links.append(el("p", "muted", "За этот период по ссылкам и QR-кодам ещё никто не пришёл"));

  const daily = $("daily");
  daily.replaceChildren();
  const maxU = Math.max(1, ...s.daily.map((d) => d.users));
  for (const d of s.daily) {
    const col = el("div", "day");
    col.title = `${fmtDay(d.date)}: зашли ${d.users}, роликов ${d.videos}`;
    const u = el("i", "u");
    u.style.height = `${(d.users / maxU) * 80}%`;
    const v = el("i", "vv");
    v.style.height = `${(d.videos / maxU) * 80}%`;
    col.append(u, v, el("span", "", fmtDay(d.date)));
    daily.append(col);
  }
  if (!s.daily.length) daily.append(el("p", "muted", "Пока нет данных за этот период"));

  const errors = $("errors");
  errors.replaceChildren();
  for (const e of s.errors) {
    const row = el("div", "err");
    const body = el("div");
    body.append(el("div", "t", e.title), el("div", "muted", `Шаг: ${e.step} · последний раз ${fmtDate(e.last)}`));
    row.append(el("span", "n", e.count), body);
    errors.append(row);
  }
  if (!s.errors.length) errors.append(el("p", "muted", "Ошибок за период нет"));
}

// ---------- тариф ElevenLabs (только владельцу) ----------
const fmtNum = (n) => Math.round(n).toLocaleString("ru-RU");
const fmtLongDay = (ms) => new Date(ms).toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
const CUR = { usd: "$", eur: "€", gbp: "£" };
const fmtMoney = (n, cur) => (CUR[cur] ? CUR[cur] + n.toFixed(2) : `${n.toFixed(2)} ${cur.toUpperCase()}`);
function kv(k, v, cls) {
  const row = el("div", "kv");
  row.append(el("span", "", k), el("span", cls || "", v));
  return row;
}
async function loadEleven() {
  // Не владелец (403) или нет связи: панели просто нет, остальная админка работает.
  const r = await api("/eleven").catch(() => null);
  $("elevenBox").classList.toggle("hidden", !r);
  if (!r) return;
  const box = $("eleven");
  box.replaceChildren();
  if (!r.connected) return void box.append(el("p", "muted", "Ключ ElevenLabs ещё не добавлен"));
  if (r.error) box.append(el("p", "bad-text", r.error));
  const p = r.plan;
  if (p) {
    const step = el("div", "step");
    const head = el("div", "row");
    head.append(el("span", "", "Осталось кредитов"), el("span", "muted", `${fmtNum(p.left)} из ${fmtNum(p.limit)}`));
    const bar = el("div", "bar");
    const fill = el("i");
    fill.style.width = `${p.limit ? (p.left / p.limit) * 100 : 0}%`;
    bar.append(fill);
    step.append(head, bar);
    const tier = p.tier.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
    box.append(step, kv("Тариф", tier + (p.canceled ? ", отменён" : "")));
    if (p.unpaid) box.append(kv("Оплата", "Последнее списание не прошло", "bad"));
    if (p.renewAt) box.append(kv("Следующее списание", fmtLongDay(p.renewAt) + (p.amount == null ? "" : `, ${fmtMoney(p.amount, p.currency)}`)));
    if (p.resetAt) box.append(kv(p.canceled ? "Работает до" : "Кредиты обновятся", fmtLongDay(p.resetAt)));
    box.append(kv("Свои голоса", `${p.voices} из ${p.voiceLimit}`), kv("Ключ", "Подключён, работает"));
  }
  const a = link("Открыть подписку на сайте", r.url);
  a.className = "tap";
  box.append(a);
  if (p?.renewAt) box.append(el("p", "muted small flush", "За 3 дня до списания бот пришлёт вам напоминание в Telegram."));
}

// ---------- builds ----------
// Цвета шагов по кругу: соседние шаги различимы, самый долгий видно по длине.
const STEP_COLORS = ["#f5b544", "#7bc79a", "#6fa8f0", "#d68ae6", "#f08a6b", "#5fd0c8", "#c9c27a", "#9aa3b2"];
const fmtSec = (s) => s == null ? "—" : s < 60 ? `${s.toFixed(s < 10 ? 1 : 0)} с` : `${Math.floor(s / 60)} мин ${Math.round(s % 60)} с`;
const STATUS_RU = { queued: "в очереди", starting: "запуск", transcribing: "распознаёт", voicing: "озвучка", rendering: "монтаж", uploading: "отправка", done: "готово", error: "ошибка" };

async function loadBuilds() {
  const r = await api(`/builds?days=${$("days").value}`);
  const med = $("bmed");
  med.replaceChildren();
  for (const m of r.medians) {
    const d = el("div", "tile");
    d.append(el("div", "k", `${m.kind} · ${m.count}`), el("div", "v", fmtSec(m.totalSec)));
    med.append(d);
  }
  if (!r.medians.length) med.append(el("p", "muted", "Готовых сборок за период нет"));
  const list = $("builds");
  list.replaceChildren();
  for (const b of r.builds) {
    const li = el("li", "build");
    const head = el("div", "row");
    head.append(el("span", "", `${b.kind}${b.edit ? " (правка)" : ""} · ${b.user}`), el("span", "sum" + (b.status === "error" ? " bad" : ""), b.totalSec != null ? fmtSec(b.totalSec) : STATUS_RU[b.status] || b.status));
    const sub = [fmtDate(b.at)];
    if (b.videoSec) sub.push(`ролик ${fmtSec(b.videoSec)}`);
    if (b.queueSec != null) sub.push(`очередь ${fmtSec(b.queueSec)}`);
    if (b.restarts) sub.push("оборвал выпуск");
    li.append(head, el("div", "muted", sub.join(" · ")));
    if (b.steps.length) {
      const total = b.steps.reduce((a, x) => a + x.sec, 0) || 1;
      const bar = el("div", "bar");
      const ol = el("ol");
      let k = 0;
      for (const st of b.steps) {
        if (st.name === "Заново после выпуска") { ol.append(el("li", "sep", "— заново после выпуска —")); continue; }
        const color = STEP_COLORS[k++ % STEP_COLORS.length];
        const seg = el("i");
        seg.style.width = `${(st.sec / total) * 100}%`;
        seg.style.background = color;
        bar.append(seg);
        const row = el("li");
        const name = el("span");
        const sw = el("span", "swatch");
        sw.style.background = color;
        name.append(sw, st.name);
        row.append(name, el("b", "", fmtSec(st.sec)));
        ol.append(row);
      }
      const det = el("details");
      det.append(el("summary", "", "Шаги"), ol);
      li.append(bar, det);
    }
    if (b.error) li.append(el("div", "drop", b.error));
    list.append(li);
  }
  if (!r.builds.length) list.append(el("p", "muted", "Сборок за период нет"));
}

// ---------- users ----------
async function loadUsers() {
  const params = new URLSearchParams({ filter: state.filter, q: state.q });
  const users = await api(`/users?${params}`);
  const ul = $("users");
  ul.replaceChildren();
  for (const u of users) {
    const li = el("li", "urow");
    const left = el("div", "mid");
    const name = el("div", "name", userName(u));
    if (u.isAdmin) name.append(el("span", "badge adm", "админ"));
    if (u.blocked) name.append(el("span", "badge bad", "заблокирован"));
    if (u.errors) name.append(el("span", "badge bad", `ошибок: ${u.errors}`));
    left.append(name, el("div", "muted", `${u.username ? "@" + u.username + " · " : ""}ID ${u.id}`));
    const right = el("div", "right");
    right.append(el("div", "", `роликов: ${u.videos}`), el("div", "", fmtDate(u.lastSeen)));
    li.append(fillAvatar(el("div"), u), left, right);
    li.onclick = () => openUser(u.id);
    ul.append(li);
  }
  if (!users.length) ul.append(el("p", "muted", "Никого не нашлось"));
}

async function openUser(id) {
  state.userId = id;
  show("user");
  const r = await api(`/users/${id}`);
  state.user = r.user;
  const u = r.user;
  fillAvatar($("avatar"), u);
  $("uname").textContent = userName(u);
  $("usub").textContent = `${u.username ? "@" + u.username + " · " : ""}ID ${u.id} · с ${fmtDate(u.createdAt)}`;
  const tiles = $("utiles");
  tiles.replaceChildren();
  for (const [k, v] of [["Роликов", r.totals.videos], ["Ошибок", r.totals.errors], ["Осталось", u.renderLeft == null ? "∞" : u.renderLeft]]) {
    const d = el("div", "tile");
    d.append(el("div", "k", k), el("div", "v", v));
    tiles.append(d);
  }
  $("block").textContent = u.blocked ? "Разблокировать" : "Заблокировать";
  $("block").classList.toggle("hidden", u.isAdmin);
  $("qxOn").checked = Boolean(u.quranExtras);
  $("qxOn").disabled = u.isAdmin;
  $("qxNote").textContent = u.isAdmin ? "У админов всегда" : "";
  $("tlOn").checked = Boolean(u.tafsirLib);
  $("tlOn").disabled = Boolean(u.owner);
  $("tlNote").textContent = u.owner ? "У владельца всегда" : "";

  const tl = $("timeline");
  tl.replaceChildren();
  for (const e of r.events) {
    const li = el("li");
    const kind = !e.ok ? "bad" : e.step === "done" ? "ok" : "";
    li.append(el("span", `pt ${kind}`));
    const body = el("div", "body");
    const head = el("div", "head");
    head.append(el("span", e.ok ? "" : "bad", e.title), el("span", "muted", fmtDate(e.at)));
    body.append(head);
    if (e.note) body.append(el("div", "note", e.note));
    if (e.sourceUrl || e.resultUrl) {
      const links = el("div");
      if (e.sourceUrl) links.append(link("Исходник", e.sourceUrl));
      if (e.resultUrl) links.append(link("Результат", e.resultUrl));
      body.append(links);
    }
    li.append(body);
    tl.append(li);
  }
  if (!r.events.length) tl.append(el("p", "muted", "Шагов пока нет. Журнал ведётся с 28 ноября 2026 года."));

  const jobs = $("ujobs");
  jobs.replaceChildren();
  const STATUS = { done: "готов", error: "ошибка", queued: "в очереди", starting: "запуск", transcribing: "распознавание", rendering: "сборка", uploading: "загрузка" };
  for (const j of r.jobs) {
    const li = el("li");
    const left = el("div");
    left.append(el("div", "", `${fmtDate(j.at)} · ${STATUS[j.status] || j.status}${j.edit ? " · правка" : ""}${j.durationSec ? ` · ${Math.round(j.durationSec)} с` : ""}`));
    if (j.error) left.append(el("div", "note muted", j.error));
    const links = el("div");
    links.append(link("Исходник", j.sourceUrl));
    if (j.resultUrl) links.append(link("Результат", j.resultUrl));
    left.append(links);
    li.append(left);
    jobs.append(li);
  }
  if (!r.jobs.length) jobs.append(el("p", "muted", "Роликов нет"));
}

async function giveRenders() {
  const amount = Math.trunc(Number($("giveN").value));
  if (!amount) return alertMsg("Нужно целое число, например 5");
  try {
    const r = await api(`/users/${state.userId}/credits`, { method: "POST", body: JSON.stringify({ amount }) });
    alertMsg(`Готово. Разовых роликов теперь: ${r.credits}`);
    $("giveBox").classList.add("hidden");
    openUser(state.userId);
  } catch (e) { alertMsg("Не получилось: " + e.message); }
}

async function toggleBlock() {
  const u = state.user;
  const to = !u.blocked;
  if (!(await confirmMsg(to ? `Заблокировать ${userName(u)}? Бот перестанет ему отвечать.` : `Разблокировать ${userName(u)}?`))) return;
  try {
    await api(`/users/${u.id}/block`, { method: "POST", body: JSON.stringify({ blocked: to }) });
    openUser(u.id);
  } catch (e) { alertMsg("Не получилось: " + e.message); }
}

/** «Коран: перевод и тафсир»: открыть или закрыть пробные части ветки одному пользователю. */
async function toggleQuranExtras() {
  const box = $("qxOn"), on = box.checked;
  box.disabled = true;
  try {
    const r = await api(`/users/${state.user.id}/quran-extras`, { method: "POST", body: JSON.stringify({ on }) });
    state.user.quranExtras = r.quranExtras;
    box.checked = r.quranExtras;
  } catch (e) { box.checked = !on; alertMsg("Не получилось: " + e.message); }
  finally { box.disabled = state.user.isAdmin; }
}

/** «Библиотека тафсиров и цитаты»: открыть или закрыть одному аккаунту (найти его поиском по @username). */
async function toggleTafsirLib() {
  const box = $("tlOn"), on = box.checked;
  box.disabled = true;
  try {
    const r = await api(`/users/${state.user.id}/tafsir-lib`, { method: "POST", body: JSON.stringify({ on }) });
    state.user.tafsirLib = r.tafsirLib; state.user.quranExtras = r.quranExtras;
    box.checked = r.tafsirLib; $("qxOn").checked = Boolean(r.quranExtras);
  } catch (e) { box.checked = !on; alertMsg("Не получилось: " + e.message); }
  finally { box.disabled = Boolean(state.user.owner); }
}

// ---------- start ----------
async function init() {
  for (const b of document.querySelectorAll("#nav button")) b.onclick = () => show(b.dataset.tab);
  $("days").onchange = () => (state.tab === "builds" ? loadBuilds() : loadStats());
  $("back").onclick = () => show("users");
  for (const b of document.querySelectorAll(".exit")) b.onclick = exitAdmin;
  tg?.BackButton?.onClick?.(onTgBack);
  $("give").onclick = () => { $("giveBox").classList.toggle("hidden"); $("giveN").focus(); };
  $("giveOk").onclick = giveRenders;
  $("block").onclick = toggleBlock;
  $("qxOn").onchange = toggleQuranExtras;
  $("tlOn").onchange = toggleTafsirLib;
  $("q").oninput = () => { clearTimeout(state.timer); state.timer = setTimeout(() => { state.q = $("q").value.trim(); loadUsers(); }, 300); };
  for (const c of document.querySelectorAll("#filters .chip")) {
    c.onclick = () => {
      state.filter = c.dataset.f;
      for (const x of document.querySelectorAll("#filters .chip")) x.classList.toggle("on", x === c);
      loadUsers();
    };
  }
  try {
    if (START_TAB === "reciters") {
      await api("/reciters"); // не админу раздел не открывается: 403 показывает заставка
      // reciters.js стоит в странице после этого файла: ждём, пока он загрузится.
      if (document.readyState === "loading") await new Promise((r) => document.addEventListener("DOMContentLoaded", r, { once: true }));
      window.startReciter?.(entry.get("id") || "");
    } else await loadStats();
    $("gate").classList.add("hidden");
    $("nav").classList.remove("hidden");
    show(START_TAB);
  } catch (e) {
    $("gate").textContent = e.status === 403 || e.status === 401
      ? "Эта страница только для администраторов. Откройте её из бота с аккаунта администратора."
      : "Не удалось загрузить данные: " + e.message;
    tg?.BackButton?.show?.();
  }
}

window.addEventListener("unhandledrejection", (e) => alertMsg("Ошибка: " + (e.reason?.message || e.reason)));
init();
