// «Текст в Reels» (trial page): a text becomes a voiced Reels or an MP3. Separate from the main app on purpose.
import { bindStylePicker, initSubStyle, onSubStyle, openSubSettings, setSubStyle, subStyle, subStyleName } from "../subsettings.js";
const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();

const $ = (id) => document.getElementById(id);
const initData = tg?.initData ?? "";
const S = {
  cfg: null, mode: "asis", output: "reel", targetSec: 60, voice: null, vFilter: "all", vProv: "all",
  format: "9:16", projectId: null, media: [], themes: new Set(["nature"]), presets: [], polling: null, tracks: [],
};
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
  preview_failed: "Не получилось озвучить пример.",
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
  const speed = Number($("speed").value) || 1;
  const pause = Number($("pause").value) || 0;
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
    const r = await api("/text-reels/prepare", { method: "POST", body: JSON.stringify({ text, mode: "shorten", task: $("task").value, targetSec: S.targetSec, language: $("lang").value, speed: Number($("speed").value) }) });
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
}
function setOutput(v) {
  S.output = v;
  const reel = v === "reel";
  $("lenBox").classList.toggle("hidden", !reel);
  $("mp3Hint").classList.toggle("hidden", reel);
  $("visualSec").classList.toggle("hidden", !reel);
  $("looksSec").classList.toggle("hidden", !reel);
  $("musicNum").textContent = reel ? "6" : "4";
  $("go").textContent = reel ? "🎬 Собрать Reels" : "🎧 Сделать MP3";
  if (!reel && S.targetSec < 600) S.targetSec = 600;
  if (reel && S.targetSec > 180) S.targetSec = 60;
  renderLens(); updateEst();
}

// ---------- voices ----------
const PROV = { openai: "OpenAI", elevenlabs: "ElevenLabs", gemini: "Gemini", own: "Мой голос" };
const GENDER = { male: "муж.", female: "жен.", neutral: "нейтр." };
function allVoices() {
  const own = (S.cfg.own || []).filter((v) => v.status === "ready").map((v) => ({ provider: "own", id: v.id, name: v.name, gender: "neutral", note: v.kind === "pro" ? "профессиональный клон" : "быстрый клон", paid: true }));
  return [...own, ...S.cfg.voices];
}
function renderProviders() {
  const box = $("vProv"); box.innerHTML = "";
  const provs = ["all", ...Object.keys(S.cfg.providers).filter((p) => S.cfg.providers[p])];
  if (provs.length <= 2) return;
  for (const p of provs) {
    const b = el("button", S.vProv === p ? "on" : "", p === "all" ? "Все сервисы" : PROV[p]);
    b.type = "button";
    b.onclick = () => { S.vProv = p; renderProviders(); renderVoices(); };
    box.append(b);
  }
}
function renderVoices() {
  const box = $("voices"); box.innerHTML = "";
  const list = allVoices().filter((v) =>
    (S.vFilter === "all" || (S.vFilter === "own" ? v.provider === "own" : v.gender === S.vFilter)) &&
    (S.vProv === "all" || v.provider === S.vProv || (S.vFilter === "own")));
  $("noVoices").classList.toggle("hidden", allVoices().length > 0);
  if (!list.length && S.vFilter === "own") box.append(el("div", "muted", "Своих голосов пока нет. Запишите ниже в «Свой голос»."));
  for (const v of list) {
    const on = S.voice && S.voice.provider === v.provider && S.voice.id === v.id;
    const card = el("div", "voice" + (on ? " on" : ""));
    const t = el("div", "vt");
    t.append(el("div", "vn", `${v.name}${v.paid ? " 💎" : ""}`), el("div", "vd", [PROV[v.provider], GENDER[v.gender], v.note].filter(Boolean).join(" · ")));
    const play = el("button", "secondary play", "▶");
    play.type = "button";
    play.onclick = (e) => { e.stopPropagation(); preview(v); };
    card.append(t, play);
    card.onclick = () => { S.voice = { provider: v.provider, id: v.id }; renderVoices(); syncModel(); };
    box.append(card);
  }
  fillArVoices();
}
function fillArVoices() {
  const sel = $("arVoice"); const cur = sel.value;
  sel.innerHTML = '<option value="">Тот же голос</option>';
  for (const v of allVoices()) {
    const o = el("option", null, `${v.name} · ${PROV[v.provider]}${v.gender !== "neutral" ? " · " + GENDER[v.gender] : ""}`);
    o.value = `${v.provider}:${v.id}`;
    sel.append(o);
  }
  sel.value = cur;
}
function syncModel() {
  const usesEleven = (S.voice && (S.voice.provider === "elevenlabs" || S.voice.provider === "own")) || /^(elevenlabs|own):/.test($("arVoice").value);
  $("modelBox").classList.toggle("hidden", !usesEleven);
}
async function preview(v) {
  showBusy(`Озвучиваю пример: ${v.name}…`);
  try {
    const r = await api("/text-reels/preview", { method: "POST", body: JSON.stringify({ voice: { provider: v.provider, id: v.id }, style: $("style").value, elevenModel: $("elevenModel").value, language: $("lang").value, text: $("previewText").value }) });
    const p = $("player"); p.src = r.url; p.classList.remove("hidden");
    hideBusy();
    p.play().catch(() => {});
  } catch (e) { hideBusy(); toast(e.message); }
}

// ---------- own voice ----------
function renderOwn() {
  const box = $("ownList"); box.innerHTML = "";
  const ST = { recording: "🎙 идёт запись в боте", creating: "⏳ создаётся", training: "🎓 обучается (несколько часов)", ready: "✅ готов" };
  for (const v of S.cfg.own || []) {
    const row = el("div", "ownv");
    row.append(el("div", null, `${v.name} · ${v.kind === "pro" ? "проф." : "быстрый"} · ${ST[v.status] || v.status}${v.sampleSec ? ` · записано ${fmt(v.sampleSec)}` : ""}`));
    const del = el("button", "secondary", "Удалить"); del.type = "button";
    del.onclick = async () => {
      if (!confirm(`Удалить голос «${v.name}»?`)) return;
      try { await api(`/text-reels/voices/${v.id}`, { method: "DELETE" }); await loadConfig(); } catch (e) { toast(e.message); }
    };
    row.append(del); box.append(row);
  }
}
async function startClone(kind) {
  try {
    await api("/text-reels/voices", { method: "POST", body: JSON.stringify({ kind, name: $("ownName").value }) });
    toast("Бот прислал инструкцию в чат. Закройте приложение и запишите голосовое сообщение.");
    tg?.close?.();
  } catch (e) { toast(e.message); }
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
async function loadTracks() {
  try { S.tracks = await api("/music"); } catch { S.tracks = []; }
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
  const ar = $("arVoice").value;
  return {
    text: finalText(),
    output: S.output,
    targetSec: S.targetSec,
    language: $("lang").value,
    arabicApart: $("arabicApart").checked,
    voice: S.voice,
    arabicVoice: ar ? { provider: ar.split(":")[0], id: ar.split(":").slice(1).join(":") } : null,
    style: $("style").value,
    speed: Number($("speed").value),
    pauseSec: Number($("pause").value),
    elevenModel: $("elevenModel").value || "eleven_multilingual_v2",
    title: $("name").value.trim(),
    visuals: {
      own: $("ownMedia").checked, stock: $("stock").checked, themes: [...S.themes], query: $("query").value.trim(), noPeople: $("noPeople").checked,
      motion: $("motion").value, transition: $("transition").value, shotSec: Number($("shot").value), shuffle: $("shuffle").checked,
    },
  };
}
// ---------- draft ----------
/** Every field of the page, by id. Pictures are already on the project, so they are not part of the draft. */
const DRAFT_VALUES = ["lang", "src", "final", "task", "style", "speed", "pause", "elevenModel", "arVoice", "previewText", "query", "motion", "transition", "shot",
  "preset", "color", "titleText", "track", "mStart", "mEnd", "mVol", "name"];
const DRAFT_CHECKS = ["arabicApart", "ownMedia", "stock", "noPeople", "shuffle", "subsOn", "motionOn", "emojiOn", "useLogo", "musicOn"];

function readForm() {
  const f = { v: 1, mode: S.mode, output: S.output, targetSec: S.targetSec, voice: S.voice, format: S.format, themes: [...S.themes], values: {}, checks: {} };
  for (const id of DRAFT_VALUES) f.values[id] = $(id).value;
  for (const id of DRAFT_CHECKS) f.checks[id] = $(id).checked;
  return f;
}

function applyForm(f) {
  for (const id of DRAFT_VALUES) if (typeof f.values?.[id] === "string" && $(id)) $(id).value = f.values[id];
  for (const id of DRAFT_CHECKS) if (typeof f.checks?.[id] === "boolean") $(id).checked = f.checks[id];
  S.mode = f.mode === "shorten" ? "shorten" : "asis";
  $("modeSeg").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === S.mode));
  const out = f.output === "mp3" ? "mp3" : "reel";
  $("outSeg").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === out));
  if (Number(f.targetSec) > 0) S.targetSec = Number(f.targetSec);
  setOutput(out);
  if (f.voice?.provider && f.voice?.id) S.voice = { provider: f.voice.provider, id: f.voice.id };
  if (Array.isArray(f.themes)) S.themes = new Set(f.themes);
  pickFormat(f.format || "9:16");
  const track = f.values?.track;
  if (track) { showMusic(track); $("mStart").value = f.values.mStart ?? 0; $("mEnd").value = f.values.mEnd ?? 0; }
  syncMode(); renderThemes(); renderVoices(); syncModel(); syncOpts(); syncLabels(); updateEst();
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
  if (!spec.voice) return toast("Выберите голос.");
  if (S.media.some((m) => m.pct != null && m.pct < 1)) return toast("Дождитесь загрузки фото и видео.");
  if (S.output === "reel" && !(spec.visuals.own && S.media.length) && !spec.visuals.stock) {
    if (!confirm("Нет ни своих фото и видео, ни стоков. Собрать на однотонном фоне?")) return;
  }
  $("go").disabled = true;
  try {
    const r = await api("/text-reels/render", { method: "POST", body: JSON.stringify({
      projectId: S.projectId, title: spec.title, spec, presetId: $("preset").value, format: S.format, titleText: $("titleText").value,
      useLogo: $("useLogo").checked, motion: $("motionOn").checked, emoji: $("emojiOn").checked, color: $("color").value,
      subtitles: { enabled: $("subsOn").checked, positionY: Number($("subPlace").value) },
      textStyle: subStyle(),
      music: { on: $("musicOn").checked && Boolean($("track").value), trackId: $("track").value || undefined, startSec: Number($("mStart").value) || 0, endSec: Number($("mEnd").value) || 0, levelLufs: Number($("mVol").value) },
    }) });
    S.projectId = r.projectId;
    $("result").classList.add("hidden");
    $("progress").classList.remove("hidden");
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
      if (j.status === "done" || j.status === "error") {
        clearInterval(S.polling); $("go").disabled = false; loadJobs();
        if (j.status === "done" && j.downloadUrl) showResult(j.downloadUrl, S.output);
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
  $("download").href = url;
  $("download").onclick = (e) => { if (tg?.openLink) { e.preventDefault(); tg.openLink(url); } };
}

async function loadJobs() {
  try {
    const jobs = await api("/text-reels/jobs");
    const ul = $("jobs"); ul.innerHTML = "";
    if (!jobs.length) { ul.append(el("li", "muted", "Пока пусто")); return; }
    for (const j of jobs) {
      const li = el("li");
      const info = el("div", "jinfo");
      const date = new Date(j.created_at).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" });
      info.append(el("div", "jt", `${j.output === "mp3" ? "🎧" : "🎬"} ${j.title || "Без названия"}`), el("div", "jm", [date, j.duration_sec ? fmt(j.duration_sec) : ""].filter(Boolean).join(" · ")));
      const side = el("div", "jside");
      side.append(el("span", null, STATUS[j.status] || j.status));
      const btns = el("div", "jbtns");
      if (j.url) {
        const o = el("button", "primary", "▶ Открыть"); o.type = "button";
        o.onclick = () => showResult(j.url, j.output);
        btns.append(o);
      }
      const again = el("button", "secondary", "✏️ Изменить"); again.type = "button";
      again.onclick = () => loadJob(j.id);
      btns.append(again);
      side.append(btns);
      li.append(info, side); ul.append(li);
    }
  } catch {}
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
    S.voice = s.voice; $("style").value = s.style; $("speed").value = s.speed; $("pause").value = s.pauseSec; $("elevenModel").value = s.elevenModel;
    $("arVoice").value = s.arabicVoice ? `${s.arabicVoice.provider}:${s.arabicVoice.id}` : "";
    $("name").value = s.title || "";
    const v = s.visuals;
    $("ownMedia").checked = v.own; $("stock").checked = v.stock; S.themes = new Set(v.themes); $("query").value = v.query; $("noPeople").checked = v.noPeople;
    $("motion").value = v.motion; $("transition").value = v.transition; $("shot").value = v.shotSec; $("shuffle").checked = v.shuffle;
    const b = r.brandbook;
    pickFormat(b.format || "9:16");
    $("subsOn").checked = b.subtitles?.enabled !== false; $("musicOn").checked = b.audio?.music?.trackId !== "none";
    if (b.audio?.music?.myTrackId) showMusic(b.audio.music.myTrackId);
    $("mStart").value = b.audio?.music?.startSec || 0; $("mEnd").value = b.audio?.music?.endSec || 0;
    $("titleText").value = b.overlay?.titleCard?.text || ""; $("motionOn").checked = Boolean(b.motion?.enabled); $("emojiOn").checked = Boolean(b.extras?.emoji);
    $("color").value = b.look?.color || "none";
    S.media = (await api(`/text-reels/projects/${r.projectId}/media`)).map((m) => ({ ...m, pct: 1 }));
    renderMedia(); renderThemes(); renderVoices(); syncOpts(); syncLabels(); updateEst();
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
}
function syncOpts() {
  document.querySelectorAll(".opts[data-for]").forEach((o) => o.classList.toggle("hidden", !$(o.dataset.for).checked));
}
function syncLabels() {
  $("speedV").textContent = Number($("speed").value).toFixed(2);
  $("pauseV").textContent = Number($("pause").value).toFixed(2);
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

async function loadConfig() {
  S.cfg = await api("/text-reels/config");
  await loadTracks();
  renderProviders(); renderVoices(); renderOwn(); showMusic($("track").value || S.cfg.music?.id);
  if (!S.voice) {
    const first = allVoices().find((v) => v.provider === "elevenlabs") || allVoices()[0];
    if (first) { S.voice = { provider: first.provider, id: first.id }; renderVoices(); }
  }
  syncModel();
}

async function init() {
  if (!initData) { $("est").textContent = ERRORS.unauthorized; }
  try {
    await loadConfig();
  } catch (e) {
    document.querySelector("main").innerHTML = "";
    document.querySelector("main").append(el("p", null, e.message), Object.assign(el("a", "back", "← Назад к монтажу"), { href: "/app/" }));
    return;
  }
  fillSelect("style", S.cfg.styles, "calm");
  fillSelect("elevenModel", S.cfg.elevenModels, "eleven_multilingual_v2");
  fillSelect("motion", S.cfg.motions, "mix");
  fillSelect("transition", S.cfg.transitions, "mix");
  $("stockFx").classList.toggle("hidden", !S.cfg.stock);
  renderThemes(); renderLens(); pickFormat("9:16");
  try {
    S.presets = await api("/presets");
    fillSelect("preset", S.presets.map((p) => ({ id: p.id, title: `${p.emoji} ${p.title}` })), S.presets[0]?.id);
  } catch {}

  seg("modeSeg", (v) => { S.mode = v; syncMode(); });
  seg("outSeg", setOutput);
  seg("vFilter", (v) => { S.vFilter = v; renderVoices(); });
  $("prepare").onclick = prepare;
  ["src", "final"].forEach((id) => $(id).addEventListener("input", updateEst));
  ["speed", "pause", "shot"].forEach((id) => $(id).addEventListener("input", () => { syncLabels(); updateEst(); }));
  $("arVoice").onchange = syncModel;
  $("lang").onchange = () => { $("arVoiceBox").classList.toggle("hidden", $("lang").value === "ar"); updateEst(); };
  document.querySelectorAll(".switch").forEach((s) => s.addEventListener("change", syncOpts));
  document.querySelectorAll("#formats button").forEach((b) => (b.onclick = () => pickFormat(b.dataset.f)));
  $("mediaFiles").onchange = (e) => { const fs = [...e.target.files]; e.target.value = ""; addFiles(fs); };
  $("track").onchange = syncTrack;
  $("musicFile").onchange = (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) uploadMusic(f); };
  $("ownQuick").onclick = () => startClone("quick");
  $("ownPro").onclick = () => startClone("pro");
  $("go").onclick = go;
  syncOpts(); syncLabels(); setOutput("reel"); loadJobs();
  // Opened from «Мои проекты»: fill the page with that version's settings.
  const q = new URLSearchParams(location.search);
  if (q.get("project")) loadProject(q.get("project"));
  else if (q.get("job")) loadJob(q.get("job"));
  $("saveDraft").onclick = () => saveDraft(false);
}

/** «⚙️ Настройки субтитров»: the user's own subtitle look and place, the same as in videos. */
function syncSubFromStyle() {
  const st = subStyle();
  if (!st || !$("subPlace")) return;
  const sel = $("subPlace");
  sel.querySelector("[data-custom]")?.remove();
  const hit = [...sel.options].find((o) => Math.abs(Number(o.value) - st.positionY) < 0.005);
  if (hit) sel.value = hit.value;
  else {
    const o = document.createElement("option");
    o.value = String(st.positionY); o.textContent = "Своё место (из настроек)"; o.dataset.custom = "1";
    sel.append(o); sel.value = o.value;
  }
  $("subName").textContent = subStyleName();
  $("subName2").textContent = subStyleName();
}

async function initFontPanel() {
  const open = () => openSubSettings({ tab: "fonts", translationLang: () => ($("lang").value === "ar" ? "ru" : "ar") });
  $("subLink").onclick = open;
  $("subLink2").onclick = open;
  $("subPlace").addEventListener("change", () => setSubStyle({ positionY: Number($("subPlace").value) }));
  try {
    await initSubStyle(api);
    onSubStyle(syncSubFromStyle);
    syncSubFromStyle();
    bindStylePicker($("subMy"));
  } catch (e) { if ($("subName")) $("subName").textContent = `Не загрузились шрифты: ${e.message}`; }
}

init();
initFontPanel();
