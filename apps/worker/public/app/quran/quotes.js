/**
 * «Цитаты из тафсиров» (Mi 2026-12-19, в разработке, пока только владельцу) на странице тафсира.
 * Книги отмечаются строками, «Найти цитаты» спрашивает сервер книгу за книгой и аят за аятом, карточки появляются по мере
 * ответа и раскладываются по аятам. Текст кусочка всегда из книги слово в слово (ИИ только выбирает); у арабских книг
 * показан перевод, оригинал под кнопкой. Отмеченные «В ролик» собираются в текст тафсира, который читает диктор.
 * Режимы (Mi 2026-12-19): что ИИ ищет в книгах — «Ключевые цитаты», «Логика связки» (с пояснением, что уловил автор);
 * новый режим добавляется на сервере (QUOTE_MODES) и сам появляется здесь сегментом, со своими темами и книгами.
 * «Блокнот к связке аятов» (Mi 2026-12-19): «＋ В блокнот» кладёт кусочек в блокнот к его аяту (сохраняется на сервере
 * навсегда, без лимита ролика); в блокноте свои заметки между аятами, удаление и «＋ В ролик». Заголовки аятов и в
 * списке, и в блокноте складываются гармошкой.
 */

const GROUPS = [["logic", "Смысл и логика аятов · на арабском"], ["classic", "Классические · на арабском"], ["more", "Ещё классические · на арабском"], ["lang", "Язык · на арабском"], ["ru", "На русском"]];
/** Сколько книг спрашиваем сразу (каждая идёт по аятам по очереди: общий текст нескольких аятов разбирается один раз). */
const PARALLEL = 3;

export function initQuotes(d) {
  const { $, api, toast, haptic, esc } = d;
  const cfg = d.cfg;
  const modes = cfg.modes?.length ? cfg.modes : [{ id: "key", title: "Цитаты", about: "", tags: cfg.tags.map((t) => t.id), defaults: cfg.defaults, explain: false }];
  const st = { mode: modes[0].id, books: new Set(), booksBy: {}, tags: new Set(), quotes: new Map(), run: 0, openAr: new Set(),
    nb: [], nbReady: false, fold: new Set(), lastDel: null };
  const modeOf = (id) => modes.find((m) => m.id === id) || modes[0];
  const qMode = (q) => q.mode || "key";
  const bookOf = (id) => cfg.books.find((b) => b.id === id);
  const bookOrder = (id) => cfg.books.findIndex((b) => b.id === id);

  function renderBooks() {
    $("tqBooks").innerHTML = GROUPS.map(([g, head]) => {
      const items = cfg.books.filter((b) => b.group === g);
      return items.length ? `<div class="tq-gh tq-g-${g}">${head}</div><div class="tf-grp tq-g-${g}">` + items.map((b) =>
        `<label class="tf-li tq-book"><span class="tf-nm">${esc(b.title)}<small class="book">${esc(b.line || b.book)}</small>${b.fame ? `<small class="fame">${esc(b.fame)}</small>` : ""}</span><input type="checkbox" class="switch" data-book="${esc(b.id)}"${st.books.has(b.id) ? " checked" : ""} /></label>`).join("") + `</div>` : "";
    }).join("");
  }
  function renderModes() {
    const box = $("tqModeSeg");
    box.classList.toggle("hidden", modes.length < 2);
    // Больше трёх режимов в одну строку на телефоне не входят (HIG: короткие подписи): встают сеткой 2 × 2.
    box.classList.toggle("many", modes.length > 3);
    box.innerHTML = modes.map((m) => `<button type="button" data-v="${esc(m.id)}"${m.id === st.mode ? ' class="on"' : ""}>${esc(m.title)}</button>`).join("");
    $("tqModeAbout").textContent = modeOf(st.mode).about || "";
    $("tfQuoteBox").classList.toggle("tq-explain", Boolean(modeOf(st.mode).explain));
  }
  function setMode(id) {
    if (id === st.mode || !modes.some((m) => m.id === id)) return;
    st.booksBy[st.mode] = st.books;
    st.mode = id;
    st.books = st.booksBy[id] || new Set(modeOf(id).defaults.filter((b) => bookOf(b)));
    st.tags.clear(); st.run++;
    $("tqFind").textContent = "Найти цитаты"; $("tqState").textContent = "";
    renderModes(); renderBooks(); renderTags(); renderList();
  }
  function renderTags() {
    const own = new Set(modeOf(st.mode).tags);
    $("tqTags").innerHTML = `<button type="button" class="tq-chip${st.tags.size ? "" : " on"}" data-tag="">Все</button>` +
      cfg.tags.filter((t) => own.has(t.id)).map((t) => `<button type="button" class="tq-chip${st.tags.has(t.id) ? " on" : ""}" data-tag="${esc(t.id)}">${esc(t.title)}</button>`).join("");
  }
  const tagTitle = (id) => cfg.tags.find((t) => t.id === id)?.title || "";
  /** Секунды чтения диктором: около 14 знаков в секунду и пауза на точку. */
  const secOf = (t) => Math.max(1, Math.round(t.length / 14 + (t.match(/[.!?…]+/g) || []).length * 0.35));
  /** «1 цитата», «3 цитаты», «5 цитат». */
  const nQuotes = (n) => { const d10 = n % 10, d100 = n % 100; return `${n} ${d10 === 1 && d100 !== 11 ? "цитата" : d10 >= 2 && d10 <= 4 && (d100 < 12 || d100 > 14) ? "цитаты" : "цитат"}`; };
  const fmtSec = (s) => (s >= 60 ? `${Math.floor(s / 60)} мин ${s % 60} с` : `${s} с`);

  function chosenKeys() {
    const out = [];
    for (const r of d.getRanges()) for (let a = r.from; a <= r.to; a++) out.push(`${r.surah}:${a}`);
    return out;
  }
  function renderList() {
    const keys = chosenKeys();
    const shown = [...st.quotes.values()].filter((q) => qMode(q) === st.mode && keys.includes(`${q.surah}:${q.ayah}`) && (!st.tags.size || st.tags.has(q.tag)));
    const by = new Map(keys.map((k) => [k, []]));
    for (const q of shown) by.get(`${q.surah}:${q.ayah}`).push(q);
    let html = "";
    for (const [k, list] of by) {
      if (!list.length) continue;
      list.sort((x, y) => bookOrder(x.book) - bookOrder(y.book) || x.id.localeCompare(y.id, "en", { numeric: true }));
      html += foldHead(`l:${k}`, `Аят ${k} · ${list.length}`) + `<div class="tq-body${st.fold.has(`l:${k}`) ? " hidden" : ""}">${list.map(card).join("")}</div>`;
    }
    $("tqList").innerHTML = html;
    renderNb();
  }
  function card(q) {
    const b = bookOf(q.book);
    const on = inNb(q.id);
    const open = st.openAr.has(q.id);
    return `<article class="tq-card${on ? " on" : ""}${b ? ` tq-g-${esc(b.group)}` : ""}" data-id="${esc(q.id)}">
      <div class="tq-top"><span class="tq-tag">${esc(tagTitle(q.tag))}</span><span class="tq-src">${esc(b?.title || q.book)}${q.translated ? " · перевод" : ""}</span><span class="tq-sec">≈ ${secOf(q.ru)} с</span></div>
      <p class="tq-ru">${esc(q.ru)}</p>
      ${q.why ? `<p class="tq-why"><b>Что уловил автор</b>${esc(q.why)}</p>` : ""}
      ${q.ar ? `<p class="tq-ar${open ? "" : " hidden"}" dir="rtl" lang="ar">${esc(q.ar)}</p>` : ""}
      <div class="tq-act">
        ${q.ar ? `<button type="button" data-a="ar">${open ? "Скрыть" : "Оригинал"}</button>` : ""}
        <button type="button" data-a="copy">Копировать</button>
        <button type="button" data-a="pick" class="tq-pick" aria-pressed="${on}">${on ? "✓ В блокноте" : "＋ В блокнот"}</button>
      </div>
    </article>`;
  }
  function citeOf(q) {
    const b = bookOf(q.book);
    return `${q.ru}\n\n${q.ar ? `${q.ar}\n\n` : ""}${q.why ? `Что уловил автор: ${q.why}\n\n` : ""}— ${b?.author || b?.title || q.book}, «${b?.book || ""}», к аяту ${q.surah}:${q.ayah}${q.translated ? " (перевод с арабского)" : ""}`;
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); }
    catch {
      const t = document.createElement("textarea");
      t.value = text; t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.opacity = "0";
      document.body.append(t); t.select();
      try { document.execCommand("copy"); } finally { t.remove(); }
    }
    toast("Скопировано");
  }
  /** Заголовок аята гармошкой (Mi 2026-12-19): тап складывает и раскрывает всё, что под ним. */
  function foldHead(id, label, extra = "") {
    const open = !st.fold.has(id);
    return `<button type="button" class="tq-ay" data-fold="${esc(id)}" aria-expanded="${open}"><span>${esc(label)}</span>${extra ? `<small>${esc(extra)}</small>` : ""}<i class="tq-chev" aria-hidden="true"></i></button>`;
  }

  // ---------- Блокнот к связке аятов ----------
  const inNb = (id) => st.nb.some((x) => x.id === id);
  const titleOf = (book) => { const t = bookOf(book)?.title || ""; return t ? `${t[0].toUpperCase()}${t.slice(1)}` : ""; };
  /** Записи одного аята в очередности тафсира: книги по порядку, внутри книги как шли в тексте, потом свои заметки. */
  function nbOf(k) {
    return st.nb.filter((x) => x.k === k).sort((a, b) =>
      (a.kind === "note") - (b.kind === "note") ||
      (a.kind === "quote" ? bookOrder(a.book) - bookOrder(b.book) || a.id.localeCompare(b.id, "en", { numeric: true }) : 0) ||
      a.at - b.at);
  }
  /** Все записи блокнота к выбранным аятам по порядку. */
  const nbOrder = () => chosenKeys().flatMap(nbOf);
  /** Что ложится в текст ролика от записи. */
  const pieceOf = (x) => (x.kind === "quote" && $("tqName").checked && titleOf(x.book) ? `${titleOf(x.book)}: ${x.text.trim()}` : x.text.trim());
  const inReel = (x, cur = d.getText()) => Boolean(x.text.trim()) && (cur.includes(pieceOf(x)) || cur.includes(x.text.trim()));
  const composed = (list) => list.map(pieceOf).filter(Boolean).join("\n\n");

  let saving = Promise.resolve(), saveT = null, headT = null;
  function saveNb() {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      const body = JSON.stringify({ items: st.nb });
      saving = saving.then(() => api("/quran/notebook", { method: "PUT", body })).catch((e) => { console.warn("notebook", e); toast("Блокнот не сохранился. Проверьте связь и повторите."); });
    }, 600);
  }
  async function loadNb() {
    try { const r = await api("/quran/notebook"); st.nb = Array.isArray(r.items) ? r.items : []; }
    catch (e) { console.warn("notebook", e); }
    st.nbReady = true;
    renderList();
  }
  function toNb(q) {
    st.nb.push({ id: q.id, k: `${q.surah}:${q.ayah}`, kind: "quote", text: q.ru, book: q.book, tag: q.tag || undefined, mode: q.mode || undefined,
      translated: q.translated || undefined, ar: q.ar || undefined, why: q.why || undefined, at: Date.now() });
    saveNb();
  }
  function dropNb(id) {
    const i = st.nb.findIndex((x) => x.id === id);
    if (i < 0) return;
    st.lastDel = st.nb[i];
    st.nb.splice(i, 1);
    saveNb();
  }
  function rangeTitle() {
    return d.getRanges().map((r) => `${r.surah}:${r.from}${r.to > r.from ? `–${r.to}` : ""}`).join(", ");
  }
  const nWord = (n, one, few, many) => { const a = n % 10, b = n % 100; return `${n} ${a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many}`; };
  /** Корзина (контур, как в iOS): подпись «Удалить» не влезает в строку из четырёх кнопок. */
  const DEL = `<button type="button" data-a="del" class="tq-del" aria-label="Удалить из блокнота"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg></button>`;
  function nbCard(x, cur) {
    const reel = inReel(x, cur);
    const reelBtn = `<button type="button" data-a="reel" class="tq-pick" aria-pressed="${reel}">${reel ? "✓ В ролике" : "＋ В ролик"}</button>`;
    if (x.kind === "note") {
      return `<article class="tq-card tq-note${reel ? " on" : ""}" data-nb="${esc(x.id)}">
        <div class="tq-top"><span class="tq-tag">Моя заметка</span><span class="tq-src"></span>${x.text.trim() ? `<span class="tq-sec">≈ ${secOf(x.text)} с</span>` : ""}</div>
        <textarea class="tq-notetext" rows="3" placeholder="Мысль, связка, идея для другого ролика…">${esc(x.text)}</textarea>
        <div class="tq-act">${DEL}${reelBtn}</div>
      </article>`;
    }
    const b = bookOf(x.book);
    const open = st.openAr.has(x.id);
    return `<article class="tq-card${reel ? " on" : ""}${b ? ` tq-g-${esc(b.group)}` : ""}" data-nb="${esc(x.id)}">
      <div class="tq-top"><span class="tq-tag">${esc(tagTitle(x.tag))}</span><span class="tq-src">${esc(b?.title || x.book || "")}${x.translated ? " · перевод" : ""}</span><span class="tq-sec">≈ ${secOf(x.text)} с</span></div>
      <p class="tq-ru">${esc(x.text)}</p>
      ${x.why ? `<p class="tq-why"><b>Что уловил автор</b>${esc(x.why)}</p>` : ""}
      ${x.ar ? `<p class="tq-ar${open ? "" : " hidden"}" dir="rtl" lang="ar">${esc(x.ar)}</p>` : ""}
      <div class="tq-act">
        ${DEL}
        ${x.ar ? `<button type="button" data-a="ar">${open ? "Скрыть" : "Оригинал"}</button>` : ""}
        <button type="button" data-a="copy">Копировать</button>
        ${reelBtn}
      </div>
    </article>`;
  }
  const secSum = (l) => l.reduce((a, x) => a + secOf(x.text), 0);
  /** Сколько записей и минут в блокноте и сколько из них уже в ролике (Mi: «это время должно быть в блокноте»). */
  function paintNbHead(cur = d.getText()) {
    const filled = nbOrder().filter((x) => x.text.trim());
    const reel = filled.filter((x) => inReel(x, cur));
    $("tqNbHead").classList.remove("hidden");
    $("tqNbN").innerHTML = `${esc(nWord(filled.length, "запись", "записи", "записей"))} · ≈ ${fmtSec(secSum(filled))}<small>${reel.length ? `В ролике ${reel.length} · ≈ ${fmtSec(secSum(reel))}` : "В ролике пока ничего"}</small>`;
    $("tqNbUndo").classList.toggle("hidden", !st.lastDel);
    $("tqNbAll").disabled = !filled.some((x) => x.kind === "quote" && !inReel(x, cur));
  }
  function renderNb() {
    $("tqNbTitle").textContent = `Блокнот к связке ${rangeTitle()}`;
    if (!st.nbReady) { $("tqNbHead").classList.add("hidden"); $("tqNb").innerHTML = `<p class="tf-note">Открываю блокнот…</p>`; return; }
    const cur = d.getText();
    paintNbHead(cur);
    let html = nbOrder().length ? "" : `<p class="tf-note">Нажмите «＋ В блокнот» у цитаты: она ляжет сюда к своему аяту и сохранится, даже если ролик соберёте из других аятов.</p>`;
    for (const k of chosenKeys()) {
      const list = nbOf(k);
      const id = `n:${k}`;
      html += foldHead(id, `Аят ${k}${list.length ? ` · ${list.length}` : ""}`, list.length ? `≈ ${fmtSec(secSum(list))}` : "") +
        `<div class="tq-body${st.fold.has(id) ? " hidden" : ""}">${list.map((x) => nbCard(x, cur)).join("")}<button type="button" class="tq-addnote" data-note="${esc(k)}">＋ Заметка</button></div>`;
    }
    $("tqNb").innerHTML = html;
  }
  /** «＋ В ролик» / «✓ В ролике»: текст ролика собирается из блокнота по порядку, пока его не правили руками. */
  function toggleReel(x) {
    const cur = d.getText();
    const order = nbOrder();
    const was = order.filter((y) => y.text.trim() && inReel(y, cur));
    const untouched = !cur || cur === composed(was) || !was.length;
    if (!inReel(x, cur)) {
      if (untouched) d.onText(composed(order.filter((y) => y === x || was.includes(y))));
      else { d.onText(`${cur}\n\n${pieceOf(x)}`); toast("Текст ролика уже правлен: запись добавлена в конец."); }
    } else if (untouched) d.onText(composed(was.filter((y) => y !== x)));
    else {
      const p = cur.includes(pieceOf(x)) ? pieceOf(x) : x.text.trim();
      d.onText(cur.replace(p, "").replace(/\n{3,}/g, "\n\n").trim());
    }
    renderNb();
  }
  function allToReel() {
    const cur = d.getText();
    const order = nbOrder();
    const was = order.filter((y) => y.text.trim() && inReel(y, cur));
    const add = order.filter((y) => y.kind === "quote" && y.text.trim() && !was.includes(y));
    if (!add.length) return;
    if (!cur || cur === composed(was) || !was.length) d.onText(composed(order.filter((y) => was.includes(y) || add.includes(y))));
    else d.onText([cur, ...add.map(pieceOf)].join("\n\n"));
    renderNb();
  }
  function nbCite(x) {
    if (x.kind === "note") return `${x.text.trim()}\n\n— моя заметка к аяту ${x.k}`;
    const [surah, ayah] = x.k.split(":");
    return citeOf({ ru: x.text, ar: x.ar, why: x.why, book: x.book, translated: x.translated, surah, ayah });
  }

  async function find() {
    haptic();
    const books = cfg.books.filter((b) => st.books.has(b.id)).map((b) => b.id);
    if (!books.length) return toast("Отметьте хотя бы одну книгу.");
    const keys = chosenKeys();
    const run = ++st.run;
    const mode = st.mode;
    const total = books.length * keys.length;
    let done = 0, failed = 0;
    const btn = $("tqFind");
    btn.textContent = "Ищу… нажмите, чтобы начать заново";
    const state = () => {
      if (run !== st.run) return;
      const n = [...st.quotes.values()].filter((q) => qMode(q) === mode && keys.includes(`${q.surah}:${q.ayah}`)).length;
      $("tqState").textContent = done < total
        ? `Читаю книги: ${done} из ${total} · найдено ${n}. Новые аяты разбираются до минуты, уже разобранные приходят сразу.`
        : `Готово: ${nQuotes(n)}${failed ? ` · не получилось ${failed}, нажмите «Найти цитаты» ещё раз` : ""}.`;
    };
    state();
    const queue = [...books];
    const worker = async () => {
      for (let book; (book = queue.shift());) {
        const seen = new Set();
        for (const k of keys) {
          if (run !== st.run) return;
          const [surah, ayah] = k.split(":").map(Number);
          try {
            const r = await api("/quran/tafsir/quotes", { method: "POST", body: JSON.stringify({ book, surah, ayah, mode }) });
            if (run !== st.run) return;
            if (r.hash && !seen.has(r.hash)) { seen.add(r.hash); for (const q of r.quotes || []) st.quotes.set(q.id, q); renderList(); }
          } catch (e) { failed++; console.warn("quotes", book, k, e); }
          done++; state();
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL, books.length) }, worker));
    if (run === st.run) { btn.textContent = "Найти цитаты"; state(); }
  }

  $("tqBooks").addEventListener("change", (e) => {
    const id = e.target.dataset?.book; if (!id) return;
    haptic();
    e.target.checked ? st.books.add(id) : st.books.delete(id);
    d.save();
  });
  $("tqModeSeg").addEventListener("click", (e) => {
    const b = e.target.closest("[data-v]"); if (!b) return;
    haptic(); setMode(b.dataset.v); d.save();
  });
  $("tqTags").addEventListener("click", (e) => {
    const b = e.target.closest("[data-tag]"); if (!b) return;
    haptic();
    const t = b.dataset.tag;
    if (!t) st.tags.clear(); else st.tags.has(t) ? st.tags.delete(t) : st.tags.add(t);
    renderTags(); renderList();
  });
  const foldClick = (e) => {
    const f = e.target.closest("[data-fold]"); if (!f) return false;
    haptic();
    const id = f.dataset.fold;
    st.fold.has(id) ? st.fold.delete(id) : st.fold.add(id);
    f.setAttribute("aria-expanded", String(!st.fold.has(id)));
    f.nextElementSibling?.classList.toggle("hidden", st.fold.has(id));
    return true;
  };
  $("tqList").addEventListener("click", (e) => {
    if (foldClick(e)) return;
    const b = e.target.closest("[data-a]"); if (!b) return;
    const id = b.closest("[data-id]").dataset.id, q = st.quotes.get(id);
    if (!q) return;
    haptic();
    if (b.dataset.a === "copy") return copy(citeOf(q));
    if (b.dataset.a === "ar") { st.openAr.has(id) ? st.openAr.delete(id) : st.openAr.add(id); return renderList(); }
    if (inNb(id)) dropNb(id); else { toNb(q); toast("В блокноте"); }
    renderList();
  });
  $("tqNb").addEventListener("click", (e) => {
    if (foldClick(e)) return;
    const add = e.target.closest("[data-note]");
    if (add) {
      haptic();
      const id = `note-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      st.nb.push({ id, k: add.dataset.note, kind: "note", text: "", at: Date.now() });
      renderNb();
      $("tqNb").querySelector(`[data-nb="${id}"] textarea`)?.focus();
      return;
    }
    const b = e.target.closest("[data-a]"); if (!b) return;
    const id = b.closest("[data-nb]").dataset.nb, x = st.nb.find((y) => y.id === id);
    if (!x) return;
    haptic();
    if (b.dataset.a === "copy") return copy(nbCite(x));
    if (b.dataset.a === "ar") { st.openAr.has(id) ? st.openAr.delete(id) : st.openAr.add(id); return renderNb(); }
    if (b.dataset.a === "reel") return x.text.trim() ? toggleReel(x) : toast("Сначала напишите заметку.");
    if (b.dataset.a === "del") { dropNb(id); renderList(); }
  });
  // Своя заметка сохраняется по ходу печати; карточку не перерисовываем, чтобы не сбить курсор.
  $("tqNb").addEventListener("input", (e) => {
    const t = e.target.closest(".tq-notetext"); if (!t) return;
    const x = st.nb.find((y) => y.id === t.closest("[data-nb]").dataset.nb);
    if (x) { x.text = t.value.slice(0, 8000); saveNb(); clearTimeout(headT); headT = setTimeout(() => paintNbHead(), 400); }
  });
  // Пустую заметку, из которой ушли, убираем; карточки не перерисовываем (иначе тап по соседней кнопке теряется).
  $("tqNb").addEventListener("focusout", (e) => {
    const t = e.target.closest(".tq-notetext"); if (!t) return;
    const el = t.closest("[data-nb]");
    const x = st.nb.find((y) => y.id === el.dataset.nb);
    if (x && !x.text.trim()) { st.nb = st.nb.filter((y) => y !== x); el.remove(); saveNb(); }
    paintNbHead();
  });
  $("tqNbAll").onclick = () => { haptic(); allToReel(); };
  $("tqNbCopy").onclick = () => { haptic(); const l = nbOrder().filter((x) => x.text.trim()); if (!l.length) return toast("Блокнот пуст."); copy(l.map(nbCite).join("\n\n———\n\n")); };
  $("tqNbUndo").onclick = () => { haptic(); if (!st.lastDel) return; st.nb.push(st.lastDel); st.lastDel = null; saveNb(); renderList(); };
  $("tqFind").onclick = find;
  $("tqName").addEventListener("change", () => { renderNb(); d.save(); });
  $("tqPassport").addEventListener("change", () => { haptic(); d.save(); });

  return {
    /** Сохранённые книги (или книги по умолчанию) и «Называть книгу». */
    restore(p) {
      const only = (list) => (list || []).filter((id) => bookOf(id));
      const ok = only(p.quoteBooks);
      st.booksBy = { [modes[0].id]: new Set(ok.length ? ok : modes[0].defaults) };
      for (const [m, list] of Object.entries(p.quoteModeBooks || {})) if (m !== modes[0].id && modes.some((x) => x.id === m)) st.booksBy[m] = new Set(only(list));
      st.mode = modes.some((m) => m.id === p.quoteMode) ? p.quoteMode : modes[0].id;
      st.books = st.booksBy[st.mode] || new Set(modeOf(st.mode).defaults.filter((b) => bookOf(b)));
      if (typeof p.quoteName === "boolean") $("tqName").checked = p.quoteName;
      if (typeof p.quotePassport === "boolean") $("tqPassport").checked = p.quotePassport;
      renderModes(); renderBooks(); renderTags();
    },
    prefs: () => {
      const by = { ...st.booksBy, [st.mode]: st.books };
      const first = modes[0].id;
      const rest = Object.fromEntries(Object.entries(by).filter(([m]) => m !== first).map(([m, set]) => [m, [...set]]));
      return { quoteBooks: [...(by[first] || [])], quoteMode: st.mode, quoteModeBooks: rest, quoteName: $("tqName").checked, quotePassport: $("tqPassport").checked };
    },
    /**
     * «Паспорт ролика» (Mi 2026-12-19): the quotes of the notebook that are in the reel's text, in its order, for the page
     * of sources (book, ayah, Russian text, Arabic original). Own notes are the user's words, not a source: left out.
     */
    passport() {
      const cur = d.getText();
      const sources = nbOrder().filter((x) => x.kind === "quote" && x.book && inReel(x, cur))
        .map((x) => ({ k: x.k, book: x.book, text: x.text.trim(), ...(x.ar ? { ar: x.ar } : {}), ...(x.translated ? { translated: true } : {}), ...(x.tag ? { tag: x.tag } : {}) }));
      return { passport: $("tqPassport").checked, sources };
    },
    /** Аяты поменялись: показываем цитаты только к выбранным. */
    refresh: renderList,
    /** Текст ролика поменяли руками: «✓ В ролике» в блокноте сверяется с ним. */
    textChanged() { if (!st.nbReady) return; clearTimeout(headT); headT = setTimeout(renderNb, 400); },
    init() { st.books = new Set(modes[0].defaults); renderModes(); renderBooks(); renderTags(); loadNb(); },
  };
}
