// Admin panel (Telegram Mini App page). The server checks the admin's Telegram ID on every call.
// All names and texts from users are shown with textContent only, never as HTML.
const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();

const $ = (id) => document.getElementById(id);
const initData = tg?.initData ?? "";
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
const alertMsg = (m) => (tg?.showAlert ? tg.showAlert(m) : alert(m));
const confirmMsg = (m) => new Promise((r) => (tg?.showConfirm ? tg.showConfirm(m, r) : r(confirm(m))));
function openOutside(url) { if (tg?.openLink) tg.openLink(url); else window.open(url, "_blank"); }
function link(text, url) {
  const a = el("a", "", text);
  a.href = "#";
  a.onclick = (e) => { e.preventDefault(); openOutside(url); };
  return a;
}
function userName(u) { return u.firstName || (u.username ? "@" + u.username : "ID " + u.id); }

// ---------- tabs ----------
function show(tab) {
  state.tab = tab;
  for (const s of document.querySelectorAll(".tab")) s.classList.add("hidden");
  $(`tab-${tab}`).classList.remove("hidden");
  for (const b of document.querySelectorAll("#nav button")) b.classList.toggle("on", b.dataset.tab === tab || (tab === "user" && b.dataset.tab === "users"));
  window.scrollTo(0, 0);
  if (tab === "stats" || tab === "errors") loadStats();
  if (tab === "users") loadUsers();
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

// ---------- users ----------
async function loadUsers() {
  const params = new URLSearchParams({ filter: state.filter, q: state.q });
  const users = await api(`/users?${params}`);
  const ul = $("users");
  ul.replaceChildren();
  for (const u of users) {
    const li = el("li");
    const left = el("div");
    const name = el("div", "name", userName(u));
    if (u.isAdmin) name.append(el("span", "badge adm", "админ"));
    if (u.blocked) name.append(el("span", "badge bad", "заблокирован"));
    if (u.errors) name.append(el("span", "badge bad", `ошибок: ${u.errors}`));
    left.append(name, el("div", "muted", `${u.username ? "@" + u.username + " · " : ""}ID ${u.id}`));
    const right = el("div", "right");
    right.append(el("div", "", `роликов: ${u.videos}`), el("div", "", fmtDate(u.lastSeen)));
    li.append(left, right);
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
  $("avatar").textContent = (userName(u)[0] || "?").toUpperCase();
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

// ---------- start ----------
async function init() {
  for (const b of document.querySelectorAll("#nav button")) b.onclick = () => show(b.dataset.tab);
  $("days").onchange = () => loadStats();
  $("back").onclick = () => show("users");
  $("give").onclick = () => { $("giveBox").classList.toggle("hidden"); $("giveN").focus(); };
  $("giveOk").onclick = giveRenders;
  $("block").onclick = toggleBlock;
  $("q").oninput = () => { clearTimeout(state.timer); state.timer = setTimeout(() => { state.q = $("q").value.trim(); loadUsers(); }, 300); };
  for (const c of document.querySelectorAll("#filters .chip")) {
    c.onclick = () => {
      state.filter = c.dataset.f;
      for (const x of document.querySelectorAll("#filters .chip")) x.classList.toggle("on", x === c);
      loadUsers();
    };
  }
  try {
    await loadStats();
    $("gate").classList.add("hidden");
    $("nav").classList.remove("hidden");
    show("stats");
  } catch (e) {
    $("gate").textContent = e.status === 403 || e.status === 401
      ? "Эта страница только для администраторов. Откройте её из бота с аккаунта администратора."
      : "Не удалось загрузить данные: " + e.message;
  }
}

window.addEventListener("unhandledrejection", (e) => alertMsg("Ошибка: " + (e.reason?.message || e.reason)));
init();
