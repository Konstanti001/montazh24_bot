// «Чтецы» в админке (Mi 2026-12-15): свои чтецы целыми сурами.
// Выбрать сразу много файлов (хоть все 114 сур), страница сама узнаёт суру по имени файла, неузнанные и повторы
// подсвечены, суру можно поправить списком. Файлы уходят частями по 16 МБ прямо в хранилище (до 1 ГБ на файл);
// оборванную загрузку можно продолжить тем же файлом. Потом сервер по одной режет суры на аяты, статус виден здесь.
// Файл джуза (Mi 2026-12-16, «Juz 18.mp3»): сервер размечает весь джуз и берёт из него суры, которых у чтеца нет
// отдельными файлами. Сура на стыке двух джузов (25 = джуз 18 + 19) готова, когда загружены оба.
// Общие помощники (api, el, $, alertMsg, confirmMsg) приходят из admin.js.
(function () {
  // `direct` — чтец, на котором страницу открыли из «Кто читает»: «Назад» от него ведёт сразу обратно, а не к списку.
  const R = { id: null, data: null, picked: [], uploading: false, timer: null, direct: null };
  const MB = 1048576;
  const fmtMb = (b) => (b >= 1024 * MB ? `${(b / 1024 / MB).toFixed(1)} ГБ` : `${Math.max(0.1, b / MB).toFixed(b < 10 * MB ? 1 : 0)} МБ`);
  const fmtMin = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} ч ${Math.round((s % 3600) / 60)} мин` : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`);
  const STATUS = { uploading: "Загружается", waiting: "В очереди", aligning: "Режется на аяты", ready: "Готово", partial: "Не все аяты", error: "Ошибка" };
  const isJuz = (n) => n > 200 && n <= 230;
  const ayahWord = (n) => (n % 10 === 1 && n % 100 !== 11 ? "аят" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "аята" : "аятов");

  window.loadReciters = async function loadReciters() {
    clearTimeout(R.timer);
    if (R.id) return openReciter(R.id);
    $("rcList").classList.remove("hidden");
    $("rcOne").classList.add("hidden");
    const box = $("reciters");
    try {
      const { reciters } = await api("/reciters");
      box.replaceChildren();
      if (!reciters.length) box.append(el("li", "muted", "Своих чтецов пока нет. Добавьте первого и загрузите его суры."));
      for (const r of reciters) {
        const li = el("li", "urow");
        if (r.cover) { const im = el("img", "rthumb"); im.src = r.cover; im.alt = ""; li.append(im); }
        const mid = el("div", "mid");
        mid.append(el("div", "name", r.name));
        const parts = [`${r.ready} из 114 сур готово`];
        if (r.queued) parts.push(`${r.queued} в очереди`);
        if (r.failed) parts.push(`${r.failed} с ошибкой`);
        mid.append(el("div", "muted", parts.join(" · ")));
        li.append(mid, el("div", "right", `${r.public ? "Видят все" : "Только админы"}\n${fmtMb(r.bytes)}`));
        li.onclick = () => openReciter(r.id);
        box.append(li);
      }
    } catch (e) { box.replaceChildren(el("li", "muted", `Не загрузилось: ${e.message}`)); }
  };

  async function addReciter() {
    const name = $("rcNewName").value.trim();
    if (name.length < 2) return alertMsg("Напишите имя чтеца");
    try {
      const { id } = await api("/reciters", { method: "POST", body: JSON.stringify({ name, nameAr: $("rcNewAr").value.trim() }) });
      $("rcNewName").value = ""; $("rcNewAr").value = "";
      openReciter(id);
    } catch (e) { alertMsg(`Не получилось: ${e.message}`); }
  }

  async function openReciter(id) {
    clearTimeout(R.timer);
    R.id = id;
    $("rcList").classList.add("hidden");
    $("rcOne").classList.remove("hidden");
    try {
      R.data = await api(`/reciters/${encodeURIComponent(id)}`);
    } catch (e) { return alertMsg(`Не загрузилось: ${e.message}`); }
    const r = R.data.reciter;
    if (document.activeElement !== $("rcName")) $("rcName").value = r.name;
    if (document.activeElement !== $("rcAr")) $("rcAr").value = r.nameAr;
    if (document.activeElement !== $("rcEn")) $("rcEn").value = r.nameEn || "";
    paintSave();
    $("rcPublic").checked = r.public;
    fillMeta();
    paintSurahs();
    paintPicked();
    // While something is in line or being cut, look again in a while.
    if (R.data.surahs.some((s) => s.status === "waiting" || s.status === "aligning")) R.timer = setTimeout(() => R.id === id && !R.uploading && openReciter(id), 10_000);
  }

  function paintSurahs() {
    const list = $("rcSurahs");
    list.replaceChildren();
    const rows = R.data.surahs;
    const ready = rows.filter((s) => !s.juz && s.status === "ready");
    const sec = ready.reduce((a, s) => a + (s.duration || 0), 0);
    $("rcSum").textContent = rows.length ? `${ready.length} из 114 сур готово${sec ? ` · ${fmtMin(sec)} чтения` : ""}` : "Суры ещё не загружены";
    let juzHead = false;
    for (const s of rows) {
      if (s.juz && !juzHead) { juzHead = true; list.append(el("li", "rs muted", "Файлы джузов: из них взяты суры, которых нет отдельными файлами")); }
      const li = el("li", "rs");
      const head = el("div", "row");
      head.append(el("span", "name", `${s.surah}. ${s.name}`));
      const st = el("span", `st ${s.status}`, s.status === "aligning" ? `${STATUS.aligning} ${Math.round((s.progress || 0) * 100)} %` : STATUS[s.status] || s.status);
      head.append(st);
      li.append(head);
      const file = s.fromJuz ? `взята из: ${s.file}` : s.file ? `${s.file} · ${fmtMb(s.bytes)}` : "";
      const note = [`${s.ayahs} ${ayahWord(s.ayahs)}`, file, s.duration ? fmtMin(s.duration) : ""].filter(Boolean).join(" · ");
      li.append(el("div", "muted", note));
      if (s.status === "partial") li.append(el("div", "drop", `Есть ${s.have} из ${s.ayahs}. Остальные аяты в джузе ${(s.needJuz || []).join(", ")}: загрузите его файл`));
      if (s.juz && s.status === "ready") li.append(el("div", "muted", s.error || (s.have ? `Взято ${s.have} ${ayahWord(s.have)} для сур, которых не было` : "")));
      if (s.status === "aligning" || s.status === "uploading") {
        const bar = el("div", "bar"); const i = el("i"); i.style.width = `${Math.round((s.progress || 0) * 100)}%`; bar.append(i); li.append(bar);
      }
      if (s.status === "error" && s.error) li.append(el("div", "drop", s.error));
      if (s.status === "ready" && s.lowConf?.length) li.append(el("div", "muted", `Послушать аяты: ${s.lowConf.slice(0, 20).join(", ")}${s.lowConf.length > 20 ? "…" : ""} (разметка не уверена)`));
      if (!s.juz && s.caption) li.append(titleLine(s));
      const acts = el("div", "acts");
      if ((s.status === "ready" || s.status === "error") && !s.fromJuz) {
        const again = el("button", "link", "Нарезать заново");
        again.onclick = async () => { if (!(await confirmMsg(`Нарезать «${s.name}» заново? Сура встанет в конец очереди.`))) return; try { await api(`/reciters/${encodeURIComponent(R.id)}/surahs/${s.surah}/realign`, { method: "POST" }); openReciter(R.id); } catch (e) { alertMsg(e.message); } };
        acts.append(again);
      }
      if (s.mp3 && s.status !== "uploading") {
        const dl = el("button", "link", "MP3 с данными");
        dl.onclick = async () => { try { const { url } = await api(`/reciters/${encodeURIComponent(R.id)}/surahs/${s.surah}/file?tagged=1`); openOutside(url); } catch (e) { alertMsg(e.message); } };
        acts.append(dl);
      }
      if (s.status !== "uploading") {
        const play = el("button", "link", s.juz || s.fromJuz ? "Файл джуза" : "Файл суры");
        play.onclick = async () => { try { const { url } = await api(`/reciters/${encodeURIComponent(R.id)}/surahs/${s.surah}/file`); openOutside(url); } catch (e) { alertMsg(e.message); } };
        acts.append(play);
      }
      if (acts.childElementCount) li.append(acts);
      list.append(li);
    }
  }

  // ---------- picked files ----------

  async function pickFiles(files) {
    const list = [...files];
    if (!list.length) return;
    let match = { surahs: [], types: [] };
    try { match = await api("/reciters/match", { method: "POST", body: JSON.stringify({ names: list.map((f) => f.name) }) }); } catch { /* the admin picks by hand */ }
    R.picked = list.map((f, i) => ({ file: f, surah: match.surahs[i] || 0, okType: match.types[i] !== false, state: "", pct: 0 }))
      .sort((a, b) => (a.surah || 999) - (b.surah || 999));
    paintPicked();
  }

  function problems() {
    const seen = new Map();
    for (const p of R.picked) if (p.surah) seen.set(p.surah, (seen.get(p.surah) || 0) + 1);
    return R.picked.map((p) => (!p.okType ? "Не звуковой файл" : !p.surah ? "Не узнал суру: выберите суру или джуз" : seen.get(p.surah) > 1 ? (isJuz(p.surah) ? "Этот джуз выбран дважды" : "Эта сура выбрана дважды") : ""));
  }

  /** What a juz file will give: its surahs the reciter has no file of their own for (as the server decides). */
  function juzGives(unit) {
    const j = (R.data.juz || []).find((x) => x.n === unit);
    if (!j) return "";
    const own = new Set((R.data.surahs || []).filter((s) => !s.juz && !s.fromJuz && s.status !== "error").map((s) => s.surah));
    const picked = new Set(R.picked.filter((p) => p.surah && !isJuz(p.surah)).map((p) => p.surah));
    const take = j.parts.filter((x) => !own.has(x.surah) && !picked.has(x.surah));
    if (!take.length) return "Все суры этого джуза уже есть отдельными файлами: из него ничего не возьмём";
    const names = new Map(R.data.names.map((n) => [n.n, n.name]));
    return `Возьмём: ${take.map((x) => `${x.surah}. ${names.get(x.surah)}${x.from > 1 || x.to < x.all ? ` (аяты ${x.from}–${x.to})` : ""}`).join(", ")}`;
  }

  function paintPicked() {
    const box = $("rcPicked");
    box.replaceChildren();
    $("rcPickBox").classList.toggle("hidden", !R.picked.length);
    if (!R.picked.length) return;
    const probs = problems();
    const have = new Map((R.data?.surahs || []).map((s) => [s.surah, s.status]));
    const total = R.picked.reduce((a, p) => a + p.file.size, 0);
    $("rcPickSum").textContent = `${R.picked.length} файлов · ${fmtMb(total)}`;
    R.picked.forEach((p, i) => {
      const li = el("li", "pk");
      const top = el("div", "row");
      top.append(el("span", "fname", p.file.name), el("span", "muted", fmtMb(p.file.size)));
      li.append(top);
      const sel = el("select");
      sel.append(new Option("Сура или джуз…", "0"));
      const gs = el("optgroup"); gs.label = "Суры";
      for (const n of R.data.names) gs.append(new Option(`${n.n}. ${n.name}`, String(n.n)));
      const gj = el("optgroup"); gj.label = "Джузы";
      for (const j of R.data.juz || []) gj.append(new Option(j.name, String(j.n)));
      sel.append(gs, gj);
      sel.value = String(p.surah || 0);
      sel.disabled = R.uploading;
      sel.onchange = () => { p.surah = Number(sel.value); paintPicked(); };
      const rm = el("button", "link", "Убрать");
      rm.disabled = R.uploading;
      rm.onclick = () => { R.picked.splice(i, 1); paintPicked(); };
      const line = el("div", "row"); line.append(sel, rm); li.append(line);
      const was = have.get(p.surah) && have.get(p.surah) !== "uploading";
      const note = p.state || probs[i] || (isJuz(p.surah) ? `${was ? "Заменит уже загруженный джуз. " : ""}${juzGives(p.surah)}` : was ? "Заменит уже загруженную суру" : "");
      if (note) li.append(el("div", probs[i] && !p.state ? "drop" : "muted", note));
      if (p.pct > 0 && p.pct < 1) { const bar = el("div", "bar"); const b = el("i"); b.style.width = `${Math.round(p.pct * 100)}%`; bar.append(b); li.append(bar); }
      box.append(li);
    });
    const bad = probs.filter(Boolean).length;
    const btn = $("rcUpload");
    btn.disabled = R.uploading || bad > 0;
    btn.textContent = R.uploading ? "Загружаю…" : bad ? `Поправьте ${bad} ${bad === 1 ? "файл" : "файла"}` : `Загрузить ${R.picked.length} ${R.picked.length === 1 ? "файл" : "файлов"}`;
  }

  /** One part with retries; progress of the bytes for the file's bar. */
  function putPart(url, blob, onBytes) {
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open("PUT", url);
      x.upload.onprogress = (e) => onBytes(e.loaded);
      x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error(`HTTP ${x.status}`)));
      x.onerror = () => reject(new Error("нет связи"));
      x.send(blob);
    });
  }

  async function sendParts(p, start) {
    const size = p.file.size, ps = start.partSize;
    const todo = Object.keys(start.links).map(Number).sort((a, b) => a - b);
    const sent = new Map(); // part → bytes sent
    const already = (start.parts - todo.length) * ps;
    const show = () => { p.pct = Math.min(0.999, (already + [...sent.values()].reduce((a, b) => a + b, 0)) / size); paintPicked(); };
    let next = 0;
    const worker = async () => {
      while (next < todo.length) {
        const n = todo[next++];
        const blob = p.file.slice((n - 1) * ps, Math.min(size, n * ps));
        for (let attempt = 0; ; attempt++) {
          try { await putPart(start.links[n], blob, (b) => { sent.set(n, b); show(); }); sent.set(n, blob.size); show(); break; }
          catch (e) { if (attempt >= 4) throw e; await new Promise((r) => setTimeout(r, 2000 * (attempt + 1))); }
        }
      }
    };
    await Promise.all([0, 1, 2].map(worker));
  }

  async function uploadOne(p) {
    const path = `/reciters/${encodeURIComponent(R.id)}/uploads`;
    p.state = "Готовлю…"; paintPicked();
    let start = await api(path, { method: "POST", body: JSON.stringify({ surah: p.surah, fileName: p.file.name, size: p.file.size }) });
    p.state = "";
    for (let round = 0; round < 3; round++) {
      await sendParts(p, start);
      try {
        await api(`${path}/${p.surah}/complete`, { method: "POST" });
        p.pct = 1; p.state = isJuz(p.surah) ? "Загружено, джуз в очереди на нарезку" : "Загружено, сура в очереди на нарезку"; paintPicked();
        return;
      } catch (e) {
        if (e.status !== 409) throw e;
        // Some parts did not arrive: ask again, only those are sent.
        start = await api(path, { method: "POST", body: JSON.stringify({ surah: p.surah, fileName: p.file.name, size: p.file.size }) });
      }
    }
    throw new Error("часть файла не дошла");
  }

  async function uploadAll() {
    if (R.uploading || problems().some(Boolean)) return;
    R.uploading = true;
    clearTimeout(R.timer);
    tg?.enableClosingConfirmation?.();
    let lock = null;
    try { lock = await navigator.wakeLock?.request?.("screen"); } catch { /* not on this phone */ }
    paintPicked();
    let fails = 0;
    for (const p of R.picked) {
      if (p.pct >= 1) continue;
      try { await uploadOne(p); } catch (e) { fails++; p.state = `Не загрузилось: ${e.message}. Нажмите «Загрузить» ещё раз, продолжит с места обрыва.`; p.pct = 0; paintPicked(); }
    }
    R.uploading = false;
    try { await lock?.release?.(); } catch {}
    tg?.disableClosingConfirmation?.();
    if (!fails) { R.picked = []; tg?.HapticFeedback?.notificationOccurred?.("success"); }
    openReciter(R.id);
  }


  // ---------- данные записей (Mi 2026-12-20) ----------
  // Как подписан каждый файл суры (название, кто читает, альбом) и какая у него обложка. Задаётся на всего чтеца и
  // расходится по всем сурам: «MP3 с данными» здесь, MP3 от бота, «Кто читает». Наша обложка — одобренная Mi
  // «Дорожка» (2026-12-17): графит, золотая звуковая дорожка, номер и название суры, имя чтеца. Её рисует эта страница
  // для каждой суры и шлёт в хранилище; шрифты Inter и Amiri, как в примерке.

  const FORMS = [["name", "Аль-Бакара"], ["num", "2. Аль-Бакара"], ["sura", "Сура 2 · Аль-Бакара"], ["file", "Как в самом файле"]];
  const M = { for: null, lang: "ru", form: "name", cover: "", oneImg: null, busy: false };
  const fontsReady = () => Promise.all([
    document.fonts.load('600 96px "Inter"', "АаBb"), document.fonts.load('500 32px "Inter"', "Аа"), document.fonts.load('400 30px "Inter"', "@a"),
    document.fonts.load('700 96px "Amiri"', "ب"),
  ]).catch(() => undefined);

  function artistName() {
    const n = { ru: $("rcName").value.trim(), ar: $("rcAr").value.trim(), en: $("rcEn").value.trim() };
    return n[M.lang] || n.ru || n.en || n.ar;
  }
  const albumName = () => $("rcAlbum").value.trim() || R.data.lang[M.lang].album;
  const surahName = (n) => R.data.lang[M.lang].names[n - 1];
  /** Название файла суры по выбранному виду (как ownSurahTitle на сервере). */
  function titleOf(s) {
    if (s.title) return s.title;
    if (M.form === "file" && s.fileTags?.title) return s.fileTags.title;
    const name = surahName(s.surah);
    if (M.form === "num") return `${s.surah}. ${name}`;
    if (M.form === "sura") return M.lang === "ar" ? `سورة ${name}` : M.lang === "en" ? `Surah ${s.surah} · ${name}` : `Сура ${s.surah} · ${name}`;
    return name;
  }
  const surahRows = () => (R.data?.surahs || []).filter((s) => !s.juz && s.status !== "uploading");
  const sample = () => surahRows()[0] || { surah: 1, title: "", fileTags: null };

  function fillMeta() {
    const r = R.data.reciter;
    if (M.busy) return;
    // Страница перечитывает чтеца каждые 10 с, пока режутся суры: не сбрасывать то, что админ ещё не применил.
    if (M.for === r.id) { paintMeta(); return; }
    M.for = r.id;
    if (document.activeElement !== $("rcAlbum")) $("rcAlbum").value = r.album || "";
    M.lang = r.lang; M.form = r.titleForm; M.cover = r.coverMode; M.oneImg = null;
    paintMeta();
  }

  function paintMeta() {
    for (const b of $("rcLang").children) b.classList.toggle("on", b.dataset.v === M.lang);
    for (const b of $("rcCover").children) b.classList.toggle("on", b.dataset.v === M.cover);
    const sel = $("rcForm");
    if (!sel.options.length) for (const [v, t] of FORMS) { const o = document.createElement("option"); o.value = v; o.textContent = t; sel.append(o); }
    // Примеры в списке — на выбранном языке.
    const ex = (f) => { const keep = M.form; M.form = f; const t = titleOf({ surah: 2, title: "" }); M.form = keep; return t; };
    for (const o of sel.options) o.textContent = o.value === "file" ? "Как в самом файле" : ex(o.value);
    sel.value = M.form;
    $("rcAlbum").placeholder = R.data.lang[M.lang].album;
    const s = sample();
    $("rcPrevTitle").textContent = titleOf(s);
    $("rcPrevArtist").textContent = artistName();
    $("rcPrevAlbum").textContent = albumName();
    paintCoverPreview(s);
    const rows = surahRows();
    const withCover = rows.filter((x) => x.fileTags?.cover).length;
    const stale = rows.filter((x) => !x.coverOk).length;
    const note = $("rcCoverNote");
    note.textContent = M.cover === "ours" ? "Для каждой суры своя: номер, название и имя чтеца, как в утверждённом образце."
      : M.cover === "one" ? (M.oneImg ? "Эта картинка встанет на все суры." : R.data.reciter.coverMode === "one" && R.data.reciter.cover ? "Нажмите «Одна картинка на все» ещё раз, чтобы выбрать другую." : "Выберите картинку: она встанет на все суры.")
      : M.cover === "files" ? (rows.some((x) => !x.fileTags) ? "Возьмём картинку, вшитую в каждый файл. Сначала прочитаем файлы." : `Картинка есть в ${withCover} из ${rows.length} файлов, у остальных обложки не будет.`)
      : "Файлы будут без обложки.";
    const saved = R.data.reciter;
    const dirty = saved.lang !== M.lang || saved.titleForm !== M.form || saved.coverMode !== M.cover || (saved.nameEn || "") !== $("rcEn").value.trim()
      || (saved.album || "") !== $("rcAlbum").value.trim() || Boolean(M.oneImg) || (M.cover === "ours" && stale > 0);
    $("rcApply").disabled = M.busy || !rows.length && M.cover === "ours";
    $("rcApplyNote").textContent = M.busy ? $("rcApplyNote").textContent
      : M.cover === "ours" && stale && !dirty ? "" : M.cover === "ours" && stale ? `Обложку нужно нарисовать для ${stale} ${stale === 1 ? "суры" : "сур"}.` : dirty ? "Изменения ещё не применены." : "";
  }

  let previewTimer = null;
  function paintCoverPreview(s) {
    clearTimeout(previewTimer);
    const box = $("rcCoverPrev");
    if (M.cover === "ours") {
      previewTimer = setTimeout(async () => {
        await fontsReady();
        const c = drawTrack(coverText(s.surah));
        box.replaceChildren(c);
      }, 60);
      return;
    }
    if (M.cover === "one") {
      if (M.oneImg) { const c = squareCanvas(M.oneImg, 192); box.replaceChildren(c); return; }
      if (R.data.reciter.coverMode === "one" && R.data.reciter.cover) { const im = el("img"); im.src = R.data.reciter.cover; im.alt = ""; box.replaceChildren(im); return; }
    }
    box.replaceChildren();
  }

  /** Тексты обложки суры (n ≥ 1) или самого чтеца (0). */
  function coverText(n) {
    if (!n) {
      const label = M.lang === "ar" ? "قارئ القرآن" : M.lang === "en" ? "Quran reciter" : "Чтец Корана";
      return { label, title: artistName() || "—", artist: albumName(), seed: 7 };
    }
    return { label: R.data.lang[M.lang].labels[n - 1], title: surahName(n), artist: artistName(), seed: n };
  }

  /** Обложка «Дорожка» 1000×1000 (размеры из примерки 2026-12-17). */
  function drawTrack(t) {
    const W = 1000, P = 84, c = document.createElement("canvas");
    c.width = W; c.height = W;
    const g = c.getContext("2d");
    const bg = g.createRadialGradient(500, 360, 0, 500, 360, 780);
    bg.addColorStop(0, "#25262e"); bg.addColorStop(1, "#0f1013");
    g.fillStyle = bg; g.fillRect(0, 0, W, W);
    const rtl = M.lang === "ar";
    const face = (w, px) => (rtl ? `700 ${Math.round(px * 1.08)}px "Amiri", "Inter", sans-serif` : `${w} ${px}px "Inter", sans-serif`);
    const put = (text, y, w, px, color, minPx) => {
      let size = px;
      g.font = face(w, size);
      while (g.measureText(text).width > W - 2 * P && size > minPx) { size -= 2; g.font = face(w, size); }
      g.fillStyle = color;
      g.direction = rtl ? "rtl" : "ltr";
      g.textAlign = rtl ? "right" : "left";
      // Не влезло и на самом мелком: две строки по словам.
      if (g.measureText(text).width > W - 2 * P) {
        const words = text.split(" "); let a = "";
        for (let i = 0; i < words.length; i++) { const tryA = a ? `${a} ${words[i]}` : words[i]; if (g.measureText(tryA).width > W - 2 * P && a) { g.fillText(a, rtl ? W - P : P, y - size * 0.6); g.fillText(words.slice(i).join(" "), rtl ? W - P : P, y + size * 0.45); return; } a = tryA; }
      }
      g.fillText(text, rtl ? W - P : P, y);
    };
    put(t.label, 124, 500, 32, "#d4b26e", 22);
    put(t.title, 242, 600, 96, "#f3eee4", 60);
    // Звуковая дорожка: 41 полоска, выше к середине, у каждой суры свой узор.
    let x = t.seed * 2654435761 >>> 0;
    const rnd = () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
    const N = 41, bw = 10, step = (W - 2 * P - bw) / (N - 1), cy = 525;
    const gold = g.createLinearGradient(0, cy - 115, 0, cy + 115);
    gold.addColorStop(0, "#f3d48e"); gold.addColorStop(0.5, "#d6aa5a"); gold.addColorStop(1, "#a87b34");
    g.fillStyle = gold;
    for (let i = 0; i < N; i++) {
      const e = 0.22 + 0.78 * Math.pow(Math.sin(Math.PI * (i / (N - 1))), 1.2);
      const h = 36 + 186 * e * (0.5 + 0.5 * rnd());
      g.beginPath(); g.roundRect(P + i * step, cy - h / 2, bw, h, bw / 2); g.fill();
    }
    put(t.artist, 818, 500, 40, "#ece7dd", 26);
    g.fillStyle = "rgba(255,255,255,0.13)"; g.fillRect(P, 857, W - 2 * P, 2);
    // Подпись сервиса: маленькая дорожка и имя бота, всегда слева.
    g.fillStyle = "#d4b26e";
    [10, 18, 26, 16, 8].forEach((h, i) => { g.beginPath(); g.roundRect(P + i * 6, 902 - h / 2, 3, h, 1.5); g.fill(); });
    g.direction = "ltr"; g.textAlign = "left"; g.font = '400 30px "Inter", sans-serif'; g.fillStyle = "#bdb9b0";
    g.fillText("@montazh24_bot", P + 44, 913);
    return c;
  }

  /** Своя картинка, обрезанная по центру в квадрат. */
  function squareCanvas(img, size) {
    const c = document.createElement("canvas"); c.width = size; c.height = size;
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height, m = Math.min(w, h);
    const g = c.getContext("2d"); g.imageSmoothingQuality = "high";
    g.drawImage(img, (w - m) / 2, (h - m) / 2, m, m, 0, 0, size, size);
    return c;
  }
  function shrink(c, size) {
    const t = document.createElement("canvas"); t.width = size; t.height = size;
    const g = t.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(c, 0, 0, size, size);
    return t;
  }
  const jpeg = (c, q) => new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("картинка не получилась"))), "image/jpeg", q));
  async function putJpeg(url, blob) {
    const r = await fetch(url, { method: "PUT", body: blob, headers: { "Content-Type": "image/jpeg" } });
    if (!r.ok) throw new Error(`хранилище ответило ${r.status}`);
  }

  function metaChanged() { if (R.data) paintMeta(); }

  async function readTags(again) {
    const note = $("rcTagsNote");
    let first = again;
    for (;;) {
      const r = await api(`/reciters/${encodeURIComponent(R.id)}/tags`, { method: "POST", body: JSON.stringify({ again: first }) });
      first = false;
      note.textContent = r.left ? `Читаю файлы… осталось ${r.left}` : "";
      if (!r.left) break;
    }
    R.data = await api(`/reciters/${encodeURIComponent(R.id)}`);
  }

  /** Что вшито в файлах: чаще всего встречающиеся «кто читает» и альбом, сколько файлов с картинкой. */
  function paintTagsSummary() {
    const rows = surahRows(), box = $("rcTagsNote");
    box.replaceChildren();
    const top = (key) => { const m = new Map(); for (const s of rows) { const v = s.fileTags?.[key]; if (v) m.set(v, (m.get(v) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1]); };
    const artists = top("artist"), albums = top("album"), titled = rows.filter((s) => s.fileTags?.title).length, pics = rows.filter((s) => s.fileTags?.cover).length;
    if (!artists.length && !albums.length && !titled && !pics) { box.textContent = "В файлах ничего не вшито."; return; }
    const lines = [];
    if (artists.length) lines.push(`Кто читает: ${artists.slice(0, 3).map(([v, n]) => `«${v}» (${n})`).join(", ")}`);
    if (albums.length) lines.push(`Альбом: ${albums.slice(0, 2).map(([v, n]) => `«${v}» (${n})`).join(", ")}`);
    lines.push(`Название есть в ${titled} из ${rows.length}, картинка в ${pics}. Названия из файлов видны у каждой суры ниже.`);
    for (const l of lines) box.append(el("span", "", l), document.createElement("br"));
    if (artists.length) {
      const v = artists[0][0];
      const b = el("button", "link", `Взять имя «${v}»`);
      b.onclick = () => {
        const f = /[\u0600-\u06ff]/.test(v) ? "rcAr" : /[а-яё]/i.test(v) ? "rcName" : "rcEn";
        $(f).value = v.slice(0, 60);
        saveNames();
        paintMeta();
      };
      box.append(b);
    }
  }

  async function translateName() {
    const src = $("rcName").value.trim() || $("rcAr").value.trim() || $("rcEn").value.trim();
    if (src.length < 2) return alertMsg("Напишите имя хотя бы на одном языке");
    const btn = $("rcTr"); btn.disabled = true; btn.textContent = "Перевожу…";
    try {
      const t = await api(`/reciters/${encodeURIComponent(R.id)}/translate`, { method: "POST", body: JSON.stringify({ name: src }) });
      const fields = [["rcName", t.ru], ["rcAr", t.ar], ["rcEn", t.en]].filter(([, v]) => v);
      const empty = fields.filter(([f]) => !$(f).value.trim());
      const changes = empty.length ? empty : fields.filter(([f, v]) => $(f).value.trim() !== v && $(f).value.trim() !== src);
      if (!empty.length && changes.length && !(await confirmMsg(`Заменить имя?\n${changes.map(([, v]) => v).join("\n")}`))) return;
      for (const [f, v] of changes) $(f).value = v;
      await api(`/reciters/${encodeURIComponent(R.id)}`, { method: "PATCH", body: JSON.stringify({ name: $("rcName").value, nameAr: $("rcAr").value, nameEn: $("rcEn").value }) });
      Object.assign(R.data.reciter, { name: $("rcName").value.trim(), nameAr: $("rcAr").value.trim(), nameEn: $("rcEn").value.trim() });
      paintSave();
      paintMeta();
      askRenames(R.id);
    } catch (e) { alertMsg(e.message); }
    finally { btn.disabled = false; btn.textContent = "Перевести имя на другие языки"; }
  }

  /** «Применить ко всем сурам»: сохранить подписи, нарисовать и отправить обложки. */
  async function applyMeta() {
    if (M.busy) return;
    if (M.cover === "one" && !M.oneImg && !(R.data.reciter.coverMode === "one" && R.data.reciter.cover)) { $("rcCoverFile").click(); return; }
    M.busy = true;
    const bar = $("rcApplyBar"), note = $("rcApplyNote");
    const step = (text, frac) => { note.textContent = text; bar.classList.toggle("hidden", frac == null); if (frac != null) bar.firstElementChild.style.width = `${Math.round(frac * 100)}%`; };
    $("rcApply").disabled = true;
    let lock = null;
    try {
      try { lock = await navigator.wakeLock?.request?.("screen"); } catch { /* not on this phone */ }
      const id = encodeURIComponent(R.id);
      const keepCover = M.cover === "ours" || M.cover === "one" ? R.data.reciter.coverMode : M.cover;
      await api(`/reciters/${id}`, { method: "PATCH", body: JSON.stringify({
        name: $("rcName").value, nameAr: $("rcAr").value, nameEn: $("rcEn").value, album: $("rcAlbum").value, lang: M.lang, titleForm: M.form,
        // Наша или одна картинка включаются, когда картинки дошли (covers/done), до этого остаются прежние.
        coverMode: keepCover,
      }) });
      if (M.cover === "ours") {
        const rows = surahRows();
        step("Рисую обложки…", 0);
        await fontsReady();
        const { stamp, links } = await api(`/reciters/${id}/covers`, { method: "POST", body: JSON.stringify({ surahs: rows.map((s) => s.surah) }) });
        const todo = [0, ...rows.map((s) => s.surah)];
        let done = 0;
        const work = async () => {
          for (let n = todo.shift(); n !== undefined; n = todo.shift()) {
            const big = drawTrack(coverText(n));
            await putJpeg(links[n].big, await jpeg(big, 0.9));
            await putJpeg(links[n].thumb, await jpeg(shrink(big, 320), 0.85));
            done++; step(`Обложки: ${done} из ${rows.length + 1}`, done / (rows.length + 1));
          }
        };
        await Promise.all([work(), work(), work(), work()]);
        await api(`/reciters/${id}/covers/done`, { method: "POST", body: JSON.stringify({ stamp, surahs: rows.map((s) => s.surah), mode: "ours" }) });
      } else if (M.cover === "one" && M.oneImg) {
        step("Отправляю картинку…", 0.3);
        const { stamp, links } = await api(`/reciters/${id}/covers`, { method: "POST", body: JSON.stringify({ surahs: [] }) });
        await putJpeg(links[0].big, await jpeg(squareCanvas(M.oneImg, 1000), 0.9));
        await putJpeg(links[0].thumb, await jpeg(squareCanvas(M.oneImg, 320), 0.85));
        await api(`/reciters/${id}/covers/done`, { method: "POST", body: JSON.stringify({ stamp, surahs: [], mode: "one" }) });
      } else if (M.cover === "one") {
        await api(`/reciters/${id}`, { method: "PATCH", body: JSON.stringify({ coverMode: "one" }) });
      } else if (M.cover === "files" && surahRows().some((s) => !s.fileTags)) {
        step("Читаю файлы…", null);
        await readTags(false);
      }
      step("", null);
      tg?.HapticFeedback?.notificationOccurred?.("success");
      M.busy = false; M.for = null;
      await openReciter(R.id);
      note.textContent = "Готово: данные стоят на всех сурах.";
    } catch (e) {
      step("", null);
      alertMsg(`Не получилось: ${e.message}`);
    } finally {
      M.busy = false;
      try { await lock?.release?.(); } catch { /* */ }
      paintMeta();
    }
  }

  /** Строка у суры: её название в файлах, что было в самом файле, кнопка «Изменить название». */
  function titleLine(s) {
    const box = el("div", "ttl");
    box.append(el("span", "", `Название: ${s.caption}`));
    if (s.fileTags?.title && s.fileTags.title !== s.caption) box.append(el("span", "was", `в файле было: «${s.fileTags.title}»${s.fileTags.artist ? ` · ${s.fileTags.artist}` : ""}`));
    const b = el("button", "link", s.title ? "Изменить название (своё)" : "Изменить название");
    b.onclick = () => {
      const row = el("div", "tedit");
      const inp = el("input", "field"); inp.type = "text"; inp.maxLength = 120; inp.value = s.caption;
      const ok = el("button", "link", "Сохранить");
      const back = el("button", "link", s.title ? "Как у всех" : "Отмена");
      const save = async (title) => {
        try { await api(`/reciters/${encodeURIComponent(R.id)}/surahs/${s.surah}`, { method: "PATCH", body: JSON.stringify({ title }) }); openReciter(R.id); }
        catch (e) { alertMsg(e.message); }
      };
      ok.onclick = () => save(inp.value.trim() === titleOfSaved(s) ? "" : inp.value);
      back.onclick = () => (s.title ? save("") : row.replaceWith(b));
      row.append(inp, ok, back);
      b.replaceWith(row);
      inp.focus();
    };
    box.append(document.createElement("br"), b);
    return box;
  }
  /** Название по правилу чтеца (без своего): если админ вернул его же, своё не храним. */
  function titleOfSaved(s) {
    const keep = [M.lang, M.form]; M.lang = R.data.reciter.lang; M.form = R.data.reciter.titleForm;
    const t = titleOf({ ...s, title: "" }); [M.lang, M.form] = keep; return t;
  }

  function initMeta() {
    $("rcLang").onclick = (e) => { const v = e.target.closest("button")?.dataset.v; if (v && !M.busy) { M.lang = v; paintMeta(); } };
    $("rcCover").onclick = (e) => {
      const b = e.target.closest("button"); if (!b || M.busy) return;
      M.cover = b.dataset.v;
      if (M.cover === "one") $("rcCoverFile").click();
      paintMeta();
    };
    $("rcCoverFile").onchange = (e) => {
      const f = e.target.files?.[0]; e.target.value = "";
      if (!f) return;
      const img = new Image();
      img.onload = () => { M.oneImg = img; M.cover = "one"; paintMeta(); };
      img.onerror = () => alertMsg("Эту картинку не открыть, выберите JPEG или PNG");
      img.src = URL.createObjectURL(f);
    };
    $("rcForm").onchange = () => { M.form = $("rcForm").value; paintMeta(); };
    $("rcAlbum").oninput = metaChanged;
    $("rcTr").onclick = translateName;
    $("rcApply").onclick = applyMeta;
    $("rcTags").onclick = async () => {
      const btn = $("rcTags"); btn.disabled = true;
      try { await readTags(surahRows().every((s) => s.fileTags)); paintSurahs(); paintMeta(); paintTagsSummary(); }
      catch (e) { alertMsg(e.message); }
      finally { btn.disabled = false; }
    };
  }

  // Имена чтеца (Mi 2026-12-24: «попробовал изменить имя, но оно не изменяется»). Поменяли — появляется «Сохранить имя».
  // Без кнопки имя тоже не теряется: сохраняется, когда ушли с поля, со страницы или свернули приложение («Назад»
  // Telegram не снимает курсор с поля, и `change` не приходил). По буквам, пока набирают, не шлём.
  let namesTimer = 0, savedTimer = 0, saving = Promise.resolve();
  const NAMES = [["rcName", "name"], ["rcAr", "nameAr"], ["rcEn", "nameEn"]];
  function namesPatch() {
    const r = R.data?.reciter, patch = {};
    if (!R.id || !r || r.id !== R.id) return patch;
    for (const [f, k] of NAMES) { const v = $(f).value.trim(); if (v !== (r[k] || "") && (k !== "name" || v.length >= 2)) patch[k] = v; }
    return patch;
  }
  function paintSave() {
    const dirty = Object.keys(namesPatch()).length > 0;
    $("rcSave").classList.toggle("hidden", !dirty);
    if (dirty) $("rcSaved").textContent = "";
  }
  /** Сохранить имена, если они поменялись; обещание выполняется, когда сервер ответил и на прошлое сохранение. */
  function saveNames() {
    clearTimeout(namesTimer);
    const patch = namesPatch(), r = R.data?.reciter, id = R.id;
    if (!Object.keys(patch).length) return saving;
    const was = Object.fromEntries(Object.keys(patch).map((k) => [k, r[k]]));
    Object.assign(r, patch);
    return (saving = saving.then(() => saveReciter(patch, id)).then((ok) => {
      if (!ok) Object.assign(r, was);
      else { if (patch.name !== undefined) askRenames(id); $("rcSaved").textContent = "Сохранено"; clearTimeout(savedTimer); savedTimer = setTimeout(() => { $("rcSaved").textContent = ""; }, 4000); }
      if (R.id === id) { paintSave(); paintMeta(); }
    }));
  }

  /**
   * Имя сменилось, а ролики с этим чтецом уже вышли (Mi 2026-12-24): сказать, в скольких описаниях оно прежнее, и по
   * одному нажатию обновить. Отказались или закрыли страницу — тот же вопрос стоит в «Публикациях».
   */
  async function askRenames(id) {
    if (document.hidden) return;
    const call = async (opts = {}) => {
      const res = await fetch("/api/publish/renames", { ...opts, headers: { "Content-Type": "application/json", "X-Telegram-Init-Data": initData } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    };
    try {
      const { renames, edit } = await call();
      const g = renames.find((x) => x.reciter === id);
      if (!g?.reels || document.hidden) return;
      const P = { youtube: "YouTube", telegram: "Telegram", instagram: "Instagram", pinterest: "Pinterest" };
      const where = Object.entries(g.fresh).map(([p, n]) => `${P[p]} ${n}`).join(", ");
      if (!(await confirmMsg(`Имя сохранено. Обновить и описания вышедших роликов? Изменится роликов: ${g.reels} (${where}).`))) return;
      await call({ method: "POST", body: JSON.stringify({ reciter: id, what: "go" }) });
      if (g.fresh.youtube && !edit) alertMsg("Обновляю. Для YouTube нужно ваше разрешение менять описания: «Публикации» → «Разрешить».");
      else alertMsg("Обновляю. Итог пришлю в чат.");
    } catch (e) { console.error("renames", e); }
  }

  async function saveReciter(patch, id = R.id) {
    try { await api(`/reciters/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch), keepalive: true }); return true; }
    catch (e) { alertMsg(`Не сохранилось: ${e.message}`); return false; }
  }

  // Buttons are wired here, when this file has loaded: admin.js runs its init() before this file exists
  // (2026-12-15: «Добавить» did nothing because init() called window.initReciters too early).
  function initReciters() {
    $("rcAdd").onclick = addReciter;
    $("rcBack").onclick = () => { if (R.uploading || M.busy) return alertMsg("Дождитесь конца загрузки"); toList(); };
    $("rcFiles").onchange = (e) => { pickFiles(e.target.files); e.target.value = ""; };
    $("rcPick").onclick = () => $("rcFiles").click();
    $("rcUpload").onclick = uploadAll;
    $("rcClear").onclick = () => { if (!R.uploading) { R.picked = []; paintPicked(); } };
    for (const [id] of NAMES) {
      $(id).addEventListener("input", () => { clearTimeout(namesTimer); paintSave(); metaChanged(); });
      // Пустое имя не сохраняем: возвращается прежнее. Чуть позже, чем ушли с поля: нажатие на кнопку приходит первым.
      $(id).onchange = () => { if (id === "rcName" && $(id).value.trim().length < 2) $(id).value = R.data?.reciter.name || ""; clearTimeout(namesTimer); namesTimer = setTimeout(saveNames, 300); };
      $(id).addEventListener("keydown", (e) => { if (e.key === "Enter") e.target.blur(); });
    }
    $("rcSave").onclick = saveNames;
    document.addEventListener("visibilitychange", () => { if (document.hidden) saveNames(); });
    $("rcPublic").onchange = () => saveReciter({ public: $("rcPublic").checked });
    initMeta();
  }
  initReciters();
  async function toList() { await saveNames(); R.id = null; R.direct = null; M.for = null; R.picked = []; loadReciters(); }
  /** Страницу открыли из приложения сразу на этом чтеце (пусто — на списке). */
  window.startReciter = (id) => { if (/^own\.\w+$/.test(id)) { R.id = id; R.direct = id; } };
  /** «Назад» Telegram: true — остались в разделе, false — уходим из админки. */
  window.recitersBack = function recitersBack() {
    if (R.uploading) { alertMsg("Дождитесь конца загрузки"); return true; }
    if (R.id && R.id !== R.direct) { toList(); return true; }
    return false;
  };
  window.recitersSaved = () => saveNames();
})();
