// «Своя запись» (просьба Mi 2026-12-16): своя запись аята или отрывка (неизвестный чтец, сам читаю).
// Шторка снизу, как «Кто читает»: выбрать файл или записать голосом → файл идёт прямо в хранилище → сервер слушает,
// находит суру и аяты и режет запись на аяты → «Нашли: Ат-Тауба 128–129», имя чтеца, «Вырезать повторы» → «Готово»
// ставит эти аяты в шаг 1 и запись чтецом. Если сервер ошибся, аяты можно указать самому.
import { pushBack } from "../backstack.js";
import { recThemeBlock } from "./themes.js?v=20261216th";

const tg = () => globalThis.Telegram?.WebApp;
const haptic = () => tg()?.HapticFeedback?.selectionChanged?.();
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const svg = (path, cls) => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
const ICON_FILE = svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M10 17a1.6 1.6 0 1 1-1.6-1.6A1.6 1.6 0 0 1 10 17zm0 0v-6l4-1"/>', "or-ic");
const ICON_MIC = svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>', "or-ic");
const ICON_X = svg('<path d="M7 7l10 10M17 7L7 17"/>', "or-x");
const CHEV = svg('<path d="M9 6l6 6-6 6"/>', "rc-chev");
const ICON_NOTE = svg('<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>', "or-noteic");

/** Обложка записи квадратиком; без неё — нота на сером. */
export function coverThumb(url, cls = "or-thumb") {
  const t = el("span", cls);
  if (url) { const i = el("img"); i.src = url; i.alt = ""; t.append(i); }
  else t.innerHTML = ICON_NOTE;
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
  if (rec.status === "finding") return `Слушаю запись…${pct}`;
  if (rec.status === "cutting") return `Режу на аяты…${pct}`;
  return "";
}

let open = null;

/**
 * Шторка «Своя запись». `api(path, opts)` — запросы страницы; `surahs` — список сур из /config;
 * `onReady(rec)` — запись готова и выбрана (шторка закрывается сама).
 */
export function openOwnRec({ api, putFile, surahs, onReady, toast, themes = false }) {
  if (open) return;
  const root = el("div", "rc-sheet or-sheet");
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "Своя запись");
  const veil = el("div", "rc-veil");
  const box = el("div", "rc-box");
  const grab = el("div", "rc-grab");
  const head = el("div", "rc-head", "Своя запись");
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
  const pic = el("input");
  pic.type = "file";
  pic.accept = "image/*";
  pic.hidden = true;
  root.append(pic);

  let rec = null; // запись, с которой работаем
  let timer = null;
  let recorder = null;
  let list = [];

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
    scroll.innerHTML = "";
    const g = section("");
    row(g, { icon: ICON_FILE, text: "Выбрать файл", onClick: () => file.click() });
    const micRow = row(g, { icon: ICON_MIC, text: recorder ? "Стоп" : "Записать голосом", cls: recorder ? "or-rec" : "", onClick: toggleRecord });
    micRow.id = "orMic";
    note("Сервер сам узнает суру и аяты.");
    try {
      const r = await api("/quran/recs");
      list = r.recordings || [];
    } catch { list = []; }
    if (!list.length || rec) return;
    const lg = section("Мои записи");
    for (const x of list) {
      const label = x.status === "ready" ? rangesLabel(x.ranges, surahs) : x.status === "empty" ? "аяты не найдены" : x.status === "error" ? "ошибка" : "в работе";
      const b = row(lg, { text: x.title || x.name || x.nameAr || "Своя запись", hint: label, onClick: () => { rec = x; show(); if (x.status === "finding" || x.status === "cutting") poll(); } });
      const del = el("span", "or-del");
      del.innerHTML = ICON_X;
      del.setAttribute("role", "button");
      del.setAttribute("aria-label", "Удалить запись");
      del.onclick = async (e) => {
        e.stopPropagation();
        haptic();
        try { await api(`/quran/rec/${x.id}`, { method: "DELETE" }); b.remove(); } catch (err) { toast(err.message); }
      };
      b.prepend(coverThumb(x.cover, "or-thumb or-thumb-s"));
      b.append(del);
    }
  }

  file.onchange = () => { const f = file.files?.[0]; file.value = ""; if (f) upload(f, f.name); };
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
      const r = await api("/quran/rec", { method: "POST", body: JSON.stringify({ fileName: name, bytes: blob.size }) });
      await putFile(r.uploadUrl, blob, (p) => { st.querySelector(".rc-name").textContent = `Загружаю… ${Math.round(p * 100)} %`; bar(p); });
      rec = await api(`/quran/rec/${r.id}/start`, { method: "POST" });
      show();
      poll();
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
      if (rec && (rec.status === "finding" || rec.status === "cutting")) poll();
    }, POLL_MS);
  }
  function stopPoll() { clearTimeout(timer); timer = null; }

  function show() {
    if (!rec) return showPick();
    scroll.innerHTML = "";
    if (rec.status === "finding" || rec.status === "cutting") {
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
      row(g, { text: "Указать аяты самому", chev: true, onClick: () => showRanges([{ surah: 1, from: 1, to: 7 }]) });
      row(g, { text: "Другая запись", chev: true, onClick: showPick });
      return;
    }
    if (rec.status === "error") {
      note(rec.error || "Не получилось.", "or-strong");
      const g = section("");
      row(g, { text: "Попробовать ещё раз", onClick: async () => { try { rec = await api(`/quran/rec/${rec.id}/start`, { method: "POST" }); show(); poll(); } catch (e) { toast(e.message); } } });
      row(g, { text: "Другая запись", chev: true, onClick: showPick });
      return;
    }
    // Готово: обложка и название, что нашли, имя чтеца, повторы.
    const title = mediaHead(true);
    const found = section("Нашли");
    row(found, { text: rangesLabel(rec.ranges, surahs), cls: "or-found" });
    row(found, { text: "Не те аяты?", cls: "or-link", chev: true, onClick: () => showRanges(rec.ranges) });
    if (rec.lowConf?.length) note(`Проверьте на слух: ${rec.lowConf.slice(0, 8).join(", ")}`);
    // «Аяты по темам» (Mi 2026-12-16): тема находится сама по найденным аятам; кнопка «В коллекцию» под «Готово».
    const themeHost = el("div", "th-host");
    scroll.append(themeHost);
    const who = section("Чтец");
    const nameRu = input(who, rec.name, "Как подписать чтеца");
    const nameAr = input(who, rec.nameAr, "Имя по-арабски, если нужно", "rtl");
    const opt = section("");
    const sw = el("label", "rc-row or-switch");
    sw.append(el("span", "rc-name", "Вырезать повторы"));
    const cb = el("input");
    cb.type = "checkbox";
    cb.className = "switch";
    cb.checked = !rec.keepRepeats;
    sw.append(cb);
    cb.onchange = async () => {
      haptic();
      try { rec = await api(`/quran/rec/${rec.id}`, { method: "PUT", body: JSON.stringify({ keepRepeats: !cb.checked, name: nameRu.value, nameAr: nameAr.value, title: title.value }) }); show(); poll(); }
      catch (e) { toast(e.message); cb.checked = !cb.checked; }
    };
    opt.append(sw);
    const done = el("button", "or-done", "Готово");
    done.type = "button";
    done.onclick = async () => {
      haptic();
      done.disabled = true;
      try {
        const r = await api(`/quran/rec/${rec.id}`, { method: "PUT", body: JSON.stringify({ name: nameRu.value, nameAr: nameAr.value, title: title.value }) });
        close();
        onReady(r);
      } catch (e) { toast(e.message); done.disabled = false; }
    };
    scroll.append(done);
    if (themes) {
      const collectHost = el("div", "th-host");
      scroll.append(collectHost);
      recThemeBlock({ api, rec, surahs, toast, themeHost, collectHost });
    }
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

  // ---------- аяты самому ----------
  function showRanges(start) {
    stopPoll();
    scroll.innerHTML = "";
    const rs = (start?.length ? start : [{ surah: 1, from: 1, to: 7 }]).map((r) => ({ ...r }));
    const draw = () => {
      scroll.innerHTML = "";
      rs.forEach((r, i) => {
        const g = section(rs.length > 1 ? `Отрывок ${i + 1}` : "Какие аяты в записи");
        const max = () => surahs[r.surah - 1]?.ayahs ?? 1;
        const sel = (label, items, value, onChange) => {
          const w = el("label", "rc-row or-pick");
          w.append(el("span", "rc-name", label));
          const s = el("select");
          for (const [v, t] of items) { const o = el("option", "", t); o.value = String(v); s.append(o); }
          s.value = String(value);
          s.onchange = () => { haptic(); onChange(Number(s.value)); draw(); };
          w.append(s);
          g.append(w);
        };
        sel("Сура", surahs.map((s) => [s.n, `${s.n}. ${s.name}`]), r.surah, (v) => { r.surah = v; r.from = 1; r.to = Math.min(max(), 7); });
        const nums = (a) => Array.from({ length: max() - a + 1 }, (_, k) => [a + k, String(a + k)]);
        sel("С аята", nums(1), r.from, (v) => { r.from = v; if (r.to < v) r.to = v; });
        sel("По аят", nums(r.from), r.to, (v) => { r.to = v; });
        if (rs.length > 1) row(g, { text: "Убрать отрывок", cls: "or-link", onClick: () => { rs.splice(i, 1); draw(); } });
      });
      const g = section("");
      if (rs.length < 6) row(g, { text: "＋ ещё отрывок", cls: "or-link", onClick: () => { rs.push({ surah: rs[rs.length - 1].surah, from: 1, to: 1 }); draw(); } });
      const go = el("button", "or-done", "Нарезать по этим аятам");
      go.type = "button";
      go.onclick = async () => {
        haptic();
        try { rec = await api(`/quran/rec/${rec.id}`, { method: "PUT", body: JSON.stringify({ ranges: rs }) }); show(); poll(); }
        catch (e) { toast(e.message); }
      };
      scroll.append(go);
      const back = el("button", "or-plain", "Отмена");
      back.type = "button";
      back.onclick = () => { show(); if (rec.status === "finding" || rec.status === "cutting") poll(); };
      scroll.append(back);
    };
    draw();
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

  function close() {
    if (open !== root) return;
    open = null;
    stopPoll();
    if (recorder) { try { recorder.onstop = null; recorder.stop(); recorder.stream?.getTracks().forEach((t) => t.stop()); } catch { /* уже остановлена */ } recorder = null; }
    release();
    root.classList.remove("in");
    document.body.classList.remove("noscroll");
    setTimeout(() => root.remove(), 200);
  }
  open = root;
  showPick();
}
