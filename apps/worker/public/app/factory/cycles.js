// «Контент-завод» (Mi 2026-12-19): список циклов, создание цикла и его настройки. Вид цикла и лента постов — экран
// «Reels Коран» (/app/quran/?cycle=<id>[&tpl=1], quran/factory.js). Работает в Telegram и в браузере компьютера:
// там вместо initData идёт пропуск, который страница получает по ссылке из бота (/zavod; общий для всего приложения,
// ../webpass.js).
import { initTelegramWindow } from "../tgwindow.js";
import { goPage, setPageBack } from "../backstack.js";
import { authHeader, webLogin, webReady } from "../webpass.js";

const tg = window.Telegram?.WebApp;
initTelegramWindow(tg);
const $ = (id) => document.getElementById(id);
const root = $("fzp");
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const q = new URLSearchParams(location.search);
// Арабские слова внутри русской строки — отдельным островком: иначе кавычки и тире вокруг них переворачиваются.
const AR_RUN = /[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]+(?:\s+[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]+)*/g;
const escAr = (t) => esc(t).replace(AR_RUN, (m) => `<bdi dir="rtl" lang="ar">${m}</bdi>`);
let toastT = 0;
function toast(text) { const t = $("fzToast"); t.textContent = text; t.classList.add("in"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("in"), 3200); }

const ERR = {
  unauthorized: "Вход не выполнен. Напишите боту /zavod и откройте ссылку из его ответа.", forbidden: "Этот раздел открыт только владельцу бота.",
  bad_settings: "Проверьте настройки: одно из полей заполнено неверно.", too_many: "Тредов уже слишком много. Удалите ненужный.", busy: "Уже готовятся три поста. Подождите, пока они появятся в ленте.",
  done: "Аяты треда закончились.", bad_ayahs: "Таких аятов в суре нет.", too_many_ayahs: "В одном ролике не больше 30 аятов.", bad_request: "Проверьте, что всё заполнено.", not_ready: "Сначала одобрите вид и сохраните настройки.", no_ai: "Не подключён ключ ИИ.", not_found: "Тред не найден.",
};
async function api(path, opts = {}) {
  await webReady;
  const res = await fetch(`/api${path}`, { ...opts, headers: { "Content-Type": "application/json", "X-Telegram-Init-Data": authHeader(), ...(opts.headers || {}) } });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(ERR[j.error] || "Не получилось. Попробуйте ещё раз."); e.code = j.error; throw e; }
  return j;
}

const STATUS = { draft: ["wait", "Не запущен"], active: ["on", "Идёт"], paused: ["", "На паузе"], done: ["", "Аяты закончились"] };
const plural = (n, a, b, c) => { const m = n % 100, k = n % 10; return m > 10 && m < 20 ? c : k === 1 ? a : k > 1 && k < 5 ? b : c; };
const countsLine = (c) => [c.counts.check ? `на проверке ${c.counts.check}` : "", c.counts.preparing ? `готовится ${c.counts.preparing}` : "", c.counts.failed ? `не получилось ${c.counts.failed}` : "", c.counts.ready ? `смонтировано ${c.counts.ready}` : ""].filter(Boolean).join(" · ");

let META = null;
const meta = async () => (META ||= await api("/factory/meta"));

// ---------- список циклов и разовые ролики ----------
// 0 — «Авто» (Mi 2026-12-22): ИИ берёт столько, сколько нужно, чтобы раскрыть смысл.
const TALKS = [[0, "сколько нужно теме"], [30, "30 секунд"], [60, "1 минута"], [90, "1,5 минуты"], [120, "2 минуты"], [180, "3 минуты"]];
const isOnce = (c) => !!c.settings?.once;
const isPick = (c) => !!c.settings?.pick;
const ONCE_LAST = "factoryOnce";
async function showList() {
  // «Назад» ведёт на главную и в браузере: там теперь всё приложение (Mi 2026-12-21), своя кнопка — backstack.js.
  setPageBack(() => goPage("/app/"));
  const [{ cycles }, M] = await Promise.all([api("/factory/cycles"), meta()]);
  // «Из библиотеки» (Mi 2026-12-22) — одна лента для мест, отправленных кнопкой «В ролик»: стоит рядом с библиотекой.
  const series = cycles.filter((c) => !isOnce(c)), onces = cycles.filter((c) => isOnce(c) && !isPick(c)), pick = cycles.find(isPick);
  // Вид для разового ролика: сначала у циклов, потом у прошлых разовых роликов.
  const looks = [...series, ...onces].filter((c) => c.hasTemplate);
  let last = {};
  try { last = JSON.parse(localStorage.getItem(ONCE_LAST) || "{}"); } catch { /* закрытое хранилище */ }
  const surahs = M.surahs.map((x) => [x.n, `${x.n}. ${x.name}`]);
  const onceRow = (c) => `<a class="li" href="${c.hasTemplate ? `/app/quran/?cycle=${esc(c.id)}` : `/app/quran/?cycle=${esc(c.id)}&tpl=1`}"><span class="nm">${escAr(c.name)}<small>${esc(c.counts.preparing ? "готовится" : c.counts.check ? "на проверке" : c.counts.ready ? "смонтирован" : c.counts.failed ? "не получилось" : c.hasTemplate ? "открыть" : "выберите вид")}</small></span><i class="chev"></i></a>`;
  root.innerHTML = `<h1>Контент-завод</h1><p class="lead">Тред — серия Коран-рилсов по порядку аятов: бот сам готовит посты про запас. Разовый ролик — один рилс на нужные аяты с разъяснением вашего вопроса.</p>`
    // Куда и когда выходят смонтированные ролики (Mi 2026-12-22): соцсети, галочки, очередь — отдельный экран.
    + `<div class="grp"><a class="li" href="/app/publish/?from=factory"><span class="nm">Публикации<small>соцсети, расписание и очередь роликов</small></span><i class="chev"></i></a>`
    // «Библиотека тафсиров» (Mi 2026-12-22): всё прочитанное и переведённое, с метками и поиском без нейросети.
    + `<a class="li" href="/app/library/?from=factory"><span class="nm">Библиотека тафсиров<small>найти место о нужном аяте и сделать из него ролик</small></span><i class="chev"></i></a>`
    + (pick ? `<a class="li" href="?cycle=${esc(pick.id)}"><span class="nm">Из библиотеки<small>${esc(countsLine(pick) || "постов на проверке нет")}</small></span><i class="chev"></i></a>` : "") + `</div>`
    // «Разовый ролик» (Mi 2026-12-20): сура, аяты, что разъяснить и на сколько минут. Выше циклов: он нужен чаще и сразу.
    + `<div class="sec">Разовый ролик</div><div class="grp">`
    + `<label class="li"><span class="nm">Сура</span><select id="oSurah">${opt(surahs, last.surah || 73)}</select></label>`
    + `<label class="li"><span class="nm">С аята</span><input id="oFrom" type="number" inputmode="numeric" min="1" max="286" value="${last.from || 1}" /></label>`
    + `<label class="li"><span class="nm">По аят</span><input id="oTo" type="number" inputmode="numeric" min="1" max="286" value="${last.to || 5}" /></label>`
    + `<label class="li"><span class="nm">Длина разъяснения</span><select id="oTalk">${opt(TALKS, last.len ?? 0)}</select></label>`
    // Mi 2026-12-20: «Вид — как «Джуз 30…»» было непонятно. Строка берёт у выбранного треда или ролика его оформление
    // (шрифт, фон, чтец) и книги тафсира; подпись под названием говорит это прямо, в списке — только имя, по группам.
    + (looks.length ? `<label class="li"><span class="nm">Оформление<small>шрифт, фон, чтец и книги берутся оттуда</small></span><select id="oLike">${likeOpts(series.filter((c) => c.hasTemplate), onces.filter((c) => c.hasTemplate), looks.some((c) => c.id === last.like) ? last.like : looks[0].id)}</select></label>` : "")
    + `</div>`
    + `<div class="note" style="padding-bottom:6px">Что разъяснить: вопрос или слово, на которое ответит ролик.</div>`
    + `<textarea id="oAsk" maxlength="600" placeholder="Например: что значит قَوْلًا ثَقِيلًا, почему Коран назван тяжёлым словом"></textarea>`
    + `<button type="button" id="oMake" class="make">Сделать ролик</button>`
    + `<div class="note">Аяты встанут в предпросмотр, ИИ найдёт в тафсирах ответ и пользу для верующего и напишет разъяснение. Длину потом можно поменять в ленте.</div>`
    + (onces.length ? `<div class="sec">Разовые ролики</div><div class="grp">${onces.slice(0, 12).map(onceRow).join("")}</div>` : "")
    + `<div class="sec">Треды</div>`
    + (series.length ? `<div class="grp">${series.map((c) => `<a class="li" href="?cycle=${esc(c.id)}"><i class="dot ${STATUS[c.status][0]}"></i><span class="nm">${esc(c.name)}<small>${esc([STATUS[c.status][1], countsLine(c)].filter(Boolean).join(" · "))}</small></span><i class="chev"></i></a>`).join("")}</div>`
      : `<p class="empty">Тредов пока нет. Создайте первый: выберите вид из готовых, потом задайте, откуда начать и что искать в тафсирах.</p>`)
    + `<div class="grp"><label class="li"><span class="nm" style="flex:none">Название</span><input id="newName" type="text" maxlength="60" placeholder="Грамматика джуза Амма" autocomplete="off" /></label></div>`
    + `<button type="button" id="create" class="make">Создать тред</button>`
    // «Чтение по руку» (Mi 2026-12-20): «просто читается Коран по руку и всё» — тред без разъяснений, с Аль-Фатихи.
    + `<button type="button" id="createRead" class="gl">Создать тред чтения по руку</button>`
    + `<div class="note">Тред чтения: чтец читает Коран руку за руку, с Аль-Фатихи. Короткая сура — одним роликом.</div>`;
  const fitAyahs = () => {
    const max = M.surahs[Number($("oSurah").value) - 1].ayahs;
    for (const el of [$("oFrom"), $("oTo")]) { el.max = max; if (Number(el.value) > max) el.value = max; }
  };
  $("oSurah").onchange = () => { $("oFrom").value = 1; $("oTo").value = Math.min(5, M.surahs[Number($("oSurah").value) - 1].ayahs); fitAyahs(); };
  fitAyahs();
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
      goPage(c.hasTemplate ? `/app/quran/?cycle=${encodeURIComponent(c.id)}` : `/app/quran/?cycle=${encodeURIComponent(c.id)}&tpl=1`);
    } catch (e) { toast(e.message); $("oMake").disabled = false; $("oMake").textContent = "Сделать ролик"; }
  };
  const create = (btn, read) => async () => {
    const name = $("newName").value.trim() || (read ? "Чтение Корана по руку" : "");
    if (!name) { $("newName").focus(); return toast("Напишите название треда"); }
    $(btn).disabled = true;
    try { const c = await api("/factory/cycles", { method: "POST", body: JSON.stringify({ name, read }) }); goPage(`/app/quran/?cycle=${encodeURIComponent(c.id)}&tpl=1`); }
    catch (e) { toast(e.message); $(btn).disabled = false; }
  };
  $("create").onclick = create("create", false);
  $("createRead").onclick = create("createRead", true);
}

// ---------- разовый ролик: что спросили, лента, вид, удалить ----------
async function showOnce(c) {
  setPageBack(() => goPage("/app/factory/"));
  const o = c.settings.once, s = c.settings;
  if (isPick(c)) return showPick(c);
  const talk = TALKS.find(([v]) => v === o.talk)?.[1] || `${o.talk} с`;
  root.innerHTML = `<div class="hd"><button type="button" class="bk" id="back">Завод</button><b>Разовый ролик</b><span class="sp"></span></div>`
    + `<div class="sec">Ролик</div><div class="grp">`
    + `<a class="li gold" href="/app/quran/?cycle=${esc(c.id)}${c.hasTemplate ? "" : "&tpl=1"}"><span class="nm">${c.hasTemplate ? "Открыть ролик" : "Выбрать вид"}<small>${esc(countsLine(c) || (c.hasTemplate ? "предпросмотр, текст, озвучка и монтаж" : "после вида ролик начнёт готовиться"))}</small></span><i class="chev"></i></a>`
    + (c.hasTemplate ? `<a class="li" href="/app/quran/?cycle=${esc(c.id)}&tpl=1"><span class="nm">Вид ролика<small>шрифт, место текста, фон, чтец, подписи</small></span><i class="chev"></i></a>` : "")
    + `</div><div class="sec">Что спросили</div><div class="grp">`
    + `<div class="li"><span class="nm">Аяты<small>${esc(`${M_NAME(s.start.surah)} ${s.start.ayah}${s.end && s.end.ayah > s.start.ayah ? `–${s.end.ayah}` : ""}`)}</small></span></div>`
    + `<div class="li"><span class="nm">Разъяснить<small>${escAr(o.question)}</small></span></div>`
    + `<div class="li"><span class="nm">Разъяснение<small>${esc(o.talk ? talk : `длина: ${talk}`)}, в ленте можно сделать длиннее или короче</small></span></div></div>`
    + `<div class="sec"></div><div class="grp"><button type="button" class="li red" id="del"><span class="nm">Удалить ролик</span></button></div>`;
  $("back").onclick = () => goPage("/app/factory/");
  wireDelete(c, "Удалить этот разовый ролик? Вернуть будет нельзя.");
}
/** «Из библиотеки»: лента постов из мест тафсиров, их общий вид и дорога назад, в библиотеку. */
function showPick(c) {
  const feed = `/app/quran/?cycle=${esc(c.id)}`;
  root.innerHTML = `<div class="hd"><button type="button" class="bk" id="back">Завод</button><b>Из библиотеки</b><span class="sp"></span></div>`
    + `<div class="sec">Лента</div><div class="grp">`
    + `<a class="li gold" href="${feed}${c.hasTemplate ? "" : "&tpl=1"}"><span class="nm">${c.hasTemplate ? "Лента постов" : "Выбрать вид"}<small>${esc(countsLine(c) || "постов на проверке нет")}</small></span><i class="chev"></i></a>`
    + (c.hasTemplate ? `<a class="li" href="${feed}&tpl=1"><span class="nm">Вид роликов<small>один на всю ленту: шрифт, место текста, фон, чтец, подписи</small></span><i class="chev"></i></a>` : "")
    + `<a class="li" href="/app/library/?from=factory"><span class="nm">Выбрать ещё место<small>«Библиотека тафсиров», кнопка «В ролик»</small></span><i class="chev"></i></a></div>`
    + `<div class="note">Каждый пост — одно место книги: его аяты читает чтец, текст стоит слово в слово. ИИ здесь ничего не пишет.</div>`
    + `<div class="sec"></div><div class="grp"><button type="button" class="li red" id="del"><span class="nm">Удалить ленту</span></button></div>`;
  $("back").onclick = () => goPage("/app/factory/");
  wireDelete(c, "Удалить ленту «Из библиотеки» со всеми постами на проверке? Сами места останутся в библиотеке.");
}
/** «Удалить» с вопросом: своё окошко Telegram, в браузере — его обычное. */
function wireDelete(c, text) {
  $("del").onclick = () => {
    const run = (ok) => { if (ok) api(`/factory/cycles/${c.id}`, { method: "DELETE" }).then(() => goPage("/app/factory/"), (e) => toast(e.message)); };
    if (tg?.showConfirm && tg.initData) tg.showConfirm(text, run); else run(window.confirm(text));
  };
}
let NAMES = [];
const M_NAME = (n) => NAMES[n - 1] || `Сура ${n}`;

// ---------- цикл: лента, вид, настройки ----------
/** Список «Оформление»: треды и прошлые разовые ролики отдельными группами, в конце — выбрать новое. */
const likeOpts = (series, onces, cur) => {
  const grp = (label, list) => (list.length ? `<optgroup label="${esc(label)}">${opt(list.map((c) => [c.id, c.name]), cur)}</optgroup>` : "");
  return grp("Как в треде", series) + grp("Как в разовом ролике", onces) + opt([["", "Новое — выбрать дальше"]], cur);
};
const opt = (list, cur) => list.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(cur) ? " selected" : ""}>${esc(t)}</option>`).join("");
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
async function showCycle(id) {
  setPageBack(() => goPage("/app/factory/"));
  const [M, c] = await Promise.all([meta(), api(`/factory/cycles/${id}`)]);
  NAMES = M.surahs.map((x) => x.name);
  if (isOnce(c)) return showOnce(c);
  const s = c.settings, fresh = c.status === "draft";
  const surahs = M.surahs.map((x) => [x.n, `${x.n}. ${x.name}`]);
  const stepVal = s.step === "ayahs" ? String(s.stepN) : s.step;
  const books = new Set(c.books);
  const started = c.counts.check + c.counts.preparing + c.counts.failed + c.counts.ready + c.counts.out + c.counts.skipped > 0;
  root.innerHTML = `<div class="hd"><button type="button" class="bk" id="back">Треды</button><b>${esc(c.name)}</b><span class="sp"></span></div>`
    + (fresh ? `<div class="steps"><span>${c.hasTemplate ? "✓ Вид одобрен" : "<b>1. Одобрите вид</b>"}</span><span>→</span><span>${c.hasTemplate ? "<b>2. Задайте настройки и сохраните</b>" : "2. Настройки"}</span></div>` : "")
    + `<div class="sec">Тред</div><div class="grp">`
    + (fresh ? "" : `<a class="li gold" href="/app/quran/?cycle=${esc(c.id)}"><span class="nm">Лента постов<small>${esc(countsLine(c) || "постов на проверке нет")}</small></span><i class="chev"></i></a>`)
    + `<a class="li${c.hasTemplate ? "" : " gold"}" href="/app/quran/?cycle=${esc(c.id)}&tpl=1"><span class="nm">Вид роликов<small>${c.hasTemplate ? "шаблон треда: шрифт, место текста, фон, чтец, подписи" : "выберите готовый вид и нажмите «Одобрить вид»"}</small></span><i class="chev"></i></a>`
    + (fresh ? "" : `<div class="li"><i class="dot ${STATUS[c.status][0]}"></i><span class="nm">${STATUS[c.status][1]}<small>${c.next ? `следующий пост начнётся с аята ${esc(c.next)} · запас ${c.reserve} ${plural(c.reserve, "пост", "поста", "постов")}` : "все аяты треда разобраны"}</small></span>`
      // Mi 2026-12-20: пауза сразу под рукой, в строке состояния (раньше была только внизу, в «Управлении»).
      + (c.status === "active" ? `<button type="button" class="pill" id="pauseTop">Пауза</button>` : c.status === "paused" ? `<button type="button" class="pill gold" id="resumeTop">Продолжить</button>` : "")
      + `</div>`)
    + `</div>`
    + `<div class="sec">Название и описание</div><div class="grp"><label class="li"><span class="nm" style="flex:none">Название</span><input id="name" type="text" maxlength="60" value="${esc(c.name)}" autocomplete="off" /></label></div>`
    + `<div class="note" style="padding-bottom:6px">Описание для себя: о чём тред. По нему ИИ пишет наказ.</div><textarea id="about" maxlength="600" placeholder="Например: разбор трудных слов последнего джуза, что о них сказали муфассиры">${esc(c.about)}</textarea>`
    // «Чтение по руку» (Mi 2026-12-20): ролик — только чтение Корана по руку, короткая сура одним роликом.
    + `<div class="sec">Что в роликах</div><div class="grp"><label class="li"><span class="nm">Ролик</span><select id="kind">${opt([["tafsir", "Чтение и разъяснение"], ["read", "Только чтение"]], s.read ? "read" : "tafsir")}</select></label></div>`
    + `<div class="note" id="kindAbout"></div>`
    + `<div id="tfPart"><div class="sec">Что берём из тафсиров</div><div class="grp">`
    + `<label class="li"><span class="nm">Что искать</span><select id="mode">${opt(M.modes.map((m) => [m.id, m.title]), s.mode)}</select></label>`
    + `<label class="li"><span class="nm">Уровень зрителя</span><select id="level">${opt(M.levels.map((l) => [l.id, l.title]), s.level)}</select></label>`
    + `<label class="li"><span class="nm">Слов на разбор из аята</span><select id="words">${opt([[0, "как решит ИИ"], [1, "1 самое трудное"], [2, "2"], [3, "3"]], s.words)}</select></label>`
    + `<label class="li"><span class="nm">Длина текста, знаков</span><input id="maxChars" type="number" inputmode="numeric" min="300" max="6000" step="100" value="${s.maxChars}" /></label></div>`
    + `<div class="note" id="modeAbout"></div>`
    // Mi 2026-12-20: направление цикла — какие темы брать из книг (как «Темы» на странице тафсира). К одним и тем же
    // аятам можно завести несколько циклов: у каждого свои темы и свой наказ.
    + `<div class="sec">Темы</div><div class="chips" id="tags"></div><div class="note">Какие места брать из книг. «Все» — любые темы режима. К одним аятам можно завести несколько тредов: у каждого свои темы и свой наказ.</div>`
    + `<div class="sec">Наказ для ИИ</div><textarea id="prompt" class="tall" maxlength="4000" placeholder="Что выбирать в этом треде и что не брать. Можно оставить пустым или нажать «Написать за меня».">${esc(s.prompt)}</textarea>`
    + `<button type="button" id="draft" class="gl"${M.ai ? "" : " disabled"}>Написать за меня</button></div>`
    + `<div class="sec">Аяты</div><div class="grp">`
    + `<label class="li"><span class="nm">Джуз целиком</span><select id="juz">${opt([["", "не выбран"], ...M.juz.map((_, i) => [i + 1, `Джуз ${i + 1}`])], "")}</select></label>`
    + `<label class="li"><span class="nm">Начать с суры</span><select id="sSurah"${started ? " disabled" : ""}>${opt(surahs, s.start.surah)}</select></label>`
    + `<label class="li"><span class="nm">С аята</span><input id="sAyah" type="number" inputmode="numeric" min="1" max="286" value="${s.start.ayah}"${started ? " disabled" : ""} /></label>`
    + `<label class="li"><span class="nm">Закончить на суре</span><select id="eSurah">${opt([["", "до конца Корана"], ...surahs], s.end ? s.end.surah : "")}</select></label>`
    + `<label class="li"><span class="nm">На аяте</span><input id="eAyah" type="number" inputmode="numeric" min="1" max="286" value="${s.end ? s.end.ayah : ""}" placeholder="последний" /></label>`
    + `<label class="li" id="stepRow"><span class="nm">Шаг</span><select id="step">${opt(STEPS, stepVal)}</select></label></div>`
    + `<div class="note" id="stepNote">${started ? "Начало треда уже не меняется: первый пост создан. " : ""}Руку — смысловой отрывок суры. «По темам»: ИИ сначала делит руку на темы (например, Ан-Наба 1–30 на три), и на каждую тему выходит свой рилс до 3 минут; в тафсирах ищется главная мысль темы и почему так сказано.</div>`
    + `<div id="booksPart"><div class="sec">Книги</div>`
    + GROUPS.map(([g, t]) => { const list = M.books.filter((b) => b.group === g); return list.length ? `<div${g === LESSON ? ` id="lessonPart"` : ""}><div class="note" style="padding:8px 4px 6px">${t}</div><div class="grp">${list.map((b) => `<label class="li"><span class="nm">${esc(b.title)}<small class="book">${esc(b.line || b.book)}</small>${b.fame ? `<small class="fame">${esc(b.fame)}</small>` : ""}</span><input type="checkbox" ${g === LESSON ? `data-lesson="${esc(b.id)}"${(s.lessonBooks || []).includes(b.id) ? " checked" : ""}` : `data-book="${esc(b.id)}"${books.has(b.id) ? " checked" : ""}`} /></label>`).join("")}</div></div>` : ""; }).join("")
    + `<div class="note">Чем больше книг, тем дольше и дороже готовится каждый пост. Обычно хватает трёх или четырёх.</div>`
    // Mi 2026-12-22: «чтобы этот перевод не терять и не тратить дальше токены».
    + `<div class="grp" style="margin-top:12px"><label class="li"><span class="nm">Сначала из библиотеки<small>если книгу к этим аятам уже читали и нужное в ней есть, ИИ не читает и не переводит её снова</small></span><input id="lib" type="checkbox"${s.lib === false ? "" : " checked"} /></label></div></div>`
    + `<div class="sec">Расписание и запас</div><div class="grp">`
    + `<label class="li"><span class="nm">Роликов в день</span><select id="perDay">${opt([[1, "1"], [2, "2"]], s.times.length)}</select></label>`
    + `<label class="li"><span class="nm">Время выхода</span><input id="t1" type="time" value="${esc(s.times[0])}" /></label>`
    + `<label class="li" id="t2row"><span class="nm">Второй ролик</span><input id="t2" type="time" value="${esc(s.times[1] || "20:00")}" /></label>`
    + `<label class="li"><span class="nm">Запас, дней</span><input id="ahead" type="number" inputmode="numeric" min="1" max="30" value="${s.ahead}" /></label></div>`
    + `<div class="note">Бот держит готовыми посты на столько дней вперёд. Смонтированный ролик встаёт в очередь «Публикаций» и выходит в это время по часам вашего телефона, если там включено расписание.</div>`
    + `<button type="button" id="save" class="make">${fresh ? "Сохранить и запустить тред" : "Сохранить настройки"}</button>`
    + (fresh ? "" : `<div class="sec">Управление</div><div class="grp">`
      + `<button type="button" class="li" id="restart"><span class="nm">Пересобрать посты заново<small>посты на проверке удалятся, и тред подготовит их снова по нынешним настройкам</small></span></button>`
      + `<button type="button" class="li" id="more"><span class="nm">Подготовить ещё один пост сейчас</span></button>`
      + (c.status === "active" ? `<button type="button" class="li" id="pause"><span class="nm">Поставить на паузу</span></button>` : c.status === "paused" ? `<button type="button" class="li gold" id="resume"><span class="nm">Продолжить тред</span></button>` : "")
      + `</div>`)
    + `<div class="sec"></div><div class="grp"><button type="button" class="li red" id="del"><span class="nm">Удалить тред</span></button></div>`;

  $("back").onclick = () => goPage("/app/factory/");
  const paint = () => {
    const lv = M.levels.find((l) => l.id === $("level").value);
    $("modeAbout").textContent = [M.modes.find((m) => m.id === $("mode").value)?.about, lv ? `Зритель: ${lv.title.toLowerCase()}, ${lv.about}` : ""].filter(Boolean).join(". ");
    $("lessonPart").style.display = M.modes.find((m) => m.id === $("mode").value)?.tags.some((t) => t.id === LESSON) ? "" : "none";
    $("t2row").style.display = $("perDay").value === "2" ? "" : "none";
    $("eAyah").disabled = !$("eSurah").value;
    const read = $("kind").value === "read";
    for (const elId of ["tfPart", "booksPart", "stepRow", "stepNote"]) $(elId).style.display = read ? "none" : "";
    $("kindAbout").textContent = read
      ? "Чтец читает руку за руку по порядку, без разъяснения. Короткая сура, которая помещается в ролик до 3 минут, идёт одним роликом целиком. Если ролик выходит совсем коротким (меньше 45 секунд), диктор добавляет около 30 секунд общего смысла аятов из тафсиров."
      : "Чтец читает аяты, потом диктор читает разъяснение из тафсиров.";
  };
  paint();
  let tags = new Set(s.tags || []);
  const paintTags = () => {
    const list = M.modes.find((m) => m.id === $("mode").value)?.tags || [];
    for (const t of [...tags]) if (!list.some((x) => x.id === t)) tags.delete(t);
    $("tags").innerHTML = `<button type="button" class="chip${tags.size ? "" : " on"}" data-tag="">Все</button>` + list.map((t) => `<button type="button" class="chip${tags.has(t.id) ? " on" : ""}" data-tag="${esc(t.id)}">${esc(t.title)}</button>`).join("");
  };
  paintTags();
  $("tags").onclick = (e) => {
    const b = e.target.closest("[data-tag]"); if (!b) return;
    const t = b.dataset.tag;
    if (!t) tags.clear(); else if (tags.has(t)) tags.delete(t); else tags.add(t);
    paintTags();
  };
  let booksTouched = s.books.length > 0;
  let modeWas = $("mode").value;
  $("mode").onchange = () => {
    paint(); paintTags();
    // Книги не трогали или отмечены ровно книги прежнего режима: показываем книги нового режима.
    const defs = (id) => M.modes.find((m) => m.id === id)?.defaults || [];
    const ticked = [...root.querySelectorAll("[data-book]")].filter((b) => b.checked).map((b) => b.dataset.book);
    const asWas = ticked.length === defs(modeWas).length && ticked.every((b) => defs(modeWas).includes(b));
    if (!booksTouched || asWas) { const d = new Set(defs($("mode").value)); root.querySelectorAll("[data-book]").forEach((b) => { b.checked = d.has(b.dataset.book); }); }
    modeWas = $("mode").value;
  };
  root.querySelectorAll("[data-book]").forEach((b) => { b.onchange = () => { booksTouched = true; }; });
  $("perDay").onchange = paint; $("level").onchange = paint; $("kind").onchange = paint; $("eSurah").onchange = () => { paint(); if (!$("eSurah").value) $("eAyah").value = ""; };
  $("juz").onchange = () => {
    const j = Number($("juz").value); if (!j) return;
    const e = juzEnd(M, j);
    if (!started) { $("sSurah").value = M.juz[j - 1][0]; $("sAyah").value = M.juz[j - 1][1]; }
    $("eSurah").value = e.surah; $("eAyah").value = e.ayah; paint();
  };
  const collect = () => {
    const read = $("kind").value === "read";
    const step = read ? "ruku" : $("step").value, eS = Number($("eSurah").value);
    const picked = [...root.querySelectorAll("[data-book]")].filter((b) => b.checked).map((b) => b.dataset.book);
    return {
      mode: $("mode").value, tags: [...tags], prompt: $("prompt").value.trim(), level: $("level").value, words: Number($("words").value), maxChars: Number($("maxChars").value) || 1500,
      step: step === "ruku" || step === "themes" ? step : "ayahs", stepN: step === "ruku" || step === "themes" ? 1 : Number(step),
      books: booksTouched ? picked : [], lessonBooks: [...root.querySelectorAll("[data-lesson]")].filter((b) => b.checked).map((b) => b.dataset.lesson),
      start: { surah: Number($("sSurah").value), ayah: Number($("sAyah").value) || 1 },
      end: eS ? { surah: eS, ayah: Number($("eAyah").value) || M.surahs[eS - 1].ayahs } : null,
      times: $("perDay").value === "2" ? [$("t1").value || "12:00", $("t2").value || "20:00"] : [$("t1").value || "12:00"],
      // Время выхода — часы этого телефона: в «Публикациях» ролики стоят по нему же (Mi 2026-12-22).
      tz: -new Date().getTimezoneOffset(), ahead: Number($("ahead").value) || 7, once: null, read, lib: $("lib").checked,
    };
  };
  $("draft").onclick = async () => {
    const b = $("draft"); b.disabled = true; b.textContent = "Пишу наказ…";
    try {
      const r = await api(`/factory/cycles/${id}/prompt`, { method: "POST", body: JSON.stringify({ name: $("name").value, about: $("about").value, mode: $("mode").value, level: $("level").value, tags: [...tags] }) });
      $("prompt").value = r.prompt; toast("Наказ написан. Поправьте его под себя и сохраните");
    } catch (e) { toast(e.message); }
    b.disabled = false; b.textContent = "Написать за меня";
  };
  $("save").onclick = async () => {
    const st = collect();
    if (!st.read && booksTouched && !st.books.length) return toast("Отметьте хотя бы одну книгу");
    if (st.books.length > 8) return toast("Не больше восьми книг");
    if (st.start.ayah > M.surahs[st.start.surah - 1].ayahs) return toast(`В суре ${M.surahs[st.start.surah - 1].name} только ${M.surahs[st.start.surah - 1].ayahs} аятов`);
    if (st.end && st.end.ayah > M.surahs[st.end.surah - 1].ayahs) return toast(`В суре ${M.surahs[st.end.surah - 1].name} только ${M.surahs[st.end.surah - 1].ayahs} аятов`);
    if (st.end && (st.end.surah < st.start.surah || (st.end.surah === st.start.surah && st.end.ayah < st.start.ayah))) return toast("Конец треда стоит раньше начала");
    if (!c.hasTemplate && fresh) toast("Настройки сохранены. Теперь одобрите вид: тред запустится после этого");
    $("save").disabled = true;
    try {
      const r = await api(`/factory/cycles/${id}`, { method: "PUT", body: JSON.stringify({ name: $("name").value, about: $("about").value, settings: st }) });
      if (fresh && r.status === "active") toast("Тред запущен. Первые посты появятся в ленте через несколько минут"); else if (c.hasTemplate || !fresh) toast("Сохранено");
      await showCycle(id); window.scrollTo(0, 0);
    } catch (e) { toast(e.message); $("save").disabled = false; }
  };
  const act = (elId, fn) => { const b = $(elId); if (b) b.onclick = () => fn().catch((e) => toast(e.message)); };
  // Mi 2026-12-20: сбросить очередь и собрать посты по-новому (руку по темам, три шага). Готовые к выходу не трогаются.
  const restart = $("restart");
  if (restart) restart.onclick = () => {
    const n = c.counts.check + c.counts.preparing + c.counts.failed + c.counts.skipped;
    const text = `Пересобрать посты? ${n ? `${n} ${plural(n, "пост", "поста", "постов")} на проверке удалятся, и ` : ""}тред соберёт их заново с того же аята по нынешним настройкам${c.status === "paused" ? ". Тред на паузе: посты начнут готовиться, когда нажмёте «Продолжить»" : ""}.`;
    const run = (ok) => { if (!ok) return; restart.disabled = true; api(`/factory/cycles/${id}/restart`, { method: "POST", body: "{}" }).then((r) => { toast(`Удалено постов: ${r.dropped}. ${c.status === "paused" ? "Нажмите «Продолжить», и посты начнут собираться заново" : "Новые посты появятся в ленте через несколько минут"}`); return showCycle(id); }, (e) => { restart.disabled = false; toast(e.message); }); };
    if (tg?.showConfirm && tg.initData) tg.showConfirm(text, run); else run(window.confirm(text));
  };
  act("more", async () => { await api(`/factory/cycles/${id}/more`, { method: "POST", body: "{}" }); toast("Готовлю ещё один пост. Он появится в ленте через несколько минут"); await showCycle(id); });
  act("pause", async () => { await api(`/factory/cycles/${id}`, { method: "PUT", body: JSON.stringify({ status: "paused" }) }); await showCycle(id); });
  act("resume", async () => { await api(`/factory/cycles/${id}`, { method: "PUT", body: JSON.stringify({ status: "active" }) }); await showCycle(id); });
  act("pauseTop", async () => { await api(`/factory/cycles/${id}`, { method: "PUT", body: JSON.stringify({ status: "paused" }) }); toast("Тред на паузе: новые посты не готовятся, готовые остались в ленте"); await showCycle(id); });
  act("resumeTop", async () => { await api(`/factory/cycles/${id}`, { method: "PUT", body: JSON.stringify({ status: "active" }) }); await showCycle(id); });
  $("del").onclick = () => {
    const text = `Удалить тред «${c.name}» и все его посты? Вернуть будет нельзя.`;
    const run = (ok) => { if (ok) api(`/factory/cycles/${id}`, { method: "DELETE" }).then(() => goPage("/app/factory/"), (e) => toast(e.message)); };
    if (tg?.showConfirm && tg.initData) tg.showConfirm(text, run); else run(window.confirm(text));
  };
}

// Переходы внутри раздела не оставляют следа в истории окна: «Назад» Telegram всегда ведёт на шаг вверх.
root.addEventListener("click", (e) => { const a = e.target.closest("a.li"); if (a) { e.preventDefault(); goPage(a.getAttribute("href")); } });

async function start() {
  // Ссылка из бота (?k=) меняется на пропуск для этого браузера и уходит из адреса (webpass.js).
  await webReady;
  try {
    const id = q.get("cycle");
    if (id) await showCycle(id); else await showList();
  } catch (e) {
    if (e.code === "unauthorized" && !tg?.initData) return showLogin();
    root.innerHTML = `<h1>Контент-завод</h1><p class="empty">${esc(e.message)}</p>${e.code === "not_found" ? '<button type="button" class="gl" id="toList">К списку тредов</button>' : ""}`;
    const b = $("toList"); if (b) b.onclick = () => goPage("/app/factory/");
  }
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
