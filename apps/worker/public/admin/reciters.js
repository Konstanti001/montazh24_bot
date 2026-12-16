// «Чтецы» в админке (Mi 2026-12-15): свои чтецы целыми сурами.
// Выбрать сразу много файлов (хоть все 114 сур), страница сама узнаёт суру по имени файла, неузнанные и повторы
// подсвечены, суру можно поправить списком. Файлы уходят частями по 16 МБ прямо в хранилище (до 1 ГБ на файл);
// оборванную загрузку можно продолжить тем же файлом. Потом сервер по одной режет суры на аяты, статус виден здесь.
// Файл джуза (Mi 2026-12-16, «Juz 18.mp3»): сервер размечает весь джуз и берёт из него суры, которых у чтеца нет
// отдельными файлами. Сура на стыке двух джузов (25 = джуз 18 + 19) готова, когда загружены оба.
// Общие помощники (api, el, $, alertMsg, confirmMsg) приходят из admin.js.
(function () {
  const R = { id: null, data: null, picked: [], uploading: false, timer: null };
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
    $("rcPublic").checked = r.public;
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
      const acts = el("div", "acts");
      if ((s.status === "ready" || s.status === "error") && !s.fromJuz) {
        const again = el("button", "link", "Нарезать заново");
        again.onclick = async () => { if (!(await confirmMsg(`Нарезать «${s.name}» заново? Сура встанет в конец очереди.`))) return; try { await api(`/reciters/${encodeURIComponent(R.id)}/surahs/${s.surah}/realign`, { method: "POST" }); openReciter(R.id); } catch (e) { alertMsg(e.message); } };
        acts.append(again);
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

  async function saveReciter(patch) {
    try { await api(`/reciters/${encodeURIComponent(R.id)}`, { method: "PATCH", body: JSON.stringify(patch) }); }
    catch (e) { alertMsg(`Не сохранилось: ${e.message}`); }
  }

  // Buttons are wired here, when this file has loaded: admin.js runs its init() before this file exists
  // (2026-12-15: «Добавить» did nothing because init() called window.initReciters too early).
  function initReciters() {
    $("rcAdd").onclick = addReciter;
    $("rcBack").onclick = () => { if (R.uploading) return alertMsg("Дождитесь конца загрузки"); R.id = null; R.picked = []; loadReciters(); };
    $("rcFiles").onchange = (e) => { pickFiles(e.target.files); e.target.value = ""; };
    $("rcPick").onclick = () => $("rcFiles").click();
    $("rcUpload").onclick = uploadAll;
    $("rcClear").onclick = () => { if (!R.uploading) { R.picked = []; paintPicked(); } };
    $("rcName").onchange = () => saveReciter({ name: $("rcName").value });
    $("rcAr").onchange = () => saveReciter({ nameAr: $("rcAr").value });
    $("rcPublic").onchange = () => saveReciter({ public: $("rcPublic").checked });
  }
  initReciters();
  window.recitersBack = function recitersBack() {
    if (R.id && !R.uploading) { R.id = null; R.picked = []; loadReciters(); return true; }
    return R.uploading;
  };
})();
