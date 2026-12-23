/**
 * «Языковой разбор аята» (Mi 2026-12-20, по его образцу разбора аль-Фатихи 1:1) на странице тафсира.
 * Каждый аят: аят и перевод Кулиева из источника, потом разбор ИИ по смысловым словосочетаниям (التفسير اللغوي,
 * неочевидный перевод, редкая форма, грамматика, скрытый смысл), общий смысл и «почему аят построен именно так».
 * ИИ пишет только по текстам отмеченных книг. Промпт свой у Mi: поле «Промпт разбора», вставить и сохранить
 * (Mi: «в следующий раз, если надо будет подредактировать промпт, я тебе пишу, ты его редактируешь, я туда вставляю»).
 * Как в чате GPT, который понравился Mi (2026-12-20): аяты разбираются по очереди, и сервер даёт ИИ разбор
 * предыдущего аята, чтобы мысль продолжалась; «Далее» под последней карточкой разбирает следующий аят суры.
 */

/** Аяты по очереди: следующему нужен готовый разбор предыдущего (сервер берёт его из общей базы). */
const PARALLEL = 1;
/** Больше аятов за раз не разбираем: это долго и дорого. */
const MAX_AYAHS = 20;
const BOOKS_KEY = "quranAnalysisBooks";

export function initAnalysis(d) {
  const { $, api, toast, haptic, esc, copyText } = d;
  const cfg = d.cfg;
  const st = { books: new Set(), results: new Map(), reel: new Set(), extra: [], run: 0, fold: new Set(), prompt: null, own: false, defaultPrompt: "" };

  function loadBooks() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(BOOKS_KEY) || "null"); } catch { /* пусто */ }
    const ok = new Set(cfg.books.map((b) => b.id));
    const list = Array.isArray(saved) ? saved.filter((b) => ok.has(b)) : cfg.defaults;
    st.books = new Set(list.length ? list : cfg.defaults);
  }
  function saveBooks() { try { localStorage.setItem(BOOKS_KEY, JSON.stringify([...st.books])); } catch { /* пусто */ } }

  function renderBooks() {
    $("taBooks").innerHTML = `<div class="tf-grp">` + cfg.books.map((b) =>
      `<label class="tf-li tq-book"><span class="tf-nm">${esc(b.title)}<small class="book">${esc(b.line || "")}</small>${b.fame ? `<small class="fame">${esc(b.fame)}</small>` : ""}</span><input type="checkbox" class="switch" data-book="${esc(b.id)}"${st.books.has(b.id) ? " checked" : ""} /></label>`).join("") + `</div>`;
    $("taBooksNote").textContent = `Отмечено ${st.books.size} из ${cfg.maxBooks} возможных. Каждая книга — длинный арабский текст: чем их больше, тем дольше разбор.`;
  }

  /** Ключи аятов выбранных строк по порядку: «2:255». */
  function chosenKeys() {
    const out = [];
    for (const r of d.getRanges()) for (let n = r.from; n <= r.to; n++) out.push(`${r.surah}:${n}`);
    return out;
  }
  /** Выбранные аяты и те, что добавила «Далее». */
  function ayahKeys() {
    const out = chosenKeys();
    for (const k of st.extra) if (!out.includes(k)) out.push(k);
    return out;
  }
  /** Следующий аят суры после последней карточки (для «Далее»), или null в конце суры. */
  function nextKey() {
    const done = ayahKeys().filter((k) => st.results.has(k));
    const last = done[done.length - 1];
    if (!last) return null;
    const [s, a] = last.split(":").map(Number);
    return a < (cfg.surahAyahs?.[s - 1] ?? 0) ? `${s}:${a + 1}` : null;
  }

  // ---------- вид разбора ----------
  const AR = /[\u0600-\u06FF]/, LAT = /[A-Za-z\u0400-\u04FF]/;
  /** Арабские куски внутри русской строки изолированы (<bdi>): точка и номер не перескакивают на другую сторону. */
  const ARRUN = /[\u0600-\u06FF\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]+(?:[\s\u00A0]+[\u0600-\u06FF\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]+)*/g;
  const arab = (t) => esc(t).replace(ARRUN, (m) => `<bdi dir="rtl" lang="ar">${m}</bdi>`);
  /** Пометка источника в начале наблюдения (методология Mi: тафсир, язык, грамматика, риторика, размышление) — капсулой. */
  const SRC = /^\[(Тафсир[^\]]*|Язык|Грамматика|Риторика|Размышление)\]\s*/;
  const srcKind = (t) => (/^Тафсир/.test(t) ? "tf" : t === "Размышление" ? "th" : "ln");
  const mixed = (t) => { const m = t.match(SRC); return m ? `<span class="ta-src-tag ta-${srcKind(m[1])}">${esc(m[1])}</span> ${arab(t.slice(m[0].length))}` : arab(t); };
  /** «1. بِسْمِ اللَّهِ»: номер отдельно, текст после него изолирован. */
  const numbered = (l) => { const m = l.match(/^(\d+\.)\s+(.*)$/); return `<span class="ta-n">${m[1]}</span> ${arab(m[2])}`; };
  const HEADS = /^(Разбор по смысловым словосочетаниям|Общий смысл аята|Почему аят построен именно так\??|Связь с соседними аятами|Общий смысл|Итог)$/;
  const LABELS = /^(Перевод|Полный текст|Полный перевод|Арабский текст):?$/;
  /** Текст ИИ строками: заголовки, арабские строки справа налево, списки, разделители. */
  function renderBody(text) {
    const lines = text.split("\n").map((l) => l.trim());
    const next = (i) => { for (let j = i + 1; j < lines.length; j++) if (lines[j]) return lines[j]; return ""; };
    let html = "", ul = false;
    const closeUl = () => { if (ul) { html += "</ul>"; ul = false; } };
    lines.forEach((l, i) => {
      if (!l) { closeUl(); return; }
      if (/^\* /.test(l)) { if (!ul) { html += "<ul class=\"ta-ul\">"; ul = true; } html += `<li dir="ltr">${mixed(l.slice(2))}</li>`; return; }
      closeUl();
      if (/^⸻+$/.test(l)) html += `<hr class="ta-hr" />`;
      else if (HEADS.test(l)) html += `<h4 class="ta-h1">${esc(l)}</h4>`;
      else if (LABELS.test(l)) html += `<div class="ta-lbl">${esc(l)}</div>`;
      else if (/^Источник:/.test(l)) html += `<p class="ta-srcline" dir="ltr"><b>Источник:</b>${arab(l.slice(9))}</p>`;
      else if (/^\p{Extended_Pictographic}/u.test(l) && l.length < 70) html += `<h5 class="ta-h2 ta-emo" dir="ltr">${arab(l)}</h5>`;
      else if (/^\d+\.\s/.test(l) && l.length < 80 && LABELS.test(next(i))) html += `<h5 class="ta-ph" dir="ltr">${numbered(l)}</h5>`;
      else if (/^\d+\.\s/.test(l) && l.length < 80) html += `<h5 class="ta-h2" dir="ltr">${numbered(l)}</h5>`;
      else if (AR.test(l) && !LAT.test(l)) html += `<p class="ta-arl" dir="rtl" lang="ar">${esc(l)}</p>`;
      else html += `<p dir="ltr">${mixed(l)}</p>`;
    });
    closeUl();
    return html;
  }
  const head = (r) => `Сура ${r.surah}. ${r.surahName}\n\nАят ${r.ayah}`;
  /** Весь разбор одного аята текстом, как в образце Mi: сура, аят, полный текст и перевод, потом разбор. */
  const plain = (r) => `${head(r)}\n\nПолный текст\n\n${r.ar}\n\nПолный перевод\n\n«${r.tr}»\n\n⸻\n\n${r.text}`;

  function card(r) {
    const folded = st.fold.has(r.key);
    return `<div class="ta-card${folded ? " folded" : ""}" data-key="${esc(r.key)}">
      <button type="button" class="ta-top" data-act="fold" aria-expanded="${!folded}"><b>Сура ${r.surah}. ${esc(r.surahName)} · аят ${r.ayah}</b><i class="tf-chev" aria-hidden="true"></i></button>
      <div class="ta-in">
        <div class="ta-lbl">Полный текст</div>
        <p class="ta-ayah" dir="rtl" lang="ar">${esc(r.ar)}</p>
        <div class="ta-lbl">Полный перевод</div>
        <p class="ta-tr">«${esc(r.tr)}»</p>
        <hr class="ta-hr" />
        <div class="ta-body">${renderBody(r.text)}</div>
        <p class="ta-src">По книгам: ${esc(r.books.map((b) => b.title).join(", "))}. Разбор написал ИИ по их текстам: проверьте перед публикацией.</p>
        <div class="ta-acts">
          <button type="button" class="tflink" data-act="copy">Скопировать</button>
          <button type="button" class="tflink" data-act="reel">${st.reel.has(r.key) ? "Убрать из ролика" : "В текст ролика"}</button>
          <button type="button" class="tflink" data-act="again">Заново</button>
        </div>
      </div>
    </div>`;
  }
  function renderList() {
    const keys = ayahKeys();
    $("taList").innerHTML = keys.map((k) => st.results.get(k)).filter(Boolean).map(card).join("");
    const n = keys.filter((k) => st.results.has(k)).length;
    $("taCopyAllGrp").classList.toggle("hidden", n < 2);
    // «Далее» — когда все выбранные аяты разобраны и разбор не идёт.
    const nk = nextKey();
    const allDone = keys.every((k) => st.results.has(k));
    $("taNextGrp").classList.toggle("hidden", !nk || !allDone || st.busy);
    if (nk) $("taNext").textContent = `Далее: аят ${nk.split(":")[1]}`;
  }

  /** Текст ролика = отмеченные разборы по порядку аятов (как «В ролик» у цитат); поле можно поправить руками. */
  const putReel = () => d.onText(ayahKeys().filter((k) => st.reel.has(k) && st.results.has(k)).map((k) => st.results.get(k).text).join("\n\n"));

  // ---------- разбор ----------
  async function one(key, force) {
    const [surah, ayah] = key.split(":").map(Number);
    const r = await api("/quran/tafsir/analysis", { method: "POST", body: JSON.stringify({ surah, ayah, books: [...st.books], ...(force ? { force: true } : {}) }) });
    st.results.set(key, r);
    return r;
  }
  async function runAll() {
    const keys = ayahKeys();
    if (!keys.length) return toast("Сначала выберите аяты.");
    if (!st.books.size) return toast("Отметьте хотя бы одну книгу.");
    if (keys.length > MAX_AYAHS) return toast(`За раз можно разобрать до ${MAX_AYAHS} аятов. Сейчас выбрано ${keys.length}: сократите выбор.`);
    haptic();
    const run = ++st.run;
    const todo = keys.filter((k) => !st.results.has(k));
    if (!todo.length) { renderList(); $("taState").textContent = "Разбор готов. «Заново» у аята — если хотите другой вариант."; return; }
    let done = 0, failed = 0, next = 0;
    const stage = () => { $("taState").textContent = `Разбираю по очереди… готово ${done} из ${todo.length}. Новый аят — до двух минут, уже разобранный открывается сразу.`; };
    $("taRun").disabled = true; st.busy = true;
    stage();
    const worker = async () => {
      for (let i = next++; i < todo.length; i = next++) {
        if (run !== st.run) return;
        try { await one(todo[i]); done++; } catch (e) { failed++; if (failed === 1) toast(e.message); }
        if (run !== st.run) return;
        renderList(); stage();
      }
    };
    try { await Promise.all(Array.from({ length: Math.min(PARALLEL, todo.length) }, worker)); }
    finally {
      st.busy = false;
      if (run === st.run) {
        $("taRun").disabled = false;
        renderList();
        $("taState").textContent = failed ? `Готово ${done} из ${todo.length}, не получилось ${failed}. Нажмите «Сделать разбор» ещё раз.` : "Разбор готов.";
      }
    }
  }
  async function goNext() {
    const key = nextKey();
    if (!key || st.busy) return;
    haptic();
    st.busy = true; renderList();
    $("taState").textContent = `Разбираю аят ${key.split(":")[1]}… до двух минут.`;
    try { await one(key); if (!st.extra.includes(key)) st.extra.push(key); $("taState").textContent = "Разбор готов."; }
    catch (e) { toast(e.message); $("taState").textContent = ""; }
    finally { st.busy = false; renderList(); $("taList").lastElementChild?.scrollIntoView({ behavior: "smooth", block: "start" }); }
  }
  async function again(key) {
    const btn = $("taList").querySelector(`[data-key="${key}"] [data-act="again"]`);
    if (btn) { btn.disabled = true; btn.textContent = "Разбираю… до двух минут"; }
    try { await one(key, true); renderList(); if (st.reel.has(key)) putReel(); }
    catch (e) { toast(e.message); if (btn) { btn.disabled = false; btn.textContent = "Заново"; } }
  }
  async function flash(btn, text, back) {
    btn.textContent = text;
    clearTimeout(btn._t); btn._t = setTimeout(() => { btn.textContent = back; }, 1500);
  }

  // ---------- промпт ----------
  async function loadPrompt() {
    const r = await api("/quran/tafsir/analysis/prompt");
    st.prompt = r.prompt; st.own = r.own; st.defaultPrompt = r.defaultPrompt;
    $("taPrompt").value = r.prompt;
    paintPrompt();
  }
  function paintPrompt() {
    $("taPromptState").textContent = st.prompt == null ? "…" : st.own ? "ваш" : "исходный";
    const v = $("taPrompt").value;
    const dirty = st.prompt != null && v.trim() !== st.prompt;
    $("taPromptMeta").textContent = `${v.trim().length.toLocaleString("ru")} знаков${dirty ? " · не сохранено" : ""}`;
    $("taPromptMeta").classList.toggle("over", v.trim().length > cfg.promptMax);
    $("taPromptSave").disabled = !dirty;
  }
  async function savePrompt(text) {
    if (text.length > cfg.promptMax) return toast(`Промпт длиннее ${cfg.promptMax.toLocaleString("ru")} знаков.`);
    haptic();
    try {
      const r = await api("/quran/tafsir/analysis/prompt", { method: "PUT", body: JSON.stringify({ prompt: text }) });
      st.prompt = r.prompt; st.own = r.own;
      $("taPrompt").value = r.prompt;
      // Новый промпт — новый разбор: прежние карточки сделаны старым.
      st.results.clear(); st.reel.clear(); st.run++; $("taRun").disabled = false; renderList();
      $("taState").textContent = r.own ? "Промпт сохранён. Нажмите «Сделать разбор»." : "Вернули исходный промпт.";
      paintPrompt();
    } catch (e) { toast(e.message); }
  }

  function init() {
    loadBooks(); renderBooks();
    $("taBooks").addEventListener("change", (e) => {
      const id = e.target.dataset?.book; if (!id) return;
      if (e.target.checked && st.books.size >= cfg.maxBooks) { e.target.checked = false; return toast(`Не больше ${cfg.maxBooks} книг за раз.`); }
      haptic();
      if (e.target.checked) st.books.add(id); else st.books.delete(id);
      saveBooks();
      // Другие книги — другой разбор.
      st.results.clear(); st.reel.clear(); st.run++; $("taRun").disabled = false; $("taState").textContent = ""; renderList(); renderBooks();
    });
    $("taRun").onclick = runAll;
    $("taNext").onclick = goNext;
    $("taList").addEventListener("click", async (e) => {
      const b = e.target.closest("[data-act]"); if (!b) return;
      const key = b.closest("[data-key]")?.dataset.key; const r = key && st.results.get(key); if (!r) return;
      haptic();
      if (b.dataset.act === "fold") {
        if (st.fold.has(key)) st.fold.delete(key); else st.fold.add(key);
        renderList();
      } else if (b.dataset.act === "copy") { await copyText(plain(r)); flash(b, "Скопировано ✓", "Скопировать"); }
      else if (b.dataset.act === "reel") {
        if (st.reel.has(key)) st.reel.delete(key); else st.reel.add(key);
        putReel();
        renderList();
      } else if (b.dataset.act === "again") again(key);
    });
    $("taCopyAll").onclick = async () => {
      const all = ayahKeys().map((k) => st.results.get(k)).filter(Boolean);
      if (!all.length) return;
      haptic();
      await copyText(all.map(plain).join("\n\n⸻\n\n"));
      flash($("taCopyAll"), "Скопировано ✓", "Скопировать весь разбор");
    };
    // Промпт: открыть, вставить свой, сохранить; «Исходный» возвращает наш.
    $("taPromptBtn").onclick = async () => {
      haptic();
      const box = $("taPromptBox"), open = box.classList.contains("hidden");
      box.classList.toggle("hidden", !open);
      $("taPromptBtn").setAttribute("aria-expanded", String(open));
      if (open && st.prompt == null) { try { await loadPrompt(); } catch (e) { toast(e.message); } }
    };
    $("taPrompt").addEventListener("input", paintPrompt);
    for (const id of ["taPromptCopy", "taPromptPaste", "taPromptReset", "taPromptSave"]) $(id).addEventListener("pointerdown", (e) => e.preventDefault());
    $("taPromptCopy").onclick = async () => { haptic(); await copyText($("taPrompt").value); flash($("taPromptCopy"), "Скопировано ✓", "Скопировать"); };
    $("taPromptPaste").onclick = async () => {
      haptic();
      let t = "";
      try { t = await navigator.clipboard.readText(); } catch { /* Telegram может не дать буфер */ }
      if (t.trim()) { $("taPrompt").value = t.trim(); paintPrompt(); return; }
      // Буфер не открылся: поле очищается, вставить можно долгим нажатием.
      $("taPrompt").value = ""; paintPrompt(); $("taPrompt").focus();
      toast("Поле очищено. Вставьте промпт долгим нажатием в поле и нажмите «Сохранить».");
    };
    $("taPromptReset").onclick = () => { if (st.defaultPrompt) { $("taPrompt").value = st.defaultPrompt; paintPrompt(); } };
    $("taPromptSave").onclick = () => savePrompt($("taPrompt").value.trim());
  }

  return {
    init,
    /** Аяты поменялись: карточки других аятов прячутся, разобранные остаются в памяти. */
    refresh() { st.run++; st.extra = []; st.busy = false; $("taRun").disabled = false; renderList(); if (!ayahKeys().some((k) => st.results.has(k))) $("taState").textContent = ""; },
  };
}
