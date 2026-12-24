// «Публикации» (Mi 2026-12-22): «удобная админ-панель для всех соцсетей… чтобы было понятно, куда публикуется, галочки…
// и визуально, чтобы было видно, какой пост публикуется». Площадки с тумблерами, расписание, очередь роликов, готовые
// ролики и то, что вышло. Сервер: api/publish.ts. Каждый ответ сервера — вся картина целиком, страница её перерисовывает.
// Работает в Telegram и в браузере по пропуску (../webpass.js).
import { initTelegramWindow } from "../tgwindow.js";
import { goPage, pushBack, setPageBack } from "../backstack.js";
import { authHeader, webLogin, webReady } from "../webpass.js";
import { openViewer } from "../mediaviewer.js?v=20261224inpage";

const tg = window.Telegram?.WebApp;
initTelegramWindow(tg);
const $ = (id) => document.getElementById(id);
const root = $("pb");
const q = new URLSearchParams(location.search);
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
let toastT = 0;
function toast(text) { const t = $("fzToast"); t.textContent = text; t.classList.add("in"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("in"), 3600); }
/** Название на экране: «Ан-Наба» не рвётся по дефису. */
const name = (t) => esc(t).replace(/([а-яё])-(?=[а-яё])/gi, "$1\u2011");
/** «Тред · №4 · 1:14»: точка остаётся в конце строки, а не начинает новую. */
const dots = (list) => list.filter(Boolean).map(esc).join(" · ").replace(/ · /g, "\u00a0· ");
/** «Назад» — ровно на шаг: на тот экран завода, с которого сюда пришли (`back`); это только страница самого приложения. */
const BACK = /^\/app\/[\w./?=&%~:-]*$/.test(q.get("back") || "") ? q.get("back") : q.get("from") === "factory" ? "/app/factory/" : "/app/";
const buzz = () => { try { tg?.HapticFeedback?.selectionChanged?.(); } catch { /* старый Telegram */ } };
/** Вопрос перед действием, которое видят другие или которое не вернуть. */
const ask = (text) => new Promise((done) => { if (tg?.showConfirm && tg.initData) tg.showConfirm(text, done); else done(window.confirm(text)); });

const ERR = {
  unauthorized: "Вход не выполнен. Напишите боту /accounts и откройте ссылку из его ответа.", forbidden: "Публикация в соцсети пока открыта не всем.",
  not_found: "Ролик не найден.", gone: "Этот ролик уже ушёл из очереди.", not_ready: "Ролик ещё собирается.", no_targets: "Не выбрано ни одной подключённой площадки.",
  bad_time: "Это время уже прошло. Выберите время впереди.", no_keys: "Сначала нужны ключи приложения этой площадки.", already: "На этой площадке ролик уже есть.", no_account: "Аккаунт не подключён. Войдите заново.",
};
async function api(path = "", opts = {}) {
  await webReady;
  const res = await fetch(`/api/publish${path}`, { ...opts, ...(opts.body ? { body: JSON.stringify(opts.body) } : {}), headers: { "Content-Type": "application/json", "X-Telegram-Init-Data": authHeader() } });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(j.detail || ERR[j.error] || "Не получилось. Попробуйте ещё раз."); e.code = j.error; throw e; }
  return j;
}

// Знаки площадок: simple-icons (CC0). У Telegram взят один самолётик, без круга: круг заменяет плитка.
const MARK = {
  youtube: "m18.931 9.99-1.441-.601 1.717-.913a4.48 4.48 0 0 0 1.874-6.078 4.506 4.506 0 0 0-6.09-1.874L4.792 5.929a4.504 4.504 0 0 0-2.402 4.193 4.521 4.521 0 0 0 2.666 3.904c.036.012 1.442.6 1.442.6l-1.706.901a4.51 4.51 0 0 0-2.369 3.967A4.528 4.528 0 0 0 6.93 24c.725 0 1.437-.174 2.08-.508l10.21-5.406a4.494 4.494 0 0 0 2.39-4.192 4.525 4.525 0 0 0-2.678-3.904ZM9.597 15.19V8.824l6.007 3.184z",
  telegram: "M16.906 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z",
  instagram: "M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077",
  pinterest: "M12.017 0C5.396 0 .029 5.367.029 11.987c0 5.079 3.158 9.417 7.618 11.162-.105-.949-.199-2.403.041-3.439.219-.937 1.406-5.957 1.406-5.957s-.359-.72-.359-1.781c0-1.663.967-2.911 2.168-2.911 1.024 0 1.518.769 1.518 1.688 0 1.029-.653 2.567-.992 3.992-.285 1.193.6 2.165 1.775 2.165 2.128 0 3.768-2.245 3.768-5.487 0-2.861-2.063-4.869-5.008-4.869-3.41 0-5.409 2.562-5.409 5.199 0 1.033.394 2.143.889 2.741.099.12.112.225.085.345-.09.375-.293 1.199-.334 1.363-.053.225-.172.271-.401.165-1.495-.69-2.433-2.878-2.433-4.646 0-3.776 2.748-7.252 7.92-7.252 4.158 0 7.392 2.967 7.392 6.923 0 4.135-2.607 7.462-6.233 7.462-1.214 0-2.354-.629-2.758-1.379l-.749 2.848c-.269 1.045-1.004 2.352-1.498 3.146 1.123.345 2.306.535 3.55.535 6.607 0 11.985-5.365 11.985-11.987C23.97 5.39 18.592.026 11.985.026L12.017 0z",
};
const NAMES = { youtube: "YouTube", telegram: "Telegram", instagram: "Instagram", pinterest: "Pinterest" };
const icon = (p, cls = "") => `<span class="pb-ic ${p} ${cls}" aria-hidden="true"><svg viewBox="${p === "telegram" ? "4.6 5.4 13.6 13.6" : "0 0 24 24"}"><path d="${MARK[p]}"/></svg></span>`;
const sw = (on, label, attrs = "") => `<button type="button" class="pb-sw" role="switch" aria-checked="${on ? "true" : "false"}" aria-label="${esc(label)}" ${attrs}></button>`;
const chev = '<i class="chev"></i>';

const two = (n) => String(n).padStart(2, "0");
const dur = (s) => (s ? `${Math.floor(Math.round(s) / 60)}:${two(Math.round(s) % 60)}` : "");
const clock = (ms) => { const d = new Date(ms); return `${two(d.getHours())}:${two(d.getMinutes())}`; };
const dayNo = (ms) => { const d = new Date(ms); return Math.round(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 864e5); };
function day(ms) {
  const n = dayNo(ms) - dayNo(Date.now());
  const date = new Date(ms).toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
  return n === 0 ? `Сегодня, ${date}` : n === 1 ? `Завтра, ${date}` : n === -1 ? `Вчера, ${date}` : new Date(ms).toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" }).replace(/^./, (c) => c.toUpperCase());
}
/** Время из расписания («18:00» в поясе расписания) по часам этого телефона: карточки показывают время так же. */
const here = (t, tz) => { const [h, m] = t.split(":").map(Number), x = (h * 60 + m - tz - new Date().getTimezoneOffset() + 2880) % 1440; return `${two(Math.floor(x / 60))}:${two(x % 60)}`; };
const localValue = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${clock(ms)}`; };

// ---------- кадры роликов ----------
// Кадр — сам ролик без звука, остановленный на первой секунде. Элемент живёт между перерисовками: иначе кадр мигал бы
// при каждом ответе сервера. Адрес ставится, только когда карточка подошла к экрану.
const thumbs = new Map();
const eye = "IntersectionObserver" in window ? new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) { load(e.target); eye.unobserve(e.target); } }, { rootMargin: "300px" }) : null;
const load = (v) => { if (!v.src) v.src = `${v.dataset.src}#t=1`; };
function thumb(key, url) {
  let v = thumbs.get(key);
  if (!v) {
    v = document.createElement("video");
    v.muted = true; v.playsInline = true; v.preload = "metadata"; v.tabIndex = -1; v.setAttribute("playsinline", ""); v.setAttribute("aria-hidden", "true");
    v.dataset.src = url;
    thumbs.set(key, v);
  }
  if (eye && !v.src) eye.observe(v); else load(v);
  return v;
}
const thumbBox = (r) => `<span class="pb-th${/^(\d+):(\d+)$/.test(r.format) && Number(r.format.split(":")[0]) > Number(r.format.split(":")[1]) ? " wide" : ""}" ${r.url ? `data-job="${esc(r.jobId)}" data-url="${esc(r.url)}"` : ""}>${r.url ? "" : "<i></i>"}</span>`;
/** У шторки (`where`) свой кадр: один элемент не может стоять и на карточке, и в шторке. */
function fillThumbs(box, where = "") { for (const s of box.querySelectorAll(".pb-th[data-job]")) if (!s.querySelector("video")) s.prepend(thumb(where + s.dataset.job, s.dataset.url)); }

// ---------- страница ----------
// Вкладку можно назвать в адресе (?tab=out): так сюда ведёт конвейер «Контент-завода».
let D = null, tab = ["queue", "ready", "out"].includes(q.get("tab")) ? q.get("tab") : "queue";
// Площадки свёрнуты в одну строку со значками (Mi 2026-12-23: «каша»); раскрыты сами, пока ни одна не подключена или нужен вход.
let accOpen = null;
const conn = () => D.platforms.filter((p) => p.connected && !p.reauth);
const plat = (id) => D.platforms.find((p) => p.id === id);
const defaults = () => conn().filter((p) => p.on).map((p) => p.id);
/** «Басаир · @basair_tafsir» и что ещё важно знать об аккаунте одной строкой. */
function accLine(p) {
  if (!p.connected) return p.ready ? "Не подключён" : "Нужны ключи";
  if (p.reauth) return '<span class="warn">Нужно войти заново</span>';
  const h = p.handle && p.handle !== p.account ? (p.handle.startsWith("@") ? p.handle : `@${p.handle}`) : "";
  const who = [p.account, h].filter(Boolean).map(esc).join(" · ") || (p.id === "youtube" ? "Подключён, имя канала появится после входа заново" : "Подключён");
  const more = p.id === "youtube" && p.privacy === "unlisted" ? " · по ссылке" : p.id === "pinterest" ? (p.trial ? " · пробный режим" : p.board ? ` · ${esc(p.board.name)}` : "") : "";
  return who + more;
}
const accRow = (p) => `<div class="li acc"><button type="button" class="acc-b" data-acc="${p.id}">${icon(p.id, p.connected ? "" : "off")}<span class="nm">${NAMES[p.id]}<small>${accLine(p)}</small></span></button>`
  + (p.connected && !p.reauth ? sw(p.on, `Публиковать в ${NAMES[p.id]}`, `data-on="${p.id}"`) : `<button type="button" class="pill${p.connected || p.ready ? " gold" : ""}" data-acc="${p.id}">${p.reauth ? "Войти" : "Подключить"}</button>`) + `</div>`;

const shortTag = (r) => (r.sec ? (r.short ? '<span class="tag">Shorts</span>' : `<span class="tag no">${r.sec > 180 ? "Не Shorts: длиннее 3 минут" : "Не Shorts: горизонтальный"}</span>`) : "");
const toIcons = (list, r) => (list.length ? list.map((p) => (r.issues?.[p] ? `<span class="st error">${icon(p, "s")}</span>` : icon(p, "s"))).join("") : '<span class="warn">Площадки не выбраны</span>');
/** «собран сегодня в 14:05», «собран 21 декабря» (Mi 2026-12-23: у готового ролика видно, кто читает и когда он собран). */
function made(ms) {
  if (!ms) return "";
  const n = dayNo(ms) - dayNo(Date.now());
  return `собран ${n === 0 ? `сегодня в ${clock(ms)}` : n === -1 ? `вчера в ${clock(ms)}` : new Date(ms).toLocaleDateString("ru-RU", { day: "numeric", month: "long" })}`;
}
/** Ролик, который тред собрал сам и который ждёт «да» владельца («Проверка перед выходом», Mi 2026-12-23). */
function holdCard(r) {
  const info = dots([r.from, r.reciter, dur(r.sec)]);
  return `<div class="reelrow"><button type="button" class="reel" data-q="${esc(r.id)}">${thumbBox(r)}<span class="rb"><span class="rt">${name(r.title)}</span><small>${info}${r.ready ? "" : `${info ? "\u00a0· " : ""}<span class="warn">собирается</span>`}</small>`
    + `<span class="to">${toIcons(r.to, r)}</span></span></button><button type="button" class="pill gold" data-ok="${esc(r.id)}"${r.ready ? "" : " disabled"}>Одобрить</button></div>`;
}
function reelCard(r) {
  const info = dots([r.from, r.reciter, dur(r.sec)]);
  return `<button type="button" class="reel" data-q="${esc(r.id)}">${thumbBox(r)}<span class="rb"><span class="rt">${name(r.title)}</span><small>${info}${r.ready ? "" : `${info ? "\u00a0· " : ""}<span class="warn">собирается</span>`}</small>`
    + `<span class="to">${toIcons(r.to, r)}${r.to.includes("youtube") ? shortTag(r) : ""}</span></span><span class="tm${D.auto ? "" : " plan"}">${clock(r.at)}</span></button>`;
}
function queueHtml() {
  if (!D.queue.length) return `<p class="empty">Очередь пустая. Ролик встаёт сюда сам, когда вы нажимаете «Смонтировать» в «Контент-заводе». Любой готовый ролик можно добавить на вкладке «Готовые».</p>`;
  const hold = D.queue.filter((r) => r.hold);
  let html = hold.length ? `<div class="day">Ждут вашего «да»</div><div class="grp">${hold.map(holdCard).join("")}</div>`
    + (hold.filter((r) => r.ready).length > 1 ? `<button type="button" class="gl" id="okAll">Одобрить все</button>` : "") : "", last = null;
  for (const r of D.queue) {
    if (r.hold) continue;
    const d = day(r.at);
    if (d !== last) { html += `${last === null ? "" : "</div>"}<div class="day">${esc(d)}</div><div class="grp">`; last = d; }
    html += reelCard(r);
  }
  return `${html}${last === null ? "" : "</div>"}`;
}
function timesHtml() {
  const own = D.lanes.find((l) => l.id === "own"), rest = D.lanes.filter((l) => l.id !== "own");
  return `<div class="sec">Время выхода</div><div class="grp">`
    + rest.map((l) => `<a class="li" href="/app/factory/?cycle=${esc(l.id)}"><span class="nm">${esc(l.name || "Тред")}<small>тред, каждый день</small></span><span class="val">${l.times.length > 2 ? `${l.times.length} в день` : l.times.map((t) => here(t, l.tz)).join(" и ")}</span>${chev}</a>`).join("")
    + `<label class="li"><span class="nm">Разовые ролики<small>по одному в день</small></span><input id="ownTime" type="time" value="${here(own.times[0], own.tz)}" aria-label="Время выхода разовых роликов" /></label></div>`;
}
const readyHtml = () => (D.ready.length
  ? `<div class="grp" style="margin-top:20px">${D.ready.map((r) => `<div class="reelrow"><button type="button" class="reel" data-r="${esc(r.jobId)}">${thumbBox(r)}<span class="rb"><span class="rt">${name(r.title)}</span><small>${dots([r.reciter, made(r.made), dur(r.sec)])}</small><span class="to">${shortTag(r)}</span></span></button><button type="button" class="pill gold" data-add="${esc(r.jobId)}">В очередь</button></div>`).join("")}</div>`
  + `<div class="note">Здесь готовые ролики, которых нет ни в очереди, ни на площадках.</div>`
  : `<p class="empty">Здесь пусто. Новый ролик появится сам, когда соберётся.</p>`)
  // Убранные из списка целы (Mi 2026-12-23: «оставь в проектах»): их видно здесь и можно вернуть.
  + (D.ready.length || D.removed ? `<div class="grp" style="margin-top:20px">${D.ready.length ? `<button type="button" class="li red" data-clear><span class="nm">Убрать все из «Готовых»</span></button>` : ""}${D.removed ? `<button type="button" class="li" data-removed><span class="nm">Убранные</span><span class="val">${D.removed}</span>${chev}</button>` : ""}</div>` : "");
const ST = { queued: "ждёт загрузки", uploading: "загружается", done: "вышел", error: "не вышел" };
const outHtml = () => (D.out.length
  ? `<div class="grp" style="margin-top:20px">${D.out.map((r) => `<button type="button" class="reel" data-o="${esc(r.jobId)}">${thumbBox(r)}<span class="rb"><span class="rt">${name(r.title)}</span><small>${dots([r.from, r.reciter, day(r.at)])}</small>`
    + `<span class="to" style="gap:10px">${r.posts.map((x) => `<span class="st ${x.status === "done" && x.note ? "error" : x.status}" role="img" aria-label="${NAMES[x.platform]}: ${ST[x.status]}">${icon(x.platform, "s")}</span>`).join("")}${r.posts.some((x) => x.status === "error") ? '<span class="bad">есть ошибка</span>' : r.posts.some((x) => x.status !== "done") ? '<span class="warn">публикуется</span>' : ""}</span></span></button>`).join("")}</div>`
  : `<p class="empty">Пока ничего не вышло. Здесь появятся ролики со ссылками на каждую площадку.</p>`);

// ---------- чтец получил другое имя (Mi 2026-12-24: «чтобы описание менялось») ----------
const plural = (n, one, many) => (n % 10 === 1 && n % 100 !== 11 ? one : many);
const EDITS = ["youtube", "telegram"];
const counts = (o) => D.platforms.filter((p) => o[p.id]).map((p) => `<span class="cnt">${icon(p.id, "s")}${o[p.id]}</span>`).join("");
/** У YouTube нужно отдельное право менять описания: его даёт только человек на странице Google. */
const needsRight = (g) => Boolean(g.wait.youtube) && !plat("youtube").edit;
function renameHtml(g) {
  const was = g.from.filter(Boolean).map((x) => `«${x}»`).join(", "), n = g.reels;
  const about = n ? `У ${n} ${plural(n, "вышедшего ролика", "вышедших роликов")} в описании ${was ? `ещё ${was}` : "имени пока нет"}.` : "";
  const byHand = D.platforms.filter((p) => g.fresh[p.id] && !EDITS.includes(p.id)).map((p) => NAMES[p.id]).join(" и ");
  const going = Object.fromEntries(Object.entries(g.wait).filter(([p]) => p !== "youtube" || !needsRight(g)));
  return `<div class="grp rn"><div class="li"><span class="nm">${g.to ? `Чтец теперь ${name(g.to)}` : "Чтец теперь без имени"}${about ? `<small>${esc(about)}${byHand ? ` ${esc(byHand)}: здесь боту менять подпись нельзя, дам ссылки и готовую строку.` : ""}</small>` : ""}</span></div>`
    + (n ? `<div class="li ask"><span class="cnts">${counts(g.fresh)}</span><span class="two-b"><button type="button" class="pill" data-rn="skip" data-of="${esc(g.reciter)}">Не менять</button><button type="button" class="pill gold" data-rn="go" data-of="${esc(g.reciter)}">Обновить</button></span></div>` : "")
    + (Object.keys(going).length ? `<div class="li"><span class="nm">Обновляю описания</span><span class="val cnts">${counts(going)}</span></div>` : "")
    + (needsRight(g) ? `<div class="li acc">${icon("youtube")}<span class="nm">Нужно разрешение<small>${g.wait.youtube} ${plural(g.wait.youtube, "описание ждёт", "описаний ждут")}</small></span><button type="button" class="pill gold" data-acc="youtube">Разрешить</button></div>` : "")
    + (g.left.length ? `<button type="button" class="li" data-hand="${esc(g.reciter)}"><span class="nm">Поправить самому</span><span class="val">${g.left.length}</span>${chev}</button>` : "") + `</div>`;
}
/** Что бот поправить не смог: ссылка на пост, готовая строка и «Поправлено» у каждого. */
function openByHand(reciter) {
  const now = () => D.renames.find((x) => x.reciter === reciter);
  openSheet("Поправить самому", () => {
    const g = now();
    if (!g?.left.length) return null;
    return (g.to ? `<div class="grp" style="margin-top:8px"><div class="li"><span class="nm">Чтец: ${name(g.to)}</span><button type="button" class="pill" data-copy>Копировать</button></div></div><div class="note">Эту строку вставьте в описание${g.from.some(Boolean) ? " вместо прежней" : ""}.</div>`
      : `<div class="note" style="font-size:15px">Уберите из описания имя чтеца.</div>`)
      + `<div class="sec">Ролики</div><div class="grp">${g.left.map((x) => `<div class="li hand">${icon(x.platform)}<span class="nm">${name(x.title)}<small>${esc(x.note || `${NAMES[x.platform]} не даёт боту менять подпись.`)}</small>`
        + `<span class="acts">${x.url ? `<a class="pill go" href="${esc(x.url)}" target="_blank" rel="noopener">Открыть</a>` : ""}<button type="button" class="pill" data-did="${esc(x.id)}">Поправлено</button></span></span></div>`).join("")}</div>`
      + (g.left.some((x) => EDITS.includes(x.platform)) ? `<button type="button" class="gl" data-again>Пусть бот попробует ещё раз</button>` : "")
      + `<button type="button" class="gl red" data-skip>Больше не напоминать</button>`;
  }, (box) => {
    const post = (what, ok) => run(api("/renames", { method: "POST", body: { reciter, what } }), ok).catch(quiet);
    outLinks(box);
    on(box, "[data-copy]", async () => { try { await navigator.clipboard.writeText(`Чтец: ${now().to}`); toast("Скопировано"); } catch { toast("Не скопировалось: выделите строку пальцем"); } });
    on(box, "[data-did]", (b) => { b.disabled = true; run(api(`/renames/${b.dataset.did}/done`, { method: "POST" })).catch(quiet); });
    on(box, "[data-again]", (b) => { b.disabled = true; post("again", "Пробую ещё раз"); });
    on(box, "[data-skip]", (b) => { b.disabled = true; post("skip"); });
  });
}

function paint() {
  const n = D.queue.length, on = defaults();
  const state = D.auto ? (on.length ? "Ролики выходят сами в своё время" : '<span class="warn">Не включена ни одна площадка</span>') : "Выключено: сами ролики не выходят";
  accOpen ??= !conn().length || D.platforms.some((p) => p.reauth);
  const live = conn();
  root.innerHTML = `<h1>Публикации</h1>` + D.renames.map(renameHtml).join("")
    + `<div class="grp" style="margin-top:8px"><div class="li acc"><span class="nm">Публиковать по расписанию<small style="white-space:normal">${state}</small></span>${sw(D.auto, "Публиковать по расписанию", 'id="auto"')}</div>`
    + `<button type="button" class="li" data-tpl><span class="nm">Шаблон описания<small>что бот пишет под каждым роликом</small></span>${chev}</button></div>`
    + `<div class="grp fold${accOpen ? " open" : ""}" id="accs"><button type="button" class="li fold-h" aria-expanded="${accOpen ? "true" : "false"}"><span class="nm">Площадки</span>`
    + `<span class="val icons">${live.length ? live.map((p) => icon(p.id, `s${p.on ? "" : " off"}`)).join("") : "не подключены"}</span><i class="chev"></i></button>`
    + `<div class="fold-b"${accOpen ? "" : " inert"}><div class="fold-in">${D.platforms.map(accRow).join("")}</div></div></div>`
    + `<div class="seg" role="tablist">${[["queue", `Очередь${n ? ` ${n}` : ""}`], ["ready", `Готовые${D.ready.length ? ` ${D.ready.length}` : ""}`], ["out", "Вышло"]].map(([id, t]) => `<button type="button" role="tab" aria-selected="${tab === id}" class="${tab === id ? "on" : ""}" data-tab="${id}">${t}</button>`).join("")}</div>`
    + (tab === "queue" ? queueHtml() + timesHtml() : tab === "ready" ? readyHtml() : outHtml());
  fillThumbs(root);
}
/** Ответ сервера → страница и открытая шторка. */
function take(d) { D = d; paint(); sheet?.redraw(); }
const run = (p, ok) => p.then((d) => { take(d); if (ok) toast(ok); return d; }, (e) => { toast(e.message); if (D) paint(); sheet?.redraw(); throw e; });
const quiet = () => {};

root.addEventListener("click", (e) => {
  const a = e.target.closest("a.li");
  if (a) { e.preventDefault(); return goPage(a.getAttribute("href")); }
  const b = e.target.closest("button");
  if (!b || !root.contains(b)) return;
  const d = b.dataset;
  if (d.tab) { tab = d.tab; buzz(); return paint(); }
  if (b.classList.contains("fold-h")) {
    // Раскрытие без перерисовки: высота едет через grid-template-rows (cycles.css, .fold).
    accOpen = !accOpen;
    const f = b.closest(".fold"); f.classList.toggle("open", accOpen); b.setAttribute("aria-expanded", String(accOpen)); f.querySelector(".fold-b").toggleAttribute("inert", !accOpen);
    return;
  }
  if (d.ok) { b.disabled = true; return void run(api(`/queue/${d.ok}/approve`, { method: "POST" }), "Одобрено: ролик встал в расписание").catch(quiet); }
  if (b.id === "okAll") return void okAll(b);
  if (d.rn) {
    const waits = D.renames.find((g) => g.reciter === d.of)?.fresh.youtube && !plat("youtube").edit;
    b.disabled = true;
    return void run(api("/renames", { method: "POST", body: { reciter: d.of, what: d.rn } }), d.rn !== "go" ? "Описания остались как были" : waits ? "Для YouTube нужно ваше разрешение: кнопка «Разрешить»" : "Обновляю. Итог придёт в чат").catch(quiet);
  }
  if (d.hand) return openByHand(d.hand);
  if (d.acc) return openAccount(d.acc);
  if ("tpl" in d) return openTemplate();
  if (d.on) { flip(b); return void run(api(`/accounts/${d.on}`, { method: "PUT", body: { on: b.getAttribute("aria-checked") === "true" } })).catch(quiet); }
  if (b.id === "auto") return void switchAuto(b);
  if (d.q) return openReel(D.queue.find((x) => x.id === d.q), "queue");
  if (d.r) return openReel(D.ready.find((x) => x.jobId === d.r), "ready");
  if (d.o) return openOut(d.o);
  if ("clear" in d) return void clearReady();
  if ("removed" in d) return void openRemoved();
  if (d.add) { b.disabled = true; return void run(api("/queue", { method: "POST", body: { jobId: d.add } }), "Ролик в очереди").catch(quiet); }
});
root.addEventListener("change", (e) => {
  if (e.target.id === "ownTime" && e.target.value) run(api("/settings", { method: "PUT", body: { times: [e.target.value], tz: -new Date().getTimezoneOffset() } }), "Время сохранено").catch(quiet);
});
async function okAll(b) {
  const n = D.queue.filter((r) => r.hold).length;
  if (!(await ask(`Одобрить все ролики, которые ждут (${n})? Они встанут в расписание по порядку.`))) return;
  b.disabled = true;
  run(api("/queue/all/approve", { method: "POST" }), "Одобрено: ролики встали в расписание").catch(quiet);
}
const flip = (b) => { b.setAttribute("aria-checked", b.getAttribute("aria-checked") === "true" ? "false" : "true"); buzz(); };
async function switchAuto(b) {
  const next = !D.auto;
  if (next) {
    const on = defaults().map((p) => NAMES[p]);
    const first = D.queue.find((r) => r.to.length && !r.hold);
    if (!(await ask(on.length ? `Включить? Ролики из очереди начнут выходить сами: ${on.join(", ")}.${first ? ` Первый — ${day(first.at).toLowerCase()} в ${clock(first.at)}.` : ""}` : "Ни одна площадка не включена: ролики никуда не уйдут. Всё равно включить расписание?"))) return;
  }
  flip(b);
  run(api("/settings", { method: "PUT", body: { auto: next } }), next ? "Расписание включено" : "Расписание выключено, ролики ждут").catch(quiet);
}

// ---------- шторка ----------
let sheet = null;
/** Шторка снизу. `draw()` возвращает содержимое; `wire(box)` вешает обработчики после каждой отрисовки. */
function openSheet(title, draw, wire) {
  if (sheet) sheet.close(true);
  const el = document.createElement("div");
  el.className = "pb-sheet fzp pb"; el.style.cssText = "max-width:none;margin:0;padding:0";
  el.setAttribute("role", "dialog"); el.setAttribute("aria-label", title);
  el.innerHTML = `<div class="pb-veil"></div><div class="pb-box"><div class="pb-grab"></div><div class="pb-head"><span>${esc(title)}</span><button type="button" class="pb-done">Готово</button></div><div class="pb-scroll"></div></div>`;
  const box = el.querySelector(".pb-box"), scroll = el.querySelector(".pb-scroll");
  const me = {
    redraw() {
      const html = draw();
      if (html === null) return me.close();
      // Пишут текст или выбирают время: перерисовка стёрла бы набранное.
      if (scroll.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
      const y = scroll.scrollTop; scroll.innerHTML = html; fillThumbs(scroll, "sheet:"); wire(scroll); scroll.scrollTop = y;
    },
    close(now) {
      if (sheet !== me) return;
      sheet = null; release();
      document.body.classList.remove("noscroll");
      el.classList.remove("in");
      setTimeout(() => el.remove(), now ? 0 : 220);
    },
  };
  const release = pushBack(() => me.close());
  sheet = me;
  el.querySelector(".pb-veil").onclick = () => me.close();
  el.querySelector(".pb-done").onclick = () => { document.activeElement?.blur?.(); me.close(); };
  // Шторку тянут вниз за ручку и заголовок: дальше четверти высоты или рывком быстрее 0,5 px/мс — закрывается.
  let from = null;
  const start = (e) => { if (e.target.closest(".pb-done")) return; from = { y: e.clientY, t: e.timeStamp }; box.style.transition = "none"; el.querySelector(".pb-head").setPointerCapture?.(e.pointerId); };
  const move = (e) => { if (from) box.style.transform = `translateY(${Math.max(0, e.clientY - from.y)}px)`; };
  const end = (e) => {
    if (!from) return;
    const dy = e.clientY - from.y, v = dy / Math.max(1, e.timeStamp - from.t);
    from = null; box.style.transition = ""; box.style.transform = "";
    if (dy > box.offsetHeight / 4 || (dy > 24 && v > .5)) me.close();
  };
  const head = el.querySelector(".pb-head");
  head.addEventListener("pointerdown", start); head.addEventListener("pointermove", move); head.addEventListener("pointerup", end); head.addEventListener("pointercancel", end);
  document.body.append(el);
  document.body.classList.add("noscroll");
  me.redraw();
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add("in")));
  return me;
}
const on = (box, sel, fn) => { for (const b of box.querySelectorAll(sel)) b.onclick = () => fn(b); };

/** Ссылки на площадки открывает Telegram: сама страница остаётся на месте. */
function outLinks(box) { for (const a of box.querySelectorAll("a.go")) a.onclick = (e) => { if (tg?.initData && tg.openLink) { e.preventDefault(); if (/^https:\/\/t\.me\//.test(a.href) && tg.openTelegramLink) tg.openTelegramLink(a.href); else tg.openLink(a.href); } }; }

/** Закрыть шторку и показать вкладку, куда ушёл ролик. */
const show = (id) => { tab = id; sheet?.close(); paint(); };

// ---------- ролик: куда, когда, с каким текстом ----------
const PLAY = '<u aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 3.5v17l14-8.5z"/></svg></u>';
const topHtml = (r, lines) => `<div class="top"><button type="button" class="pb-th" ${r.url ? `data-job="${esc(r.jobId)}" data-url="${esc(r.url)}" data-play aria-label="Посмотреть ролик"` : ""}>${r.url ? PLAY : "<i></i>"}</button><div class="tx"><b>${name(r.title)}</b>${lines.filter(Boolean).map((l) => `<span>${l}</span>`).join("")}</div></div>`;
const playWire = (box, r) => on(box, "[data-play]", () => openViewer({ list: () => [{ url: r.url, type: "video" }], key: (x) => x.url }));
/** Попадёт ли ролик в Shorts — словами (Mi 2026-12-22: «как понять, что будет публиковаться именно в Shorts?»). */
const shortsWords = (r) => (!r.sec ? "" : r.short ? `<span class="tag">Shorts</span> вертикальный, ${dur(r.sec)}: YouTube сам покажет его в Shorts` : `<span class="tag no">Не Shorts</span> ${r.sec > 180 ? "длиннее 3 минут" : "горизонтальный"}: YouTube покажет его обычным видео`);

function openReel(first, kind) {
  if (!first) return;
  // У ролика вне очереди выбор живёт в шторке и уходит на сервер вместе с кнопкой.
  const local = { targets: null, at: null, title: undefined, text: undefined };
  const now = () => (kind === "queue" ? D.queue.find((x) => x.id === first.id) : D.ready.find((x) => x.jobId === first.jobId) ?? first);
  const toOf = (r) => (kind === "queue" ? r.to : (local.targets ?? defaults()));
  const save = (body, ok) => run(api(`/queue/${first.id}`, { method: "PUT", body }), ok).catch(quiet);
  const setTo = (list) => {
    const d = defaults(), same = d.length === list.length && d.every((p) => list.includes(p));
    if (kind === "queue") return save({ targets: same ? null : list });
    local.targets = same ? null : list; sheet?.redraw();
  };
  const draw = () => {
    const r = now();
    if (!r) return null;
    const to = toOf(r);
    const rows = D.platforms.map((p) => {
      const live = p.connected && !p.reauth, bad = r.issues?.[p.id];
      return `<div class="li acc">${icon(p.id, live ? "" : "off")}<span class="nm">${NAMES[p.id]}<small>${bad && live ? `<span class="warn" style="white-space:normal">${esc(bad)}</span>` : accLine(p)}</small></span>`
        + (live ? sw(to.includes(p.id), `Публиковать этот ролик в ${NAMES[p.id]}`, `data-to="${p.id}"`) : `<button type="button" class="pill" data-acc="${p.id}">${p.reauth ? "Войти" : "Подключить"}</button>`) + `</div>`;
    }).join("");
    const at = kind === "queue" ? r.at : local.at;
    return topHtml(r, [dots([r.from, r.reciter, dur(r.sec)]), shortsWords(r), kind === "queue" && !r.ready ? '<span class="warn" style="font-size:inherit">Ролик ещё собирается</span>' : ""])
      + `<div class="sec">Куда</div><div class="grp">${rows}</div>`
      + `<div class="sec">Когда</div><div class="grp"><label class="li"><span class="nm">Выйдет</span><input type="datetime-local" data-at value="${at ? localValue(at) : ""}" aria-label="Когда выйдет ролик" /></label>`
      + (kind === "queue" && r.pinned ? `<button type="button" class="li gold" data-auto><span class="nm">Вернуть в общий порядок</span></button>` : "") + `</div>`
      + `<div class="note">${r.hold ? "Ролик ждёт вашего «да»: посмотрите его и одобрите. После этого он встанет в расписание. Время, поставленное здесь, тоже считается одобрением." : kind === "queue" ? (D.auto ? (r.pinned ? "Это время вы поставили сами." : "Время по расписанию. Если ролик не готов, он выйдет в следующее.") : "Расписание выключено: сам ролик не выйдет.") : "Не выбрано: встанет на ближайшее свободное время разовых роликов."}</div>`
      + `<div class="sec">Название и текст</div><div class="grp"><label class="li"><input type="text" data-title maxlength="100" style="text-align:left" value="${esc(local.title ?? r.title)}" aria-label="Название" /></label></div>`
      + `<textarea data-text maxlength="2000" style="margin-top:8px" placeholder="Текст под роликом" aria-label="Текст под роликом">${esc(local.text ?? r.text)}</textarea>`
      // Одна подпись на все площадки, а ссылку бот ставит так, как её там можно открыть (`postTexts`, Mi 2026-12-22).
      + (/t\.me\/\w+\?start=/.test(local.text ?? r.text) ? `<div class="note">Ссылки бот поправит сам: в Telegram они спрячутся в слова, а в Shorts и Instagram, где их нельзя нажать, станут короткими адресами канала и бота.</div>` : "")
      + (kind === "queue"
        ? (r.hold ? `<button type="button" class="make" data-ok ${r.ready ? "" : "disabled"}>Одобрить</button><button type="button" class="gl" data-now ${r.ready ? "" : "disabled"}>Опубликовать сейчас</button>`
          : `<button type="button" class="make" data-now ${r.ready ? "" : "disabled"}>Опубликовать сейчас</button>`) + `<button type="button" class="gl red" data-del>Убрать из очереди</button>`
        : `<button type="button" class="make" data-add>Поставить в очередь</button><button type="button" class="gl" data-now>Опубликовать сейчас</button>`
          + (D.ready.some((x) => x.jobId === r.jobId) ? `<button type="button" class="gl red" data-hide>Убрать из «Готовых»</button>` : ""));
  };
  const wire = (box) => {
    const r = now();
    playWire(box, r);
    on(box, "[data-acc]", (b) => openAccount(b.dataset.acc));
    on(box, "[data-to]", (b) => { flip(b); const p = b.dataset.to, to = toOf(now()); setTo(to.includes(p) ? to.filter((x) => x !== p) : [...to, p]); });
    const at = box.querySelector("[data-at]");
    at.onchange = () => {
      const ms = at.value ? new Date(at.value).getTime() : null;
      at.blur();
      if (kind === "queue") save({ at: ms }, ms ? "Время сохранено" : "Ролик снова в общем порядке");
      else local.at = ms;
    };
    on(box, "[data-auto]", () => save({ at: null }, "Ролик снова в общем порядке"));
    const title = box.querySelector("[data-title]"), text = box.querySelector("[data-text]");
    title.onchange = () => { if (kind === "queue") save({ title: title.value.trim() || null }, "Сохранено"); else local.title = title.value; };
    // Подпись видна целиком: поле растёт по тексту, прокрутка шторки при этом стоит на месте.
    const fit = () => { const y = box.scrollTop; text.style.height = "auto"; text.style.height = `${text.scrollHeight}px`; box.scrollTop = y; };
    fit(); requestAnimationFrame(fit); text.oninput = fit;
    text.onchange = () => { if (kind === "queue") save({ text: text.value }, "Сохранено"); else local.text = text.value; };
    const body = () => ({ jobId: first.jobId, targets: local.targets, ...(local.at ? { at: local.at } : {}), ...(local.title !== undefined ? { title: local.title.trim() || null } : {}), ...(local.text !== undefined ? { text: local.text } : {}) });
    on(box, "[data-now]", async (b) => {
      const to = toOf(now()).map((p) => NAMES[p]);
      if (!to.length) return toast("Выберите хотя бы одну площадку");
      if (!(await ask(`Опубликовать сейчас: ${to.join(", ")}?`))) return;
      b.disabled = true;
      const go = kind === "queue" ? api(`/queue/${first.id}/now`, { method: "POST" }) : api("/queue", { method: "POST", body: { ...body(), now: true } });
      run(go, "Публикую. Ссылки появятся во «Вышло» и придут в чат").then(() => { show("out"); }).catch(() => { b.disabled = false; });
    });
    on(box, "[data-ok]", (b) => { b.disabled = true; run(api(`/queue/${first.id}/approve`, { method: "POST" }), "Одобрено: ролик встал в расписание").then(() => sheet?.close()).catch(() => { b.disabled = false; }); });
    on(box, "[data-add]", (b) => { b.disabled = true; run(api("/queue", { method: "POST", body: body() }), "Ролик в очереди").then(() => { show("queue"); }).catch(() => { b.disabled = false; }); });
    on(box, "[data-hide]", (b) => { b.disabled = true; run(api("/ready", { method: "PUT", body: { hidden: true, jobId: first.jobId } }), "Убран. Ролик остался в «Моих проектах»").then(() => sheet?.close()).catch(() => { b.disabled = false; }); });
    on(box, "[data-del]", async () => {
      if (!(await ask("Убрать ролик из очереди? Сам ролик останется в «Готовых»."))) return;
      run(api(`/queue/${first.id}`, { method: "DELETE" }), "Убран из очереди").then(() => sheet?.close()).catch(quiet);
    });
  };
  openSheet("Ролик", draw, wire);
}

// ---------- шаблон описания (Mi 2026-12-24) ----------
// Сверху «Как выйдет» — пример, который сервер собирает по набранному тексту тем же кодом, что и настоящие описания; ниже
// сам шаблон, вставки капсулами и своя ссылка. Набранное, но не принятое сервером (опечатка во вставке) не теряется.
const draft = {};
let tplShow = "youtube";
function openTemplate() {
  let pv = null, bad = "", asked = 0, timer = 0, caret = null;
  const T = () => D.template, text = () => draft.text ?? T().text, site = () => draft.site ?? T().site;
  const pvHtml = () => {
    const x = pv?.[tplShow];
    // Ссылки в примере только показаны: нажимать их здесь незачем.
    return (bad ? `<p class="warn">${esc(bad)}</p>` : "") + (x ? `<b>${name(x.title)}</b><p>${x.html.replace(/<a href="[^"]*">/g, '<span class="lnk">').replace(/<\/a>/g, "</span>")}</p>` : "");
  };
  const showPv = () => { const box = document.querySelector(".pb-sheet .pv"); if (box) box.innerHTML = pvHtml(); };
  const look = async () => {
    const n = ++asked;
    try { const r = await api("/template/preview", { method: "POST", body: { text: text(), site: site() } }); if (n === asked) { pv = r; bad = ""; showPv(); } }
    catch (e) { if (n === asked) { bad = e.message; showPv(); } }
  };
  const typed = () => { clearTimeout(timer); timer = setTimeout(look, 350); };
  const keep = (k, v) => {
    if (v === T()[k]) { delete draft[k]; return; }
    run(api("/template", { method: "PUT", body: { [k]: v } }).then((d) => { if (draft[k] === v) delete draft[k]; return d; }), k === "text" ? "Шаблон сохранён" : "Ссылка сохранена").then(look).catch(quiet);
  };
  openSheet("Шаблон описания", () => `<div class="sec">Как выйдет</div>`
    + `<div class="seg" role="tablist">${D.platforms.map((p) => `<button type="button" role="tab" aria-selected="${tplShow === p.id}" aria-label="${NAMES[p.id]}" class="${tplShow === p.id ? "on" : ""}" data-pv="${p.id}">${icon(p.id, "s")}</button>`).join("")}</div>`
    + `<div class="pv" aria-live="polite">${pvHtml()}</div><div class="note">Пример. У каждого ролика бот подставит своё.</div>`
    + `<div class="sec">Шаблон</div><textarea data-tx class="tall" maxlength="${T().max}" aria-label="Шаблон описания">${esc(text())}</textarea>`
    + `<div class="chips">${T().fields.map((f) => `<button type="button" class="chip" data-f="${esc(f.id)}">${esc(f.name)}</button>`).join("")}</div>`
    + `<div class="note">Кнопка вставит в текст слово в скобках, а бот заменит его данными ролика. Если данных нет, например ролик без тафсира, эта строка не выйдет. Тексты, которые вы правили у ролика сами, не меняются.</div>`
    + `<div class="sec">Моя ссылка</div><div class="grp"><label class="li"><input type="text" data-site style="text-align:left" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="200" placeholder="${esc(T().siteDefault)}" value="${esc(site())}" aria-label="Моя ссылка" /></label></div>`
    + `<div class="note">Сайт или @имя в Telegram. Встанет вместо {сайт}.</div>`
    + (T().own ? `<button type="button" class="gl" data-reset>Вернуть исходный шаблон</button>` : ""), (box) => {
    const tx = box.querySelector("[data-tx]"), st = box.querySelector("[data-site]");
    // Шаблон виден целиком: поле растёт по тексту, прокрутка шторки стоит на месте.
    const fit = () => { const y = box.scrollTop; tx.style.height = "auto"; tx.style.height = `${tx.scrollHeight}px`; box.scrollTop = y; };
    fit(); requestAnimationFrame(fit);
    const edited = () => { draft.text = tx.value; fit(); typed(); };
    tx.oninput = edited;
    tx.onblur = () => { caret = [tx.selectionStart, tx.selectionEnd]; keep("text", tx.value.trim()); };
    st.oninput = () => { draft.site = st.value; typed(); };
    st.onblur = () => keep("site", st.value.trim());
    on(box, "[data-pv]", (b) => { tplShow = b.dataset.pv; buzz(); for (const x of box.querySelectorAll("[data-pv]")) { x.classList.toggle("on", x === b); x.setAttribute("aria-selected", String(x === b)); } showPv(); });
    for (const b of box.querySelectorAll("[data-f]")) {
      // Клавиатура не прячется: нажатие не забирает фокус у поля.
      b.onpointerdown = (e) => e.preventDefault();
      b.onclick = () => {
        const live = document.activeElement === tx, [from, to] = live ? [tx.selectionStart, tx.selectionEnd] : caret ?? [tx.value.length, tx.value.length];
        tx.setRangeText(`{${b.dataset.f}}`, from, to, "end");
        caret = [tx.selectionStart, tx.selectionEnd];
        edited(); buzz();
        if (!live) keep("text", tx.value.trim());
      };
    }
    on(box, "[data-reset]", async () => {
      if (!(await ask("Вернуть исходный шаблон? Ваш текст шаблона сотрётся."))) return;
      delete draft.text; caret = null;
      run(api("/template", { method: "PUT", body: { text: null } }), "Исходный шаблон вернулся").then(look).catch(quiet);
    });
  });
  look();
}

// ---------- убранные из «Готовых» ----------
async function clearReady() {
  if (!(await ask("Убрать все ролики из «Готовых»? Они останутся в «Моих проектах», вернуть их можно в «Убранных»."))) return;
  run(api("/ready", { method: "PUT", body: { hidden: true } }), "«Готовые» пустые").catch(quiet);
}
async function openRemoved() {
  let list;
  try { list = (await api("/ready/hidden")).reels; } catch (e) { return toast(e.message); }
  const back = (b, jobId) => {
    b.disabled = true;
    run(api("/ready", { method: "PUT", body: { hidden: false, ...(jobId ? { jobId } : {}) } }), jobId ? "Ролик снова в «Готовых»" : "Ролики снова в «Готовых»")
      .then(() => { list = jobId ? list.filter((x) => x.jobId !== jobId) : []; sheet?.redraw(); }).catch(() => { b.disabled = false; });
  };
  openSheet("Убранные", () => (list.length
    ? `<div class="grp" style="margin-top:8px">${list.map((r) => `<div class="reelrow"><button type="button" class="reel" data-r="${esc(r.jobId)}">${thumbBox(r)}<span class="rb"><span class="rt">${name(r.title)}</span><small>${esc(dur(r.sec))}</small></span></button><button type="button" class="pill gold" data-back="${esc(r.jobId)}">Вернуть</button></div>`).join("")}</div>`
      + (list.length > 1 ? `<button type="button" class="gl" data-backall>Вернуть все</button>` : "")
    : null), (box) => {
    on(box, "[data-r]", (b) => openReel(list.find((x) => x.jobId === b.dataset.r), "ready"));
    on(box, "[data-back]", (b) => back(b, b.dataset.back));
    on(box, "[data-backall]", (b) => back(b));
  });
}

// ---------- вышедший ролик: ссылки, ошибки, ещё площадки ----------
function openOut(jobId) {
  const now = () => D.out.find((x) => x.jobId === jobId);
  const line = (x, r) => {
    if (x.status !== "done") return x.status === "error" ? `<span class="bad">${esc(x.error || "Не получилось")}</span>` : ST[x.status];
    if (x.note) return `<span class="warn">${esc(x.note)}</span>`;
    if (x.platform !== "youtube") return "Вышел";
    const open = x.privacy === "unlisted" ? "открыт по ссылке" : "открыт всем";
    return x.isShort === true ? `В Shorts, проверено · ${open}` : x.isShort === false ? `Обычное видео, не Shorts · ${open}` : r.short ? "Вышел, YouTube покажет его в Shorts" : "Вышел обычным видео";
  };
  openSheet("Ролик вышел", () => {
    const r = now();
    if (!r) return null;
    const more = conn().filter((p) => !r.posts.some((x) => x.platform === p.id));
    return topHtml(r, [dots([r.from, dur(r.sec)]), esc(day(r.at))])
      + `<div class="sec">Где вышел</div><div class="grp">${r.posts.map((x) => `<div class="li acc">${icon(x.platform)}<span class="nm">${NAMES[x.platform]}<small style="white-space:normal">${line(x, r)}</small></span>`
        + (x.status === "done" && x.url ? `<a class="go" href="${esc(x.url)}" target="_blank" rel="noopener">Открыть</a>` : x.status === "error" ? `<button type="button" class="pill gold" data-more="${x.platform}">Повторить</button>` : "") + `</div>`).join("")}</div>`
      + (more.length ? `<div class="sec">Ещё опубликовать</div><div class="grp">${more.map((p) => `<div class="li acc">${icon(p.id)}<span class="nm">${NAMES[p.id]}<small>${accLine(p)}</small></span><button type="button" class="pill" data-more="${p.id}">Выложить</button></div>`).join("")}</div>` : "");
  }, (box) => {
    const r = now();
    playWire(box, r);
    outLinks(box);
    on(box, "[data-more]", async (b) => {
      const p = b.dataset.more;
      if (!(await ask(`Опубликовать этот ролик в ${NAMES[p]} сейчас?`))) return;
      b.disabled = true;
      run(api("/more", { method: "POST", body: { jobId, platform: p } }), `Загружаю в ${NAMES[p]}`).catch(() => { b.disabled = false; });
    });
  });
}

// ---------- площадка: вход, аккаунт, отключение ----------
const HOW = {
  youtube: "Войдите в Google и выберите канал: на него пойдут ролики. Если Google напишет «приложение не проверено», нажмите «Дополнительные настройки» → «Перейти».",
  instagram: "Нужен профессиональный аккаунт Instagram: «Настройки» → «Тип аккаунта и инструменты» → «Переключиться на профессиональный аккаунт». На странице Meta выберите бизнес-портфолио и этот аккаунт. Пароль вводится там же, бот его не видит.",
  pinterest: "Войдите в Pinterest и разрешите доступ, потом выберите доску. Пароль вводится на сайте Pinterest, бот его не видит.",
};
const KEYS = {
  youtube: ["Google Cloud → APIs & Services → Credentials", ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"]],
  instagram: ["developers.facebook.com → «Basair Publisher» → «Настройки приложения» → «Основное» → «Секрет приложения»", ["INSTAGRAM_APP_SECRET"]],
  pinterest: ["developers.pinterest.com → «Мои приложения» → «Басаир Publisher» → «Секретный ключ приложения»", ["PINTEREST_APP_SECRET"]],
};
async function connect(p, b) {
  b.disabled = true;
  try {
    const web = !tg?.initData;
    const { url } = await api(`/accounts/${p}/connect`, { method: "POST", body: { web } });
    if (web) goPage(url); else { tg.openLink(url); toast("Войдите в браузере и вернитесь сюда"); }
  } catch (e) { toast(e.message); }
  b.disabled = false;
}
function openAccount(id) {
  let boards = null, boardsErr = "", typed = null;
  const askBoards = () => api("/boards").then((r) => { boards = r.boards; sheet?.redraw(); }, (e) => { boardsErr = e.message; sheet?.redraw(); });
  const draw = () => {
    const p = plat(id), live = p.connected && !p.reauth;
    const head = `<div class="grp"><div class="li acc">${icon(id, p.connected ? "" : "off")}<span class="nm">${esc(p.account || NAMES[id])}<small style="white-space:normal">${live && p.handle ? esc(p.handle.startsWith("@") ? p.handle : `@${p.handle}`) : accLine(p)}</small></span></div>`
      + (live ? `<div class="li"><span class="nm">Публиковать сюда<small>новые ролики из очереди</small></span>${sw(p.on, `Публиковать в ${NAMES[id]}`, "data-flip")}</div>` : "")
      + (live && id === "youtube" ? `<label class="li"><span class="nm">Кто увидит</span><select data-privacy><option value="public"${p.privacy === "public" ? " selected" : ""}>Все</option><option value="unlisted"${p.privacy === "unlisted" ? " selected" : ""}>Только по ссылке</option></select></label>`
        + `<div class="li"><span class="nm">Менять описания<small>новое имя чтеца в вышедших роликах</small></span>${p.edit ? '<span class="val">Можно</span>' : ""}</div>` : "")
      + (live && id === "pinterest" ? `<label class="li"><span class="nm">Доска</span><select data-board>${boards ? `${p.board ? "" : '<option value="">Выберите</option>'}${boards.map((b) => `<option value="${esc(b.id)}"${p.board?.id === b.id ? " selected" : ""}>${esc(b.name)}</option>`).join("")}<option value="+">Новая доска…</option>` : `<option value="">${esc(boardsErr ? "Не загрузились" : p.board?.name || "Загружаю…")}</option>`}</select></label>` : "") + `</div>`;
    const chan = `<div class="sec">${live ? "Другой канал" : "Канал"}</div>${live ? "" : `<ol class="how"><li>Откройте свой канал → «Управление» → «Администраторы».</li><li>Добавьте @montazh24_bot и оставьте право публиковать сообщения.</li><li>Впишите адрес канала сюда.</li></ol>`}`
      + `<div class="grp" style="margin-top:8px"><label class="li"><input type="text" data-chan style="text-align:left" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="@адрес_канала" value="${esc(typed ?? "")}" aria-label="Адрес канала" /></label></div><button type="button" class="${live ? "gl" : "make"}" data-chango>Подключить канал</button>`;
    // Новое право на том же аккаунте: сначала слова, потом кнопка — страница Google пугает словом «удаление».
    const right = id === "youtube" && live && !p.edit ? `<div class="note" style="font-size:15px">Чтобы бот вписывал новое имя чтеца в вышедшие ролики, нужно ещё одно разрешение. Войдите в тот же аккаунт и отметьте все галочки. Google назовёт право «просмотр, изменение и удаление видео»: отдельного права на одно описание у него нет. Бот меняет только имя чтеца и ничего не удаляет. Если Google напишет «приложение не проверено», нажмите «Дополнительные настройки» → «Перейти».</div><button type="button" class="make" data-go>Разрешить менять описания</button>` : "";
    const note = id === "youtube" ? `<div class="note">Отдельной кнопки «Shorts» у YouTube нет: вертикальный ролик до 3 минут он сам показывает в Shorts. У каждого ролика в очереди стоит отметка, а через 15 минут после выхода бот проверяет её на YouTube.</div>`
      : id === "pinterest" && p.trial && p.connected ? '<div class="note">Пробный режим Pinterest: пины видите только вы, пока Pinterest не даст приложению полный доступ.</div>' : id === "telegram" && live ? '<div class="note">Бот выкладывает ролик с названием и текстом. Файл до 50 МБ.</div>' : "";
    if (id === "telegram") return head + note + chan + (p.connected ? `<button type="button" class="gl red" data-off>Отключить</button>` : "");
    if (!p.ready) return head + `<div class="sec">Как подключить</div><ol class="how"><li>Откройте ${KEYS[id][0]}.</li><li>Скопируйте ${KEYS[id][1].length > 1 ? "ключи" : "ключ"} в GitHub → Settings → Secrets под ${KEYS[id][1].length > 1 ? "именами" : "именем"} ${KEYS[id][1].join(" и ")}.</li><li>Скажите Claude в чате проекта: он перезапустит выпуск, и здесь появится «Подключить».</li></ol>`;
    return head + right + note + (p.connected && !p.reauth ? "" : `<div class="note" style="font-size:15px">${HOW[id]}</div>`)
      + `<button type="button" class="${live ? "gl" : "make"}" data-go>${live ? "Войти заново или сменить аккаунт" : `Войти в ${NAMES[id]}`}</button>`
      + (p.connected ? `<button type="button" class="gl red" data-off>Отключить</button>` : "");
  };
  openSheet(NAMES[id], draw, (box) => {
    const put = (body, ok) => run(api(`/accounts/${id}`, { method: "PUT", body }), ok).catch(quiet);
    on(box, "[data-flip]", (b) => { flip(b); put({ on: b.getAttribute("aria-checked") === "true" }); });
    on(box, "[data-go]", (b) => connect(id, b));
    on(box, "[data-off]", async () => {
      if (!(await ask(`Отключить ${NAMES[id]}? Бот забудет доступ, ролики туда выходить не будут. То, что уже вышло, останется.`))) return;
      run(api(`/accounts/${id}`, { method: "DELETE" }), `${NAMES[id]} отключён`).then(() => sheet?.close()).catch(quiet);
    });
    const pr = box.querySelector("[data-privacy]");
    if (pr) pr.onchange = () => { const v = pr.value; pr.blur(); put({ privacy: v }, "Сохранено"); };
    const bd = box.querySelector("[data-board]");
    if (bd) bd.onchange = () => {
      const v = bd.value; bd.blur();
      if (v === "+") { const name = window.prompt("Название новой доски", "Басаир"); return name?.trim() ? void run(api("/boards", { method: "POST", body: { name } }), "Доска создана").then(askBoards).catch(quiet) : sheet?.redraw(); }
      const b = boards?.find((x) => x.id === v);
      if (b) put({ board: b }, `Доска «${b.name}»`);
    };
    const ch = box.querySelector("[data-chan]");
    if (ch) ch.oninput = () => { typed = ch.value; };
    on(box, "[data-chango]", (b) => {
      if (!ch.value.trim()) { ch.focus(); return toast("Впишите адрес канала"); }
      ch.blur(); b.disabled = true; b.textContent = "Проверяю…";
      run(api("/accounts/telegram", { method: "POST", body: { channel: ch.value } }), "Канал подключён").then(() => sheet?.close()).catch(() => sheet?.redraw());
    });
  });
  if (id === "pinterest" && plat(id).connected && !plat(id).reauth) askBoards();
}

// ---------- открытие и обновление ----------
const busy = () => D && (D.renames.some((g) => Object.keys(g.wait).length > (needsRight(g) ? 1 : 0)) || D.queue.some((r) => !r.ready) || D.out.some((r) => r.posts.some((x) => x.status === "queued" || x.status === "uploading")));
let refreshing = false;
async function refresh() {
  if (refreshing || document.hidden || !D) return;
  refreshing = true;
  try { take(await api()); } catch { /* в следующий раз */ }
  refreshing = false;
}
// Вернулись со входа на сайте площадки или из чата — показать, как есть сейчас. Пока ролик собирается или загружается,
// страница спрашивает раз в 10 секунд.
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
setInterval(() => { if (busy()) refresh(); }, 10_000);

async function start() {
  await webReady;
  setPageBack(() => goPage(BACK));
  try {
    D = await api();
    const job = q.get("job");
    if (job) {
      // Кнопка «Все соцсети» под роликом в чате: сразу окно этого ролика.
      const w = D.queue.find((x) => x.jobId === job), o = D.out.find((x) => x.jobId === job);
      const r = D.ready.find((x) => x.jobId === job) ?? (!w && !o && D.removed ? (await api("/ready/hidden")).reels.find((x) => x.jobId === job) : undefined);
      if (w) tab = "queue"; else if (o) tab = "out"; else if (r) tab = "ready";
      paint();
      if (w) openReel(w, "queue"); else if (o) openOut(job); else if (r) openReel(r, "ready"); else toast("Этого ролика уже нет среди последних");
    } else paint();
  } catch (e) {
    if (e.code === "unauthorized" && !tg?.initData) return showLogin();
    root.innerHTML = `<h1>Публикации</h1><p class="empty">${esc(e.message)}</p>`;
  }
}
/** Браузер без Telegram: вход по ссылке из бота, как в «Контент-заводе». */
function showLogin() {
  setPageBack(null);
  root.innerHTML = `<h1>Публикации</h1><p class="lead">Чтобы войти, напишите боту /accounts, нажмите «Ссылка для браузера» и вставьте её сюда. Ссылка действует 10 минут, вход запоминается на 30 дней.</p>`
    + `<div class="grp"><label class="li"><span class="nm" style="flex:none">Ссылка</span><input id="lnk" type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="вставьте ссылку из бота" aria-label="Ссылка из бота" /></label></div>`
    + `<button type="button" id="enter" class="make">Войти</button>`;
  $("enter").onclick = async () => {
    $("enter").disabled = true;
    if (await webLogin($("lnk").value)) return start();
    $("enter").disabled = false; toast("Ссылка не подошла. Возьмите в боте новую: она действует 10 минут.");
  };
}
start();
