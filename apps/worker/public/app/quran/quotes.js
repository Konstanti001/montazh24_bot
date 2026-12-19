/**
 * «Цитаты из тафсиров» (Mi 2026-12-19, в разработке, пока только владельцу) на странице тафсира.
 * Книги отмечаются строками, «Найти цитаты» спрашивает сервер книгу за книгой и аят за аятом, карточки появляются по мере
 * ответа и раскладываются по аятам. Текст кусочка всегда из книги слово в слово (ИИ только выбирает); у арабских книг
 * показан перевод, оригинал под кнопкой. Отмеченные «В ролик» собираются в текст тафсира, который читает диктор.
 * Режимы (Mi 2026-12-19): что ИИ ищет в книгах — «Ключевые цитаты», «Логика связки» (с пояснением, что уловил автор);
 * новый режим добавляется на сервере (QUOTE_MODES) и сам появляется здесь сегментом, со своими темами и книгами.
 */

const GROUPS = [["logic", "Смысл и логика аятов · на арабском"], ["classic", "Классические · на арабском"], ["lang", "Язык · на арабском"], ["ru", "На русском"]];
/** Сколько книг спрашиваем сразу (каждая идёт по аятам по очереди: общий текст нескольких аятов разбирается один раз). */
const PARALLEL = 3;

export function initQuotes(d) {
  const { $, api, toast, haptic, esc } = d;
  const cfg = d.cfg;
  const modes = cfg.modes?.length ? cfg.modes : [{ id: "key", title: "Цитаты", about: "", tags: cfg.tags.map((t) => t.id), defaults: cfg.defaults, explain: false }];
  const st = { mode: modes[0].id, books: new Set(), booksBy: {}, tags: new Set(), quotes: new Map(), picked: [], run: 0, openAr: new Set() };
  const modeOf = (id) => modes.find((m) => m.id === id) || modes[0];
  const qMode = (q) => q.mode || "key";
  const bookOf = (id) => cfg.books.find((b) => b.id === id);
  const bookOrder = (id) => cfg.books.findIndex((b) => b.id === id);

  function renderBooks() {
    $("tqBooks").innerHTML = GROUPS.map(([g, head]) => {
      const items = cfg.books.filter((b) => b.group === g);
      return items.length ? `<div class="tq-gh tq-g-${g}">${head}</div><div class="tf-grp tq-g-${g}">` + items.map((b) =>
        `<label class="tf-li tq-book"><span class="tf-nm">${esc(b.title)}<small>${esc(b.book)}</small></span><input type="checkbox" class="switch" data-book="${esc(b.id)}"${st.books.has(b.id) ? " checked" : ""} /></label>`).join("") + `</div>` : "";
    }).join("");
  }
  function renderModes() {
    const box = $("tqModeSeg");
    box.classList.toggle("hidden", modes.length < 2);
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
      html += `<div class="tq-ay">Аят ${esc(k)} · ${list.length}</div>` + list.map(card).join("");
    }
    $("tqList").innerHTML = html;
    paintPicked();
  }
  function card(q) {
    const b = bookOf(q.book);
    const on = st.picked.includes(q.id);
    const open = st.openAr.has(q.id);
    return `<article class="tq-card${on ? " on" : ""}${b ? ` tq-g-${esc(b.group)}` : ""}" data-id="${esc(q.id)}">
      <div class="tq-top"><span class="tq-tag">${esc(tagTitle(q.tag))}</span><span class="tq-src">${esc(b?.title || q.book)}${q.translated ? " · перевод" : ""}</span><span class="tq-sec">≈ ${secOf(q.ru)} с</span></div>
      <p class="tq-ru">${esc(q.ru)}</p>
      ${q.why ? `<p class="tq-why"><b>Что уловил автор</b>${esc(q.why)}</p>` : ""}
      ${q.ar ? `<p class="tq-ar${open ? "" : " hidden"}" dir="rtl" lang="ar">${esc(q.ar)}</p>` : ""}
      <div class="tq-act">
        ${q.ar ? `<button type="button" data-a="ar">${open ? "Скрыть" : "Оригинал"}</button>` : ""}
        <button type="button" data-a="copy">Копировать</button>
        <button type="button" data-a="pick" class="tq-pick" aria-pressed="${on}">${on ? "✓ В ролике" : "＋ В ролик"}</button>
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
  /** Отмеченные кусочки по порядку аятов (внутри аята — в порядке нажатия). */
  function pickedQuotes() {
    const keys = chosenKeys();
    return st.picked.map((id) => st.quotes.get(id)).filter(Boolean)
      .map((q, i) => ({ q, i, k: keys.indexOf(`${q.surah}:${q.ayah}`) }))
      .sort((x, y) => (x.k < 0 ? 1e6 : x.k) - (y.k < 0 ? 1e6 : y.k) || x.i - y.i).map((x) => x.q);
  }
  function compose() {
    const name = $("tqName").checked;
    const text = pickedQuotes().map((q) => {
      const t = bookOf(q.book)?.title || "";
      return name && t ? `${t[0].toUpperCase()}${t.slice(1)}: ${q.ru}` : q.ru;
    }).join("\n\n");
    d.onText(text);
  }
  function paintPicked() {
    const list = pickedQuotes();
    $("tqPicked").classList.toggle("hidden", !list.length);
    $("tqPickedN").innerHTML = `Выбрано ${list.length}<small>≈ ${fmtSec(list.reduce((a, q) => a + secOf(q.ru), 0))}</small>`;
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
  $("tqList").addEventListener("click", (e) => {
    const b = e.target.closest("[data-a]"); if (!b) return;
    const id = b.closest("[data-id]").dataset.id, q = st.quotes.get(id);
    if (!q) return;
    haptic();
    if (b.dataset.a === "copy") return copy(citeOf(q));
    if (b.dataset.a === "ar") { st.openAr.has(id) ? st.openAr.delete(id) : st.openAr.add(id); return renderList(); }
    const i = st.picked.indexOf(id);
    if (i >= 0) st.picked.splice(i, 1); else st.picked.push(id);
    renderList(); compose();
  });
  $("tqFind").onclick = find;
  $("tqName").addEventListener("change", () => { if (st.picked.length) compose(); d.save(); });
  $("tqCopyAll").onclick = () => { haptic(); copy(pickedQuotes().map(citeOf).join("\n\n———\n\n")); };
  $("tqClear").onclick = () => { haptic(); st.picked = []; renderList(); compose(); };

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
      renderModes(); renderBooks(); renderTags();
    },
    prefs: () => {
      const by = { ...st.booksBy, [st.mode]: st.books };
      const first = modes[0].id;
      const rest = Object.fromEntries(Object.entries(by).filter(([m]) => m !== first).map(([m, set]) => [m, [...set]]));
      return { quoteBooks: [...(by[first] || [])], quoteMode: st.mode, quoteModeBooks: rest, quoteName: $("tqName").checked };
    },
    /** Аяты поменялись: показываем цитаты только к выбранным. */
    refresh: renderList,
    init() { st.books = new Set(modes[0].defaults); renderModes(); renderBooks(); renderTags(); },
  };
}
