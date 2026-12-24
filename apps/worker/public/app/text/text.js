// «Текст в Reels» (trial page): a text becomes a voiced Reels or an MP3. Separate from the main app on purpose.
import { bindSaveButtons } from "../save.js";
import { DEFAULT_PREFS, fillPrefs, openVoiceSettings, voiceSummary } from "../voicesettings.js";
import { logoSummary, openLogoSettings } from "../logosettings.js";
import { bindStylePicker, initSubStyle, onSubStyle, openSubSettings, subStyle, subStyleName } from "../subsettings.js?v=20261224look";
import { mountAccordion, sumLine, syncReveals } from "../accordion.js";
import { patchKept, recall, remember, same } from "../quick.js";
import { initTelegramWindow } from "../tgwindow.js";
import { authHeader } from "../webpass.js";
import { goPage, setPageBack } from "../backstack.js";
const KEPT = "text-page";
const tg = window.Telegram?.WebApp;
initTelegramWindow(tg);
// Кнопка Telegram «Назад» и «‹» в шапке ведут на главную, не оставляя следа в истории окна
// (иначе на главной вместо крестика «Закрыть» появилась бы «Назад»).
const goHome = () => goPage("/app/");
setPageBack(goHome);
for (const a of document.querySelectorAll('a[href="/app/"]')) a.addEventListener("click", (e) => { e.preventDefault(); goHome(); });

const $ = (id) => document.getElementById(id);
// В Telegram — initData; без Telegram — пропуск владельца по ссылке из бота (../webpass.js).
const initData = authHeader();
const S = {
  cfg: null, mode: "asis", output: "reel", targetSec: 60, vs: { ...DEFAULT_PREFS },
  format: "9:16", projectId: null, media: [], themes: new Set(["nature"]), presets: [], polling: null, tracks: [],
  ui: {}, prefsReady: false, savedPrefs: null,
};
let acc = null;
const STATUS = {
  queued: "⏳ В очереди…", starting: "🚀 Запускаю…", voicing: "🎙 Озвучиваю текст…", transcribing: "🎧 Готовлю…",
  rendering: "🎬 Собираю…", uploading: "📤 Почти готово…", done: "Готово ✅", error: "Ошибка 😔",
};
const ERRORS = {
  not_enabled: "Раздел пока доступен только администратору.",
  no_quota: "Закончились бесплатные ролики.",
  empty: "Вставьте текст.",
  too_long: "Текст слишком длинный.",
  no_ai: "Нет ключа ИИ для сокращения текста.",
  voice_not_ready: "Ваш голос ещё не готов.",
  eleven_closed: "Голоса ElevenLabs пока доступны только администратору. Выберите голос другого сервиса.",
  preview_failed: "Не получилось озвучить пример.",
  bad_prefs: "Не получилось сохранить голос: проверьте выбор.",
  bad_size: "Файл слишком большой (фото до 40 МБ, видео до 400 МБ).",
  too_many_media: "Можно добавить до 40 файлов.",
  unauthorized: "Откройте страницу из Telegram-бота.",
};

async function api(path, opts = {}) {
  const res = await fetch(`/api${path}`, { ...opts, headers: { "Content-Type": "application/json", "X-Telegram-Init-Data": initData, ...(opts.headers || {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(ERRORS[body.error] ? ERRORS[body.error] + (body.detail ? `\n${body.detail}` : "") : body.detail || "Что-то пошло не так");
  return body;
}
function toast(msg) { if (tg?.showAlert) tg.showAlert(msg); else alert(msg); }
function showBusy(text) { $("busyText").textContent = text; $("busy").classList.remove("hidden"); }
function hideBusy() { $("busy").classList.add("hidden"); }
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

/** A group of buttons where one is on. */
function seg(id, onPick) {
  $(id).querySelectorAll("button").forEach((b) => (b.onclick = () => {
    $(id).querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    onPick(b.dataset.v);
  }));
}

// ---------- text ----------
function finalText() {
  return (S.mode === "shorten" ? $("final").value : $("src").value).trim();
}
function estSec(text) {
  const speed = Number(S.vs.speed) || 1;
  const pause = Number(S.vs.pauseSec) || 0;
  let sec = 0;
  for (const s of text.split(/(?<=[.!?…؟])\s+|\n+/).filter((x) => x.trim())) {
    const ar = (s.match(/[؀-ۿ]/g) || []).length;
    sec += ar / 11 + (s.length - ar) / 14 + pause;
  }
  return sec / speed;
}
function fmt(sec) { const s = Math.round(sec); return s >= 60 ? `${Math.floor(s / 60)} мин ${s % 60} с` : `${s} с`; }
function updateEst() {
  const t = finalText();
  // The switch for Arabic inserts shows up only when the text has them.
  $("arabicBox").classList.toggle("hidden", $("lang").value === "ar" || !/[؀-ۿ]/.test(t));
  sums();
  if (!t) { $("est").textContent = ""; return; }
  const sec = estSec(t);
  const over = S.output === "reel" && sec > S.targetSec * 1.15;
  $("est").innerHTML = "";
  $("est").append(`${t.length} знаков · примерно ${fmt(sec)} звучания`);
  if (over) {
    const w = el("div", "warn", `Текст длиннее выбранных ${S.targetSec} с. Можно выбрать «Сократить по заданию» или длину побольше; ролик всё равно соберётся по длине голоса.`);
    $("est").append(w);
  }
}

async function prepare() {
  const text = $("src").value.trim();
  if (!text) return toast(ERRORS.empty);
  showBusy("ИИ готовит текст…");
  try {
    const r = await api("/text-reels/prepare", { method: "POST", body: JSON.stringify({ text, mode: "shorten", task: $("task").value, targetSec: S.targetSec, language: $("lang").value, speed: Number(S.vs.speed) }) });
    $("final").value = r.text;
    $("finalBox").classList.remove("hidden");
    updateEst();
  } catch (e) { toast(e.message); }
  finally { hideBusy(); }
}

// ---------- length ----------
function renderLens() {
  const box = $("lens"); box.innerHTML = "";
  for (const l of S.cfg.reelSeconds) {
    const b = el("button", l.sec === S.targetSec ? "on" : "", `${l.sec} с${l.paid ? " 💎" : ""}`);
    b.type = "button";
    b.onclick = () => { S.targetSec = l.sec; renderLens(); updateEst(); };
    box.append(b);
  }
  sums();
}
function setOutput(v) {
  S.output = v;
  const reel = v === "reel";
  $("lenBox").classList.toggle("hidden", !reel);
  $("mp3Hint").classList.toggle("hidden", reel);
  $("visualSec").classList.toggle("hidden", !reel);
  $("looksSec").classList.toggle("hidden", !reel);
  $("formatBox").classList.toggle("hidden", !reel);
  $("go").textContent = reel ? "Собрать ролик" : "Сделать MP3";
  acc?.mark();
  if (!reel && S.targetSec < 600) S.targetSec = 600;
  if (reel && S.targetSec > 180) S.targetSec = 60;
  renderLens(); updateEst();
}

// ---------- voice ----------
// The voice is set once in «Настройки → Голос» (voicesettings.js). A draft or an earlier version brings its own.
function renderVoiceCard() {
  const v = voiceSummary(S.cfg, S.vs);
  $("voiceName").textContent = v.name;
  $("voiceInfo").textContent = v.info;
  sums();
}
function openVoice() {
  openVoiceSettings({
    api, toast, cfg: S.cfg, prefs: S.vs, language: $("lang").value,
    onSave: (prefs, cfg) => { S.cfg = cfg; S.vs = prefs; renderVoiceCard(); updateEst(); },
  }).catch((e) => toast(e.message));
}
/** Voice settings from a draft or a job, on top of the saved ones. */
function setVoice(x) {
  S.vs = fillPrefs(S.cfg, { ...S.vs, ...x });
  renderVoiceCard();
}

// ---------- pictures ----------
function renderMedia() {
  const box = $("mediaList"); box.innerHTML = "";
  for (const m of S.media) {
    const t = el("div", "thumb");
    if (m.url) {
      const v = m.type === "video" ? el("video") : el("img");
      v.src = m.url; if (m.type === "video") { v.muted = true; v.preload = "metadata"; }
      t.append(v);
    }
    if (m.pct != null && m.pct < 1) t.append(el("div", "pct", `${Math.round(m.pct * 100)}%`));
    const x = el("button", "x", "✕"); x.type = "button";
    x.onclick = async () => {
      if (m.id) await api(`/text-reels/media/${m.id}`, { method: "DELETE" }).catch(() => {});
      S.media = S.media.filter((y) => y !== m); renderMedia();
    };
    t.append(x); box.append(t);
  }
  sums();
}
function putFile(url, file, onProgress) {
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
async function addFiles(files) {
  for (const f of files) {
    const type = f.type.startsWith("video/") || /\.(mp4|mov|m4v|webm)$/i.test(f.name) ? "video" : "image";
    const m = { type, pct: 0, url: URL.createObjectURL(f) };
    S.media.push(m); renderMedia();
    try {
      const r = await api("/text-reels/media", { method: "POST", body: JSON.stringify({ projectId: S.projectId, size: f.size, type, name: f.name }) });
      S.projectId = r.projectId; m.id = r.id;
      await putFile(r.uploadUrl, f, (p) => { m.pct = p; renderMedia(); });
      m.pct = 1; renderMedia();
    } catch (e) {
      S.media = S.media.filter((y) => y !== m); renderMedia(); toast(`${f.name}: ${e.message}`);
    }
  }
  // Pictures are kept on the project at once; the draft makes it show in «Мои проекты».
  if (S.projectId) saveDraft(true);
}

// ---------- music ----------
async function uploadMusic(file) {
  showBusy("Загружаю трек…");
  try {
    // The track joins the user's music collection («Моя музыка»), the newest is used here.
    const { id, uploadUrl } = await api("/music", { method: "POST", body: JSON.stringify({ size: file.size }) });
    await putFile(uploadUrl, file, () => {});
    const r = await api(`/music/${id}/done`, { method: "POST", body: JSON.stringify({ name: file.name.replace(/\.[^.]+$/, "") }) });
    S.tracks.unshift(r); showMusic(r.id);
  } catch (e) { toast(e.message); }
  finally { hideBusy(); }
}
/** The track list from «Моя музыка»; picking a track fills its saved start and end. */
function showMusic(selectId) {
  const sel = $("track"); sel.innerHTML = "";
  for (const t of S.tracks) {
    const o = el("option", null, `${t.name}${t.durationSec ? ` · ${fmt(t.durationSec)}` : ""}`); o.value = t.id; sel.append(o);
  }
  if (selectId && S.tracks.some((t) => t.id === selectId)) sel.value = selectId;
  sel.parentElement.classList.toggle("hidden", !S.tracks.length);
  $("musicName").textContent = S.tracks.length ? "" : "Треков пока нет: без трека ролик будет только с голосом.";
  syncTrack();
}
function syncTrack() {
  const t = S.tracks.find((x) => x.id === $("track").value);
  const p = $("trackPlayer");
  if (!t) { p.classList.add("hidden"); return; }
  $("mStart").value = t.startSec || 0; $("mEnd").value = t.endSec || 0;
  p.src = t.url; p.classList.remove("hidden");
}

// ---------- build ----------
function readSpec() {
  return {
    text: finalText(),
    output: S.output,
    targetSec: S.targetSec,
    language: $("lang").value,
    arabicApart: $("arabicApart").checked,
    voice: S.vs.voice,
    arabicVoice: S.vs.arabicVoice,
    style: S.vs.style,
    speed: Number(S.vs.speed),
    pauseSec: Number(S.vs.pauseSec),
    elevenModel: S.vs.elevenModel || "eleven_v4",
    title: $("name").value.trim(),
    visuals: {
      own: $("ownMedia").checked, stock: $("stock").checked, source: S.ui.stockSource || "pixabay", themes: [...S.themes], query: $("query").value.trim(), noPeople: $("noPeople").checked,
      motion: $("motion").value, transition: $("transition").value, shotSec: Number($("shot").value), shuffle: $("shuffle").checked,
    },
  };
}
// ---------- draft ----------
/** Every field of the page, by id. Pictures are already on the project, so they are not part of the draft. */
const DRAFT_VALUES = ["lang", "src", "final", "task", "query", "motion", "transition", "shot",
  "preset", "color", "titleText", "track", "mStart", "mEnd", "mVol", "name"];
const DRAFT_CHECKS = ["arabicApart", "ownMedia", "stock", "noPeople", "shuffle", "subsOn", "motionOn", "emojiOn", "musicOn", "fineOn", "titleOn"];

function readForm() {
  const f = { v: 2, mode: S.mode, output: S.output, targetSec: S.targetSec, voice: S.vs.voice, vs: S.vs, format: S.format, themes: [...S.themes], values: {}, checks: {} };
  for (const id of DRAFT_VALUES) f.values[id] = $(id).value;
  for (const id of DRAFT_CHECKS) f.checks[id] = $(id).checked;
  return f;
}

function applyForm(f) {
  for (const id of DRAFT_VALUES) if (typeof f.values?.[id] === "string" && $(id)) $(id).value = f.values[id];
  for (const id of DRAFT_CHECKS) if (typeof f.checks?.[id] === "boolean") $(id).checked = f.checks[id];
  if (typeof f.checks?.titleOn !== "boolean") $("titleOn").checked = Boolean($("titleText").value); // drafts made before the switch
  S.mode = f.mode === "shorten" ? "shorten" : "asis";
  $("modeSeg").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === S.mode));
  const out = f.output === "mp3" ? "mp3" : "reel";
  $("outSeg").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === out));
  if (Number(f.targetSec) > 0) S.targetSec = Number(f.targetSec);
  setOutput(out);
  // v2 drafts keep the voice settings together; v1 kept them as page fields.
  const old = f.values || {};
  const ar = typeof old.arVoice === "string" && old.arVoice ? { provider: old.arVoice.split(":")[0], id: old.arVoice.split(":").slice(1).join(":") } : undefined;
  const legacy = f.vs ? {} : {
    ...(old.style ? { style: old.style } : {}), ...(old.speed ? { speed: Number(old.speed) } : {}), ...(old.pause ? { pauseSec: Number(old.pause) } : {}),
    ...(old.elevenModel ? { elevenModel: old.elevenModel } : {}), ...(ar ? { arabicVoice: ar } : {}),
  };
  const voice = f.voice?.provider && f.voice?.id ? { voice: { provider: f.voice.provider, id: f.voice.id } } : {};
  setVoice({ ...legacy, ...(f.vs || {}), ...voice });
  if (Array.isArray(f.themes)) S.themes = new Set(f.themes);
  pickFormat(f.format || "9:16");
  const track = f.values?.track;
  if (track) { showMusic(track); $("mStart").value = f.values.mStart ?? 0; $("mEnd").value = f.values.mEnd ?? 0; }
  syncMode(); renderThemes(); syncOpts(); syncLabels(); updateEst();
}

async function saveDraft(quiet = false) {
  if (S.media.some((m) => m.pct != null && m.pct < 1)) { if (!quiet) toast("Дождитесь загрузки фото и видео."); return false; }
  try {
    const r = await api("/text-reels/draft", { method: "PUT", body: JSON.stringify({ projectId: S.projectId, title: $("name").value.trim(), form: readForm() }) });
    S.projectId = r.projectId;
    $("draftNote").textContent = `Черновик сохранён ${new Date(r.savedAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}. Он в «Мои проекты», можно вернуться и собрать позже.`;
    if (!quiet) toast("Черновик сохранён. Найдёте его в «Мои проекты».");
    return true;
  } catch (e) { if (!quiet) toast(e.message); return false; }
}

/** Opened from «Мои проекты»: the saved draft, or else the newest version's settings, and the pictures. */
async function loadProject(id) {
  showBusy("Открываю проект…");
  try {
    const p = await api(`/text-reels/projects/${encodeURIComponent(id)}`);
    S.projectId = p.id;
    if (p.draft) {
      applyForm(p.draft);
      if (p.title && !$("name").value) $("name").value = p.title;
      S.media = (await api(`/text-reels/projects/${p.id}/media`)).map((m) => ({ ...m, pct: 1 }));
      renderMedia();
      $("draftNote").textContent = p.draftAt ? `Открыт черновик от ${new Date(p.draftAt).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" })}.` : "";
    } else if (p.lastJobId) {
      hideBusy();
      return loadJob(p.lastJobId);
    }
  } catch (e) { toast(e.message); }
  finally { hideBusy(); }
}

async function go() {
  const spec = readSpec();
  if (!spec.text) return toast(S.mode === "shorten" ? "Сначала нажмите «Подготовить текст»." : ERRORS.empty);
  if (!spec.voice) { toast("Выберите голос."); return openVoice(); }
  if (S.media.some((m) => m.pct != null && m.pct < 1)) return toast("Дождитесь загрузки фото и видео.");
  if (S.output === "reel" && !(spec.visuals.own && S.media.length) && !spec.visuals.stock) {
    if (!confirm("Нет ни своих фото и видео, ни стоков. Собрать на однотонном фоне?")) return;
  }
  $("go").disabled = true;
  try {
    const r = await api("/text-reels/render", { method: "POST", body: JSON.stringify({
      projectId: S.projectId, title: spec.title, spec, presetId: $("preset").value, format: S.format, titleText: $("titleOn").checked ? $("titleText").value : "",
      motion: $("motionOn").checked, emoji: $("emojiOn").checked, color: $("color").value,
      // Where the subtitles sit comes from «Настройки → Шрифты и субтитры».
      subtitles: { enabled: $("subsOn").checked, positionY: subStyle()?.positionY ?? 0.72 },
      textStyle: subStyle(),
      music: { on: $("musicOn").checked && Boolean($("track").value), trackId: $("track").value || undefined, startSec: Number($("mStart").value) || 0, endSec: Number($("mEnd").value) || 0, levelLufs: Number($("mVol").value) },
    }) });
    S.projectId = r.projectId;
    $("result").classList.add("hidden");
    $("progress").classList.remove("hidden");
    savePrefs(false);
    acc.start(); acc.show(0);
    poll(r.jobId);
  } catch (e) { toast(e.message); $("go").disabled = false; }
}
function poll(jobId) {
  clearInterval(S.polling);
  const tick = async () => {
    try {
      const j = await api(`/jobs/${jobId}`);
      $("status").textContent = STATUS[j.status] || j.status;
      const order = ["queued", "starting", "voicing", "rendering", "uploading", "done"];
      const k = Math.max(0, order.indexOf(j.status));
      $("bar").style.width = `${Math.round(((k + 1) / order.length) * 100)}%`;
      $("bar").className = j.status === "done" ? "st-done" : j.status === "error" ? "st-error" : "st-work";
      // Frames, subtitles and music are one stage on the server: the thread walks through them, then stays on the last step.
      if (j.status === "rendering") acc.show(Math.max(acc.at + 1, 1));
      else if (j.status === "uploading") acc.show(99);
      else if (j.status === "done") acc.show(0, true);
      if (j.status === "done" || j.status === "error") {
        clearInterval(S.polling); $("go").disabled = false; acc.end(j.status === "done");
        if (j.status === "done" && j.downloadUrl) { S.doneJob = jobId; S.doneFile = j.file; S.doneBuild = j.buildSec; showResult(j.downloadUrl, S.output); }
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

/** Fill the page with the settings of an earlier job, to change and build again. */
async function loadJob(id) {
  showBusy("Загружаю настройки…");
  try {
    const r = await api(`/text-reels/jobs/${id}`);
    const s = r.spec;
    S.projectId = r.projectId;
    $("lang").value = s.language; $("arabicApart").checked = s.arabicApart;
    $("src").value = s.text; S.mode = "asis";
    $("modeSeg").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === "asis"));
    syncMode();
    $("outSeg").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === s.output));
    S.targetSec = s.targetSec; setOutput(s.output);
    setVoice({ voice: s.voice, arabicVoice: s.arabicVoice, style: s.style, speed: s.speed, pauseSec: s.pauseSec, elevenModel: s.elevenModel });
    $("name").value = s.title || "";
    const v = s.visuals;
    $("ownMedia").checked = v.own; $("stock").checked = v.stock; S.themes = new Set(v.themes); $("query").value = v.query; $("noPeople").checked = v.noPeople;
    $("motion").value = v.motion; $("transition").value = v.transition; $("shot").value = v.shotSec; $("shuffle").checked = v.shuffle;
    const b = r.brandbook;
    pickFormat(b.format || "9:16");
    $("subsOn").checked = b.subtitles?.enabled !== false; $("musicOn").checked = b.audio?.music?.trackId !== "none";
    if (b.audio?.music?.myTrackId) showMusic(b.audio.music.myTrackId);
    $("mStart").value = b.audio?.music?.startSec || 0; $("mEnd").value = b.audio?.music?.endSec || 0;
    $("titleText").value = b.overlay?.titleCard?.text || ""; $("titleOn").checked = Boolean($("titleText").value); $("motionOn").checked = Boolean(b.motion?.enabled); $("emojiOn").checked = Boolean(b.extras?.emoji);
    $("color").value = b.look?.color || "none";
    S.media = (await api(`/text-reels/projects/${r.projectId}/media`)).map((m) => ({ ...m, pct: 1 }));
    renderMedia(); renderThemes(); syncOpts(); syncLabels(); updateEst();
    window.scrollTo({ top: 0, behavior: "smooth" });
  } catch (e) { toast(e.message); }
  finally { hideBusy(); }
}

// ---------- small things ----------
function renderThemes() {
  const box = $("themes"); box.innerHTML = "";
  for (const t of S.cfg.themes) {
    const b = el("button", S.themes.has(t.id) ? "on" : "", t.title); b.type = "button";
    b.onclick = () => { S.themes.has(t.id) ? S.themes.delete(t.id) : S.themes.add(t.id); renderThemes(); };
    box.append(b);
  }
}
function pickFormat(f) {
  S.format = f;
  document.querySelectorAll("#formats button").forEach((b) => b.classList.toggle("selected", b.dataset.f === f));
  sums();
}
function syncOpts() {
  syncReveals(document);
  sums();
}

// ---------- the steps: summaries, «Что будет сделано», the thread while the reel is made ----------
const BUILD = {
  src: { run: "Озвучиваю текст…", fin: "Голос готов" },
  shots: { run: "Подбираю кадры…", fin: "Кадры готовы" },
  ttext: { run: "Ставлю субтитры…", fin: "Текст готов" },
  music: { run: "Свожу звук…", fin: "Звук готов" },
  treel: { run: "Собираю…", fin: "Готово" },
};
const on = (id) => $(id).checked;
function sums() {
  if (!acc || acc.building || !S.cfg) return;
  const reel = S.output === "reel";
  const track = S.tracks.find((t) => t.id === $("track").value);
  const music = on("musicOn") && track;
  const shots = [on("ownMedia") && S.media.length && `свои кадры: ${S.media.length}`, on("stock") && S.cfg.stock && "стоки"];
  const text = [on("subsOn") && "субтитры", on("titleOn") && $("titleText").value.trim() && "заголовок", on("emojiOn") && "эмодзи", on("motionOn") && "моушн"];
  $("sumSrc").textContent = finalText() ? sumLine([S.mode === "shorten" ? "сокращённый текст" : "текст как есть", $("voiceName").textContent]) : "Текст не вставлен";
  $("sumShots").textContent = sumLine(shots, "Однотонный фон");
  $("sumText").textContent = sumLine(text, "Без текста");
  $("sumMusic").textContent = music ? track.name : "Только голос";
  $("musicState").textContent = music ? "вкл" : "выкл";
  $("musicState").classList.toggle("on", Boolean(music));
  $("sumReel").textContent = reel ? sumLine([`Reels ${S.targetSec} с`, S.format]) : "Только MP3";
  const all = ["озвучка", ...(reel ? [...shots, ...text] : []), music && "музыка"].filter(Boolean);
  $("summary").replaceChildren(...all.map((t) => el("span", null, t)));
}

// ---------- the page remembers the choice (users.ui_prefs), like «Коран → Reels»; texts and titles are not kept ----------
const PREF_VALUES = ["lang", "query", "motion", "transition", "shot", "preset", "color", "track", "mVol"];
function collectPrefs() {
  const p = { output: S.output, targetSec: S.targetSec, format: S.format, themes: [...S.themes].join(",") };
  for (const id of PREF_VALUES) p[id] = $(id).value;
  for (const id of DRAFT_CHECKS) if (id !== "titleOn") p[id] = $(id).checked;
  return p;
}
function applyPrefs(p) {
  if (!p) return;
  for (const id of PREF_VALUES) if (typeof p[id] === "string" && p[id] !== "" && id !== "track" && [...($(id).options || [{ value: p[id] }])].some((o) => o.value === p[id])) $(id).value = p[id];
  for (const id of DRAFT_CHECKS) if (typeof p[id] === "boolean") $(id).checked = p[id];
  if (typeof p.themes === "string") S.themes = new Set(p.themes.split(",").filter((t) => S.cfg.themes.some((x) => x.id === t)));
  if (typeof p.track === "string" && S.tracks.some((t) => t.id === p.track)) showMusic(p.track);
  if (["9:16", "4:5", "1:1", "16:9"].includes(p.format)) pickFormat(p.format);
  const out = p.output === "mp3" ? "mp3" : "reel";
  if (Number(p.targetSec) > 0) S.targetSec = Number(p.targetSec);
  $("outSeg").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === out));
  setOutput(out);
  renderThemes(); syncOpts(); syncLabels();
}
let saveTimer = null;
function savePrefsSoon() { clearTimeout(saveTimer); saveTimer = setTimeout(() => savePrefs(false), 1200); }
function savePrefs(leaving) {
  clearTimeout(saveTimer);
  // A draft or an earlier reel opened from «Мои проекты» shows its own settings: they are not the usual choice.
  if (!S.prefsReady) return;
  const body = JSON.stringify({ text: collectPrefs() });
  if (body === S.savedPrefs) return;
  S.savedPrefs = body;
  const text = JSON.parse(body).text;
  patchKept(KEPT, (d) => ({ ...d, ui: { ...d.ui, text } }));
  fetch("/api/ui-prefs", { method: "PUT", body, keepalive: leaving, headers: { "Content-Type": "application/json", "X-Telegram-Init-Data": initData } })
    .catch(() => { S.savedPrefs = null; });
}
function syncLabels() {
  $("shotV").textContent = $("shot").value;
}
function syncMode() {
  $("shortenBox").classList.toggle("hidden", S.mode !== "shorten");
  $("asisHint").classList.toggle("hidden", S.mode !== "asis");
  $("finalBox").classList.toggle("hidden", S.mode !== "shorten" || !$("final").value);
  updateEst();
}
function fillSelect(id, items, value) {
  const s = $(id); s.innerHTML = "";
  for (const it of items) { const o = el("option", null, it.title); o.value = it.id; s.append(o); }
  if (value) s.value = value;
}

/** Everything the page is drawn from; one round of requests at the same time, not one after another. */
function loadPage() {
  return Promise.all([
    api("/text-reels/config"), api("/music").catch(() => []), api("/ui-prefs").catch(() => ({})), api("/presets").catch(() => []),
  ]).then(([cfg, tracks, ui, presets]) => ({ cfg, tracks: Array.isArray(tracks) ? tracks : [], ui: ui && typeof ui === "object" ? ui : {}, presets: Array.isArray(presets) ? presets : [] }));
}
function showConfig(d) {
  S.cfg = d.cfg; S.tracks = d.tracks;
  showMusic($("track").value || S.cfg.music?.id);
  S.vs = fillPrefs(S.cfg, S.cfg.prefs);
  renderVoiceCard();
  $("stockFx").classList.toggle("hidden", !S.cfg.stock);
}
/**
 * The page opened from the copy kept on this phone; now the server's answer has come. Voices, music and switches
 * come from the server; the usual choice too, unless the user has already started changing the page.
 */
function takeFresh(d, kept) {
  showConfig(d);
  if (!same(d.presets, kept.presets)) { const v = $("preset").value; fillPreset(d.presets); if (v) $("preset").value = v; }
  const ui = S.ui; S.ui = d.ui;
  if (S.prefsReady && !S.touched && !same(d.ui.text, ui.text)) { applyPrefs(S.ui.text); S.savedPrefs = JSON.stringify({ text: collectPrefs() }); }
  updateEst(); sums();
}
function fillPreset(presets) {
  S.presets = presets;
  if (presets.length) fillSelect("preset", presets.map((p) => ({ id: p.id, title: `${p.emoji} ${p.title}` })), presets[0]?.id);
}

async function init() {
  if (!initData) { $("est").textContent = ERRORS.unauthorized; }
  const q = new URLSearchParams(location.search);
  const own = q.get("project") || q.get("job");
  const fresh = loadPage();
  // The usual page opens at once from the copy kept on this phone; a draft or a version from «Мои проекты» waits for the server.
  const kept = own ? null : recall(KEPT);
  let d;
  try {
    d = kept || await fresh;
  } catch (e) {
    document.querySelector("main").innerHTML = "";
    document.querySelector("main").append(el("p", null, e.message), Object.assign(el("a", "back", "← Назад к монтажу"), { href: "/app/", onclick: (e) => { e.preventDefault(); goHome(); } }));
    return;
  }
  fresh.then((x) => remember(KEPT, x)).catch(() => {});
  S.ui = d.ui;
  showConfig(d);
  fillSelect("motion", S.cfg.motions, "mix");
  fillSelect("transition", S.cfg.transitions, "mix");
  acc = mountAccordion($("acc"), { build: BUILD, onClear: sums, haptic: () => tg?.HapticFeedback?.selectionChanged?.() });
  renderThemes(); renderLens(); pickFormat("9:16");
  fillPreset(d.presets);

  seg("modeSeg", (v) => { S.mode = v; syncMode(); });
  seg("outSeg", setOutput);
  $("srcSeg").querySelector('[data-v="audio"]').onclick = () => toast("Своё аудио появится здесь следующим шагом. Пока можно вставить текст, и его прочитает выбранный голос.");
  $("prepare").onclick = prepare;
  ["src", "final"].forEach((id) => $(id).addEventListener("input", updateEst));
  ["titleText"].forEach((id) => $(id).addEventListener("input", sums));
  ["track", "color", "preset"].forEach((id) => $(id).addEventListener("change", sums));
  ["shot"].forEach((id) => $(id).addEventListener("input", () => { syncLabels(); updateEst(); }));
  $("lang").onchange = updateEst;
  $("voiceCard").onclick = openVoice;
  document.querySelectorAll(".switch").forEach((s) => s.addEventListener("change", syncOpts));
  document.querySelectorAll("#formats button").forEach((b) => (b.onclick = () => pickFormat(b.dataset.f)));
  $("mediaFiles").onchange = (e) => { const fs = [...e.target.files]; e.target.value = ""; addFiles(fs); };
  $("track").onchange = syncTrack;
  $("musicFile").onchange = (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) uploadMusic(f); };
  $("go").onclick = go;
  syncOpts(); syncLabels(); setOutput("reel");
  // Opened from «Мои проекты»: fill the page with that version's settings.
  if (q.get("project")) loadProject(q.get("project"));
  else if (q.get("job")) loadJob(q.get("job"));
  else {
    applyPrefs(S.ui.text);
    S.savedPrefs = JSON.stringify({ text: collectPrefs() });
    S.prefsReady = true;
    for (const ev of ["change", "click"]) document.querySelector("main").addEventListener(ev, () => { S.touched = true; savePrefsSoon(); });
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") savePrefs(true); });
  }
  $("saveDraft").onclick = () => saveDraft(false);
  if (kept) fresh.then((x) => takeFresh(x, kept)).catch((e) => toast(e.message));
}

/** «Шрифты и субтитры»: the user's own subtitle look and place, the same as in videos. */
function syncSubFromStyle() {
  if (!subStyle()) return;
  $("subName").textContent = subStyleName();
}

async function initFontPanel() {
  // The title of the reel is a layer in the editor: shown there and typed there (the pencil in «Слои»).
  const open = () => {
    const title = $("titleOn").checked ? $("titleText").value.trim() : "";
    openSubSettings({
      tab: "fonts", translationLang: () => ($("lang").value === "ar" ? "ru" : "ar"), sample: title ? { title } : undefined,
      onTitle: (t) => { $("titleText").value = t; $("titleOn").checked = Boolean(t.trim()); $("titleText").dispatchEvent(new Event("input", { bubbles: true })); $("titleOn").dispatchEvent(new Event("change", { bubbles: true })); },
    });
  };
  $("subLink").onclick = open;
  try {
    await initSubStyle(api);
    onSubStyle(syncSubFromStyle);
    syncSubFromStyle();
    bindStylePicker($("subMy"));
  } catch (e) { if ($("subName")) $("subName").textContent = `Не загрузились шрифты: ${e.message}`; }
}

init();
initFontPanel();

// The logo is set once in «Настройки → Логотип» (logosettings.js); here only its state and a way there.
function initLogo() {
  const show = (info) => { $("logoName").textContent = logoSummary(info); };
  $("logoLink").onclick = () => openLogoSettings({ api, toast, onChange: show }).catch((e) => toast(e.message));
  api("/logo").then(show).catch(() => { $("logoName").textContent = "Настраивается в «Настройки → Логотип»"; });
}
initLogo();
