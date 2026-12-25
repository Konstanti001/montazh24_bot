// Telegram Mini App: pick a style, upload a video, start a render, follow its status.
import { openVoiceSettings, voiceSummary } from "./voicesettings.js";
import { mountAccordion, sumLine, syncReveals } from "./accordion.js";
import { PALETTES, dubName, openPrefSheet, paletteName, stockName, textOn } from "./prefsheet.js?v=20261224topic";
import { goPage, setPageBack } from "./backstack.js";
import { logoSummary, openLogoSettings } from "./logosettings.js";
import { bindStylePicker, initSubStyle, onSubStyle, openSubSettings, resetSubStyle, subStyle, subStyleName } from "./subsettings.js?v=20261225sign";
import { patchKept, recall, remember, same } from "./quick.js";
import { bindSaveButtons, canShareVideo, saveJobFile, saveToGallery, sendJobToChat } from "./save.js";
import { initTelegramWindow } from "./tgwindow.js";
import { LOGO_EFFECTS, LOGO_TEXT, logoRoulette, nextLogoFont, pickLogoEffect } from "./logofonts.js";
import { authHeader, webLogin, webPass, webReady } from "./webpass.js";
const KEPT = "video-page";
const tg = window.Telegram?.WebApp;
initTelegramWindow(tg);

const $ = (id) => document.getElementById(id);
// В Telegram — initData; в браузере и ярлыке на экране «Домой» — пропуск владельца по ссылке из бота (webpass.js).
const inTelegram = Boolean(tg?.initData);
const state = { presets: [], saved: [], selected: null, brandbook: null, file: null, left: null, tracks: [], musicTouched: false, format: "9:16", ui: {}, me: null, baseStyle: "", cutCustom: false, prefsReady: false };
let acc = null;
const FORMATS = ["9:16", "4:5", "3:4", "1:1", "16:9"];

const STATUS = {
  queued: "⏳ В очереди…", starting: "🚀 Запускаю монтаж…", transcribing: "🎧 Расшифровываю речь…",
  rendering: "🎬 Монтирую…", uploading: "📤 Почти готово, отправляю…", done: "Готово ✅", error: "Ошибка 😔",
};
const ERRORS = {
  no_quota: "Бесплатные ролики закончились (3 ролика на пробу, правки тоже считаются). Скоро здесь появятся тарифы.",
  bad_size: "Файл слишком большой (максимум 1 ГБ).",
  music_too_big: "Трек слишком большой (максимум 50 МБ).",
  music_full: "В подборке уже 30 треков. Уберите ненужный, чтобы загрузить новый.",
  music_missing: "Выбранного трека больше нет в подборке. Выберите другой.",
  not_uploaded: "Трек не загрузился, попробуйте ещё раз.",
  unauthorized: "Откройте приложение из Telegram-бота.",
  source_expired: "Исходное видео хранится 30 дней и уже удалено. Загрузите его заново.",
  blocked: "Доступ к боту закрыт. Если это ошибка, напишите администратору.",
  no_transcript: "У этого ролика нет сохранённой расшифровки. Включите субтитры и соберите его заново.",
  stale: "Текст уже поменялся (новый монтаж или сохранение с другого устройства). Откройте его заново.",
  translate_failed: "Перевод не получился, попробуйте ещё раз через минуту.",
  empty: "Нельзя удалить весь текст ролика.",
  bad_prefs: "Не получилось сохранить голос: проверьте выбор.",
  preview_failed: "Не получилось озвучить пример.",
};

async function api(path, opts = {}) {
  await webReady;
  const res = await fetch(`/api${path}`, {
    ...opts,
    headers: { "Content-Type": "application/json", "X-Telegram-Init-Data": authHeader(), ...(opts.headers || {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(ERRORS[body.error] ? ERRORS[body.error] + (body.detail ? `\n${body.detail}` : "") : body.detail || "Что-то пошло не так");
    err.code = body.error;
    throw err;
  }
  return body;
}

function toast(msg) {
  if (tg?.showAlert) tg.showAlert(msg); else alert(msg);
}

/** A window over the whole app with a spinner: nothing behind it can be pressed until it closes. */
function showBusy(text) {
  $("busyText").textContent = text;
  $("busy").querySelector(".busybox").classList.remove("ok");
  $("busy").classList.remove("hidden");
}
function hideBusy() { $("busy").classList.add("hidden"); }
function busyDone(text, ms = 1400) {
  $("busyText").textContent = text;
  $("busy").querySelector(".busybox").classList.add("ok");
  setTimeout(hideBusy, ms);
}

function clone(o) { return JSON.parse(JSON.stringify(o)); }

// ---------- styles ----------
function cardItems() {
  return [
    ...state.presets.map((p) => ({ key: `p:${p.id}`, title: `${p.emoji} ${p.title}`, desc: p.description, brandbook: p.brandbook })),
    ...state.saved.map((s) => ({ key: `s:${s.id}`, title: `⭐ ${s.name}`, desc: "Мой набор", brandbook: s.brandbook })),
  ];
}
function renderCards() {
  const box = $("presets");
  box.innerHTML = "";
  const items = cardItems();
  if (state.selected === "custom") items.push({ key: "custom", title: "✨ Свой стиль", desc: "Изменён вручную", brandbook: state.brandbook });
  for (const it of items) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "card" + (state.selected === it.key ? " selected" : "");
    const t = document.createElement("div"); t.className = "t"; t.textContent = it.title;
    const d = document.createElement("div"); d.className = "d"; d.textContent = it.desc;
    b.append(t, d);
    b.onclick = () => {
      state.selected = it.key; state.brandbook = clone(it.brandbook);
      if (it.key !== "custom") state.baseStyle = it.key;
      renderCards(); fillTune(); fillEffects(state.brandbook);
    };
    box.append(b);
  }
}

/** Words on screen, camera zoom and music volume live in the style itself. */
function fillTune() {
  const b = state.brandbook;
  if (!b) return;
  $("t_words").value = String(b.subtitles.wordsOnScreen);
  $("onZoom").checked = b.cuts.zoom.mode !== "none";
  if (b.cuts.zoom.mode !== "none") $("t_zoom").value = b.cuts.zoom.mode;
  $("t_mvol").value = b.audio.music.levelLufs;
  $("t_name").value = state.selected?.startsWith("s:") ? b.name : "";
}

function markCustom() {
  if (state.selected !== "custom") { state.selected = "custom"; renderCards(); sums(); }
}

/** Take those three from the page into the style; a change makes the style «свой». */
function tuneFromPage(mark = true) {
  const b = state.brandbook;
  if (!b) return;
  const words = Number($("t_words").value) || b.subtitles.wordsOnScreen;
  const zoom = $("onZoom").checked ? $("t_zoom").value : "none";
  const vol = Number($("t_mvol").value);
  if (words === b.subtitles.wordsOnScreen && zoom === b.cuts.zoom.mode && vol === b.audio.music.levelLufs) return;
  b.subtitles.wordsOnScreen = words; b.cuts.zoom.mode = zoom; b.audio.music.levelLufs = vol;
  if (mark || state.selected !== "custom") markCustom();
}

function bindTune() {
  for (const id of ["t_words", "t_zoom", "onZoom", "t_mvol"]) $(id).addEventListener("change", () => tuneFromPage());
  const toggle = (btn, box) => { $(btn).onclick = () => $(box).classList.toggle("open"); };
  toggle("describeOpen", "describeBox");
  toggle("saveOpen", "saveBox");
  $("saveStyle").onclick = async () => {
    const name = $("t_name").value.trim() || "Мой набор";
    try {
      const r = await api("/brandbooks", { method: "POST", body: JSON.stringify({ brandbook: { ...state.brandbook, name, look: readLook(), extras: readExtras(), speech: readSpeech(), motion: { ...readMotion(), brief: "" }, subtitles: { ...state.brandbook.subtitles, ...readSubs() }, cuts: { ...state.brandbook.cuts, ...readCuts() }, loop: $("loop").checked, audio: { ...state.brandbook.audio, cleanVoice: $("cleanVoice").checked } } }) });
      state.saved.unshift({ id: r.id, name, brandbook: r.brandbook });
      state.selected = `s:${r.id}`; state.baseStyle = state.selected; state.brandbook = r.brandbook;
      renderCards(); sums(); $("saveBox").classList.remove("open"); toast("Набор сохранён");
    } catch (e) { toast(e.message); }
  };
  $("describeBtn").onclick = async () => {
    const text = $("describeText").value.trim();
    if (!text) return;
    $("describeBtn").disabled = true; $("describeBtn").textContent = "Создаю…";
    try {
      const r = await api("/brandbooks/generate", { method: "POST", body: JSON.stringify({ description: text }) });
      state.brandbook = r.brandbook; state.selected = "custom"; renderCards(); fillTune(); fillEffects(state.brandbook);
      $("describeBox").classList.remove("open");
      toast("Стиль готов. Эффекты в шагах ниже уже включены по описанию, любой можно поменять.");
    } catch (e) { toast(e.message); }
    finally { $("describeBtn").disabled = false; $("describeBtn").textContent = "Создать стиль"; }
  };
}

// ---------- upload + render ----------
function putWithProgress(url, file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error(`Загрузка не удалась (${xhr.status})`)));
    xhr.onerror = () => reject(new Error("Нет связи при загрузке"));
    xhr.send(file);
  });
}

/** Each stage has its colour: upload blue, uploaded orange, editing purple (moving), done green, error red. */
function setProgress(frac, text, stage = "upload") {
  $("progress").classList.remove("hidden");
  $("bar").style.setProperty("--bar-p", String(Math.max(0, Math.min(1, frac))));
  $("bar").className = stage === "upload" ? "" : `st-${stage}`;
  $("status").textContent = text;
}

async function go() {
  if (state.left === 0) return toast(ERRORS.no_quota);
  if (!state.file && !state.reuse) return toast("Выберите видео");
  if (!state.brandbook) return toast("Выберите стиль");
  const music = musicChoice();
  if (typeof music === "string") return toast(music);
  $("go").disabled = true;
  $("saveRow").classList.add("hidden");
  hidePlayer();
  savePrefs(false);
  acc.start(); acc.show(0);
  let ok = false;
  state.build = null;
  try {
    let projectId, title = state.reuse?.title;
    const rerender = Boolean(state.reuse && !state.reuse.fresh);
    if (state.reuse) {
      // Re-render from the kept working copy: nothing to upload.
      projectId = state.reuse.projectId;
      setProgress(LINE.upload, "♻️ Беру сохранённое видео, загружать не нужно…", "uploaded");
    } else {
      const name = $("vname").value.trim() || state.file.name.replace(/\.[^.]+$/, "");
      const up = await api("/uploads", { method: "POST", body: JSON.stringify({ size: state.file.size, title: name }) });
      projectId = up.projectId; title = name;
      setProgress(0, "⬆️ Загружаю видео… 0%");
      await putWithProgress(up.uploadUrl, state.file, (f) => f < 1
        ? setProgress(f * LINE.upload, `⬆️ Загружаю видео… ${Math.round(f * 100)}%`)
        : setProgress(LINE.upload, "📦 Видео загружено. Сохраняю и ставлю в очередь…", "uploaded"));
      setProgress(LINE.upload, "📦 Видео загружено. Ставлю в очередь…", "uploaded");
      clearFile();
      $("vname").value = "";
    }
    const body = { titleText: $("titleOn").checked ? $("title").value : "", format: state.format, loop: $("loop").checked, rerender, myMusic: music, cleanVoice: $("cleanVoice").checked,
      look: readLook(), extras: readExtras(),
      speech: readSpeech(), motion: readMotion(), subtitles: readSubs(), cuts: readCuts(), textStyle: subStyle() };
    if (state.selected?.startsWith("p:")) body.presetId = state.selected.slice(2);
    else if (state.selected?.startsWith("s:")) body.brandbookId = state.selected.slice(2);
    else body.brandbook = state.brandbook;
    const { jobId } = await api(`/projects/${projectId}/render`, { method: "POST", body: JSON.stringify(body) });
    setProgress(LINE.queued, STATUS.queued, "uploaded");
    acc.show(1);
    state.build = { jobId, cancelled: false };
    $("vCancel").disabled = false;
    $("vCancel").classList.remove("hidden");
    ok = await poll(jobId);
    if (ok && state.reuse?.fresh) state.reuse.fresh = false; // ролик готов: следующая сборка этого видео — уже пересборка
    if (!ok) {
      // Отменили, чтобы что-то поправить: видео уже на сервере, второй раз его не загружаем.
      $("progress").classList.add("hidden");
      state.reuse = { projectId, title: title || "ролик", fresh: true };
      $("fileLabel").textContent = `🎞 «${state.reuse.title}» уже загружено. Нажмите, чтобы выбрать другое видео`;
      $("vname").closest("label").classList.add("hidden");
      sums();
      toast("Сборка отменена, попытка не списана. Поправьте что нужно и соберите снова: видео загружать не придётся.");
    }
  } catch (e) {
    toast(e.message);
    setProgress(1, `😔 ${e.message}`, "error");
  } finally {
    state.build = null;
    $("vCancel").classList.add("hidden");
    acc.end(ok);
    $("go").disabled = false;
    loadProjects();
    loadMe();
  }
}

/**
 * Доли линии сборки: загрузка видео с телефона, очередь, запуск сборщика, дальше сама сборка. Сборщик присылает, какая
 * доля работы сделана (`progress` 0…1: скачал, распознал речь, подготовил, смонтировал столько-то секунд), и линия идёт по
 * ней, а не стоит на «80%» до конца. Назад линия не ходит.
 */
const LINE = { upload: 0.25, queued: 0.27, starting: 0.3 };

/** Опрашивает сборку до конца. `true`: ролик готов; `false`: сборку отменили (здесь или с другого устройства). */
async function poll(jobId) {
  let line = LINE.queued;
  for (let i = 0; i < 600; i++) {
    const j = await api(`/jobs/${jobId}`);
    if (j.status === "cancelled" || state.build?.cancelled) return false;
    const stage = j.status === "done" ? "done" : j.status === "queued" ? "uploaded" : "work";
    const p = Number(j.progress) > 0 ? Math.min(1, Number(j.progress)) : 0;
    line = j.status === "done" ? 1 : Math.max(line, j.status === "queued" ? LINE.queued : LINE.starting + (0.99 - LINE.starting) * p);
    const pct = p > 0 && j.status !== "done" && j.status !== "queued" ? ` ${Math.round(p * 100)}%` : "";
    setProgress(line, (STATUS[j.status] || j.status) + pct, stage);
    // Text, picture and sound are one stage on the server: the thread walks through them, then stays on the last step.
    if (j.status === "rendering") acc.show(Math.min(Math.max(acc.at + 1, 2), 4));
    else if (j.status === "uploading") acc.show(4);
    else if (j.status === "done") acc.show(0, true);
    if (j.status === "done") {
      $("vCancel").classList.add("hidden");
      state.doneJob = jobId; bindSaveButtons(api, () => state.doneJob, j.file, j.buildSec); $("saveRow").classList.remove("hidden");
      $("status").textContent = "🎉 Готово! Ролик также отправлен вам в чат с ботом.";
      if (j.downloadUrl) showPlayer(j.downloadUrl, j.durationSec);
      return true;
    }
    if (j.status === "error") throw new Error("Монтаж не удался, попытка не списана. Попробуйте ещё раз.");
    await new Promise((r) => setTimeout(r, 3000));
  }
  throw new Error("Сборка идёт слишком долго. Ролик придёт в чат с ботом, когда будет готов.");
}

/** «Отменить сборку»: сервер останавливает сборщик и возвращает попытку. Ролик успел собраться — отмены нет, опрос покажет его. */
async function cancelBuild() {
  const b = state.build, btn = $("vCancel");
  if (!b || btn.disabled) return;
  btn.disabled = true;
  try {
    const r = await api(`/jobs/${b.jobId}/cancel`, { method: "POST" });
    if (r.ok) b.cancelled = true;
  } catch (e) { toast(e.message); btn.disabled = false; }
}

// Общий проигрыватель грузится, только когда есть что играть: главной он не нужен.
const viewer = () => import("./mediaviewer.js?v=20261224post");

/** Готовый ролик играет прямо под линией сборки: тап ставит на паузу, кнопка в углу открывает на весь экран. */
async function showPlayer(url, sec) {
  const box = $("vPlayer");
  try {
    const { mountPlayer } = await viewer();
    const [w, h] = state.format.split(":").map(Number);
    box.style.aspectRatio = `${w} / ${h}`;
    box.classList.remove("hidden");
    mountPlayer(box, { url, sec: Number(sec) || 0 });
    box.scrollIntoView({ block: "nearest", behavior: "smooth" });
  } catch (e) { console.warn("player", e); box.classList.add("hidden"); }
}
function hidePlayer() {
  const box = $("vPlayer");
  box.querySelector("video")?.pause();
  box.classList.add("hidden");
  box.innerHTML = "";
}

// ---------- effects ----------
/** Set the switches from a style, so a preset turns on its effects. */
function fillEffects(b) {
  const l = b.look || {};
  $("face").checked = Boolean(l.face);
  $("onBg").checked = Boolean(l.background && l.background !== "none");
  if ($("onBg").checked) $("background").value = l.background;
  if (l.backgroundColor) $("bgColor").value = l.backgroundColor.toLowerCase();
  $("onColor").checked = Boolean(l.color && l.color !== "none");
  if ($("onColor").checked) $("lookColor").value = l.color;
  $("autoLight").checked = Boolean(l.autoLight);
  $("onTrans").checked = Boolean(l.transitions && l.transitions !== "none");
  if ($("onTrans").checked) $("transitions").value = l.transitions;
  $("cleanVoice").checked = Boolean(b.audio?.cleanVoice);
  $("emoji").checked = Boolean(b.extras?.emoji);
  $("sfx").checked = Boolean(b.extras?.sfx);
  $("broll").checked = Boolean(b.extras?.broll);
  $("loop").checked = Boolean(b.loop);
  $("subsOn").checked = b.subtitles?.enabled !== false;
  syncSubFromStyle();
  state.cutCustom = false;
  fillCuts(b.cuts || {});
  const m = b.motion || {};
  $("motion").checked = Boolean(m.enabled);
  $("mDensity").value = m.density || "mid";
  $("mBrief").value = m.brief || "";
  $("translate").checked = Boolean(b.speech?.translate);
  $("speechLang").value = b.speech?.language || "ru";
  $("translateTo").value = b.speech?.translateTo || "auto";
  $("dub").checked = Boolean(b.speech?.voice && b.speech.voice !== "none");
  syncOpts();
}

/** Subtitles: on/off; where they sit comes from «Настройки → Шрифты и субтитры» (the same in every branch). */
function readSubs() {
  const y = subStyle()?.positionY ?? state.brandbook?.subtitles?.positionY;
  return { enabled: $("subsOn").checked, ...(typeof y === "number" ? { positionY: y } : {}) };
}

function syncSubFromStyle() {
  if (!subStyle()) return;
  $("subName").textContent = subStyleName();
  $("setFontsName").textContent = subStyleName();
}

function openSubs(tab) {
  const trLang = () => {
    const to = $("translateTo").value, from = $("speechLang").value;
    return to !== "auto" ? to : from === "ru" ? "ar" : "ru";
  };
  // The title of the video is a layer in the editor: shown there and typed there (the pencil in «Слои»).
  const title = $("titleOn").checked ? $("title").value.trim() : "";
  openSubSettings({
    tab, translationLang: trLang, sample: title ? { title } : undefined,
    onTitle: (t) => { $("title").value = t; $("titleOn").checked = Boolean(t.trim()); $("title").dispatchEvent(new Event("input", { bubbles: true })); $("titleOn").dispatchEvent(new Event("change", { bubbles: true })); },
  });
}

/** Ready levels of pause cutting: shortest pause that is cut and silence kept next to the words. */
const CUT_LEVELS = { soft: { minPauseMs: 1000, keepPaddingMs: 200 }, mid: { minPauseMs: 500, keepPaddingMs: 100 }, hard: { minPauseMs: 250, keepPaddingMs: 50 } };

function fillCuts(c) {
  $("cutOn").checked = c.removePauses !== false;
  $("cutMethod").value = c.method || "words";
  $("cutMin").value = ((c.minPauseMs ?? 400) / 1000).toFixed(2);
  $("cutPad").value = ((c.keepPaddingMs ?? 80) / 1000).toFixed(2);
  $("cutDb").value = c.silenceThresholdDb ?? -35;
  syncCutLevel();
}

function readCuts() {
  const ms = (id, lo, hi, def) => { const v = Math.round(Number($(id).value) * 1000); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def; };
  return { removePauses: $("cutOn").checked, method: $("cutMethod").value, minPauseMs: ms("cutMin", 150, 3000, 400),
    keepPaddingMs: ms("cutPad", 0, 500, 80), silenceThresholdDb: Number($("cutDb").value) };
}

/** The level list shows the ready level that matches the numbers, or «Своё» (also when the user asked for the numbers). */
function syncCutLevel() {
  const c = readCuts();
  const hit = c.method === "words" && Object.entries(CUT_LEVELS).find(([, l]) => l.minPauseMs === c.minPauseMs && l.keepPaddingMs === c.keepPaddingMs);
  $("cutLevel").value = hit && !state.cutCustom ? hit[0] : "custom";
  $("cutDbBox").classList.toggle("hidden", $("cutMethod").value !== "volume");
  syncReveals($("vCreate"));
}

function readLook() {
  return {
    face: $("face").checked,
    background: $("onBg").checked ? $("background").value : "none",
    backgroundColor: $("bgColor").value.toUpperCase(),
    color: $("onColor").checked ? $("lookColor").value : "none",
    autoLight: $("autoLight").checked,
    transitions: $("onTrans").checked ? $("transitions").value : "none",
  };
}

/** Colours of motion graphics come from «Настройки → Моушн-дизайн»; a rebuilt video keeps its own until they are changed there. */
function motionPalette() {
  return state.ui.motionPalette || state.brandbook?.motion?.palette || PALETTES[0].p;
}
function readMotion() {
  const p = motionPalette();
  const background = p.background.toUpperCase();
  return {
    enabled: $("motion").checked, density: $("mDensity").value, brief: $("mBrief").value.trim().slice(0, 2000),
    palette: { primary: p.primary.toUpperCase(), accent: p.accent.toUpperCase(), background, text: textOn(background) },
  };
}

/** Speech language matters even without translation: Arabic speech needs "ar" or "auto" to be recognised. */
function readSpeech() {
  return { language: $("speechLang").value, translate: $("translate").checked, translateTo: $("translateTo").value,
    voice: $("dub").checked && state.me?.voices ? state.ui.dubVoice || "onyx" : "none" };
}
const stockSource = () => state.ui.stockSource || "pixabay";
const readExtras = () => ({ emoji: $("emoji").checked, sfx: $("sfx").checked, broll: $("broll").checked, brollSource: stockSource() });

/** A switch that is on shows its settings; off folds them. The folded steps say what is chosen. */
function syncOpts() {
  syncReveals($("vCreate"));
  $("bgColorBox").classList.toggle("hidden", $("background").value !== "color");
  sums();
}

// ---------- the steps: summaries, «Что будет сделано», the thread while the reel is made ----------
const BUILD = {
  file: { run: "Загружаю видео…", fin: "Видео загружено" },
  text: { run: "Распознаю речь, ставлю субтитры…", fin: "Текст готов" },
  pic: { run: "Свет, цвет, эффекты…", fin: "Картинка готова" },
  sound: { run: "Свожу звук…", fin: "Звук готов" },
  reel: { run: "Собираю ролик…", fin: "Готово" },
};
const on = (id) => $(id).checked;
function sums() {
  if (!acc || acc.building) return;
  const text = [on("subsOn") && "субтитры", on("translate") && (on("dub") && state.me?.voices ? "перевод с озвучкой" : "перевод"), on("titleOn") && $("title").value.trim() && "заголовок", on("emoji") && "эмодзи"];
  const pic = [on("face") && "лицо", on("autoLight") && "свет", on("onColor") && "цвет", on("onBg") && "фон", on("onZoom") && "наезды", on("onTrans") && "переходы",
    on("broll") && !$("brollFx").classList.contains("hidden") && "вставки", on("motion") && "моушн"];
  const sound = [on("cutOn") && "без пауз", on("cleanVoice") && "чистый голос", on("useMusic") && $("myTrack").value && "музыка", on("sfx") && "звуки"];
  const card = $("presets").querySelector(".card.selected .t");
  $("sumFile").textContent = state.reuse ? (state.reuse.fresh ? `«${state.reuse.title}» загружено` : `Пересборка «${state.reuse.title}»`) : state.file ? state.file.name : "Файл не выбран";
  $("sumStyle").textContent = card ? card.textContent.replace(/^\S+\s/, "") : "…";
  $("sumText").textContent = sumLine(text, "Без текста");
  $("sumPic").textContent = sumLine(pic, "Как снято");
  $("sumSound").textContent = sumLine(sound, "Как записано");
  $("sumReel").textContent = sumLine([state.format, on("loop") && "по кругу", state.logo?.has && state.logo.enabled && "логотип"]);
  const all = [...text, ...pic, ...sound, on("loop") && "повтор по кругу"].filter(Boolean);
  $("vSummary").replaceChildren(...(all.length ? all : ["только склейка"]).map((t) => { const s = document.createElement("span"); s.textContent = t; return s; }));
  $("motionName").textContent = paletteName(state.ui.motionPalette || (state.reuse ? state.brandbook?.motion?.palette : null));
  $("dubName").textContent = `${dubName(state.ui.dubVoice)} · меняется в «Настройки → Голос перевода видео»`;
}

// ---------- the page remembers the choice (users.ui_prefs), like «Коран → Reels» ----------
const PREF_CHECKS = ["subsOn", "translate", "dub", "emoji", "face", "autoLight", "onColor", "onBg", "onZoom", "onTrans", "broll", "motion", "cutOn", "cleanVoice", "useMusic", "sfx", "loop"];
const PREF_VALUES = ["speechLang", "translateTo", "t_words", "lookColor", "background", "bgColor", "t_zoom", "transitions", "mDensity", "cutMin", "cutPad", "cutMethod", "cutDb", "t_mvol", "myTrack"];
function collectPrefs() {
  const p = { style: state.baseStyle || "", format: state.format, cutCustom: Boolean(state.cutCustom) };
  for (const id of PREF_CHECKS) p[id] = $(id).checked;
  for (const id of PREF_VALUES) p[id] = $(id).value;
  return p;
}
/** Put the saved choice back: the style first (it sets its effects), then every control the user changed. */
function applyPrefs() {
  const p = state.ui.video;
  if (!p || !state.presets.length) return;
  const base = cardItems().find((it) => it.key === p.style);
  if (base) { state.selected = base.key; state.baseStyle = base.key; state.brandbook = clone(base.brandbook); renderCards(); fillTune(); fillEffects(state.brandbook); }
  for (const id of PREF_CHECKS) if (typeof p[id] === "boolean") $(id).checked = p[id];
  for (const id of PREF_VALUES) if (typeof p[id] === "string" && p[id] !== "" && id !== "myTrack") $(id).value = p[id];
  if (typeof p.useMusic === "boolean") state.musicTouched = true;
  if (typeof p.myTrack === "string" && trackById(p.myTrack)) renderTracks(p.myTrack);
  state.cutCustom = Boolean(p.cutCustom);
  syncCutLevel();
  if (typeof p.format === "string") pickFormat(p.format);
  tuneFromPage(false);
  syncOpts();
}
let saveTimer = null;
function savePrefsSoon() { clearTimeout(saveTimer); saveTimer = setTimeout(() => savePrefs(false), 1200); }
function savePrefs(leaving) {
  clearTimeout(saveTimer);
  // A rebuild shows the settings of that video: they are not the user's usual choice.
  if (!state.prefsReady || (state.reuse && !state.reuse.fresh) || nav.view !== "vCreate") return;
  const video = collectPrefs();
  const body = JSON.stringify({ video });
  if (body === state.savedPrefs) return;
  state.savedPrefs = body; state.ui.video = video;
  patchKept(KEPT, (d) => ({ ...d, ui: { ...d.ui, video } }));
  fetch("/api/ui-prefs", { method: "PUT", body, keepalive: leaving, headers: { "Content-Type": "application/json", "X-Telegram-Init-Data": authHeader() } })
    .catch(() => { state.savedPrefs = null; });
}
/** Settings kept in «⚙ Настройки»: stock source, voice of the translation, colours of motion graphics. */
async function saveUi(patch) {
  const r = await api("/ui-prefs", { method: "PUT", body: JSON.stringify(patch) });
  state.ui = { ...r, video: state.ui.video };
  patchKept(KEPT, (d) => ({ ...d, ui: state.ui }));
  return state.ui;
}
function showUiNames() {
  $("setStockName").textContent = state.me?.stockSources?.pixabay && state.me?.stockSources?.pexels ? stockName(state.ui.stockSource) : state.me?.broll ? "Подключён один сток" : "Не подключены";
  $("setDubName").textContent = dubName(state.ui.dubVoice);
  $("setMotionName").textContent = `Цвета графики: ${paletteName(state.ui.motionPalette).toLowerCase()}`;
  sums();
}
function openPref(kind) {
  openPrefSheet(kind, { prefs: state.ui, save: saveUi, stockSources: state.me?.stockSources, toast, onChange: showUiNames, onClose: () => { showUiNames(); syncBack(); } });
}

function bindEffects() {
  for (const id of [...PREF_CHECKS, "titleOn"]) $(id).addEventListener("change", syncOpts);
  for (const id of ["background", "lookColor", "transitions", "translateTo", "speechLang", "mDensity", "myTrack"]) $(id).addEventListener("change", syncOpts);
  $("title").addEventListener("input", sums);
  $("subLink").onclick = () => openSubs("fonts");
  $("subGear").onclick = () => showView("vLibrary");
  $("setFonts").onclick = () => openSubs("fonts");
  $("setVoice").onclick = openVoice;
  $("setLogo").onclick = openLogo;
  $("setQr").onclick = openQr;
  $("setPublish").onclick = () => goPage("/app/publish/");
  $("setReset").onclick = resetSettings;
  $("logoLink").onclick = openLogo;
  $("setMotion").onclick = () => openPref("motion");
  $("motionLink").onclick = () => openPref("motion");
  $("setStock").onclick = () => openPref("stock");
  $("setDub").onclick = () => (state.me?.voices ? openPref("dub") : toast("Озвучка перевода пока не подключена."));
  $("cutLevel").onchange = () => {
    const l = CUT_LEVELS[$("cutLevel").value];
    state.cutCustom = !l;
    if (l) { $("cutMin").value = (l.minPauseMs / 1000).toFixed(2); $("cutPad").value = (l.keepPaddingMs / 1000).toFixed(2); $("cutMethod").value = "words"; }
    syncCutLevel();
  };
  for (const id of ["cutMin", "cutPad", "cutMethod"]) $(id).addEventListener("change", syncCutLevel);
  // Every change on the page is remembered for the next time.
  for (const ev of ["change", "click"]) $("vCreate").addEventListener(ev, savePrefsSoon);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") savePrefs(true); });
}

// ---------- my music (collection) ----------
/** null = music off; an object = use it; a string = what is wrong. */
function musicChoice() {
  if (!$("useMusic").checked) return null;
  const trackId = $("myTrack").value;
  if (!trackId) return "Загрузите трек или выключите «Музыка» в шаге «Звук»";
  const startSec = Math.max(0, Number($("mStart").value) || 0);
  const endSec = Math.max(0, Number($("mEnd").value) || 0);
  if (startSec > 1200 || endSec > 1200) return "Отрезок музыки должен быть в первых 20 минутах трека";
  if (endSec && endSec - startSec < 1) return "Конец музыки должен быть хотя бы на секунду позже начала";
  return { trackId, startSec, endSec };
}

const trackById = (id) => state.tracks.find((t) => t.id === id);

/** The list of tracks; `pick` = the track to select (else keep the current one, else the last used). */
function renderTracks(pick) {
  const sel = $("myTrack");
  const keep = pick ?? sel.value;
  sel.innerHTML = "";
  for (const t of state.tracks) {
    const o = document.createElement("option");
    o.value = t.id;
    o.textContent = t.durationSec ? `${t.name} · ${fmtDur(t.durationSec)}` : t.name;
    sel.append(o);
  }
  const has = state.tracks.length > 0;
  sel.closest("label").classList.toggle("hidden", !has);
  $("musicEmpty").classList.toggle("hidden", has);
  $("mDelete").classList.toggle("hidden", !has);
  if (has) sel.value = trackById(keep) ? keep : state.tracks[0].id;
  showTrack();
}

/** Player and the remembered part of the selected track. */
function showTrack(segment) {
  const t = trackById($("myTrack").value);
  $("musicPlayer").classList.toggle("hidden", !t);
  if (!t) { $("musicPlayer").removeAttribute("src"); return; }
  if ($("musicPlayer").dataset.id !== t.id) { $("musicPlayer").src = t.url; $("musicPlayer").dataset.id = t.id; }
  const s = segment ?? t;
  $("mStart").value = s.startSec || 0;
  $("mEnd").value = s.endSec || 0;
}

async function loadTracks() {
  try { const t = await api("/music"); state.tracks = Array.isArray(t) ? t : []; } catch { state.tracks = []; }
  renderTracks(state.ui.video?.myTrack);
  // Music is on by default when the user has tracks (a rebuild sets it from its video instead).
  if (!state.musicTouched && !state.reuse) $("useMusic").checked = state.tracks.length > 0;
  syncOpts();
}

/** Length of an audio file, read by the browser (0 if it can't tell). */
function audioDuration(file) {
  return new Promise((ok) => {
    const a = new Audio(); const url = URL.createObjectURL(file);
    const done = (v) => { URL.revokeObjectURL(url); ok(Number.isFinite(v) ? v : 0); };
    a.preload = "metadata"; a.onloadedmetadata = () => done(a.duration); a.onerror = () => done(0);
    setTimeout(() => done(0), 4000);
    a.src = url;
  });
}

/** A new track goes into the collection right away and becomes the selected one. */
async function uploadTrack(file) {
  showBusy("Загружаю трек… 0%");
  try {
    const [durationSec, start] = await Promise.all([audioDuration(file), api("/music", { method: "POST", body: JSON.stringify({ size: file.size }) })]);
    await putWithProgress(start.uploadUrl, file, (f) => { $("busyText").textContent = `Загружаю трек… ${Math.round(f * 100)}%`; });
    const name = file.name.replace(/\.[^.]+$/, "");
    const t = await api(`/music/${start.id}/done`, { method: "POST", body: JSON.stringify({ name, durationSec }) });
    state.tracks = [t, ...state.tracks.filter((x) => x.id !== t.id)];
    renderTracks(t.id); sums();
    busyDone("✅ Трек сохранён в подборку");
  } catch (e) { hideBusy(); toast(e.message); }
}

const AUDIO_EXT = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|wma|aiff?|amr|3gpp?|mp4)$/i;
function isAudioFile(f) {
  return f.type.startsWith("audio/") || AUDIO_EXT.test(f.name);
}

function bindMusic() {
  // No accept="audio/*" on the input: Telegram on phones and desktop greys out MP3s with it, so the check is here.
  $("music").onclick = () => { $("music").value = ""; };
  $("music").onchange = () => {
    const f = $("music").files[0];
    $("music").value = "";
    if (!f) return;
    if (!isAudioFile(f)) return toast("Это не похоже на музыку. Выберите файл MP3, M4A, WAV, AAC или OGG.");
    if (f.size > 50 * 1048576) return toast(ERRORS.music_too_big);
    uploadTrack(f);
  };
  $("myTrack").onchange = () => showTrack();
  $("useMusic").addEventListener("change", () => { state.musicTouched = true; });
  $("mDelete").onclick = () => removeTrack(trackById($("myTrack").value));
  const at = () => Math.round($("musicPlayer").currentTime * 2) / 2;
  $("mSetStart").onclick = () => { $("mStart").value = at(); };
  $("mSetEnd").onclick = () => { $("mEnd").value = at(); };
}

/** A rebuild shows the music of that video: its track and part, or music off. */
function fillMusic(m) {
  const mine = m?.trackId === "mine";
  const t = mine ? (m.myTrackId ? trackById(m.myTrackId) : state.tracks[0]) : null;
  $("useMusic").checked = Boolean(t);
  if (t) { renderTracks(t.id); showTrack({ startSec: m.startSec, endSec: m.endSec }); }
  syncOpts();
  if (mine && !t) toast("Трека, с которым был собран этот ролик, больше нет в подборке. Выберите другой или оставьте без музыки.");
}

// ---------- data ----------
async function loadMe() {
  // The profile and the open sections show at once from the copy kept on this phone, then the server's answer.
  const kept = recall("me");
  if (kept) showMe(kept);
  try {
    const me = await api("/me");
    remember("me", me);
    if (!kept || !same(me, kept)) showMe(me);
  } catch (e) {
    // Пропуск истёк или не подошёл: в браузере вход по новой ссылке из бота.
    if (e.code === "unauthorized" && !inTelegram) return showWebLogin();
    $("quota").textContent = e.message;
  }
}
function showMe(me) {
  state.me = me;
  if (!inTelegram) renderMe(me);
  state.left = me.quota.unlimited ? Infinity : me.quota.total;
  state.isAdmin = Boolean(me.isAdmin);
  state.textReels = Boolean(me.textReels);
  $("tileVideo").classList.toggle("hidden", !me.videoReels);
  $("tileText").classList.toggle("soon", !me.textReels);
  $("tileText").querySelector(".tsub").textContent = me.textReels ? "Озвучим ваш текст или возьмём готовое аудио · проба" : "Озвучим ваш текст или возьмём готовое аудио · скоро";
  // The voice is the narrator of «Текст или аудио → Reels» and of the tafsir in «Коран → Reels».
  $("setVoice").classList.toggle("soon", !me.textReels && !me.quran);
  state.quran = Boolean(me.quran);
  $("tileQuran").classList.toggle("soon", !me.quran);
  state.factory = Boolean(me.factory);
  $("tileFactory").classList.toggle("hidden", !me.factory);
  $("setQr").classList.toggle("hidden", !me.qr);
  $("setPublishGroup").classList.toggle("hidden", !me.publish);
  $("quranBadge").hidden = !!me.quran; // метку «Проба» владелец попросил убрать; «Скоро» видят те, кому ветка ещё закрыта
  if (!me.textReels && !me.quran) $("setVoiceName").textContent = "Скоро, вместе с «Текст или аудио → Reels»";
  $("brollFx").classList.toggle("hidden", !me.broll);
  // The stock source (Pixabay, Pexels or both) is chosen once in «Настройки → Стоки».
  $("dubBox").classList.toggle("hidden", !me.voices);
  $("setDub").classList.toggle("soon", !me.voices);
  showUiNames();
  $("quota").textContent = me.quota.unlimited ? "Роликов: без ограничений ♾" : `Доступно роликов: ${me.quota.total}`;
  $("go").textContent = state.left === 0 ? "Бесплатные ролики закончились" : "Собрать ролик";
  $("go").classList.toggle("muted-btn", state.left === 0);
}

function fmtDur(sec) {
  if (!(sec > 0)) return "";
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
function fmtBytes(b) {
  if (!(b > 0)) return "";
  return b >= 1048576 ? `${(b / 1048576).toFixed(b >= 100 * 1048576 ? 0 : 1)} МБ` : `${Math.max(1, Math.round(b / 1024))} КБ`;
}
const joinInfo = (...xs) => xs.filter(Boolean).join(" · ");

// ---------- views: Главная, Проекты, Медиатека, a project, the video form ----------
// «Настройки» (vLibrary) не вкладка: открываются шестерёнкой, и «Назад» возвращает туда, откуда пришли.
const TABS = ["vHome", "vProjects"];
const nav = { view: "vHome", tab: "vHome", stack: [] };

function showView(id, { push = true } = {}) {
  if (push && nav.view !== id) nav.stack.push(nav.view);
  nav.view = id;
  for (const v of document.querySelectorAll(".view")) v.classList.toggle("hidden", v.id !== id);
  if (id !== "vCreate") $("vPlayer").querySelector("video")?.pause(); // ушли со страницы: готовый ролик не звучит за экраном
  if (TABS.includes(id)) { nav.tab = id; nav.stack = []; }
  for (const b of document.querySelectorAll("#tabbar button")) b.classList.toggle("on", b.dataset.tab === nav.tab);
  window.scrollTo(0, 0);
  syncBack();
  if (id === "vProjects" || id === "vHome") loadProjects();
  if (id === "vLibrary") renderLibrary();
}

function syncBack() {
  // На главной и других вкладках снизу шага назад нет: Telegram показывает «Закрыть».
  const show = !$("texts").classList.contains("hidden") || !TABS.includes(nav.view);
  setPageBack(show ? onBack : null);
}

/** Telegram's "back" arrow and the "← Назад" buttons: the text editor first, then the previous screen.
 *  Open panels (settings, logo, voice, style editor, viewer) close first by themselves (backstack.js). */
function onBack() {
  if (!$("texts").classList.contains("hidden")) return backFromTexts();
  if (TABS.includes(nav.view)) return;
  showView(nav.stack.pop() || nav.tab, { push: false });
}

/** The video form, opened from a tile (fresh) or from a project (with that video's settings). */
function openCreate(title = "Видео → Reels") {
  $("createTitle").textContent = title;
  loadLogo();
  acc.clear();
  acc.open(acc.steps()[0], true);
  showView("vCreate");
}

function bindViews() {
  for (const b of document.querySelectorAll("#tabbar button")) b.onclick = () => showView(b.dataset.tab);
  for (const b of document.querySelectorAll("[data-back]")) b.onclick = onBack;
  $("allProjects").onclick = () => showView("vProjects");
  for (const t of document.querySelectorAll(".tile")) t.onclick = () => openTile(t.dataset.go);
  bindHome();
  syncBack();
}

function openTile(go) {
  if (go === "video") {
    // After a rebuild the page goes back to the user's usual choice.
    if (state.reuse) { clearFile(); applyPrefs(); }
    return openCreate();
  }
  if (go === "text" && state.textReels) return void (goPage("/app/text/"));
  if (go === "quran" && state.quran) return void (goPage("/app/quran/"));
  if (go === "factory") return void (state.factory && goPage("/app/factory/"));
  toast("Этот сценарий скоро появится. Мы сообщим в боте.");
}

// ---------- Главная: кабинет, логотип, живые плитки (по референсу Firdaws Studio) ----------
const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Кабинет наверху главной. В Telegram — из Telegram; в браузере — из ответа сервера (`me`), пока его нет — «Гость». */
function renderMe(me) {
  const u = tg?.initDataUnsafe?.user || (me?.id ? { id: me.id, first_name: me.firstName } : null);
  const name = u ? [u.first_name, u.last_name].filter(Boolean).join(" ") : "Гость";
  $("meName").textContent = name || "Гость";
  $("meId").textContent = u?.id ? String(u.id) : "—";
  $("meUser").textContent = u?.username ? `@${u.username}` : "";
  const ava = $("ava");
  ava.textContent = (name || "TG").split(/\s+/).map((w) => w[0] || "").join("").slice(0, 2).toUpperCase() || "TG";
  if (u?.photo_url && /^https:\/\//.test(u.photo_url)) {
    const img = new Image();
    img.onload = () => { ava.textContent = ""; ava.style.backgroundImage = `url("${u.photo_url.replace(/"/g, "%22")}")`; };
    img.src = u.photo_url;
  }
  $("me").onclick = () => { $("meCard").classList.toggle("hidden"); tg?.HapticFeedback?.selectionChanged?.(); };
}

/** Логотип: при каждом открытии приложения «рулетка» (шрифты мелькают и садятся на случайный),
 *  по касанию одна смена на случайный шрифт. Каждая смена появляется со случайным эффектом. */
const LOGO_DELAYS = [90, 95, 100, 110, 120, 135, 155, 180, 215, 260, 320, 400];
let logoSpinTimers = [];
let logoFx = "";
let logoFont = "";

function showLogoFont(x, last) {
  const logo = $("logo");
  logo.classList.remove(...LOGO_EFFECTS);
  void logo.offsetWidth; // перезапуск анимации появления
  logoFx = pickLogoEffect(logoFx);
  logoFont = x.f;
  logo.textContent = LOGO_TEXT[x.lang];
  logo.dir = x.lang === "ar" ? "rtl" : "ltr";
  logo.lang = x.lang;
  logo.style.fontFamily = `"${x.f}", "Space Grotesk", sans-serif`;
  logo.style.fontWeight = "400";
  logo.style.fontSize = `${(27 * x.s).toFixed(1)}px`;
  logo.classList.add(logoFx);
  if (last) tg?.HapticFeedback?.impactOccurred?.("light");
  else tg?.HapticFeedback?.selectionChanged?.();
}

async function playLogoIntro() {
  const order = logoRoulette(logoFont, LOGO_DELAYS.length);
  // Списки шрифтов грузятся в стороне (index.html): пока список не пришёл, браузер шрифта не знает и «загрузит» его мигом.
  const lists = [...document.querySelectorAll("link.logofont")].filter((l) => l.media === "print")
    .map((l) => new Promise((r) => { l.addEventListener("load", r, { once: true }); l.addEventListener("error", r, { once: true }); }));
  // Ждём шрифты (только буквы названия, это быстро), но не дольше 1,5 с.
  try {
    await Promise.race([
      Promise.all(lists).then(() => Promise.all(order.map((x) => document.fonts?.load(`27px "${x.f}"`, LOGO_TEXT[x.lang])))),
      new Promise((r) => setTimeout(r, 1500)),
    ]);
  } catch { /* без шрифта покажется запасной */ }
  if (reduceMotion) { showLogoFont(order[order.length - 1], true); return; }
  let t = 0;
  order.forEach((x, i) => {
    t += LOGO_DELAYS[i];
    logoSpinTimers.push(setTimeout(() => showLogoFont(x, i === order.length - 1), t));
  });
}

/** Касание: рулетку не запускаем, просто одна смена шрифта (если рулетка ещё идёт, она останавливается). */
function swapLogoFont() {
  logoSpinTimers.forEach(clearTimeout);
  logoSpinTimers = [];
  showLogoFont(nextLogoFont(logoFont), true);
}

/** Секретный вход в админку: 10 быстрых касаний логотипа (каждое не позже секунды после прошлого). Только для админов. */
const LOGO_TAP_TARGET = 10;
const LOGO_TAP_WINDOW_MS = 1000;
let logoTaps = 0;
let logoTimer = 0;
function onLogoTap() {
  swapLogoFont();
  logoTaps++;
  clearTimeout(logoTimer);
  logoTimer = setTimeout(() => { logoTaps = 0; }, LOGO_TAP_WINDOW_MS);
  if (logoTaps < LOGO_TAP_TARGET) return;
  logoTaps = 0;
  if (!state.isAdmin) return;
  tg?.HapticFeedback?.notificationOccurred?.("success");
  goPage("/admin/");
}

/**
 * Плитка ловит свет под пальцем или мышью, чуть наклоняется и пружинит обратно.
 * Движения пальца копятся и рисуются один раз за кадр (requestAnimationFrame): сначала одно чтение размеров, потом запись.
 * --light-x/--light-y ненаследуемые (@property в styles.css): их запись на body пересчитывает только фон body.
 */
function bindTileLight(tile) {
  const sheen = tile.querySelector(".sheen");
  let last = null, raf = 0;
  const draw = () => {
    raf = 0;
    const e = last; if (!e) return;
    const r = tile.getBoundingClientRect();
    const x = Math.min(Math.max(e.clientX - r.left, 0), r.width);
    const y = Math.min(Math.max(e.clientY - r.top, 0), r.height);
    if (sheen) sheen.style.transform = `translate3d(${x - 115}px, ${y - 115}px, 0)`;
    tile.classList.add("lit");
    if (!reduceMotion) {
      tile.style.setProperty("--ry", `${((x / r.width) - 0.5) * 6}deg`);
      tile.style.setProperty("--rx", `${(0.5 - (y / r.height)) * 8}deg`);
    }
    document.body.style.setProperty("--light-x", `${((e.clientX / innerWidth) * 100).toFixed(1)}%`);
    document.body.style.setProperty("--light-y", `${((e.clientY / innerHeight) * 100).toFixed(1)}%`);
  };
  const move = (e) => {
    last = { clientX: e.clientX, clientY: e.clientY };
    if (!raf) raf = requestAnimationFrame(draw);
  };
  const leave = () => {
    last = null;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    tile.classList.remove("lit");
    tile.style.setProperty("--rx", "0deg");
    tile.style.setProperty("--ry", "0deg");
  };
  tile.addEventListener("pointermove", move);
  tile.addEventListener("pointerdown", move);
  tile.addEventListener("pointerleave", leave);
  tile.addEventListener("pointerup", leave);
  tile.addEventListener("pointercancel", leave);
}

function bindHome() {
  renderMe();
  for (const t of document.querySelectorAll(".tile")) bindTileLight(t);
  $("logo").addEventListener("click", onLogoTap);
  try {
    tg?.setHeaderColor?.("#0f1013");
    tg?.setBackgroundColor?.("#0a0a0c");
    tg?.setBottomBarColor?.("#121316");
  } catch { /* старый Telegram не умеет менять цвета */ }
  setTimeout(playLogoIntro, 600);
}

// ---------- Мои проекты ----------
const KINDS = { video: { emoji: "🎬", title: "Видео" }, text: { emoji: "📝", title: "Текст" }, quran: { emoji: "📖", title: "Коран" } };
state.projects = [];
state.pFilter = "all";

async function loadProjects() {
  try {
    const list = await api("/projects");
    state.projects = Array.isArray(list) ? list : [];
  } catch { return; }
  renderProjects();
}

function renderProjects() {
  const kinds = [...new Set(state.projects.map((p) => p.kind))];
  const f = $("pFilter"); f.innerHTML = "";
  if (kinds.length > 1) {
    for (const k of ["all", ...kinds]) {
      const b = document.createElement("button");
      b.className = "chip" + (state.pFilter === k ? " on" : "");
      b.textContent = k === "all" ? `Все · ${state.projects.length}` : `${KINDS[k]?.emoji ?? "📁"} ${KINDS[k]?.title ?? k}`;
      b.onclick = () => { state.pFilter = k; renderProjects(); };
      f.append(b);
    }
  } else state.pFilter = "all";
  const shown = state.projects.filter((p) => state.pFilter === "all" || p.kind === state.pFilter);
  fillList($("projects"), shown, "Пока нет проектов. Начните с плитки «Видео → Reels» на главной.");
  // Home: only a small «Мои проекты» line, once there is something to open.
  $("allProjects").classList.toggle("hidden", state.projects.length === 0);
  $("projCount").textContent = state.projects.length ? String(state.projects.length) : "";
}

function fillList(ul, list, empty) {
  ul.innerHTML = "";
  if (!list.length) { const li = document.createElement("li"); li.className = "muted"; li.textContent = empty; ul.append(li); return; }
  for (const p of list) ul.append(projectCard(p));
}

const fmtDate = (t) => new Date(t).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const daysLeft = (t) => Math.max(0, Math.ceil((t - Date.now()) / 86400000));
const plural = (n, one, few, many) => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many; };

function statusPill(status) {
  const s = document.createElement("span");
  s.className = "pill " + (status === "done" ? "ok" : status === "error" ? "bad" : status === "draft" || status === "cancelled" ? "" : "run");
  s.textContent = status === "done" ? "Готов" : status === "error" ? "Ошибка" : status === "draft" ? "📝 Черновик" : status === "cancelled" ? "Отменён" : (STATUS[status] || "В работе").replace("…", "");
  return s;
}

/** One project in a list: a cover with the length, the name, date, format, versions and status. */
function projectCard(p) {
  const li = document.createElement("li"); li.className = "pcard";
  const k = KINDS[p.kind] || KINDS.video;
  const cover = document.createElement("div"); cover.className = `pcover k-${p.kind}`;
  cover.innerHTML = `<span>${k.emoji}</span>`;
  const dur = fmtDur(p.last.durationSec || p.sourceDuration);
  if (dur) { const i = document.createElement("i"); i.textContent = dur; cover.append(i); }
  const info = document.createElement("div"); info.className = "pinfo";
  const t = document.createElement("div"); t.className = "jt"; t.textContent = `${p.no ? `${p.no} · ` : ""}${p.title || `Ролик от ${fmtDate(p.createdAt)}`}`;
  const m = document.createElement("div"); m.className = "jm";
  m.textContent = joinInfo(fmtDate(p.last.at), p.kind === "video" ? p.last.format : "", p.versions > 1 ? `${p.versions} ${plural(p.versions, "версия", "версии", "версий")}` : "",
    p.last.translateTo ? `перевод ${p.last.translateTo.toUpperCase()}` : "");
  const pills = document.createElement("div"); pills.className = "pills";
  pills.append(statusPill(p.last.status));
  if (p.kind === "video" && p.sourceOk && daysLeft(p.keepUntil) <= 5) {
    const w = document.createElement("span"); w.className = "pill warn"; w.textContent = `Исходник ещё ${daysLeft(p.keepUntil)} дн.`; pills.append(w);
  }
  info.append(t, m, pills);
  const arrow = document.createElement("span"); arrow.className = "parrow"; arrow.textContent = "›";
  li.append(cover, info, arrow);
  li.onclick = () => openProject(p.id);
  return li;
}

// ---------- one project ----------
state.project = null;

async function openProject(id) {
  showBusy("Открываю проект…");
  try {
    state.project = await api(`/projects/${id}`);
    renderProject();
    showView("vProject");
    hideBusy();
  } catch (e) { hideBusy(); toast(e.message); }
}

const LANGS = { ru: "русский", ar: "арабский", en: "английский" };

function el(tag, cls, text) { const x = document.createElement(tag); if (cls) x.className = cls; if (text !== undefined) x.textContent = text; return x; }
function btn(text, cls, fn) { const b = el("button", cls, text); b.type = "button"; b.onclick = fn; return b; }

/** What the user put in and what they got: name, source, every version, and what can be done with it. */
function renderProject() {
  const p = state.project;
  const box = $("project"); box.innerHTML = "";
  const k = KINDS[p.kind] || KINDS.video;
  const name = p.title || `Ролик от ${fmtDate(p.createdAt)}`;

  const head = el("div", "phead");
  const cover = el("div", `pcover big k-${p.kind}`); cover.innerHTML = `<span>${k.emoji}</span>`;
  const done = p.versions.find((v) => v.status === "done");
  if (done) { cover.classList.add("play"); cover.onclick = () => openJobFile(done.jobId, "after"); }
  const kv = el("div", "pkv");
  const title = el("div", "ptitle", name);
  const rename = btn("✏️", "link", () => startRename(name));
  const trow = el("div", "trow"); trow.append(title, rename);
  kv.append(trow, el("div", "jm", `${k.title} · создан ${fmtDate(p.createdAt)}`));
  if (p.kind === "video") {
    const before = joinInfo(fmtDur(p.sourceDuration), fmtBytes(p.sourceBytes));
    const after = done ? joinInfo(fmtDur(done.durationSec), fmtBytes(done.outputBytes)) : "";
    if (before) kv.append(el("div", "jm", `Было: ${before}`));
    if (after) kv.append(el("div", "jm", `Стало: ${after}`));
  }
  head.append(cover, kv);
  box.append(head);

  const ren = el("div", "renbox hidden"); ren.id = "renBox";
  const inp = el("input"); inp.type = "text"; inp.id = "renInput"; inp.maxLength = 60;
  ren.append(inp, btn("💾 Сохранить название", "primary", saveRename));
  box.append(ren);

  if (p.kind === "video") {
    const src = el("div", "pblock");
    src.append(el("h4", "", "Исходник"));
    const row = el("div", "vrow");
    if (p.sourceOk) {
      const d = new Date(p.keepUntil).toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
      const info = el("div"); info.append(el("div", "", `Хранится до ${d}`), el("div", "jm", "после этого пересобрать без новой загрузки нельзя"));
      row.append(info);
      if (p.versions[0]) row.append(btn("▶ До", "secondary small", () => openJobFile(p.versions[0].jobId, "before")));
    } else row.append(el("div", "jm", "Исходник уже удалён (хранится 30 дней). Готовые версии остаются."));
    src.append(row);
    box.append(src);
  }

  const vb = el("div", "pblock");
  vb.append(el("h4", "", "Версии"));
  if (!p.versions.length) vb.append(el("div", "jm", "Ещё не собран: сохранён черновик. Добавьте фото и музыку, когда будут готовы, и нажмите «Собрать»."));
  p.versions.forEach((v, i) => {
    const row = el("div", "vrow");
    const info = el("div");
    info.append(el("div", "", `v${p.versions.length - i} · ${fmtDate(v.at)}`));
    const bits = joinInfo(v.style || "", p.kind === "video" ? v.format : (v.mp3 ? "MP3" : "ролик"), v.translateTo ? `перевод: ${LANGS[v.translateTo] || v.translateTo}${v.dubbed ? " с озвучкой" : ""}` : "",
      v.music ? `музыка: ${v.music.name || "трек удалён"}` : "", fmtDur(v.durationSec));
    if (bits) info.append(el("div", "jm", bits));
    row.append(info);
    if (v.status === "done") {
      const bs = el("div", "vbtns");
      bs.append(btn("▶", "primary small", () => openJobFile(v.jobId, "after")), btn("⬇️", "secondary small", () => saveJobFile(api, v.jobId)));
      row.append(bs);
    }
    else row.append(statusPill(v.status));
    vb.append(row);
  });
  box.append(vb);

  const acts = el("div", "pacts");
  const last = p.versions[0];
  if (done) {
    // The newest finished version: saved on the phone, or sent again to the chat (from there into the gallery).
    // On a phone that can share files, «В галерею» (straight into «Фото») comes first; «Скачать» puts it into «Файлы».
    const isVideo = !done.mp3;
    if (isVideo && canShareVideo()) {
      const gal = btn("📲 Сохранить в галерею", "primary", () => saveToGallery(api, done.jobId, gal));
      acts.append(gal);
    }
    const mb = done.outputBytes ? ` · ${fmtBytes(done.outputBytes)}` : "";
    acts.append(btn(isVideo && canShareVideo() ? `⬇️ Скачать в «Файлы»${mb}` : `⬇️ Скачать на телефон${mb}`, isVideo && canShareVideo() ? "secondary" : "primary", () => saveJobFile(api, done.jobId)));
    const send = btn("📩 Прислать в чат с ботом", "secondary", () => sendJobToChat(api, done.jobId, send));
    acts.append(send);
  }
  const job = (v) => ({ id: v.jobId, project_id: p.id, title: name, source_ok: p.sourceOk ? 1 : 0 });
  if (p.kind === "quran") {
    // The project opens on the Quran page with its choice and traces; building there adds a version to it.
    acts.append(btn("✏️ Открыть и изменить", "primary", () => { goPage(`/app/quran/?project=${encodeURIComponent(p.id)}`); }));
    acts.append(btn("📖 Новый проект из Корана", "secondary", () => { goPage("/app/quran/"); }));
  } else if (p.kind === "text") {
    // The page opens the saved draft, or else the newest version's settings.
    const open = () => { goPage(`/app/text/?project=${encodeURIComponent(p.id)}`); };
    if (p.hasDraft) acts.append(btn(last ? "✏️ Продолжить черновик и собрать" : "✏️ Продолжить черновик", "primary", open));
    else if (last) acts.append(btn("🎛 Изменить и собрать заново", "primary", open));
  } else {
    if (last && p.sourceOk) acts.append(btn("🎛 Изменить настройки и собрать заново", "primary", async () => { await startRebuild(job(last)); }));
    if (done) acts.append(btn("📝 Текст и перевод", "secondary", () => openTexts(job(done))));
  }
  acts.append(btn("🗑 Удалить проект", "secondary danger", deleteCurrentProject));
  box.append(acts);
}

async function openJobFile(jobId, which) {
  try {
    const d = await api(`/jobs/${jobId}`);
    const url = which === "before" ? d.sourceUrl : d.downloadUrl;
    if (!url) return toast("Файл уже недоступен");
    // Ролик открывается в общем просмотрщике внутри приложения: закрыл — звук остановился, из Telegram не выбрасывает.
    try {
      const { openViewer } = await viewer();
      openViewer({ list: () => [{ url, type: "video" }], key: (x) => x.url });
    } catch { openOutside(url); }
  } catch (e) { toast(e.message); }
}

function startRename(name) {
  $("renBox").classList.toggle("hidden");
  $("renInput").value = name;
  $("renInput").focus();
}

async function saveRename() {
  const title = $("renInput").value.trim();
  if (!title) return toast("Введите название");
  try {
    const r = await api(`/projects/${state.project.id}`, { method: "PUT", body: JSON.stringify({ title }) });
    state.project.title = r.title;
    renderProject();
    loadProjects();
  } catch (e) { toast(e.message); }
}

async function deleteCurrentProject() {
  const p = state.project;
  const n = p.versions.length;
  if (!(await confirmBox(`Удалить «${p.title || "проект"}»? Исходник, ${n} ${plural(n, "версия", "версии", "версий")} ролика и тексты удалятся насовсем. Ролики, уже отправленные в чат, останутся в чате.`))) return;
  showBusy("Удаляю проект…");
  try {
    await api(`/projects/${p.id}`, { method: "DELETE" });
    state.project = null;
    busyDone("Проект удалён");
    showView("vProjects", { push: false });
  } catch (e) { hideBusy(); toast(e.message); }
}

// ---------- Медиатека ----------
function bindLibrary() {
  $("libFile").onclick = () => { $("libFile").value = ""; };
  $("libFile").onchange = async () => {
    const f = $("libFile").files[0];
    $("libFile").value = "";
    if (!f) return;
    if (!isAudioFile(f)) return toast("Это не похоже на музыку. Выберите файл MP3, M4A, WAV, AAC или OGG.");
    if (f.size > 50 * 1048576) return toast(ERRORS.music_too_big);
    await uploadTrack(f);
    renderLibrary();
  };
}

// «Настройки → Настройка голоса»: the narrator for «Текст или аудио → Reels» and the Quran tafsir, set once (voicesettings.js).
async function voiceCfg() {
  if (!state.voiceCfg) state.voiceCfg = await api("/text-reels/config");
  return state.voiceCfg;
}
function showVoiceName() {
  if (!state.voiceCfg) return;
  const v = voiceSummary(state.voiceCfg, state.voiceCfg.prefs?.saved ? state.voiceCfg.prefs : null);
  $("setVoiceName").textContent = state.voiceCfg.prefs?.saved ? `${v.name} · ${v.info}` : "Не выбран: нажмите, чтобы выбрать голос";
}
async function openVoice() {
  if (!state.textReels && !state.quran) return toast("Голоса появятся вместе с веткой «Текст или аудио → Reels».");
  try {
    await openVoiceSettings({
      api, toast, cfg: await voiceCfg(),
      onSave: (prefs, cfg) => { state.voiceCfg = cfg; showVoiceName(); },
      onClose: syncBack,
    });
  } catch (e) { toast(e.message); }
}

// «Настройки → Логотип»: uploaded once, switched on or off for every new video (logosettings.js).
function showLogoName(info) {
  if (info) state.logo = info;
  for (const e of document.querySelectorAll(".logoName")) e.textContent = logoSummary(state.logo);
  sums();
}
function loadLogo() { api("/logo").then(showLogoName).catch(() => {}); }

/** «Настройки → Сбросить настройки»: the standard look of the text and the standard place of the logo are back. */
async function resetSettings() {
  const yes = await confirmBox("Сбросить все настройки по умолчанию?\n\nТекст: стандартный стиль, места аята, перевода, заголовка и логотипа, плавное появление.\nГолос: Сидор, самая быстрая скорость, темп «Спокойно», пауза 0,25 с.\n\nВаша музыка, логотип, свои голоса и сохранённые стили останутся.");
  if (!yes) return;
  const bt = $("setReset");
  bt.disabled = true;
  try {
    const r = await resetSubStyle();
    showLogoName(r.logo);
    if (r.ui) { state.ui = { ...r.ui, video: state.ui.video }; showUiNames(); }
    state.voiceCfg = null;
    voiceCfg().then(showVoiceName).catch(() => {});
    tg?.HapticFeedback?.notificationOccurred?.("success");
    toast("Готово: настройки по умолчанию возвращены");
  } catch (e) { toast(e.message); }
  bt.disabled = false;
}
function openLogo() {
  openLogoSettings({ api, toast, onChange: showLogoName, onClose: syncBack }).catch((e) => toast(e.message));
}

// «Настройки → QR-код» (Mi 2026-12-21): вид QR-кода в роликах «Коран → Reels» (qrsettings.js, грузится по требованию).
const qrModule = () => import("./qrsettings.js?v=20261224speed");
function showQrName() {
  if (!state.me?.qr) return;
  qrModule().then((m) => { $("setQrName").textContent = m.qrSummary(state.ui?.qr); }).catch(() => {});
}
function openQr() {
  qrModule().then((m) => m.openQrSettings({
    api, toast,
    onChange: (qr) => { state.ui = { ...state.ui, qr }; patchKept(KEPT, (d) => ({ ...d, ui: state.ui })); showQrName(); },
    onClose: syncBack,
  })).catch((e) => toast(e.message));
}

function renderLibrary() {
  loadLogo();
  showQrName();
  showUiNames();
  if (state.textReels || state.quran) voiceCfg().then(showVoiceName).catch(() => {});
  const ul = $("libList"); ul.innerHTML = "";
  $("libCount").textContent = state.tracks.length ? `${state.tracks.length} из 30` : "";
  if (!state.tracks.length) { ul.append(el("li", "set-empty", "Пока пусто. Загрузите трек здесь или отправьте MP3 боту в чат.")); return; }
  for (const t of state.tracks) {
    const li = el("li", "set-track");
    const info = el("div", "pinfo");
    info.append(el("div", "jt", t.name), el("div", "jm", joinInfo(fmtDur(t.durationSec), fmtBytes(t.bytes), t.startSec || t.endSec ? `отрезок ${fmtDur(t.startSec) || "0:00"}–${t.endSec ? fmtDur(t.endSec) : "конец"}` : "")));
    const play = btn("", "set-tb play", () => { const a = $("libPlayer"); a.src = t.url; a.classList.remove("hidden"); a.play().catch(() => {}); });
    const del = btn("", "set-tb del", () => removeTrack(t));
    play.setAttribute("aria-label", "Прослушать"); del.setAttribute("aria-label", "Убрать трек");
    del.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 7h15M9.500 7V4.500h5V7M6.500 7l.9 12.500h9.200L17.500 7M10 10.500v5.500M14 10.500v5.500"/></svg>';
    li.append(info, play, del);
    ul.append(li);
  }
}

async function removeTrack(t) {
  if (!t || !(await confirmBox(`Убрать «${t.name}» из подборки? Ролики, уже собранные с ним, не изменятся, но пересобрать их с этим треком будет нельзя.`))) return;
  showBusy("Убираю трек…");
  try {
    await api(`/music/${t.id}`, { method: "DELETE" });
    state.tracks = state.tracks.filter((x) => x.id !== t.id);
    renderTracks(); renderLibrary();
    busyDone("Трек убран из подборки");
  } catch (e) { hideBusy(); toast(e.message); }
}

/** Re-make a video from its kept source: the settings of that video are loaded so you change only what you want. */
async function startRebuild(j) {
  if (!$("busy").classList.contains("hidden")) return;
  showBusy("Загружаю настройки ролика…");
  try {
    const d = await api(`/jobs/${j.id}/settings`);
    clearFile();
    state.reuse = { projectId: j.project_id, title: j.title || "ролик" };
    if (d.brandbook) {
      state.brandbook = d.brandbook;
      state.selected = "custom";
      renderCards(); fillTune(); fillEffects(d.brandbook);
      pickFormat(d.brandbook.format || "9:16");
      fillMusic(d.brandbook.audio?.music);
      $("title").value = d.brandbook.overlay?.titleCard?.text || "";
      $("titleOn").checked = Boolean($("title").value);
      syncOpts();
    }
    $("fileLabel").textContent = `♻️ Пересобрать «${state.reuse.title}» без загрузки. Нажмите, чтобы выбрать другое видео`;
    $("vname").closest("label").classList.add("hidden");
    openCreate(`♻️ ${state.reuse.title}`);
    sums();
    busyDone("✅ Настройки загружены. Поменяйте что нужно и нажмите «Собрать ролик», видео загружать не нужно.", 2200);
  } catch (e) { hideBusy(); toast(e.message); }
}

// ---------- transcript and translation editor ----------
const tx = { job: null, data: null, dirty: false };

function confirmBox(msg) {
  return new Promise((ok) => (tg?.showConfirm ? tg.showConfirm(msg, (yes) => ok(Boolean(yes))) : ok(confirm(msg))));
}

/** Open the saved text of a video: one card per phrase, the speech on top and its translation below. */
async function openTexts(j, to) {
  if (!$("busy").classList.contains("hidden")) return;
  showBusy("Загружаю текст ролика…");
  try {
    const d = await api(`/projects/${j.project_id}/texts${to ? `?to=${to}` : ""}`);
    tx.job = j;
    showTexts(d);
    $("texts").classList.remove("hidden");
    $("texts").scrollTop = 0;
    document.body.classList.add("noscroll");
    syncBack();
    hideBusy();
  } catch (e) { hideBusy(); toast(e.message); }
}

function showTexts(d) {
  tx.data = d; tx.dirty = false;
  $("txTitle").textContent = `📝 ${tx.job.title || "Текст ролика"}`;
  $("txTo").value = d.to;
  $("txTranslate").textContent = d.translated ? "🌐 Перевести заново из исправленного текста" : "🌐 Сделать перевод";
  const box = $("txLines"); box.innerHTML = "";
  d.lines.forEach((l, k) => {
    const div = document.createElement("div"); div.className = "txline";
    const t = document.createElement("div"); t.className = "jm"; t.textContent = `${k + 1}. ${fmtTime(l.start)}–${fmtTime(l.end)}`;
    const a = document.createElement("textarea"); a.className = "txt"; a.dir = "auto"; a.rows = 2; a.value = l.text;
    div.append(t, a);
    if (d.translated) {
      const b = document.createElement("textarea"); b.className = "trt"; b.dir = "auto"; b.rows = 2; b.value = l.tr ?? ""; b.placeholder = "Перевод";
      div.append(b);
    }
    box.append(div);
  });
  for (const el of box.querySelectorAll("textarea")) el.oninput = () => { tx.dirty = true; };
}

function fmtTime(sec) {
  const s = Math.max(0, sec);
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
}

async function saveTexts() {
  const texts = [...$("txLines").querySelectorAll("textarea.txt")].map((x) => x.value);
  const trs = [...$("txLines").querySelectorAll("textarea.trt")].map((x) => x.value);
  const body = { to: tx.data.to, count: tx.data.lines.length, texts, ...(tx.data.translated ? { tr: trs } : {}) };
  const d = await api(`/projects/${tx.job.project_id}/texts`, { method: "PUT", body: JSON.stringify(body) });
  showTexts(d);
  return d;
}

function closeTexts() {
  $("texts").classList.add("hidden");
  document.body.classList.remove("noscroll");
  tx.job = null; tx.data = null;
  syncBack();
}

/** "Back": leave the editor (asks first when there are unsaved fixes). */
async function backFromTexts() {
  if (!tx.job) return;
  if (tx.dirty && !(await confirmBox("Выйти без сохранения? Исправления пропадут."))) return;
  closeTexts();
}

function bindTexts() {
  $("txBack").onclick = backFromTexts;
  $("txSave").onclick = async () => {
    showBusy("Сохраняю текст…");
    try { await saveTexts(); busyDone("✅ Сохранено. При пересборке ролик возьмёт этот текст."); }
    catch (e) { hideBusy(); toast(e.message); }
  };
  $("txTo").onchange = async () => {
    const to = $("txTo").value;
    showBusy("Загружаю перевод…");
    try {
      if (tx.dirty) await saveTexts();
      showTexts(await api(`/projects/${tx.job.project_id}/texts?to=${to}`));
      hideBusy();
    } catch (e) { hideBusy(); $("txTo").value = tx.data.to; toast(e.message); }
  };
  $("txTranslate").onclick = async () => {
    if (tx.data.translated && !(await confirmBox("Перевести заново из текста? Ваши правки перевода заменятся новым переводом (правки текста сохранятся)."))) return;
    showBusy("🌐 Перевожу исправленный текст…");
    try {
      if (tx.dirty) await saveTexts();
      showTexts(await api(`/projects/${tx.job.project_id}/translate`, { method: "POST", body: JSON.stringify({ to: tx.data.to }) }));
      busyDone("✅ Перевод готов. Проверьте его и поправьте, если нужно.", 1800);
    } catch (e) { hideBusy(); toast(e.message); }
  };
  $("txRebuild").onclick = async () => {
    const j = tx.job;
    if (!j.source_ok) return toast(ERRORS.source_expired);
    showBusy("Сохраняю текст…");
    let d;
    try { d = await saveTexts(); } catch (e) { hideBusy(); return toast(e.message); }
    hideBusy();
    closeTexts();
    await startRebuild(j);
    if (d.translated) {
      // The subtitles show the edited translation: translation on, to the edited language.
      $("translate").checked = true;
      $("translateTo").value = d.to;
      syncOpts();
    }
  };
}

function pickFormat(f) {
  if (!FORMATS.includes(f)) f = "9:16";
  state.format = f;
  for (const b of document.querySelectorAll("#formats button")) b.classList.toggle("selected", b.dataset.f === f);
  sums();
}

// Results open outside the Mini App (in the browser), so a playing video never keeps sounding behind the app.
function openOutside(url) {
  if (tg?.openLink) tg.openLink(url); else window.open(url, "_blank");
}

function clearFile() {
  state.file = null;
  state.reuse = null;
  $("vname").closest("label").classList.remove("hidden");
  $("file").value = "";
  $("fileLabel").textContent = "📁 Выбрать видео";
  sums();
}

/** The style cards and the usual choice on the «Видео» page. */
function showStyles(d) {
  state.presets = d.presets; state.saved = d.saved; state.ui = d.ui;
  state.selected = `p:${state.presets[0].id}`; state.baseStyle = state.selected;
  state.brandbook = clone(state.presets[0].brandbook);
  renderCards(); fillTune(); fillEffects(state.brandbook);
  applyPrefs();
  state.savedPrefs = JSON.stringify({ video: collectPrefs() });
  state.prefsReady = true;
}

/**
 * Вход в браузере и в ярлыке на экране «Домой» (Mi 2026-12-21). Ярлык на iPhone обычно получает вход из Safari
 * (webpass.js, кука), а если нет — ссылку из бота можно вставить прямо сюда.
 */
function showWebLogin() {
  $("tiles").classList.add("hidden");
  $("allProjects").classList.add("hidden");
  $("tabbar").classList.add("hidden");
  $("webLogin").classList.remove("hidden");
  $("meName").textContent = "Гость";
  $("quota").textContent = "Вход по ссылке из бота";
  const enter = async () => {
    const raw = $("webLink").value.trim();
    if (!raw) { $("webLink").focus(); return; }
    $("webEnter").disabled = true;
    if (await webLogin(raw).catch(() => false)) return void location.replace("/app/");
    $("webEnter").disabled = false;
    toast("Ссылка не подошла или устарела. Возьмите новую: в боте /start → «📲 Ярлык на экран «Домой»».");
  };
  $("webEnter").onclick = enter;
  $("webLink").onkeydown = (e) => { if (e.key === "Enter") enter(); };
}

async function init() {
  await webReady;
  if (!inTelegram && !webPass()) { bindHome(); return showWebLogin(); }
  bindSaveButtons(api, () => state.doneJob);
  $("file").onclick = () => { $("file").value = ""; };
  acc = mountAccordion($("vAcc"), { build: BUILD, onClear: sums, haptic: () => tg?.HapticFeedback?.selectionChanged?.() });
  pickFormat("9:16");
  for (const b of document.querySelectorAll("#formats button")) b.onclick = () => pickFormat(b.dataset.f);
  $("file").onchange = () => { state.file = $("file").files[0] || null; if (state.file) { state.reuse = null; $("vname").closest("label").classList.remove("hidden"); } $("fileLabel").textContent = state.file ? `🎞 ${state.file.name} (${(state.file.size / 1048576).toFixed(1)} МБ)` : "📁 Выбрать видео"; sums(); };
  $("go").onclick = go;
  $("vCancel").onclick = cancelBuild;
  bindTune();
  bindMusic();
  bindEffects();
  bindTexts();
  bindViews();
  bindLibrary();
  api("/track", { method: "POST", body: JSON.stringify({ step: "open_app" }) }).catch(() => {});
  // Styles and the usual choice open at once from the copy kept on this phone; the server's answer follows quietly.
  loadMe();
  const fresh = Promise.all([api("/presets"), api("/brandbooks"), api("/ui-prefs").catch(() => ({}))])
    .then(([presets, saved, ui]) => ({ presets, saved, ui: ui && typeof ui === "object" ? ui : {} }));
  const kept = recall(KEPT);
  try {
    showStyles(kept || await fresh);
  } catch (e) { toast(e.message); }
  fresh.then((d) => {
    remember(KEPT, d);
    if (!kept || same(d, kept)) return;
    // Nothing changed on the page yet: it shows the server's answer; otherwise the user's changes stay.
    if (!state.reuse && JSON.stringify({ video: collectPrefs() }) === state.savedPrefs) showStyles(d);
    else { state.saved = d.saved; state.ui = { ...d.ui, video: state.ui.video }; }
    showUiNames();
  }).catch((e) => { if (kept) toast(e.message); });
  showUiNames();
  loadProjects();
  loadTracks();
  initFontPanel();
}

/** «⚙️ Настройки субтитров»: the user's own subtitle look and place, the same in every scenario. */
async function initFontPanel() {
  try {
    await initSubStyle(api);
    onSubStyle(syncSubFromStyle);
    syncSubFromStyle();
    bindStylePicker($("subMy"));
  } catch (e) { $("subName").textContent = `Не загрузились шрифты: ${e.message}`; }
}

init();
