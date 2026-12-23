// «Своя запись» (просьба Mi 2026-12-16): своя запись аята или отрывка (неизвестный чтец, сам читаю).
// Шторка снизу, как «Кто читает»: выбрать файл или записать голосом → файл идёт прямо в хранилище → сервер слушает,
// находит суру и аяты и режет запись на аяты → «Нашли: Ат-Тауба 128–129», имя чтеца, «Вырезать повторы» → «Готово»
// ставит эти аяты в шаг 1 и запись чтецом. Если сервер ошибся, аяты можно указать самому.
import { pushBack } from "../backstack.js";
import { downloadLink } from "../save.js";
import { mountSlider, sliderHtml } from "./lookstudio.js?v=20261216cut";
import { recThemeBlock } from "./themes.js?v=20261220fzm";
import { mountCutPlayer } from "./cutcompare.js?v=20261220sf2";
import { openRecManual } from "./recmanual.js?v=20261223mp3";
import { checkRows, fileFolder, fileSha, fmtDur, groupByName, isAudioFile, plural, reviewHint, reviewStats, shortName } from "./recbatch.js?v=20261223tags";

const tg = () => globalThis.Telegram?.WebApp;
const haptic = () => tg()?.HapticFeedback?.selectionChanged?.();
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const svg = (path, cls) => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
const ICON_FILE = svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M10 17a1.6 1.6 0 1 1-1.6-1.6A1.6 1.6 0 0 1 10 17zm0 0v-6l4-1"/>', "or-ic");
const ICON_MIC = svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>', "or-ic");
const ICON_X = svg('<path d="M7 7l10 10M17 7L7 17"/>', "or-x");
const CHEV = svg('<path d="M9 6l6 6-6 6"/>', "rc-chev");
const ICON_PLAY = svg('<path d="M8 5.5v13l10.5-6.5z"/>', "or-ic");
const ICON_PAUSE = svg('<rect x="6.5" y="5" width="4" height="14" rx="1.2"/><rect x="13.5" y="5" width="4" height="14" rx="1.2"/>', "or-ic");
const ICON_FILES = svg('<path d="M15 3H8a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V7z"/><path d="M15 3v4h4"/><path d="M3 8v11a2 2 0 0 0 2 2h9"/>', "or-ic");
const ICON_FOLDER = svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>', "or-ic");
const ICON_SAVE = svg('<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14"/>', "or-ic");
const ICON_STACK = svg('<rect x="4" y="9" width="16" height="11" rx="2"/><path d="M6.5 6h11M9 3h6"/>', "or-ic");
const BACK = svg('<path d="M15 6l-6 6 6 6"/>', "or-backic");
const ICON_NOTE = svg('<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>', "or-noteic");

/** Уже показанные обложки: путь файла без подписи → готовая картинка.
 *  Сервер каждый раз даёт новую подписанную ссылку на тот же файл, а шторка перерисовывается
 *  при каждом опросе. С новой ссылкой телефон качал бы картинку заново, и квадрат мигал серым. */
const thumbs = new Map();
export const coverPath = (url) => String(url).split("?")[0];
function coverImg(url) {
  const key = coverPath(url);
  const had = thumbs.get(key);
  if (had) return had.isConnected ? had.cloneNode() : had;
  const i = el("img");
  i.alt = "";
  i.decoding = "sync";
  i.src = url;
  thumbs.set(key, i);
  return i;
}

/** Обложка записи квадратиком; без неё — нота на сером. С длительностью — время в правом нижнем углу, как на превью видео. */
export function coverThumb(url, cls = "or-thumb", dur) {
  const t = el("span", cls);
  if (url) t.append(coverImg(url));
  else t.innerHTML = ICON_NOTE;
  const d = fmtDur(dur);
  if (d) t.append(el("span", d.length > 4 ? "or-dur or-dur-w" : "or-dur", d));
  return t;
}

/** Картинка с телефона → квадрат 512 px JPEG (обложка весит десятки КБ, а не мегабайты). */
async function squareJpeg(file) {
  const img = await createImageBitmap(file);
  const side = Math.min(img.width, img.height), out = Math.min(512, side);
  const c = document.createElement("canvas");
  c.width = c.height = out;
  c.getContext("2d").drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, out, out);
  img.close?.();
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Не получилось прочитать картинку"))), "image/jpeg", 0.85));
}

/**
 * Склейки записи (Mi 2026-12-16: «щелчки, перепады; плавный подъём звука; вдох между аятами; 0,1 с тишины внутри аята»).
 * Пределы и шаги те же, что `REC_CUT_LIMITS` на сервере; ползунок ходит целыми шагами от 0 до `n`.
 * smooth — мс плавности на каждой склейке, gapIn — с тишины там, где вырезан повтор, breath — с вдоха между аятами,
 * которые чтец прочитал без остановки (между остальными ролик и так делает паузу).
 */
export const CUT_SLIDERS = [
  { k: "smooth", title: "Сглаживание", step: 10, n: 30, fmt: (v) => (v ? `${v} мс` : "выкл") },
  { k: "gapIn", title: "Тишина на месте повтора", step: 0.05, n: 10, fmt: (v) => (v ? `${String(v).replace(".", ",")} с` : "нет") },
  { k: "breath", title: "Вдох между аятами", step: 0.1, n: 15, fmt: (v) => (v ? `${String(v).replace(".", ",")} с` : "нет") },
  // Паузы чтеца между аятами (Mi 2026-12-17): до этой длины остаются целиком, длиннее подрезаются до неё.
  { k: "pause", title: "Паузы между аятами", min: 0.5, step: 0.25, n: 10, fmt: (v) => `до ${String(v).replace(".", ",")} с` },
];
// Умолчания склеек (Mi 2026-12-17, скрин «сделай эти настройки по умолчанию»): повторы не вырезаем, сглаживание 80 мс,
// тишины на месте повтора нет, паузы чтеца до 2 с. Сервер ставит то же новой записи (`REC_KEEP_REPEATS`).
const CUT_DEFAULTS = { smooth: 80, gapIn: 0, breath: 0, pause: 2 };
const CUT_REPEATS_DEFAULT = false;
const sameCut = (a, b) => CUT_SLIDERS.every(({ k }) => Math.abs((a?.[k] ?? 0) - (b?.[k] ?? 0)) < 1e-6);

/** Запись с метками медиа запрещённой организации: наши теги не ставим, в «Кто читает» и ролики не идёт. */
const MARKED_HINT = "запрещённое медиа";
/** Запись ещё в работе у сервера (ждёт очереди, слушается, режется). */
const isBusy = (r) => Boolean(r) && (r.status === "queued" || r.status === "finding" || r.status === "cutting");

/** Сколько ждать между вопросами «как идёт» (мс). */
const POLL_MS = 2000;
const MAX_BYTES = 200 * 1024 * 1024;

/** «Ат-Тауба 128–129 · Аль-Фатиха 1–7». */
export function rangesLabel(ranges, surahs) {
  return (ranges || []).map((r) => `${surahs[r.surah - 1]?.name ?? r.surah} ${r.from}${r.to > r.from ? `–${r.to}` : ""}`).join(" · ");
}

/** Что сейчас делает сервер, словами для строки состояния. */
export function stageText(rec) {
  if (!rec) return "";
  const pct = rec.progress > 0.02 ? ` ${Math.round(rec.progress * 100)} %` : "";
  if (rec.status === "queued") return "В очереди на разбор";
  if (rec.status === "finding") return `Слушаю запись…${pct}`;
  if (rec.status === "cutting") return `Режу на аяты…${pct}`;
  return "";
}

let open = null;

/**
 * Шторка «Своя запись». `api(path, opts)` — запросы страницы; `surahs` — список сур из /config;
 * `onReady(rec)` — запись выбрана чтецом («Поставить чтецом») или уже была им и её поправили (шторка закрывается сама). `onClose()` — шторка закрыта: страница сверяет
 * свои записи в «Кто читает» с сервером (удалённая здесь запись не должна остаться там и выбранной, Mi 2026-12-17).
 * `reciters()`, `reciter()` — список чтецов страницы и чтец шага 1: из них строка «Сверка» в «Послушать нарезку».
 * `tip(text)` — короткая подсказка сверху (без окна с кнопкой).
 */
export function openOwnRec({ api, putFile, surahs, onReady, toast, themes = false, recId = null, onClose = null, reciters = () => [], reciter = () => "", tip = toast }) {
  if (open) return;
  /** Эта запись сейчас чтец ролика. */
  const isReader = (r) => Boolean(r.reciter) && reciter() === r.reciter;
  const root = el("div", "rc-sheet or-sheet");
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "Мои записи");
  const veil = el("div", "rc-veil");
  const box = el("div", "rc-box");
  const grab = el("div", "rc-grab");
  // Раздел называется «Мои записи» (Mi 2026-12-17: «там их же разные могут быть, целый раздел»).
  const head = el("div", "rc-head", "Мои записи");
  const scroll = el("div", "rc-scroll");
  box.append(grab, head, scroll);
  root.append(veil, box);
  document.body.append(root);
  document.body.classList.add("noscroll");
  requestAnimationFrame(() => root.classList.add("in"));
  const release = pushBack(() => close());
  const file = el("input");
  file.type = "file";
  file.accept = "audio/*,video/*,.mp3,.m4a,.wav,.ogg,.opus,.aac,.flac";
  file.hidden = true;
  root.append(file);
  // Пачка (Mi 2026-12-17): много файлов разом; на компьютере ещё и папка целиком (имя папки подскажет чтеца).
  const many = el("input");
  many.type = "file";
  many.multiple = true;
  many.accept = file.accept;
  many.hidden = true;
  root.append(many);
  const dir = el("input");
  dir.type = "file";
  dir.webkitdirectory = true;
  dir.hidden = true;
  root.append(dir);
  const canDir = "webkitdirectory" in dir && matchMedia("(pointer: fine)").matches;
  const pic = el("input");
  pic.type = "file";
  pic.accept = "image/*";
  pic.hidden = true;
  root.append(pic);

  let rec = null; // запись, с которой работаем
  let timer = null;
  let recorder = null;
  let list = [];
  let fromBatch = false; // запись открыта из списка «На проверку»: «Принять» возвращает к нему
  let readerName = ""; // «Чтец» над «Выбрать файл»
  let busyBatch = false; // идёт загрузка пачки: экран не перерисовывается опросом

  const section = (title) => { if (title) scroll.append(el("div", "rc-sec", title)); const g = el("div", "rc-grp"); scroll.append(g); return g; };
  const row = (grp, { icon = "", text, hint = "", cls = "", onClick, chev = false }) => {
    const b = el("button", `rc-row ${cls}`.trim());
    b.type = "button";
    if (icon) b.insertAdjacentHTML("beforeend", icon);
    b.append(el("span", "rc-name", text));
    if (hint) b.append(el("span", "rc-miss", hint));
    if (chev) b.insertAdjacentHTML("beforeend", CHEV);
    if (onClick) b.onclick = () => { haptic(); onClick(); };
    grp.append(b);
    return b;
  };
  const note = (text, cls = "") => scroll.append(el("p", `or-note ${cls}`.trim(), text));

  // ---------- шаг 1: выбрать файл или записать ----------
  async function showPick() {
    stopPoll();
    rec = null;
    fromBatch = false;
    scroll.innerHTML = "";
    // Чтец до загрузки (Mi 2026-12-23: «поле ввода „Чтец“… он и прописывается в MP3»): подпишет все файлы, что выберут.
    const who = input(section("Чтец"), readerName, "Например, неизвестный исполнитель");
    who.dir = "auto";
    who.oninput = () => { readerName = who.value; };
    const g = section("");
    row(g, { icon: ICON_FILE, text: "Выбрать файл", onClick: () => file.click() });
    row(g, { icon: ICON_FILES, text: "Выбрать много файлов", onClick: () => many.click() });
    if (canDir) row(g, { icon: ICON_FOLDER, text: "Папку целиком", onClick: () => dir.click() });
    const micRow = row(g, { icon: ICON_MIC, text: recorder ? "Стоп" : "Записать голосом", cls: recorder ? "or-rec" : "", onClick: toggleRecord });
    micRow.id = "orMic";
    note("Сервер сам узнает суру и аяты. Теги и картинка из файла не берутся.");
    let wait = null, off = 0;
    try {
      const r = await api("/quran/recs");
      list = r.recordings || [];
      wait = r.review;
      off = r.hidden || 0;
    } catch { list = []; }
    if (rec || open !== root || scroll.querySelector(".or-batchrow, .or-hiddenrow")) return;
    // Пачка ещё разбирается или ждёт проверки: одна строка над «Мои записи».
    if (wait?.total) {
      const bg = section("Пачка");
      row(bg, { icon: ICON_STACK, text: "На проверку", hint: wait.busy ? `${wait.total} · в работе ${wait.busy}` : String(wait.total), cls: "or-batchrow", chev: true, onClick: showBatch });
    }
    // «Наши теги» (Mi 2026-12-23): записи до этого дня ещё подписаны тегами файлов, одно нажатие меняет их на наши.
    const foreign = list.filter((x) => x.foreign).length;
    if (foreign) row(section("Теги"), { text: "Заменить теги файлов на наши", hint: String(foreign), cls: "or-link or-ours", onClick: async () => {
      try { const r = await api("/quran/recs/ours", { method: "POST" }); toast(`Готово: ${r.changed} ${plural(r.changed, "запись", "записи", "записей")}.`); showPick(); } catch (e) { toast(e.message); }
    } });
    if (list.length) loadedList();
    // Скрытые из «Кто читает» (Mi 2026-12-23): одной строкой внизу, внутри список на проверку.
    if (off) row(section(""), { text: "Скрытые", hint: String(off), cls: "or-hiddenrow", chev: true, onClick: showHidden });
  }
  function loadedList() {
    const lg = section("Загруженные");
    for (const x of list) {
      const label = x.status === "ready" ? rangesLabel(x.ranges, surahs) : x.status === "empty" ? "аяты не найдены" : x.status === "error" ? "ошибка" : "в работе";
      const b = row(lg, { text: x.title || x.name || x.nameAr || shortName(x), hint: x.marked ? MARKED_HINT : label === x.title ? x.name || x.nameAr || "" : label, cls: x.marked ? "or-warnrow" : "", onClick: () => { rec = x; show(); if (isBusy(x)) poll(); } });
      const del = el("span", "or-del");
      del.innerHTML = ICON_X;
      del.setAttribute("role", "button");
      del.setAttribute("aria-label", "Удалить запись");
      del.onclick = async (e) => {
        e.stopPropagation();
        haptic();
        try { await api(`/quran/rec/${x.id}`, { method: "DELETE" }); b.remove(); } catch (err) { toast(err.message); }
      };
      b.prepend(coverThumb(x.cover, "or-thumb or-thumb-s", x.duration));
      b.append(del);
    }
  }

  file.onchange = () => { const f = file.files?.[0]; file.value = ""; if (f) upload(f, f.name); };
  many.onchange = () => { const fs = [...(many.files || [])]; many.value = ""; if (fs.length) pickMany(fs); };
  dir.onchange = () => { const fs = [...(dir.files || [])]; dir.value = ""; if (fs.length) pickMany(fs); };
  pic.onchange = async () => {
    const f = pic.files?.[0];
    pic.value = "";
    if (!f || !rec) return;
    try {
      const blob = await squareJpeg(f);
      const r = await api(`/quran/rec/${rec.id}/cover`, { method: "PUT", body: blob, headers: { "Content-Type": "image/jpeg" } });
      rec = { ...rec, cover: r.cover };
      const t = scroll.querySelector(".or-media .or-thumbbtn");
      if (t) t.replaceWith(mediaThumb());
    } catch (e) { toast(e.message); }
  };

  /** Обложка в шапке записи: тап — выбрать другую, крестик — убрать. */
  function mediaThumb() {
    const b = el("button", "or-thumbbtn");
    b.type = "button";
    b.setAttribute("aria-label", rec?.cover ? "Сменить обложку" : "Добавить обложку");
    b.append(coverThumb(rec?.cover));
    b.onclick = () => { haptic(); pic.click(); };
    if (rec?.cover) {
      const x = el("span", "or-thumbx");
      x.innerHTML = ICON_X;
      x.setAttribute("role", "button");
      x.setAttribute("aria-label", "Убрать обложку");
      x.onclick = async (e) => {
        e.stopPropagation();
        haptic();
        try { const r = await api(`/quran/rec/${rec.id}/cover`, { method: "DELETE" }); rec = { ...rec, cover: r.cover }; b.replaceWith(mediaThumb()); }
        catch (err) { toast(err.message); }
      };
      b.append(x);
    }
    return b;
  }

  /** Шапка записи: обложка и название (из самого файла, можно поменять). */
  function mediaHead(editable) {
    const g = section("");
    const r = el("div", "rc-row or-media");
    if (editable) {
      r.append(mediaThumb());
      const t = el("input");
      t.type = "text";
      t.value = rec.title || "";
      t.placeholder = "Название записи";
      t.maxLength = 120;
      t.dir = "auto";
      r.append(t);
      g.append(r);
      return t;
    }
    r.append(coverThumb(rec.cover));
    r.append(el("span", "rc-name", rec.title || rec.fileName || "Своя запись"));
    g.append(r);
    return null;
  }

  async function toggleRecord() {
    if (recorder) { recorder.stop(); return; }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return toast("Запись здесь недоступна. Запишите на телефоне и выберите файл.");
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } }); }
    catch { return toast("Нет доступа к микрофону. Разрешите его или выберите готовый файл."); }
    const type = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported?.(t)) || "";
    const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const chunks = [];
    const t0 = Date.now();
    r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const tick = () => {
      const s = Math.round((Date.now() - t0) / 1000);
      const m = document.getElementById("orMic");
      if (m) m.querySelector(".rc-name").textContent = `Стоп · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    };
    const iv = setInterval(tick, 500);
    r.onstop = () => {
      clearInterval(iv);
      stream.getTracks().forEach((t) => t.stop());
      recorder = null;
      const blob = new Blob(chunks, { type: r.mimeType || type || "audio/webm" });
      if (blob.size < 2000 || Date.now() - t0 < 1500) { toast("Запись слишком короткая."); showPick(); return; }
      const ext = (blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm");
      upload(blob, `Моя запись.${ext}`);
    };
    r.start(1000);
    recorder = r;
    const m = document.getElementById("orMic");
    if (m) { m.classList.add("or-rec"); tick(); }
  }

  // ---------- загрузка ----------
  async function upload(blob, name) {
    if (blob.size > MAX_BYTES) return toast("Файл больше 200 МБ. Для целых сур есть «Свои чтецы» в админке.");
    scroll.innerHTML = "";
    const g = section("");
    const st = row(g, { text: "Загружаю…" });
    const bar = progressBar(g);
    try {
      // Хэш файла (Mi 2026-12-17): тот же файл второй раз не грузим, готовый разбор того же файла приходит сразу.
      const sha = await fileSha(blob);
      const r = await api("/quran/recs/batch", { method: "POST", body: JSON.stringify({ single: true, name: readerName, files: [{ name, bytes: blob.size, sha }] }) });
      const it = r.items?.[0] || {};
      if (it.kind === "had") {
        toast(`Этот файл уже загружен${it.label ? `: ${it.label}` : ""}.`);
        rec = await api(`/quran/rec/${it.recId}`);
      } else if (it.kind === "ready") {
        rec = await api(`/quran/rec/${it.id}`);
      } else if (it.uploadUrl) {
        await putFile(it.uploadUrl, blob, (p) => { st.querySelector(".rc-name").textContent = `Загружаю… ${Math.round(p * 100)} %`; bar(p); });
        rec = await api(`/quran/rec/${it.id}/start`, { method: "POST" });
      } else throw new Error("Этот файл не похож на запись.");
      show();
      if (isBusy(rec)) poll();
    } catch (e) {
      toast(e.message);
      showPick();
    }
  }

  function progressBar(grp) {
    const wrap = el("div", "or-bar");
    const fill = el("i");
    wrap.append(fill);
    grp.append(wrap);
    return (p) => { fill.style.width = `${Math.max(3, Math.min(100, p * 100))}%`; };
  }

  // ---------- работа сервера ----------
  function poll() {
    stopPoll();
    timer = setTimeout(async () => {
      if (!rec || open !== root) return;
      try { rec = await api(`/quran/rec/${rec.id}`); } catch { /* сеть мигнула: спросим ещё раз */ }
      show();
      if (isBusy(rec)) poll();
    }, POLL_MS);
  }
  function stopPoll() { clearTimeout(timer); timer = null; }

  /** «‹ Вся пачка» сверху записи, открытой из «На проверку»; «‹ Скрытые» — у скрытой. */
  function backToBatch() {
    if (!fromBatch && !rec?.hidden) return;
    const b = el("button", "or-back");
    b.type = "button";
    b.innerHTML = `${BACK}<span>${fromBatch ? "Вся пачка" : "Скрытые"}</span>`;
    b.onclick = () => { haptic(); fromBatch ? showBatch() : showHidden(); };
    scroll.append(b);
  }
  /** Убрать эту запись пачки (повтор, не узнана) и вернуться к списку. */
  function removeRow(g, text = "Убрать эту запись") {
    row(g, { text, cls: "or-danger", onClick: async () => {
      try { await api("/quran/recs/remove", { method: "POST", body: JSON.stringify({ ids: [rec.id] }) }); showBatch(); } catch (e) { toast(e.message); }
    } });
  }

  function show() {
    stopListen();
    if (!rec) return showPick();
    scroll.innerHTML = "";
    backToBatch();
    if (isBusy(rec)) {
      if (rec.title || rec.cover) mediaHead(false);
      const g = section("");
      row(g, { text: stageText(rec) });
      progressBar(g)(rec.progress || 0.02);
      if (rec.status === "cutting" && rec.ranges?.length) note(`Нашли: ${rangesLabel(rec.ranges, surahs)}`);
      note("Можно закрыть: запись появится в «Кто читает», когда будет готова.");
      return;
    }
    if (rec.status === "empty") {
      note("Аяты в записи не нашлись.", "or-strong");
      const g = section("");
      row(g, { text: "Указать аяты самому", chev: true, onClick: () => manual(null) });
      if (fromBatch) removeRow(g);
      else row(g, { text: "Другая запись", chev: true, onClick: showPick });
      return;
    }
    if (rec.status === "error") {
      note(rec.error || "Не получилось.", "or-strong");
      const g = section("");
      row(g, { text: "Попробовать ещё раз", onClick: async () => { try { rec = await api(`/quran/rec/${rec.id}/start`, { method: "POST" }); show(); poll(); } catch (e) { toast(e.message); } } });
      if (fromBatch) removeRow(g);
      else row(g, { text: "Другая запись", chev: true, onClick: showPick });
      return;
    }
    if (rec.marked) {
      mediaHead(false);
      note("В файле метки медиа запрещённой организации. Такая запись не идёт в «Кто читает» и ролики, наши теги на неё не ставятся.", "or-warn");
      if (fromBatch) removeRow(section(""));
      return;
    }
    // Готово: обложка и название, что нашли, имя чтеца, повторы.
    const title = mediaHead(true);
    const found = section("Нашли");
    row(found, { text: rangesLabel(rec.ranges, surahs), cls: "or-found" });
    row(found, { text: "Не те аяты?", cls: "or-link", chev: true, onClick: () => manual(rec.ranges) });
    if (rec.lowConf?.length) note(`Проверьте на слух: ${rec.lowConf.slice(0, 8).join(", ")}`);
    // Похожа на другую свою запись (те же аяты, тот же звук): предлагаем убрать, решает человек.
    if (rec.dupOf) {
      note("Похоже на повтор: те же аяты и тот же звук, что у другой вашей записи.", "or-warn");
      removeRow(section(""), "Убрать повтор");
    }
    // «Аяты по темам» (Mi 2026-12-16): тема находится сама по найденным аятам; кнопка «В коллекцию» внизу.
    const themeHost = el("div", "th-host");
    scroll.append(themeHost);
    const who = section("Чтец");
    const nameRu = input(who, rec.name, "Как подписать чтеца");
    const nameAr = input(who, rec.nameAr, "Имя по-арабски, если нужно", "rtl");
    // Склейки: повторы, сглаживание, тишина, вдох. Меняются здесь, «Нарезать заново» режет запись из файла на сервере
    // (загружать снова не нужно), «Послушать» играет аяты записи подряд, как в ролике.
    const opt = section("Склейки");
    const sw = el("label", "rc-row or-switch");
    sw.append(el("span", "rc-name", "Вырезать повторы"));
    if (rec.repeats && !rec.keepRepeats) sw.append(el("span", "rc-miss", `вырезано ${rec.repeats}`));
    const cb = el("input");
    cb.type = "checkbox";
    cb.className = "switch";
    cb.checked = !rec.keepRepeats;
    sw.append(cb);
    opt.append(sw);
    const cut = { ...CUT_DEFAULTS, ...(rec.cut || {}) };
    const box = el("div", "or-cut");
    opt.append(box);
    const mounts = [];
    for (const d of CUT_SLIDERS) {
      const wrap = el("div");
      wrap.innerHTML = sliderHtml(`or-sl or-sl-${d.k}`, d.title, "or-slv", d.n, (CUT_DEFAULTS[d.k] - (d.min || 0)) / d.step);
      const sl = wrap.firstElementChild;
      box.append(sl);
      const val = sl.querySelector(".or-slv");
      const paint = () => { val.textContent = d.fmt(cut[d.k]); };
      // Вдох ставится только там, где чтец связал аяты; если он везде останавливался сам, ползунок спит.
      if (d.k === "breath" && !rec.joins) {
        sl.classList.add("off");
        val.textContent = "чтец делал паузы сам";
        continue;
      }
      paint();
      mounts.push(mountSlider(sl, {
        max: d.n,
        get: () => Math.round((cut[d.k] - (d.min || 0)) / d.step),
        set: (x) => { cut[d.k] = Math.round(((d.min || 0) + x * d.step) * 1000) / 1000; paint(); dirty(); },
      }));
    }
    requestAnimationFrame(() => mounts.forEach((m) => m()));
    const acts = el("div", "or-cutacts");
    const apply = el("button", "or-apply", "Нарезать заново");
    apply.type = "button";
    const reset = el("button", "or-plain or-reset", "Как по умолчанию");
    reset.type = "button";
    acts.append(apply, reset);
    opt.append(acts);
    const dirty = () => {
      // Нарезка до «Паузы между аятами» (Mi 2026-12-17): кнопка видна сразу, паузы станут как у чтеца.
      const changed = rec.oldCut || cb.checked === Boolean(rec.keepRepeats) || !sameCut(cut, { ...CUT_DEFAULTS, ...(rec.cut || {}) });
      apply.classList.toggle("hidden", !changed);
      reset.classList.toggle("hidden", sameCut(cut, CUT_DEFAULTS) && cb.checked === CUT_REPEATS_DEFAULT);
    };
    cb.onchange = () => { haptic(); dirty(); };
    reset.onclick = () => {
      haptic();
      Object.assign(cut, CUT_DEFAULTS);
      cb.checked = CUT_REPEATS_DEFAULT;
      box.querySelectorAll(".or-sl").forEach((sl, i) => { const v = sl.querySelector(".or-slv"); if (!sl.classList.contains("off")) v.textContent = CUT_SLIDERS[i].fmt(cut[CUT_SLIDERS[i].k]); });
      mounts.forEach((m) => m());
      dirty();
    };
    apply.onclick = async () => {
      haptic();
      apply.disabled = true;
      stopListen();
      try {
        rec = await api(`/quran/rec/${rec.id}`, { method: "PUT", body: JSON.stringify({ keepRepeats: !cb.checked, cut, name: nameRu.value, nameAr: nameAr.value, title: title.value }) });
        show(); poll();
      } catch (e) { toast(e.message); apply.disabled = false; }
    };
    dirty();
    const lg = section("");
    const lr = row(lg, { icon: ICON_PLAY, text: "Послушать нарезку", cls: "or-listen", onClick: () => toggleListen(lr) });
    // MP3 с нашими тегами: название, чтец из поля выше и своя картинка (Mi 2026-12-23).
    if (rec.mp3) row(lg, { icon: ICON_SAVE, text: "Скачать MP3", cls: "or-mp3", onClick: async () => {
      try {
        rec = { ...rec, ...(await api(`/quran/rec/${rec.id}`, { method: "PUT", body: JSON.stringify({ name: nameRu.value, nameAr: nameAr.value, title: title.value }) })) };
        downloadLink(await api(`/quran/rec/${rec.id}/mp3`));
      } catch (e) { toast(e.message); }
    } });
    // Запись пачки ждёт проверки: «Принять» отправляет её в «Кто читает» и возвращает к списку пачки.
    const waiting = Boolean(rec.review) && !rec.hidden;
    const done = el("button", "or-done", rec.hidden ? "Вернуть в «Кто читает»" : waiting ? "Принять" : "Готово");
    done.type = "button";
    done.onclick = async () => {
      haptic();
      done.disabled = true;
      try {
        const r = await api(`/quran/rec/${rec.id}`, { method: "PUT", body: JSON.stringify({ name: nameRu.value, nameAr: nameAr.value, title: title.value, ...(rec.hidden ? { hidden: false } : {}) }) });
        // Скрытая возвращается в список чтецов, но сама чтецом ролика не встаёт: человек выбирает его в «Кто читает».
        if (rec.hidden) return showHidden();
        if (waiting) {
          await api("/quran/recs/accept", { method: "POST", body: JSON.stringify({ ids: [rec.id] }) });
          if (fromBatch) return showBatch();
          rec = { ...r, review: false };
          return show();
        }
        // «Готово» только сохраняет: чтеца ролика меняет отдельная кнопка (Mi 2026-12-23: бот сам чтеца не подставляет).
        close();
        if (isReader(r)) onReady(r);
        else tip("Запись сохранена, она в «Кто читает»");
      } catch (e) { toast(e.message); done.disabled = false; }
    };
    scroll.append(done);
    if (!rec.hidden && !waiting && !isReader(rec)) {
      const read = el("button", "or-plain or-asrec", "Поставить чтецом");
      read.type = "button";
      read.onclick = async () => {
        haptic();
        read.disabled = true;
        try {
          const r = await api(`/quran/rec/${rec.id}`, { method: "PUT", body: JSON.stringify({ name: nameRu.value, nameAr: nameAr.value, title: title.value }) });
          close();
          onReady(r);
        } catch (e) { toast(e.message); read.disabled = false; }
      };
      scroll.append(read);
    }
    if (!rec.hidden) {
      const hide = el("button", "or-plain", "Скрыть из «Кто читает»");
      hide.type = "button";
      hide.onclick = async () => {
        haptic();
        hide.disabled = true;
        try { await api(`/quran/rec/${rec.id}`, { method: "PUT", body: JSON.stringify({ hidden: true }) }); fromBatch ? showBatch() : showPick(); }
        catch (e) { toast(e.message); hide.disabled = false; }
      };
      scroll.append(hide);
    }
    if (themes && !rec.hidden) {
      const collectHost = el("div", "th-host");
      scroll.append(collectHost);
      recThemeBlock({ api, rec, surahs, toast, themeHost, collectHost });
    }
  }

  // ---------- послушать нарезку: аяты записи подряд как один файл, как дорожка ролика (Mi 2026-12-16) ----------
  // Нажатие превращает строку в плеер со шкалой (cutcompare.js): пауза, «сначала», ползунок, ±2 с; у админов под
  // нарезкой шкала оригинала — где вырезано и как легли склейки. Ни ролик, ни новый MP3 не собираются.
  let playing = null;
  function stopListen() {
    if (!playing) return;
    const { player, row: r } = playing;
    playing = null;
    player.stop();
    if (r) r.style.display = "";
  }
  function toggleListen(r) {
    if (playing) return;
    r.style.display = "none";
    playing = { row: r, player: mountCutPlayer(r.parentElement, { api, rec, toast, surahs, reciters, reciter }) };
  }

  function input(grp, value, placeholder, dir = "") {
    const wrap = el("div", "rc-row or-input");
    const i = el("input");
    i.type = "text";
    i.value = value || "";
    i.placeholder = placeholder;
    i.maxLength = 60;
    if (dir) i.dir = dir;
    wrap.append(i);
    grp.append(wrap);
    return i;
  }

  // ---------- аяты самому: страница на весь экран (Mi 2026-12-17) ----------
  // Оригинал послушать, что услышала нейросеть, название и описание файла, текст суры: всё, чтобы найти место.
  function manual(start) {
    stopPoll();
    stopListen();
    openRecManual({
      api, rec, surahs, toast, start,
      onDone: (x) => { if (open !== root) return; rec = x; show(); if (isBusy(rec)) poll(); },
    });
  }

  // Тянуть вниз за ручку или заголовок: закрыть (как шторка чтецов).
  let y0 = null, t0 = 0, dy = 0;
  const down = (e) => { y0 = e.clientY; t0 = performance.now(); dy = 0; box.style.transition = "none"; box.setPointerCapture?.(e.pointerId); };
  const move = (e) => { if (y0 === null) return; dy = Math.max(0, e.clientY - y0); box.style.transform = `translateY(${dy}px)`; };
  const up = () => {
    if (y0 === null) return;
    const v = dy / Math.max(1, performance.now() - t0);
    y0 = null; box.style.transition = ""; box.style.transform = "";
    if (dy > box.offsetHeight * 0.25 || v > 0.5) close();
  };
  for (const h of [grab, head]) h.addEventListener("pointerdown", down);
  box.addEventListener("pointermove", move);
  box.addEventListener("pointerup", up);
  box.addEventListener("pointercancel", up);
  veil.onclick = () => close();

  // ---------- пачка (Mi 2026-12-17): много файлов → сводка → загрузка → очередь → «На проверку» ----------
  /** Файлы выбраны: считаем хэши, спрашиваем сервер, что с каждым будет, показываем сводку до загрузки. */
  async function pickMany(files) {
    stopPoll();
    rec = null;
    scroll.innerHTML = "";
    const g = section("");
    const st = row(g, { text: "Проверяю файлы…" });
    const bar = progressBar(g);
    note("Одинаковые файлы и те, что уже были у вас, не загружаются второй раз.");
    const metas = [];
    for (let i = 0; i < files.length && open === root; i++) {
      const f = files[i];
      st.querySelector(".rc-name").textContent = `Проверяю файлы… ${i + 1} из ${files.length}`;
      bar((i + 1) / files.length);
      metas.push({ name: f.name, bytes: f.size, sha: isAudioFile(f) ? await fileSha(f) : null, folder: fileFolder(f) });
    }
    if (open !== root) return;
    // Не звук (картинка, документ, выбранные вместе с записями) сервер посчитает и пропустит.
    metas.forEach((m, i) => { if (!isAudioFile(files[i])) m.skip = true; });
    try {
      const parts = [];
      for (let i = 0; i < metas.length; i += 200) parts.push(metas.slice(i, i + 200));
      if (parts.length > 1) { toast("За один раз — до 200 файлов. Возьму первые 200."); }
      const fs = files.slice(0, 200), ms = parts[0];
      const r = await api("/quran/recs/check", { method: "POST", body: JSON.stringify({ files: ms }) });
      showCheck(fs, ms, r);
    } catch (e) { toast(e.message); showPick(); }
  }

  /** Сводка до загрузки (Mi 2026-12-17: «загружено 100 файлов, 2 из них повтора, в итоге 98»). */
  function showCheck(files, metas, r) {
    scroll.innerHTML = "";
    const g = section("Сводка");
    for (const [label, n, hint] of checkRows(r.counts)) {
      const b = row(g, { text: label, cls: "or-stat" });
      b.append(el("span", "or-statn", String(n)));
      if (hint) b.querySelector(".rc-name").append(el("span", "or-stath", ` · ${hint}`));
    }
    // Что убрано и почему: список под сводкой, сложен.
    const off = r.items.filter((x) => x.kind !== "upload");
    if (off.length) {
      const d = el("details", "or-details");
      d.append(el("summary", "", "Какие файлы"));
      for (const x of off) {
        const why = x.kind === "same" ? `как «${metas[x.of].name}»` : x.kind === "had" ? `уже есть${x.label ? `: ${x.label}` : ""}` : x.kind === "ready" ? `готово: ${x.label}` : "не звук";
        const line = el("div", "or-dline");
        line.append(el("span", "or-dname", metas[x.i].name), el("span", "or-dwhy", why));
        d.append(line);
      }
      scroll.append(d);
    }
    const n = r.counts.upload + r.counts.ready;
    if (!n) {
      note("Загружать нечего: все эти файлы уже есть.", "or-strong");
      const back = el("button", "or-plain", "Назад");
      back.type = "button";
      back.onclick = showPick;
      scroll.append(back);
      return;
    }
    const go = el("button", "or-done", `Загрузить ${n} ${plural(n, "запись", "записи", "записей")} в очередь`);
    go.type = "button";
    go.onclick = async () => {
      haptic();
      go.disabled = true;
      try {
        const b = await api("/quran/recs/batch", { method: "POST", body: JSON.stringify({ files: metas, name: readerName }) });
        await uploadBatch(b.items.filter((x) => x.uploadUrl).map((x) => ({ ...x, file: files[x.i] })));
      } catch (e) { toast(e.message); go.disabled = false; }
    };
    scroll.append(go);
    const cancel = el("button", "or-plain", "Отмена");
    cancel.type = "button";
    cancel.onclick = showPick;
    scroll.append(cancel);
  }

  /** Файлы по одному прямо в хранилище; каждый загруженный сразу встаёт в очередь разбора. */
  async function uploadBatch(todo) {
    busyBatch = true;
    stopPoll();
    const failed = [], refused = [];
    let doneBytes = 0;
    const total = todo.reduce((s, x) => s + x.file.size, 0) || 1;
    scroll.innerHTML = "";
    const g = section("");
    const st = row(g, { text: "Загружаю…" });
    const bar = progressBar(g);
    note("Не закрывайте приложение, пока идёт загрузка. Разбор пойдёт сам, по одной записи.");
    for (let i = 0; i < todo.length && open === root; i++) {
      const x = todo[i];
      st.querySelector(".rc-name").textContent = `Загружаю ${i + 1} из ${todo.length}`;
      try {
        await putFile(x.uploadUrl, x.file, (p) => bar((doneBytes + p * x.file.size) / total));
        await api(`/quran/rec/${x.id}/start`, { method: "POST" });
      } catch (e) { (e.code === "marked" ? refused : failed).push(x); }
      doneBytes += x.file.size;
      bar(doneBytes / total);
    }
    busyBatch = false;
    if (open !== root) return;
    // Файл с метками запрещённого медиа сервер не берёт: повторять загрузку нечего, называем файлы.
    if (refused.length) {
      scroll.innerHTML = "";
      note(`Не приняты: ${refused.length} ${plural(refused.length, "файл", "файла", "файлов")}. Причина: метки медиа запрещённой организации.`, "or-strong");
      note(refused.map((x) => x.file.name).join(", "));
      const rg = section("");
      if (failed.length) row(rg, { text: `Загрузить ещё раз остальные (${failed.length})`, onClick: () => uploadBatch(failed) });
      row(rg, { text: "К пачке", chev: true, onClick: showBatch });
      return;
    }
    if (failed.length) {
      scroll.innerHTML = "";
      note(`Не загрузились: ${failed.length} ${plural(failed.length, "файл", "файла", "файлов")}.`, "or-strong");
      const fg = section("");
      row(fg, { text: "Загрузить их ещё раз", onClick: () => uploadBatch(failed) });
      row(fg, { text: "К пачке", chev: true, onClick: showBatch });
      return;
    }
    showBatch();
  }

  /**
   * «На проверку»: сводка после распознавания, «Принять уверенные разом», записи по чтецам (группа подписывается одним
   * нажатием), каждая открывается той же шторкой записи. Пока пачка разбирается, список обновляется сам.
   */
  async function showBatch() {
    stopPoll();
    stopListen();
    rec = null;
    fromBatch = false;
    let data;
    try { data = await api("/quran/recs/review"); } catch (e) { toast(e.message); return showPick(); }
    if (open !== root || rec || busyBatch) return;
    // Не перерисовывать, пока человек пишет имя группы.
    if (scroll.querySelector(".or-namebox input:focus")) { schedule(); return; }
    const y = scroll.scrollTop;
    scroll.innerHTML = "";
    const top = el("button", "or-back");
    top.type = "button";
    top.innerHTML = `${BACK}<span>Мои записи</span>`;
    top.onclick = () => { haptic(); showPick(); };
    scroll.append(top);
    const c = data.counts;
    if (!c.total) {
      note("Всё проверено: записи в «Кто читает».", "or-strong");
      return;
    }
    if (data.batch) {
      const b = data.batch;
      const off = b.same + b.had + b.skipped;
      note(`Последняя пачка: выбрано ${b.picked}${off ? `, убрано ${off} (${[b.same && `повторы ${b.same}`, b.had && `уже были ${b.had}`, b.skipped && `не звук ${b.skipped}`].filter(Boolean).join(", ")})` : ""}, в очередь ${b.picked - off}.`);
    }
    const stats = el("div", "or-stats");
    for (const [label, n, tone] of reviewStats(c)) {
      const t = el("div", `or-tile ${tone}`.trim());
      t.append(el("b", "", String(n)), el("span", "", label));
      stats.append(t);
    }
    scroll.append(stats);
    const left = c.queued + c.uploading + c.working;
    if (left) progressBar(section(""))(1 - left / c.total);
    if (c.confident) {
      const acc = el("button", "or-done or-acceptall", `Принять уверенные (${c.confident})`);
      acc.type = "button";
      acc.onclick = async () => {
        haptic();
        acc.disabled = true;
        try { await api("/quran/recs/accept", { method: "POST", body: JSON.stringify({ confident: true }) }); showBatch(); }
        catch (e) { toast(e.message); acc.disabled = false; }
      };
      scroll.append(acc);
    }
    const bulk = [];
    if (c.dup) bulk.push(["Убрать похожие на повтор", data.items.filter((x) => x.status === "ready" && x.dupOf)]);
    if (c.uploading && !busyBatch) bulk.push(["Убрать незагруженные", data.items.filter((x) => x.status === "uploading")]);
    if (bulk.length) {
      const bg = section("");
      bg.classList.add("or-bulk");
      for (const [text, items] of bulk) {
        row(bg, { text: `${text} (${items.length})`, cls: "or-danger", onClick: async () => {
          try { await api("/quran/recs/remove", { method: "POST", body: JSON.stringify({ ids: items.map((x) => x.id) }) }); showBatch(); } catch (e) { toast(e.message); }
        } });
      }
    }
    for (const grp of groupByName(data.items)) {
      const title = grp.name || grp.nameAr || (grp.file ? `В файле: ${grp.file}` : "Без имени");
      // Имя отдельным куском (bdi): арабское имя не переворачивает «· 2» в начало строки.
      const sec = el("div", "rc-sec");
      sec.append(el("bdi", "", title), ` · ${grp.items.length}`);
      scroll.append(sec);
      const g = el("div", "rc-grp");
      scroll.append(g);
      const sign = row(g, { text: grp.name || grp.nameAr ? "Подписать иначе" : "Подписать всех", cls: "or-link", chev: true });
      sign.onclick = () => { haptic(); nameBox(sign, grp, data.names); };
      for (const x of grp.items) {
        const b = row(g, { text: shortName(x, title), hint: reviewHint(x, (rs) => rangesLabel(rs, surahs)), cls: x.marked || x.dupOf || x.status === "empty" || x.status === "error" ? "or-warnrow" : "" });
        b.prepend(coverThumb(x.cover, "or-thumb or-thumb-s", x.duration));
        b.onclick = () => { haptic(); rec = x; fromBatch = true; show(); scroll.scrollTop = 0; if (isBusy(x)) poll(); };
      }
    }
    scroll.scrollTop = y;
    if (left) schedule();
  }
  /**
   * «Скрытые» (Mi 2026-12-23): записи, убранные из «Кто читает». По чтецам, как «На проверку»; у каждой название, аяты и
   * альбом из самого файла, чтобы проверить, откуда запись. Запись открывается той же шторкой, внизу «Вернуть».
   */
  async function showHidden() {
    stopPoll();
    stopListen();
    rec = null;
    fromBatch = false;
    let data;
    try { data = await api("/quran/recs/hidden"); } catch (e) { toast(e.message); return showPick(); }
    if (open !== root || rec || busyBatch) return;
    scroll.innerHTML = "";
    const top = el("button", "or-back");
    top.type = "button";
    top.innerHTML = `${BACK}<span>Мои записи</span>`;
    top.onclick = () => { haptic(); showPick(); };
    scroll.append(top);
    if (!data.items.length) { note("Скрытых записей нет.", "or-strong"); return; }
    note("Этих записей нет в «Кто читает». Файлы и разбор на месте.");
    // Для проверки важны подписи самого файла (название, исполнитель, альбом), а не то, как запись назвали у нас.
    for (const grp of groupByName(data.items.map((x) => (x.src.artist ? { ...x, name: x.src.artist, nameAr: "" } : x)))) {
      const title = grp.key ? (grp.name || grp.nameAr) : "Без имени";
      const sec = el("div", "rc-sec");
      sec.append(el("bdi", "", title), ` · ${grp.items.length}`);
      scroll.append(sec);
      const g = el("div", "rc-grp");
      scroll.append(g);
      for (const x of grp.items) {
        const b = row(g, { text: "", cls: "or-hid", chev: true });
        // Всё в столбик и целиком: по обрезанному арабскому названию запись не узнать.
        const nm = b.querySelector(".rc-name");
        nm.append(el("bdi", "", x.src.title || shortName(x, title)), el("span", "", reviewHint(x, (rs) => rangesLabel(rs, surahs))));
        if (x.src.album) nm.append(el("bdi", "", x.src.album));
        b.prepend(coverThumb(x.cover, "or-thumb or-thumb-s", x.duration));
        b.onclick = () => { haptic(); rec = data.items.find((r) => r.id === x.id); show(); scroll.scrollTop = 0; if (isBusy(rec)) poll(); };
      }
    }
  }
  /** Пока пачка разбирается, список «На проверку» спрашивает сервер каждые 3 с. */
  function schedule() {
    stopPoll();
    timer = setTimeout(() => { if (open === root && !rec && !busyBatch) showBatch(); }, 3000);
  }

  /** Подписать группу: имена, которые уже есть (свои записи, «Свои чтецы»), одним нажатием, или новое имя. */
  function nameBox(anchor, grp, names) {
    if (anchor.nextElementSibling?.classList.contains("or-namebox")) { anchor.nextElementSibling.remove(); return; }
    const box = el("div", "or-namebox");
    const ids = grp.items.map((x) => x.id);
    const apply = async (name, nameAr) => {
      try { await api("/quran/recs/names", { method: "PUT", body: JSON.stringify({ ids, name, nameAr }) }); showBatch(); } catch (e) { toast(e.message); }
    };
    const chips = el("div", "or-chips");
    for (const n of (names || []).filter((n) => `${n.ru}|${n.ar}`.toLowerCase() !== grp.key).slice(0, 24)) {
      const ch = el("button", "or-chip", n.ru || n.ar);
      ch.type = "button";
      if (!n.ru) ch.dir = "rtl";
      ch.onclick = () => { haptic(); apply(n.ru, n.ar); };
      chips.append(ch);
    }
    if (chips.childElementCount) box.append(chips);
    const line = el("div", "or-nameline");
    const inp = el("input");
    inp.type = "text";
    inp.maxLength = 60;
    inp.dir = "auto";
    inp.placeholder = "Новое имя";
    inp.value = grp.name || grp.nameAr || grp.file || "";
    const ok = el("button", "or-apply", `Всем ${grp.items.length}`);
    ok.type = "button";
    ok.onclick = () => {
      haptic();
      const v = inp.value.trim();
      const ar = /[\u0600-\u06ff]/.test(v);
      apply(ar ? "" : v, ar ? v : "");
    };
    line.append(inp, ok);
    box.append(line);
    anchor.after(box);
  }

  function close() {
    if (open !== root) return;
    open = null;
    stopPoll();
    stopListen();
    if (recorder) { try { recorder.onstop = null; recorder.stop(); recorder.stream?.getTracks().forEach((t) => t.stop()); } catch { /* уже остановлена */ } recorder = null; }
    release();
    root.classList.remove("in");
    document.body.classList.remove("noscroll");
    setTimeout(() => root.remove(), 200);
    onClose?.();
  }
  open = root;
  // Открыта с кнопки ⚙ у записи в «Кто читает» (Mi 2026-12-16: «где тут эта шторка?»): сразу её склейки.
  if (recId) {
    api(`/quran/rec/${recId}`).then((r) => { if (open !== root) return; rec = r; show(); if (isBusy(r)) poll(); })
      .catch((e) => { toast(e.message); showPick(); });
  } else showPick();
}
