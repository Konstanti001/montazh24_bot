// «Коран → Reels» (trial page): ayahs + reciter + translation become a Reels or an MP3.
// The Quran text and translations are shown exactly as the source gives them.
import { bindSaveButtons } from "../save.js";
import { currentMyStyle, fontOf, initSubStyle, myStyles, onSubStyle, openSubSettings, subStyle, subStyleName, useMyStyle, useStyle } from "../subsettings.js?v=20261226lay";
import { logoSummary, openLogoSettings } from "../logosettings.js";
import { fillPrefs, openVoiceSettings, voiceSummary } from "../voicesettings.js";
import { capRows, mountDrum } from "./drum.js?v=20261224speed";
import { basmalaBefore, initFrame } from "./frame.js?v=20261226anim";
import { mountScreen } from "./screen.js?v=20261226anim";
import { pinPreview } from "./lookpv.js?v=20261226anim";
import { logoBody } from "../logostyle.js";
import { isRecReciter, playSeamless } from "./seamless.js?v=20261220sf2";
import { gradeCss, openLookStudio } from "./lookstudio.js?v=20261216cut";
import { vignetteMap } from "./lookmath.js?v=20261215d";
import { missingAyahs, openReciters, paintReciterField, rememberHeard, syncRecList } from "./reciters.js?v=20261224chtets";
import { openOwnRec } from "./ownrec.js?v=20261223pick";
import { ICON_THEMES, loadThemes, openThemes, rowTopics, themeInto, themeRuns, themesBySrc } from "./themes.js?v=20261220fzm";
import { patchKept, recall, remember, same } from "../quick.js";
import { openViewer } from "../mediaviewer.js?v=20261224post";
import { initTelegramWindow } from "../tgwindow.js";
import { goPage, pushBack, setPageBack } from "../backstack.js";
import { initQuotes } from "./quotes.js?v=20261220more";
import { initAnalysis } from "./analysis.js?v=20261220ana2";
import { openFactory, tailLines, webPass } from "./factory.js?v=20261226made";
import { openSay } from "./saytext.js?v=20261223prep";
import { MIC, readFree, STOP } from "./say.js?v=20261223prep";
import { QR_AR_FONTS, QR_RU_FONTS, qrInfo, qrStyleOf } from "./qrlook.js?v=20261226lay";
const KEPT = "quran-config";
/**
 * До какой поры (мс от открытия страницы) ждать свежий ответ сервера, прежде чем рисовать экран из копии в телефоне.
 * Запрос уходит ещё из index.html, пока грузятся модули, поэтому обычно ответ уже здесь и ждать не приходится.
 */
const FRESH_WAIT_MS = 1200;
const tg = window.Telegram?.WebApp;
initTelegramWindow(tg);
// Кнопка Telegram «Назад» и «‹» в шапке ведут на главную, не оставляя следа в истории окна
// (иначе на главной вместо крестика «Закрыть» появилась бы «Назад»).
const goHome = () => goPage("/app/");
setPageBack(goHome);
for (const a of document.querySelectorAll('a[href="/app/"]')) a.addEventListener("click", (e) => { e.preventDefault(); goHome(); });

const $ = (id) => document.getElementById(id);
// С компьютера, без Telegram, вместо initData идёт пропуск владельца «Контент-завода» (ссылка из бота /zavod).
const initData = tg?.initData || webPass();
const S = { durs: new Map(), qrStyle: qrStyleOf(null), qrDragAt: 0, trWhen: "end", trVoice: "kuliev", cfg: null, rows: [{ surah: 1, from: 1, to: 7 }], output: "reel", bgLook: "cinema", format: "9:16", themes: new Set(["nature", "sky"]), ayahs: null, polling: null,
  // The project the page works in (the section's draft until the first build); `heard`: reciters listened to in it.
  projectId: null, projectNo: null, heard: new Set(), photos: [], shots: [], picked: [], dropped: new Set(), saving: new Set(),
  // «Подбор кадров по смыслу» (undefined: не трогали), кадры, что он сменил, и выдача стоков по теме «Что в кадре».
  meaning: undefined, pickedWas: null, found: { key: "", st: "" },
  // Кадры, которые человек сам поставил под аяты («Обновить», дискета), отложенные кадры другой формы ролика, номера
  // забракованных кадров стоков и счёт правок, после которых ряд надо спросить у сервера заново.
  placed: [], placedOff: {}, refused: [], placedRev: 0,
  // Tafsir: the source's text (`full`) and for which tafsir and ayahs (`for`); the text box holds what is voiced.
  read: "ar",
  tf: { full: "", tr: "", trOf: "", for: "", mode: "full", sec: 60, voice: "tts", ownId: null, ownUrl: null, vcfg: null, vp: null, loading: null } };
const STATUS = {
  // Рядом идут часики, поэтому без многоточий и эмодзи (Mi 2026-12-15).
  queued: "В очереди", starting: "Запускаю", voicing: "Озвучиваю тафсир", transcribing: "Готовлю",
  rendering: "Собираю ролик", uploading: "Почти готово", done: "Готово", error: "Ошибка",
};
const ERRORS = {
  not_enabled: "Раздел пока доступен только администратору.",
  no_quota: "Закончились бесплатные ролики.",
  source_failed: "Источник текста Корана сейчас не ответил. Попробуйте ещё раз через минуту.",
  recitation_failed: "Не получилось загрузить чтение. Попробуйте ещё раз.",
  not_cut: "Этот аят у чтеца ещё не нарезан.",
  unauthorized: "Откройте страницу из Telegram-бота.",
  bad_size: "Файл слишком большой (фото до 40 МБ, видео до 400 МБ).",
  too_many_media: "Можно добавить до 40 файлов.",
  no_stock: "Стоки не подключены.",
  no_ai: "Выжимка недоступна: не подключён ИИ. Сократите текст вручную.",
  no_tafsir: "В этом тафсире нет текста к выбранным аятам. Выберите другой тафсир.",
  tafsir_too_long: "Текст тафсира слишком длинный: сократите его или сделайте выжимку.",
  voice_not_ready: "Свой голос диктора ещё не готов. Выберите другой голос.",
  eleven_closed: "Голоса ElevenLabs пока доступны только администратору. Выберите голос другого сервиса.",
  no_lib: "Этот тафсир пока открыт только владельцу.",
  qf_no_scope: "Хадисы к аяту: ключу Quran.Foundation не открыт доступ к хадисам. Его включают в кабинете Quran.Foundation.",
  qf_not_configured: "Хадисы к аяту: не подключён ключ Quran.Foundation.",
  translate_too_long: "Для перевода текст длинноват (больше 60 000 знаков): выберите меньше аятов или сделайте выжимку.",
  translate_failed: "Перевод не получился. Попробуйте ещё раз.",
  refused: "ИИ отказался работать с этим текстом.",
  say_strayed: "Нейросеть слишком изменила слова, поэтому её текст не взят. Попробуйте ещё раз или поправьте руками.",
  say_too_long: "Текст для диктора слишком длинный: уберите часть.",
  say_empty: "Текст для диктора пустой.",
};

async function api(path, opts = {}) {
  const go = () => fetch(`/api${path}`, { ...opts, headers: { "Content-Type": "application/json", "X-Telegram-Init-Data": initData, ...(opts.headers || {}) } });
  let res;
  try { res = await go(); } catch (e) {
    // Обрыв сети (на iPhone «Load failed»): чтение пробуем ещё раз, а вместо английского «Load failed» — понятные слова (Mi 2026-12-20).
    if (opts.signal?.aborted) throw e;
    if ((opts.method || "GET") === "GET") { await new Promise((ok) => setTimeout(ok, 700)); try { res = await go(); } catch { /* ниже */ } }
    if (!res) throw new Error("Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.");
  }
  return apiBody(res);
}
/**
 * Настройки экрана (/quran/config): ответ на запрос, который index.html отправил сразу при открытии, пока грузились
 * модули (Mi 2026-12-21: «грузится по 2–3 секунды»). Не тот адрес или обрыв сети — обычный запрос, с повтором.
 */
function earlyConfig(path) {
  const e = window.__qcfg;
  window.__qcfg = null;
  if (!e || e.path !== path || e.init !== initData) return api(path);
  return e.res.then(apiBody, () => api(path));
}
async function apiBody(res) {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(body.error === "bad_ranges" && body.detail ? body.detail : ERRORS[body.error] || body.detail || "Что-то пошло не так");
    err.code = body.error;
    throw err;
  }
  return body;
}
/** «Подсветка слова» is offered only for reciters whose words have times at Quran.Foundation. */
const hlAvailable = () => Boolean(S.cfg?.reciters?.find((r) => r.id === $("reciter").value)?.hl);
function hlRow() { $("hlRow").classList.toggle("hidden", !hlAvailable()); }
function toast(msg) { if (tg?.showAlert) tg.showAlert(msg); else alert(msg); }
function showBusy(text) { $("busyText").textContent = text; $("busy").classList.remove("hidden"); }
function hideBusy() { $("busy").classList.add("hidden"); }
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const haptic = () => tg?.HapticFeedback?.selectionChanged?.();
function fmt(sec) { const s = Math.round(sec); return s >= 60 ? `${Math.floor(s / 60)} мин ${s % 60} с` : `${s} с`; }

// ---------- ayah rows ----------
const maxOf = (surah) => S.cfg.surahs[surah - 1]?.ayahs ?? 1;
let drum = null;
// Карточки своих стилей в ленте единого экрана: «own~<id>»; «Последний вариант», раз показанный, остаётся до закрытия страницы.
const OWN_PRE = "own~";
let lastCard = false;
// Единый экран (Mi 2026-12-18): A — данные карточек (frame.js), screen — сам экран (screen.js); null на прежней странице.
let A = null, screen = null, openEditorFn = null, logoShow = () => {}, themesAsked = false, framesT = 0, pgUnback = null, stdNew = false;
/** Аяты поменяли снаружи (своя запись, темы): колёса, полоска времени и строка наверху экрана. */
const renderRows = () => { drum?.refresh(); if (screen) { screen.refreshTL(true); screen.flags(); } };
const count = () => S.rows.reduce((s, r) => s + (r.to - r.from + 1), 0);
/** «Аль-Бакара 1» or «Аль-Бакара 1–5»: the first chosen fragment, put into the title until the user writes their own. */
function autoTitle() {
  const r = S.rows[0];
  if (!r) return "";
  return `${S.cfg.surahs[r.surah - 1]?.name ?? ""} ${r.from}${r.to > r.from ? `–${r.to}` : ""}`.trim();
}
function fillTitle() {
  const v = $("titleText").value.trim();
  // Only our own text follows the ayahs; once the user changes it, it stays theirs. Our text follows them while the
  // title is hidden too: a factory post 31–40 opened after post 1–30 must not show «1–30» when the title goes on.
  if (!v || v === S.titleAuto) { S.titleAuto = autoTitle(); $("titleText").value = S.titleAuto; }
}
const topicOn = () => Boolean(S.cfg?.ayahThemes) && $("topicOn").checked;
/**
 * Темы в разметке, из которой человек выбрал тему в поиске (Mi 2026-12-19): руку или отрывки аз-Зухайли. По ней идут
 * подпись «Тема» в ролике и рамки «Текста аятов»; null, пока темы не загружены.
 */
const themeList = () => themesBySrc(S.themeData, S.topicSrc);
/** Подпись под тумблером: «Лицемеры → Призыв поклоняться…»; темы грузятся один раз, когда тумблер включён. */
function paintTopics() {
  if (!S.cfg?.ayahThemes) return;
  if (!topicOn()) { $("topicHint").textContent = ""; return; }
  if (!themeList()) {
    $("topicHint").textContent = "…";
    loadThemes(api).then((d) => { S.themeData = d; paintTopics(); summary(); }).catch(() => { $("topicHint").textContent = ""; });
    return;
  }
  const names = rowTopics(themeList(), S.rows);
  const by = { zuhayli: " · по аз-Зухайли", qul: " · подтемы" }[S.topicSrc] || "";
  $("topicHint").textContent = names.length > 1 ? `Меняется: ${names.join(" → ")}${by}` : names[0] ? names[0] + by : "";
}
function changed() {
  haptic();
  // Other ayahs (or the basmala switched): ▶ starts over with the new choice.
  if (S.listening) stopReciter();
  fillTitle();
  paintTopics();
  refreshAyahs(true);
  const n = count();
  const over = n > S.cfg.maxAyahs;
  $("count").textContent = `${n} / ${S.cfg.maxAyahs}`;
  $("countWarn").textContent = over ? `Не больше ${S.cfg.maxAyahs} аятов в одном ролике.` : "";
  $("countWarn").classList.toggle("hidden", !over);
  tafsirStale();
  summary();
}
function ranges() { return S.rows.map((r) => ({ surah: r.surah, from: r.from, to: r.to })); }
/** Fragments set from outside (the ayahs of an own recording): at most the reel's limits, then the usual refresh. */
/**
 * Аяты темы из поиска встают в фрагмент, который сейчас правят колёса (или в последний), остальные фрагменты остаются:
 * так в один ролик собираются темы из разных мест Корана (Mi 2026-12-19, пример: Адам, Муса).
 */
function themeToRow(r) {
  const d = screen?.drum || drum;
  if (!d || !r) { if (r) setRows([r]); return; }
  const i = Math.min(d.current(), S.rows.length - 1);
  const next = themeInto(S.rows, i, r, S.cfg.maxAyahs);
  if (!next) { toast(`Не больше ${S.cfg.maxAyahs} аятов в одном ролике.`); return; }
  d.setRange(next[i]);
  if (!screen) renderRows();
}
function setRows(rs) {
  const out = capRows(rs, S.cfg.maxAyahs);
  if (!out.length) return;
  S.rows = out;
  renderRows();
  changed();
  savePrefsSoon();
}
/**
 * «Поставить чтецом» у своей записи (Mi 2026-12-23; раньше чтецом её ставила кнопка «Готово», и чтец ролика менялся без
 * ведома человека): она выбрана чтецом, перевод и остальное как обычно.
 */
/** Своя запись (как её отдаёт сервер) — строкой «Кто читает», тем же видом, что в /config (с обложкой). */
function recEntry(rec) {
  const ranges = rec.ranges || [];
  return {
    id: rec.reciter, title: rec.name || rec.nameAr || rec.title || "Своя запись", ar: rec.nameAr || rec.name || "", own: true, hl: true, rec: true,
    recId: rec.id, ranges, surahs: [...new Set(ranges.map((r) => r.surah))], cover: rec.cover || null, duration: rec.duration ?? null,
  };
}
function useRecording(rec) {
  const entry = recEntry(rec);
  const other = missingAyahs(entry, S.rows).length > 0;
  // У поста «Контент-завода» аяты свои: запись других аятов его чтецом не встаёт.
  if (other && FZ?.cards()) { screen?.toast("В этой записи нет аятов поста"); return; }
  S.cfg.reciters = [entry, ...S.cfg.reciters.filter((r) => r.id !== entry.id)];
  fillSelect("reciter", S.cfg.reciters, entry.id);
  // Выбранные аяты в записи есть — они остаются; нет — встают аяты записи: другие она прочитать не может.
  if (other) setRows(entry.ranges);
  pickReciter(entry.id);
}

// ---------- чтеца выбирает только человек (Mi 2026-12-23: «чтобы не было, что сам подставил») ----------
/** Чтеца выбрали: нажатие в «Кто читает», «Поставить чтецом» у своей записи, запись коллекции. Других путей сменить его нет. */
function pickReciter(id) {
  S.recPicked = true;
  S.recLost = "";
  $("reciter").value = id;
  $("reciter").dispatchEvent(new Event("change"));
  savePrefsSoon();
}
/**
 * Показать запомненный выбор. Чтеца больше нет в списке (запись убрали, скрыли) — другого вместо него не ставим: строка
 * просит «Выберите чтеца», сборка ждёт выбора, а запомненный чтец не затирается и вернётся, если вернётся в список.
 */
function showReciter(id) {
  if (!id) return;
  const has = [...$("reciter").options].some((o) => o.value === id);
  if (has) $("reciter").value = id;
  S.recLost = has ? "" : id;
}
/** Чтец не выбран: вместо сборки и «Послушать» открываем «Кто читает». */
function reciterMissing() {
  if (!S.recLost) return false;
  (screen ? screen.toast : toast)("Прежнего чтеца нет в списке. Выберите, кто будет читать.");
  $("reciterField").click();
  return true;
}

/**
 * Шторка «Своя запись» закрыта: свои записи в «Кто читает» — как на сервере (Mi 2026-12-17: запись, убранную там
 * крестиком или «Убрать повтор», страница держала в списке выбранной, без обложки, а её настройки давали «Что-то пошло
 * не так»; принятые из «На проверку» появлялись только после перезахода). Выбранную убрали — просим выбрать чтеца.
 */
async function syncRecs() {
  let data;
  try { data = await api("/quran/recs"); } catch { return; }
  const mine = (data.recordings || []).filter((x) => x.status === "ready").slice(0, 30).map(recEntry);
  const cur = S.recLost || $("reciter").value;
  const { list, next } = syncRecList(S.cfg.reciters, mine, cur);
  S.cfg.reciters = list;
  fillSelect("reciter", S.cfg.reciters, next);
  const lost = S.recLost;
  showReciter(cur);
  if (S.recLost !== lost) $("reciter").dispatchEvent(new Event("change"));
  else paintReciters();
}

/** Запись из коллекции «Аяты по темам»: чтецом (в «Кто читает», пока выбрана) и её аяты в шаг 1. */
function useCollected(item) {
  const ranges = item.ranges || [];
  const entry = { id: item.reciter, title: item.name || item.nameAr || item.title || "Запись из коллекции", ar: item.nameAr || item.name || "", own: true, hl: true, rec: true, col: true, colId: item.id, ranges, surahs: [...new Set(ranges.map((r) => r.surah))], cover: item.cover };
  S.cfg.reciters = [entry, ...S.cfg.reciters.filter((r) => r.id !== entry.id && !(r.col && r.id !== entry.id))];
  fillSelect("reciter", S.cfg.reciters, entry.id);
  setRows(ranges);
  pickReciter(entry.id);
}

// ---------- text, audio, tafsir ----------
// The text of the chosen ayahs is loaded ahead, as soon as they are chosen, so «Текст аятов» opens at once.
// One request at a time for one choice: a click while it is on its way waits for that same request.
let ayahsReq = null;
/** What the reel's timeline is counted from: the same body for the editor's timeline and the length under the steps. */
function timelineBody() {
  return JSON.stringify({
    ranges: ranges(), translation: $("translation").value || trValue(), basmala: $("basmala").checked, reciter: $("reciter").value,
    read: readEff(), show: $("show").value, trWhen: S.trWhen, trVoice: S.trVoice, narrator: readEff() !== "ar" && S.trVoice === "tts" ? S.tf.vp : undefined,
    subtitles: { trOn: true, trText: $("trText").checked, num: $("numOn").checked, hl: hlAvailable() && $("hlOn").checked, learn: $("learnOn").checked },
  });
}
/**
 * The reel's length as the render will have it (Mi 2026-12-12: «7 аятов 33 секунды, хотя разные настройки с басмалой, разные
 * чтецы»): the server counts it from the chosen reciter's real files (the timeline), with the basmala and the read
 * translation. Until it answers, the estimate by the letters stands.
 */
let lenTimer = 0, lenAsked = "", lenPending = "";
/**
 * Посчитанная длина последнего выбора хранится в телефоне, как и текст аятов: при следующем открытии полоска времени
 * сразу точная, без скачка от прикидки к точной длине. Не для своих чтецов и записей (их нарезка может поменяться).
 */
const KEPT_LEN = "quran-timeline-1";
const ownReciterIn = (body) => /"reciter":"(own|rec|col)\./.test(body);
function refreshLength() {
  let body;
  try { body = timelineBody(); } catch { return; } // the page is not ready yet
  if (!S.cfg) return;
  // Тот же выбор уже ждёт своей очереди: повторный вызов его не откладывает. Раньше каждая перерисовка при открытии
  // сдвигала запрос ещё на 0,7 с, и полоска времени получала точную длину через 1–2 с после экрана.
  if (body === lenAsked || body === lenPending || S.real?.body === body || !S.rows?.length) return;
  const kept = recall(KEPT_LEN);
  if (kept?.body === body && kept.sec > 0 && kept.data) {
    S.real = kept;
    queueMicrotask(() => { if (S.real === kept && timelineBody() === body) { summary(); screen?.refreshTL(false); } });
    return;
  }
  clearTimeout(lenTimer);
  lenPending = body;
  // Пока страница открывается, длина спрашивается сразу (ожидание нужно, только пока крутят колёса).
  lenTimer = setTimeout(() => {
    lenPending = "";
    lenAsked = body;
    api("/quran/timeline", { method: "POST", body }).then((r) => {
      if (r?.duration > 0) {
        S.real = { body, sec: Math.round(r.duration), rec: Number(r.recSec) || 0, tr: Number(r.trSec) || 0, data: r };
        if (!ownReciterIn(body)) remember(KEPT_LEN, S.real);
        if (timelineBody() === body) { summary(); screen?.refreshTL(false); }
      }
    }).catch(() => {}).finally(() => { if (lenAsked === body) lenAsked = ""; });
  }, S.opened ? 700 : 0);
}
/** Seconds of the reel without the tafsir: the counted length when it is for the choice on screen, else the estimate. */
const lenSec = () => { try { return S.real?.body === timelineBody() ? S.real.sec : S.estSec; } catch { return S.estSec; } };

function ayahsBody() {
  // The reciter too: an own reciter's ayahs read on without a stop come marked (`joined`), «Текст аятов» shows them together.
  return JSON.stringify({ ranges: ranges(), translation: $("translation").value || trValue(), basmala: $("basmala").checked, read: readEff(), reciter: $("reciter").value, peek: true });
}
/**
 * Текст последних открытых аятов хранится в телефоне: при следующем открытии карточка показывает аят сразу, не дожидаясь
 * сервера (Mi 2026-12-21: «грузится по 2–3 секунды»). Только для того же выбора (тело запроса совпадает) и не для своих
 * чтецов и записей: у них склейки аятов могут поменяться после новой нарезки.
 */
// Ответ сервера поменял вид — новая метка, и старые копии не берутся.
const KEPT_AYAHS = "quran-ayahs-1";
const keptAyahs = (body) => { const k = recall(KEPT_AYAHS); return k?.body === body && Array.isArray(k.ayahs) && k.ayahs.length ? k : null; };
const keepAyahs = (body, r) => { if (Array.isArray(r?.ayahs) && r.ayahs.length && !ownReciterIn(body)) remember(KEPT_AYAHS, { body, ayahs: r.ayahs, estSec: r.estSec }); };
async function loadAyahs() {
  if (S.ayahs) return S.ayahs;
  const body = ayahsBody();
  const kept = keptAyahs(body);
  if (kept) {
    S.ayahs = kept.ayahs; S.estSec = kept.estSec;
    // Перерисовка — после того, кто спросил текст (как и с ответом сервера, который приходит позже).
    queueMicrotask(() => { if (S.ayahs === kept.ayahs) { paintPins(); summary(); screen?.refreshTL(false); } });
    return S.ayahs;
  }
  if (ayahsReq?.body !== body) {
    const req = { body, p: null };
    req.p = api("/quran/ayahs", { method: "POST", body }).then((r) => {
      keepAyahs(body, r);
      // The choice may have changed while the text was on its way: then it is not this choice's text.
      if (ayahsReq === req && ayahsBody() === body) { S.ayahs = r.ayahs; S.estSec = r.estSec; paintPins(); summary(); screen?.refreshTL(false); }
      return r.ayahs;
    }).finally(() => { if (ayahsReq === req) ayahsReq = null; });
    ayahsReq = req;
  }
  return ayahsReq.p;
}
let aheadTimer = null, aheadPending = false;
function loadAyahsAhead() {
  // Пока страница открывается, повторные вызовы не откладывают уже назначенный запрос текста.
  if (aheadPending && !S.opened) return;
  clearTimeout(aheadTimer);
  aheadPending = true;
  aheadTimer = setTimeout(() => { aheadPending = false; if (!S.ayahs && S.cfg) loadAyahs().catch(() => {}); }, S.opened ? 400 : 0);
}
async function showAyahs() {
  // Nothing on screen: there is nothing to preview.
  if (!$("subsOn").checked && !$("trOn").checked) return toast("Включите аят или перевод на экране.");
  // The popularity of ayahs counts the text opened, not the text loaded ahead.
  api("/quran/opened", { method: "POST", body: JSON.stringify({ ranges: ranges() }) }).catch(() => {});
  themesForFrames();
  if (S.ayahs) { S.preview = true; drawAyahs(); return; }
  showBusy("Загружаю аяты…");
  try { await loadAyahs(); S.preview = true; drawAyahs(); } catch (e) { toast(e.message); } finally { hideBusy(); }
}
/** The themes for the frames of «Текст аятов»: loaded once, the open text is framed as soon as they come. */
function themesForFrames() {
  if (!S.cfg?.ayahThemes || S.themeData) return;
  loadThemes(api).then((d) => { S.themeData = d; if (S.preview) drawAyahs(); }).catch(() => {});
}
/**
 * «Текст аятов» stays open while the switches change and shows what will be on screen: the Arabic, the
 * translation or both (просьба владельца 2026-12-11); with both off it closes. `reload`: the text itself changed.
 */
async function refreshAyahs(reload) {
  if (reload) { S.ayahs = null; if (ayahsReq?.body !== ayahsBody()) ayahsReq = null; loadAyahsAhead(); }
  if (!S.preview) return;
  if (!$("subsOn").checked && !$("trOn").checked) { foldAyahs(false); return; }
  if (!S.ayahs) { try { await loadAyahs(); } catch (e) { toast(e.message); return; } }
  drawAyahs();
}
/**
 * «Текст аятов»: the Arabic and the translation lines are always drawn; the switches fold and unfold them softly
 * (height and fade, like the other folding settings), and the whole block opens and closes the same way.
 */
let drawn = null;
function line(cls, text) {
  const w = el("div", `qln ${cls}-ln`);
  w.append(el("div", cls, text));
  return w;
}
/**
 * The ayah's number after its last part, as in the mushaf and the reel: the end-of-ayah ornament of Noto Naskh Arabic
 * (the reel's font, drawn as a picture `fonts/ayah-mark.svg`) with Arabic digits in its middle.
 */
function numMark(key) {
  const n = String(key).split(":")[1] ?? "";
  const digits = n.replace(/[0-9]/g, (d) => String.fromCharCode(0x0660 + Number(d)));
  const m = el("span", n.length > 2 ? "anum n3" : "anum");
  m.append(el("span", "anum-d", digits));
  // «Знак номера» (Mi 2026-12-13): all signs are drawn, the list shows the chosen one (`.mk-mushaf` / `.mk-rosette` on the box).
  // The mushaf's sign is the digits in its font, which draws its own ornament around them, as in the reel.
  // «Узор» (Mi 2026-12-16): the ready glyph of the number in our font (U+E000 + number), the same as the reel draws.
  const box = el("span", "anum-w");
  box.append(m, el("span", "anum-m", digits), el("span", "anum-r", rosetteChar(n)));
  return box;
}
/** «Узор»: the character of number n in Firdaws Ayah Rosette (scripts/ayah-rosette-font.py), 1…286. */
function rosetteChar(n) {
  const k = Number(n);
  return k >= 1 && k <= 286 ? String.fromCodePoint(0xE000 + k) : "";
}
let drawnSplit = null, drawnJoin = null;
/**
 * The ayahs in runs: an ayah marked `joined` (the reciter read on into the next one) and the next go together, as the
 * reel puts them (`reciteAyahs`): not when only the translation is read, nor when it is read after each sentence.
 */
function joinedRuns(ayahs, together = true) {
  const out = [];
  ayahs.forEach((a, i) => { if (i && together && ayahs[i - 1].joined) out[out.length - 1].push(a); else out.push([a]); });
  return out;
}
/** Joined ayahs are one block in the reel now: the reciter is heard and the translation is not read after each sentence. */
function joinTogether() {
  const read = readEff();
  return read !== "tr" && !(read === "both" && S.trWhen === "part");
}
/** An Arabic line; an inner ayah number of a joined block («۝٣» in the text) is drawn as the chosen sign, as in the reel. */
function arLine(text) {
  const w = line("ar", "");
  const box = w.firstChild;
  const bits = String(text).split(/\s*\u06DD([\u0660-\u0669]+)/);
  bits.forEach((b, k) => {
    if (k % 2 === 0) { if (b) box.append(b); return; }
    box.append(" ", numMark(`0:${b.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))}`), " ");
  });
  return w;
}
/** One ayah (or a joined block) in a card: whole, or in the same parts as the reel, each with its piece of translation. */
function drawAyah(card, a, split) {
  const cut = split === "parts" ? a.sents ?? a.parts : a.parts;
  if (split && cut && cut.ar.length > 1) {
    cut.ar.forEach((p, i) => {
      const row = el("div", "qpart");
      const ln = arLine(p);
      if (i === cut.ar.length - 1) ln.firstChild.append(" ", numMark(a.key));
      row.append(el("span", "pn", String(i + 1)), ln);
      if (cut.tr[i]) row.append(line("tr", cut.tr[i]));
      card.append(row);
    });
  } else {
    const ln = arLine(a.ar);
    ln.firstChild.append(" ", numMark(a.key));
    card.append(ln);
    if (a.tr) card.append(line("tr", a.tr));
  }
}
let drawnThemes = null;
/** The theme list when «Текст аятов» frames the ayahs by theme: only where «Аяты по темам» is open. */
const themeFrames = () => (S.cfg?.ayahThemes && themeList()) || null;
/**
 * «Текст аятов» по темам (Mi 2026-12-17): the cards of one theme lie on their own backing in a thin frame, the theme's
 * name written right on its top line (the line breaks for it, as a fieldset's legend). Without the themes: cards as before.
 */
function framedByTheme(list, cards) {
  const themes = themeFrames();
  list.classList.toggle("themed", Boolean(themes));
  if (!themes) { list.append(...cards.map((c) => c.card)); return; }
  for (const run of themeRuns(themes, cards.map((c) => c.key))) {
    const frame = el("fieldset", "qtheme");
    if (run.name) frame.append(el("legend", "", run.name));
    const inner = el("div", "qtheme-in");
    inner.append(...run.items.map((i) => cards[i].card));
    frame.append(inner);
    list.append(frame);
  }
}
function drawAyahs() {
  const ar = $("subsOn").checked, tr = $("trOn").checked;
  const box = $("ayahs");
  box.classList.toggle("no-num", !$("numOn").checked);
  box.classList.toggle("mk-mushaf", S.numMark !== "ring" && S.numMark !== "rosette");
  box.classList.toggle("mk-rosette", S.numMark === "rosette");
  box.classList.toggle("no-ar", !ar);
  box.classList.toggle("no-tr", !tr);
  const split = $("show").value !== "ayah" ? $("show").value : false;
  // Joined ayahs are drawn as the reel builds them: with the inner number only when numbers are shown.
  const join = `${joinTogether()}|${$("numOn").checked}`;
  if (drawn !== S.ayahs || drawnSplit !== split || drawnJoin !== join || drawnThemes !== themeFrames()) {
    // Only «Разбить на предложения» changed: the same text is cut at once (no request) and the parts slide in one by one.
    const resplit = drawn === S.ayahs && drawnSplit !== null && drawnSplit !== split;
    drawn = S.ayahs; drawnSplit = split; drawnJoin = join; drawnThemes = themeFrames();
    const list = $("ayahsIn"); list.innerHTML = "";
    // The cards in order, each with the key of its first ayah: the themes frame them below.
    const cards = [];
    for (const group of joinedRuns(S.ayahs ?? [], joinTogether())) {
      const block = group.length > 1 ? group[0].block?.[$("numOn").checked ? "num" : "plain"] : null;
      if (!block) {
        for (const a of group) { const card = el("div", "qayah"); card.append(el("div", "k", a.key)); drawAyah(card, a, split); cards.push({ key: a.key, card }); }
        continue;
      }
      // Ayahs the reciter read on without a stop (Mi 2026-12-16): one card exactly as the reel's frame, one Arabic text
      // with the inner number and one translation, cut into the same parts (the server cuts the block as the reel does).
      const card = el("div", "qayah joined");
      const last = group[group.length - 1];
      card.append(el("div", "k", `${group[0].key}–${last.key.split(":")[1]} *`));
      drawAyah(card, { ...block, key: last.key }, split);
      card.append(el("div", "jnote", "* Чтец прочитал аяты вместе, без остановки: в ролике они в одном кадре"));
      cards.push({ key: group[0].key, card });
    }
    framedByTheme(list, cards);
    if (resplit && !reduceMotion()) {
      list.querySelectorAll(split ? ".qpart" : ".qayah > .qln").forEach((r, i) => r.animate?.(
        [{ opacity: 0, transform: "translateY(14px)", filter: "blur(3px)" }, { opacity: 1, transform: "none", filter: "none" }],
        { duration: 420, delay: Math.min(i, 8) * 70, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" }));
    } else if (!box.classList.contains("hidden") && box.classList.contains("open")) list.animate?.([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: reduceMotion() ? 0 : 260, easing: "cubic-bezier(.2,.8,.2,1)" });
  }
  foldAyahs(ar || tr);
}
const reduceMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
/** Opens or closes the block softly; `hidden` only after it has folded, so nothing jumps. */
function foldAyahs(open) {
  const box = $("ayahs");
  clearTimeout(box._t);
  if (open) {
    box.classList.remove("hidden");
    void box.offsetHeight; // the folded state is drawn first, so the opening is seen
    box.classList.add("open");
  } else {
    box.classList.remove("open");
    box._t = setTimeout(() => box.classList.add("hidden"), reduceMotion() ? 0 : 320);
  }
}
function globalAyah(surah, ayah) {
  let n = 0;
  for (let i = 0; i < surah - 1; i++) n += S.cfg.surahs[i].ayahs;
  return n + ayah;
}
/** The chosen ayahs as «2:255» keys, in order (the basmala line is not read by the reciter here). */
function ayahKeys() { return S.rows.flatMap((r) => Array.from({ length: r.to - r.from + 1 }, (_, i) => `${r.surah}:${r.from + i}`)); }

/**
 * ▶ at the start of the reciter's row (Mi 2026-12-16, «как в магнитофоне»): the reciter reads every chosen ayah, one after
 * another, in the order they were chosen (Mi 2026-12-15: Фатиха 1–7 plays 1…7; fragments 1, 3, 7 play 1, 3, 7), with
 * the isti'adha and the basmala first when they are checked, as the reel starts. The button turns into ❚❚ (pause);
 * pressed again it goes on from the same place; at the end it is ▶ again. No player is shown.
 * An ayah that cannot be loaded (an own reciter without that surah cut yet) is skipped, the rest still play.
 * The files come from the shared base (the first listen fetches them there once), so coming back to a reciter heard
 * before downloads nothing new.
 */
const ICON_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 4.8v14.4a.8.8 0 0 0 1.2.7l11.3-7.2a.8.8 0 0 0 0-1.4L8.7 4.1a.8.8 0 0 0-1.2.7z"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4.5" width="4" height="15" rx="1.4"/><rect x="14" y="4.5" width="4" height="15" rx="1.4"/></svg>';
/** The button's look: ▶ when nothing plays or it is paused, ❚❚ while the reciter reads. */
function paintListen(state = "idle") {
  const b = $("listen");
  const playing = state === "playing";
  b.innerHTML = playing ? ICON_PAUSE : ICON_PLAY;
  b.classList.toggle("on", state !== "idle");
  b.setAttribute("aria-pressed", String(playing));
  b.setAttribute("aria-label", playing ? "Пауза" : state === "paused" ? "Продолжить" : "Послушать выбранные аяты");
  screen?.listenState(playing);
}
function listenToggle() {
  const run = S.listening;
  if (!run && reciterMissing()) return;
  if (!run) return listen();
  haptic();
  if (run.paused) { run.resume(); paintListen("playing"); }
  else { run.pause(); paintListen("paused"); }
}
/** What ▶ plays: the isti'adha (its file) and the basmala (1:1) when checked, then the chosen ayahs. */
function listenList() {
  const list = ayahKeys().map((k) => ({ k }));
  const r0 = S.rows[0];
  if ($("basmala").checked && basmalaBefore(r0)) list.unshift({ k: "1:1", basmala: true });
  if (istiadhaOn()) list.unshift({ k: "istiadha" });
  return list;
}
function listen() {
  haptic();
  screen?.pause();
  const reciter = $("reciter").value;
  const list = listenList();
  const together = joinTogether();
  // Все куски звучат как один файл, как дорожка ролика (Mi 2026-12-16): следующие скачиваются заранее и встают встык
  // через Web Audio, тихие края обрезаны как при сборке, между аятами та же пауза, связанные аяты без шва.
  // Не скачался аят (свой чтец без этой суры) — он пропускается, остальные играют.
  const load = (i) => {
    const x = list[i];
    if (x.k === "istiadha") return istiadhaUrl(reciter).then((u) => u ? { url: u, fade: stopFadeOn() } : Promise.reject(new Error("нет аузу")));
    // Сбой сети или источника: ещё одна попытка через секунду; «не нарезан» у своего чтеца повторять незачем.
    const get = () => api(`/quran/recitation?reciter=${encodeURIComponent(reciter)}&key=${encodeURIComponent(x.k)}`);
    return get().catch((e) => e.code === "not_cut" ? Promise.reject(e) : new Promise((ok) => setTimeout(ok, 1000)).then(get)).then((r) => {
      const [s, a] = x.k.split(":").map(Number);
      // Связка только с соседним аятом той же суры, и только там, где ролик тоже связывает.
      const joined = Boolean(r.joined) && together && list[i + 1]?.k === `${s}:${a + 1}`;
      // Своя запись: пауза самого чтеца из файлов, без нашей обрезки и 0,7 с (как ролик, Mi 2026-12-17).
      return isRecReciter(reciter) ? { url: r.url, joined, trim: false, gap: 0 } : { url: r.url, joined, fade: stopFadeOn() };
    });
  };
  let failed = false;
  const run = playSeamless(list.length, {
    load,
    el: $("player"),
    onSkip: (e, i) => {
      if (S.listening !== run || list[i].k === "istiadha" || failed) return;
      // Своя запись без басмалы (запись с середины суры): басмала просто не звучит, как и в ролике, окна нет.
      if (list[i].basmala && e?.code === "not_cut") return;
      failed = true;
      toast(e?.code === "not_cut" ? `Аят ${list[i].k} у этого чтеца ещё не нарезан: пропускаю его.`
        : /[а-яё]/i.test(e?.message ?? "") ? e.message : "Не получилось загрузить чтение.");
    },
    onEnd: () => { if (S.listening === run) { S.listening = null; paintListen("idle"); } },
  });
  S.listening = run;
  paintListen("playing");
  markHeard(reciter);
}
/** «Сверка» в «Послушать нарезку» своей записи: чтецы страницы и чтец шага 1 (берутся в момент открытия плеера). */
function verifyFrom() { return { reciters: () => S.cfg.reciters, reciter: () => $("reciter").value, tip: (t) => (screen ? screen.toast : toast)(t) }; }
function stopReciter() { const run = S.listening; S.listening = null; run?.stop(); paintListen("idle"); }

/**
 * «Начать с аузу» (Mi 2026-12-16): the reciter's own isti'adha. Not every reciter has one (own reciters and recordings
 * never): then the checkbox is greyed (a tap says why) and the reel starts with the ayahs.
 */
const istiadhaCache = new Map();
function istiadhaUrl(reciter) {
  if (!istiadhaCache.has(reciter)) {
    const p = String(reciter).startsWith("own.") ? Promise.resolve(null)
      : api(`/quran/istiadha?reciter=${encodeURIComponent(reciter)}`).then((r) => r.url || null).catch(() => { istiadhaCache.delete(reciter); return null; });
    istiadhaCache.set(reciter, p);
  }
  return istiadhaCache.get(reciter);
}
/** Whether the reciter has an isti'adha: true / false, or undefined while it is being checked. */
S.istiadhaHas = undefined;
function istiadhaOn() { return $("istiadha").checked && S.istiadhaHas !== false; }
/**
 * «Затихание на стыках» (Mi 2026-12-20; вечером того же дня у всех и включено по умолчанию): где чтец остановился и
 * дальше пауза, конец аята затихает, а не обрывается, а начало после паузы плавно входит. `S.stopFade` = { on, db, sec,
 * inSec } (сохраняется в настройках; нет — значения по умолчанию); в ролик, ▶ у чтеца и полоску идёт { db, sec, inSec }
 * или null (выключено).
 */
const FADE_DEF = { on: true, db: 30, sec: 0.3, inSec: 0.1 };
function stopFadeOn() {
  const f = { ...FADE_DEF, ...(S.stopFade || {}) };
  return f.on ? { db: f.db, sec: f.sec, inSec: f.inSec } : null;
}
/** Сохранённое до «затухания в начале» (без inSec): прежняя длина по умолчанию 0,5 с становится новой 0,3 с. */
function fadeFromPrefs(f) {
  const out = { ...FADE_DEF, ...f };
  if (f.inSec === undefined && f.sec === 0.5) out.sec = FADE_DEF.sec;
  return out;
}
function checkIstiadha() {
  const reciter = $("reciter").value;
  S.istiadhaHas = String(reciter).startsWith("own.") ? false : undefined;
  paintIstiadha();
  if (S.istiadhaHas === false) return;
  istiadhaUrl(reciter).then((u) => { if ($("reciter").value === reciter) { S.istiadhaHas = Boolean(u); paintIstiadha(); } });
}
function paintIstiadha() {
  const off = S.istiadhaHas === false;
  $("istiadhaRow").classList.toggle("off", off);
  $("istiadha").disabled = off;
  $("istiadhaRow").title = off ? ISTIADHA_NONE : "";
  screen?.flags();
}
const ISTIADHA_NONE = "У этого чтеца нет записи аузу: ролик начнётся с аятов.";

// ---------- the project: the choice and the traces of work are kept in it ----------
/** The «Кто читает» row: the chosen reciter with his marks (word times, heard in the last 10 hours). */
function paintReciters() { paintReciterField($("reciterField"), S.cfg.reciters, S.recLost || $("reciter").value); }
function markHeard(reciter) {
  rememberHeard(reciter);
  paintReciters();
  S.heard.add(reciter);
  if (S.projectId) api("/quran/trail", { method: "POST", body: JSON.stringify({ projectId: S.projectId, reciter }) }).catch(() => {});
}
function showProject() {
  const t = $("projNo");
  t.textContent = S.projectNo ? `Проект ${S.projectNo}` : "";
  t.classList.toggle("hidden", !S.projectNo);
}

// «Прослушать перевод»: the narrator reads the translation of the chosen ayahs (kept, so a voice tried before is instant).
function stopTrListen() { S.trPlay = null; const a = $("trAudio"); a.pause(); a.onended = null; $("trNote").textContent = ""; $("trListenT").textContent = "Прослушать перевод"; $("trListen").classList.remove("again"); }
// «Эльмир Кулиев (запись)»: the recorded files of the chosen ayahs play one after another, nothing is voiced.
const kulievUrl = (n, rec) => rec === "kuliev1" ? `https://cdn.islamic.network/quran/audio/128/ru.kuliev-audio/${n}.mp3` : `https://cdn.islamic.network/quran/audio/320/ru.kuliev-audio-2/${n}.mp3`;
// Две записи перевода (Mi 2026-12-15 сравнивает, какая лучше режется): «Запись 2» по умолчанию, «Запись 1», затем диктор.
const TR_VOICES = { kuliev: "Запись 2", kuliev1: "Запись 1", tts: "Диктор" };
const TR_VOICE_NEXT = { kuliev: "kuliev1", kuliev1: "tts", tts: "kuliev" };
const recordedTr = () => S.trVoice === "kuliev" || S.trVoice === "kuliev1";
function showTrVoice(flip) {
  const b = $("trVoice"), t = b.querySelector("span");
  const set = () => { t.textContent = TR_VOICES[S.trVoice]; b.dataset.v = S.trVoice; $("readVoiceLink").classList.toggle("hidden", S.trVoice !== "tts"); };
  if (!flip || reduceMotion() || !b.animate) return set();
  b.animate([{ transform: "rotateX(0)" }, { transform: "rotateX(90deg)" }], { duration: 130, easing: "ease-in" }).onfinish = () => {
    set();
    b.animate([{ transform: "rotateX(-90deg)" }, { transform: "rotateX(0)" }], { duration: 170, easing: "cubic-bezier(.2,.8,.2,1)" });
  };
}
async function listenTranslation() {
  haptic();
  if (recordedTr()) {
    try {
      const ayahs = await loadAyahs();
      stopTrListen();
      const parts = ayahs.map((a) => ({ key: a.key, url: kulievUrl(a.n, S.trVoice) }));
      const run = { i: 0 };
      S.trPlay = run;
      const a = $("trAudio");
      $("trListenT").textContent = "Прослушать сначала"; $("trListen").classList.add("again");
      const step = () => {
        if (S.trPlay !== run) return;
        if (run.i >= parts.length) { $("trNote").textContent = "Прослушано"; return; }
        $("trNote").textContent = `Аят ${parts[run.i].key}`;
        a.src = parts[run.i].url; a.playbackRate = 1;
        a.onended = () => { run.i++; setTimeout(step, 400); };
        a.play().catch(() => toast("Нажмите «Прослушать перевод» ещё раз."));
      };
      step();
    } catch (e) { toast(e.message); }
    return;
  }
  try {
    await loadNarrator();
    if (!S.tf.vp?.voice) return pickNarrator();
    stopTrListen();
    showBusy(`Озвучиваю перевод (${narratorName()})…`);
    const r = await api("/quran/translation/voice", { method: "POST", body: JSON.stringify({ ranges: ranges(), translation: $("translation").value, basmala: $("basmala").checked, voice: S.tf.vp, projectId: S.projectId || undefined }) });
    hideBusy();
    const run = { i: 0 };
    S.trPlay = run;
    const a = $("trAudio");
    $("trListenT").textContent = "Прослушать сначала"; $("trListen").classList.add("again");
    const step = () => {
      if (S.trPlay !== run) return;
      if (run.i >= r.parts.length) { $("trNote").textContent = "Прослушано"; return; }
      $("trNote").textContent = `Аят ${r.parts[run.i].key}`;
      a.src = r.parts[run.i].url;
      a.playbackRate = r.rate || 1;
      a.onended = () => { const pause = r.parts[run.i]?.pause || 0; run.i++; setTimeout(step, pause * 1000); };
      a.play().catch(() => toast("Нажмите «Прослушать перевод» ещё раз."));
    };
    step();
  } catch (e) { hideBusy(); toast(e.message); }
}
/**
 * The narrator's voice («Диктор») for the play button under the timeline (Mi 2026-12-19): the same pieces as «Прослушать
 * перевод» (kept in the shared base: voiced once), asked only when ▶ is pressed and remembered for this choice for 50 min
 * (the links live an hour). Null when no narrator is chosen: the timeline then plays without the translation's voice.
 */
async function trNarration() {
  if (S.trVoice !== "tts" || readEff() === "ar") return null;
  await loadNarrator();
  if (!S.tf.vp?.voice) return null;
  const body = JSON.stringify({ ranges: ranges(), translation: $("translation").value, basmala: $("basmala").checked, voice: S.tf.vp, projectId: S.projectId || undefined });
  if (S.trNar?.body === body && Date.now() - S.trNar.at < 50 * 60e3) return S.trNar.r;
  const r = await api("/quran/translation/voice", { method: "POST", body });
  S.trNar = { body, r, at: Date.now() };
  return r;
}
// ---------- tafsir: after the ayahs, read by the narrator or the user, its text on screen ----------
const tfSlug = () => $("tafsir").value;
const tfInfo = () => S.cfg.tafsirs.find((t) => t.id === tfSlug());
/** The language of the text in the box: an Arabic tafsir translated by the AI is Russian (Mi 2026-12-19). */
function tfLang(text = tfText()) {
  const ar = (text.match(/[؀-ۿ]/g) || []).length, cyr = (text.match(/[Ѐ-ӿ]/g) || []).length;
  return ar + cyr ? (cyr >= ar ? "ru" : "ar") : tfInfo()?.lang || "ru";
}
/** «На русском (перевод ИИ)»: only Mi for now, for an Arabic tafsir and the hadiths (some have no Russian text). */
const tfCanRu = () => Boolean(S.cfg?.canTranslate) && (tfInfo()?.lang === "ar" || tfInfo()?.group === "sunnah");
const tfRuOn = () => tfCanRu() && $("tfRu").checked;
/** Which tafsir and ayahs the text in the box belongs to (and whether it is the Russian translation). */
const tfSig = () => `${tfSlug()}|${ranges().map((r) => `${r.surah}:${r.from}-${r.to}`).join(",")}${tfRuOn() ? "|ru" : ""}`;
const tfText = () => $("tafsirEdit").value.trim();
/** «Цитаты из тафсиров» (только владельцу): модуль страницы, если сервер их открыл. */
let Q = null;
const tfQuotes = () => S.tf.mode === "quotes" && !!Q;
/** «Языковой разбор аята» (Mi 2026-12-20, там же, где «Цитаты»): разбор по карточкам, текст ролика собирается из них. */
let AN = null;
const tfAna = () => S.tf.mode === "analysis" && !!AN;
/** Текст в поле собирает сама страница (цитаты или разбор), а не книга целиком; он русский. */
const tfOwnText = () => tfQuotes() || tfAna();
/**
 * Чей текст читает диктор и сборка: в режиме «Цитаты» текст русский (переводы цитат), поэтому голос и ролик
 * берут русский тафсир — выбранный, если он русский, иначе ас-Саади.
 */
const tfVoiceSlug = () => (tfOwnText() && tfLang() !== "ru" ? "tafsir-as-saadi-russian" : tfSlug());
const tfVoiceLang = () => (tfOwnText() ? "ru" : tfLang());
const tfMax = () => S.cfg.maxTafsirChars || 6000;
function tfRef() {
  return S.rows.map((r) => `${r.surah}:${r.from}${r.to > r.from ? `–${r.to}` : ""}`).join(", ");
}
/**
 * «Текст для диктора» (Mi 2026-12-23): диктор читает подготовленный текст — с ударениями, интонацией и без номеров чужого
 * списка. Сервер хранит его по самому тексту тафсира: поменяли текст — подготовка к нему уже своя. Здесь — то, что
 * страница о текстах уже знает: `plain` — слова, которые прозвучат и встанут в кадр, без знаков и пометок.
 */
const SY = { map: new Map(), wait: new Map(), t: 0 };
const sayKey = (text) => text.replace(/\s+/g, " ").trim();
const sayOf = (text = tfText()) => (S.tf.voice === "own" ? null : SY.map.get(sayKey(text)) || null);
const heard = (text = tfText()) => sayOf(text)?.plain || text;
/** Текст ещё никто не смотрел (или к нему добавили новый кусок): перед озвучкой его показываем. */
const unread = (s) => !s?.by || s.missing.length > 0;
function keepSay(text, r) {
  SY.map.delete(sayKey(text)); SY.map.set(sayKey(text), r);
  if (SY.map.size > 60) SY.map.delete(SY.map.keys().next().value);
}
function loadSay(text) {
  const k = sayKey(text);
  if (SY.map.has(k)) return Promise.resolve(SY.map.get(k));
  if (!SY.wait.has(k)) SY.wait.set(k, api("/quran/tafsir/say", { method: "POST", body: JSON.stringify({ text }) }).then((r) => { keepSay(text, r); return r; }).finally(() => SY.wait.delete(k)));
  return SY.wait.get(k);
}
/** Подготовка нынешнего текста подгружается, когда он перестал меняться. */
function saySoon() {
  clearTimeout(SY.t);
  const text = tfText();
  sayRow();
  if (!text || !S.cfg?.extras || !$("tafsirOn").checked || S.tf.voice === "own" || text.length > tfMax() || sayOf(text)) return;
  SY.t = setTimeout(() => loadSay(text).then(() => { if (tfText() === text) sayShown(); }, () => {}), 600);
}
const sayState = (s) => (!s ? "…" : !s.by ? "не подготовлен" : s.missing.length ? "есть новый кусок" : { ai: "подготовлен", hand: "поправлен", asis: "как есть" }[s.by]);
function sayRow() {
  const s = sayOf(), b = $("tfPrep");
  $("tfSayState").textContent = sayState(s);
  // Пока ответа нет, кнопка стоит как стояла: страница не прыгает.
  if (!tfText() || S.tf.voice === "own" || tfText().length > tfMax()) b.classList.add("hidden");
  else if (s) { b.classList.toggle("hidden", !unread(s)); b.querySelector("span").textContent = prepLabel(s); }
  voicedSoon();
}
const prepLabel = (s) => (s.missing.length ? "Подготовить новый кусок" : "Подготовить для диктора");
/** Слова диктора стали известны или поменялись: длина и строки на полоске считаются по ним. */
function sayShown() { sayRow(); tfMetaText(); summary(); screen?.refreshTL(false); }
async function sayPage({ text = tfText(), goLabel = "", onGo, start = false } = {}) {
  if (!text) return toast("Текста тафсира нет.");
  if (text.length > tfMax()) return toast(ERRORS.tafsir_too_long);
  stopListen();
  const slug = tfVoiceSlug();
  let state;
  showBusy("Открываю текст…");
  try { [state] = await Promise.all([loadSay(text), loadNarrator().catch(() => {})]); } catch (e) { toast(e.message); return; } finally { hideBusy(); }
  openSay({
    api, toast: (t) => (screen ? screen.toast(t) : toast(t)), haptic, text, state, start, ref: tfRef(), goLabel, onGo, secOf: (t) => tfSec(t),
    onState(r) {
      const was = sayOf(text)?.say ?? text, seen = heard(text);
      keepSay(text, r);
      // Запись прежнего текста больше не подходит: пост «Контент-завода» снова ждёт «Озвучить».
      if ((r.say ?? text) !== was) FZ?.saidChanged(text);
      if (tfText() === text) (seen !== r.plain ? sayShown : sayRow)();
    },
    freeVoice,
    async hear(plain, say) {
      if (!S.tf.vp?.voice) { pickNarrator(); throw new Error("Выберите голос диктора."); }
      VR.none.clear();
      return api("/quran/tafsir/voice", { method: "POST", body: JSON.stringify({ slug, text: plain, say, voice: S.tf.vp, ranges: ranges() }) });
    },
  });
}
/**
 * Озвученный тафсир (Mi 2026-12-23: «что делать после того, как озвучил, прослушал? Тут тупик какой-то… на предпросмотр
 * выйти… если перезагружу, куда уйдёт этот голос, который уже озвучил ElevenLabs»). Записи диктора хранит сервер, каждое
 * предложение отдельно, и ролик берёт их же. Здесь — ссылки на запись нынешнего текста нынешним голосом: с ними тафсир
 * звучит в предпросмотре, на золотом хвосте полоски. После перезагрузки страница сама спрашивает готовую запись
 * (`kept`: диктора сервер не зовёт, денег это не стоит). У постов «Контент-завода» свой учёт (factory.js).
 */
const VR = { map: new Map(), none: new Set(), t: 0, n: 0, shown: "" };
/** Ссылки на записи живут час: через 50 минут просим новые. */
const LINK_TTL = 50 * 60e3;
const voicedKey = (text = tfText()) => JSON.stringify([tfVoiceSlug(), sayKey(text), sayOf(text)?.say || "", S.tf.vp]);
/** Запись нынешнего текста (диктора или своя), null — ещё не озвучен. */
function voicedRec() {
  if (FZ || !S.cfg || !tfOn() || !tfText()) return null;
  if (S.tf.voice !== "own") return VR.map.get(voicedKey()) || null;
  return S.tf.ownUrl ? { id: `own${S.tf.ownId}`, parts: [{ url: S.tf.ownUrl, pause: 0 }], rate: 1, at: S.tf.ownUrl.startsWith("blob:") ? Infinity : S.tf.ownAt } : null;
}
function keepVoiced(key, r) {
  const rec = { id: VR.map.get(key)?.id || ++VR.n, parts: r.parts || [], rate: Number(r.rate) || 1, at: Date.now() };
  VR.map.delete(key); VR.map.set(key, rec); VR.none.delete(key);
  if (VR.map.size > 20) VR.map.delete(VR.map.keys().next().value);
  return rec;
}
const tafsirVoiceBody = (text, more) => JSON.stringify({ slug: tfVoiceSlug(), text, voice: S.tf.vp, ranges: ranges(), ...more });
/** Готовая запись нынешнего текста с сервера. Диктор не читает: нет записи — ошибка `not_voiced`. */
async function askVoiced() {
  const text = tfText(), key = voicedKey(text), had = VR.map.get(key);
  try { return keepVoiced(key, await api("/quran/tafsir/voice", { method: "POST", body: tafsirVoiceBody(text, { kept: true }) })); }
  catch (e) { if (e.code === "not_voiced" && VR.map.get(key) === had) { VR.map.delete(key); VR.none.add(key); } throw e; }
  finally { voicedShown(); }
}
/** Запись со свежими ссылками или null, если текст ещё не озвучен. */
async function voicedFresh() {
  const rec = voicedRec();
  if (!rec || Date.now() - rec.at < LINK_TTL) return rec;
  if (S.tf.voice !== "own") return askVoiced();
  await ownFromPrefs(S.tf.ownId);
  return voicedRec();
}
/** Текст, подготовка или голос поменялись: узнаём, есть ли к ним готовая запись. */
function voicedSoon() {
  clearTimeout(VR.t);
  voicedShown();
  if (FZ || S.tf.voice === "own" || !S.cfg || !tfOn() || !tfText() || tfText().length > tfMax() || !sayOf() || !S.tf.vp?.voice) return;
  const key = voicedKey();
  if (VR.map.has(key) || VR.none.has(key)) return;
  VR.t = setTimeout(() => { if (voicedKey() === key) askVoiced().catch(() => {}); }, 700);
}
const listenLabel = () => (S.tf.voice === "own" ? "Прослушать" : voicedRec() ? "Прослушать озвучку" : "Озвучить диктором");
/** Озвучен ли нынешний текст: на странице тафсира (выход в предпросмотр) и на полоске телефона (тафсир звучит на хвосте). */
function voicedShown() {
  const rec = voicedRec(), own = S.tf.voice === "own", id = String(rec?.id || "");
  $("tfDone").classList.toggle("hidden", !rec);
  $("tfWatch").classList.toggle("hidden", !screen);
  $("tfDoneName").textContent = own ? "Ваша запись готова" : "Озвучено";
  // Настоящий голос уже слушается бесплатно: пробный голос телефона больше не нужен.
  $("tfFree").classList.toggle("hidden", own || Boolean(rec));
  if (!S.tf.play) $("tfListen").textContent = listenLabel();
  if (VR.shown === id) return;
  VR.shown = id;
  screen?.refreshTL(false);
}
/** «Смотреть предпросмотр»: тафсир закрывается, ролик на телефоне играет с начала толкования, с этим голосом. */
function watchTafsir() {
  haptic();
  closeTafsir();
  screen?.watchTail();
}
/** Seconds of reading: about 14 letters a second (11 in Arabic), slower or faster with the voice. */
function tfSec(text = heard()) {
  if (!text) return 0;
  const ar = (text.match(/[؀-ۿ]/g) || []).length;
  const sentences = (text.match(/[.!?…؟]+/g) || []).length;
  const speed = S.tf.voice === "tts" ? Number(S.tf.vp?.speed) || 1 : 1;
  return (ar / 11 + (text.length - ar) / 14 + sentences * (Number(S.tf.vp?.pauseSec) || 0.35)) / speed;
}
function tfMetaText() {
  const t = tfText();
  const over = t.length > tfMax();
  const m = $("tafsirMeta");
  m.textContent = !t ? (S.tf.loading ? S.tf.stage || "Загружаю тафсир…" : "Текста пока нет")
    : over ? `${t.length.toLocaleString("ru")} из ${tfMax().toLocaleString("ru")} знаков: ${tfQuotes() ? "оставьте главное, остальное ждёт в блокноте" : "сократите или сделайте выжимку"}`
    : `${t.length.toLocaleString("ru")} знаков · ≈ ${fmt(tfSec(heard(t)))}`;
  m.classList.toggle("over", over);
}
function tfMeta() {
  const t = tfText();
  tfMetaText();
  saySoon();
  $("tafsirReload").classList.toggle("hidden", tfOwnText() || !S.tf.full || t === tfBaseNow());
  $("tafsirEdit").classList.toggle("ar", !tfOwnText() && tfLang() === "ar");
  $("tfRuGrp").classList.toggle("hidden", tfOwnText() || !tfCanRu());
  tfHist.sync();
  if (tfQuotes()) Q.textChanged();
}
/**
 * Отменить и вернуть в поле тафсира (Mi 2026-12-19). Своя история: штатная отмена iPhone (встряхнуть) теряется, когда
 * текст подставляет страница. Печать подряд (паузы меньше 0.8 с) — один шаг; подстановка страницей (книга, выжимка,
 * «Исходный текст») — тоже шаг, её ловит tfMeta.
 */
const tfHist = {
  list: [], i: -1, at: 0,
  sync() {
    const v = $("tafsirEdit").value;
    if (this.list[this.i] !== v) this.push(v);
    this.paint();
  },
  push(v) {
    this.list.length = this.i + 1;
    this.list.push(v);
    if (this.list.length > 100) this.list.shift();
    this.i = this.list.length - 1;
    this.at = 0;
  },
  typed() {
    const v = $("tafsirEdit").value, now = Date.now();
    if (this.at && now - this.at < 800 && this.i === this.list.length - 1 && this.i > 0) this.list[this.i] = v;
    else this.push(v);
    this.at = now;
  },
  go(d) {
    const j = this.i + d;
    if (j < 0 || j >= this.list.length) return;
    haptic();
    this.i = j; this.at = 0;
    $("tafsirEdit").value = this.list[j];
    stopListen(); tfMeta(); summary(); savePrefsSoon();
  },
  paint() {
    $("tfUndo").disabled = this.i <= 0;
    $("tfRedo").disabled = this.i >= this.list.length - 1;
  },
};
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const t = document.createElement("textarea");
    t.value = text; t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.opacity = "0";
    document.body.append(t); t.select();
    try { document.execCommand("copy"); } finally { t.remove(); }
  }
}
/** The ayahs or the tafsir changed: the text in the box no longer fits them. */
function tafsirStale() {
  Q?.refresh();
  AN?.refresh();
  if (tfOwnText()) return;
  if (!S.cfg || !$("tafsirOn").checked || S.tf.for === tfSig()) return;
  clearTimeout(S.tf.staleTimer);
  // Loaded again a moment later, so going through the ayah lists does not load each one.
  S.tf.staleTimer = setTimeout(() => { if ($("tafsirSec").classList.contains("open")) ensureTafsir().catch((e) => toast(e.message)); }, 900);
  tfMeta();
}
/** The text for the chosen tafsir and ayahs: loaded from the source, and summarised again in «Выжимка» mode. */
async function ensureTafsir(force = false) {
  // «Цитаты»: текст собирают отмеченные кусочки, книга целиком не подгружается.
  if (tfOwnText()) return tfText();
  const sig = tfSig();
  if (!force && S.tf.for === sig && tfText()) return tfText();
  if (S.tf.loading && S.tf.loadingSig === sig && !force) return S.tf.loading;
  S.tf.loadingSig = sig;
  S.tf.loading = (async () => {
    tfMeta();
    S.tf.stage = "Загружаю тафсир…";
    const r = await api("/quran/tafsir/text", { method: "POST", body: JSON.stringify({ slug: tfSlug(), ranges: ranges() }) });
    S.tf.full = String(r.text || "");
    // «Выжимка» with «На русском»: straight from the Arabic into Russian (a translation made earlier is used if there is one).
    const text = S.tf.mode === "summary" && S.cfg.canSummarize ? await summarize(tfBaseNow()) : await tfBase();
    if (tfSig() !== sig) return tfText(); // the choice changed meanwhile: a newer load follows
    $("tafsirEdit").value = text;
    S.tf.for = sig;
    stopListen();
    tfMeta(); summary(); savePrefsSoon();
    return text;
  })();
  try { return await S.tf.loading; } finally { if (S.tf.loadingSig === sig) S.tf.loading = null; tfMeta(); }
}
/** The text as the source gives it, or its Russian translation when «На русском» is on. */
const tfBaseNow = () => (tfRuOn() && S.tf.tr && S.tf.trOf === S.tf.full ? S.tf.tr : S.tf.full);
async function tfBase() {
  if (!tfRuOn() || !S.tf.full) return S.tf.full;
  if (S.tf.tr && S.tf.trOf === S.tf.full) return S.tf.tr;
  const source = S.tf.full;
  // A long text goes in parts (about 5 000 letters, a minute each), three at a time; each part is kept on the server.
  const ask = (part) => api("/quran/tafsir/translate", { method: "POST", body: JSON.stringify({ text: source, slug: tfSlug(), ref: tfRef(), ranges: ranges(), part }) });
  const stage = (done, n) => { S.tf.stage = n > 1 ? `Перевожу на русский… ${done} из ${n} частей` : "Перевожу на русский… это до минуты"; tfMeta(); if (!$("busy").classList.contains("hidden")) $("busyText").textContent = S.tf.stage; };
  stage(0, 1);
  const first = await ask(0);
  const out = [first.text];
  let done = 1, next = 1;
  stage(done, first.parts);
  const worker = async () => { for (let i = next++; i < first.parts; i = next++) { out[i] = (await ask(i)).text; stage(++done, first.parts); } };
  await Promise.all(Array.from({ length: Math.min(3, first.parts - 1) }, worker));
  const text = out.map((x) => String(x || "").trim()).filter(Boolean).join("\n\n");
  if (!text) throw new Error(ERRORS.translate_failed);
  S.tf.tr = text; S.tf.trOf = source;
  return text;
}
async function summarize(source) {
  const r = await api("/quran/tafsir/summary", { method: "POST", body: JSON.stringify({ text: source, targetSec: S.tf.sec, slug: tfSlug(), ref: tfRef(), ranges: ranges(), ...(tfRuOn() ? { lang: "ru" } : {}) }) });
  if (typeof r.text !== "string" || !r.text.trim()) throw new Error("Выжимка не получилась. Попробуйте ещё раз.");
  return r.text;
}
async function remakeSummary() {
  if (!S.cfg.canSummarize) return toast(ERRORS.no_ai);
  showBusy("Делаю выжимку…");
  try {
    if (!S.tf.full || S.tf.for !== tfSig()) { S.tf.mode = "full"; await ensureTafsir(true); S.tf.mode = "summary"; }
    $("tafsirEdit").value = await summarize(tfBaseNow() || tfText());
    S.tf.for = tfSig();
    stopListen(); tfMeta(); summary(); savePrefsSoon();
  } catch (e) { toast(e.message); } finally { hideBusy(); }
}
function setTfMode(v) {
  if ((v === "quotes" && !Q) || (v === "analysis" && !AN)) v = "full";
  S.tf.mode = v;
  $("tfQuoteBox").classList.toggle("hidden", v !== "quotes");
  $("tfAnaBox").classList.toggle("hidden", v !== "analysis");
  // В «Цитатах» и «Разборе» книги выбираются своим списком: общий выбор тафсира прячется.
  $("tafsirSec").classList.toggle("tq-mode", v === "quotes" || v === "analysis");
  $("tfModeSeg").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x.dataset.v === v));
  $("tfSumBox").classList.toggle("hidden", v !== "summary");
  screen?.repaint();
}
/** «Прочитаю сам» on: the user's recording reads the tafsir; off: the narrator of «Настройки → Настройка голоса». */
function setTfVoice(v) {
  S.tf.voice = v;
  $("tfSelf").checked = v === "own";
  $("tfVoiceLink").classList.toggle("off", v === "own");
  // Свою запись владелец читает сам: знаки для диктора ей не нужны.
  $("tfSay").classList.toggle("hidden", v === "own");
  syncOpts();
  stopListen(); tfMeta(); summary();
}

// The narrator: the voice of «Настройки → Голос», changed here in the same sheet.
async function loadNarrator() {
  if (S.tf.vcfg) return S.tf.vcfg;
  try {
    S.tf.vcfg = await api("/text-reels/config");
    S.tf.vp = fillPrefs(S.tf.vcfg, S.tf.vcfg.prefs);
  } catch (e) { $("tfVoiceName").textContent = e.message; throw e; }
  showNarrator();
  return S.tf.vcfg;
}
function narratorName() { if (recordedTr()) return "из записи"; return S.tf.vp?.voice && S.tf.vcfg ? voiceSummary(S.tf.vcfg, S.tf.vp).name : "диктора"; }
function showNarrator() {
  const v = voiceSummary(S.tf.vcfg, S.tf.vp);
  $("tfVoiceName").textContent = S.tf.vp?.voice ? `${v.name} · ${Number(S.tf.vp.speed).toFixed(2)}×` : "Голос не выбран";
  $("readVoiceName").textContent = $("tfVoiceName").textContent;
  summary(); voicedSoon();
}
async function pickNarrator(after) {
  haptic();
  try {
    const cfg = await loadNarrator();
    await openVoiceSettings({ api, toast, cfg, prefs: S.tf.vp, language: tfVoiceLang(), onSave: (p, c) => { S.tf.vcfg = c; S.tf.vp = p; stopListen(); stopTrListen(); showNarrator(); tfMeta(); if (typeof after === "function") after(); } });
  } catch (e) { toast(e.message); }
}

// «Прослушать»: the narrator reads the text piece by piece (the reel uses the same pieces), or the user's recording plays.
function stopListen() {
  S.tf.play = null;
  const a = $("tfAudio");
  a.pause(); a.onended = null;
  $("tfPlayer").classList.add("hidden");
  $("tfListen").textContent = listenLabel();
  stopFree();
}
// Бесплатный диктор (Mi 2026-12-23): голос телефона читает тот же текст, что получит платный, без ударений и интонаций.
let freeRun = null;
function paintFree() { $("tfFree").innerHTML = `${freeRun ? STOP : MIC}<span>${freeRun ? "Стоп" : "Прослушать бесплатно"}</span>`; }
function stopFree() { if (!freeRun) return; const r = freeRun; freeRun = null; r.stop(); paintFree(); }
function listenFree() {
  haptic();
  if (freeRun) return stopFree();
  const text = heard();
  if (!text) return toast("Текста тафсира нет.");
  stopListen();
  freeRun = readFree(text, { service: freeVoice, onEnd(e) { freeRun = null; paintFree(); if (e) toast(e.message); } });
  paintFree();
}
/** Когда у устройства нет русского голоса: бесплатный голос Google или Gemini, если подключён. */
async function freeVoice(text) {
  await loadNarrator();
  const list = S.tf.vcfg?.voices || [], v = ["google", "gemini"].map((s) => list.find((x) => x.provider === s && x.gender === "male")).find(Boolean);
  if (!v) throw new Error("На этом устройстве нет русского голоса для пробного чтения.");
  return api("/quran/tafsir/voice", { method: "POST", body: JSON.stringify({ slug: tfVoiceSlug(), text, voice: { ...S.tf.vp, voice: { provider: v.provider, id: v.id }, arabicVoice: null }, ranges: ranges() }) });
}
function playParts(parts, rate) {
  const run = { parts, i: 0 };
  S.tf.play = run;
  const a = $("tfAudio");
  $("tfPlayer").classList.remove("hidden");
  $("tfListen").textContent = "Прослушать сначала";
  const step = () => {
    if (S.tf.play !== run) return;
    if (run.i >= parts.length) { $("tfBar").style.width = "100%"; $("tfPart").textContent = "Прослушано"; return; }
    $("tfPart").textContent = parts.length > 1 ? `Часть ${run.i + 1} из ${parts.length}` : "Звучит тафсир";
    $("tfBar").style.width = `${Math.round((run.i / parts.length) * 100)}%`;
    a.src = parts[run.i].url;
    a.playbackRate = rate;
    a.onended = () => { const pause = parts[run.i]?.pause || 0; run.i++; setTimeout(step, pause * 1000); };
    a.play().catch(() => toast("Нажмите ещё раз."));
  };
  step();
}
async function listenTafsir(looked) {
  haptic();
  if (S.tf.voice === "own") {
    if (!S.tf.ownUrl) return toast("Сначала запишите тафсир или выберите файл.");
    return playParts([{ url: S.tf.ownUrl, pause: 0 }], 1);
  }
  try {
    await ensureTafsir();
    const text = tfText();
    if (!text) return toast("Текста тафсира нет.");
    if (text.length > tfMax()) return toast(ERRORS.tafsir_too_long);
    await loadNarrator();
    if (!S.tf.vp?.voice) return pickNarrator();
    // Уже озвучен: играет готовая запись, без ожидания и без платы.
    const kept = await voicedFresh().catch(() => null);
    if (kept) return playParts(kept.parts, kept.rate);
    // Диктор платный: сначала показываем, что именно он прочитает (Mi 2026-12-23).
    if (looked !== true && unread(await loadSay(text))) return sayPage({ text, goLabel: "Озвучить", onGo: () => listenTafsir(true) });
    showBusy(`Озвучиваю тафсир (≈ ${fmt(tfSec())})…`);
    const key = voicedKey(text), rec = keepVoiced(key, await api("/quran/tafsir/voice", { method: "POST", body: tafsirVoiceBody(text, { projectId: S.projectId || undefined }) }));
    hideBusy();
    playParts(rec.parts, rec.rate);
    voicedShown();
    // Дальше — в предпросмотр: кнопка под проигрывателем сразу на виду, откуда бы ни нажали «Озвучить».
    $("tfDone").scrollIntoView({ block: "center", behavior: "smooth" });
  } catch (e) { hideBusy(); toast(e.message); }
}

// Own voice: recorded on the page (or a file), kept in storage, read in the reel instead of the narrator.
async function uploadOwn(blob, name) {
  $("tfRecState").textContent = "Сохраняю запись…";
  try {
    const r = await api("/quran/tafsir/own", { method: "POST", body: JSON.stringify({ size: blob.size, type: blob.type || "audio/mpeg" }) });
    await putFile(r.uploadUrl, blob, (p) => { $("tfRecState").textContent = `Сохраняю запись… ${Math.round(p * 100)}%`; });
    S.tf.ownId = r.id;
    if (S.tf.ownUrl?.startsWith("blob:")) URL.revokeObjectURL(S.tf.ownUrl);
    S.tf.ownUrl = URL.createObjectURL(blob);
    $("tfRecState").textContent = `✅ ${name} сохранена. Нажмите «Прослушать», чтобы проверить.`;
    savePrefsSoon(); summary(); voicedShown();
  } catch (e) { $("tfRecState").textContent = ""; toast(e.message); }
}
async function toggleRecord() {
  haptic();
  const btn = $("tfRec");
  if (S.tf.rec) { S.tf.rec.stop(); return; }
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return toast("Запись здесь недоступна. Запишите на телефоне и выберите файл.");
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch { return toast("Нет доступа к микрофону. Разрешите его или выберите готовый файл."); }
  stopListen();
  const type = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported?.(t)) || "";
  const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  const chunks = [];
  const t0 = Date.now();
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  rec.onstop = () => {
    clearInterval(S.tf.recTimer);
    stream.getTracks().forEach((t) => t.stop());
    S.tf.rec = null;
    btn.classList.remove("rec"); btn.querySelector("span").textContent = "Записать заново";
    const blob = new Blob(chunks, { type: rec.mimeType || type || "audio/webm" });
    if (blob.size < 2000 || Date.now() - t0 < 1500) { $("tfRecState").textContent = "Запись слишком короткая."; return; }
    uploadOwn(blob, "Запись");
  };
  rec.start(1000);
  S.tf.rec = rec;
  btn.classList.add("rec"); btn.querySelector("span").textContent = "Стоп";
  const tick = () => { $("tfRecState").textContent = `● Идёт запись ${fmt((Date.now() - t0) / 1000)}. Читайте текст выше.`; };
  tick(); S.tf.recTimer = setInterval(tick, 500);
}
async function ownFromPrefs(id) {
  try { const r = await api(`/quran/tafsir/own/${id}`); S.tf.ownId = r.id; S.tf.ownUrl = r.url; S.tf.ownAt = Date.now(); $("tfRecState").textContent = "✅ Ваша прошлая запись сохранена."; voicedShown(); }
  catch (e) { if (e.code === "not_found") S.tf.ownId = S.tf.ownUrl = null; }
}
/** What goes into the reel, or a reason it cannot be built yet. */
async function tafsirForBuild() {
  if (!tfOn()) return undefined;
  const text = await ensureTafsir();
  if (!text) throw new Error("Текст тафсира пустой.");
  if (text.length > tfMax()) { openTafsir(); throw new Error(ERRORS.tafsir_too_long); }
  if (S.tf.voice === "own" && !S.tf.ownId) { openTafsir(); throw new Error("Запишите тафсир своим голосом или выключите «Прочитаю сам»."); }
  if (S.tf.voice === "tts") {
    await loadNarrator();
    if (!S.tf.vp?.voice) { pickNarrator(); throw new Error("Выберите голос диктора."); }
  }
  return { slug: tfVoiceSlug(), text, voice: S.tf.voice, ownId: S.tf.ownId || undefined, showText: $("tafsirShow").checked, narrator: S.tf.voice === "tts" ? S.tf.vp : undefined,
    // «Паспорт ролика» (Mi 2026-12-19): the quotes in the text get a page of sources, a QR code and a link.
    ...(S.tf.mode === "quotes" && Q ? Q.passport() : {}),
    // Пост «Контент-завода»: текст пишет ИИ из блокнота поста, источники паспорта — этот блокнот.
    ...(FZ?.sources ? await FZ.sources() : {}), ...(H.srcOn() ? { caption: true } : {}) };
}
/**
 * Выбор тафсира строками (Mi 2026-12-19, тафсир в виде единого экрана): по видам, у выбранного галочка. Библиотека
 * (Mi 2026-12-19: классические тафсиры, хадисы к аяту, фикх, ещё один языковой; пока только у Mi) — своими группами.
 * Значение держит скрытый #tafsir, как раньше: его читают сохранение и сборка.
 */
const TF_KINDS = [["ru", "Смысловые · на русском"], ["sunnah", "Сунна · хадисы к аяту"], ["logic", "Смысл и логика аятов · на арабском"], ["naql", "Классические тафсиры · на арабском"], ["more", "Ещё классические тафсиры · на арабском"], ["fiqh", "С разбором фикха · на арабском"], ["lang", "Языковой разбор · на арабском"]];
const tfGroup = (t) => t.group || (t.lang === "ar" ? "lang" : "ru");
function renderTfList() {
  const box = $("tfList"), list = S.cfg?.tafsirs || [];
  box.innerHTML = TF_KINDS.map(([kind, head]) => {
    const items = list.filter((t) => tfGroup(t) === kind);
    return items.length ? `<div class="tf-sec tq-g-${kind}">${head}</div><div class="tf-grp tq-g-${kind}" role="radiogroup" aria-label="${head}">`
      + items.map((t) => `<button type="button" class="tf-li" role="radio" aria-checked="false" data-id="${esc(t.id)}"><span class="tf-nm">${esc(t.title.replace(/\s*\((языковой разбор|языковой)\)$/, ""))}${t.sub ? `<small class="book">${esc(t.sub)}</small>` : ""}${t.about ? `<small${t.sub ? ' class="fame"' : ""}>${esc(t.about)}</small>` : ""}</span><i class="tf-tick" aria-hidden="true"></i></button>`).join("")
      + `</div>` : "";
  }).join("");
  paintTfList();
}
function paintTfList() {
  const v = $("tafsir").value;
  $("tfList").querySelectorAll("[data-id]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.id === v)));
}
function initTafsir() {
  $("tfList").addEventListener("click", (e) => {
    const b = e.target.closest("[data-id]"); if (!b || b.dataset.id === $("tafsir").value) return;
    haptic();
    $("tafsir").value = b.dataset.id;
    $("tafsir").dispatchEvent(new Event("change"));
    paintTfList(); stopListen(); tfMeta(); summary(); savePrefsSoon();
    if ($("tafsirOn").checked) ensureTafsir().catch((er) => toast(er.message));
  });
  seg("tfModeSeg", (v) => {
    const was = S.tf.mode;
    setTfMode(v);
    if (v === "summary" && S.tf.full && tfText() === S.tf.full) remakeSummary();
    else if (v === "full" && S.tf.full && S.tf.for === tfSig()) { $("tafsirEdit").value = tfBaseNow(); stopListen(); tfMeta(); }
    else if (v === "full" && (was === "quotes" || was === "analysis")) ensureTafsir(true).catch((e) => toast(e.message));
    else if (v === "quotes" || v === "analysis") { stopListen(); tfMeta(); }
    summary();
  });
  $("tfLen").querySelectorAll("button").forEach((b) => (b.onclick = () => {
    haptic();
    S.tf.sec = Number(b.dataset.s);
    $("tfLen").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    remakeSummary();
  }));
  $("tfSummarize").onclick = remakeSummary;
  $("tafsirEdit").addEventListener("input", () => { tfHist.typed(); stopListen(); tfMeta(); summary(); savePrefsSoon(); });
  // Кнопки над полем не забирают фокус: клавиатура остаётся открытой.
  for (const id of ["tfUndo", "tfRedo", "tfCopy"]) $(id).addEventListener("pointerdown", (e) => e.preventDefault());
  $("tfUndo").onclick = () => tfHist.go(-1);
  $("tfRedo").onclick = () => tfHist.go(1);
  // Ответ в самой кнопке на 1.5 с, без окна поверх страницы.
  $("tfCopy").onclick = async () => {
    const b = $("tfCopy"), t = $("tafsirEdit").value;
    if (!t.trim()) return;
    haptic();
    await copyText(t);
    b.textContent = "Скопировано ✓";
    clearTimeout(b._t); b._t = setTimeout(() => { b.textContent = "Скопировать всё"; }, 1500);
  };
  $("tafsirReload").onclick = () => { if (!S.tf.full) return; $("tafsirEdit").value = tfBaseNow(); setTfMode("full"); stopListen(); tfMeta(); summary(); savePrefsSoon(); };
  $("tfSelf").addEventListener("change", () => setTfVoice($("tfSelf").checked ? "own" : "tts"));
  $("tfVoiceLink").onclick = pickNarrator;
  $("tfListen").onclick = () => listenTafsir();
  $("tfFree").onclick = listenFree;
  $("tfSay").onclick = () => { haptic(); sayPage({ goLabel: "Озвучить", onGo: () => listenTafsir(true) }); };
  $("tfPrep").onclick = () => { haptic(); sayPage({ goLabel: "Озвучить", onGo: () => listenTafsir(true), start: true }); };
  $("tfStop").onclick = stopListen;
  $("tfWatch").onclick = watchTafsir;
  $("tfRec").onclick = toggleRecord;
  $("tfFile").onchange = (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) uploadOwn(f, `Файл «${f.name.slice(0, 40)}»`); };
  $("tafsir").addEventListener("change", () => { S.tf.full = ""; tafsirStale(); });
  // «На русском (перевод ИИ)»: the text is made again from the source, translated or not; the translation is kept.
  $("tfRu").addEventListener("change", async () => {
    haptic(); stopListen(); savePrefsSoon();
    if (!$("tafsirOn").checked) return tfMeta();
    if (tfRuOn()) showBusy(S.tf.mode === "summary" ? "Делаю выжимку на русском…" : "Перевожу на русский…");
    try { await ensureTafsir(true); } catch (e) { toast(e.message); } finally { hideBusy(); }
  });
  $("tafsirOn").addEventListener("change", () => { saySoon(); if ($("tafsirOn").checked) { loadNarrator().catch(() => {}); ensureTafsir().catch((e) => toast(e.message)); } });
  $("tafsirLink").onclick = () => { haptic(); openTafsir(); };
  $("tfBack").onclick = () => closeTafsir();
  tfMeta();
}
/**
 * Тафсир на своей странице поверх Корана (решение Mi 2026-12-13), как редактор стиля: строка «Тафсир» в шаге
 * «Аяты и чтец» открывает, «Назад» (или кнопка Telegram) возвращает. Открытие подтягивает текст к выбранным аятам.
 */
let tfUnback = null;
function openTafsir() {
  const page = $("tafsirSec");
  if (page.classList.contains("open")) return;
  page.classList.add("open");
  paintTfList(); voicedShown();
  page.querySelector(".tfp-b").scrollTop = 0;
  document.documentElement.classList.add("tfp-open");
  tfUnback = pushBack(closeTafsir);
  if ($("tafsirOn").checked) ensureTafsir().catch((e) => toast(e.message));
}
function closeTafsir() {
  const page = $("tafsirSec");
  if (!page.classList.contains("open")) return;
  stopListen();
  page.classList.remove("open");
  document.documentElement.classList.remove("tfp-open");
  tfUnback?.(); tfUnback = null;
  summary();
  // Галочка «Тафсир» под колёсами аятов показывает то же, что тумблер на этой странице.
  screen?.flags();
  // Длина тафсира видна хвостом полоски времени на экране: включили, сменили тафсир или текст — полоска пересчитывается.
  screen?.refreshTL(false);
}

// ---------- frames: «Мои фото», uploads and the stock gallery share one ordered choice ----------
function thumbEl(url, type) {
  const v = type === "video" && !/\.(jpe?g|png|webp)(\?|$)/i.test(url) ? el("video") : el("img");
  v.src = url;
  if (v.tagName === "VIDEO") { v.muted = true; v.preload = "metadata"; v.playsInline = true; }
  else v.loading = "lazy";
  return v;
}
const keyOf = (x) => (x.photo ? `p:${x.photo}` : x.url);
const pickedAt = (key) => S.picked.findIndex((p) => keyOf(p) === key);
/** Tap a frame: it joins the reel with the next number, or leaves it. */
function togglePick(item) {
  haptic();
  const k = pickedAt(keyOf(item));
  if (k >= 0) S.picked.splice(k, 1);
  else if (S.picked.length >= 40) return toast("Можно выбрать до 40 кадров.");
  else S.picked.push(item);
  renderFrames();
}
// ---------- length of the picked clips: to see at once whether they cover the reel (просьба Mi 2026-12-12) ----------
const fmtDur = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`.replace(/^(\d+):60$/, (_, m) => `${+m + 1}:00`);
/** Seconds of video among the picked frames, or 0 when none is a clip (a clip whose length is not known yet counts 0). */
function videoSec() {
  return S.picked.reduce((a, p) => a + (p.type === "video" ? (p.dur || S.durs.get(keyOf(p)) || 0) : 0), 0);
}
/**
 * «Видео целиком по порядку» (Mi 2026-12-14): when the picked videos (and photos, 4 s each, as the reel gives them)
 * are shorter than the reading, «Собрать ролик» stops and says how much is missing instead of slowing them down.
 */
function shortOfVideo() {
  if ($("fit").value !== "last" || !S.picked.some((p) => p.type === "video")) return false;
  const reel = lenSec() + (tfOn() ? tfSec() + 1 : 0);
  if (!reel) return false;
  const photo = $("autoShot").checked ? 4 : Number($("shot").value) || 4;
  const have = videoSec() + S.picked.filter((p) => p.type !== "video").length * photo;
  const miss = Math.ceil(reel - have);
  if (miss < 1) return false;
  const box = document.createElement("div");
  box.className = "ls-ask q-ask";
  box.setAttribute("role", "alertdialog");
  box.innerHTML = `<div><b>Видео не хватает</b><p>Длина видео ${Math.round(have)}&nbsp;с, длина аудио ${Math.round(reel)}&nbsp;с. Добавьте видео ещё примерно на ${miss}&nbsp;с или выберите другой режим.</p><nav><button type="button" data-a="add">Добавить видео</button><button type="button" data-a="mode">Выбрать другой режим</button></nav></div>`;
  document.body.append(box);
  haptic();
  box.onclick = (e) => {
    const a = e.target.closest("button")?.dataset.a;
    if (!a && e.target !== box) return;
    box.remove();
    if (!a) return;
    if (screen) openFrames(); else openStep($("pinSec"), true);
    const sw = $(a === "add" ? "myOn" : "fineOn");
    if (!sw.checked) { sw.checked = true; sw.dispatchEvent(new Event("change", { bubbles: true })); }
    setTimeout(() => (a === "add" ? sw : $("fit")).scrollIntoView({ block: "center", behavior: "smooth" }), 480);
  };
  return true;
}
/** «Мои фото» clips have no length from the server: the browser reads it from the file's header once. */
function probeDurations() {
  for (const p of S.picked) {
    const k = keyOf(p);
    if (p.type !== "video" || p.dur || S.durs.has(k) || !p.url) continue;
    S.durs.set(k, 0);
    const v = document.createElement("video");
    v.preload = "metadata"; v.muted = true;
    v.onloadedmetadata = () => { if (Number.isFinite(v.duration) && v.duration > 0) { S.durs.set(k, v.duration); renderPicked(); summary(); } v.removeAttribute("src"); v.load(); };
    v.src = p.url;
  }
}
/** «▶ 0:12 · 60 к/с»: the clip's length and, when it is smooth (50–60 frames a second), that too. */
function clipLabel(x) {
  const bits = ["▶"];
  if (x.dur > 0) bits.push(`${Math.floor(x.dur / 60)}:${String(Math.round(x.dur % 60)).padStart(2, "0")}`);
  if (x.fps >= 49) bits.push(`${x.fps} к/с`);
  return bits.join(" ");
}
/** Frame tile: the round mark in the corner picks it for the reel, a tap anywhere else opens it big. */
function tile(item, view, buttons, open) {
  const k = pickedAt(keyOf(item));
  const ready = view.pct == null || view.pct >= 1;
  const t = el("div", `thumb pick${k >= 0 ? " on" : ""}`);
  t.append(thumbEl(view.thumb || view.url, view.thumb ? "image" : item.type));
  if (item.type === "video") t.append(el("span", "kind", clipLabel(view)));
  if (view.pct != null && view.pct < 1) t.append(el("div", "pct", `${Math.round(view.pct * 100)}%`));
  const all = ready ? [["pk", k >= 0 ? String(k + 1) : "", () => togglePick(item)], ...buttons] : buttons;
  for (const [cls, label, fn] of all) {
    const bt = el("button", cls, label); bt.type = "button";
    if (cls === "pk") bt.setAttribute("aria-label", k >= 0 ? "Убрать из ролика" : "Взять в ролик");
    bt.onclick = (e) => { e.stopPropagation(); fn(); };
    t.append(bt);
  }
  t.onclick = () => { if (ready) (open ? open() : togglePick(item)); };
  return t;
}
/** The pick button inside the big viewer: shows the frame's number once it is in the reel. */
function pickAction(item) {
  const k = pickedAt(keyOf(item));
  return k >= 0
    ? { label: `✓ В ролике · ${k + 1}`, cls: "on", run: () => togglePick(item) }
    : { label: "＋ В ролик", cls: "main", run: () => togglePick(item) };
}
const viewItem = (x) => ({ url: x.url, type: x.type, thumb: x.thumb || null });
function renderFrames() { renderPicked(); renderPhotos(); renderStock(); paintPins(); summary(); }

// Thin-line marks of the chosen frame (Mi 2026-12-16): what it is, a photo or a video, without words on a small tile.
const ICO_PHOTO = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-5 4 4 2.5-2.5L20 17"/></svg>';
const ICO_VIDEO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="fill" d="M8 5.5v13l10.5-6.5z"/></svg>';
const ICO_X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';
/** «▶ 0:12» for a video (its length once known), «🖼 Фото» for a photo: the bottom corner of a chosen frame. */
function pickedMeta(p) {
  const m = el("span", "meta");
  const sec = p.type === "video" ? p.dur || S.durs.get(keyOf(p)) || 0 : 0;
  m.innerHTML = p.type === "video" ? ICO_VIDEO : ICO_PHOTO;
  m.append(el("span", "", p.type === "video" ? (sec ? fmtDur(sec) : "Видео") : "Фото"));
  return m;
}
/** Take a chosen frame out of the reel (Mi 2026-12-16: «нужно сделать возможность удаления»). It stays in «Мои фото». */
function unpick(i) {
  haptic();
  S.picked.splice(i, 1);
  renderFrames();
}

function renderPicked() {
  const box = $("pickedList"); box.innerHTML = "";
  S.picked.forEach((p, i) => {
    const t = el("div", "thumb pick on");
    t.append(thumbEl(p.thumb || p.url, p.thumb ? "image" : p.type), el("span", "num", String(i + 1)), pickedMeta(p));
    const x = el("button", "del"); x.type = "button"; x.innerHTML = ICO_X;
    x.setAttribute("aria-label", `Убрать кадр ${i + 1} из ролика`);
    x.onclick = (e) => { e.stopPropagation(); unpick(i); };
    t.append(x);
    t.onclick = () => openViewer({
      list: () => S.picked.map((x) => ({ ...viewItem(x), k: keyOf(x), src: x })), index: i, key: (x) => x.k,
      actions: (x) => [pickAction(x.src)],
    });
    box.append(t);
  });
  $("pickedBox").classList.toggle("hidden", !S.picked.length);
  const vids = videoSec();
  $("pickedNote").textContent = `Выбрано кадров: ${S.picked.length}${vids ? ` · видео ${fmtDur(vids)}` : ""}`;
  probeDurations();
  autoHint();
  framesSoon();
}

// «Мои фото»: kept in the profile, like «Моя музыка».
async function loadPhotos() {
  try { S.photos = (await api("/photos")).photos || []; } catch { S.photos = []; }
  // A link from the collection lasts an hour: refresh the picked ones too.
  for (const p of S.picked) { const m = p.photo && S.photos.find((x) => x.id === p.photo); if (m) { p.url = m.url; p.thumb = m.thumb; } }
  renderFrames();
}
const photoItem = (m) => ({ photo: m.id, type: m.type, url: m.url, thumb: m.thumb });
function renderPhotos() {
  const box = $("photoList"); box.innerHTML = "";
  const ready = () => S.photos.filter((m) => m.id && (m.pct == null || m.pct >= 1));
  for (const m of S.photos) {
    if (!m.id) { box.append(tile({ url: m.url, type: m.type }, m, [])); continue; }
    box.append(tile(photoItem(m), m, [["x", "✕", () => removePhoto(m)]], () => openViewer({
      list: () => ready().map((x) => ({ ...viewItem(x), k: `p:${x.id}`, src: x })), index: ready().indexOf(m), key: (x) => x.k,
      actions: (x) => [pickAction(photoItem(x.src)), { label: "🗑 Удалить", run: () => removePhoto(x.src) }],
    })));
  }
  $("photoNote").textContent = S.photos.length
    ? ""
    : "Пока пусто.";
  framesSoon();
}
function ask(text) {
  return new Promise((resolve) => (tg?.showConfirm ? tg.showConfirm(text, resolve) : resolve(confirm(text))));
}
async function removePhoto(m) {
  if (!(await ask("Удалить этот кадр из «Мои фото»?"))) return;
  try {
    await api(`/photos/${m.id}`, { method: "DELETE" });
    S.photos = S.photos.filter((x) => x !== m);
    S.picked = S.picked.filter((p) => p.photo !== m.id);
    // Стояло под аятом: место снова занимает кадр по смыслу.
    if (S.placed.some((p) => p.photo === m.id)) { S.placed = S.placed.filter((p) => p.photo !== m.id); S.placedRev++; }
    renderFrames();
  } catch (e) { toast(e.message); }
}
function putFile(url, file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error(`Загрузка не удалась (${xhr.status})`)));
    xhr.onerror = () => reject(new Error("Нет связи"));
    xhr.send(file);
  });
}
/**
 * Кадр своего видео картинкой (JPEG до 720 px по ширине): телефон сверху показывает только картинки, и видео, поставленное
 * под аят, без неё там не видно. Не вышло за 5 секунд (незнакомый кодек) — null, видео загрузится и так.
 */
async function posterOf(url) {
  const v = document.createElement("video");
  const on = (ev) => new Promise((ok, no) => { v.addEventListener(ev, ok, { once: true }); v.addEventListener("error", no, { once: true }); setTimeout(no, 5000); });
  try {
    v.muted = true; v.playsInline = true; v.preload = "auto";
    const loaded = on("loadeddata"); v.src = url; v.load(); await loaded;
    const there = on("seeked"); v.currentTime = Math.min(0.5, (v.duration || 1) / 2); await there;
    const k = Math.min(1, 720 / v.videoWidth), c = document.createElement("canvas");
    c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
    c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
    return await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.82));
  } catch { return null; } finally { v.removeAttribute("src"); v.load(); }
}
/** Файл с телефона или компьютера прямо в «Мои фото». `on` — на каждом шаге загрузки: сам кадр и сколько уже ушло (0–1). */
async function uploadPhoto(f, on = () => {}) {
  const type = f.type.startsWith("video/") || /\.(mp4|mov|m4v|webm)$/i.test(f.name) ? "video" : "image";
  const m = { type, pct: 0, url: URL.createObjectURL(f) };
  S.photos.unshift(m); renderPhotos(); on(m);
  const still = type === "video" ? posterOf(m.url) : null;
  try {
    const r = await api("/photos", { method: "POST", body: JSON.stringify({ size: f.size, type, name: f.name }) });
    await putFile(r.uploadUrl, f, (p) => { m.pct = p; renderPhotos(); on(m); });
    const done = await api(`/photos/${r.id}/done`, { method: "POST" }), pic = await still;
    if (pic) { done.thumb = URL.createObjectURL(pic); await api(`/photos/${r.id}/poster`, { method: "PUT", body: pic, headers: { "Content-Type": "image/jpeg" } }).catch(() => {}); }
    return Object.assign(m, done, { pct: 1, url: m.url });
  } catch (e) { S.photos = S.photos.filter((y) => y !== m); renderPhotos(); throw e; }
}
/** From the phone or computer: straight into «Мои фото», and picked for this reel. */
async function addFiles(files) {
  for (const f of files) {
    try {
      const m = await uploadPhoto(f);
      if (S.picked.length < 40) S.picked.push(photoItem(m));
      renderFrames();
    } catch (e) { toast(`${f.name}: ${e.message}`); }
  }
}

// ---------- stock gallery: pick, drop from the results, keep in «Мои фото» ----------
async function findStock(more) {
  if (!S.themes.size && !$("query").value.trim()) return toast("Выберите тему или напишите свой запрос.");
  // Свой запрос отсюда и тема «Что в кадре» — один выбор: подбор по смыслу он выключает.
  S.meaning = false; S.found = { key: topicKey(), st: "ok" };
  showBusy("Ищу кадры…");
  try {
    const r = await api("/quran/stock", { method: "POST", body: JSON.stringify({
      themes: [...S.themes], query: $("query").value.trim(), noPeople: $("noPeople").checked, source: $("stockSource").value, format: S.format,
      count: more ? Math.min(60, S.shots.length + S.dropped.size + 24) : 24,
    }) });
    const fresh = (r.shots || []).filter((x) => !S.dropped.has(x.url));
    S.shots = more ? [...S.shots, ...fresh.filter((x) => !S.shots.some((y) => y.url === x.url))] : fresh;
    renderStock();
    if (!S.shots.length) toast("Ничего не нашлось. Попробуйте другую тему или другое слово.");
  } catch (e) { toast(e.message); } finally { hideBusy(); }
}
const savedId = (url) => S.photos.find((p) => p.originUrl === url)?.id;
async function saveShot(s) {
  if (savedId(s.url) || S.saving.has(s.url)) return;
  haptic();
  S.saving.add(s.url); renderStock();
  try {
    await api("/photos/save-stock", { method: "POST", body: JSON.stringify({ url: s.url, type: s.type, thumb: s.thumb }) });
    await loadPhotos();
  } catch (e) { toast(e.message); } finally { S.saving.delete(s.url); renderStock(); }
}
function dropShot(s) {
  S.dropped.add(s.url); S.shots = S.shots.filter((y) => y !== s);
  const k = pickedAt(s.url); if (k >= 0) S.picked.splice(k, 1);
  renderFrames();
}
function renderStock() {
  const box = $("stockList"); box.innerHTML = "";
  for (const s of S.shots) {
    const item = { url: s.url, type: s.type, thumb: s.thumb, dur: s.dur, fps: s.fps };
    const kept = savedId(s.url);
    box.append(tile(item, s, [
      ["x", "✕", () => dropShot(s)],
      ["sv", kept ? "⭐" : S.saving.has(s.url) ? "…" : "💾", () => saveShot(s)],
    ], () => openViewer({
      list: () => S.shots.map((x) => ({ ...viewItem(x), src: x })), index: S.shots.indexOf(s),
      actions: (x) => [
        pickAction(viewItem(x.src)),
        { label: savedId(x.src.url) ? "⭐ В Мои фото" : S.saving.has(x.src.url) ? "Сохраняю…" : "💾 Сохранить", run: () => saveShot(x.src) },
        { label: "✕ Убрать", run: () => dropShot(x.src) },
      ],
    })));
  }
  $("stockNote").textContent = S.shots.length
    ? "Кружок в углу берёт кадр в ролик, нажатие открывает его крупно. 💾 сохраняет в «Мои фото»."
    : "";
  $("moreStock").classList.toggle("hidden", !S.shots.length || S.shots.length >= 60);
  framesSoon();
}
/** How long each frame stays when the change is automatic. */
function autoHint() {
  const auto = $("autoShot").checked;
  // «Новый кадр на каждом аяте» сам решает, когда менять кадр: «Смена кадра сама» тогда ничего не меняет и не видна
  // (Mi 2026-12-14 спросил, чем они отличаются). Она нужна только для других режимов «Длины кадров».
  // Кадры по смыслу идут в порядке аятов, перемешать их нельзя; как часто они меняются, выбирает человек (Mi 2026-12-26).
  // Сколько секунд держится кадр, ставят у «Каждые N секунд»; у видео подряд это длина фото среди них.
  const fit = $("fit").value, clips = fit === "length" || fit === "last";
  $("shuffleRow").classList.toggle("hidden", byMeaning());
  $("autoRow").classList.toggle("hidden", !clips);
  $("shotBox").classList.toggle("hidden", fit !== "every" && (auto || !clips));
  $("shotN").textContent = fit === "every" ? "Кадр держится" : "Фото среди видео держится";
  $("shotV").textContent = $("shot").value;
  const n = S.picked.length;
  let hint = "";
  const byLength = (fit === "length" || fit === "last") && S.picked.some((p) => p.type === "video");
  if (fit === "ayah") {
    hint = n > 1 || !n ? "Кадр меняется с каждым аятом" : "Один кадр на все аяты";
  } else if (byLength && lenSec()) {
    const vs = videoSec(), reel = lenSec() + (tfOn() ? tfSec() + 1 : 0);
    hint = !vs ? "Видео по своей длине" : vs >= reel ? (fit === "last" ? "Видео по своей длине, у последнего срежется хвост" : "Видео по своей длине, лишнее срежется с длинных")
      : fit === "last" ? `Видео короче ролика на ${Math.ceil(reel - vs)} с, добавьте ещё`
      : $("slowmo").value === "off" ? "Видео короче ролика, они повторятся" : "Видео короче ролика, они замедлятся";
  } else if (auto && n && lenSec()) {
    // Only clips are picked and may slow down: each one stretches over its time instead of repeating.
    const stretch = $("slowmo").value !== "off" && S.picked.every((p) => p.type === "video");
    const sec = Math.min(stretch ? Infinity : 10, Math.max(1.5, lenSec() / n));
    const slow = stretch && S.picked.some((p) => p.dur > 0 && p.dur < sec);
    hint = !stretch && lenSec() / n > 10 ? `≈ ${Math.round(sec)} с на кадр, кадры повторятся`
      : `≈ ${sec >= 10 ? Math.round(sec) : sec.toFixed(1)} с на кадр${slow ? ", видео замедлится" : ""}`;
  } else if (auto && n) hint = "По длине чтения";
  else if (auto) hint = "По длине чтения";
  $("autoHint").textContent = hint;
}

// ---------- the rest of the form ----------
function seg(id, onPick) {
  $(id).querySelectorAll("button").forEach((b) => (b.onclick = () => {
    $(id).querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    haptic(); onPick(b.dataset.v);
  }));
}
// Одна серая строка под меню о выбранном пункте (решение Mi 2026-12-14: названия без подсказки были непонятны).
const FIT_HINTS = {
  ayah: "Каждый аят начинается с нового кадра",
  last: "Видео идут целиком, одно за другим",
  length: "Лишнее срежется с самых длинных видео",
  equal: "Ролик делится на все видео поровну",
  every: "Кадр меняется по времени",
};
const SLOWMO_HINTS = {
  blend: "Видео замедлится, сборка быстрая",
  flow: "Замедлится чётче, сборка дольше",
  off: "Видео начнётся сначала, без замедления",
};
function selHints() {
  $("fitHint").textContent = FIT_HINTS[$("fit").value] || "";
  $("slowmoHint").textContent = SLOWMO_HINTS[$("slowmo").value] || "";
  pickRows("fit", FIT_ROWS); pickRows("slowmo", SLOWMO_ROWS);
}
// «Как менять кадры» строками: название и что оно значит мелким шрифтом (Mi 2026-12-20: «написать понятно, как смена
// кадров: равномерно по времени или …, можно подписи мелким шрифтом»). Порядок — от самого частого.
const FIT_ROWS = [
  ["ayah", "С каждым аятом", "Новый кадр начинается вместе с каждым аятом"],
  ["every", () => everyTitle(), "Реже или чаще: секунды выбираются ниже"],
  ["equal", "Равномерно по времени", "Ролик делится на все кадры поровну"],
  ["length", "Подряд, длинные подрезать", "Видео идут одно за другим, лишнее срезается с самых длинных"],
  ["last", "Каждое видео целиком", "Видео идут до конца, одно за другим"],
];
/** «Каждые 10 секунд» (Mi 2026-12-26: «чтобы каждые 10 секунд менялась картинка, чтобы не так часто моргали»). */
const everyTitle = () => { const n = Number($("shot").value) || 10; return `Каждые ${n} ${plural(n, "секунду", "секунды", "секунд")}`; };
const fitTitle = () => ($("fit").value === "every" ? everyTitle() : $("fit").selectedOptions[0]?.textContent || "");
/** Длину кадра выбрал человек: «Каждые N секунд» или фото среди видео. Иначе уходит прежнее число, на смену кадров оно не влияет. */
const shotOwn = () => $("fit").value === "every" || (!$("autoShot").checked && ["length", "last"].includes($("fit").value));
const shotSec = () => (shotOwn() ? Number($("shot").value) : S.shotOld) || 5;
const autoShot = () => $("autoShot").checked || !["length", "last"].includes($("fit").value);
const SLOWMO_ROWS = [
  ["blend", "Замедлить", "Видео растянется на своё место, сборка быстрая"],
  ["flow", "Замедлить чётче", "Растянется плавнее, сборка дольше"],
  ["off", "Повторять с начала", "Видео дойдёт до конца и начнётся снова"],
];
function pickRows(id, rows) {
  const sel = $(id), box = $(`${id}List`);
  if (!box) return;
  const have = new Set([...sel.options].map((o) => o.value)), cur = sel.value;
  const key = `${cur}|${[...have].join(",")}|${id === "fit" ? $("shot").value : ""}`;
  if (box.dataset.k === key) return;
  box.dataset.k = key; box.textContent = "";
  for (const [v, title, sub] of rows) {
    if (!have.has(v)) continue;
    const b = el("button", `qpick-r${v === cur ? " on" : ""}`);
    b.type = "button"; b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(v === cur));
    b.append(el("span", "qpick-n", typeof title === "function" ? title() : title), el("small", "qpick-s", sub));
    b.onclick = () => { if (sel.value === v) return; haptic(); sel.value = v; sel.dispatchEvent(new Event("change", { bubbles: true })); };
    box.append(b);
  }
}
function fillSelect(id, items, value) {
  const s = $(id); s.innerHTML = "";
  for (const it of items) { const o = el("option", null, it.title); o.value = it.id; s.append(o); }
  if (value) s.value = value;
}
// ---------- «Вид»: ready looks (Mi 2026-12-13: «выбрал чтеца, выбрал пресет и нажал Сделать») ----------
// A card draws the look over the user's first picked frame (or a calm picture of its own): the ayah 94:5 in the
// mushaf's letters, Kuliev's translation, the label, the reciter's name, lines, bars and the card, as the reel has them.
const PIN_AR = "فَإِنَّ مَعَ ٱلْعُسْرِ يُسْرًا", PIN_TR = "Воистину, за каждой тягостью наступает облегчение.";
const PIN_LABEL = { name: "Аш-Шарх · 5", pipe: "94 | 5", colon: "94:5", bars: "| 94:5 |", namepipe: "Аш-Шарх | 5", dash: "94 — 5", diamond: "94 ◆ 5", dot: "94 · 5", arabic: "٩٤:٥", aya: "Аш-Шарх, аят 5", namecolon: "Аш-Шарх 94:5", slash: "94 / 5", ayahname: "Аят 5 · Аш-Шарх", surahnum: "Сура 94 · аят 5" };
const PIN_BG = {
  night: "radial-gradient(ellipse at 50% 30%,#1d2a44 0%,#0b1020 55%,#04060c 100%)",
  cinema: "linear-gradient(#2c3e50 0%,#4b6378 45%,#7a6a58 70%,#2a221c 100%)",
  clean: "linear-gradient(#7d8a99 0%,#b9c0c8 45%,#8c949c 70%,#3d4650 100%)",
  warm: "linear-gradient(#f3c48a 0%,#e59a62 38%,#b8643f 60%,#5a2c22 100%)",
  bw: "linear-gradient(#9a9a9a 0%,#5c5c5c 55%,#1c1c1c 100%)",
};
// «std» — карточка «Стандартный» единого экрана (Mi 2026-12-18): стандартный стиль Корана в раскладке готовых видов.
const pinOf = (id) => (id === "std" ? S.cfg.std || null : (S.cfg.pins || []).find((p) => p.id === id));
/**
 * The free photo of each look (Mi 2026-12-13: горы, море, цветы, Мекка, Медина, лес): the card shows it while nothing
 * is picked, and the reel takes its frames from the same theme. Comes once from the server's shared base.
 */
const lookBg = (id) => { const b = S.lookBgs?.[id]; return b ? { url: b.url, thumb: b.thumb, type: "image" } : null; };
async function loadLookBgs() {
  try { S.lookBgs = (await api("/quran/look-bgs")).bgs || {}; } catch { S.lookBgs = {}; }
  paintPins(); summary();
}
/** Подбор кадров по смыслу аятов пока открыт только владельцу (Mi 2026-12-20: «пока только, чтобы срабатывало для меня»). */
const canMean = () => Boolean(S.cfg?.owner && S.cfg.stock);
/**
 * «Подбор кадров по смыслу» (Mi 2026-12-24: «если выбрал стоки, то нужно дать ему поставить галочку… у каждого треда своя
 * настройка»): переключатель в «Фон» → «Со стоков», свой у раздела и у каждого треда завода. Пока его не трогали, он
 * включён, если не выбрано ничего другого: ни темы кадров, ни тем прежней страницы.
 */
const meanOn = () => canMean() && (S.meaning ?? Boolean(S.cfg.autoPick && !$("query").value.trim() && !S.themes.size));
/** Кадры ролика подбираются по смыслу: переключатель включён, а своих кадров не выбрано (выбранные сильнее). */
const byMeaning = (picked = S.picked) => meanOn() && !picked.length;
/** Включили — выбранные кадры уступают подбору, выключили — возвращаются. */
function setMeaning(on) {
  S.meaning = on;
  if (on && S.picked.length) { S.pickedWas = S.picked; S.picked = []; }
  else if (!on && S.pickedWas) { if (!S.picked.length) S.picked = S.pickedWas; S.pickedWas = null; }
  haptic(); renderFrames(); keepChoice(); summary();
}
/** The stock search of the reel: the look's theme while nothing is picked and no own query is typed. */
function lookTheme(picked = S.picked) {
  const pin = S.pin ? pinOf(S.pin) : null, q = $("query").value.trim();
  // «По смыслу аятов» (Mi 2026-12-20): each ayah gets its own shot by what it speaks of (горы → горы, пчёлы → пчела);
  // the look's theme is then only for a piece nothing was found for.
  if (byMeaning(picked)) return { themes: [], query: pin?.bg?.q || "", meaning: true };
  if (!picked.length && pin?.bg && !q) return { themes: [], query: pin.bg.q };
  return { themes: [...S.themes], query: q };
}
/** Какие кадры ролик возьмёт сам, пока свои не выбраны, в двух словах: по смыслу аятов, тема «Что в кадре», тема вида. */
function framesWord() {
  if (!S.cfg.stock) return "спокойный фон";
  if (byMeaning([])) return "по смыслу аятов";
  const q = $("query").value.trim();
  return q ? `«${q}»` : (S.pin && pinOf(S.pin)?.bg?.title) || "природа";
}
/** Страница треда «Контент-завода»: кадры других его роликов не предлагаем, ролик их тоже не возьмёт (Mi 2026-12-25). */
const THREAD = new URLSearchParams(location.search).get("cycle") || "";
/** The shots by meaning for the chosen ayahs (what the reel takes when nothing is picked), and the choice they are for. */
function meaningSig() { return JSON.stringify([ranges(), $("basmala").checked, S.format === "16:9", readEff(), S.placedRev]); }
function meaningShots(more = {}) {
  const pin = S.pin ? pinOf(S.pin) : null;
  return api("/quran/meaning-shots", { method: "POST", body: JSON.stringify({ ranges: ranges(), translation: "ru.kuliev", basmala: $("basmala").checked, read: readEff(), format: S.format, source: $("stockSource").value || "both", fallback: pin?.bg?.q || "", placed: placedHere(), refused: S.refused, ...(THREAD ? { thread: THREAD } : {}), ...more }) }).then((r) => r.shots || []);
}
// Замена отдельных кадров (Mi 2026-12-24: «прошёлся по кадрам, поставил галочки, которые хочет заменить… и со стоков
// заменились ещё 3», «либо сам это уже вручную подобрал»). Кадр хранится вместе со своим местом — аятом: «78:3», второй
// кадр длинного аята «78:3.2», басмала перед сурой «b78:1» (ayahPlaces в shared/placed-frames.ts). Поменяли хотя бы один —
// закрепляется весь ряд, поэтому остальные не сдвинутся, что бы ни нашлось на стоках потом.
const placedOne = (x) => (x.photo ? { at: x.at, photo: x.photo, type: x.type } : { at: x.at, url: x.url, type: x.type, id: x.id, thumb: x.thumb || undefined, dur: x.dur || undefined, q: x.q || undefined });
/** Кадры, закреплённые под выбранными сейчас аятами. */
function placedHere() {
  const rows = ranges();
  return S.placed.filter((x) => { const [, s, a] = /^b?(\d+):(\d+)/.exec(x.at) || []; return rows.some((r) => r.surah === Number(s) && r.from <= a && a <= r.to); });
}
/** Ряд стоит, как на странице, и сразу сохраняется; `out` — кадры, которые из него убрали: со стоков они больше не придут. */
function keepShots(shots, out) {
  const at = new Set(shots.map((x) => x.at));
  S.placed = [...S.placed.filter((x) => !at.has(x.at)), ...shots.map(placedOne)].slice(-120);
  S.refused = [...new Set([...S.refused, ...out.flatMap((x) => (x.photo || !x.id ? [] : [x.id]))])].slice(-300);
  // Подбор был включён сам — теперь это выбор человека.
  if (S.meaning === undefined) S.meaning = true;
  S.touched = true; savePrefs(false); summary();
  return shots;
}
/** Сколько раз подряд забраковали кадр этого места: каждый третий раз сервер ищет по вторым словам аята. */
const placeTurns = new Map();
/** «Обновить»: под отмеченными местами другие кадры стоков, остальные те же. Не нашлось ничего нового — кадр остаётся; `changed` — где сменился. */
async function swapShots(shots, marks) {
  const out = shots.filter((x) => marks.has(x.at));
  for (const x of out) placeTurns.set(x.at, (placeTurns.get(x.at) || 0) + 1);
  const got = await meaningShots({
    placed: shots.filter((x) => !marks.has(x.at)).map(placedOne), refused: [...S.refused, ...out.flatMap((x) => (x.photo || !x.id ? [] : [x.id]))].slice(-300),
    turns: Object.fromEntries(out.map((x) => [x.at, placeTurns.get(x.at)])),
  });
  const now = new Map(got.map((x) => [x.at, x])), gone = out.filter((x) => now.has(x.at));
  return { shots: keepShots(shots.map((x) => (marks.has(x.at) && now.get(x.at)) || x), gone), changed: gone.map((x) => x.at) };
}
/** Дискета: под этим местом свой кадр или выбранный кадр стоков. */
const placeShot = (shots, at, item) => keepShots(shots.map((x) => (x.at === at ? { ...item, at, ayah: x.ayah, beat: x.beat, q: item.q || x.q } : x)), shots.filter((x) => x.at === at));
/** Кадры стоков нашлись под прежнюю форму ролика (`wide` — под 16:9): вернётся она — вернутся и они. Свои стоят в любой. */
function turnPlaced(wide) {
  const mine = S.placed.filter((x) => x.photo), at = new Set(mine.map((x) => x.at)), back = S.placedOff[wide ? "v" : "h"] || [];
  S.placedOff[wide ? "h" : "v"] = S.placed.filter((x) => !x.photo);
  S.placed = [...back.filter((x) => !at.has(x.at)), ...mine];
}
/** Frame pixels (of 1080) as container units of the small card. */
const cq = (px) => `${(px / 10.8).toFixed(2)}cqw`;
// The card is the reel in small (Mi 2026-12-13: «размеры не вернулись… такие же огромные»): sizes in the reel's own
// units (`em` = k × css, as the style editor), libass line height (`lh`), the line room of the reel (920 of 1080).
const fontCss = (f, size, extra = "") => `font-family:'${f.family}';font-weight:${f.weight};font-size:${cq(size * (f.em || 1))};line-height:${(f.lh || 1.25).toFixed(3)};${extra}`;
/**
 * What the cards show: the first ayah the user chose (Mi 2026-12-13: «текст должен совпадать с тем, что выбрал
 * пользователь»), its translation, its surah and number, and the chosen reciter; 94:5 until the text has come.
 */
function pinSample() {
  const r0 = S.rows[0], key = `${r0.surah}:${r0.from}`;
  const a = S.ayahs?.find((x) => x.key === key) ?? S.ayahs?.find((x) => x.key !== "1:1") ?? S.ayahs?.[0];
  const [sn, an] = (a?.key ?? key).split(":").map(Number);
  const name = S.cfg.surahs[sn - 1]?.name ?? "";
  const rec = S.cfg.reciters.find((x) => x.id === $("reciter").value);
  const digits = (n) => String(n).replace(/[0-9]/g, (d) => String.fromCharCode(0x0660 + Number(d)));
  return {
    // The mushaf's font draws two Tanzil signs as dotted circles: the same signs as the reel draws them (shared mushafText).
    ar: a ? a.ar.replace(/\s*\u06DD[\u0660-\u0669]+$/, "").replace(/\u06DF/g, "\u06E0").replace(/\u06ED/g, "") : PIN_AR, tr: a ? a.tr || "" : PIN_TR, num: digits(a ? an : 5),
    // The same texts as the reel's label (shared `ayahLabel`); a diamond and the mushaf's Eastern digits since 2026-12-16.
    label: { name: `${name} · ${an}`, pipe: `${sn} | ${an}`, colon: `${sn}:${an}`, bars: `| ${sn}:${an} |`, namepipe: `${name} | ${an}`, dash: `${sn} — ${an}`, diamond: `${sn} ◆ ${an}`, dot: `${sn} · ${an}`, arabic: `${digits(sn)}:${digits(an)}`, aya: `${name}, аят ${an}`, namecolon: `${name} ${sn}:${an}`, slash: `${sn} / ${an}`, ayahname: `Аят ${an} · ${name}`, surahnum: `Сура ${sn} · аят ${an}` },
    rec: { ar: rec?.ar || "مشاري العفاسي", ru: rec?.title || "Мишари Рашид аль-Афаси" },
  };
}
/**
 * Вид кадра карточки (Mi 2026-12-16: «если он там поставил ночь, это должно быть и на экранчиках предпросмотра»):
 * у выбранной — то, что стоит на странице сейчас, у остальных — что на ней настроили раньше, иначе её вид по умолчанию.
 */
function pinFrameOf(p) {
  if ((p?.id ?? "") === (S.pin || "")) return { bgLook: S.bgLook, gradeAmt: Number($("gradeAmt").value), vignette: Number($("vignette").value), grain: $("grain").checked };
  const f = S.pinFrames?.[p.id];
  if (f) return f;
  const L = BG_LOOKS[p.page.bgLook] ? p.page.bgLook : "cinema", b = BG_LOOKS[L];
  return { bgLook: L, gradeAmt: b.amt, vignette: b.vig, grain: b.grain };
}
/** Виньетка карточки той же формулой, что в окошке «Вид кадра» и в FFmpeg (vignetteMap), маленькой картинкой. */
const vigCache = new Map();
function vigUrl(v) {
  if (!(v > 0)) return "";
  if (!vigCache.has(v)) {
    const c = document.createElement("canvas"); c.width = 54; c.height = 96;
    const x = c.getContext("2d"), d = x.createImageData(54, 96);
    d.data.set(vignetteMap(v, 54, 96)); x.putImageData(d, 0, 0);
    vigCache.set(v, c.toDataURL());
  }
  return vigCache.get(v);
}
const GRAIN_URL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><filter id="g"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2"/></filter><rect width="100%" height="100%" filter="url(#g)"/></svg>')}`;
/** Фон карточки с её видом кадра: цвет (как запасной цвет окошка, gradeCss), виньетка и зерно. */
function pinBack(p) {
  const f = pinFrameOf(p);
  const shot = S.picked.find((x) => x.thumb || x.type === "image") ?? lookBg(p.id);
  const vig = vigUrl(f.vignette);
  const edges = (vig ? `<i class="pk-pfx" style="background:url('${vig}') center/100% 100%"></i>` : "")
    + (f.grain ? `<i class="pk-pfx pk-pgrain" style="background-image:url('${GRAIN_URL}')"></i>` : "");
  if (!shot) return `<div class="pk-pbg" style="background:${PIN_BG[f.bgLook] || PIN_BG.cinema}"></div>${edges}`;
  const g = gradeCss(BG_LOOKS[f.bgLook]?.grade ?? "cinema", f.gradeAmt / 100);
  const tint = g.filter === "none" && g.screen === "rgb(0,0,0)" ? "" : `<i class="pk-pfx" style="background:${g.screen};mix-blend-mode:screen"></i><i class="pk-pfx" style="background:${g.multiply};mix-blend-mode:multiply"></i>`;
  return `<div class="pk-pbg pk-pgr" style="${g.filter !== "none" ? `filter:${g.filter};` : ""}"><i class="pk-pfx" style="background:url('${String(shot.thumb || shot.url).replace(/'/g, "%27")}') center/cover"></i>${tint}</div>${edges}`;
}
/** Карточка вида; `bare` — без фона (в окошке «Вид кадра» фон рисует само окошко). */
function pinFrame(p, smp, bare = false) {
  const pv = p.pv, page = p.page, d = pv.deco;
  const label = page.label ? (S.ayahs ? smp.label[page.label] : PIN_LABEL[page.label]) : "";
  const lab = label ? `<div class="pk-pl" style="${fontCss(pv.label, pv.label.size || 30, `color:${pv.label.color};letter-spacing:${cq(pv.label.fx?.sp || 0)};${pv.label.upper ? "text-transform:uppercase;" : ""}`)}">${esc(label).replace("◆", "<b class=\"pk-dia\">◆</b>")}</div>` : "";
  const gl = pv.ar.fx?.gl?.[1], glow = gl ? `text-shadow:0 0 ${cq(10)} ${gl},0 0 ${cq(28)} ${gl};` : `text-shadow:0 ${cq(3)} ${cq(8)} rgba(0,0,0,.5);`;
  const num = page.num ? ` <span class="pk-pnum">${smp.num}</span>` : "";
  // A long ayah is drawn smaller, as the reel makes a whole ayah fit (a short one keeps the look's size).
  const letters = smp.ar.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\s]/g, "").length;
  const fitAr = Math.max(0.42, Math.min(1, Math.sqrt(26 / Math.max(1, letters))));
  const fitTr = Math.max(0.6, Math.min(1, Math.sqrt(70 / Math.max(1, smp.tr.length))));
  const line = (w) => `<i class="pk-pline" style="width:${w * 100}%;--c:${d.color}">${d.diamond ? "<b></b>" : ""}</i>`;
  const block = [
    pv.label.place === "above" ? lab : "",
    `<div class="pk-par" style="font-family:'${pv.ar.family || "KFGQPC Uthmanic Script HAFS"}';font-weight:${pv.ar.weight || 400};font-size:${cq(pv.ar.size * (pv.ar.em || 0.603) * fitAr)};line-height:${(pv.ar.lh || 1.76).toFixed(3)};color:${pv.ar.color};${glow}">${esc(smp.ar)}${num}</div>`,
    d.line === "between" ? line(d.width) : "",
    smp.tr ? `<div class="pk-ptr" style="${fontCss(pv.tr, (pv.tr.size || 40) * fitTr, `color:${pv.tr.color};${pv.tr.upper ? "text-transform:uppercase;" : ""}`)}">${esc(smp.tr)}</div>` : "",
    pv.label.place === "below" ? lab : "",
    d.line === "under" ? line(d.width) : "",
  ].join("");
  const plate = d.plate ? `background:${d.plateColor}${Math.round(d.plate * 2.55).toString(16).padStart(2, "0")};border:1px solid rgba(255,255,255,.35);border-radius:${cq(40)};padding:${cq(36)} ${cq(30)};left:5%;right:5%;` : "";
  return `${bare ? "" : pinBack(p)}<div class="pk-pdim" style="background:rgba(0,0,0,${page.dim / 100})"></div>`
    // Виды с окном (2026-12-21) рисуют свои полосы: верх и низ разной высоты (прежняя лента всегда 9:16).
    + ((d.barTop || d.barBottom) ? `<i class="pk-pbar" style="top:0;height:${(d.barTop || 0) * 100}%"></i><i class="pk-pbar" style="bottom:0;height:${(d.barBottom || 0) * 100}%"></i>`
      : d.bars ? `<i class="pk-pbar" style="top:0;height:${d.bars * 100}%"></i><i class="pk-pbar" style="bottom:0;height:${d.bars * 100}%"></i>` : "")
    + (pv.label.place === "top" && lab ? `<div class="pk-pabs" style="top:${pv.label.y * 100}%">${lab}</div>` : "")
    + `<div class="pk-pblock" style="${d.center ? "top:50%;transform:translateY(-50%)" : `bottom:${(1 - pv.ar.y) * 100}%`};${plate}">${block}</div>`
    + (d.line === "fixed" ? `<div class="pk-pabs" style="top:${d.positionY * 100}%">${line(d.width)}</div>` : "")
    + topicLine(p)
    + (page.reciter ? `<div class="pk-pabs pk-prec" style="bottom:${(1 - pv.rec.y) * 100}%;${fontCss(pv.rec, pv.rec.size, `color:${pv.rec.color};${pv.rec.upper ? "text-transform:uppercase;letter-spacing:.12em;" : ""}`)}${pv.rec.lang === "ar" ? "text-shadow:0 0 1.2cqw rgba(255,255,255,.55);" : ""}">${esc(pv.rec.lang === "ar" ? smp.rec.ar : smp.rec.ru)}</div>` : "");
}
/**
 * «Тема» на карточке вида (Mi 2026-12-17: виды с включённой темой): слой заголовка вида, как в ролике — одна тема на месте
 * заголовка его размером, с заголовком — строкой под ним (TOPIC_SCALE 0.6, не мельче 30, зазор 0.2), длинная растёт вверх.
 * У выбранной карточки — как стоит тумблер «Тема», у остальных — включена ли тема у вида.
 */
function topicLine(p) {
  const t = p.pv.title;
  if (!t || !S.cfg.ayahThemes) return "";
  const on = (p.id === (S.pin || "")) ? topicOn() : !!p.page.topic;
  const text = on ? cardTopic() : "";
  if (!text) return "";
  const head = $("titleOn").checked ? $("titleText").value.trim() : "";
  const gl = t.fx?.gl?.[1], glow = gl ? `text-shadow:0 0 ${cq(10)} ${gl};` : `text-shadow:0 ${cq(2)} ${cq(4)} rgba(0,0,0,.45);`;
  const css = (size) => fontCss(t, size, `color:${t.color};letter-spacing:${cq(t.fx?.sp || 0)};${t.upper ? "text-transform:uppercase;" : ""}${glow}`);
  const small = Math.max(30, Math.round(t.size * 0.6));
  return `<div class="pk-pabs pk-ptopic" style="bottom:${(1 - t.y) * 100}%;${css(t.size)}">${esc(head || text)}</div>`
    + (head ? `<div class="pk-pabs pk-ptopic" style="top:calc(${t.y * 100}% + ${cq(small * 0.2)});${css(small)}">${esc(text)}</div>` : "");
}
/** Тема первых выбранных аятов для карточек; список тем грузится один раз (только где открыты «Аяты по темам»). */
function cardTopic() {
  if (themeList()) return rowTopics(themeList(), S.rows)[0] || "";
  if (!S.themesLoading) {
    S.themesLoading = true;
    loadThemes(api).then((d) => { S.themeData = d; paintPins(); }).catch(() => {});
  }
  return "";
}
function esc(t) { return String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]); }
/**
 * Лента как карусель (Mi 2026-12-14: «перелистываются тяжело, без анимации»): карточка в центре в полный рост, соседние
 * плавно уменьшаются и темнеют по мере удаления от центра, вслед за пальцем.
 */
function flowPins() {
  const box = $("pins");
  if (!box || reduceMotion()) return;
  const mid = box.getBoundingClientRect().left + box.clientWidth / 2;
  for (const b of box.querySelectorAll(".pin")) {
    const r = b.getBoundingClientRect();
    const d = Math.min(1, Math.abs(r.left + r.width / 2 - mid) / r.width);
    b.style.transform = `scale(${(1 - 0.1 * d).toFixed(3)})`;
    b.style.opacity = (1 - 0.35 * d).toFixed(3);
  }
}
const hasOwnLook = () => (S.cfg.looks || []).length > 0;
// Шестерёнка на выбранной карточке (Mi 2026-12-14): только подсказка, нажатие работает по всей карточке.
const GEAR = `<span class="pk-gear" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.5-2-3.4-2.3.9a7.6 7.6 0 0 0-2.6-1.5L14.1 2h-4l-.4 2.5a7.6 7.6 0 0 0-2.6 1.5l-2.3-.9-2 3.4 2 1.5a7.6 7.6 0 0 0 0 3l-2 1.5 2 3.4 2.3-.9a7.6 7.6 0 0 0 2.6 1.5l.4 2.5h4l.4-2.5a7.6 7.6 0 0 0 2.6-1.5l2.3.9 2-3.4z"/></svg></span>`;
function paintPins() {
  // Единый экран рисует карточки сам: прежняя лента скрыта вместе с разделом.
  if (q1()) { screen?.repaint(); return; }
  const box = $("pins");
  if (!box || !S.cfg?.pins) return;
  const cur = S.pin || "";
  const own = `<button type="button" class="pin${cur ? "" : " on"}" data-id="" role="radio" aria-checked="${!cur}"><span class="pk-pv pk-pown"><span class="pk-pbg" style="background:${PIN_BG.cinema}"></span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.5-2-3.4-2.3.9a7.6 7.6 0 0 0-2.6-1.5L14.1 2h-4l-.4 2.5a7.6 7.6 0 0 0-2.6 1.5l-2.3-.9-2 3.4 2 1.5a7.6 7.6 0 0 0 0 3l-2 1.5 2 3.4 2.3-.9a7.6 7.6 0 0 0 2.6 1.5l.4 2.5h4l.4-2.5a7.6 7.6 0 0 0 2.6-1.5l2.3.9 2-3.4z"/></svg><small>${esc(ownLookName() || "Стандартный")}</small></span><span class="pk-pn">Свой стиль</span></button>`;
  const smp = pinSample();
  const keep = box.scrollLeft;
  // «Свой стиль» только когда есть сохранённый свой стиль (Mi 2026-12-14: «пока нету никакого сохранённого»).
  box.innerHTML = (hasOwnLook() ? own : "") + S.cfg.pins.map((p) => `<button type="button" class="pin${p.id === cur ? " on" : ""}" data-id="${esc(p.id)}" role="radio" aria-checked="${p.id === cur}" title="${esc(p.note)}"><span class="pk-pv">${pinFrame(p, smp)}${p.fonts?.length ? `<span class="pk-i" role="button" tabindex="0" aria-label="Какие шрифты">i</span>` : ""}${GEAR}</span><span class="pk-pn">${esc(p.title)}</span></button>`).join("");
  box.scrollLeft = keep;
  flowPins();
  if (!box.dataset.flow) {
    box.dataset.flow = "1";
    let raf = 0;
    box.addEventListener("scroll", () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; flowPins(); }); }, { passive: true });
  }
  // A tap on a card (the one peeking from the edge too) picks it and brings it to the first place; the next one rides in.
  for (const b of box.querySelectorAll(".pin")) b.onclick = (e) => {
    haptic();
    // Mi 2026-12-13 (вместо карандаша, в который трудно попасть): первое нажатие выбирает карточку (золотая обводка),
    // второе нажатие на выбранную разворачивает именно её, и из-под неё выезжают настройки «Вид кадра».
    if (b.classList.contains("on") && !e.target.closest(".pk-i")) { pinToFront(b.dataset.id, false); openFrameLook(); return; }
    // The «i» (Mi 2026-12-13): the fonts of the look in a sheet from below, large enough to read.
    if (e.target.closest(".pk-i")) { const p = S.cfg.pins.find((x) => x.id === b.dataset.id); if (p) openPinFonts(p, smp); return; }
    pickPin(b.dataset.id, true); pinToFront(b.dataset.id, true);
  };
}
/**
 * The fonts of a look (Mi 2026-12-13: «всплывающее окошечко, красиво оформлено, читать удобно… как делает iPhone»):
 * a sheet from below like the reciters' one. Each font is a group: what it writes, a sample in the font itself,
 * its name (17 px) and a line about it (15 px), the sizes of iOS body and subheadline text.
 */
let pinFontsOpen = null;
function openPinFonts(p, smp) {
  if (pinFontsOpen) return;
  const words = (t, n) => String(t || "").split(/\s+/).filter(Boolean).slice(0, n).join(" ");
  const sample = (f) => {
    const v = p.pv[f.layer] || {};
    if (f.layer === "ar") return `<div class="pf-smp pf-ar" dir="rtl" style="font-family:'${v.family || "KFGQPC Uthmanic Script HAFS"}';font-weight:${v.weight || 400}">${esc(words(smp.ar, 4))}</div>`;
    if (f.layer === "rec" && v.lang === "ar") return `<div class="pf-smp" dir="rtl" style="font-family:'${v.family}';font-weight:${v.weight}">${esc(smp.rec.ar)}</div>`;
    const t = f.layer === "title" ? (themeList() && rowTopics(themeList(), S.rows)[0]) || "Облегчение после тягости" : f.layer === "rec" ? smp.rec.ru : f.layer === "label" ? smp.label[p.page.label] || smp.label.name : words(smp.tr, 4) || "Во имя Аллаха";
    return `<div class="pf-smp" style="font-family:'${v.family}';font-weight:${v.weight};${v.upper ? "text-transform:uppercase;letter-spacing:.06em;" : ""}">${esc(t)}</div>`;
  };
  const root = document.createElement("div");
  root.className = "rc-sheet pf-sheet";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", `Шрифты вида «${p.title}»`);
  root.innerHTML = `<div class="rc-veil"></div><div class="rc-box"><div class="rc-grab"></div>`
    + `<div class="rc-head pf-head"><span>Шрифты</span><small>${esc(p.title)}</small><button type="button" class="pf-done">Готово</button></div>`
    // «Шрифт темы» — только там, где тема есть («Аяты по темам» открыты).
    + `<div class="rc-scroll">${p.fonts.filter((f) => f.layer !== "title" || S.cfg.ayahThemes).map((f) => `<div class="rc-sec">${esc(f.role)} · ${esc(f.use)}</div>`
      + `<div class="rc-grp pf-grp">${sample(f)}<div class="pf-name">${esc(f.name)}</div><div class="pf-about">${esc(f.about)}</div></div>`).join("")}</div></div>`;
  document.body.append(root);
  document.body.classList.add("noscroll");
  haptic();
  requestAnimationFrame(() => root.classList.add("in"));
  const release = pushBack(() => close());
  const box = root.querySelector(".rc-box");
  // Pull down by the handle or the title to close (more than a quarter of the height or a flick), as the reciters' sheet.
  let y0 = null, t0 = 0, dy = 0;
  for (const h of root.querySelectorAll(".rc-grab, .pf-head")) h.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".pf-done")) return;
    y0 = e.clientY; t0 = performance.now(); dy = 0; box.style.transition = "none"; box.setPointerCapture?.(e.pointerId);
  });
  box.addEventListener("pointermove", (e) => { if (y0 === null) return; dy = Math.max(0, e.clientY - y0); box.style.transform = `translateY(${dy}px)`; });
  const up = () => {
    if (y0 === null) return;
    const v = dy / Math.max(1, performance.now() - t0);
    y0 = null; box.style.transition = ""; box.style.transform = "";
    if (dy > box.offsetHeight * 0.25 || v > 0.5) close();
  };
  box.addEventListener("pointerup", up);
  box.addEventListener("pointercancel", up);
  root.querySelector(".rc-veil").onclick = () => close();
  root.querySelector(".pf-done").onclick = () => close();
  function close() {
    if (pinFontsOpen !== root) return;
    pinFontsOpen = null;
    release();
    root.classList.remove("in");
    document.body.classList.remove("noscroll");
    setTimeout(() => root.remove(), 200);
  }
  pinFontsOpen = root;
}
/** The card of `id` slides to the middle of the strip (the big cards snap to the centre, neighbours peek at both edges). */
function pinToFront(id, smooth) {
  const box = $("pins"), b = box?.querySelector(`.pin[data-id="${CSS.escape(id || "")}"]`);
  if (!b) return;
  const left = b.getBoundingClientRect().left - box.getBoundingClientRect().left + box.scrollLeft - (box.clientWidth - b.offsetWidth) / 2;
  box.scrollTo({ left, behavior: smooth && !reduceMotion() ? "smooth" : "auto" });
}
// The pencil (Mi 2026-12-13, corrected): the card rises and grows into the frame, and under it the four steps of
// «Вид кадра» (colour, edges and grain, camera, transition) are tried on it; «Сохранить» lands it back. The style
// editor is not opened from here (it will come later as «Тонкие настройки»).
function editPin(id, card) {
  const p = pinOf(id);
  if (!p) return;
  if (S.pin !== id) { pickPin(id, true); paintPins(); card = $("pins").querySelector(`.pin[data-id="${id}"]`); }
  const pv = card?.querySelector(".pk-pv");
  // The look's own lines over the frame; the frame's picture and colour come from the studio itself.
  const smp = pinSample(), strip = (x) => pinFrame(x, smp, true);
  // Соседние виды по бокам, свайп листает их прямо в настройке (Mi 2026-12-13, по образцам каруселей).
  // В настройке только эта карточка, без соседей и свайпов (Mi 2026-12-14): листают виды в ленте.
  openStudio({ from: pv, title: p.title, overlay: strip(p) });
}
/**
 * «Вид кадра» (Mi 2026-12-13): the selected card rises as a window (not the whole screen) with the ready looks and the
 * four steps; a tap on the empty space folds it back (asking «Сохранить изменения?» when something was changed).
 */
function openFrameLook() {
  const id = S.pin || "";
  pinToFront(id, false);
  const card = $("pins").querySelector(`.pin[data-id="${CSS.escape(id)}"]`);
  if (id && pinOf(id)) return editPin(id, card);
  openStudio({ from: card?.querySelector(".pk-pv"), title: "Вид кадра" });
}
// «Стиль текста» says which look the reel takes (Mi 2026-12-13 asked whether a card and his own style clash): while
// a ready look is picked, the row shows «Вид «…»» on top of the list; another style there gives the card up.
const PIN_OPT = "pin:";
function syncLookRow() {
  const s = $("look");
  const old = s.querySelector("option[data-pin]");
  const wasOn = !!old && s.value === PIN_OPT;
  old?.remove();
  const p = S.pin ? pinOf(S.pin) : null;
  if (p) {
    if (!wasOn) S.ownLook = s.value;
    const o = el("option", null, `Вид «${p.title}»`); o.value = PIN_OPT; o.dataset.pin = "1";
    s.prepend(o); s.value = PIN_OPT;
  } else if (wasOn) setIf("look", S.ownLook ?? "std");
}
/** The user's own «Стиль текста», even while a ready look stands in the row. */
function lookVal() { return $("look").value === PIN_OPT ? S.ownLook ?? "std" : $("look").value; }
function ownLookName() { return [...$("look").options].find((o) => o.value === lookVal())?.textContent.replace(/^⭐\s*/, "") ?? ""; }
/** A ready look sets the frame's look, how dark it is, the label, the reciter's name and the number with it. */
function pickPin(id, fromUser) {
  const p = id ? pinOf(id) : null;
  S.pin = p ? p.id : "";
  if (fromUser) {
    S.touched = true;
    S.fromStudio = false;
    if (p) {
      pickBgLook(p.page.bgLook);
      // Вид кадра, настроенный на этой карточке раньше, возвращается вместе с ней (Mi 2026-12-14).
      const f = S.pinFrames?.[p.id];
      if (f) setFrame(f);
      $("labelOn").checked = !!p.page.label; S.labelFmt = p.page.label || "name";
      S.reciterOn = p.page.reciter; S.dim = p.page.dim;
      if ($("numOn").checked !== p.page.num) { $("numOn").checked = p.page.num; $("numOn").dispatchEvent(new Event("change")); }
      // Виды с темой (Mi 2026-12-17): знак номера вида и тумблер «Тема». Тему, включённую видом, другой вид выключает.
      if (p.page.numMark) { S.numMark = p.page.numMark; showNumMark(false); }
      setPinTopic(!!p.page.topic);
    } else {
      setPinTopic(false);
      // «Свой стиль» тоже держит свой вид кадра (ключ own, Mi 2026-12-16).
      if (S.pinFrames?.own) setFrame(S.pinFrames.own);
      $("labelOn").checked = false; S.reciterOn = false; S.dim = 0;
    }
    savePrefsSoon();
  }
  syncLookRow();
  paintPins();
  summary();
}
/** Тумблер «Тема» по виду: вид с темой включает её; вид без темы выключает только ту, что включил вид. */
function setPinTopic(want) {
  if (!S.cfg?.ayahThemes) return;
  const box = $("topicOn");
  if (want && !box.checked) { box.checked = true; S.topicByPin = true; }
  else if (!want && S.topicByPin && box.checked) { box.checked = false; S.topicByPin = false; }
  else if (!want) S.topicByPin = false;
  paintTopics();
}
/** «Знак номера» by tap, in turn: the mushaf's ornament (default, Mi 2026-12-13), our ring, the «узор» (Mi 2026-12-16). */
const NUM_MARKS = { mushaf: "мусхаф", ring: "кольцо", rosette: "узор" };
const numMarkOf = (v) => (v in NUM_MARKS ? v : "mushaf");
/** «Знак номера»: the chosen sign on the button and in «Текст аятов»; the editor draws the same. */
function showNumMark(flip) {
  const b = $("numMark"), t = b.querySelector("span"), v = numMarkOf(S.numMark);
  window.__ayahNumMark = v;
  $("ayahs").classList.toggle("mk-mushaf", v === "mushaf");
  $("ayahs").classList.toggle("mk-rosette", v === "rosette");
  $("numMarkRow").classList.toggle("hidden", !$("numOn").checked);
  const set = () => { t.textContent = NUM_MARKS[v]; b.dataset.v = v; };
  if (!flip || reduceMotion() || !b.animate) return set();
  b.animate([{ transform: "rotateX(0)" }, { transform: "rotateX(90deg)" }], { duration: 130, easing: "ease-in" }).onfinish = () => {
    set();
    b.animate([{ transform: "rotateX(-90deg)" }, { transform: "rotateX(0)" }], { duration: 170, easing: "cubic-bezier(.2,.8,.2,1)" });
  };
}

/** «Вид кадра» (Mi 2026-12-12): each one sets the colour, its strength, dark edges, grain, camera and transition. */
const BG_LOOKS = {
  cinema: { grade: "cinema", amt: 60, vig: 40, grain: true, motion: "auto", tr: "fade", name: "кино" },
  clean: { grade: "none", amt: 0, vig: 15, grain: false, motion: "zoomin", tr: "fade", name: "чисто" },
  warm: { grade: "warm", amt: 70, vig: 35, grain: true, motion: "auto", tr: "fog", name: "тёплый" },
  night: { grade: "night", amt: 65, vig: 60, grain: true, motion: "zoomout", tr: "fadeblack", name: "ночь" },
  bw: { grade: "bw", amt: 100, vig: 50, grain: true, motion: "auto", tr: "fadeblack", name: "ч/б" },
};
function pickBgLook(id, apply = true) {
  const L = BG_LOOKS[id] ? id : "cinema";
  S.bgLook = L;
  const p = BG_LOOKS[L];
  if (apply) {
    $("gradeAmt").value = String(p.amt); $("vignette").value = String(p.vig); $("grain").checked = p.grain;
    setIf("motion", p.motion); setIf("transition", p.tr);
  }
  bgLookLabels();
}
function bgLookLabels() {
  $("gradeAmtV").textContent = $("gradeAmt").value;
  $("vignetteV").textContent = $("vignette").value;
  $("gradeBox").classList.toggle("hidden", BG_LOOKS[S.bgLook]?.grade === "none");
}
function bgLookParts() {
  return { grade: BG_LOOKS[S.bgLook]?.grade ?? "cinema", gradeAmt: Number($("gradeAmt").value), vignette: Number($("vignette").value), grain: $("grain").checked, motion: $("motion").value || "auto" };
}
/** Ставит на страницу вид кадра из примерки или из памяти карточки. */
function setFrame(v) {
  pickBgLook(v.bgLook ?? v.look, false);
  $("gradeAmt").value = String(v.gradeAmt); $("vignette").value = String(v.vignette); $("grain").checked = v.grain;
  setIf("motion", v.motion); setIf("transition", v.transition);
  bgLookLabels();
}
/** «Вид кадра»: примерка на выбранных кадрах (просьба Mi 2026-12-13); «Сохранить» ставит выбор на страницу. */
function openStudio(lift = null) {
  const own = S.picked.map((p) => (p.type === "image" ? p.url || p.thumb : p.thumb)).filter(Boolean);
  const bg = S.pin ? lookBg(S.pin) : null;
  const photos = own.length ? own : bg ? [bg.thumb || bg.url] : [];
  const a = S.ayahs?.[0];
  // Второй кадр для шага «Переход», когда свой кадр один: фото следующих по ленте видов (Mi 2026-12-15).
  const ids = (S.cfg.pins || []).map((p) => p.id), at = Math.max(0, ids.indexOf(S.pin));
  const more = ids.map((_, i) => lookBg(ids[(at + 1 + i) % ids.length])).map((b) => b?.thumb || b?.url).filter(Boolean);
  openLookStudio({
    value: { look: S.bgLook, gradeAmt: Number($("gradeAmt").value), vignette: Number($("vignette").value), grain: $("grain").checked, motion: $("motion").value || "auto", transition: $("transition").value || "fade" },
    photos, ayah: a ? { ar: a.ar, tr: $("trOn").checked ? a.tr : "" } : null,
    motions: S.cfg.motions || [], transitions: S.cfg.transitions || [], lift, more,
    // Кадр стока, который не отдаёт пиксели странице напрямую, приходит через наш адрес: иначе цвет не посчитать.
    fetchPic: (u) => fetch(`/api/quran/pic?u=${encodeURIComponent(u)}`, { headers: { "X-Telegram-Init-Data": initData } }).then((r) => (r.ok ? r.blob() : Promise.reject(new Error("pic")))),
    onSave: (v) => {
      setFrame(v);
      // Настройка остаётся за этой карточкой: при следующем выборе карточки вид кадра вернётся (Mi 2026-12-14).
      S.pinFrames = { ...S.pinFrames, [S.pin || "own"]: { bgLook: S.bgLook, gradeAmt: v.gradeAmt, vignette: v.vignette, grain: v.grain, motion: v.motion, transition: v.transition } };
      summary(); S.touched = true; paintPins(); savePrefsSoon();
    },
  });
}
function renderThemes() {
  const box = $("themes"); box.innerHTML = "";
  for (const t of S.cfg.themes) {
    const b = el("button", S.themes.has(t.id) ? "on" : "", t.title); b.type = "button";
    b.onclick = () => { S.themes.has(t.id) ? S.themes.delete(t.id) : S.themes.add(t.id); if (S.themes.size) S.meaning = false; haptic(); renderThemes(); summary(); };
    box.append(b);
  }
}
function pickFormat(f) {
  if ((S.format === "16:9") !== (f === "16:9")) turnPlaced(S.format === "16:9");
  S.format = f;
  document.querySelectorAll("#formats button").forEach((b) => b.classList.toggle("selected", b.dataset.f === f));
}
/** What is heard: the reciter alone, or each ayah and then its translation read by the narrator (one switch,
 *  решение владельца 2026-12-11). A choice saved earlier as «only the translation» comes back as «ayah, then translation». */
/**
 * «Озвучить перевод» (Mi 2026-12-11): when the narrator reads it — at the end (by default), after each ayah or after each
 * sentence; one row that flips through the three on a tap. With nothing on screen there is no «when»: only the translation is read.
 */
const TR_WHEN = { end: "в конце всех аятов", ayah: "после аята", part: "после предложения" };
const TR_NEXT = { end: "ayah", ayah: "part", part: "end" };
const SPLIT_NAME = { ayah: "целиком", parts: "по предложениям", lines: "в одну строку" };
const SPLIT_NEXT = { ayah: "parts", parts: "lines", lines: "ayah" };
function showSplit(flip) {
  const b = $("splitWhen"), t = b.querySelector("span"), v = $("show").value in SPLIT_NAME ? $("show").value : "ayah";
  const set = () => { t.textContent = SPLIT_NAME[v]; b.dataset.v = v; };
  if (!flip || reduceMotion() || !b.animate) return set();
  b.animate([{ transform: "rotateX(0)" }, { transform: "rotateX(90deg)" }], { duration: 130, easing: "ease-in" }).onfinish = () => {
    set();
    b.animate([{ transform: "rotateX(-90deg)" }, { transform: "rotateX(0)" }], { duration: 170, easing: "cubic-bezier(.2,.8,.2,1)" });
  };
}
/** Перевод голосом и тафсир (Mi 2026-12-13): только админам и тем, кому админ открыл доступ в админке. */
const extras = () => Boolean(S.cfg?.extras);
/** The tafsir goes into the reel: switched on, and the user has access to it. */
const tfOn = () => extras() && $("tafsirOn").checked;
function readEff() {
  if (S.read === "ar" || !extras()) return "ar";
  return S.output !== "mp3" && !$("subsOn").checked && !$("trOn").checked ? "tr" : "both";
}
function showTrWhen(flip) {
  const b = $("trWhen"), t = b.querySelector("span");
  const set = () => { t.textContent = TR_WHEN[S.trWhen]; b.dataset.v = S.trWhen; };
  if (!flip || reduceMotion() || !b.animate) return set();
  b.animate([{ transform: "rotateX(0)" }, { transform: "rotateX(90deg)" }], { duration: 130, easing: "ease-in" }).onfinish = () => {
    set();
    b.animate([{ transform: "rotateX(-90deg)" }, { transform: "rotateX(0)" }], { duration: 170, easing: "cubic-bezier(.2,.8,.2,1)" });
  };
}
function setRead(v) {
  S.read = v === "tr" || v === "both" ? "both" : "ar";
  $("readOn").checked = S.read === "both";
  if (S.read !== "ar") loadNarrator().catch(() => {});
  refreshAyahs(true);
  syncOpts(); summary();
}
function syncOpts() {
  // A switch opens its settings smoothly; off hides them.
  // «anyText»: the text look shows while the ayah or the translation is on screen.
  const on = (id) => (id === "anyText" ? $("subsOn").checked || $("trOn").checked : $(id).checked);
  showSplit(false);
  document.querySelectorAll(".reveal[data-for]").forEach((o) => o.classList.toggle("open", on(o.dataset.for)));
}
function setOutput(v) {
  S.output = v;
  // MP3: nothing is on screen, so the step «Текст и аудио» hides (the translation voice is in «Аяты и чтец»).
  $("looksSec").classList.toggle("hidden", v === "mp3");
  // MP3 has no picture: «Вид и фон» hides too (unused steps hide, Mi 2026-12-13).
  $("pinSec").classList.toggle("hidden", v === "mp3");
  $("reelOnly").classList.toggle("hidden", v === "mp3");
  $("go").textContent = v === "mp3" ? "Собрать MP3" : "Собрать ролик";
  summary();
}
/** The translation fetched from the source: needed when it is on screen or read aloud; otherwise none. */
function trValue() { return $("trOn").checked || readEff() !== "ar" ? $("translation").value || "none" : "none"; }
/** What is on screen: the ayah, its translation, both or nothing (the two switches are independent). */
function textMode() {
  if (S.output === "mp3") return "none";
  const a = $("subsOn").checked, t = $("trOn").checked && trValue() !== "none";
  return a && t ? "both" : a ? "ayah" : t ? "tr" : "none";
}
function summary() {
  selHints();
  if (!S.cfg) return;
  const rec = S.cfg.reciters.find((r) => r.id === $("reciter").value)?.title ?? "";
  const tr = S.cfg.translations.find((t) => t.id === trValue());
  const n = count();
  const bits = [`📖 ${n} ${n % 10 === 1 && n % 100 !== 11 ? "аят" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? "аята" : "аятов"}`, `🎙 ${rec}`];
  bits.push(readEff() === "tr" ? `🔊 Перевод голосом ${narratorName()}` : readEff() === "both" ? `🔊 Аят, перевод ${TR_WHEN[S.trWhen]}` : "🔊 Чтец");
  if (S.output === "mp3") bits.push("🎧 MP3");
  else {
    const m = textMode(), how = `, ${SPLIT_NAME[$("show").value] ?? "целиком"}`;
    bits.push(m === "both" ? `💬 Аят + ${tr.title}${how}` : m === "ayah" ? `💬 Аят на экране${how}` : m === "tr" ? `💬 Только перевод: ${tr.title}` : "Без текста");
    bits.push(S.picked.length ? `🖼 Кадров: ${S.picked.length}` : S.cfg.stock ? `🏞 Кадры: ${framesWord()}` : "🌙 Спокойный фон");
    bits.push(`🎬 Reels ${S.format}`);
  }
  const tfIn = tfOn();
  if (tfIn) bits.push(`📚 Тафсир после аята${S.tf.voice === "own" ? ", мой голос" : ""}`);
  refreshLength();
  if (lenSec()) bits.push(`⏱ ≈ ${fmt(lenSec() + (tfIn ? tfSec() + 1 : 0))}`);
  reelData(n, tfIn);
  autoHint();
  if (!S.building) stepSums(rec, tr);
  screen?.sumPaint();
}
/**
 * «Данные ролика» над кнопкой (Mi 2026-12-15): сколько идёт чтение Корана, чтение перевода, тафсир, паузы и общая длина.
 * Части приходят с сервера вместе с длиной (`/quran/timeline`); пока их нет, видна только примерная общая длина.
 */
function reelData(n, tfIn) {
  const box = $("summary");
  const total = lenSec();
  if (!total) { box.replaceChildren(); return; }
  const real = (() => { try { return S.real?.body === timelineBody() ? S.real : null; } catch { return null; } })();
  const tf = tfIn ? tfSec() + 1 : 0;
  const rows = [];
  // В скобках под названием (Mi 2026-12-15): кто читает и когда звучит перевод, чтобы перед сборкой всё перепроверить.
  const reciter = S.cfg.reciters.find((x) => x.id === $("reciter").value)?.title ?? "";
  const trHow = [recordedTr() ? "запись" : "диктор", readEff() === "tr" ? "вместо чтеца" : TR_WHEN_FULL[S.trWhen]].join(", ");
  if (real) {
    if (real.rec) rows.push(["Чтение Корана", real.rec, reciter]);
    if (real.tr) rows.push(["Чтение перевода", real.tr, trHow]);
  }
  if (tf) rows.push(["Тафсир", tf]);
  const all = total + tf;
  const pause = real ? all - rows.reduce((x, [, v]) => x + v, 0) : 0;
  if (pause >= 1) rows.push(["Паузы", pause]);
  const word = n % 10 === 1 && n % 100 !== 11 ? "аят" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? "аята" : "аятов";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const head = el("div", "qd-h");
  head.append(el("span", "", "Ролик"), el("span", "", `${n} ${word}`));
  const list = el("dl", "qd-l");
  for (const [k, v, note] of rows) {
    const dt = el("dt", "", k);
    if (note) dt.append(el("small", "", `(${note})`));
    list.append(dt, el("dd", "", fmt(v)));
  }
  if (S.output === "reel") list.append(el("dt", "", "Текст на экране"), el("dd", "qd-v", SCREEN_TEXT[textMode()] ?? ""));
  const sum = el("div", "qd-t");
  sum.append(el("span", "", "Общая длина"), el("b", "", `${real ? "" : "≈ "}${fmt(all)}`));
  box.replaceChildren(head, ...(rows.length ? [list] : []), sum, ...(S.output === "reel" ? framesData(n, all, el) : []));
}

const TR_WHEN_FULL = { part: "после каждого предложения", ayah: "в конце каждого аята", end: "в конце ролика" };
const SCREEN_TEXT = { both: "аят и перевод", ayah: "только аят", tr: "только перевод", none: "без текста" };
const plural = (k, one, few, many) => (k % 10 === 1 && k % 100 !== 11 ? one : k % 10 >= 2 && k % 10 <= 4 && (k % 100 < 10 || k % 100 >= 20) ? few : many);
/**
 * «Кадры» in the data block (Mi 2026-12-15): what is picked (2 фото, 3 видео), how long the videos are, the mode of
 * «Как менять кадры» and, in one grey line, how the frames will go under it, counted as the render counts them.
 */
function framesData(n, total, el) {
  const head = el("div", "qd-h qd-sec");
  const picked = S.picked;
  if (!picked.length) {
    head.append(el("span", "", "Кадры"), el("span", "", framesWord()));
    const list = el("dl", "qd-l");
    list.append(el("dt", "", "Как менять кадры"), el("dd", "qd-v", fitTitle()));
    return [head, list];
  }
  const vids = picked.filter((p) => p.type === "video").length, photos = picked.length - vids;
  head.append(el("span", "", "Кадры"), el("span", "", `${picked.length} всего`));
  const list = el("dl", "qd-l");
  const vsec = videoSec();
  // Фото и видео отдельными строками (Mi 2026-12-15), у видео их общая длина.
  if (photos) list.append(el("dt", "", "Фото"), el("dd", "", String(photos)));
  if (vids) list.append(el("dt", "", "Видео"), el("dd", "", `${vids} · ${fmt(vsec)}`));
  const fit = $("fit").value;
  list.append(el("dt", "", "Как менять кадры"), el("dd", "qd-v", fitTitle()));
  const m = picked.length;
  const photo = $("autoShot").checked ? 4 : Number($("shot").value) || 4;
  const have = vsec + photos * photo;
  let how = "";
  if (fit === "ayah") how = m >= n ? `По кадру на аят, ≈ ${fmt(total / n)} каждый` : `${m} ${plural(m, "кадр", "кадра", "кадров")} на ${n} ${plural(n, "аят", "аята", "аятов")}: пойдут по кругу`;
  else if (fit === "every") {
    const need = Math.max(1, Math.ceil(total / shotSec() - 1 / 3)); // как everyStarts: короткий остаток остаётся за последним кадром
    how = m < need ? `${need} ${plural(need, "смена", "смены", "смен")} на ${m} ${plural(m, "кадр", "кадра", "кадров")}: пойдут по кругу` : m > need ? `В ролик войдут первые ${need} из ${m}` : "Каждый кадр по разу";
  } else if (fit === "equal") how = `Каждому кадру ≈ ${fmt(total / m)}${m < total / 15 ? ", кадры повторятся" : ""}`;
  else if (fit === "last") how = have >= total - 0.5 ? `Видео целиком, хватит на весь ролик` : `Не хватает ≈ ${fmt(total - have)} видео`;
  else if (fit === "length") how = have > total + 0.5 ? `Срежется ≈ ${fmt(have - total)} с самых длинных видео` : have < total - 0.5 ? `Видео короче ролика на ${fmt(total - have)}: замедлятся` : "Видео ровно по длине ролика";
  const note = el("p", "qd-n" + (fit === "last" && have < total - 0.5 ? " bad" : ""), how);
  return [head, list, ...(how ? [note] : [])];
}

/** What a folded step shows under its name: the current choice in a few words. */
function stepSums(rec, tr) {
  const r0 = S.rows[0];
  const ref = `${S.cfg.surahs[r0.surah - 1]?.name ?? ""} ${r0.surah}:${r0.from}${r0.to > r0.from ? `–${r0.to}` : ""}${S.rows.length > 1 ? ` и ещё ${S.rows.length - 1}` : ""}`;
  // Перевод голосом и тафсир живут в первом шаге: на сложенном шаге видно, что они включены.
  setSum("sumAyahs", [ref, rec, readEff() !== "ar" ? "перевод вслух" : null, tfOn() ? "тафсир" : null]);
  const pin = S.pin ? pinOf(S.pin) : null;
  const lookName = pin ? pin.title : ownLookName();
  // «Вид и фон»: the look and what the frames are (без «вид кадра: …», Mi 2026-12-14: путал с выбранным видом).
  const themes = S.cfg.themes.filter((t) => S.themes.has(t.id)).map((t) => t.title.toLowerCase());
  const bg = S.picked.length ? `кадров: ${S.picked.length}` : !S.cfg.stock ? "тёмный фон"
    : themes.length && !byMeaning() ? `стоки: ${themes.slice(0, 2).join(", ")}` : `кадры: ${framesWord()}`;
  setSum("sumLook", [pin ? pin.title : `Свой стиль: ${lookName}`, bg]);
  const m = textMode();
  setSum("sumText", m === "none" ? ["Без текста на экране"]
    : m === "tr" ? ["Только перевод", tr.title, lookName]
    : [`Аят ${SPLIT_NAME[$("show").value] ?? "целиком"}`, m === "both" ? `перевод: ${tr.title}` : "без перевода", lookName]);
  setSum("sumReel", S.output === "mp3" ? ["Только MP3"] : [`Reels ${S.format}`, $("titleOn").checked && $("titleText").value.trim() ? `заголовок: ${$("titleText").value.trim()}` : "без заголовка", ...(topicOn() ? ["тема"] : [])]);
  // Строка «Тафсир» в первом шаге: выключен — «выкл», включён — чей тафсир и примерная длина.
  const sec = tfSec();
  setSum("tafsirName", $("tafsirOn").checked ? [tfQuotes() ? "Цитаты из тафсиров" : tfAna() ? "Языковой разбор" : $("tafsir").selectedOptions[0]?.textContent.replace(/ · араб\.$/, "") ?? "", S.tf.mode === "summary" ? "выжимка" : null, sec ? `≈ ${fmt(sec)}` : null] : ["выкл"]);
}
function setSum(id, parts) { $(id).textContent = parts.filter(Boolean).join(" · "); }

// ---------- the accordion: a tap opens a step, a second tap folds it; the rail shows the build going down ----------
const steps = () => [...document.querySelectorAll("#acc .step")];
function openStep(step, open) {
  for (const o of steps()) {
    const on = o === step && open;
    o.classList.toggle("open", on);
    o.querySelector(".acc-h").setAttribute("aria-expanded", on ? "true" : "false");
  }
  if (open) setTimeout(() => step.scrollIntoView({ block: "nearest", behavior: "smooth" }), 430);
}
function initAccordion() {
  for (const step of steps()) {
    const h = step.querySelector(".acc-h");
    const tap = () => {
      if (S.building) return;
      if (S.railDone) clearRail();
      haptic();
      openStep(step, !step.classList.contains("open"));
    };
    h.onclick = tap;
    h.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tap(); } };
  }
}
function fillRail(step, pct, sec) {
  const f = step.querySelector(".rail .fl");
  f.style.setProperty("--d", `${sec}s`);
  f.style.setProperty("--f", `${pct}%`);
}
function clearRail() {
  S.railDone = false;
  for (const st of steps()) { st.classList.remove("run", "fin"); fillRail(st, 0, 0); }
  summary();
}
/**
 * Which step the build is at, by the job status. The tafsir (its own page since 2026-12-13) is voiced first on the
 * server (status «voicing»): the rail waits on the first step meanwhile.
 */
const BUILD = {
  ayahs: { run: "Получаю аяты и чтение…", fin: "Аяты и чтение получены" },
  look: { run: "Готовлю вид и кадры…", fin: "Вид и кадры готовы" },
  text: { run: "Готовлю текст и перевод…", fin: "Текст готов" },
  reel: { run: "Собираю ролик…", fin: "Готово" },
};
/**
 * Where the rail stands among the visible steps (`n` of them, the last one is «Ролик»), by the job status. Every visible
 * step has a text in BUILD, so the gold line has no gaps (Mi 2026-12-13: «Вид» stayed empty between filled steps).
 * Before rendering: the first step. While rendering (text, look and frames are one stage on the server): one step
 * further at each check, up to «Ролик». Uploading: «Ролик». Done: all filled. The rail never goes back.
 */
function buildIndex(status, prev, n) {
  const last = n - 1;
  let at = status === "done" ? n : status === "uploading" ? last : status === "rendering" ? Math.max(prev + 1, 1) : 0;
  at = Math.max(at, prev);
  return status === "done" ? n : Math.min(at, last);
}
/**
 * Часики сборки (Mi 2026-12-15): вместо «Собираю ролик…» с точками идёт время с начала сборки, 0:01, 0:02…
 * Стрелка часов делает оборот за минуту. После сборки видно, сколько она заняла.
 */
const CLOCK = '<svg class="qclock" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.2"/><path class="qc-h" d="M12 12V7.6"/><path class="qc-m" d="M12 12V5"/></svg>';
function buildClock(text) {
  const box = $("status");
  if (!box.querySelector(".qclock")) box.innerHTML = `${CLOCK}<span class="qc-s"></span><b class="qc-t" aria-live="off"></b>`;
  box.classList.add("qtimer");
  box.querySelector(".qc-s").textContent = text;
  box.querySelector(".qc-t").textContent = fmtDur((Date.now() - S.buildT0) / 1000);
  screen?.build(`${text || STATUS.rendering} · ${fmtDur((Date.now() - S.buildT0) / 1000)}`);
}
function stopClock(done) {
  clearInterval(S.clockTimer);
  screen?.build("");
  const box = $("status");
  box.classList.remove("qtimer");
  const took = fmtDur((Date.now() - S.buildT0) / 1000);
  if (!done) return;
  box.innerHTML = `${CLOCK}<span class="qc-s">Собрано за</span><b class="qc-t">${took}</b>`;
  box.classList.add("qtimer", "qdone-t");
}
function startBuild() {
  S.building = true; S.railDone = false; S.buildAt = -1;
  $("cancelBuild").classList.remove("hidden");
  S.buildT0 = Date.now(); S.buildText = STATUS.queued;
  $("status").classList.remove("qdone-t");
  clearInterval(S.clockTimer);
  buildClock(S.buildText);
  S.clockTimer = setInterval(() => buildClock(S.buildText), 1000);
  document.querySelector("main").classList.add("building");
  openStep(null, false);
  if (screen) openPage("build", "Ролик");
  for (const st of steps()) { st.classList.remove("run", "fin"); fillRail(st, 0, 0); }
  showBuild("queued");
}
function showBuild(status) {
  const list = steps().filter((st) => !st.classList.contains("hidden") && BUILD[st.dataset.step]);
  const at = buildIndex(status, S.buildAt, list.length);
  S.buildAt = at;
  list.forEach((st, i) => {
    const b = BUILD[st.dataset.step];
    const fin = i < at, run = i === at;
    st.classList.toggle("fin", fin);
    st.classList.toggle("run", run);
    if (fin) fillRail(st, 100, .4);
    else if (run && !st.dataset.filling) { st.dataset.filling = "1"; requestAnimationFrame(() => requestAnimationFrame(() => fillRail(st, 85, 12))); }
    if (!run) delete st.dataset.filling;
    if (fin || run) $(st.querySelector(".sum").id).textContent = fin ? b.fin : b.run;
  });
}
function endBuild(ok) {
  S.building = false;
  document.querySelector("main").classList.remove("building");
  for (const st of steps()) delete st.dataset.filling;
  if (ok) S.railDone = true; // the filled rail stays until the next tap on a step
  else clearRail();
}
/**
 * «Стиль текста»: «Стандартный» first (built in, always there: Mi 2026-12-12), then «Последний вариант» (what was last
 * set in the editor without saving it under a name; it used to be called «Мой обычный стиль»), then «Мои стили».
 */
function lookItems(looks) {
  return [{ id: "std", title: "Стандартный" }, { id: "", title: "Последний вариант" }, ...looks.map((l) => ({ id: l.id, title: `⭐ ${l.name}` }))];
}
/** Вид кадра и подписи карточки `id` переходят своему стилю; текст при этом расставляет сам стиль. */
function frameToOwn(id) {
  const { at, dy, arFont, trFont, trCaps, trPx, trUp, trGap, trY, put: _, ...rest } = S.pinFrames?.[id] || plain(A.P(id)), put = S.pinFrames?.own?.put;
  // Перенесённые подписи стоят, где стояли; место заголовка уже в стиле.
  const { head, ...own } = at || {};
  S.pinFrames = { ...S.pinFrames, own: { ...rest, ...(Object.keys(own).length ? { at: own } : {}), ...(put ? { put } : {}) } };
  A.forget("own");
  keepChoice();
}
/** Back from the editor: the list of «Мои стили» may have changed; the look shown there is the one used. */
function afterEditor() {
  const was = screen ? curLook() : null;
  const old = new Map((S.cfg.looks || []).map((l) => [l.id, l.pv]));
  const looks = myStyles().map((m) => ({ id: m.id, name: m.name, pv: old.get(m.id) ?? null }));
  S.cfg.looks = looks;
  if (!lookEdit || lookEdit.left) ownLive();
  if (lookEdit && !lookEdit.left) {
    // Правили готовый вид: он и остаётся выбранным, правки уже в нём.
    lookEdit.flush(); lookEdit = null;
    fillSelect("look", lookItems(looks), lookVal()); syncLookRow();
    screen.repaint(); screen.repaintBg(); screen.flags();
    summary(); keepChoice();
    return;
  }
  const left = lookEdit; lookEdit = null;
  fillSelect("look", lookItems(looks), currentMyStyle() || "");
  S.fromStudio = true;
  // The editor makes the user's own look: a ready one picked before gives way to it, its frame settings stay.
  if (S.pin) { S.pin = ""; paintPins(); savePrefsSoon(); }
  syncLookRow();
  summary();
  if (screen) {
    // Карточка ленты, открытая в редакторе, стала своим стилем: её вид кадра и подписи остаются с ним (переносы подписей,
    // сдвиг текста и шрифты на выбор — только у карточек ленты, свой стиль раскладывает редактор).
    if (was && was !== "own" && !left) frameToOwn(was);
    screen.sync("own");
    mirror("own", plain(A.P("own")));
    freshOwnLooks();
  }
}
function fillLooks() {
  fillSelect("look", lookItems(S.cfg.looks || []), "std");
}

// ---------- the page remembers the user's choice ----------
function setIf(id, v, ok = true) {
  if (v === undefined || !ok) return;
  const x = $(id);
  if (x.type === "checkbox") x.checked = Boolean(v);
  else if (x.tagName === "SELECT") { if ([...x.options].some((o) => o.value === String(v))) x.value = String(v); }
  else x.value = String(v);
}
/** The last choice comes back; a link with ayahs (?s=…) keeps its ayahs. */
function applyPrefs(p, fromLink) {
  if (!fromLink && Array.isArray(p.rows) && p.rows.length) {
    // Сохранённый выбор сверх предела ролика (барабан давал закрыть его с перебором) открывается в пределе: иначе текст
    // аятов не грузится, и карточка показывает 94:5 под строкой с другими аятами (Mi 2026-12-20).
    S.rows = capRows(p.rows.map((r) => {
      const n = maxOf(r.surah);
      const from = Math.min(Math.max(1, r.from), n);
      return { surah: r.surah, from, to: Math.min(Math.max(from, r.to), n) };
    }), S.cfg?.maxAyahs || 30);
  }
  setIf("basmala", p.basmala);
  setIf("istiadha", p.istiadha);
  showReciter(p.reciter);
  if (p.translation === "none") $("trOn").checked = false;
  setIf("trOn", p.trOn);
  // The translation is always Elmir Kuliev's (решение владельца 2026-12-11): a translator saved earlier is not restored.
  if (p.trWhen in TR_WHEN) { S.trWhen = p.trWhen; showTrWhen(false); }
  if (p.trVoice in TR_VOICES) { S.trVoice = p.trVoice; showTrVoice(false); }
  if (p.read) setRead(p.read);
  setIf("tafsirOn", p.tafsirOn);
  setIf("tafsir", p.tafsir);
  setIf("tafsirShow", p.tafsirShow);
  Q?.restore(p);
  if (p.tafsirMode) setTfMode(p.tafsirMode);
  if (p.tafsirSec) { S.tf.sec = p.tafsirSec; $("tfLen").querySelectorAll("button").forEach((x) => x.classList.toggle("on", Number(x.dataset.s) === p.tafsirSec)); }
  if (p.tafsirVoice) setTfVoice(p.tafsirVoice);
  if (p.tafsirOwn) ownFromPrefs(p.tafsirOwn);
  if (typeof p.tafsirRu === "boolean") $("tfRu").checked = p.tafsirRu;
  if (typeof p.tafsirText === "string" && p.tafsirFor) { $("tafsirEdit").value = p.tafsirText; S.tf.for = p.tafsirFor; }
  if (p.output) S.output = p.output;
  if (p.format) S.format = p.format;
  S.stencil = p.stencil === true;
  // «Мои фото и видео» и «Кадры со стоков» только раскрывают загрузку и галерею над лентой видов (Mi 2026-12-13):
  // страница открывается с ними сложенными, чтобы карточки видов были сразу на виду. Ролик берёт стоки всегда.
  if (Array.isArray(p.themes)) S.themes = new Set(p.themes);
  setIf("query", p.query);
  S.meaning = typeof p.byMeaning === "boolean" ? p.byMeaning : undefined; S.pickedWas = null;
  S.placed = Array.isArray(p.placed) ? p.placed.map((x) => ({ ...x })) : []; S.placedOff = {}; S.refused = Array.isArray(p.refused) ? [...p.refused] : []; S.placedRev++;
  // Вид треда с включённым подбором: его прежняя подборка кадров ждёт, пока подбор выключат.
  if (S.meaning && FZ?.tpl && FZ.byTopic() && S.picked.length) { S.pickedWas = S.picked; S.picked = []; }
  // «Без людей и лиц» всегда включено (Mi 2026-12-14): переключателя на странице нет.
  setIf("shuffle", p.shuffle);
  setIf("transition", p.transition);
  setIf("slowmo", p.slowmo);
  // «Равномерно» с выключенной «Сменой кадра самой» было тем же, что «Каждые N секунд» (Mi 2026-12-26).
  const every = p.fit === "every" || (p.fit === "equal" && p.autoShot === false);
  setIf("fit", every ? "every" : p.fit);
  setIf("autoShot", every ? true : p.autoShot);
  S.shotOld = every ? undefined : p.shotSec;
  if (every || p.autoShot === false) setIf("shot", p.shotSec); else $("shot").value = 10;
  // «Вид кадра»: a saved choice comes back with its parts; an older one starts from «Кино».
  if (p.pinFrames && typeof p.pinFrames === "object") S.pinFrames = { ...p.pinFrames };
  pickBgLook(p.bgLook || "cinema", true);
  if (p.bgLook) {
    setIf("gradeAmt", p.gradeAmt); setIf("vignette", p.vignette); setIf("grain", p.grain); setIf("motion", p.motion); setIf("transition", p.transition);
    bgLookLabels();
  }
  setIf("subsOn", p.subsOn);
  setIf("show", p.show);
  setIf("trText", p.trText);
  setIf("numOn", p.numOn);
  setIf("hlOn", p.hlOn);
  setIf("learnOn", p.learnOn);
  setIf("topicOn", p.topicOn);
  if (["ruku", "qul", "zuhayli"].includes(p.topicSrc)) S.topicSrc = p.topicSrc;
  paintTopics();
  hlRow();
  // «Название суры и аята» убрано со страницы (2026-12-11): старый выбор не поднимаем, слой выключен.
  setIf("look", p.look);
  // «Вид»: the ready look picked last, with its settings as they were saved.
  S.pin = typeof p.pin === "string" && pinOf(p.pin) ? p.pin : "";
  S.dim = Number(p.dim) || 0; S.labelFmt = p.labelFmt || "name"; S.reciterOn = p.reciterOn === true;
  if (S.pin) setIf("labelOn", p.labelOn);
  syncLookRow();
  S.numMark = numMarkOf(p.numMark);
  if (typeof p.srcOn === "boolean") S.srcOn = p.srcOn;
  if (p.stopFade && typeof p.stopFade === "object") S.stopFade = fadeFromPrefs(p.stopFade);
  // «Настройки → QR-код» (Mi 2026-12-21): вид кода в настройках человека; «Когда», выбранный до редактора, переходит туда.
  S.qrStyle = qrStyleOf(S.cfg?.qr?.style);
  if (!S.cfg?.qr?.styleSet && ["start", "end"].includes(p.qrWhen)) S.qrStyle.when = p.qrWhen;
  S.qrDragAt = Number.isInteger(p.qrDragAt) ? p.qrDragAt : 0;
  // Место, выбранное в редакторе после сдвига пальцем, сильнее сдвига: тот забывается у всех карточек.
  if (S.qrStyle.placeAt > S.qrDragAt) clearQrDrags();
  showNumMark(false);
  paintPins();
}
function collectPrefs() {
  return {
    rows: ranges(), basmala: $("basmala").checked, istiadha: $("istiadha").checked, reciter: S.recLost || $("reciter").value, translation: $("translation").value, trOn: $("trOn").checked, read: S.read, trWhen: S.trWhen, trVoice: S.trVoice,
    tafsirOn: $("tafsirOn").checked, tafsir: $("tafsir").value || undefined,
    // The text is kept with the ayahs it is for; a text longer than the limit is loaded again next time.
    ...(tfText() && tfText().length <= tfMax() && S.tf.for ? { tafsirText: tfText(), tafsirFor: S.tf.for } : {}),
    ...(Q ? Q.prefs() : {}),
    tafsirMode: S.tf.mode, tafsirSec: S.tf.sec, tafsirRu: $("tfRu").checked || undefined, tafsirVoice: S.tf.voice, tafsirOwn: S.tf.ownId || undefined, tafsirShow: $("tafsirShow").checked,
    output: S.output, format: S.format, myOn: $("myOn").checked, stock: $("stock").checked, source: $("stockSource").value,
    themes: [...S.themes], query: $("query").value.trim(), byMeaning: S.meaning, noPeople: $("noPeople").checked, shuffle: $("shuffle").checked,
    transition: $("transition").value, slowmo: $("slowmo").value || undefined, fit: $("fit").value || undefined, autoShot: autoShot(), shotSec: shotSec(),
    bgLook: S.bgLook, ...bgLookParts(),
    subsOn: $("subsOn").checked, look: lookVal(), show: $("show").value, trText: $("trText").checked, numOn: $("numOn").checked, hlOn: $("hlOn").checked, learnOn: $("learnOn").checked, labelOn: $("labelOn").checked, topicOn: $("topicOn").checked, topicSrc: S.topicSrc || "ruku",
    pin: S.pin || "", pinFrames: S.pinFrames && Object.keys(S.pinFrames).length ? S.pinFrames : undefined, dim: S.dim || 0, labelFmt: S.labelFmt || "name", reciterOn: !!S.reciterOn, numMark: S.numMark || "mushaf", stencil: !!S.stencil,
    ...(S.stopFade ? { stopFade: S.stopFade } : {}),
    ...(typeof S.srcOn === "boolean" ? { srcOn: S.srcOn } : {}),
    ...(S.qrDragAt ? { qrDragAt: S.qrDragAt } : {}),
    // The picked frames are kept in the project (просьба Mi 2026-12-12): it opens with the same background.
    picked: S.picked.map((p) => (p.photo ? { photo: p.photo, type: p.type } : { url: p.url, type: p.type, thumb: p.thumb || undefined, dur: p.dur || undefined })),
    // Кадры, поставленные под аяты, и забракованные: у этих же аятов ряд потом такой же.
    ...(S.placed.length ? { placed: S.placed } : {}), ...(S.refused.length ? { refused: S.refused } : {}),
  };
}
let saveTimer = null;
// Шаги страницы с телефона владельца (Mi 2026-12-20: «посмотри лог, где он виснет»; белый экран при выборе чтеца на
// iPhone, на стенде не повторяется). Каждый шаг уходит сразу: если страница зависнет, последний дошедший шаг и есть место.
let trBeat = 0;
function trace(msg) {
  if (!S.cfg?.owner) return;
  try {
    fetch("/api/track", { method: "POST", keepalive: true, body: JSON.stringify({ step: "client_trace", detail: `${(performance.now() / 1000).toFixed(2)} ${msg}` }), headers: { "Content-Type": "application/json", "X-Telegram-Init-Data": initData } }).catch(() => {});
  } catch { /* запись шагов не мешает странице */ }
}
/** Пульс на 20 с после выбора: где он оборвался, там страница и встала. */
function traceBeat(what) {
  clearInterval(trBeat);
  let n = 0;
  trBeat = setInterval(() => { trace(`beat ${what} ${++n}`); if (n >= 10) clearInterval(trBeat); }, 2000);
}
addEventListener("error", (e) => trace(`error ${e.message} @ ${String(e.filename || "").split("/").pop()}:${e.lineno}`));
addEventListener("unhandledrejection", (e) => trace(`reject ${String(e.reason?.message || e.reason).slice(0, 200)}`));
addEventListener("pagehide", () => trace("pagehide"));
/**
 * «Чтецы» админки: загрузить чтеца целыми сурами (без id) или открыть его имя, обложку и суры (Mi 2026-12-24: «пропала
 * функция загрузить чтецов»). Выбор страницы сохраняется, «Назад» оттуда ведёт на этот же экран.
 */
function openReciterAdmin(id) {
  savePrefs(true);
  goPage(`/admin/?tab=reciters${id ? `&id=${encodeURIComponent(id)}` : ""}&back=${encodeURIComponent(location.pathname + location.search)}`);
}
function savePrefsSoon() { clearTimeout(saveTimer); saveTimer = setTimeout(() => savePrefs(false), 1200); }
function savePrefs(leaving) {
  if (!S.cfg) return;
  clearTimeout(saveTimer);
  // Цикл «Контент-завода»: выбор страницы — шаблон цикла и пост, а не обычный выбор раздела.
  if (FZ) { FZ.save(collectPrefs(), leaving); return; }
  // Opened from the kept copy: the project to save into is known once the server has answered.
  if (S.waiting && !leaving) { S.waiting.then(() => { S.waiting = null; savePrefs(false); }); return; }
  const prefs = collectPrefs();
  // `recPicked`: чтеца в этот заход выбрал человек. Без этого чтец открытого старого проекта не становится чтецом следующих.
  const body = JSON.stringify({ ...prefs, recPicked: Boolean(S.recPicked) });
  if (body === S.savedPrefs) return;
  S.savedPrefs = body;
  if (S.keep) patchKept(KEPT, (c) => ({ ...c, prefs }));
  fetch(`/api/quran/prefs${S.projectId ? `?project=${encodeURIComponent(S.projectId)}` : ""}`, { method: "PUT", body, keepalive: leaving, headers: { "Content-Type": "application/json", "X-Telegram-Init-Data": initData } })
    .catch(() => { S.savedPrefs = null; });
}

/**
 * Тело запроса сборки ролика (без тафсира: его текст готовится отдельно). `tpl`: для шаблона треда «Контент-завода» —
 * без того, что принадлежит одному ролику (аяты, название, проект), и без выбранных кадров: они уходят в шаблон отдельно,
 * подборкой на все ролики треда, а здесь остаётся, что брать, если их не станет. Этим телом тред с «Автомонтажом» собирает
 * ролики сам (Mi 2026-12-23), поэтому ролик с кнопки «Смонтировать» и ролик автомонтажа получаются одинаковыми.
 */
function renderBody(tpl) {
  const picked = tpl ? [] : S.picked, mean = byMeaning();
  return {
    ...(tpl ? {} : { ranges: ranges(), title: $("name").value.trim() || undefined, projectId: S.projectId || undefined }),
    translation: trValue(), basmala: $("basmala").checked, istiadha: istiadhaOn(), reciter: $("reciter").value, show: $("show").value,
    read: readEff(), trWhen: S.trWhen, trVoice: S.trVoice, narrator: readEff() !== "ar" && S.trVoice === "tts" ? S.tf.vp : undefined,
    stopFade: stopFadeOn() || undefined,
    qr: (S.output !== "mp3" && H.qrShown()) || undefined, qrWhen: S.output !== "mp3" && H.qrShown() ? S.qrStyle.when : undefined,
    output: S.output, format: S.format,
    visuals: {
      // Picked frames go in this order; with none picked the stock frames are chosen automatically.
      own: false, stock: $("stock").checked && S.cfg.stock, source: $("stockSource").value,
      picked: picked.map((p) => (p.photo ? { photo: p.photo, type: p.type } : { url: p.url, type: p.type })),
      // Nothing picked under a ready look: the frames come from the look's own theme (its card shows the first of them).
      // Кадры по смыслу идут в порядке аятов: перемешать их нельзя.
      ...lookTheme(picked), noPeople: $("noPeople").checked, shuffle: !mean && $("shuffle").checked,
      transition: $("transition").value, shotSec: shotSec(), autoShot: autoShot(),
      slowmo: $("slowmo").value || "blend", fit: $("fit").value || "ayah",
      ...bgLookParts(), dim: S.dim || 0,
      // У треда свои кадры под аятами лежат в шаблоне отдельно, по темам.
      ...(mean && !tpl ? { placed: placedHere(), refused: S.refused } : {}),
    },
    // After the editor the look it shows (saved as the user's look) is used as is, unsaved tweaks too.
    lookStyle: (S.pin && pinOf(S.pin)?.edited && pinOf(S.pin).style) || undefined,
    titleText: $("titleOn").checked ? $("titleText").value : "", lookId: S.pin ? `pin:${S.pin}` : S.fromStudio ? undefined : $("look").value || undefined,
    subtitles: { enabled: textMode() !== "none", ayahOn: $("subsOn").checked, trOn: $("trOn").checked, trText: $("trText").checked, label: $("labelOn").checked, labelFmt: S.labelFmt || "name",
      reciterName: !!S.reciterOn, numMark: S.numMark || "mushaf", num: $("numOn").checked, hl: hlAvailable() && $("hlOn").checked, learn: $("learnOn").checked, topic: topicOn(), topicSrc: S.topicSrc || "ruku", ...cardFields() },
  };
}
async function go(fromFactory) {
  if (reciterMissing()) return;
  // Шаблон цикла «Контент-завода»: кнопка внизу одобряет вид, а ролики собирает лента цикла своей кнопкой.
  if (FZ && !fromFactory) { FZ.make(); return; }
  // Сборка уже запускается: кнопку «Сделать» нажали второй раз.
  if ($("go").disabled) return;
  if (count() > S.cfg.maxAyahs) return toast(`Не больше ${S.cfg.maxAyahs} аятов в одном ролике.`);
  // Ролик до 3 минут (Mi 2026-12-20), у админов без предела: длина та же, что в сводке под телефоном.
  if (S.cfg.maxSec) {
    const sec = screen?.reelSec ? screen.reelSec() : lenSec() + (tfOn() ? tfSec() + 1 : 0);
    if (sec > S.cfg.maxSec + 1) return toast(`Ролик выходит ≈ ${fmt(sec)}, а можно до ${S.cfg.maxSec / 60} мин. Уберите часть аятов.`);
  }
  if (S.photos.some((m) => m.pct != null && m.pct < 1)) return toast("Дождитесь загрузки фото и видео.");
  if (shortOfVideo()) return;
  $("go").disabled = true;
  try {
    // The tafsir follows the ayahs chosen now: a text for other ayahs is loaded (and summarised) again first.
    if (tfOn() && S.tf.for !== tfSig()) showBusy("Готовлю тафсир к новым аятам…");
    const tafsir = await tafsirForBuild().finally(hideBusy);
    // Текст диктора ещё не смотрели: сначала он, потом сборка той же кнопкой (Mi 2026-12-23). Пост «Контент-завода» уже озвучен.
    if (tafsir?.voice === "tts" && !fromFactory && unread(await loadSay(tafsir.text))) {
      $("go").disabled = false;
      return sayPage({ text: tafsir.text, goLabel: S.output === "mp3" ? "Собрать MP3" : "Собрать ролик", onGo: () => go() });
    }
    // The translation read aloud takes the narrator of «Настройки → Настройка голоса».
    if (readEff() !== "ar") {
      await loadNarrator();
      if (!S.tf.vp?.voice) { pickNarrator(); throw new Error("Выберите голос диктора."); }
    }
    const r = await api("/quran/render", { method: "POST", body: JSON.stringify({ tafsir, ...renderBody(false) }) });
    tg?.HapticFeedback?.notificationOccurred?.("success");
    // The project is now numbered and saved in «Мои проекты»; building again here adds a version to it.
    // The next visit to the section starts a new project.
    S.projectId = r.projectId || S.projectId;
    if (r.no) { S.projectNo = r.no; showProject(); }
    FZ?.built(r);
    $("result").classList.add("hidden");
    $("progress").classList.remove("hidden");
    $("status").textContent = "";
    S.jobId = r.jobId;
    startBuild();
    poll(r.jobId);
  } catch (e) { toast(e.message); $("go").disabled = false; }
}
/**
 * «Отменить сборку» (Mi 2026-12-21): сервер останавливает сборку и возвращает попытку, страница возвращается к экрану,
 * чтобы поправить и собрать снова. Ролик успел собраться — отмены нет, опрос покажет готовый файл.
 */
async function cancelBuild() {
  const id = S.jobId, b = $("cancelBuild");
  if (!id || b.disabled) return;
  b.disabled = true;
  try {
    const r = await api(`/jobs/${id}/cancel`, { method: "POST" });
    if (!r.ok) return;
    buildCancelled();
    if (screen) closePage();
    (screen ? screen.toast : toast)("Сборка отменена, попытка не списана");
  } catch (e) { (screen ? screen.toast : toast)(e.message); } finally { b.disabled = false; }
}
/** Сборка отменена (здесь или с другого устройства): часики, нить и кнопка — как до сборки. */
function buildCancelled() {
  clearInterval(S.polling); S.jobId = null;
  stopClock(false);
  $("status").textContent = "Сборка отменена";
  $("go").disabled = false;
  $("cancelBuild").classList.add("hidden");
  endBuild(false);
}
function poll(jobId) {
  clearInterval(S.polling);
  const tick = async () => {
    try {
      const j = await api(`/jobs/${jobId}`);
      if (j.status === "cancelled") { if (S.jobId === jobId) buildCancelled(); else clearInterval(S.polling); return; }
      if (j.status === "done") stopClock(true);
      else if (j.status === "error") { stopClock(false); $("status").textContent = j.errorDetail ? `Ошибка: ${j.errorDetail}` : "Не получилось собрать ролик"; }
      else { S.buildText = STATUS[j.status] || j.status; buildClock(S.buildText); }
      if (j.status !== "error") showBuild(j.status);
      if (j.status === "done" || j.status === "error") {
        clearInterval(S.polling); $("go").disabled = false; S.jobId = null;
        $("cancelBuild").classList.add("hidden");
        endBuild(j.status === "done");
        if (j.status === "done" && j.downloadUrl) { S.doneJob = jobId; S.doneFile = j.file; S.doneBuild = j.buildSec; showResult(j.downloadUrl, S.output); }
        // Готовый ролик (или ошибка) на странице «Ролик», даже если её закрыли во время сборки.
        if (screen) openPage("build", "Ролик");
      }
    } catch {}
  };
  tick(); S.polling = setInterval(tick, 3000);
}
function showResult(url, output) {
  $("result").classList.remove("hidden");
  const isMp3 = output === "mp3";
  $("resVideo").classList.toggle("hidden", isMp3);
  $("resAudio").classList.toggle("hidden", !isMp3);
  (isMp3 ? $("resAudio") : $("resVideo")).src = url;
  bindSaveButtons(api, () => S.doneJob, S.doneFile, S.doneBuild);
}

/** Switches that follow what is connected on the server (stock keys, admin). */
function applyFlags() {
  $("stockFx").classList.toggle("hidden", !S.cfg.stock);
  const both = S.cfg.stockSources?.pixabay && S.cfg.stockSources?.pexels;
  // Источник стоков не выбирается (Mi 2026-12-14): все подключённые идут по очереди, незаметно для пользователя.
  if (both) $("stockSource").value = "both";
  else $("stockSource").value = S.cfg.stockSources?.pexels ? "pexels" : "pixabay";
  $("noStock").classList.toggle("hidden", S.cfg.stock);
  $("adminMenuBtn").classList.toggle("hidden", !S.cfg.isAdmin);
  // «⋮»: служебные кнопки всплывающим меню (Mi 2026-12-14); тап мимо закрывает его.
  const menu = $("adminSec"), mb = $("adminMenuBtn");
  const setMenu = (on) => { menu.classList.toggle("hidden", !on); mb.setAttribute("aria-expanded", String(on)); };
  mb.onclick = (e) => { e.stopPropagation(); haptic(); setMenu(menu.classList.contains("hidden")); };
  document.addEventListener("click", (e) => { if (!menu.classList.contains("hidden") && !menu.contains(e.target)) setMenu(false); });
  $("qExtras").classList.toggle("hidden", !extras());
  // «Цитаты из тафсиров» (Mi 2026-12-19): пока только владельцу, сервер присылает список книг лишь ему.
  $("tfQuotesBtn").classList.toggle("hidden", !S.cfg.quotes);
  if (S.cfg.quotes && !Q) {
    Q = initQuotes({
      $, api, toast, haptic, esc, cfg: S.cfg.quotes, getRanges: ranges, getText: tfText, save: savePrefsSoon,
      onText: (t) => { $("tafsirEdit").value = t; S.tf.for = tfSig(); stopListen(); tfMeta(); summary(); savePrefsSoon(); },
    });
    Q.init();
    Q.restore(S.cfg.prefs || {});
    // Слой «QR-код» на карточке следует за тумблером «Паспорт ролика» и за тем, включён ли тафсир.
    $("tqPassport").addEventListener("change", () => screen?.repaint());
    $("tafsirOn").addEventListener("change", () => screen?.repaint());
    screen?.chips?.(); screen?.repaint();
    if (S.cfg.prefs?.tafsirMode === "quotes") setTfMode("quotes");
  }
  // «Языковой разбор аята» (Mi 2026-12-20): там же, где «Цитаты»; четыре кнопки сегмента — шрифт чуть меньше.
  $("tfAnaBtn").classList.toggle("hidden", !S.cfg.analysis);
  $("tfModeSeg").classList.toggle("four", Boolean(S.cfg.analysis && S.cfg.quotes));
  if (S.cfg.analysis && !AN) {
    AN = initAnalysis({
      $, api, toast, haptic, esc, copyText, cfg: S.cfg.analysis, getRanges: ranges, getText: tfText,
      onText: (t) => { $("tafsirEdit").value = t; S.tf.for = tfSig(); stopListen(); tfMeta(); summary(); savePrefsSoon(); },
    });
    AN.init();
    if (S.cfg.prefs?.tafsirMode === "analysis") setTfMode("analysis");
  }
}
/** The saved choice on the page. */
function showPrefs(p, fromLink) {
  applyPrefs(p || {}, fromLink);
  paintReciters();
  renderRows(); renderThemes(); pickFormat(S.format); changed();
  $("outSeg").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x.dataset.v === S.output));
  setOutput(S.output);
  $("shotV").textContent = $("shot").value;
}
function takeProject(cfg) {
  S.projectId = cfg.project?.id ?? null; S.projectNo = cfg.project?.no ?? null;
  S.heard = new Set(cfg.project?.heard || []);
  // The frames picked in this project come back in the same order (until the user changes the page).
  if (!S.touched && Array.isArray(cfg.project?.picked)) {
    S.picked = cfg.project.picked.filter((p) => p && p.url).map((p) => ({ ...p }));
  }
  showProject();
}
/**
 * The page opened from the copy kept on the phone; now the server's answer has come. The project always comes from
 * the server; the choice too, unless the user has already started changing the page.
 */
function takeFresh(cfg, kept, fromLink) {
  S.cfg = cfg;
  // «Настройки → QR-код» могли поменять, пока страница была закрыта: вид кода — из свежего ответа.
  if (cfg.qr?.styleSet) S.qrStyle = qrStyleOf(cfg.qr.style);
  takeProject(cfg);
  renderFrames();
  if (!same(cfg.looks, kept.looks)) { const v = lookVal(); fillLooks(); setIf("look", v); syncLookRow(); }
  // New reciters (or their marks) came with the server's answer.
  if (!same(cfg.reciters, kept.reciters)) { const v = S.recLost || $("reciter").value; fillSelect("reciter", cfg.reciters, "ar.alafasy"); showReciter(v); hlRow(); }
  applyFlags();
  if (!S.touched && !same(cfg.prefs, kept.prefs)) { showPrefs(cfg.prefs, fromLink); Q?.restore(cfg.prefs); drum?.refresh(); syncOpts(); summary(); }
  else {
    // Страницу уже трогали, но чтеца не выбирали: верен запомненный на сервере, а не копия с этого телефона.
    const was = $("reciter").value;
    if (S.touched && !S.recPicked) showReciter(cfg.prefs?.reciter);
    if ($("reciter").value !== was) $("reciter").dispatchEvent(new Event("change")); else paintReciters();
  }
  if (screen) { normLook(); const id = curLook(); screen.sync(id); mirror(id, plain(A.P(id))); }
}

// ---------- единый экран «Reels Коран» (Mi 2026-12-18) ----------
// Экран (screen.js, frame.js) показывает выбор страницы карточками видов, полоской времени и плашками. Страница остаётся
// движком: её поля держат выбор для сохранения и для сборки ролика, как раньше. Прежний раздел с шагами не удалён, а
// скрыт (Mi 2026-12-18: «можно не удалять, а пока скрыть»): его части открываются страницами поверх экрана
// («Кадры и фото», «Перевод голосом», «Ролик»), тафсир, редактор стиля и служебное меню — как раньше.
function q1() { return document.body.classList.contains("q1"); }
function plain(x) { return JSON.parse(JSON.stringify(x)); }
/** Выбор поменяли на экране (клики прежнего раздела запоминаются и так): запомнить на сервере. */
function keepChoice() { S.touched = true; savePrefsSoon(); }
/** Карточка ленты, которая соответствует выбору страницы: «std», готовый вид или «own» («Мой стиль»). */
function curLook() { return S.pin && pinOf(S.pin) ? S.pin : "own"; }
function cardOf(id) { return id === "own" ? null : pinOf(id); }
/** «Стандартный» раньше выбирался строкой «Стиль текста» при карточке «Свой стиль»: на едином экране у него своя карточка. */
/** Карточка «Стандартный» после такой замены начинает со своих настроек: поля страницы были от «Своего стиля». */
function normLook() { if (q1() && !S.pin && !S.fromStudio && lookVal() === "std" && S.cfg.std) { S.pin = "std"; stdNew = true; } }

/**
 * Настройки карточки, сохранённые раньше (вид кадра, подписи, затемнение, место текста, шрифты, переносы подписей).
 * У выбранной карточки, сохранённой до единого экрана, вид кадра и подписи жили в полях страницы: они и становятся её
 * настройками, чтобы ролик выглядел как вчера.
 */
function savedFrame(id) {
  let f = S.pinFrames?.[id] || null;
  // «Коран по темам» в «Контент-заводе»: название темы стоит на каждом виде, пока его не сняли в самом треде.
  if (FZ?.byTopic() && f?.topic === undefined) f = { ...f, topic: true };
  if (id !== curLook() || (f && f.num !== undefined) || (id === "std" && stdNew)) return f;
  const page = { bgLook: S.bgLook, gradeAmt: Number($("gradeAmt").value) || 0, vignette: Number($("vignette").value) || 0, grain: $("grain").checked, motion: $("motion").value || "auto", transition: $("transition").value || "fade" };
  const text = { num: $("numOn").checked, numMark: numMarkOf(S.numMark), ...(id === "own" ? {} : { label: $("labelOn").checked, reciter: !!S.reciterOn, dim: S.dim || 0, topic: topicOn() }) };
  return { ...page, ...(f || {}), ...text };
}
/** Экран поменял настройки карточки: страница запоминает их за карточкой, а у выбранной ставит в поля для ролика. */
function saveFrame(id, f) {
  S.pinFrames = { ...S.pinFrames, [id]: f };
  if (id === curLook()) mirror(id, f);
  keepChoice(); summary();
}
/** Настройки выбранной карточки — в поля страницы, из которых собирается ролик (без событий: экран уже всё нарисовал). */
function mirror(id, f) {
  setFrame(f);
  $("numOn").checked = !!f.num;
  $("labelOn").checked = !!f.label;
  S.labelFmt = f.labelFmt || cardOf(id)?.page?.label || "name";
  S.reciterOn = !!f.reciter;
  S.dim = f.dim || 0;
  S.numMark = numMarkOf(f.numMark);
  showNumMark(false);
  if (S.cfg.ayahThemes && $("topicOn").checked !== !!f.topic) { $("topicOn").checked = !!f.topic; S.topicByPin = false; paintTopics(); }
}
/** Карточка выбрана на экране (лента встала): она становится видом ролика вместе со своими настройками. */
function applyLook(id, f, user) {
  // Карточка своего стиля («own~<id>», у «Последнего варианта» «own~»): для страницы это «own» с этим стилем.
  const sid = String(id).startsWith(OWN_PRE) ? id.slice(OWN_PRE.length) : null;
  if (sid !== null) id = "own";
  if (user) {
    if (id === "own") {
      S.pin = ""; syncLookRow();
      // «Мой стиль» — стиль из редактора, а не «Стандартный» (у того теперь своя карточка).
      if (sid !== null) setIf("look", sid);
      if (lookVal() === "std") setIf("look", "");
    } else { S.pin = id; S.fromStudio = false; syncLookRow(); }
  }
  if (f) mirror(id, f);
  if (user) keepChoice();
  summary();
}
/** «Последний вариант» или стиль из «Мои стили» в меню «⋯»: карточка «Мой стиль» с этим стилем. */
function pickOwnStyle(id) {
  S.pin = ""; S.fromStudio = false; syncLookRow();
  setIf("look", id);
  keepChoice(); summary();
  screen.sync("own");
  mirror("own", plain(A.P("own")));
}
/**
 * «Мои стили» карточками в ленте (Mi 2026-12-20): каждый сохранённый стиль, в конце «Последний вариант» — стиль, оставленный
 * в редакторе, когда он в работе (пришли из редактора или он выбран); показанный раз, он остаётся в ленте до закрытия страницы.
 */
function ownCards() {
  const looks = S.cfg.looks || [];
  if (S.fromStudio || (curLook() === "own" && ownSel() === "")) lastCard = true;
  const out = looks.map((l) => ({ sid: l.id, title: l.name, pv: l.pv || null }));
  if (lastCard) out.push({ sid: "", title: "Последний вариант", pv: S.cfg.lastPv || null });
  return out;
}
/** Какой свой стиль выбран: сохранённый или «Последний вариант» (""). */
function ownSel() { const v = lookVal(); return (S.cfg.looks || []).some((l) => l.id === v) ? v : ""; }
/**
 * Стиль, который сейчас правят, и «Последний вариант» — тот же стиль, что на экране: их карточки рисует страница сама, не
 * дожидаясь, пока правка дойдёт до сервера (иначе после быстрого закрытия редактора карточка показывала прошлый шаг).
 */
function ownLive() {
  const st = subStyle(), cur = currentMyStyle();
  if (!st) return;
  let pv; try { pv = pinPreview(st, fontOf); } catch { return; }
  S.cfg.looks = (S.cfg.looks || []).map((l) => (l.id === cur ? { ...l, pv } : l));
  S.cfg.lastPv = pv;
}
/** После редактора стили могли поменяться: их карточки рисуются заново по свежим стилям с сервера. */
async function freshOwnLooks() {
  try {
    const r = await api("/quran/own-looks");
    const pv = new Map((r.looks || []).map((l) => [l.id, l.pv]));
    S.cfg.looks = (S.cfg.looks || []).map((l) => ({ ...l, pv: pv.get(l.id) ?? null }));
    S.cfg.lastPv = r.lastPv || null;
    ownLive();
    if (screen) { const id = curLook(); screen.sync(id); }
  } catch { /* карточки остаются со входом в редактор */ }
}
function ownStyles() {
  const own = curLook() === "own", v = lookVal();
  return [{ id: "", title: "Последний вариант", sub: "как в редакторе стиля" }, ...(S.cfg.looks || []).map((l) => ({ id: l.id, title: l.name, sub: "мой стиль" }))]
    .map((x) => ({ ...x, on: own && v === x.id }));
}
/** «Сбросить настройки»: вид, текст и фон стандартные; аяты, чтец и логотип (он общий для всех роликов) остаются. */
function resetOne() {
  if (S.listening) stopReciter();
  // Виды, которые человек отредактировал, остаются его видами со своими местами; «Стандартный» снова стандартный.
  if (S.cfg.std?.edited) resetLook("std");
  S.pinFrames = Object.fromEntries(Object.entries(S.pinFrames || {}).filter(([id]) => id !== "std" && cardOf(id)?.edited));
  $("subsOn").checked = true; $("trOn").checked = true;
  $("titleOn").checked = false; $("titleText").value = ""; S.titleAuto = "";
  $("show").value = "ayah"; showSplit(false);
  $("hlOn").checked = true; $("learnOn").checked = false;
  if (S.cfg.ayahThemes) { $("topicOn").checked = Boolean(FZ?.byTopic()); S.topicByPin = false; paintTopics(); }
  S.picked = []; S.shots = []; $("query").value = ""; S.meaning = undefined; S.pickedWas = null; S.stencil = false;
  S.placed = []; S.placedOff = {}; S.refused = []; S.placedRev++;
  pickFormat("9:16"); setOutput("reel");
  $("outSeg").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x.dataset.v === "reel"));
  S.fromStudio = false;
  pickPin("std", true);
  renderFrames(); syncOpts(); refreshAyahs(false);
  keepChoice();
  screen.sync("std");
  mirror("std", plain(A.P("std")));
}
/** Логотип с экрана: включить или выключить для всех роликов, как в «Настройки → Логотип». Не загружен — открыть настройку. */
async function setLogoOn(v) {
  const info = S.logo;
  if (!info?.has) { if (v) openLogo(); return; }
  S.logo = { ...info, enabled: !!v }; screen?.repaint(); screen?.flags();
  try { logoShow(await api("/logo", { method: "PUT", body: JSON.stringify(logoBody({ ...info, enabled: !!v })) })); }
  catch (e) { logoShow(info); toast(e.message); }
}
function openLogo() { openLogoSettings({ api, toast, onChange: (x) => logoShow(x) }).catch((e) => toast(e.message)); }
/** Для чего выдача стоков: тема, форма кадра и сток. */
const topicKey = () => JSON.stringify([$("query").value.trim().toLowerCase(), S.format === "16:9", $("stockSource").value]);
/**
 * «Что в кадре» (Mi 2026-12-24): готовая тема или своё слово, пусто — кадры вида. Выбрали тему — подбор по смыслу
 * выключается: в ролике что-то одно.
 */
function pickTopic(q) {
  $("query").value = q; S.meaning = false;
  haptic(); keepChoice();
  if (q) loadTopic(); else { S.shots = []; S.found = { key: "", st: "" }; renderStock(); }
  summary();
}
/** Кадры по теме «Что в кадре»: один поиск на тему, форму кадра и сток; `more` — ещё кадры к уже найденным. */
async function loadTopic(more) {
  const query = $("query").value.trim(), key = topicKey(), was = S.found;
  if (was.key !== key) more = false; // добирать можно только к кадрам этой же темы
  if (!query || (was.key === key && (more ? was.st !== "ok" : was.st && was.st !== "bad"))) return;
  if (!more) { S.shots = []; S.dropped.clear(); }
  const now = S.found = { key, st: more ? "more" : "load", full: false };
  renderStock();
  try {
    const r = await api("/quran/stock", { method: "POST", body: JSON.stringify({
      themes: [], query, noPeople: true, source: $("stockSource").value, format: S.format,
      count: more ? Math.min(60, S.shots.length + S.dropped.size + 24) : 24,
    }) });
    if (S.found !== now) return; // пока искали, выбрали другое
    const fresh = (r.shots || []).filter((x) => !S.dropped.has(x.url) && !S.shots.some((y) => y.url === x.url));
    S.shots = [...S.shots, ...fresh]; now.st = "ok"; now.full = !fresh.length;
  } catch (e) {
    if (S.found !== now) return;
    now.st = more ? "ok" : "bad"; screen?.toast(e.message);
  }
  renderStock();
}
/** Выбранные кадры, «Мои фото» или выдача стоков поменялись: экран перерисует фон и плашку (не чаще раза в 60 мс). */
function framesSoon() { if (!screen || framesT) return; framesT = setTimeout(() => { framesT = 0; screen?.frames(); }, 60); }

/**
 * Аузу на полоске времени: сервер считает ролик без неё (её длину знает только файл), поэтому длину файла узнаёт
 * страница, один раз на чтеца. Пока она неизвестна, полоска начинается с аятов, потом встаёт как в ролике.
 */
const istUrls = new Map(), istSecs = new Map();
function istiadhaLead() {
  if (!istiadhaOn()) return null;
  const reciter = $("reciter").value;
  if (!istUrls.has(reciter)) {
    istUrls.set(reciter, null);
    istiadhaUrl(reciter).then((u) => { if (u) { istUrls.set(reciter, u); istLen(u); } });
    return null;
  }
  const url = istUrls.get(reciter), sec = url ? istSecs.get(url) : 0;
  if (url && sec === undefined) istLen(url);
  return url && sec > 0 ? { sec, url } : null;
}
function istLen(url) {
  if (istSecs.has(url)) return;
  istSecs.set(url, undefined);
  const a = new Audio();
  a.preload = "metadata";
  a.onloadedmetadata = () => { istSecs.set(url, Number.isFinite(a.duration) && a.duration > 0 ? a.duration : 0); a.removeAttribute("src"); a.load(); screen?.refreshTL(false); };
  a.onerror = () => { istSecs.set(url, 0); };
  a.src = url;
}

/** Страницы прежнего раздела поверх экрана. Блоки стоят на своих местах в разметке, страницей их делает стиль (screen.css). */
const PAGE_BOX = { frames: () => $("pinSec"), voice: () => document.querySelector('#acc > .step[data-step="ayahs"]'), build: () => document.querySelector("main.qmain > .qfoot") };
function openPage(name, title) {
  const cur = document.body.dataset.pg;
  if (cur === name) return;
  if (cur) closePage();
  screen?.pause();
  const box = PAGE_BOX[name]();
  // Шаг прежнего раздела раскрыт, иначе его содержимое сложено.
  if (name !== "build") box.classList.add("open");
  document.body.dataset.pg = name;
  $("pgTitle").textContent = title;
  box.scrollTop = 0;
  pgUnback = pushBack(closePage);
}
function closePage() {
  const name = document.body.dataset.pg;
  if (!name) return;
  delete document.body.dataset.pg;
  if (name !== "build") PAGE_BOX[name]().classList.remove("open");
  if (name === "voice" && S.trPlay) stopTrListen();
  pgUnback?.(); pgUnback = null;
  summary();
  if (screen) { screen.flags(); if (name === "voice") screen.refreshTL(false); }
}
function openFrames() {
  openPage("frames", "Кадры и фото");
  // Свои фото и стоки здесь раскрыты сразу: ради них страницу и открыли.
  for (const id of ["myOn", ...(S.cfg.stock ? ["stock"] : [])]) {
    const x = $(id);
    if (!x.checked) { x.checked = true; x.dispatchEvent(new Event("change", { bubbles: true })); }
  }
}
/** «Инструменты админа» из меню «⋯»: прежнее служебное меню. Открывается после клика, иначе тот же клик его и закроет. */
function openAdmin() {
  setTimeout(() => {
    const m = $("adminSec");
    m.classList.remove("hidden");
    const back = pushBack(() => m.classList.add("hidden"));
    const watch = new MutationObserver(() => { if (m.classList.contains("hidden")) { watch.disconnect(); back(); } });
    watch.observe(m, { attributes: true, attributeFilter: ["class"] });
  }, 0);
}
/** В ролик: куда перенесены подписи, сдвиг текста и шрифты на выбор у карточки ленты (у «Моего стиля» шрифты задаёт редактор,
 *  а подписи и текст на его карточке переносятся так же, Mi 2026-12-20). */
function cardFields() {
  const id = curLook();
  if (!A) return {};
  const f = S.pinFrames?.[id] || plain(A.P(id));
  // Где QR-код (его середина долей ширины), если его переносили пальцем.
  const qrX = typeof f.qrX === "number" ? f.qrX : undefined, qrY = typeof f.qrY === "number" ? f.qrY : undefined;
  // Перевод, перенесённый отдельно от аята (Mi 2026-12-24); «Заглавные» и размер с плашки «Текст» — у видов ленты.
  // Аят и перевод, поставленные порознь (Mi 2026-12-26): места уже со сдвигом блока, второй раз его не прибавляют.
  const put = A.putOf(A.lookOf(id), f) || undefined, dy = put ? 0 : f.dy || 0;
  const tr = { trUp: f.trUp, trGap: f.trGap, trY: f.trY, put };
  if (id === "own") return { at: f.at, dy, qrX, qrY, ...tr };
  return { at: f.at, dy, arFont: f.arFont || undefined, trFont: f.trFont || undefined, qrX, qrY, trCaps: f.trCaps, trPx: f.trPx || undefined, ...tr };
}

// ---------- готовые виды — стили самого пользователя (Mi 2026-12-24) ----------
// «Это стили уже пользователя, он их может менять… как он их отредактировал, так они и сохраняются». Редактор пишет правки в
// сам вид, только у этого человека; в ролик и в шаблон треда «Контент-завода» уходит стиль целиком (`lookStyle`), поэтому
// собранные ролики и запущенные треды от новой правки не меняются.
const LOOK_TEXT = ["arFont", "trFont", "trCaps", "trPx", "trUp", "trGap", "trY", "put"];
let lookEdit = null;
/** Вид с этим стилем — на карточке сразу. Шрифты и перевод, выбранные на карточке, уже в стиле. */
function setLook(p, style) {
  if (!p.edited) { p.base = { pv: p.pv, style: p.style }; p.edited = true; }
  p.style = style; p.pv = pinPreview(style, fontOf);
  const f = A.P(p.id);
  for (const k of LOOK_TEXT) if (k in f) { if (k === "arFont" || k === "trFont") f[k] = ""; else delete f[k]; }
}
/** Вид с правками остался в копии экрана, которая открывается с телефона до ответа сервера. */
const keepLooks = () => { if (S.keep) patchKept(KEPT, (c) => ({ ...c, std: S.cfg.std, pins: S.cfg.pins })); };
/** Что редактор стиля знает о готовом виде: его стиль, куда писать правки, как вернуть исходный. */
function lookEditor(p) {
  let timer = 0, want = null, chain = Promise.resolve();
  const send = (leaving) => {
    clearTimeout(timer);
    if (!want) return;
    const body = JSON.stringify({ style: want }); want = null;
    chain = chain.then(() => api(`/quran/looks/${encodeURIComponent(p.id)}`, { method: "PUT", body, keepalive: !!leaving }))
      .catch((e) => toast(`Вид не сохранился: ${e.message}`));
  };
  lookEdit = {
    left: false, flush: () => { send(true); keepLooks(); },
    id: p.id, title: p.title, style: A.lookStyle(A.lookOf(p.id)),
    edited: () => lookEdited(p.id),
    save(style) { setLook(p, style); want = style; clearTimeout(timer); timer = setTimeout(send, 600); savePrefsSoon(); },
    reset() { want = null; clearTimeout(timer); resetLook(p.id, (go) => { chain = chain.then(go); }); return p.style; },
    leave(named) { send(); keepLooks(); lookEdit.left = true; if (named) frameToOwn(p.id); },
  };
  return lookEdit;
}
/** Вид отличается от исходного: правки стиля или то, что поменяли на самой карточке (места, шрифты, перевод). */
function lookEdited(id = curLook()) {
  const p = cardOf(id);
  if (!p || !A) return false;
  const f = A.P(id);
  return !!p.edited || !!f.dy || !!Object.keys(f.at || {}).length || LOOK_TEXT.some((k) => f[k] !== undefined && f[k] !== "");
}
/** «Вернуть исходный вид»: стиль и настройки карточки, какими они были из коробки. */
function resetLook(id = curLook(), queue = (go) => go()) {
  const p = cardOf(id);
  if (!p) return;
  const had = p.edited;
  if (p.base) { Object.assign(p, p.base, { edited: false }); delete p.base; }
  const { [id]: _, ...rest } = S.pinFrames || {};
  S.pinFrames = rest; A.forget(id);
  if (id === curLook()) mirror(id, plain(A.P(id)));
  keepLooks(); keepChoice(); summary();
  screen.repaint(); screen.repaintBg(); screen.flags();
  if (had) queue(() => api(`/quran/looks/${encodeURIComponent(id)}`, { method: "DELETE" }).catch((e) => toast(`Исходный вид не вернулся: ${e.message}`)));
}
/** Тред «Контент-завода» держит свой снимок вида: правки, сделанные позже, его ролики не меняют. */
function templateLook() {
  const t = FZ.look();
  const p = t && (t.id === "std" ? S.cfg.std : S.cfg.pins.find((x) => x.id === t.id));
  if (!p) return;
  const base = p.base || { pv: p.pv, style: p.style };
  delete p.base;
  Object.assign(p, t.look ? { ...t.look, edited: true, base } : { ...base, edited: false });
}

// ---------- «Настройки → QR-код» (Mi 2026-12-21) ----------
/** Сдвиги QR-кода пальцем забываются у всех карточек: место выбрано в редакторе. */
function clearQrDrags() {
  for (const id of Object.keys(S.pinFrames || {})) {
    const f = S.pinFrames[id];
    if (!f || (typeof f.qrX !== "number" && typeof f.qrY !== "number")) continue;
    if (A) { delete A.P(id).qrX; delete A.P(id).qrY; }
    else { const { qrX, qrY, ...rest } = f; S.pinFrames = { ...S.pinFrames, [id]: rest }; }
  }
}
let qrSaveTimer = 0;
/** «Когда» из меню кода на карточке — в те же настройки, что у редактора. */
function saveQrStyle() {
  clearTimeout(qrSaveTimer);
  qrSaveTimer = setTimeout(() => api("/ui-prefs", { method: "PUT", body: JSON.stringify({ qr: S.qrStyle }) }).catch((e) => toast(`QR-код не сохранился: ${e.message}`)), 400);
}
/** Редактор QR-кода поверх экрана: образец с сурой первого аята, и карточка меняется вместе с ним. */
async function openQrEditor({ over = false, onClose } = {}) {
  const { openQrSettings } = await import("../qrsettings.js?v=20261226lay");
  const row = S.rows[0];
  const info = (row && qrInfo(`${row.surah}:${row.from}`, S.cfg?.qr, (S.cfg?.surahs || []).map((x) => x.name))) || undefined;
  const lg = S.logo, logoUrl = lg && lg.has && lg.enabled && lg.url ? lg.url : null;
  let placeAt = S.qrStyle.placeAt;
  await openQrSettings({
    api, toast, style: S.qrStyle, info, kind: H.qrSources() ? "sources" : "bot", logoUrl, over, onClose,
    onChange: (st) => {
      S.qrStyle = qrStyleOf(st);
      if (S.qrStyle.placeAt !== placeAt) { placeAt = S.qrStyle.placeAt; clearQrDrags(); }
      screen?.repaint();
    },
  });
}

/** Что экран берёт у страницы и что ей поручает (описание полей: frame.js и screen.js). */
const H = {
  cfg: () => S.cfg,
  // «Затихание на стыках»: что стоит сейчас и смена из «Ещё».
  stopFade: () => ({ ...FADE_DEF, ...(S.stopFade || {}) }),
  stopFadeOn,
  setStopFade(v) { S.stopFade = { ...FADE_DEF, ...(S.stopFade || {}), ...v }; savePrefsSoon(); },
  rows: () => S.rows,
  ayahs: () => S.ayahs,
  timeline() { try { return S.real?.data && S.real.body === timelineBody() ? S.real.data : null; } catch { return null; } },
  // Темы той разметки, что пойдёт в ролик (руку, подтемы или аз-Зухайли: `S.topicSrc`), чтобы карточка и кадр совпадали.
  themeList() {
    if (S.cfg?.ayahThemes && !S.themeData && !themesAsked) {
      themesAsked = true;
      loadThemes(api).then((d) => { S.themeData = d; screen?.repaint(); }).catch(() => { themesAsked = false; });
    }
    return themeList();
  },
  topicsOn: () => Boolean(S.cfg?.ayahThemes),
  // «Паспорт ролика» (Mi 2026-12-19): слой «QR-код» там, где открыты «Цитаты»; галочка та же, что тумблер на странице тафсира.
  quotesOn: () => Boolean(S.cfg?.quotes && Q),
  qrOn: () => Boolean(Q && $("tqPassport").checked),
  setQrOn(v) { const x = $("tqPassport"); if (x.checked === !!v) return; x.checked = !!v; x.dispatchEvent(new Event("change", { bubbles: true })); },
  // Капсула включена — QR-код в кадре есть всегда (Mi 2026-12-21: «QR-код включен, но его нету»): с тафсиром из «Цитат»
  // он ведёт на источники («Источники»), без него — в бот (без последней строки, Mi 2026-12-21).
  qrShown: () => Boolean(S.cfg?.quotes && Q && $("tqPassport").checked),
  // Когда виден QR-код в ролике (Mi 2026-12-21): весь ролик, в начале или в конце.
  qrWhen: () => S.qrStyle.when,
  setQrWhen(v) { if (!["all", "start", "end"].includes(v) || S.qrStyle.when === v) return; S.qrStyle = { ...S.qrStyle, when: v }; saveQrStyle(); },
  // «Настройки → QR-код» (Mi 2026-12-21): вид, размер, место, строки, подпись, шрифты, анимация, логотип в центре.
  qrStyle: () => S.qrStyle,
  qrDragged() { S.qrDragAt = Date.now(); savePrefsSoon(); },
  openQrSettings: () => openQrEditor(),
  qrSources: () => Boolean(tfOn() && S.tf.mode === "quotes"),
  // Разметка тем (руку, подтемы, аз-Зухайли): строка темы в барабане меняет её так же, как выбор темы в поиске.
  topicSrc: () => S.topicSrc || "ruku",
  setTopicSrc(v) { S.topicSrc = ["qul", "zuhayli"].includes(v) ? v : "ruku"; keepChoice(); paintTopics(); screen?.repaint(); },
  picked: () => S.picked,
  lookBg: (id) => lookBg(id),
  logo: () => S.logo || null,
  setLogoOn: (v) => { setLogoOn(v); },
  format: () => (S.output === "mp3" ? "mp3" : S.format),
  setFormat(f) {
    if (f === "mp3") setOutput("mp3");
    else { pickFormat(f); if (S.output !== "reel") setOutput("reel"); }
    $("outSeg").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x.dataset.v === S.output));
    keepChoice(); summary();
  },
  stencil: () => !!S.stencil,
  setStencil(v) { S.stencil = !!v; keepChoice(); },
  setTitle(v) {
    const t = String(v || "").trim();
    // Пустой заголовок — название суры и аятов, как предлагает страница; своё остаётся своим.
    if (t) { $("titleText").value = t; S.titleAuto = ""; } else { S.titleAuto = autoTitle(); $("titleText").value = S.titleAuto; }
    keepChoice(); summary();
  },
  autoTitle: () => autoTitle(),
  ownCards: () => ownCards(),
  ownSel: () => ownSel(),
  ownName: () => ownLookName(),
  savedFrame,
  saveFrame,
  istiadha: () => istiadhaLead(),
  istiadhaHas: () => S.istiadhaHas,
  istiadhaWhy: () => ISTIADHA_NONE,
  hlCan: () => hlAvailable(),
  joinTogether: () => joinTogether(),
  numOn: () => $("numOn").checked,
  fetchPic: (u) => fetch(`/api/quran/pic?u=${encodeURIComponent(u)}`, { headers: { "X-Telegram-Init-Data": initData } }).then((r) => (r.ok ? r.blob() : Promise.reject(new Error("pic")))),
  repaint: () => screen?.repaint(),
  repaintBg: () => screen?.repaintBg(),
  openTafsir: () => openTafsir(),
  openVoice: () => openPage("voice", "Перевод голосом"),
  /** `layer`: сразу список шрифтов этого слоя («все шрифты» на плашке «Текст»). */
  openEditor: (layer) => openEditorFn?.(layer),
  lookEdited: () => lookEdited(),
  resetLook: () => resetLook(),
  openFrames: () => openFrames(),
  // «Смена кадров» на плашке «Фон» (Mi 2026-12-20): страница «Кадры и фото» сразу с раскрытыми «Ещё настройками» у выбора.
  openShots() {
    openFrames();
    const sw = $("fineOn");
    if (!sw.checked) { sw.checked = true; sw.dispatchEvent(new Event("change", { bubbles: true })); }
    setTimeout(() => $("fitList").parentElement.scrollIntoView({ block: "center", behavior: "smooth" }), 480);
  },
  openLogo: () => openLogo(),
  openAdmin: () => openAdmin(),
  openBuild: () => openPage("build", "Ролик"),
  openReciters: () => $("reciterField").click(),
  recLost: () => Boolean(S.recLost),
  reciterMissing: () => reciterMissing(),
  trace: (m) => trace(m),
  openThemes: () => $("themesBtn").click(),
  listenToggle: () => listenToggle(),
  stopListen() { if (S.listening) stopReciter(); if (S.trPlay) stopTrListen(); if (S.tf.play || freeRun) stopListen(); FZ?.hush(); },
  pickLook: (id, f) => applyLook(id, f, true),
  rowsChanged() { changed(); keepChoice(); },
  go: () => go(),
  reset: () => resetOne(),
  useStyle: (id) => pickOwnStyle(id),
  styles: () => ownStyles(),
  projectLabel: () => (S.projectNo ? `Проект ${S.projectNo}` : ""),
  query: () => $("query").value.trim(),
  shots: () => S.shots,
  // «Что в кадре»: готовые темы (их список знает сервер), выбранная тема и её кадры.
  topics: () => S.cfg?.stockTopics || [],
  pickTopic: (q) => pickTopic(q),
  loadTopic: (more) => { loadTopic(more); },
  /** Что с кадрами темы: "" — ещё не искали, load — ищу, more — добираю, ok, bad — не вышло; full — больше нет. */
  topicState: () => (S.found.key === topicKey() ? S.found : { st: "" }),
  lookShots: (id) => api(`/quran/look-shots?look=${encodeURIComponent(id)}&format=${encodeURIComponent(S.format)}`).then((r) => r.shots || []),
  // «Подбор кадров по смыслу»: можно ли, включён ли и действует ли (выбранные кадры сильнее).
  canMean: () => canMean(),
  meanOn: () => meanOn(),
  byMeaning: () => byMeaning(),
  setMeaning: (on) => setMeaning(on),
  /** Кадры выбраны самим человеком: темой или переключателем. До этого у каждого вида на телефоне своё фото. */
  framesChosen: () => S.meaning !== undefined,
  framesWord: () => framesWord(),
  meaningSig: () => meaningSig(),
  meaningShots: () => meaningShots(),
  // Замена отдельных кадров: «Обновить» под отмеченными, дискета — свой кадр или другой со стоков.
  swapShots: (shots, marks) => swapShots(shots, marks),
  placeShot: (shots, at, item) => placeShot(shots, at, item),
  uploadPhoto: (f, on) => uploadPhoto(f, on),
  refused: () => S.refused,
  tick: () => haptic(),
  stockSearch: (q, count) => api("/quran/stock", { method: "POST", body: JSON.stringify({ themes: [], query: q, noPeople: true, source: $("stockSource").value, format: S.format, count }) }).then((r) => r.shots || []),
  photos: () => S.photos,
  photoItem: (m) => photoItem(m),
  pickedAt: (item) => pickedAt(keyOf(item)),
  togglePick(item) { togglePick(item); keepChoice(); },
  addPhotos: () => $("photoFiles").click(),
  tailSec: () => (tfOn() ? tfSec() + 1 : 0),
  // «Контент-завод»: лента цикла. Карточки — посты, вид у всех один (шаблон), замочек, тафсир строками на полоске.
  posts: () => FZ?.cards() || null,
  postLook: (id) => (FZ?.isCard(id) ? curLook() : ""),
  postSample: (id) => FZ?.sample(id) || null,
  postShot: (id) => FZ?.shot(id) || null,
  /** Сколько секунд в видео, если страница уже знает. */
  clipSec: (x) => S.durs.get(keyOf(x)) || 0,
  pickPost: (id) => FZ?.pick(id),
  locked: () => Boolean(FZ?.locked()),
  // На обычной странице хвост с тафсиром листается и играет, когда тафсир озвучен (Mi 2026-12-23: «на предпросмотр выйти»).
  // «Текст тафсира на экране» выключен — на хвосте только голос.
  tailLines() {
    if (FZ) return FZ.tail() || null;
    if (!voicedRec()) return null;
    const sec = H.tailSec();
    return $("tafsirShow").checked ? tailLines(heard(), sec) : { sec, lines: [{ t0: 0, text: "" }] };
  },
  // «Источник» (Mi 2026-12-22: «ещё один слой: кто сказал… внизу как сноска»): есть у постов «Контент-завода». Пока его
  // не трогали, включён в треде «Из библиотеки» и выключен у остальных тредов: их вид владелец уже одобрил.
  srcCan: () => Boolean(FZ?.srcCan()),
  srcOn: () => Boolean(FZ?.srcCan() && (S.srcOn ?? FZ.srcDefault())),
  setSrcOn(v) { S.srcOn = Boolean(v); savePrefsSoon(); },
  source: (tall) => FZ?.caption(tall) || null,
  makeLabel: () => FZ?.makeLabel() || "",
  sumLead: () => FZ?.lead() || "",
  trNarration: () => trNarration(),
  // «Контент-завод» (Mi 2026-12-20: «текст озвучился, но не попал в предпросмотр»): озвученный тафсир поста звучит на
  // полоске после аятов — кусок `fz-tf` идёт вместе с озвучкой перевода, тем же диктором.
  tailVoiced: () => (FZ ? Boolean(FZ.tailVoiced()) : Boolean(voicedRec())),
  /** Какая запись на хвосте: сменили голос или текст — запись полоски собирается заново. Пусто — у постов завода. */
  tailId: () => (FZ ? "" : String(voicedRec()?.id || "")),
  async narration() {
    const tail = FZ ? (FZ.tailVoiced() ? FZ.tailVoice() : null) : voicedFresh();
    const [tr, tf] = await Promise.all([trNarration().catch(() => null), Promise.resolve(tail).catch(() => null)]);
    if (!tf?.parts?.length) return tr;
    return { parts: [...(tr?.parts || []), ...tf.parts.map((x) => ({ ...x, key: "fz-tf", rate: Number(tf.rate) || 1 }))], rate: Number(tr?.rate) || 1 };
  },
  // Аудио чужих CDN (запись перевода Кулиева, файлы Quran.Foundation) — через наш адрес: у них нет разрешения CORS для страницы.
  fetchAudio: (u) => fetch(`/api/quran/audio?u=${encodeURIComponent(u)}`, { headers: { "X-Telegram-Init-Data": initData } }),
  reelData() { summary(); return $("summary").innerHTML; },
  voiceLabel: () => (readEff() === "ar" ? "выкл" : `${TR_VOICES[S.trVoice] || ""} · ${readEff() === "tr" ? "вместо чтеца" : TR_WHEN[S.trWhen]}`),
  tafsirLabel: () => (tfOn() ? $("tafsirName").textContent || "вкл" : "выкл"),
  voiceOn: () => readEff() !== "ar",
  tafsirOn: () => tfOn(),
  /** Галочка «Перевод голосом» под колёсами аятов: тот же тумблер, что на странице «Перевод голосом». */
  setVoice(v) {
    const x = $("readOn");
    if (!v && S.trPlay) stopTrListen();
    if (x.checked !== !!v) { x.checked = !!v; x.dispatchEvent(new Event("change", { bubbles: true })); savePrefsSoon(); }
  },
  // «Текст для диктора» строкой в проверке «Ролик»: пусто — тафсира нет или его читает сам владелец.
  sayLabel: () => (tfOn() && S.tf.voice === "tts" ? `${sayState(sayOf())}${voicedRec() ? " · озвучен" : ""}` : ""),
  openSay: () => sayPage(),
  // «Ролик» перед сборкой (Mi 2026-12-21: «я хотел отключить тафсир»): тумблер тафсира прямо в проверке. Включили — текст
  // тафсира к выбранным аятам грузится, промис ждёт его, чтобы длина в проверке стала точной.
  setTafsir(v) {
    const x = $("tafsirOn");
    if (x.checked !== !!v) { x.checked = !!v; x.dispatchEvent(new Event("change", { bubbles: true })); savePrefsSoon(); }
    return v ? ensureTafsir().then(() => summary(), (e) => toast(e.message)) : Promise.resolve();
  },
  // Вид треда: выбранные кадры — подборка на все его ролики, а не порядок в одном.
  pool: () => Boolean(FZ?.pool()),
  // «Контент-завод» ведёт кнопку внизу сам (одобрить вид, собрать пост): проверки «Ролик» там нет.
  factory: () => Boolean(FZ),
  logoLabel: () => logoSummary(S.logo).split(":")[0],
};
// ---------- «Контент-завод» (Mi 2026-12-19) ----------
// Цикл открывает эту же страницу: с ?cycle=<id>&tpl=1 она правит шаблон цикла (вид для всех его постов), с ?cycle=<id>
// показывает ленту постов — те же карточки-телефоны, только каждая карточка — пост. Вся логика цикла в factory.js;
// здесь только то, что он берёт у страницы.
let FZ = null;
const factoryPage = () => ({
  $, api, toast: (t) => (screen ? screen.toast(t) : toast(t)), esc, goPage, setPageBack, inTelegram: Boolean(tg?.initData),
  look: () => curLook(),
  // «Автомонтаж»: тело запроса сборки без аятов и кадров поста уходит в шаблон треда вместе с видом.
  renderBody: () => { try { return renderBody(true); } catch { return undefined; } },
  screen: () => screen,
  // Замочек закрывается: выбор, сделанный под ним, уходит в шаблон сразу, не дожидаясь паузы в 1,2 с.
  saveNow: () => savePrefs(false),
  frame: () => A,
  ayahsReady: () => Boolean(S.ayahs),
  tailSec: () => H.tailSec(),
  /** Кадры, что ролик возьмёт сам, для соседних карточек ленты: по теме «Что в кадре», а без неё по теме вида. */
  lookShots(id) { const q = meanOn() ? "" : $("query").value.trim(); return q ? H.stockSearch(q, 24) : H.lookShots(id); },
  format: () => S.format,
  busy: showBusy, unbusy: hideBusy,
  /** Пост встаёт в поля страницы: его аяты, текст тафсира и кадры. Вид, чтец и голос остаются от шаблона. */
  setPost(p) {
    if (S.listening) stopReciter();
    S.rows = p.rows.map((r) => ({ ...r }));
    S.projectId = null; S.projectNo = null;
    S.picked = (p.picked || []).map((x) => ({ ...x })); S.pickedWas = null;
    // Пост «Чтения по руку» без текста — ролик без тафсира (только чтение).
    $("tafsirOn").checked = p.tafsir !== false; $("tafsirShow").checked = true;
    setTfMode("quotes"); setTfVoice("tts");
    $("tafsirEdit").value = p.text || ""; S.tf.for = tfSig(); saySoon();
    $("name").value = p.name || "";
    renderRows(); changed(); loadAyahs().catch(() => {});
    renderFrames(); drum?.refresh(); syncOpts(); summary();
  },
  setPicked(list) { S.picked = list.map((x) => ({ ...x })); renderFrames(); },
  picked: () => S.picked.map((x) => ({ ...x })),
  /** Подборка, которую сменил «Подбор кадров по смыслу», и кадры, поставленные под аяты, что сейчас на экране. */
  pickedWas: () => (S.pickedWas || []).map((x) => ({ ...x })),
  placedHere: () => placedHere(),
  /** Выбор страницы, какой он прямо сейчас: «Одобрить» не ждёт, пока он сохранится сам. */
  prefs: () => collectPrefs(),
  /** «Текст для диктора» поста: что прозвучит, смотрел ли его владелец, и сама страница правки. */
  heard: (text) => heard(text),
  sayLabel: (text) => sayState(sayOf(text)),
  async unreadSay(text) { return unread(await loadSay(text)); },
  /** Надпись золотой кнопки, пока текст не подготовлен; "" — уже смотрели, null — сервер ещё не ответил. */
  prepLabel: (text) => { const s = sayOf(text); return !s ? null : unread(s) ? prepLabel(s) : ""; },
  openSay: (text, goLabel, onGo, start) => sayPage({ text, goLabel, onGo, start }),
  setText(t) { $("tafsirEdit").value = t; S.tf.for = tfSig(); tfMeta(); summary(); },
  /** Завод (Mi 2026-12-20: «как посмотреть, какие настройки озвучки, и отредактировать»): голос диктора строкой под кнопками. */
  async narrator() { await loadNarrator().catch(() => {}); return S.tf.vp?.voice ? $("tfVoiceName").textContent : "не выбран"; },
  pickVoice: (after) => pickNarrator(after),
  /** «Озвучить»: диктор из «Настройки → Голос» читает текст по кусочкам; ролик потом берёт ровно эти записи. */
  async voice(text, kept = false) {
    await loadNarrator();
    if (!S.tf.vp?.voice) { if (!kept) pickNarrator(); throw new Error("Выберите голос диктора."); }
    return api("/quran/tafsir/voice", { method: "POST", body: JSON.stringify({ slug: tfVoiceSlug(), text, voice: S.tf.vp, ranges: ranges(), ...(kept ? { kept: true } : {}) }) });
  },
  freeVoice,
  build: () => go(true),
  building: () => $("go").disabled,
});

/** Единый экран на месте прежнего раздела. Не собрался (старый браузер, ошибка) — открывается прежняя страница с шагами. */
function mountOne() {
  if (!q1()) return mountOldDrum();
  try {
    A = initFrame(H);
    A.S.look = FZ?.card() || curLook();
    screen = mountScreen(A, H);
    drum = screen.drum;
    $("pgBack").onclick = () => closePage();
    mirror(curLook(), plain(A.P(A.S.look)));
    FZ?.mounted();
    summary();
  } catch (err) {
    console.error(err);
    screen = null; A = null;
    document.documentElement.classList.remove("q1"); document.body.classList.remove("q1");
    paintPins();
    mountOldDrum();
  }
}
function mountOldDrum() {
  drum = mountDrum({ field: $("ayahField"), surahs: S.cfg.surahs, rows: () => S.rows, maxAyahs: S.cfg.maxAyahs, onChange: () => { changed(); savePrefsSoon(); } });
}

async function init() {
  const q = new URLSearchParams(location.search);
  // «Открыть и изменить» in «Мои проекты» opens that project; otherwise the section's draft.
  const pid = q.get("project");
  // Цикл «Контент-завода»: страница держит не выбор раздела, а шаблон цикла и его посты.
  const cyc = q.get("cycle");
  const fresh = earlyConfig(`/quran/config${pid ? `?project=${encodeURIComponent(pid)}` : ""}`);
  // The draft opens at once from the copy kept on this phone; a project from «Мои проекты» waits for its own data.
  const kept0 = pid || cyc ? null : recall(KEPT);
  // Копия прошлой версии страницы (без карточки «Стандартный») единому экрану не годится: ждём ответ сервера.
  // Свежий ответ обычно приходит быстрее секунды: ждём его, и экран рисуется один раз. Копия в телефоне — только когда
  // сеть медленная. Раньше экран всегда рисовался из копии, а через миг из ответа сервера, и всё, что между ними
  // поменялось (QR-код, капсулы, подписи, фон), моргало (Mi 2026-12-20).
  let kept = kept0?.std && kept0.trPx ? kept0 : null;
  if (kept) {
    const wait = Math.max(0, FRESH_WAIT_MS - performance.now());
    const quick = await Promise.race([fresh.catch(() => null), new Promise((ok) => setTimeout(() => ok(null), wait))]);
    if (quick) { S.cfg = quick; kept = null; }
  }
  S.keep = !pid && !cyc;
  try {
    S.cfg = S.cfg || kept || await fresh;
    if (cyc) {
      // Лента открывается под замочком: капсулы и слова видов спрятаны сразу, а не гаснут на глазах, когда лента встала.
      if (q.get("tpl") !== "1") $("app").classList.add("fz-locked");
      FZ = await openFactory({ id: cyc, tpl: q.get("tpl") === "1", post: q.get("post") || "", page: factoryPage(), prefs: S.cfg.prefs });
      S.cfg = { ...S.cfg, prefs: FZ.prefs(), project: null };
      S.picked = FZ.frames();
      templateLook();
    }
  } catch (e) {
    // Единый экран без данных не нарисовать: ошибка видна на прежней странице.
    document.documentElement.classList.remove("q1"); document.body.classList.remove("q1");
    document.querySelector("main").innerHTML = "";
    document.querySelector("main").append(el("p", null, e.message), Object.assign(el("a", "back", "← На главную"), { href: "/app/", onclick: (e) => { e.preventDefault(); goHome(); } }));
    return;
  }
  if (S.keep) fresh.then((c) => remember(KEPT, c)).catch(() => {});
  takeProject(S.cfg);
  if (kept) { S.projectId = null; S.waiting = fresh.then(() => undefined, () => undefined); }
  // A shared link like /app/quran/?s=2&a=255-257 opens with those ayahs.
  const s = Number(q.get("s"));
  if (s >= 1 && s <= 114) {
    const [a, b] = String(q.get("a") || "1").split("-").map(Number);
    const from = Math.min(Math.max(1, a || 1), maxOf(s));
    S.rows = capRows([{ surah: s, from, to: Math.min(Math.max(from, b || from), maxOf(s)) }], S.cfg.maxAyahs);
  }
  fillSelect("reciter", S.cfg.reciters, "ar.alafasy");
  showProject();
  fillSelect("translation", S.cfg.translations.filter((t) => t.id !== "none"), "ru.kuliev");
  fillSelect("tafsir", S.cfg.tafsirs.map((t) => ({ id: t.id, title: `${t.title}${t.lang === "ar" ? " · араб." : ""}` })), S.cfg.tafsirs[0]?.id);
  renderTfList();
  fillSelect("transition", S.cfg.transitions, "fade");
  fillSelect("motion", S.cfg.motions || [], "auto");
  fillSelect("slowmo", S.cfg.slowmos || [], "blend");
  fillSelect("fit", S.cfg.fits || [], "ayah");
  fillLooks();
  applyFlags();
  showPrefs(S.cfg.prefs, s >= 1 && s <= 114);

  normLook();
  // Свежий ответ не пришёл (обрыв сети): экран остаётся на копии из телефона, без окна с ошибкой поверх.
  if (kept) fresh.then((c) => takeFresh(c, kept, s >= 1 && s <= 114)).catch(() => {});
  $("basmala").onchange = changed;
  $("translation").onchange = () => { refreshAyahs(true); summary(); };
  for (const id of ["trOn", "subsOn", "numOn"]) $(id).addEventListener("change", () => refreshAyahs(false));
  for (const id of ["subsOn", "trOn", "stock", "myOn", "show", "tafsirOn", "tafsir", "look", "titleOn", "slowmo", "fit", "trText", "numOn", "hlOn", "learnOn", "labelOn"]) $(id).addEventListener("change", summary);
  $("readOn").addEventListener("change", syncOpts);
  $("titleText").addEventListener("input", summary);
  $("titleOn").addEventListener("change", () => { if ($("titleOn").checked) { fillTitle(); summary(); } });
  // Заголовок на карточках видов с темой: тема под ним меньшей строкой, как в ролике.
  for (const [id, ev] of [["titleOn", "change"], ["titleText", "change"]]) $(id).addEventListener(ev, () => { if (S.cfg.ayahThemes) paintPins(); });
  $("topicOn").addEventListener("change", () => { haptic(); S.topicByPin = false; paintTopics(); paintPins(); summary(); savePrefsSoon(); });
  initAccordion();
  initTafsir();
  // The narrator line shows the voice at once (not «…»), whatever is switched on.
  loadNarrator().catch(() => {});
  loadLookBgs();
  // Нет своего сохранённого стиля, а карточка вида не выбрана: выбрана первая готовая (карточки «Свой стиль» нет).
  // На едином экране — карточка «Стандартный», первая в ленте (Mi 2026-12-18).
  if (!S.pin && !hasOwnLook() && S.cfg.pins?.length) pickPin(q1() && S.cfg.std ? "std" : S.cfg.pins[0].id, true);
  $("reciter").onchange = () => {
    trace(`reciter change ${$("reciter").value} rows ${JSON.stringify(S.rows)}`);
    stopReciter(); trace("stopReciter"); checkIstiadha(); trace("checkIstiadha"); hlRow(); paintReciters(); trace("paintReciters");
    paintPins(); trace("paintPins"); summary(); trace("summary"); screen?.refreshTL(false); trace("refreshTL"); screen?.flags(); trace("flags");
    // Чтеца меняют и из шторки экрана (её событие не всплывает до <main>): выбор сохраняется сам.
    S.touched = true; savePrefsSoon();
    // An own reciter marks the ayahs he read together: the text is asked again (from the shared base, at once).
    if (String($("reciter").value).startsWith("own.") || S.ayahs?.some((a) => a.joined)) refreshAyahs(true);
  };
  // «Вид» opened: the chosen ayah's text for the cards, and the picked card in the first place.
  $("pinSec").querySelector(".acc-h").addEventListener("click", () => {
    if (!$("pinSec").classList.contains("open")) return;
    loadAyahs().catch(() => {});
    requestAnimationFrame(() => pinToFront(S.pin || "", false));
  });
  $("reciterField").onclick = () => (trace("sheet open"), openReciters({
    list: S.cfg.reciters, value: S.recLost || $("reciter").value, need: S.rows.map((r) => r.surah), rows: S.rows,
    // «Своя запись» (Mi 2026-12-16): а запись без выбранных аятов ставит свои аяты.
    // В ленте «Контент-завода» аяты у поста свои: запись других аятов их не меняет и чтецом поста не встаёт.
    onPick: (id, recRanges) => {
      trace(`pick ${id} ranges ${JSON.stringify(recRanges)}`); traceBeat("pick");
      if (recRanges && FZ?.cards()) { screen?.toast("В этой записи нет аятов поста"); return; }
      if (recRanges) setRows(recRanges);
      pickReciter(id);
    },
    onAddOwn: S.cfg.ownRec ? () => openOwnRec({ api, putFile, toast, surahs: S.cfg.surahs, onReady: useRecording, onClose: syncRecs, themes: Boolean(S.cfg.ayahThemes), ...verifyFrom() }) : null,
    onEditOwn: S.cfg.ownRec ? (recId) => openOwnRec({ api, putFile, toast, surahs: S.cfg.surahs, onReady: useRecording, onClose: syncRecs, themes: Boolean(S.cfg.ayahThemes), recId, ...verifyFrom() }) : null,
    onReciters: S.cfg.isAdmin ? openReciterAdmin : null,
  }));
  // «Аяты по темам» (Mi 2026-12-16): значок книги в конце строки аятов; тема выбирает аяты, запись коллекции — и чтеца.
  if (S.cfg.ayahThemes) {
    $("topicRow").classList.remove("hidden");
    const tb = $("themesBtn");
    tb.innerHTML = ICON_THEMES;
    tb.classList.remove("hidden");
    tb.onclick = () => { haptic(); openThemes({ api, toast, surahs: S.cfg.surahs, rows: () => S.rows, onAyahs: (rs, src) => { S.topicSrc = ["qul", "zuhayli"].includes(src) ? src : "ruku"; themeToRow(rs[0]); }, onUse: useCollected }); };
  }
  hlRow();
  $("trListen").onclick = listenTranslation;
  $("listen").onclick = listenToggle;
  paintListen("idle");
  checkIstiadha();
  // Серая галочка не нажимается, но объясняет, почему (на узком экране подпись не влезла бы в строку).
  $("istiadhaRow").addEventListener("click", () => { if (S.istiadhaHas === false) toast(ISTIADHA_NONE); });
  $("istiadha").addEventListener("change", () => { haptic(); if (S.listening) stopReciter(); summary(); savePrefsSoon(); });
  $("showAyahs").onclick = showAyahs;
  seg("outSeg", setOutput);
  $("readOn").addEventListener("change", () => { haptic(); setRead($("readOn").checked ? "both" : "ar"); });
  $("trWhen").onclick = () => { haptic(); S.trWhen = TR_NEXT[S.trWhen] ?? "end"; showTrWhen(true); stopTrListen(); summary(); savePrefsSoon(); refreshAyahs(false); };
  showTrWhen(false);
  $("splitWhen").onclick = () => { haptic(); $("show").value = SPLIT_NEXT[$("show").value] ?? "ayah"; showSplit(true); $("show").dispatchEvent(new Event("change", { bubbles: true })); };
  $("readVoiceLink").onclick = pickNarrator;
  $("trVoice").onclick = () => { haptic(); S.trVoice = TR_VOICE_NEXT[S.trVoice] ?? "kuliev"; showTrVoice(true); stopTrListen(); summary(); savePrefsSoon(); };
  $("numMark").onclick = () => {
    haptic();
    const keys = Object.keys(NUM_MARKS);
    S.numMark = keys[(keys.indexOf(numMarkOf(S.numMark)) + 1) % keys.length];
    showNumMark(true); refreshAyahs(false); savePrefsSoon();
  };
  $("numOn").addEventListener("change", () => showNumMark(false));
  // Another «Стиль текста» is the user's own look: the feed shows «Свой стиль».
  $("look").addEventListener("change", () => { if (S.pin && $("look").value !== PIN_OPT) pickPin("", true); else paintPins(); });
  $("show").addEventListener("change", () => refreshAyahs(false));
  document.querySelectorAll(".switch").forEach((x) => x.addEventListener("change", syncOpts));
  // «Ещё настройки» — стрелка, а не тумблер (класса .switch у неё нет): без этого блок раскрывался пустым (Mi 2026-12-20).
  $("fineOn").addEventListener("change", syncOpts);
  document.querySelectorAll("#formats button").forEach((b) => (b.onclick = () => { pickFormat(b.dataset.f); summary(); }));
  // «Смена кадров»: телефон показывает кадры так, как они встанут в ролике.
  $("shot").addEventListener("input", () => { selHints(); autoHint(); screen?.repaintBg(); });
  $("shot").addEventListener("change", summary);
  $("fit").addEventListener("change", () => screen?.frames());
  for (const id of ["gradeAmt", "vignette"]) $(id).addEventListener("input", bgLookLabels);
  $("go").onclick = go;
  $("cancelBuild").onclick = cancelBuild;
  $("photoFiles").onchange = (e) => { const fs = [...e.target.files]; e.target.value = ""; addFiles(fs); };
  $("query").addEventListener("change", () => { if ($("query").value.trim()) S.meaning = false; });
  $("findStock").onclick = () => findStock(false);
  $("moreStock").onclick = () => findStock(true);
  $("clearPicked").onclick = () => { S.picked = []; renderFrames(); };
  $("autoShot").onchange = autoHint;
  loadPhotos();
  $("qfCheck").onclick = async () => {
    $("qfResult").textContent = "Проверяю…";
    try { const r = await api("/quran/qf-check"); $("qfResult").textContent = `${r.ok ? "✅ Ключ работает" : "❌ Не работает"}: ${r.detail}`; }
    catch (e) { $("qfResult").textContent = e.message; }
  };
  $("qfWords").onclick = async () => {
    const out = $("qfWordsResult"), t0 = Date.now();
    const tick = setInterval(() => { out.textContent = `Проверяю… ${Math.round((Date.now() - t0) / 1000)} с`; }, 1000);
    out.textContent = "Проверяю…";
    try {
      const r = await api("/quran/qf-words", { signal: AbortSignal.timeout(75_000) });
      out.textContent = (r.lines ?? []).join("\n") || "Пустой ответ";
    } catch (e) {
      out.textContent = e.name === "TimeoutError" ? "Сервер не ответил за 75 с. Нажмите ещё раз: проверенное уже сохранено." : `Ошибка: ${e.message}`;
    } finally { clearInterval(tick); }
  };
  $("setDefaultLook").onclick = async () => {
    const name = ownLookName();
    $("defaultLookNote").textContent = "Сохраняю…";
    try { await api("/quran/default-look", { method: "PUT", body: JSON.stringify({ lookId: lookVal() }) }); $("defaultLookNote").textContent = `Готово: новые пользователи получат «${name.replace(/^⭐\s*/, "")}» как стиль «Коран».`; }
    catch (e) { $("defaultLookNote").textContent = e.message; }
  };
  $("setDefaults").onclick = async () => {
    $("defaultsNote").textContent = "Сохраняю…";
    try {
      const r = await api("/quran/defaults", { method: "POST", body: JSON.stringify(collectPrefs()) });
      const d = r.defaults || {};
      const look = d.pin ? pinOf(d.pin)?.title : null;
      $("defaultsNote").textContent = `Готово. Новые начнут с этого${look ? `: вид «${look}»` : ""}, аят и перевод текстом, без озвучки перевода.`;
    } catch (e) { $("defaultsNote").textContent = e.message; }
  };
  syncOpts();
  // Every change on the page is remembered (on the server), the title and the reel name are not.
  for (const ev of ["change", "click"]) document.querySelector("main").addEventListener(ev, () => { S.touched = true; savePrefsSoon(); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") savePrefs(true); });

  // Fonts and look: the same editor as everywhere opens over this page and closes back to it, nothing here is lost.
  // A saved look named «Коран» is picked above; the editor opens with the look chosen here.
  const openEditor = async (layer) => {
    haptic();
    const id = lookVal();
    const pin = S.pin ? pinOf(S.pin) : null;
    // Готовый вид правится как стиль самого пользователя, а в кадре редактора стоит его карточка (Mi 2026-12-24).
    const lk = pin?.style && screen ? lookEditor(pin) : null;
    if (!lk) {
      if (pin?.style) useStyle(pin.style);
      else if (id && id !== currentMyStyle()) useMyStyle(id, { quran: true });
    }
    const trLang = S.cfg.translations.find((t) => t.id === $("translation").value)?.lang || "ru";
    // The example is the first chosen ayah (its first part, when shown in parts) with the chosen translation.
    let sample;
    try {
      const a = (await loadAyahs())[0];
      if (a) {
        const part = a.parts && a.parts.ar.length > 1 ? 0 : -1;
        sample = { ar: part < 0 ? a.ar : a.parts.ar[0], [trLang]: part < 0 ? a.tr : a.parts.tr[0] || a.tr };
      }
    } catch {}
    // The title of the reel is a layer in the editor too: the page's own text, or what it would suggest.
    const title = ($("titleOn").checked && $("titleText").value.trim()) || autoTitle();
    const rec = S.cfg.reciters.find((r) => r.id === $("reciter").value);
    if (title) sample = { ...sample, title };
    // «Тема» (Mi 2026-12-17): a layer with its tick in the editor's «Слои», the page's own switch; the frame shows the
    // first theme under the title (or in its place), as the reel draws it.
    if (S.cfg.ayahThemes && !S.themeData) S.themeData = await loadThemes(api).catch(() => null);
    const topics = () => (themeList() ? rowTopics(themeList(), S.rows) : []);
    // Чьи настройки кадра правят: вида, а после «Мои» или «Сохранить как» — своего стиля.
    const frameOf = () => A.P(lk && !lk.left ? pin.id : "own");
    await openSubSettings({
      ...(screen ? { scene: screen.scene({ id: lk ? pin.id : "own", fontInfo: fontOf }), at: A.S.t, onLogo: (x) => { if (x) logoShow(x); } } : {}),
      ...(lk ? { look: lk } : {}),
      ...(layer ? { fontsOf: layer } : {}),
      tab: "fonts", format: S.format, translationLang: () => trLang, onClose: afterEditor, sample, ayah: true,
      // The timeline of this reel (Mi 2026-12-12): counted as the render counts it, with the reciter's real lengths.
      // The translation is always asked for: its line on and off is the layer's tick, not a new count.
      // Полоска экрана уже посчитана точно — редактор листает её же и открывается на том же месте.
      timeline: () => (A?.tl().real ? A.editorTL() : api("/quran/timeline", { method: "POST", body: timelineBody() }).catch((e) => { if (A) return A.editorTL(); throw e; })),
      // The Shorts mask shows this reel's name and its reciter where a player puts the caption and the sound.
      // «Чтец» in the editor's layers (Mi 2026-12-13) is the page's own reciter-name switch.
      reciter: {
        on: () => (A ? !!frameOf().reciter : !!S.reciterOn), ar: rec?.ar || "", ru: rec?.title || "",
        onToggle: (v) => { if (A) frameOf().reciter = v; S.reciterOn = v; S.touched = true; summary(); savePrefsSoon(); },
      },
      // «Оформление аята» (Mi 2026-12-24: «выбор отображения аятов… выпадашка с примерами… отображение аятов, нумерации»):
      // письмо аята и знак номера карточками в «Тексте» редактора. Номер — настройка кадра этого вида, как капсула «Номер».
      ...(A && screen ? { ayahLook: {
        fonts: () => S.cfg.arFonts || [],
        num: () => ({ on: !!frameOf().num, mark: numMarkOf(frameOf().numMark) }),
        setNum: ({ on, mark }) => { const f = frameOf(); f.num = !!on; f.numMark = numMarkOf(mark); S.touched = true; summary(); savePrefsSoon(); },
      } } : {}),
      // Все подписи карточки — слои с галочкой (Mi 2026-12-24: «чтобы все слои можно было включить, выключить»): те же
      // капсулы «Номер», «Сура · аят», «Источник», что под телефоном.
      infoLayers: [...(A && screen ? [{
        id: "num", name: "Номер аята", on: () => !!frameOf().num, sub: () => NUM_MARKS[numMarkOf(frameOf().numMark)],
        onToggle: (v) => { frameOf().num = v; S.touched = true; summary(); savePrefsSoon(); },
      }, {
        id: "label", name: "Сура · аят", on: () => !!frameOf().label,
        onToggle: (v) => { frameOf().label = v; S.touched = true; summary(); savePrefsSoon(); },
      }] : []), ...(S.cfg.ayahThemes ? [{
        id: "topic", name: "Тема", on: () => (A ? !!frameOf().topic : topicOn()), text: () => topics()[0] || "",
        sub: () => { const t = topics(); return t.length > 1 ? `${t[0]} → …` : t[0] || ""; },
        onToggle: (v) => { if (A) frameOf().topic = v; $("topicOn").checked = v; S.topicByPin = false; paintTopics(); paintPins(); summary(); savePrefsSoon(); },
      }] : []),
      ...(A && screen && H.srcCan() ? [{ id: "src", name: "Источник", on: () => H.srcOn(), onToggle: (v) => H.setSrcOn(v) }] : []),
      // QR-код «Стекло» (Mi 2026-12-21: «добавить в наш продвинутый режим, как слой… включать-выключать»): галочка — та же
      // капсула «QR-код» на экране; в кадре редактора он стоит, где будет в ролике.
      ...(S.cfg.quotes && Q ? [{
        id: "qr", name: "QR-код", on: () => H.qrOn(),
        sub: () => `${H.qrSources() ? "Источники тафсира" : "Ссылка на бот"} · ${{ all: "весь ролик", start: "в начале", end: "в конце" }[S.qrStyle.when]}`,
        onToggle: (v) => H.setQrOn(v),
        frame: (W, Hh, k, st) => (A && screen ? A.qrLayer(A.lookOf(curLook()), { F: { w: W, h: Hh }, deco: st.deco, cq: (px) => `${(px * k).toFixed(2)}px` }) : null),
      }] : [])],
      // Вид QR-кода правится и здесь (Mi 2026-12-26: «на QR-код какой-то тень, чтобы можно было поставить»): те же настройки, что
      // у «Настройки → QR-код», один вид на человека. «Все настройки» открывает тот же лист поверх редактора.
      ...(A && screen && S.cfg.quotes && Q ? { qr: {
        style: () => S.qrStyle, set: (x) => { S.qrStyle = qrStyleOf({ ...S.qrStyle, ...x }); saveQrStyle(); },
        all: (done) => openQrEditor({ over: true, onClose: done }), fonts: { ar: QR_AR_FONTS, ru: QR_RU_FONTS },
      } } : {}),
      reelInfo: { caption: $("name").value.trim() || title || "", sound: S.cfg.reciters.find((r) => r.id === $("reciter").value)?.title || "" },
      // The two line switches here and the layer ticks in the editor are one choice.
      // The title typed in the editor (the pencil in «Слои») is the title of this reel.
      onTitle: (t) => { $("titleText").value = t; $("titleOn").checked = Boolean(t.trim()); S.titleAuto = ""; syncOpts(); summary(); savePrefsSoon(); },
      // «Подсветка слова» and «Обучающий режим» are ticks in the editor's «Слои» too (Mi 2026-12-12): the same as here.
      modes: () => ({ hl: $("hlOn").checked, hlCan: hlAvailable(), learn: $("learnOn").checked }),
      onModes: (m) => {
        $("hlOn").checked = m.hl; $("learnOn").checked = m.learn;
        summary(); savePrefsSoon();
      },
      layers: { main: $("subsOn").checked, tr: $("trOn").checked, title: $("titleOn").checked },
      onLayers: (l) => {
        $("subsOn").checked = l.main; $("trOn").checked = l.tr;
        if (typeof l.title === "boolean" && l.title !== $("titleOn").checked) { $("titleOn").checked = l.title; if (l.title) fillTitle(); }
        syncOpts(); refreshAyahs(false); summary(); savePrefsSoon();
      },
    });
  };
  $("subLink").onclick = () => openEditor();
  openEditorFn = openEditor;
  // Текст этого же выбора остался в телефоне с прошлого раза: экран сразу рисуется с ним, а не с образцом аята.
  if (!cyc && !S.ayahs) { const k = keptAyahs(ayahsBody()); if (k) { S.ayahs = k.ayahs; S.estSec = k.estSec; } }
  mountOne();
  // Страница открылась: текст аятов и длина ролика спрошены сразу, дальше их запросы ждут, пока крутят колёса.
  S.opened = true;
  $("look").onchange = () => { S.fromStudio = false; };
  try {
    await initSubStyle(api);
  } catch (e) { toast(`Не загрузились шрифты: ${e.message}`); }
}

init();

// The logo is set once in «Настройки → Логотип» (logosettings.js); here only its state and a way there.
function initLogo() {
  const show = (info) => { S.logo = info; $("logoName").textContent = logoSummary(info).split(":")[0]; screen?.repaint(); screen?.flags(); };
  logoShow = show;
  $("logoLink").onclick = () => openLogoSettings({ api, toast, onChange: show }).catch((e) => toast(e.message));
  api("/logo").then(show).catch(() => { $("logoName").textContent = "Настраивается в «Настройки → Логотип»"; });
}
initLogo();
