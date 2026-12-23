/**
 * Saving a finished file on the phone, the same on every page (Видео, Текст, Коран, «Мои проекты»).
 * «Скачать»: Telegram's own «Скачать файл» window (Bot API 8.0+), the file under a readable name.
 * Old Telegram apps open the link outside, and it is an "attachment" link, so the browser saves it, not just plays it.
 * On an iPhone it lands in «Файлы».
 * «В галерею»: where the phone can share files (iPhone, Android), the video goes to the system share sheet,
 * whose «Сохранить видео» puts it straight into «Фото». The file is fetched ahead, so the sheet opens at once.
 * «В чат»: the bot sends the file as a message, where «Сохранить видео» puts it into the gallery.
 */
const tg = typeof window !== "undefined" ? window.Telegram?.WebApp : undefined;

const say = (msg) => { if (tg?.showAlert) tg.showAlert(msg); else alert(msg); };

/** «12,3 МБ». */
export function fmtMb(bytes) {
  if (!bytes) return "";
  const mb = bytes / 1048576;
  return `${mb < 100 ? mb.toFixed(1).replace(".", ",") : Math.round(mb)} МБ`;
}

/** «MP4 · 1080×1920 · 30 к/с · 0:41 · 12,3 МБ» from the server's file info. */
export function fileLine(f) {
  if (!f) return "";
  const t = Math.round(f.durationSec || 0);
  return [f.ext.toUpperCase(), f.width && f.height ? `${f.width}×${f.height}` : "", f.fps ? `${f.fps} к/с` : "",
    t ? `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}` : "", fmtMb(f.bytes)].filter(Boolean).join(" · ");
}

/** «собрано за 47 с» / «собрано за 2:05»: how long the build took (only admins get `buildSec`). */
export function buildLine(sec) {
  if (typeof sec !== "number" || !(sec >= 0)) return "";
  const s = Math.round(sec);
  return `собрано за ${s < 60 ? `${s} с` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`}`;
}

/**
 * The file's line in the player's top-left corner. It covers the player's own «full screen» arrows
 * (iPhone draws them there and a page cannot remove them), and a tap on the line opens full screen instead.
 */
function mountVideoBadge(video, file, extra) {
  let wrap = video.parentElement;
  if (!wrap.classList.contains("vwrap")) {
    wrap = document.createElement("div"); wrap.className = "vwrap";
    video.before(wrap); wrap.append(video);
  }
  let b = document.getElementById("vBadge");
  if (!b) {
    b = document.createElement("button"); b.type = "button"; b.id = "vBadge"; b.className = "vbadge";
    b.onclick = (e) => {
      e.preventDefault(); e.stopPropagation();
      if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
      else video.requestFullscreen?.().catch(() => {});
    };
    wrap.append(b);
  }
  b.textContent = [fileLine({ ...file, ext: "" }).replace(/^ · /, ""), extra].filter(Boolean).join(" · ");
  b.classList.remove("hidden");
  return b;
}

/** Can this Telegram share a video file to the system sheet (and so to «Фото»)? */
export function canShareVideo() {
  try {
    return typeof navigator !== "undefined" && typeof navigator.share === "function" && typeof navigator.canShare === "function"
      && navigator.canShare({ files: [new File([new Uint8Array(1)], "v.mp4", { type: "video/mp4" })] });
  } catch { return false; }
}

const fetched = new Map();
/** The finished video as a File, fetched once per job (the share sheet needs the bytes, not a link). */
function videoFile(api, jobId) {
  if (!fetched.has(jobId)) {
    const p = (async () => {
      const d = await api(`/jobs/${jobId}/download`);
      const r = await fetch(d.url);
      if (!r.ok) throw new Error("Файл уже недоступен");
      return new File([await r.blob()], d.fileName, { type: d.file?.ext === "mp3" ? "audio/mpeg" : "video/mp4" });
    })();
    p.catch(() => fetched.delete(jobId));
    fetched.set(jobId, p);
  }
  return fetched.get(jobId);
}

/** Start fetching ahead, so a tap on «В галерею» opens the sheet straight away. */
export function prefetchVideo(api, jobId) { if (canShareVideo()) videoFile(api, jobId).catch(() => {}); }

export async function saveToGallery(api, jobId, button) {
  const label = button?.dataset.label ?? button?.textContent;
  if (button) button.dataset.label = label;
  let file;
  try {
    if (button) button.textContent = "⏳ Готовлю видео…";
    file = await videoFile(api, jobId);
  } catch (e) {
    if (button) button.textContent = label;
    say(e.message || "Не получилось подготовить видео");
    return;
  }
  if (button) button.textContent = label;
  try {
    await navigator.share({ files: [file] });
  } catch (e) {
    // The phone wants a fresh tap after a long wait for the file: the file is ready now.
    if (e?.name === "NotAllowedError" && button) { button.textContent = "📲 Видео готово, нажмите ещё раз"; return; }
    if (e?.name !== "AbortError") say("Не получилось открыть «Сохранить видео». Нажмите «Прислать в чат с ботом» и сохраните оттуда.");
  }
}

/** `api` is the page's own helper (it adds the Telegram sign-in). */
export async function saveJobFile(api, jobId) {
  let d;
  try { d = await api(`/jobs/${jobId}/download`); } catch (e) { say(e.message || "Файл уже недоступен"); return; }
  downloadLink(d);
}

/** Файл по ссылке `{ url, fileName }` окном загрузки Telegram, а в старом — открыть ссылку. */
export function downloadLink(d) {
  tg?.HapticFeedback?.impactOccurred?.("light");
  if (tg?.downloadFile && tg.isVersionAtLeast?.("8.0")) {
    try {
      tg.downloadFile({ url: d.url, file_name: d.fileName });
      return;
    } catch { /* falls through to the link */ }
  }
  if (tg?.openLink) tg.openLink(d.url); else window.open(d.url, "_blank");
}

export async function sendJobToChat(api, jobId, button) {
  if (button) { button.disabled = true; button.dataset.label ??= button.textContent; button.textContent = "⏳ Отправляю…"; }
  try {
    const r = await api(`/jobs/${jobId}/send`, { method: "POST" });
    tg?.HapticFeedback?.notificationOccurred?.("success");
    say(r.asFile
      ? "Отправил в чат с ботом. Откройте видео там, нажмите ⋯ и «Сохранить видео», и оно появится в галерее."
      : "Файл больше 50 МБ, поэтому в чат пришла ссылка для скачивания.");
  } catch (e) {
    say(e.message === "Что-то пошло не так" ? "Не получилось отправить, попробуйте ещё раз." : e.message);
  } finally {
    if (button) { button.disabled = false; button.textContent = button.dataset.label; }
  }
}

/**
 * The buttons under a finished result: `#download` and `#sendChat` on the page; the file's line and
 * «📲 Сохранить в галерею» are added here. `file` is the server's file info (from /jobs/:id), when known.
 */
export function bindSaveButtons(api, getJobId, file, buildSec) {
  const dl = document.getElementById("download");
  const send = document.getElementById("sendChat");
  if (!dl) return;
  const isVideo = file ? file.ext === "mp4" : true;
  // The file's line sits in the player's top-left corner (over the «full screen» arrows, and does their job);
  // without a player on the page it is a quiet line above the buttons.
  const video = document.getElementById("resVideo");
  const badge = isVideo && video && !video.classList.contains("hidden") && file ? mountVideoBadge(video, file, buildLine(buildSec)) : null;
  let info = document.getElementById("fileInfo");
  if (!info) { info = document.createElement("div"); info.id = "fileInfo"; info.className = "fileinfo"; dl.before(info); }
  info.textContent = [fileLine(file), buildLine(buildSec)].filter(Boolean).join(" · ");
  info.classList.toggle("hidden", !file || Boolean(badge));
  if (!badge) document.getElementById("vBadge")?.classList.add("hidden");
  let gal = document.getElementById("saveGallery");
  if (!gal && isVideo && canShareVideo()) {
    gal = document.createElement("button"); gal.id = "saveGallery"; gal.type = "button"; gal.className = "primary";
    dl.before(gal);
  }
  const mb = fmtMb(file?.bytes);
  if (gal) {
    gal.classList.toggle("hidden", !isVideo);
    gal.textContent = gal.dataset.label = "📲 Сохранить в галерею";
    gal.onclick = (e) => { e.preventDefault(); const id = getJobId(); if (id) saveToGallery(api, id, gal); };
    const id = getJobId(); if (id && isVideo) prefetchVideo(api, id);
  }
  // With «В галерею» on top, «Скачать» becomes the second, quieter way (into «Файлы»).
  const useGal = gal && !gal.classList.contains("hidden");
  dl.className = useGal ? "secondary" : "primary";
  dl.textContent = `${useGal ? "⬇️ Скачать в «Файлы»" : file?.ext === "mp3" ? "⬇️ Скачать MP3" : "⬇️ Скачать на телефон"}${mb ? ` · ${mb}` : ""}`;
  dl.onclick = (e) => { e.preventDefault(); const id = getJobId(); if (id) saveJobFile(api, id); };
  if (send) send.onclick = (e) => { e.preventDefault(); const id = getJobId(); if (id) sendJobToChat(api, id, send); };
}
