// «Контент-завод» (Mi 2026-12-19). Порядок экранов — Mi 2026-12-23: «человек заходит в контент-завод, выбирает тот
// алгоритм, который ему нужен, и запускает его… если разовые ролики, значит нужен раздел разовые ролики, если треды,
// значит треды». Главная: конвейер (на проверке → в очереди → вышло) и алгоритмы; у каждого алгоритма свой раздел,
// у треда — свой путь до выхода. Вид цикла и лента постов — экран «Reels Коран» (/app/quran/?cycle=<id>[&tpl=1],
// quran/factory.js). Работает в Telegram и в браузере компьютера: там вместо initData идёт пропуск, который страница
// получает по ссылке из бота (/zavod; общий для всего приложения, ../webpass.js).
import { initTelegramWindow } from "../tgwindow.js";
import { goPage, setPageBack } from "../backstack.js";
import { authHeader, webLogin, webReady } from "../webpass.js";
import { DAY_TIMES, dayTimes, listTimes, ownTimes, perDay } from "./daytimes.js?v=20261224perday";
import { fillForm, loadForm, readForm, saveForm } from "./draft.js?v=20261224draft";
import { postTexts } from "./posttexts.js?v=20261224name";
import { tafsirBlock, tafsirSum } from "./tafsir.js?v=20261225comment";
import { buildRun, paintRun, reelStep, wireReel } from "./trialreel.js?v=20261226made";
import { openSend, outNames, publicTrials, trialPosts } from "./trialsend.js?v=20261224auto";
import { madeStep, reelsPart } from "./reels.js?v=20261226order";
import { hush, voicePart } from "./voice.js?v=20261225voice";
import { NAMES as PLATFORM } from "../platforms.js?v=20261224trial";

const tg = window.Telegram?.WebApp;
initTelegramWindow(tg);
const $ = (id) => document.getElementById(id);
const root = $("fzp");
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
// Арабские слова внутри русской строки — отдельным островком: иначе кавычки и тире вокруг них переворачиваются.
const AR_RUN = /[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]+(?:\s+[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]+)*/g;
const escAr = (t) => esc(t).replace(AR_RUN, (m) => `<bdi dir="rtl" lang="ar">${m}</bdi>`);
let toastT = 0;
function toast(text) { const t = $("fzToast"); t.textContent = text; t.classList.add("in"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("in"), 3200); }
/** Вопрос перед тем, что не вернуть: своё окошко Telegram, в браузере — его обычное. */
const ask = (text) => new Promise((done) => { if (tg?.showConfirm && tg.initData) tg.showConfirm(text, done); else done(window.confirm(text)); });

const ERR = {
  unauthorized: "Вход не выполнен. Напишите боту /zavod и откройте ссылку из его ответа.", forbidden: "Этот раздел открыт только владельцу бота.",
  bad_settings: "Проверьте настройки: одно из полей заполнено неверно.", too_many: "Тредов уже слишком много. Удалите ненужный.", busy: "Уже готовятся три поста. Подождите, пока они появятся в ленте.",
  series_on: "Ролики этого треда уже одобрены или вышли, тестовый режим был до них. Для пробы создайте новый тред.", done: "Аяты треда закончились.", bad_ayahs: "Таких аятов в суре нет.", too_many_ayahs: "В одном ролике не больше 30 аятов.", bad_request: "Проверьте, что всё заполнено.", not_ready: "Сначала одобрите вид и сохраните настройки.", trial_not_ready: "Пробный ролик ещё не собран.", no_ai: "Не подключён ключ ИИ.", not_found: "Тред не найден.",
};
async function api(path, opts = {}) {
  await webReady;
  const res = await fetch(`/api${path}`, { ...opts, headers: { "Content-Type": "application/json", "X-Telegram-Init-Data": authHeader(), ...(opts.headers || {}) } });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(j.detail || ERR[j.error] || "Не получилось. Попробуйте ещё раз."); e.code = j.error; e.url = j.url; throw e; }
  return j;
}

const STATUS = { draft: ["wait", "Не запущен"], active: ["on", "Идёт"], paused: ["", "На паузе"], done: ["", "Аяты закончились"] };
const plural = (n, a, b, c) => { const m = n % 100, k = n % 10; return m > 10 && m < 20 ? c : k === 1 ? a : k > 1 && k < 5 ? b : c; };
const countsLine = (c) => [c.counts.check ? `на проверке ${c.counts.check}` : "", c.counts.preparing ? `готовится ${c.counts.preparing}` : "", c.counts.wait ? `собирается ${c.counts.wait}` : "", c.counts.failed ? `не получилось ${c.counts.failed}` : "", c.counts.ready ? `смонтировано ${c.counts.ready}` : "", c.counts.out ? `вышло ${c.counts.out}` : ""].filter(Boolean).join(" · ");

let META = null;
const meta = async () => (META ||= await api("/factory/meta"));
let NAMES = [];
const M_NAME = (n) => NAMES[n - 1] || `Сура ${n}`;

// 0 — «Авто» (Mi 2026-12-22): ИИ берёт столько, сколько нужно, чтобы раскрыть смысл.
const TALKS = [[0, "сколько нужно теме"], [30, "30 секунд"], [60, "1 минута"], [90, "1,5 минуты"], [120, "2 минуты"], [180, "3 минуты"]];
const isOnce = (c) => !!c.settings?.once;
const isPick = (c) => !!c.settings?.pick;
/** «Коран по темам» (Mi 2026-12-24): тред чтения, где одна короткая тема — один ролик. У него свой раздел. */
const isTopics = (c) => !isOnce(c) && !isPick(c) && !!c.settings?.read && c.settings.cut === "topics";
const ONCE_LAST = "factoryOnce";
const opt = (list, cur) => list.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(cur) ? " selected" : ""}>${esc(t)}</option>`).join("");
/** Куда ведёт строка треда или ролика: сначала вид, если его ещё нет, потом лента. */
const feedUrl = (c) => `/app/quran/?cycle=${encodeURIComponent(c.id)}${c.hasTemplate ? "" : "&tpl=1"}`;

// ---------- значки (тонкая линия, 24 px) ----------
const svg = (d) => `<span class="ic" aria-hidden="true"><svg viewBox="0 0 24 24">${d}</svg></span>`;
const IC = {
  // Четырёхконечная звезда — наш знак короткой темы (SRC_MARK.qul в quran/themes.js).
  topics: svg('<path d="M12 2.4 15 9l6.6 3-6.6 3-3 6.6L9 15l-6.6-3L9 9z"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/>'),
  threads: svg('<rect x="8" y="3.5" width="11.5" height="14.5" rx="2.5"/><path d="M4.5 7.5v10.5a2.5 2.5 0 0 0 2.5 2.5h8"/>'),
  once: svg('<rect x="6" y="3.5" width="12" height="17" rx="2.5"/><path d="M10.5 9.6v4.8l4-2.4z"/>'),
  library: svg('<path d="M12 6.6C10.4 5.4 8.2 4.9 5 4.9v12.6c3.2 0 5.4.5 7 1.7 1.6-1.2 3.8-1.7 7-1.7V4.9c-3.2 0-5.4.5-7 1.7zM12 6.6v12.6"/>'),
  publish: svg('<path d="M12 15V4.5m0 0L8 8.5m4-4 4 4M5 14v3.5A2.5 2.5 0 0 0 7.5 20h9a2.5 2.5 0 0 0 2.5-2.5V14"/>'),
};

// ---------- данные и переходы ----------
// Экраны раздела меняются без перезагрузки страницы (адрес при этом обновляется: его можно открыть заново и вернуться
// из ленты). Главная и списки рисуются сразу из прошлого ответа, свежий подставляется следом.
let HOME = null, turn = 0, live = false, roadT = 0, lookNow = null;
/** Название треда сохраняется само (`wireWords`): `keepWords` отправляет недописанное, `saving` — последняя такая правка. */
let keepWords = null, saving = Promise.resolve();
async function loadHome() { await saving; HOME = await api("/factory/home"); return HOME; }
/** Экран-список: рисуется из того, что уже есть, и ещё раз, если сервер ответил иначе. */
async function listView(paint) {
  const my = ++turn; live = true;
  const was = HOME ? JSON.stringify(HOME) : "";
  if (HOME) paint(HOME);
  const d = await loadHome();
  if (my === turn && JSON.stringify(d) !== was) paint(d);
}
const two = (n) => String(n).padStart(2, "0");
const dayNo = (ms) => { const d = new Date(ms); return Math.round(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 864e5); };
/** «сегодня в 18:00», «завтра в 12:00», «25 декабря в 12:00» — по часам этого телефона. */
function when(ms) {
  const d = new Date(ms), n = dayNo(ms) - dayNo(Date.now()), t = `${two(d.getHours())}:${two(d.getMinutes())}`;
  return `${n === 0 ? "сегодня" : n === 1 ? "завтра" : d.toLocaleDateString("ru-RU", { day: "numeric", month: "long" })} в ${t}`;
}
/**
 * Когда тред создан (Mi 2026-12-26: «четыре темы появилось, и какую я сейчас создал, фиг его знает»): названия у тредов часто
 * одинаковые, а свежий первые десять минут отмечен золотом.
 */
function born(ms) {
  const min = (Date.now() - ms) / 6e4, days = dayNo(Date.now()) - dayNo(ms);
  if (min < 10) return `<b class="fresh">создан ${min < 1.5 ? "только что" : `${Math.floor(min)} мин. назад`}</b>`;
  const [date, at] = when(ms).split(" в ");
  return `создан ${days === 0 ? `${date} в ${at}` : days === 1 ? `вчера в ${at}` : date}`;
}
const sum = (list, k) => list.reduce((n, c) => n + (c.counts[k] || 0), 0);
/** Сервер отдаёт новые первыми. Треды стоят наоборот: новый появляется снизу, над «Новым тредом» (Mi 2026-12-24). */
function split(cycles) {
  const threads = cycles.filter((c) => !isOnce(c)).reverse();
  return { topics: threads.filter(isTopics), series: threads.filter((c) => !isTopics(c)), onces: cycles.filter((c) => isOnce(c) && !isPick(c)), pick: cycles.find(isPick) || null };
}
// «Назад» у каждого экрана одна: кнопка Telegram (в браузере — наша круглая, backstack.js). Своей в заголовке нет.
/** «Суры 78–114»: диапазон чисел не рвётся на тире. */
const nb = (t) => esc(t).replace(/(\d)–(\d)/g, "$1\u2060–\u2060$2");
const head = (title) => `<h1>${nb(title)}</h1>`;
const bdg = (n) => (n ? `<span class="bdg" aria-label="на проверке ${n}">${n}</span>` : "");
const chev = '<i class="chev"></i>';

// ---------- главная: конвейер и алгоритмы ----------
function showHome() {
  // «Назад» ведёт на главную приложения и в браузере: там теперь всё приложение (Mi 2026-12-21), своя кнопка — backstack.js.
  setPageBack(() => goPage("/app/"));
  return listView(({ cycles, pipe }) => {
    const { topics, series, onces, pick } = split(cycles);
    const check = sum(cycles, "check") + sum(cycles, "failed"), prep = sum(cycles, "preparing") + sum(cycles, "wait");
    const cell = (href, n, label, hot) => `<a class="cell${n ? (hot ? " hot" : "") : " zero"}" href="${href}"><b>${n ?? "—"}</b><span>${label}</span></a>`;
    // Что мешает выходу или когда ближайший ролик: одна строка под конвейером, без пояснений к самим счётчикам.
    const hold = pipe?.hold ? `${pipe.hold} ${plural(pipe.hold, "ролик ждёт", "ролика ждут", "роликов ждут")} вашего «да»` : "";
    const state = !pipe ? "" : !pipe.platforms.length ? '<span class="warn">Площадки не подключены: роликам некуда выходить</span>'
      : !pipe.auto ? (pipe.queued ? '<span class="warn">Расписание выключено: ролики из очереди сами не выходят</span>' : "Расписание выключено")
        : pipe.nextAt ? `Ближайший выход ${when(pipe.nextAt)}` : "";
    // Предупреждение стоит своей строкой: в одной строке с остальным оно рвалось посередине.
    const warn = state.startsWith("<span"), notes = [prep ? `Готовится ${prep} ${plural(prep, "пост", "поста", "постов")}` : "", hold, warn ? "" : state].filter(Boolean);
    const to = !pipe ? "" : pipe.platforms.length ? `${pipe.platforms.map((p) => PLATFORM[p]).join(", ")} · ${pipe.auto ? "по расписанию" : "расписание выключено"}` : "площадки не подключены";
    root.innerHTML = `<h1>Контент-завод</h1>`
      + `<div class="pipe">${cell("?s=check", check, "На проверке", true)}${cell("/app/publish/?from=factory&tab=queue", pipe ? pipe.queued : null, "В очереди", !!pipe?.hold)}${cell("/app/publish/?from=factory&tab=out", pipe ? pipe.out : null, "Вышло")}</div>`
      + (notes.length ? `<div class="note">${notes.join(" · ")}</div>` : "") + (warn ? `<div class="note">${state}</div>` : "")
      // Алгоритмы (слово Mi): что выбрал, то и открылось своим разделом. Справа — сколько постов ждёт проверки.
      + `<div class="sec">Алгоритмы</div><div class="grp">`
      + `<a class="li big" href="?s=topics">${IC.topics}<span class="nm">Коран по темам<small>одна тема — один короткий ролик</small></span>${bdg(topics.reduce((n, c) => n + topicsWait(c, pipe), 0))}${chev}</a>`
      + `<a class="li big" href="?s=threads">${IC.threads}<span class="nm">Треды<small>серии роликов по порядку аятов</small></span>${bdg(sum(series, "check"))}${chev}</a>`
      + `<a class="li big" href="?s=once">${IC.once}<span class="nm">Разовые ролики<small>один ролик на нужные аяты и вопрос</small></span>${bdg(sum(onces, "check"))}${chev}</a>`
      + `<a class="li big" href="?s=library">${IC.library}<span class="nm">Библиотека тафсиров<small>ролик из готового места книги</small></span>${bdg(pick ? pick.counts.check : 0)}${chev}</a></div>`
      + `<div class="sec">Выход</div><div class="grp"><a class="li big" href="/app/publish/?from=factory">${IC.publish}<span class="nm">Публикации${to ? `<small>${esc(to)}</small>` : ""}</span>${chev}</a></div>`;
  });
}

// ---------- «На проверке»: всё, что ждёт владельца, одним списком ----------
function showCheck() {
  setPageBack(() => nav("/app/factory/"));
  return listView(({ cycles }) => {
    const { topics, series, onces, pick } = split(cycles);
    const wait = (c) => c.counts.check + c.counts.failed > 0;
    const row = (c, name) => `<a class="li" href="${feedUrl(c)}"><span class="nm"><span class="one">${escAr(name)}</span><small>${esc(countsLine(c))}</small></span>${bdg(c.counts.check)}${chev}</a>`;
    const part = (title, list, name = (c) => c.name) => (list.length ? `<div class="sec">${title}</div><div class="grp">${list.map((c) => row(c, name(c))).join("")}</div>` : "");
    const html = part("Коран по темам", topics.filter(wait)) + part("Треды", series.filter(wait)) + part("Разовые ролики", onces.filter(wait)) + part("Библиотека тафсиров", pick && wait(pick) ? [pick] : [], () => "Из библиотеки");
    const prep = sum(cycles, "preparing");
    root.innerHTML = head("На проверке")
      + (html || `<p class="empty">Всё проверено.${prep ? ` Готовится ещё ${prep} ${plural(prep, "пост", "поста", "постов")}: они появятся здесь через несколько минут.` : " Новые посты появятся здесь, когда бот их подготовит."}</p>`);
  });
}

// ---------- «Коран по темам» ----------
// Mi 2026-12-24: «начать публикацию Корана по темам… если такого треда ещё нету, то надо сделать». Тред чтения с
// автомонтажом, у которого всё, кроме нужного на запуске, уже выбрано: короткая тема — один ролик, её название стоит в
// кадре и в подписи. Дальше к нему добавятся слои: перевод, тафсир, ролик без чтения.
const TOPICS_NAME = "Коран по темам";
const topicsWait = (c, pipe) => c.counts.check + c.counts.failed + (pipe?.lanes?.[c.id]?.hold || 0) + (c.trial?.step === "ready" ? 1 : 0);
/**
 * «Пробный ролик» (Mi 2026-12-24: «отправить пробный ролик… к примеру, по закрытой ссылке»): тред, который ещё не
 * запущен, собирает один ролик на первую тему. Где он сейчас: отметка шага, слова на странице треда, коротко в списке.
 */
const TRIAL_STEP = {
  new: ["", (why, t, c) => (c.hasTemplate ? "нажмите внизу «Собрать пробный ролик»" : "соберёте, когда выберете вид"), "ещё не собран"],
  build: ["now", () => "собирается: через несколько минут появится здесь и придёт в чат бота", "собирается"],
  failed: ["warn", (why) => (why ? `не собрался. ${why}` : "не собрался, соберите его ещё раз"), "не собрался"],
  ready: ["now", () => "готов: посмотрите его здесь", "готов"],
  sending: ["now", () => "публикуется, ссылки появятся ниже", "публикуется"],
  error: ["warn", () => "не опубликовался, причина ниже", "не опубликовался"],
  out: ["done", (why, t) => `опубликован: ${outNames(t)}`, "опубликован"],
};
/** Что сделать с пробным сейчас: золотая кнопка внизу страницы треда. */
const SEND = { ready: "Отправить пробный", error: "Отправить ещё раз", failed: "Собрать ещё раз" };
/** Строка треда в списке: какие суры и где он сейчас. Названия у тредов могут быть одинаковыми, суры их различают. */
const topicsLine = (c) => {
  const out = `вышло ${c.counts.out} из ${c.topics.total}`;
  return [c.topics.place, !c.hasTemplate ? "вид не выбран" : c.trial ? `пробный ролик ${TRIAL_STEP[c.trial.step][2]}` : { draft: "не запущен", active: `идёт · ${out}`, paused: `на паузе · ${out}`, done: `темы закончились · ${out}` }[c.status]].join(" · ");
};
/** Под ней: тестовый ли это тред (Mi 2026-12-26: «те треды, где тестовый режим, он должен быть помечен») и когда он создан. */
const topicsBorn = (c) => `<small class="born">${c.trial ? '<i class="tag">Тестовый режим</i>' : ""}<span>${born(c.createdAt)}</span></small>`;
async function showTopics() {
  setPageBack(() => nav("/app/factory/"));
  const my = ++turn; live = false;
  const d = HOME || await loadHome();
  if (my !== turn) return;
  // Тредов ещё нет — открывать пустой список незачем: сразу запуск первого.
  if (!split(d.cycles).topics.length) return showNewTopics();
  return listView(({ cycles, pipe }) => {
    root.innerHTML = head("Коран по темам")
      + `<div class="grp">${split(cycles).topics.map((c) => `<a class="li" href="?cycle=${esc(c.id)}"><i class="dot ${c.trial ? "wait" : STATUS[c.status][0]}"></i><span class="nm">${nb(c.name)}<small>${nb(topicsLine(c))}</small>${topicsBorn(c)}</span>${bdg(topicsWait(c, pipe))}${chev}</a>`).join("")}</div>`
      + `<button type="button" class="make" data-nav="?s=topics&new=1">Новый тред</button>`;
  });
}
let TOPICS = null;
/** Короткие темы каждой суры по порядку: [первый аят, название], с правками владельца. */
const loadTopics = async () => (TOPICS ||= (await api("/factory/topics")).surahs);
/** На сколько хватит роликов: днями, месяцами, а целый Коран — годами. */
const howLong = (days) => {
  if (days <= 120) return `${days} ${plural(days, "день", "дня", "дней")}`;
  if (days < 700) { const m = Math.round(days / 30.4); return `${m} ${plural(m, "месяц", "месяца", "месяцев")}`; }
  const y = Math.round(days / 365);
  return `${y} ${plural(y, "год", "года", "лет")}`;
};
const seq = (p) => p.surah * 1000 + p.ayah;
/** Какие аяты тред проходит, от и до, в какую бы сторону он ни шёл. */
const span = ({ start, end, fromEnd }) => (fromEnd ? [(end?.surah ?? 1) * 1000, fromEnd === "topics" ? seq(start) : start.surah * 1000 + 999] : [seq(start), seq(end || { surah: 114, ayah: 6 })]);
/**
 * «С конца» (Mi 2026-12-26: «чтобы можно было суры направлять в обратном порядке, 114 с конца в начало… либо просто по
 * сурам, либо по темам»). Сторону задают сами суры: «Начать» стоит дальше, чем «Закончить», — тред идёт с конца, и под ними
 * появляется выбор, как идти внутри суры. У идущего треда (`locked`) остаются только слова.
 */
const backBox = (by, locked) => `<div id="backBox" hidden>${locked ? "" : `<div class="seg back" role="radiogroup" aria-label="Как идти с конца">${[["surahs", "По сурам"], ["topics", "По темам"]].map(([v, t]) => `<button type="button" role="radio" data-back="${v}">${t}</button>`).join("")}</div>`}`
  + `<div class="note" id="backNote"></div></div><input type="hidden" id="backBy" value="${by || "surahs"}" />`;
/** Идёт ли тред с конца по выбранным сурам: «surahs» — темы внутри суры по порядку, «topics» — тоже с последней, null — вперёд. */
const backOf = () => (Number($("eSurah").value || 114) < Number($("sSurah").value) ? $("backBy").value : null);
function paintBack(by = backOf()) {
  const s = Number($("sSurah").value), e = Number($("eSurah").value), few = Array.from({ length: Math.min(3, s - e + 1) }, (_, i) => s - i);
  $("backBox").hidden = !by;
  if (!by) return;
  for (const b of root.querySelectorAll("[data-back]")) { const on = b.dataset.back === by; b.classList.toggle("on", on); b.setAttribute("aria-checked", String(on)); }
  $("backNote").textContent = `Суры идут с конца: ${few.join(", ")}${s - e > 2 ? "…" : "."} Внутри суры темы ${by === "topics" ? "тоже с конца: сначала последняя" : "по порядку: сначала первая"}.`;
}
const wireBack = (pick) => { for (const b of root.querySelectorAll("[data-back]")) b.onclick = () => { if (b.dataset.back !== $("backBy").value) { $("backBy").value = b.dataset.back; pick(); } }; };
/** Запуск треда: чтец, с какой темы и до какой суры, расписание и «Проверка перед выходом»; потом вид. */
async function showNewTopics() {
  const my = ++turn; live = false;
  setPageBack(() => nav("/app/factory/"));
  const [M, T, home] = await Promise.all([meta(), loadTopics(), HOME ? Promise.resolve(HOME) : loadHome().catch(() => null)]);
  if (my !== turn) return;
  const all = split(home?.cycles || []).topics, pipe = home?.pipe ?? null;
  if (all.length) setPageBack(() => nav("?s=topics"));
  // Тред с пробным роликом ещё не идёт: его темы свободны.
  const threads = all.filter((c) => !c.trial);
  const surahs = M.surahs.map((x) => [x.n, `${x.n}. ${x.name}`]);
  const to = pipe?.platforms.length ? pipe.platforms.map((x) => PLATFORM[x]).join(", ") : "не подключены";
  // С 30-го джуза: темы самые короткие и знакомые, с Ан-Наба Mi и просил начать. Следующий тред — джуз перед начатым.
  const first = Math.min(115, ...threads.map((c) => Math.floor(span(c.settings)[0] / 1000))), till = first > 1 ? first - 1 : 114;
  const from = threads.length && first > 1 ? M.juz.filter(([s]) => s <= till).pop()[0] : 78;
  root.innerHTML = head(all.length ? "Новый тред" : "Коран по темам")
    + `<p class="lead">Одна тема — один короткий ролик. Чтец читает её аяты, название темы стоит в кадре.</p>`
    + modeSeg(true)
    // С названия треда начинается название каждого его ролика (Mi 2026-12-24: «я создаю тред, который называется…»).
    + `<div class="sec">Название треда</div><div class="grp"><label class="li"><input id="nName" type="text" maxlength="60" value="${TOPICS_NAME}" placeholder="${TOPICS_NAME}" autocomplete="off" aria-label="Название треда" style="text-align:left" /></label></div>`
    + `<div class="sec">Темы</div><div class="grp">`
    + `<label class="li"><span class="nm">Начать с суры</span><select id="sSurah">${opt(surahs, from)}</select></label>`
    + `<label class="li wide"><span class="nm">С темы</span><select id="sTopic"></select></label>`
    + `<label class="li"><span class="nm">Закончить на суре</span><select id="eSurah">${opt(surahs, till)}</select></label></div>`
    + backBox()
    + `<div class="note" id="tNote"></div>`
    + reciterRow(M)
    + `<div class="sec">Выход роликов</div><div class="grp">${planRows(M.defaults.times)}`
    + `<a class="li" href="/app/publish/?from=factory"><span class="nm">Площадки</span><span class="val">${esc(to)}</span>${chev}</a>`
    + `${toggle("nCheck", true, "Проверка перед выходом", "ролик выходит только после вашего «да»")}</div>`
    + `<div class="note" id="toNote">${TRIAL_TO}</div>`
    + `<button type="button" id="create" class="make">Дальше: выбрать вид</button>`
    + `<div class="note" id="goNote"></div>${ANEW}`;
  const lastOf = (s, i) => (T[s - 1][i + 1]?.[0] ?? M.surahs[s - 1].ayahs + 1) - 1;
  const place = () => {
    const s = Number($("sSurah").value), e = Number($("eSurah").value), k = Math.max(0, T[s - 1].findIndex(([from]) => from === Number($("sTopic").value))), fromEnd = backOf();
    // С конца по темам от выбранной темы остаются те, что стоят в суре до неё, и тред начинает с её последнего аята.
    let n = fromEnd === "topics" ? k + 1 : T[s - 1].length - k;
    for (let i = Math.min(s, e); i <= Math.max(s, e); i++) if (i !== s) n += T[i - 1].length;
    return { s, k, e, n, fromEnd, start: { surah: s, ayah: fromEnd === "topics" ? lastOf(s, k) : T[s - 1][k][0] }, end: { surah: e, ayah: M.surahs[e - 1].ayahs } };
  };
  // Первой в списке стоит тема, с которой сура начинается в этом порядке. Выбрали другую — сторона её не сбрасывает.
  const fillTopics = () => {
    const s = Number($("sSurah").value), back = backOf() === "topics", sel = $("sTopic"), key = `${s}${back}`, own = sel.dataset.surah === String(s) && sel.selectedIndex > 0 ? sel.value : "";
    if (sel.dataset.key === key) return;
    const list = T[s - 1].map(([from, name], i) => { const till = lastOf(s, i); return [from, `${from}${till > from ? `–${till}` : ""} · ${name}`]; });
    if (back) list.reverse();
    sel.innerHTML = opt(list, own || list[0][0]); sel.dataset.key = key; sel.dataset.surah = s;
  };
  const paint = () => {
    fillTopics(); paintBack();
    const p = place(), many = paintPlan(), days = Math.ceil(p.n / many), trial = isTrial();
    $("toNote").hidden = !trial; $("nCheck").closest(".li").hidden = trial;
    $("runNote").textContent = runWords({ trial, idle: true, check: $("nCheck").checked });
    // Mi 2026-12-26: «дальше выбрать вид, нажимаю, и больше я этого окна не увижу».
    $("goNote").textContent = `${trial ? "После вида откроется страница треда: там подберёте тафсир и нажмёте «Собрать пробный ролик»." : "После вида тред запустится сам, первый ролик соберётся через несколько минут."} Все эти настройки останутся на странице треда, там их можно поменять.`;
    const [lo, hi] = span(p), same = threads.find((c) => c.status !== "done" && span(c.settings)[0] <= hi && lo <= span(c.settings)[1]);
    $("tNote").innerHTML = (trial ? `Пробный ролик выйдет на первую тему: «${esc(T[p.s - 1][p.k][1])}». Всего в треде ${p.n} ${plural(p.n, "тема", "темы", "тем")}.`
        : `${p.n} ${plural(p.n, "тема", "темы", "тем")} — столько же роликов. ${perDay(many)} хватит на ${howLong(days)}.`)
        + (same ? ` <span class="warn">Часть этих тем уже идёт в треде «${esc(same.name)}».</span>` : "");
  };
  fillTopics();
  const keep = remember("topics", fillTopics);
  paint(); keep();
  root.oninput = root.onchange = () => { paint(); keep(); };
  wireMode((v) => { setMode(v); paint(); keep(); });
  wireBack(() => { paint(); keep(); });
  $("create").onclick = async () => {
    const p = place(), bad = planError(); if (bad) return toast(bad);
    const reciter = $("nReciter").value || null;
    const st = { ...M.defaults, ...planOf(), ahead: TOPICS_AHEAD, start: p.start, end: p.e < 114 ? p.end : null, fromEnd: p.fromEnd, reciter, read: true, step: "ruku", stepN: 1, cut: "topics", auto: true, check: $("nCheck").checked, once: null, pick: false, trial: isTrial() };
    const name = $("nName").value.trim() || TOPICS_NAME;
    keepReciter(reciter);
    $("create").disabled = true;
    try { const c = await api("/factory/cycles", { method: "POST", body: JSON.stringify({ name, settings: st }) }); HOME = null; saveForm("topics"); goPage(`/app/quran/?cycle=${encodeURIComponent(c.id)}&tpl=1`); }
    catch (e) { toast(e.message); $("create").disabled = false; }
  };
}
/** На сколько дней вперёд тред держит собранные ролики: ролик чтения собирается за минуты, большой запас ни к чему. */
const TOPICS_AHEAD = 3;

// ---------- треды ----------
/** Два своих чтеца с одним именем различаются числом готовых сур. */
const reciterName = (M, r) => (r.surahs && M.reciters.some((x) => x !== r && x.title === r.title) ? `${r.title} · ${r.surahs} ${plural(r.surahs, "сура", "суры", "сур")}` : r.title);
/** Строка «Кто читает» у нового треда: с последним выбранным чтецом. */
function reciterRow(M) {
  let last = {};
  try { last = JSON.parse(localStorage.getItem(NEW_LAST) || "{}"); } catch { /* закрытое хранилище */ }
  const reciter = M.reciters.some((r) => r.id === last.reciter) ? last.reciter : M.reciters.find((r) => r.id === "ar.alafasy")?.id || M.reciters[0]?.id || "";
  return `<div class="sec">Чтец</div><div class="grp"><label class="li wide"><span class="nm">Кто читает</span><select id="nReciter">${opt(M.reciters.map((r) => [r.id, reciterName(M, r)]), reciter)}</select></label>`
    // Загрузка своего чтеца и его имя — раздел «Чтецы» админки (Mi 2026-12-24: «пропала функция загрузить чтецов»).
    + (M.admin ? `<a class="li" href="/admin/?tab=reciters&back=${encodeURIComponent(location.pathname + location.search)}"><span class="nm">Загрузить чтеца<small>целые суры, имя, обложка</small></span>${chev}</a>` : "") + `</div>`;
}
/** Под формой, когда в ней что-то поменяли. */
const ANEW = '<button type="button" class="gl" id="anew" hidden>Начать заново</button>';
/**
 * Память формы (draft.js): ставит в поля то, что выбрали в прошлый раз, и отдаёт `keep`, который запоминает каждое
 * изменение. `lists` заново наполняет списки, которые зависят от выбранного (темы суры). Всё стандартное — черновика нет.
 */
function remember(id, lists) {
  const fields = () => [...root.querySelectorAll("select, input, textarea")], plain = JSON.stringify(readForm(fields())), was = loadForm(id);
  if (was) { fillForm(fields(), was); if (lists) { lists(); fillForm(fields(), was); } }
  $("anew").onclick = async () => {
    if (!(await ask("Начать заново? Всё, что выбрано в этой форме, сбросится."))) return;
    saveForm(id);
    nav(location.pathname + location.search);
  };
  return () => { const f = readForm(fields()), same = JSON.stringify(f) === plain; $("anew").hidden = same; saveForm(id, same ? null : f); };
}
const keepReciter = (reciter) => { try { localStorage.setItem(NEW_LAST, JSON.stringify({ reciter })); } catch { /* закрытое хранилище */ } };
const TRIAL = "trial", DAILY = "day";
const TRIAL_TO = "Пробный сам никуда не уходит. Когда он соберётся, вы выберете, на какие площадки его отправить.";
/**
 * «Тестовый режим | Каждый день»: как тред собирает ролики. Первым на странице и у нового треда, и у созданного: раньше это
 * был пункт «Пробный ролик» внутри выбора «Роликов в день», и в глаза он не бросался (Mi 2026-12-26: «я пока тестирую и выбирал
 * тестовый режим… а ты мне здесь уже собираешь ряды… где это можно включить?»). Под ним словами, что тред соберёт сам.
 */
const modeSeg = (trial) => `<div class="seg mode" role="radiogroup" aria-label="Как тред собирает ролики">${[[TRIAL, "Тестовый режим"], [DAILY, "Каждый день"]].map(([v, t]) => `<button type="button" role="radio" data-run="${v}">${t}</button>`).join("")}</div>`
  + `<div class="note" id="runNote"></div><input type="hidden" id="runMode" value="${trial ? TRIAL : DAILY}" />`;
const setMode = (v) => { $("runMode").value = v; };
const wireMode = (pick) => { for (const b of root.querySelectorAll("[data-run]")) b.onclick = () => { if (b.dataset.run !== $("runMode").value) pick(b.dataset.run); }; };
/** Слова под переключателем: что тред сделает сам и чего не сделает. */
const runWords = ({ trial, built, idle, paused, check }) => (trial ? built ? "Один пробный ролик собран, больше тред ничего не собирает. Сам ролик никуда не уходит."
  : "Соберётся один пробный ролик, на первую тему. Больше тред ничего не собирает, а сам ролик никуда не уходит."
  : paused ? "Тред на паузе и ничего не собирает. «Продолжить» — и он снова собирает ролики по порядку тем."
    : `${idle ? "После запуска тред" : "Тред"} сам собирает ролики по порядку тем, про запас. ${check ? "Выйдет только то, чему вы скажете «да»." : "Выходят они тоже сами, без вашего «да»."}`);
/**
 * Строки расписания: сколько роликов в день (Mi 2026-12-24: «там надо сделать выбор») и время каждого. Поменяли число —
 * `paintPlan` ставит времена сам, а то, что владелец поставил своими руками, оставляет. `planOf` их читает. В тестовом
 * режиме этих строк нет (Mi 2026-12-24: «время убирается, площадки остаются»), выбранное в них остаётся до запуска.
 */
const planRows = (times) => `<label class="li wide"><span class="nm">Роликов в день</span><select id="perDay" data-was="${times.length}">${opt(DAY_TIMES.map((_, i) => [i + 1, i + 1]), times.length)}</select></label>`
  + DAY_TIMES.map((_, i) => `<label class="li"><span class="nm"></span><input data-slot="${i}" type="time" value="${esc(times[i] || "")}" /></label>`).join("");
/** Времена, которые стоят в форме; стёртое время — снова наше. */
const slotsOf = (n) => { const v = [...root.querySelectorAll("[data-slot]")].slice(0, n).map((x) => x.value); return v.every(Boolean) ? v : dayTimes(n, v.filter(Boolean)); };
const isTrial = () => $("runMode")?.value === TRIAL;
const planN = () => Number($("perDay").value);
/** Показывает столько времён, сколько роликов в день, и отдаёт это число; у пробного ролика времён нет — 0. */
function paintPlan() {
  const sel = $("perDay"), n = planN(), shown = isTrial() ? 0 : n, was = Number(sel.dataset.was), slots = [...root.querySelectorAll("[data-slot]")];
  if (n !== was) {
    dayTimes(n, ownTimes(slotsOf(was))).forEach((t, i) => { slots[i].value = t; });
    sel.dataset.was = n;
  }
  sel.closest(".li").hidden = !shown;
  slots.forEach((x, i) => { const li = x.closest(".li"); li.hidden = i >= shown; li.firstChild.textContent = n > 1 ? `${i + 1}-й ролик` : "Время выхода"; });
  for (const b of root.querySelectorAll("[data-run]")) { const on = (b.dataset.run === TRIAL) === !shown; b.classList.toggle("on", on); b.setAttribute("aria-checked", String(on)); }
  return shown;
}
/** «1 ролик в день, в 12:00», «2 ролика в день: 12:00 и 20:00». */
const planLine = (times) => `${times.length} ${plural(times.length, "ролик", "ролика", "роликов")} в день${times.length > 1 ? ":" : ", в"} ${listTimes(times)}`;
const planError = (trial = isTrial()) => { const t = trial ? [] : slotsOf(planN()); return new Set(t).size < t.length ? "Два ролика стоят на одно время. Поменяйте одно из них" : ""; };
function showThreads() {
  setPageBack(() => nav("/app/factory/"));
  return listView(({ cycles }) => {
    const { series } = split(cycles);
    root.innerHTML = head("Треды")
      + (series.length ? `<div class="grp">${series.map((c) => `<a class="li" href="?cycle=${esc(c.id)}"><i class="dot ${STATUS[c.status][0]}"></i><span class="nm">${esc(c.name)}<small>${esc([STATUS[c.status][1], countsLine(c)].filter(Boolean).join(" · "))}</small></span>${bdg(c.counts.check)}${chev}</a>`).join("")}</div>`
        : `<p class="empty">Тредов пока нет. Тред — серия роликов по порядку аятов: бот сам готовит посты про запас, а готовые ролики выходят по расписанию.</p>`)
      + `<button type="button" class="make" data-nav="?s=threads&new=1">Новый тред</button>`;
  });
}
/** Как резать чтение (Mi 2026-12-23: «по руку, по темам или другим вариантом из имеющихся разбивок»). */
// «По темам» (Mi 2026-12-24: «начать публикацию Корана по темам») — короткие темы внутри руку, одна тема = один ролик;
// у такого треда свой раздел «Коран по темам», поэтому в форме «Новый тред» этой нарезки нет.
const CUTS = [["topics", "По темам"], ["ruku", "По руку"], ["themes", "По большим отрывкам"], ["1", "По 1 аяту"], ["2", "По 2 аята"], ["3", "По 3 аята"], ["5", "По 5 аятов"], ["10", "По 10 аятов"]];
const cutVal = (s) => (s.cut === "ayahs" ? String(s.stepN) : s.cut || "ruku");
const WHOLE_CUTS = ["ruku", "themes", "topics"];
const cutOf = (v) => (WHOLE_CUTS.includes(v) ? { cut: v } : { cut: "ayahs", stepN: Number(v) });
const READ_NAME = "Чтение Корана";
const toggle = (id, on, title, sub) => `<label class="li"><span class="nm">${title}${sub ? `<small>${sub}</small>` : ""}</span><input id="${id}" type="checkbox" class="sw"${on ? " checked" : ""} /></label>`;
/**
 * Новый тред по шагам, которые назвал Mi (2026-12-23): чтец → с чего начать → как резать → вид → расписание и куда →
 * как выходят (с проверкой) → запуск. Всё, кроме вида, задаётся здесь одной страницей; вид выбирается следом на экране
 * «Reels Коран», и после «Одобрить» тред запускается сам.
 */
async function showNewThread() {
  const my = ++turn; live = false;
  setPageBack(() => nav("?s=threads"));
  const [M, home] = await Promise.all([meta(), HOME ? Promise.resolve(HOME) : loadHome().catch(() => null)]);
  if (my !== turn) return;
  const d = M.defaults, surahs = M.surahs.map((x) => [x.n, `${x.n}. ${x.name}`]);
  const pipe = home?.pipe ?? null;
  const to = pipe?.platforms.length ? pipe.platforms.map((x) => PLATFORM[x]).join(", ") : "не подключены";
  root.innerHTML = head("Новый тред")
    + `<div class="grp" role="radiogroup" id="kinds">`
    + `<button type="button" class="li" role="radio" aria-checked="true" data-read="1"><span class="nm">Только чтение<small>чтец читает Коран по порядку</small></span><i class="tick"></i></button>`
    + `<button type="button" class="li" role="radio" aria-checked="false" data-read="0"><span class="nm">Чтение и разъяснение<small>после аятов диктор читает разъяснение из тафсиров</small></span><i class="tick"></i></button></div>`
    + reciterRow(M)
    + `<div class="sec">Аяты</div><div class="grp">`
    + `<label class="li"><span class="nm">Джуз целиком</span><select id="juz">${opt([["", "не выбран"], ...M.juz.map((_, i) => [i + 1, `Джуз ${i + 1}`])], "")}</select></label>`
    + `<label class="li"><span class="nm">Начать с суры</span><select id="sSurah">${opt(surahs, 1)}</select></label>`
    + `<label class="li"><span class="nm">С аята</span><input id="sAyah" type="number" inputmode="numeric" min="1" max="286" value="1" /></label>`
    + `<label class="li"><span class="nm">Закончить на суре</span><select id="eSurah">${opt([["", "до конца Корана"], ...surahs], "")}</select></label>`
    + `<label class="li"><span class="nm">На аяте</span><input id="eAyah" type="number" inputmode="numeric" min="1" max="286" value="" placeholder="конец" /></label>`
    + `<label class="li"><span class="nm">Нарезка</span><select id="nCut">${opt(CUTS.filter(([v]) => v !== "topics"), "ruku")}</select><select id="nStep" style="display:none">${opt(STEPS, d.step === "ayahs" ? String(d.stepN) : d.step)}</select></label></div>`
    + `<div class="note" id="cutNote"></div>`
    + `<div class="sec">Расписание</div><div class="grp">${planRows(d.times)}`
    + `<label class="li"><span class="nm">Запас, дней</span><input id="ahead" type="number" inputmode="numeric" min="1" max="30" value="3" /></label>`
    + `<a class="li" href="/app/publish/?from=factory"><span class="nm">Площадки</span><span class="val">${esc(to)}</span>${chev}</a></div>`
    + `<div id="autoPart"><div class="sec">Выход</div><div class="grp">`
    + toggle("nAuto", true, "Автомонтаж", "тред сам собирает ролики и ставит их в очередь")
    + toggle("nCheck", true, "Проверка перед выходом", "ролик выходит только после вашего «да»") + `</div></div>`
    + `<div class="sec">Название</div><div class="grp"><label class="li"><input id="newName" type="text" maxlength="60" placeholder="${READ_NAME}" autocomplete="off" aria-label="Название треда" style="text-align:left" /></label></div>`
    + `<button type="button" id="create" class="make">Дальше: выбрать вид</button>`
    + `<div class="note">После вида тред запустится сам.</div><input type="hidden" id="nRead" value="1" />${ANEW}`;
  let read = true;
  const paint = () => {
    read = $("nRead").value === "1";
    for (const x of $("kinds").children) x.setAttribute("aria-checked", String(x.dataset.read === $("nRead").value));
    paintPlan();
    $("eAyah").disabled = !$("eSurah").value;
    $("nCut").style.display = read ? "" : "none"; $("nStep").style.display = read ? "none" : "";
    $("autoPart").style.display = read ? "" : "none";
    $("nCheck").closest(".li").style.display = $("nAuto").checked ? "" : "none";
    const cut = $("nCut").value;
    $("cutNote").textContent = !read ? "Руку — смысловой отрывок суры. «По темам»: ИИ делит руку на темы, на каждую тему свой ролик до 3 минут."
      : cut === "ruku" ? "Руку — смысловой отрывок суры. Короткая сура идёт одним роликом целиком."
        : cut === "themes" ? "Большие отрывки по тафсиру аз-Зухайли. Короткая сура идёт одним роликом целиком." : "";
    const j = Number($("juz").value), sS = Number($("sSurah").value);
    $("newName").placeholder = read ? `${READ_NAME}: ${j ? `джуз ${j}` : `с суры ${M.surahs[sS - 1].name}`}` : "Джуз Амма";
  };
  wireAyahs(M, false);
  const keep = remember("thread");
  paint(); keep();
  root.oninput = root.onchange = () => { paint(); keep(); };
  $("kinds").onclick = (e) => {
    const b = e.target.closest("[data-read]"); if (!b) return;
    $("nRead").value = b.dataset.read;
    paint(); keep();
  };
  $("create").onclick = async () => {
    const name = $("newName").value.trim() || (read ? $("newName").placeholder : "");
    if (!name) { $("newName").focus(); return toast("Напишите название треда"); }
    const st = { ...d, ...ayahsOf(M), ...planOf(), reciter: $("nReciter").value || null, read, once: null, pick: false };
    if (read) Object.assign(st, cutOf($("nCut").value), { step: "ruku", auto: $("nAuto").checked, check: $("nCheck").checked });
    else { const v = $("nStep").value; Object.assign(st, { step: v === "ruku" || v === "themes" ? v : "ayahs", stepN: v === "ruku" || v === "themes" ? 1 : Number(v), auto: false }); }
    const bad = ayahsError(M, st) || planError(); if (bad) return toast(bad);
    keepReciter(st.reciter);
    $("create").disabled = true;
    try { const c = await api("/factory/cycles", { method: "POST", body: JSON.stringify({ name, settings: st }) }); HOME = null; saveForm("thread"); goPage(`/app/quran/?cycle=${encodeURIComponent(c.id)}&tpl=1`); }
    catch (e) { toast(e.message); $("create").disabled = false; }
  };
}
const NEW_LAST = "factoryNew";
/** Строки «Аяты» (новый тред и настройки треда): джуз ставит начало и конец, пустая сура конца гасит её аят. */
function wireAyahs(M, started) {
  $("eSurah").onchange = () => { if (!$("eSurah").value) $("eAyah").value = ""; };
  $("juz").onchange = () => {
    const j = Number($("juz").value); if (!j) return;
    const e = juzEnd(M, j);
    if (!started) { $("sSurah").value = M.juz[j - 1][0]; $("sAyah").value = M.juz[j - 1][1]; }
    $("eSurah").value = e.surah; $("eAyah").value = e.ayah;
  };
}
function ayahsOf(M) {
  const eS = Number($("eSurah").value);
  return { start: { surah: Number($("sSurah").value), ayah: Number($("sAyah").value) || 1 }, end: eS ? { surah: eS, ayah: Number($("eAyah").value) || M.surahs[eS - 1].ayahs } : null };
}
function ayahsError(M, st) {
  if (st.start.ayah > M.surahs[st.start.surah - 1].ayahs) return `В суре ${M.surahs[st.start.surah - 1].name} только ${M.surahs[st.start.surah - 1].ayahs} аятов`;
  if (st.end && st.end.ayah > M.surahs[st.end.surah - 1].ayahs) return `В суре ${M.surahs[st.end.surah - 1].name} только ${M.surahs[st.end.surah - 1].ayahs} аятов`;
  if (st.fromEnd) return st.end && st.end.surah > st.start.surah ? `Тред идёт с конца: последней может быть сура с номером не больше ${st.start.surah}` : "";
  if (st.end && (st.end.surah < st.start.surah || (st.end.surah === st.start.surah && st.end.ayah < st.start.ayah))) return "Конец треда стоит раньше начала";
  return "";
}
/** Расписание: время выхода — часы этого телефона, в «Публикациях» ролики стоят по нему же (Mi 2026-12-22). */
const planOf = () => ({
  times: slotsOf(planN()).sort(),
  tz: -new Date().getTimezoneOffset(), ahead: Number($("ahead")?.value) || 7,
});

// ---------- разовые ролики ----------
/** Состояние разового ролика одним словом и важность для порядка в списке (сначала то, что ждёт владельца). */
function onceState(c) {
  const k = c.counts;
  if (!c.hasTemplate) return ["выберите вид", "hot", 0];
  if (k.failed) return ["не получилось", "bad", 0];
  if (k.check) return ["на проверке", "hot", 0];
  if (k.preparing) return ["готовится", "", 1];
  if (k.ready) return ["смонтирован", "", 2];
  if (k.out) return ["вышел", "", 3];
  return ["открыть", "", 2];
}
function showOnceList() {
  setPageBack(() => nav("/app/factory/"));
  return listView(({ cycles }) => {
    const { onces } = split(cycles);
    // Имя ролика — «Сура аяты · вопрос»: место стоит строкой, вопрос под ним.
    const row = (c) => {
      const i = c.name.indexOf(" · "), top = i > 0 ? c.name.slice(0, i) : c.name, ask = i > 0 ? c.name.slice(i + 3) : "";
      const [t, cls] = onceState(c);
      return `<a class="li" href="${feedUrl(c)}"><span class="nm"><span class="one">${escAr(top)}</span>${ask ? `<small class="one">${escAr(ask)}</small>` : ""}</span><span class="st ${cls}">${t}</span>${chev}</a>`;
    };
    const list = onces.map((c, i) => [c, onceState(c)[2], i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).slice(0, 40).map(([c]) => c);
    root.innerHTML = head("Разовые ролики")
      + (list.length ? `<div class="grp">${list.map(row).join("")}</div>`
        : `<p class="empty">Разовых роликов пока нет. Вы называете аяты и вопрос, бот находит ответ в тафсирах и пишет разъяснение.</p>`)
      + `<button type="button" class="make" data-nav="?s=once&new=1">Новый ролик</button>`;
  });
}
/** Список «Оформление»: треды и прошлые разовые ролики отдельными группами, в конце — выбрать новое. */
const likeOpts = (series, onces, cur) => {
  const grp = (label, list) => (list.length ? `<optgroup label="${esc(label)}">${opt(list.map((c) => [c.id, c.name]), cur)}</optgroup>` : "");
  return grp("Как в треде", series) + grp("Как в разовом ролике", onces) + opt([["", "Новое — выбрать дальше"]], cur);
};
/** «Разовый ролик» (Mi 2026-12-20): сура, аяты, что разъяснить и на сколько минут. */
async function showOnceNew() {
  const my = ++turn; live = false;
  setPageBack(() => nav("?s=once"));
  const [{ cycles }, M] = await Promise.all([HOME ? Promise.resolve(HOME) : loadHome(), meta()]);
  if (my !== turn) return;
  const { series, onces } = split(cycles);
  // Вид для разового ролика: сначала у тредов, потом у прошлых разовых роликов.
  const looks = [...series, ...onces].filter((c) => c.hasTemplate);
  let last = {};
  try { last = JSON.parse(localStorage.getItem(ONCE_LAST) || "{}"); } catch { /* закрытое хранилище */ }
  const surahs = M.surahs.map((x) => [x.n, `${x.n}. ${x.name}`]);
  root.innerHTML = head("Новый ролик")
    + `<div class="grp">`
    + `<label class="li"><span class="nm">Сура</span><select id="oSurah">${opt(surahs, last.surah || 73)}</select></label>`
    + `<div class="li"><span class="nm">Аяты</span><span class="rng">с <input id="oFrom" type="number" inputmode="numeric" min="1" max="286" value="${last.from || 1}" aria-label="С аята" /> по <input id="oTo" type="number" inputmode="numeric" min="1" max="286" value="${last.to || 5}" aria-label="По аят" /></span></div></div>`
    + `<div class="sec">Что разъяснить</div>`
    + `<textarea id="oAsk" maxlength="600" placeholder="Например: что значит قَوْلًا ثَقِيلًا, почему Коран назван тяжёлым словом"></textarea>`
    + `<div class="grp" style="margin-top:12px"><label class="li"><span class="nm">Длина разъяснения</span><select id="oTalk">${opt(TALKS, last.len ?? 0)}</select></label>`
    // Mi 2026-12-20: «Вид — как «Джуз 30…»» было непонятно. Строка берёт у выбранного треда или ролика его оформление
    // (шрифт, фон, чтец) и книги тафсира; подпись под названием говорит это прямо, в списке — только имя, по группам.
    + (looks.length ? `<label class="li"><span class="nm">Оформление<small>шрифт, фон, чтец и книги берутся оттуда</small></span><select id="oLike">${likeOpts(series.filter((c) => c.hasTemplate), onces.filter((c) => c.hasTemplate), looks.some((c) => c.id === last.like) ? last.like : looks[0].id)}</select></label>` : "")
    + `</div><button type="button" id="oMake" class="make">Сделать ролик</button>`
    + `<div class="note">Аяты встанут в предпросмотр, ИИ найдёт в тафсирах ответ и напишет разъяснение. Длину потом можно поменять в ленте.</div>${ANEW}`;
  const fitAyahs = () => {
    const max = M.surahs[Number($("oSurah").value) - 1].ayahs;
    for (const el of [$("oFrom"), $("oTo")]) { el.max = max; if (Number(el.value) > max) el.value = max; }
  };
  $("oSurah").onchange = () => { $("oFrom").value = 1; $("oTo").value = Math.min(5, M.surahs[Number($("oSurah").value) - 1].ayahs); fitAyahs(); };
  fitAyahs();
  const keep = remember("once");
  fitAyahs(); keep();
  root.oninput = root.onchange = keep;
  $("oMake").onclick = async () => {
    const surah = Number($("oSurah").value), from = Number($("oFrom").value) || 1, to = Number($("oTo").value) || from;
    const max = M.surahs[surah - 1].ayahs, question = $("oAsk").value.trim();
    if (from > max || to > max) return toast(`В суре ${M.surahs[surah - 1].name} только ${max} аятов`);
    if (to < from) return toast("Последний аят стоит раньше первого");
    if (to - from + 1 > 30) return toast("В одном ролике не больше 30 аятов");
    if (!question) { $("oAsk").focus(); return toast("Напишите, что разъяснить"); }
    const like = $("oLike") ? $("oLike").value : "";
    const talk = Number($("oTalk").value);
    try { localStorage.setItem(ONCE_LAST, JSON.stringify({ surah, len: talk, like })); } catch { /* закрытое хранилище */ }
    $("oMake").disabled = true; $("oMake").textContent = "Создаю…";
    try {
      const c = await api("/factory/once", { method: "POST", body: JSON.stringify({ surah, from, to, question, talk, like: like || null }) });
      HOME = null; saveForm("once"); goPage(feedUrl(c));
    } catch (e) { toast(e.message); $("oMake").disabled = false; $("oMake").textContent = "Сделать ролик"; }
  };
}
/** Страница одного разового ролика (сюда возвращает «назад» из ленты): что спросили, вид, удалить. */
function showOnce(c) {
  setPageBack(() => nav("?s=once"));
  const o = c.settings.once, s = c.settings;
  const talk = TALKS.find(([v]) => v === o.talk)?.[1] || `${o.talk} с`;
  root.innerHTML = head("Разовый ролик")
    + `<div class="grp">`
    + `<a class="li gold" href="${feedUrl(c)}"><span class="nm">${c.hasTemplate ? "Открыть ролик" : "Выбрать вид"}<small>${esc(countsLine(c) || (c.hasTemplate ? "предпросмотр, текст, озвучка и монтаж" : "после вида ролик начнёт готовиться"))}</small></span>${chev}</a>`
    + (c.hasTemplate ? `<a class="li" href="/app/quran/?cycle=${esc(c.id)}&tpl=1"><span class="nm">Вид ролика</span>${chev}</a>` : "")
    + `</div><div class="sec">Что спросили</div><div class="grp">`
    + `<div class="li"><span class="nm">Аяты</span><span class="val">${esc(`${M_NAME(s.start.surah)} ${s.start.ayah}${s.end && s.end.ayah > s.start.ayah ? `–${s.end.ayah}` : ""}`)}</span></div>`
    + `<div class="li"><span class="nm">Разъяснить<small>${escAr(o.question)}</small></span></div>`
    + `<div class="li"><span class="nm">Длина разъяснения<small>в ленте можно сделать длиннее или короче</small></span><span class="val">${esc(talk)}</span></div></div>`
    + `<div class="sec"></div><div class="grp"><button type="button" class="li red" id="del"><span class="nm">Удалить ролик</span></button></div>`;
  wireDelete(c, () => "Удалить этот разовый ролик? Вернуть будет нельзя.", "?s=once");
}

// ---------- библиотека тафсиров ----------
/** Раздел «Библиотека тафсиров»: найти место, лента постов из отправленных мест и их общий вид (Mi 2026-12-22). */
function showLibrary() {
  setPageBack(() => nav("/app/factory/"));
  return listView(({ cycles }) => {
    const c = split(cycles).pick;
    root.innerHTML = head("Библиотека тафсиров")
      + `<div class="grp"><a class="li gold" href="/app/library/?from=factory"><span class="nm">Найти место в книгах<small>по суре, аяту или теме; кнопка «В ролик» кладёт место в ленту</small></span>${chev}</a></div>`
      + (c ? `<div class="sec">Ролики из библиотеки</div><div class="grp">`
        + `<a class="li" href="${feedUrl(c)}"><span class="nm">${c.hasTemplate ? "Лента постов" : "Выбрать вид"}<small>${esc(countsLine(c) || "постов на проверке нет")}</small></span>${bdg(c.counts.check)}${chev}</a>`
        + (c.hasTemplate ? `<a class="li" href="/app/quran/?cycle=${esc(c.id)}&tpl=1"><span class="nm">Вид роликов<small>один на всю ленту</small></span>${chev}</a>` : "") + `</div>`
        + `<div class="note">Каждый пост — одно место книги: его аяты читает чтец, текст стоит слово в слово. ИИ здесь ничего не пишет.</div>`
    + `<div class="sec"></div><div class="grp"><button type="button" class="li red" id="del"><span class="nm">Удалить ленту</span></button></div>` : "");
    if (c) wireDelete(c, () => "Удалить ленту «Из библиотеки» со всеми постами на проверке? Сами места останутся в библиотеке.", "?s=library");
  });
}
function wireDelete(c, text, back) {
  $("del").onclick = async () => {
    if (!(await ask(text()))) return;
    // Удалённому треду недописанное название уже ни к чему.
    keepWords = null;
    try { await api(`/factory/cycles/${c.id}`, { method: "DELETE" }); HOME = null; saveForm(`cycle.${c.id}`); nav(back); } catch (e) { toast(e.message); }
  };
}

// ---------- тред: путь до выхода и настройки ----------
const STEPS = [["themes", "Руку по темам (ИИ делит)"], ["ruku", "Руку целиком"], ["1", "По 1 аяту"], ["2", "По 2 аята"], ["3", "По 3 аята"], ["5", "По 5 аятов"], ["10", "По 10 аятов"]];
/** Книги, где учёные сами выписывают пользу из аятов (Mi 2026-12-22): отдельным блоком, в «не больше восьми» не входят. */
const LESSON = "lesson";
const GROUPS = [[LESSON, "Причины ниспослания и польза: читаются вместе с выбранными ниже"], ["classic", "Классические тафсиры"], ["logic", "Смысл и логика аятов"], ["more", "Ещё классические тафсиры"], ["lang", "Язык и грамматика"], ["ru", "На русском"]];
/** Последний аят джуза j (1…30): аят перед началом следующего. */
function juzEnd(M, j) {
  const next = M.juz[j];
  if (!next) return { surah: 114, ayah: M.surahs[113].ayahs };
  return next[1] > 1 ? { surah: next[0], ayah: next[1] - 1 } : { surah: next[0] - 1, ayah: M.surahs[next[0] - 2].ayahs };
}
/**
 * Путь треда (Mi 2026-12-23: «сделать один тред, довести его до финала… чтобы ты мне подсказал, с чего начать»): пять
 * шагов от вида до выхода в соцсети. У каждого видно, сделан он, ждёт владельца или мешает выходу, и куда нажать.
 */
const stepHead = (mk, title, sub) => `<i class="mk ${mk}"></i><span class="nm">${title}<small>${sub}</small></span>`;
const step = (mk, title, sub, href, pill = "") => `<${href ? `a href="${href}"` : "div"} class="rs">${stepHead(mk, title, sub)}${pill || (href ? chev : "")}</${href ? "a" : "div"}>`;
/** Первый шаг любого треда: вид, общий на все его ролики, и кто читает. */
function lookStep(c, M) {
  const reciter = M?.reciters.find((r) => r.id === c.reciter)?.title || "";
  return step(c.hasTemplate ? "done" : "now", "Чтец и вид", c.hasTemplate ? esc([reciter, "шрифт, фон, подписи"].filter(Boolean).join(" · ")) : `выберите готовый вид и нажмите «${c.trial ? "Сохранить настройки" : "Одобрить"}»`, `/app/quran/?cycle=${esc(c.id)}&tpl=1`);
}
/**
 * Путь до запуска: вид, один пробный ролик и запуск с расписанием, которое стоит ниже (`data-plan`: слова меняются
 * вместе с ним). Собранный ролик открывается тут же, под своей строкой (Mi 2026-12-24; `trialreel.js`), его ссылки на
 * площадках — сразу под путём (`trialsend.js`), а кнопки «Отправить пробный» и «Запустить тред» — у нижнего края страницы.
 */
function trialRoad(c, M, V) {
  const t = c.trial, [mk, text] = TRIAL_STEP[t.step], words = esc(text(t.error, t, c));
  // Вид, чтец или кадры поменяли после сборки (Mi 2026-12-24: «внутри сохранённые, но в дальнейшем показываются старые»).
  const old = !!t.reel?.old && t.step !== "sending", was = '<span class="warn">собран до смены вида</span>';
  const now = !old || t.step === "error" ? words : t.step === "out" ? `${words} · ${was}` : was;
  return `<div class="road">${lookStep(c, M)}${V?.steps(c) ?? ""}${buildRun}`
    + (t.reel ? reelStep(esc(t.reel.job), stepHead(old && t.step === "ready" ? "warn" : mk, "Пробный ролик", now), old) : step(mk, "Пробный ролик", words))
    + step(t.step === "out" ? "now" : "", "Запуск", `<span data-plan>${planLine(c.settings.times)}</span>`)
    + `</div>`;
}
/** `V` — «Перевод голосом» и «Тафсир голосом» треда, где они есть (`voice.js`): шаги между видом и роликом. */
function roadHtml(c, pipe, M, V) {
  if (c.trial) return trialRoad(c, M, V);
  const k = c.counts, fresh = c.status === "draft", read = !!c.settings.read;
  const lane = pipe?.lanes?.[c.id] || { queued: 0, hold: 0, nextAt: null };
  const times = listTimes(c.settings.times);
  // `making`: ролик уже в очереди, но ещё собирается; среди собранных его не считаем, в списке он с кружком.
  const todo = k.check + k.failed, made = k.ready + k.out - (k.making ?? 0);
  const posts = fresh ? ["", "появятся после запуска"]
    : todo ? ["now", `${todo} ${plural(todo, "ждёт", "ждут", "ждут")} вас${k.preparing ? ` · готовится ${k.preparing}` : ""}`]
      : k.preparing ? ["", `бот готовит ${k.preparing} ${plural(k.preparing, "пост", "поста", "постов")}`]
        : c.status === "paused" ? ["warn", "тред на паузе: новые посты не готовятся"]
          : c.next ? [k.ready + k.out ? "done" : "", "всё проверено, следующие посты бот подготовит сам"] : ["done", "все аяты треда разобраны"];
  // «Автомонтаж» (Mi 2026-12-23): тред чтения собирает ролики сам; здесь видно, идёт ли сборка и что ей мешает.
  const auto = !c.auto ? null
    : fresh ? ["", "тред сам соберёт ролики после запуска"]
      : !c.autoReady ? ["warn", "откройте вид и одобрите его ещё раз: без этого тред не соберёт ролик"]
        : c.autoError ? ["warn", esc(c.autoError)]
          : c.status === "paused" ? ["warn", "тред на паузе: ролики не собираются"]
            : todo ? ["now", `${todo} ${plural(todo, "пост ждёт", "поста ждут", "постов ждут")} вас в ленте`]
              : k.wait || k.preparing || k.making ? ["now", `собирает ролики по одному${made ? ` · собрано ${made}` : ""}`]
              : [made ? "done" : "", made ? `собрано ${made}` : "тред сам собирает ролики"];
  // Шаг открывает то, о чём говорит: посты, которые ждут вас, — ленту, собранные ролики — их список на месте (reels.js). Ни
  // того, ни другого нет — открывать нечего: пустая лента показала бы чужие аяты (Mi 2026-12-26).
  const [mk, words] = auto ?? posts, title = auto ? "Автомонтаж" : read ? "Монтаж" : "Проверка, озвучка, монтаж", feed = `/app/quran/?cycle=${esc(c.id)}`;
  const build = fresh ? step(mk, title, words) : auto && !c.autoReady ? step(mk, title, words, `${feed}&tpl=1`)
    : k.ready + k.out && (auto || !todo) ? madeStep(stepHead(mk, title, words)) : step(mk, title, words, todo || (!auto && k.preparing) ? feed : "");
  const queue = lane.hold ? ["now", `${lane.hold} ${plural(lane.hold, "ждёт", "ждут", "ждут")} вашего «да»${lane.queued > lane.hold ? ` · одобрено ${lane.queued - lane.hold}` : ""}`]
    : lane.queued ? ["done", `${lane.queued} ${plural(lane.queued, "ролик", "ролика", "роликов")}${lane.nextAt ? ` · ближайший ${when(lane.nextAt)}` : ""}`] : [k.out ? "done" : "", c.auto && c.settings.check ? "здесь вы смотрите ролик и говорите «да»" : "сюда встают смонтированные ролики"];
  const out = !pipe ? ["", `каждый день в ${times}`]
    : !pipe.platforms.length ? ["warn", "площадки не подключены"]
      : !pipe.auto ? ["warn", "расписание выключено: ролики сами не выходят"]
        : ["done", `сам, каждый день в ${esc(times)} · ${pipe.platforms.map((p) => PLATFORM[p]).join(", ")}${k.out ? ` · вышло ${k.out}` : ""}`];
  return `<div class="road">${lookStep(c, M)}${V?.steps(c) ?? ""}`
    + step(fresh ? (c.hasTemplate ? "now" : "") : "done", "Настройки", fresh ? "проверьте ниже и запустите тред" : `${STATUS[c.status][1].toLowerCase()}${c.topics?.next[0]?.name ? ` · дальше тема «${esc(c.topics.next[0].name)}»` : c.next ? ` · следующий пост с аята ${esc(c.next)}` : ""}`, "",
      c.status === "active" ? `<button type="button" class="pill" id="pauseTop">Пауза</button>` : c.status === "paused" ? `<button type="button" class="pill gold" id="resumeTop">Продолжить</button>` : "")
    + build
    + step(queue[0], c.auto && c.settings.check ? "Проверка перед выходом" : "Очередь", queue[1], fresh ? "" : "/app/publish/?from=factory&tab=queue")
    + step(out[0], "Выход в соцсети", out[1], pipe ? "/app/publish/?from=factory" : "")
    + `</div>`;
}
/** Новое на пути: меняются только шаги, где другие слова. Раскрытый ролик остаётся на странице и играет дальше, линию ведёт `paintRun`. */
function paintRoad(road, html) {
  const t = document.createElement("template"); t.innerHTML = html;
  const fresh = t.content.firstElementChild, now = [...road.children], next = [...fresh.children];
  if (next.length !== now.length) return road.replaceWith(fresh);
  next.forEach((el, i) => {
    const was = now[i];
    if (el.matches(".run")) return;
    // Раскрытый шаг голоса и список роликов остаются раскрытыми, меняются только слова шага.
    if ((el.dataset.voice && was.dataset.voice) || (el.dataset.made && was.dataset.made)) { if (was.children[0].innerHTML !== el.children[0].innerHTML) was.children[0].innerHTML = el.children[0].innerHTML; return; }
    if (!el.dataset.reel || el.dataset.reel !== was.dataset.reel) { if (el.outerHTML !== was.outerHTML) was.replaceWith(el); return; }
    was.children[0].innerHTML = el.children[0].innerHTML;
    was.children[1].hidden = el.children[1].hidden;
    Object.assign(was.dataset, el.dataset);
  });
}
/**
 * Ближайшие темы треда «Коран по темам» по названиям: что соберётся следом. Текущей среди них нет (Mi 2026-12-24: «сейчас
 * текущая тема подписана как следующие»): она стоит мелко под словом «Темы» и видна, даже когда группа свёрнута.
 */
const topicsNext = (c) => (c.topics.next.length ? `<div class="sub">${c.topics.now ? "Следующие темы" : "Первые темы"}</div>`
  + c.topics.next.map((t) => `<div class="li"><span class="nm">${esc(t.name)}<small>${esc(`${M_NAME(t.surah)} ${t.from}${t.to > t.from ? `–${t.to}` : ""}`)}</small></span></div>`).join("")
  + `<div class="sub">Откуда и докуда</div>` : "");
const topicNow = (c) => (c.topics.now ? `<small class="one">текущая: <b>${esc(c.topics.now)}</b></small>` : "");
/** Сворачиваемая группа настроек: заголовок с коротким итогом справа, под ним строки. */
const fold = (id, title, body, open, hide) => `<div class="grp fold${open ? " open" : ""}" data-fold="${id}"${hide ? " hidden" : ""}><button type="button" class="li fold-h" aria-expanded="${open ? "true" : "false"}"><span class="nm">${title}</span><span class="val" id="sum-${id}"></span><i class="chev"></i></button><div class="fold-b"${open ? "" : " inert"}><div class="fold-in">${body}</div></div></div>`;

const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 12.5 10 17l8.5-9.5"/></svg>';
/**
 * Название и описание треда сохраняются сами по себе, отдельно от настроек (Mi 2026-12-24: «нету кнопки „Сохранить“… делаешь
 * шаг назад, то не меняется название», «пиктограмму внутри поля поставить»): галочкой в поле, клавишей «Готово», при выходе
 * из поля и при уходе со страницы. `renamed` — название уже у бота.
 */
function wireWords(c, renamed) {
  const box = $("name"), ok = $("nameOk"), about = $("about"), one = (t) => t.replace(/\s+/g, " ").trim();
  /** Что набрано и ещё не у бота; пустое название не сохраняется. */
  const typed = () => ({ ...(one(box.value) && one(box.value) !== c.name ? { name: one(box.value) } : {}), ...(about.value.trim() !== c.about ? { about: about.value.trim() } : {}) });
  const show = () => { ok.disabled = !typed().name; };
  const save = (init) => {
    const d = typed(), was = { name: c.name, about: c.about }, put = () => api(`/factory/cycles/${c.id}`, { method: "PUT", body: JSON.stringify(d), ...init });
    if (!Object.keys(d).length) return saving;
    // Заголовок и список меняются сразу, а не после ответа: «Назад» показывает уже новое название.
    const set = (x) => { for (const t of [c, HOME?.cycles.find((y) => y.id === c.id)]) if (t) Object.assign(t, x); if (box.isConnected) { root.querySelector("h1").innerHTML = nb(c.name); show(); } };
    set(d);
    // Страницу закрывают: очереди запросов уже не дождаться.
    return saving = (init ? put() : saving.then(put)).then(() => { toast(d.name ? "Название сохранено" : "Описание сохранено"); if (d.name) renamed(); }, (e) => { set(was); toast(e.code ? e.message : "Не сохранилось: нет связи. Попробуйте ещё раз."); });
  };
  box.oninput = show;
  box.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); box.blur(); } };
  box.onblur = () => { if (!one(box.value)) { box.value = c.name; show(); } save(); };
  about.onblur = () => save();
  ok.onclick = () => save();
  keepWords = save;
}

async function showCycle(id) {
  const my = ++turn; live = false;
  setPageBack(() => nav("?s=threads"));
  keepWords?.(); keepWords = null; hush();
  await saving;
  const [M, c, home] = await Promise.all([meta(), api(`/factory/cycles/${id}`), HOME ? Promise.resolve(HOME) : loadHome().catch(() => null)]);
  if (my !== turn) return;
  NAMES = M.surahs.map((x) => x.name);
  if (isPick(c)) return nav("?s=library");
  if (isOnce(c)) return showOnce(c);
  // «Коран по темам»: тот же путь и те же настройки, только вместо нарезки и книг — темы.
  const topics = isTopics(c), list = topics ? "?s=topics" : "?s=threads";
  setPageBack(() => nav(list));
  const s = c.settings, fresh = c.status === "draft";
  // Пробный ролик: тред собирает его до запуска, поэтому страница та же, что у незапущенного. `made`: вид уже одобрен, и
  // пробный хотя бы раз собирали: внизу стоят «Отправить пробный» и «Запустить тред».
  const trial = !!c.trial, idle = fresh || trial, made = trial && !fresh;
  const surahs = M.surahs.map((x) => [x.n, `${x.n}. ${x.name}`]);
  const stepVal = s.step === "ayahs" ? String(s.stepN) : s.step;
  const books = new Set(c.books);
  const started = !trial && c.counts.check + c.counts.preparing + c.counts.failed + c.counts.ready + c.counts.out + c.counts.skipped > 0;
  /** Сторона, в которую идёт «Коран по темам», и аят, с которого в ней начинается сура. Когда ролики уже есть, она не меняется. */
  const way = () => (!topics ? null : started ? s.fromEnd : backOf());
  const topOf = (surah, by) => (by === "topics" ? M.surahs[surah - 1].ayahs : 1);
  // «Перевод голосом» и «Тафсир голосом» (Mi 2026-12-25): есть у копии с переводом, у треда с одним чтением путь прежний.
  let last = c, pipeNow = home?.pipe ?? null;
  const voice = s.voice ? voicePart(id, { api, toast, head: stepHead, changed: (c2) => update(c2, pipeNow), repaint: () => { if (my === turn) repaint(); } }) : null;
  /** Собранные ролики под шагом «Автомонтаж» или «Монтаж» (Mi 2026-12-26). */
  const reels = reelsPart(id, { api, when, leave, info: () => ({ todo: last.counts.check + last.counts.failed, auto: Boolean(pipeNow?.auto) }) });
  let road = roadHtml(c, pipeNow, M, voice), posts = trialPosts(c.trial);
  const checkRow = toggle("check", s.check !== false, "Проверка перед выходом", "ролик выходит только после вашего «да»");
  const aheadRow = `<label class="li"><span class="nm">Запас, дней</span><input id="ahead" type="number" inputmode="numeric" min="1" max="30" value="${s.ahead}" /></label>`;
  // «Коран по темам» собирает ролики всегда сам: вместо «Автомонтажа» у него переключатель режима.
  const autoRow = `<label class="li"${topics ? " hidden" : ""}><span class="nm">Автомонтаж<small>тред сам собирает ролики и ставит их в очередь</small></span><input id="auto" type="checkbox" class="sw"${s.auto ? " checked" : ""} /></label>`;
  root.innerHTML = head(c.name)
    // Какой это из тредов с тем же названием и в каком он режиме, видно сразу (Mi 2026-12-26). Под путём — те же строки, что
    // были в форме нового треда, раскрытыми: «больше я этого окна не увижу».
    + (topics ? `<p class="lead">${nb(c.topics.place)} · ${born(c.createdAt)}</p>${modeSeg(trial)}` : "")
    + road + `<div id="trialOut">${posts}</div>`
    + (topics ? `<div id="planBox"><div class="sec">Выход роликов</div><div class="grp">${planRows(s.times)}${aheadRow}${autoRow}${checkRow}</div><div class="note" id="planNote"></div></div>` : "")
    + `<div class="sec">Настройки</div>`
    + fold("name", topics ? "Название треда" : "Название и описание",
      `<div class="li"><label class="nm" for="name" style="flex:none">Название</label><input id="name" type="text" maxlength="60" value="${esc(c.name)}" autocomplete="off" enterkeyhint="done" /><button type="button" id="nameOk" class="ok" aria-label="Сохранить название" disabled>${CHECK}</button></div>`
      + `<div class="note">Описание для себя: о чём тред.${topics ? "" : " По нему ИИ пишет наказ."}</div><textarea id="about" maxlength="600" placeholder="Например: разбор трудных слов последнего джуза, что о них сказали муфассиры">${esc(c.about)}</textarea>`)
    // Как ролики называются в соцсетях (Mi 2026-12-24): пока на странице есть пробный, это стоит прямо под ним.
    + (topics ? fold("post", "Название и описание роликов", '<div id="postSlot"></div>', false, true) + fold("tafsir", "Тафсир", "") : "")
    // «Чтение по руку» (Mi 2026-12-20): ролик — только чтение Корана по руку, короткая сура одним роликом.
    + fold("kind", "Что в роликах",
      `<label class="li"><span class="nm">Ролик</span><select id="kind">${opt([["tafsir", "Чтение и разъяснение"], ["read", "Только чтение"]], s.read ? "read" : "tafsir")}</select></label>`
      + `<div class="note" id="kindAbout"></div>`
      + `<div id="tfPart"><div class="sub">Что берём из тафсиров</div>`
      + `<label class="li"><span class="nm">Что искать</span><select id="mode">${opt(M.modes.map((m) => [m.id, m.title]), s.mode)}</select></label>`
      + `<label class="li"><span class="nm">Уровень зрителя</span><select id="level">${opt(M.levels.map((l) => [l.id, l.title]), s.level)}</select></label>`
      + `<label class="li"><span class="nm">Слов на разбор из аята</span><select id="words">${opt([[0, "как решит ИИ"], [1, "1 самое трудное"], [2, "2"], [3, "3"]], s.words)}</select></label>`
      + `<label class="li"><span class="nm">Длина текста, знаков</span><input id="maxChars" type="number" inputmode="numeric" min="300" max="6000" step="100" value="${s.maxChars}" /></label>`
      + `<div class="note" id="modeAbout"></div>`
      // Mi 2026-12-20: направление цикла — какие темы брать из книг (как «Темы» на странице тафсира). К одним и тем же
      // аятам можно завести несколько циклов: у каждого свои темы и свой наказ.
      + `<div class="sub">Темы</div><div class="chips" id="tags"></div><div class="note">Какие места брать из книг. «Все» — любые темы режима. К одним аятам можно завести несколько тредов: у каждого свои темы и свой наказ.</div>`
      + `<div class="sub">Наказ для ИИ</div><textarea id="prompt" class="tall" maxlength="4000" placeholder="Что выбирать в этом треде и что не брать. Можно оставить пустым или нажать «Написать за меня».">${esc(s.prompt)}</textarea>`
      + `<button type="button" id="draft" class="gl"${M.ai ? "" : " disabled"}>Написать за меня</button></div>`, false, topics)
    + fold("ayahs", topics ? `Темы<span id="topicNow">${topicNow(c)}</span>` : "Аяты",
      (topics ? `<div id="topicsNext">${topicsNext(c)}</div>` : "")
      + `<label class="li"${topics ? " hidden" : ""}><span class="nm">Джуз целиком</span><select id="juz">${opt([["", "не выбран"], ...M.juz.map((_, i) => [i + 1, `Джуз ${i + 1}`])], "")}</select></label>`
      + `<label class="li"><span class="nm">Начать с суры</span><select id="sSurah"${started ? " disabled" : ""}>${opt(surahs, s.start.surah)}</select></label>`
      + `<label class="li"${topics && s.start.ayah === topOf(s.start.surah, s.fromEnd) ? " hidden" : ""}><span class="nm">С аята</span><input id="sAyah" type="number" inputmode="numeric" min="1" max="286" value="${s.start.ayah}"${started ? " disabled" : ""} /></label>`
      + `<label class="li"><span class="nm">Закончить на суре</span><select id="eSurah">${opt([...(started && s.fromEnd ? [] : [["", "до конца Корана"]]), ...surahs], s.end ? s.end.surah : s.fromEnd ? 1 : "")}</select></label>`
      + `<label class="li"${topics ? " hidden" : ""}><span class="nm">На аяте</span><input id="eAyah" type="number" inputmode="numeric" min="1" max="286" value="${s.end ? s.end.ayah : ""}" placeholder="конец" /></label>`
      + (topics ? backBox(s.fromEnd, started) : "")
      + `<label class="li" id="stepRow"><span class="nm">Шаг</span><select id="step">${opt(STEPS, stepVal)}</select></label>`
      + `<label class="li" id="cutRow"><span class="nm">Нарезка</span><select id="cut">${opt(CUTS, cutVal(s))}</select></label>`
      + `<div class="note" id="stepNote">${started ? "Начало треда уже не меняется: первый пост создан. " : ""}Руку — смысловой отрывок суры. «По темам»: ИИ сначала делит руку на темы (например, Ан-Наба 1–30 на три), и на каждую тему выходит свой рилс до 3 минут; в тафсирах ищется главная мысль темы и почему так сказано.</div>`
      + (started ? `<div class="note" id="readNote">Начало треда уже не меняется: первый пост создан.</div>` : ""), fresh)
    + `<div id="booksPart">` + fold("books", "Книги",
      GROUPS.map(([g, t]) => { const list = M.books.filter((b) => b.group === g); return list.length ? `<div${g === LESSON ? ` id="lessonPart"` : ""}><div class="sub">${t}</div>${list.map((b) => `<label class="li"><span class="nm">${esc(b.title)}<small class="book">${esc(b.line || b.book)}</small>${b.fame ? `<small class="fame">${esc(b.fame)}</small>` : ""}</span><input type="checkbox" ${g === LESSON ? `data-lesson="${esc(b.id)}"${(s.lessonBooks || []).includes(b.id) ? " checked" : ""}` : `data-book="${esc(b.id)}"${books.has(b.id) ? " checked" : ""}`} /></label>`).join("")}</div>` : ""; }).join("")
      + `<div class="note">Чем больше книг, тем дольше и дороже готовится каждый пост. Обычно хватает трёх или четырёх.</div>`
      // Mi 2026-12-22: «чтобы этот перевод не терять и не тратить дальше токены».
      + `<label class="li"><span class="nm">Сначала из библиотеки<small>если книгу к этим аятам уже читали и нужное в ней есть, ИИ не читает и не переводит её снова</small></span><input id="lib" type="checkbox"${s.lib === false ? "" : " checked"} /></label>`) + `</div>`
    // «Название треда, темы, расписание… где-то вот между этих настроек поставить автоподбор фото» (Mi 2026-12-24): та же
    // настройка, что «Подбор кадров по смыслу» в «Фоне» вида. Включили один раз — каждый ролик подбирает кадры сам.
    + (topics && M.stock ? `<div class="grp">${toggle("meaning", c.meaning, "Автоподбор фото")}</div>` : "")
    + (topics ? "" : fold("plan", "Расписание", `${planRows(s.times)}${aheadRow}<div id="autoPart">${autoRow}${checkRow}</div><div class="note" id="planNote"></div>`, idle))
    // Нужное изредка лежит свёрнутым (Mi 2026-12-26: «собрать ролик заново, удалить… а нахрена мне это надо»).
    + fold("etc", "Ещё", (made ? `<button type="button" class="li" id="again"><span class="nm">Собрать пробный ещё раз<small>первая тема с нынешним видом и чтецом</small></span></button>` : "")
      + (idle ? "" : `<button type="button" class="li" id="more"><span class="nm">${topics ? "Собрать ещё один ролик сейчас" : "Подготовить ещё один пост сейчас"}</span></button>`
        + (c.auto
          ? `<button type="button" class="li" id="restart"><span class="nm">Собрать ролики заново<small>те, что ждут вашего «да» или ещё не собраны, выйдут с нынешним видом и чтецом</small></span></button>`
          : `<button type="button" class="li" id="restart"><span class="nm">Пересобрать посты заново<small>посты на проверке удалятся, и тред подготовит их снова по нынешним настройкам</small></span></button>`))
      // «Его копируешь… и на основании его делаешь уже с переводом» (Mi 2026-12-25).
      + (topics ? `<button type="button" class="li" id="copy"><span class="nm">${voice ? "Сделать копию" : "Сделать копию с переводом"}<small>${voice ? "те же вид, чтец, голос и настройки" : "те же вид, чтец и настройки, перевод читает диктор"}; этот тред не изменится</small></span></button>` : "")
      + `<button type="button" class="li red" id="del"><span class="nm">Удалить тред</span></button>`)
    // Главное действие всегда на виду, у нижнего края (Mi 2026-12-24: «самой кнопки „Отправить“ или „Запустить“ нету»): у
    // незапущенного треда стоит всё время, у идущего появляется, когда поменяли настройки. Золотая справа, как в Telegram.
    + `<div class="savebar${idle ? " show" : ""}" id="savebar"><div><button type="button" id="save" class="make"></button><button type="button" id="send" class="make" hidden></button></div></div>`;
  root.classList.toggle("barred", idle);

  const picked = () => [...root.querySelectorAll("[data-book]")].filter((b) => b.checked).map((b) => b.dataset.book);
  const paint = () => {
    const lv = M.levels.find((l) => l.id === $("level").value), mode = M.modes.find((m) => m.id === $("mode").value);
    $("modeAbout").textContent = [mode?.about, lv ? `Зритель: ${lv.title.toLowerCase()}, ${lv.about}` : ""].filter(Boolean).join(". ");
    $("lessonPart").style.display = mode?.tags.some((t) => t.id === LESSON) ? "" : "none";
    const many = paintPlan(), tryOut = isTrial();
    if (topics) paintBack(way());
    $("eAyah").disabled = !$("eSurah").value;
    const read = $("kind").value === "read";
    // У пробного ролика нет ни времени выхода, ни запаса, и собирает его всегда сам тред.
    const stock = many * (Number($("ahead").value) || 7);
    $("planNote").textContent = `${topics ? `Готовыми держим ${stock} ${plural(stock, "ролик", "ролика", "роликов")}` : "Бот держит готовыми ролики на столько дней вперёд"}. Ролик выходит в это время по часам вашего телефона, если в «Публикациях» включено расписание.`;
    if (topics) {
      $("planBox").hidden = tryOut;
      $("runNote").textContent = runWords({ trial: tryOut, built: Boolean(last.trial?.reel), idle, paused: last.status === "paused", check: $("check").checked });
      // Собирать заново нечего — и строки нет.
      const k = last.counts, held = pipeNow?.lanes?.[id]?.hold || 0;
      if ($("restart")) $("restart").hidden = !(held + k.wait + k.preparing + k.failed + (k.making ?? 0));
    }
    // Пробный готов — сначала отправить его; отправлен — запускать тред. Пока есть первое, второе тихое.
    // Выбрали «Каждый день» — дело за запуском.
    const next = made && tryOut && SEND[c.trial.step];
    $("send").hidden = !next; $("send").textContent = next || "";
    $("save").textContent = tryOut && !made ? "Собрать пробный ролик" : idle ? "Запустить тред" : "Сохранить настройки";
    $("save").classList.toggle("quiet", Boolean(next) || (made && tryOut && c.trial.step === "build"));
    if (made) $("again").hidden = c.trial.step === "failed";
    const plan = root.querySelector("[data-plan]");
    if (plan) plan.textContent = planLine(slotsOf(planN()).sort());
    for (const elId of ["tfPart", "booksPart", "stepRow", "stepNote"]) $(elId).style.display = read ? "none" : "";
    if (!topics) $("autoPart").style.display = read ? "" : "none";
    $("cutRow").style.display = read && !topics ? "" : "none";
    $("check").closest(".li").style.display = $("auto").checked ? "" : "none";
    if ($("readNote")) $("readNote").style.display = read ? "" : "none";
    $("kindAbout").textContent = read
      ? ($("auto").checked ? "Чтец читает Коран по порядку, без разъяснения. Тред собирает ролики сам."
        : "Чтец читает Коран по порядку, без разъяснения. Если ролик выходит совсем коротким (меньше 45 секунд), диктор добавляет около 30 секунд общего смысла аятов из тафсиров.")
      : "Чтец читает аяты, потом диктор читает разъяснение из тафсиров.";
    // Итог каждой группы справа в её заголовке: что выбрано, видно и в свёрнутом виде.
    const eS = Number($("eSurah").value), n = picked().length;
    $("sum-name").textContent = "";
    $("sum-kind").textContent = read ? "Только чтение" : mode?.title || "";
    $("sum-ayahs").textContent = trial ? `${c.topics.total} ${plural(c.topics.total, "тема", "темы", "тем")}` : topics ? `вышло ${c.counts.out} из ${c.topics?.total ?? 0}` : `${M_NAME(Number($("sSurah").value))} ${$("sAyah").value || 1} – ${eS ? `${M_NAME(eS)} ${$("eAyah").value || M.surahs[eS - 1].ayahs}` : "конец Корана"}`;
    $("sum-books").textContent = `${n} ${plural(n, "книга", "книги", "книг")}`;
    if (topics) $("sum-tafsir").textContent = tafsirSum(c.tafsir);
    if (!topics) $("sum-plan").textContent = `${many > 2 ? `${many} в день` : listTimes(planOf().times)} · запас ${$("ahead").value || 7} дн.${read && $("auto").checked ? " · автомонтаж" : ""}`;
  };
  let tags = new Set(s.tags || []);
  const paintTags = () => {
    const list = M.modes.find((m) => m.id === $("mode").value)?.tags || [];
    for (const t of [...tags]) if (!list.some((x) => x.id === t)) tags.delete(t);
    $("tags").innerHTML = `<button type="button" class="chip${tags.size ? "" : " on"}" data-tag="">Все</button>` + list.map((t) => `<button type="button" class="chip${tags.has(t.id) ? " on" : ""}" data-tag="${esc(t.id)}">${esc(t.title)}</button>`).join("");
  };
  let booksTouched = s.books.length > 0;
  const collect = (trialOn = isTrial()) => {
    const read = $("kind").value === "read";
    const step = read ? "ruku" : $("step").value;
    return {
      ...s, ...ayahsOf(M), fromEnd: way(), ...planOf(), ...(read ? cutOf($("cut").value) : {}), auto: read && (trialOn || $("auto").checked), check: $("check").checked,
      mode: $("mode").value, tags: [...tags], prompt: $("prompt").value.trim(), level: $("level").value, words: Number($("words").value), maxChars: Number($("maxChars").value) || 1500,
      ...(read && !WHOLE_CUTS.includes($("cut").value) ? { step: "ruku" } : { step: step === "ruku" || step === "themes" ? step : "ayahs", stepN: step === "ruku" || step === "themes" ? 1 : Number(step) }),
      books: booksTouched ? picked() : [], lessonBooks: [...root.querySelectorAll("[data-lesson]")].filter((b) => b.checked).map((b) => b.dataset.lesson),
      once: null, read, lib: $("lib").checked, trial: trialOn,
    };
  };
  // «Сохранить» видна, только когда что-то поменяли: сравниваем с тем, что пришло с сервера.
  const snap = () => JSON.stringify(collect());
  let was = "";
  // Настройки незапущенного треда уходят к боту вместе с запуском, а до него их помнит это устройство, как форму нового
  // треда (draft.js): «Назад» их не сбрасывает.
  const own = `cycle.${id}`, fields = () => [...root.querySelectorAll('[data-fold="ayahs"] select, [data-fold="ayahs"] input, #planBox select, #planBox input')], plain = JSON.stringify(readForm(fields()));
  const kept = idle && topics && loadForm(own);
  if (kept) fillForm(fields(), kept); else saveForm(own);
  const dirty = () => {
    if (idle) { if (topics) { const f = readForm(fields()); saveForm(own, JSON.stringify(f) === plain ? null : f); } return; }
    const d = snap() !== was; $("savebar").classList.toggle("show", d); root.classList.toggle("barred", d);
  };
  paint(); paintTags(); was = snap();
  // Незапущенному треду режим задаёт кнопка внизу. Идущий в тестовый режим переходит сразу, после вопроса.
  if (topics) wireMode((v) => {
    if (idle) { setMode(v); paint(); dirty(); } else if (!c.canTrial) toast(ERR.series_on); else commit(true);
  });
  root.oninput = () => { paint(); dirty(); };
  root.onchange = () => { paint(); dirty(); };
  // Тексты роликов — один блок на страницу: он стоит под роликом или в настройках и запрашивается, когда его открыли.
  let texts = null, tafsir = null;
  const post = () => (texts ||= postTexts(id, { api, toast, ask }));
  const placePost = () => {
    const f = root.querySelector('[data-fold="post"]');
    if (!f) return;
    const reel = root.querySelector(".rsx[data-reel]");
    if (!reel && f.classList.contains("open")) $("postSlot").append(post().el);
    // Пробный собрался, пока здесь правили: блок стоит на месте, под ролик он переходит, когда ролик откроют.
    f.hidden = !!reel && !$("postSlot").firstChild;
  };
  for (const f of root.querySelectorAll(".fold")) f.querySelector(".fold-h").onclick = () => {
    const open = f.classList.toggle("open");
    f.querySelector(".fold-h").setAttribute("aria-expanded", String(open));
    f.querySelector(".fold-b").toggleAttribute("inert", !open);
    if (f.dataset.fold === "post") placePost();
    if (f.dataset.fold === "tafsir" && !tafsir) f.querySelector(".fold-in").append((tafsir = tafsirBlock(id, { api, toast, ask, changed: (t) => { c.tafsir = t; paint(); texts?.renamed(); voice?.refresh(); } })).el);
  };
  $("tags").onclick = (e) => {
    const b = e.target.closest("[data-tag]"); if (!b) return;
    const t = b.dataset.tag;
    if (!t) tags.clear(); else if (tags.has(t)) tags.delete(t); else tags.add(t);
    paintTags(); dirty();
  };
  let modeWas = $("mode").value;
  $("mode").onchange = () => {
    paintTags();
    // Книги не трогали или отмечены ровно книги прежнего режима: показываем книги нового режима.
    const defs = (mid) => M.modes.find((m) => m.id === mid)?.defaults || [];
    const ticked = picked();
    const asWas = ticked.length === defs(modeWas).length && ticked.every((b) => defs(modeWas).includes(b));
    if (!booksTouched || asWas) { const d = new Set(defs($("mode").value)); root.querySelectorAll("[data-book]").forEach((b) => { b.checked = d.has(b.dataset.book); }); }
    modeWas = $("mode").value;
  };
  root.querySelectorAll("[data-book]").forEach((b) => { b.onchange = () => { booksTouched = true; }; });
  wireAyahs(M, started);
  // У тем своих полей «с аята» и «на аяте» нет: другая сура — с её первой темы, конец — вся сура.
  if (topics) {
    let side = way();
    // Другая сторона или другая сура — снова с её начала в этом порядке.
    const top = (anew) => { const by = way(); if (anew || (by === "topics") !== (side === "topics")) $("sAyah").value = topOf(Number($("sSurah").value), by); side = by; };
    $("sSurah").onchange = () => top(true);
    $("eSurah").onchange = () => { $("eAyah").value = ""; if (!started) top(); };
    wireBack(() => { top(); paint(); dirty(); });
  }
  $("draft").onclick = async () => {
    const b = $("draft"); b.disabled = true; b.textContent = "Пишу наказ…";
    try {
      const r = await api(`/factory/cycles/${id}/prompt`, { method: "POST", body: JSON.stringify({ name: $("name").value, about: $("about").value, mode: $("mode").value, level: $("level").value, tags: [...tags] }) });
      $("prompt").value = r.prompt; dirty(); toast("Наказ написан. Поправьте его под себя и сохраните");
    } catch (e) { toast(e.message); }
    b.disabled = false; b.textContent = "Написать за меня";
  };
  // «Автоподбор фото» сохраняется сразу, как выключатели в «Настройках» телефона. Пока запрос в пути, ответ, взятый раньше
  // него, переключатель назад не возвращает.
  const auto = $("meaning"); let sending = 0;
  if (auto) auto.onchange = async () => {
    const on = auto.checked; sending++;
    try {
      update(await api(`/factory/cycles/${id}/meaning`, { method: "PUT", body: JSON.stringify({ on }) }), HOME?.pipe ?? null);
      toast(on ? "Каждый ролик сам подберёт фото под свои аяты" : "Автоподбор выключен: фото берутся из «Фона»");
    } catch (e) { if (sending === 1) auto.checked = !on; toast(e.message); }
    sending--;
  };
  /**
   * Настройки уходят к боту: `on` — тред собирает пробный ролик, иначе идёт сериями по расписанию. `sure` — пробный собран
   * до смены вида, и «Собрать заново» нажали прямо под этими словами: ещё раз не спрашиваем.
   */
  const commit = async (on, sure = false) => {
    const st = collect(on);
    if (!st.read && booksTouched && !st.books.length) return toast("Отметьте хотя бы одну книгу");
    if (st.books.length > 8) return toast("Не больше восьми книг");
    const bad = ayahsError(M, st) || planError(on); if (bad) return toast(bad);
    // Пробный ещё стоит там, где его видят люди: серия начнётся с той же темы, и роликов на неё станет два.
    const still = made && !on ? publicTrials(c.trial) : [];
    if (made && !on && !(await ask(`Запустить тред? ${planLine(st.times)}. ${st.check ? "Каждый ролик ждёт вашего «да» в «Публикациях»." : "Ролики выходят сами, без вашего «да»."}${voice?.launch() ?? ""}${still.length ? ` Пробный ещё стоит в ${still.join(" и ")}: серия начнётся с той же темы.` : ""}`))) return;
    if (made && on && c.trial.reel && !sure && !(await ask("Собрать пробный ролик ещё раз? На этой странице новый встанет вместо нынешнего."))) return;
    if (st.trial && !idle && !(await ask("Включить тестовый режим? Тред соберёт один пробный ролик и остановится. Ролики, которые ждут вашего «да» или ещё собираются, уйдут из очереди. Понравится пробный — запустите тред снова, он пойдёт с первой темы."))) return;
    if (!c.hasTemplate && fresh) toast(`Настройки сохранены. Теперь выберите вид${st.trial ? ", потом соберёте пробный ролик" : ": тред запустится после этого"}`);
    lock(true);
    try {
      await saving;
      const r = await api(`/factory/cycles/${id}`, { method: "PUT", body: JSON.stringify({ settings: st }) });
      // Пробный уже собирали: с сохранёнными настройками он собирается заново.
      if (st.trial && made) await api(`/factory/cycles/${id}/restart`, { method: "POST", body: "{}" });
      if (st.trial && r.status === "active") toast("Собираю пробный ролик. Через несколько минут он появится здесь и придёт в чат бота");
      else if (trial && r.status === "active") toast("Тред запущен. Первый ролик соберётся через несколько минут");
      else if (fresh && r.status === "active") toast("Тред запущен. Первые посты появятся в ленте через несколько минут"); else if (c.hasTemplate || !fresh) toast("Сохранено");
      saveForm(own);
      HOME = null; await showCycle(id); window.scrollTo(0, 0);
    } catch (e) { toast(e.message); lock(false); }
  };
  const lock = (on) => { for (const x of ["save", "send", "again"]) if ($(x)) $(x).disabled = on; };
  /** «Опубликовать» в шторке и «Повторить» у площадки. */
  const publish = async (to) => {
    try {
      // Название, описание и тафсир, которые только что набрали, уходят вместе с роликом.
      await Promise.all([saving, texts?.save(), tafsir?.save()]);
      update(await api(`/factory/cycles/${id}/trial/send`, { method: "POST", body: JSON.stringify({ to }) }), HOME?.pipe ?? null);
      toast("Публикую. Ссылки появятся здесь и придут в чат бота");
      return true;
    } catch (e) { toast(e.message); return false; }
  };
  /** «Отправить пробный»: сначала выбор площадок (`trialsend.js`), сам ролик никуда не уходит. */
  const choose = () => openSend({ trial: () => c.trial, publish, rebuild: () => commit(true, true), connect: (p) => {
    // «Назад» из «Публикаций» возвращает сюда же, к открытой шторке.
    history.replaceState(null, "", `?cycle=${encodeURIComponent(id)}&send=1`);
    leave(`/app/publish/?from=factory&acc=${p}`);
  } });
  /** «Удалить» напротив площадки. YouTube даёт это только с правом, которого у прежнего входа нет: тогда сначала вход. */
  const removeTrial = async (b) => {
    const x = c.trial.posts.find((y) => y.id === b.dataset.del), web = !tg?.initData;
    if (!x || !(await ask(x.del === "signin" ? `Чтобы бот мог удалить ролик, войдите в ${PLATFORM[x.platform]} ещё раз, в тот же аккаунт, и оставьте все галочки. Открыть вход?` : `Удалить пробный ролик из ${PLATFORM[x.platform]}?`))) return;
    b.disabled = true;
    try {
      update(await api(`/factory/cycles/${id}/trial/posts/${x.id}/delete`, { method: "POST", body: JSON.stringify({ web }) }), HOME?.pipe ?? null);
      toast(`Удалён из ${PLATFORM[x.platform]}`);
    } catch (e) {
      if (!e.url) toast(e.message);
      else if (web) return goPage(e.url);
      else { tg.openLink(e.url); toast("Войдите в браузере и вернитесь сюда"); }
    }
    b.disabled = false;
  };
  const wirePosts = () => {
    const out = $("trialOut"), all = (q, fn) => { for (const b of out.querySelectorAll(q)) b.onclick = () => fn(b); };
    all("[data-del]", removeTrial);
    all("[data-again]", async (b) => { b.disabled = true; if (!(await publish([b.dataset.again]))) b.disabled = false; });
    all("[data-more]", choose);
  };
  wirePosts();
  // У пробного треда внизу две кнопки, и обе делают то, что на них написано, какой бы режим ни стоял наверху.
  $("save").onclick = () => commit(!made && isTrial());
  $("send").onclick = () => (c.trial.step === "failed" ? commit(true) : choose());
  if (made) $("again").onclick = () => commit(true);
  wireWords(c, () => texts?.renamed());
  const act = (elId, fn) => { const b = $(elId); if (b) b.onclick = () => fn().catch((e) => toast(e.message)); };
  const again = () => { HOME = null; return showCycle(id); };
  const wireRoad = (reel) => {
    // Готовый пробный раскрывается под своей строкой; уже раскрытый не трогаем.
    const x = root.querySelector(".rsx[data-reel]");
    if (x && reel && !x.dataset.on) { x.dataset.on = "1"; x.querySelector("[data-rebuild]").onclick = () => commit(true, true); wireReel(x, reel, { api, when, post }); x.addEventListener("click", placePost, { once: true }); }
    placePost(); voice?.wire(root.querySelector(".road")); reels.wire(root.querySelector(".road"));
    // Mi 2026-12-20: пауза сразу под рукой, в строке состояния.
    act("pauseTop", async () => { await api(`/factory/cycles/${id}`, { method: "PUT", body: JSON.stringify({ status: "paused" }) }); toast("Тред на паузе: новые посты не готовятся, готовые остались в ленте"); await again(); });
    act("resumeTop", async () => { await api(`/factory/cycles/${id}`, { method: "PUT", body: JSON.stringify({ status: "active" }) }); await again(); });
  };
  wireRoad(c.trial?.reel);
  if (trial) paintRun(root.querySelector(".road"), c.trial);
  function repaint() {
    const html = roadHtml(last, pipeNow, M, voice);
    if (html !== road) { paintRoad(root.querySelector(".road"), road = html); wireRoad(c.trial?.reel); }
  }
  /** Новое с сервера: путь, текущая тема и кнопки внизу; настройки не трогаются. */
  function update(c2, pipe) {
    c.trial = c2.trial; c.meaning = c2.meaning; c.tafsir = c2.tafsir; c.canTrial = c2.canTrial;
    if (auto && !sending) auto.checked = c.meaning;
    if (topics && JSON.stringify(c2.topics) !== JSON.stringify(c.topics)) { c.topics = c2.topics; $("topicNow").innerHTML = topicNow(c); $("topicsNext").innerHTML = topicsNext(c); voice?.refresh(); }
    last = c2; pipeNow = pipe; repaint(); reels.refresh();
    if (trial) paintRun(root.querySelector(".road"), c.trial);
    const out = trialPosts(c.trial);
    if (out !== posts) { $("trialOut").innerHTML = posts = out; wirePosts(); }
    paint();
  }
  // Путь треда сам узнаёт новое раз в 20 секунд (пост подготовлен, ролик собран, ролик вышел). Пока пробный собирается или
  // загружается, его ждут на этой странице: спрашиваем раз в 5 секунд. Вернулись сюда со входа на площадке или из чата — сразу.
  clearInterval(roadT);
  let ticks = 0;
  const look = async () => {
    try {
      const [c2, h2] = await Promise.all([api(`/factory/cycles/${id}`), loadHome()]);
      if (my !== turn) return;
      // Тред запустили в другом месте (в чате, на компьютере): страница у него другая.
      if (Boolean(c2.trial) !== trial) return void again();
      update(c2, h2?.pipe ?? null);
    } catch { /* сеть пропала: путь обновится в следующий раз */ }
  };
  /** Сборка идёт: сколько уже сделано, одним лёгким запросом. Она кончилась или тред запустили — страница узнаёт всё. */
  const grow = async () => {
    try {
      const t = await api(`/factory/cycles/${id}/trial`);
      if (my !== turn) return;
      if (t.step !== c.trial.step) return void look();
      paintRun(root.querySelector(".road"), Object.assign(c.trial, t));
    } catch (e) { if (e.code === "not_found") look(); }
  };
  roadT = setInterval(() => {
    if (my !== turn) return clearInterval(roadT);
    if (document.hidden) return;
    if (c.trial?.step === "build") grow(); else if (c.trial?.step === "sending" || ++ticks % 4 === 0) look();
  }, 5_000);
  lookNow = () => { if (my === turn) look(); };
  // «Отправить пробный» под роликом в чате ведёт сюда, сразу к выбору площадок.
  if (new URLSearchParams(location.search).has("send")) {
    history.replaceState(null, "", `?cycle=${encodeURIComponent(id)}`);
    if (made) choose();
  }
  // Вернулись из «Публикаций», где смотрели один из роликов: список снова раскрыт.
  if (new URLSearchParams(location.search).has("reels")) {
    history.replaceState(null, "", `?cycle=${encodeURIComponent(id)}`);
    reels.open();
  }
  // Mi 2026-12-20: сбросить очередь и собрать посты по-новому (руку по темам, три шага). Готовые к выходу не трогаются.
  const restart = $("restart");
  if (restart) restart.onclick = async () => {
    const n = c.counts.check + c.counts.preparing + c.counts.failed + c.counts.skipped;
    const later = c.status === "paused" ? ". Тред на паузе: ролики начнут собираться, когда нажмёте «Продолжить»" : "";
    if (!(await ask(c.auto ? `Собрать заново? Ролики, которые ждут вашего «да», уйдут из очереди, и тред соберёт их снова с нынешним видом. Одобренные и вышедшие останутся${later}.`
      : `Пересобрать посты? ${n ? `${n} ${plural(n, "пост", "поста", "постов")} на проверке удалятся, и ` : ""}тред соберёт их заново с того же аята по нынешним настройкам${c.status === "paused" ? ". Тред на паузе: посты начнут готовиться, когда нажмёте «Продолжить»" : ""}.`))) return;
    restart.disabled = true;
    api(`/factory/cycles/${id}/restart`, { method: "POST", body: "{}" }).then((r) => { toast(c.auto ? (c.status === "paused" ? "Нажмите «Продолжить», и ролики соберутся заново" : "Ролики собираются заново. Первый придёт в чат бота через несколько минут") : `Удалено постов: ${r.dropped}. ${c.status === "paused" ? "Нажмите «Продолжить», и посты начнут собираться заново" : "Новые посты появятся в ленте через несколько минут"}`); return again(); }, (e) => { restart.disabled = false; toast(e.message); });
  };
  act("more", async () => { await api(`/factory/cycles/${id}/more`, { method: "POST", body: "{}" }); toast(topics ? "Собираю ещё один ролик. Через несколько минут он придёт в чат бота" : "Готовлю ещё один пост. Он появится в ленте через несколько минут"); await again(); });
  act("copy", async () => {
    const b = $("copy"); b.disabled = true;
    try {
      const n = await api(`/factory/cycles/${id}/copy`, { method: "POST", body: "{}" });
      HOME = null; nav(`?cycle=${encodeURIComponent(n.id)}`);
      toast(`Готово: это новый тред «${n.name}». Прежний остался как был`);
    } finally { b.disabled = false; }
  });
  wireDelete(c, () => `Удалить тред «${c.name}» и все его посты? Вернуть будет нельзя.`, list);
}

// ---------- переходы ----------
/** Какой экран стоит за адресом. */
function route() {
  const q = new URLSearchParams(location.search), s = q.get("s");
  // Уходят со страницы треда: недописанное название сохраняется, списки ждут его ответа (`loadHome`).
  keepWords?.(); keepWords = null;
  root.oninput = root.onchange = null; root.classList.remove("barred"); hush();
  if (q.get("cycle")) return showCycle(q.get("cycle"));
  if (s === "topics") return q.get("new") ? showNewTopics() : showTopics();
  if (s === "threads") return q.get("new") ? showNewThread() : showThreads();
  if (s === "once") return q.get("new") ? showOnceNew() : showOnceList();
  if (s === "library") return showLibrary();
  if (s === "check") return showCheck();
  return showHome();
}
async function render() {
  try { await route(); } catch (e) {
    if (e.code === "unauthorized" && !tg?.initData) return showLogin();
    root.innerHTML = `<h1>Контент-завод</h1><p class="empty">${esc(e.message)}</p>${e.code === "not_found" ? '<button type="button" class="gl" data-nav="?s=threads">К списку тредов</button>' : ""}`;
  }
}
/** Переход внутри раздела: адрес меняется без следа в истории окна («Назад» Telegram всегда ведёт на шаг вверх). */
function nav(url) {
  history.replaceState(null, "", url.startsWith("?") ? `/app/factory/${url}` : url);
  window.scrollTo(0, 0);
  root.classList.remove("go"); void root.offsetWidth; root.classList.add("go");
  return render();
}
/**
 * Уход в «Публикации» и админку: «Назад» оттуда — ровно на шаг, на тот же экран (Mi 2026-12-24: «нужно, чтобы уходил на
 * шаг назад») и на то же место страницы.
 */
const TOP = "factoryTop";
function leave(href) {
  const here = location.pathname + location.search;
  try { sessionStorage.setItem(TOP, JSON.stringify([here, window.scrollY])); } catch { /* закрытая память */ }
  goPage(/[?&]from=factory\b/.test(href) ? `${href}&back=${encodeURIComponent(here)}` : href);
}
/** Вернулись: страница стоит там же, где её оставили. */
function comeBack() {
  try {
    const [url, y] = JSON.parse(sessionStorage.getItem(TOP) || "[]");
    sessionStorage.removeItem(TOP);
    if (url === location.pathname + location.search) window.scrollTo(0, y);
  } catch { /* закрытая память */ }
}
/** Ссылка наружу (ролик на площадке): в Telegram страница остаётся открытой под ней, свой канал он открывает сам. */
const openOut = (url) => { if (!tg?.initData || !tg.openLink) window.open(url, "_blank"); else if (/^https:\/\/t\.me\//.test(url) && tg.openTelegramLink) tg.openTelegramLink(url); else tg.openLink(url); };
const inside = (href) => href.startsWith("?") || /^\/app\/factory\/(\?|$)/.test(href);
root.addEventListener("click", (e) => {
  const b = e.target.closest("[data-nav]");
  if (b) return void nav(b.dataset.nav);
  const a = e.target.closest("a.li, a.cell, a.rs, a.acc-b");
  if (!a) return;
  e.preventDefault();
  const href = a.getAttribute("href");
  if (inside(href)) nav(href); else if (/^https:/.test(href)) openOut(href); else leave(href);
});
// Пока бот готовит посты, списки сами узнают новое раз в 20 секунд; вернулись на страницу — сразу.
const refresh = () => { if (live && !document.hidden && HOME) route().catch(() => {}); };
setInterval(() => { if (HOME && sum(HOME.cycles, "preparing") + sum(HOME.cycles, "wait")) refresh(); }, 20_000);
document.addEventListener("visibilitychange", () => { if (document.hidden) keepWords?.({ keepalive: true }); else { refresh(); lookNow?.(); } });
addEventListener("pagehide", () => keepWords?.({ keepalive: true }));

async function start() {
  // Ссылка из бота (?k=) меняется на пропуск для этого браузера и уходит из адреса (webpass.js).
  await webReady;
  await render();
  comeBack();
}

// Вход в браузере без Telegram. У ярлыка на экране «Домой» своя память (iPhone не делит её с Safari), поэтому ссылку
// из бота можно вставить прямо сюда, а не только открыть.
function showLogin() {
  setPageBack(null);
  root.innerHTML = `<h1>Контент-завод</h1><p class="lead">Чтобы войти, напишите боту /zavod, нажмите «Ссылка для браузера» и вставьте её сюда. Ссылка действует 10 минут, вход запоминается на 30 дней.</p>`
    + `<div class="grp"><label class="li"><span class="nm" style="flex:none">Ссылка</span><input id="lnk" type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="вставьте ссылку из бота" aria-label="Ссылка из бота" /></label></div>`
    + `<button type="button" id="enter" class="make">Войти</button>`;
  $("enter").onclick = async () => {
    // Годится и вся ссылка, и только её ключ после «k=» (webLogin).
    const raw = $("lnk").value.trim();
    if (!raw) { $("lnk").focus(); return toast("Вставьте ссылку из бота"); }
    $("enter").disabled = true;
    const ok = await webLogin(raw).catch(() => false);
    if (ok) return start();
    $("enter").disabled = false;
    toast("Ссылка не подошла или устарела. Возьмите новую у бота: /zavod");
  };
}
start();
