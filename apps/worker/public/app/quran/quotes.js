/**
 * «Цитаты из тафсиров» (Mi 2026-12-19, в разработке, пока только владельцу) на странице тафсира.
 * Книги отмечаются строками, «Найти цитаты» спрашивает сервер книгу за книгой и аят за аятом, карточки появляются по мере
 * ответа и раскладываются по аятам. Текст кусочка всегда из книги слово в слово (ИИ только выбирает); у арабских книг
 * показан перевод, оригинал под кнопкой. Отмеченные «В ролик» собираются в текст тафсира, который читает диктор.
 */

const GROUPS = [["classic", "Классические · на арабском"], ["lang", "Язык · на арабском"], ["ru", "На русском"]];
/** Сколько книг спрашиваем сразу (каждая идёт по аятам по очереди: общий текст нескольких аятов разбирается один раз). */
const PARALLEL = 3;

export function initQuotes(d) {
  const { $, api, toast, haptic, esc } = d;
  const cfg = d.cfg;
  const st = { books: new Set(), tags: new Set(), quotes: new Map(), picked: [], run: 0, openAr: new Set() };
  const bookOf = (id) => cfg.books.find((b) => b.id === id);
  const bookOrder = (id) => cfg.books.findIndex((b) => b.id === id);

  function renderBooks() {
    $("tqBooks").innerHTML = GROUPS.map(([g, head]) => {
      const items = cfg.books.filter((b) => b.group === g);
      return items.length ? `<div class="tq-gh">${head}</div><div class="tf-grp">` + items.map((b) =>
        `<label class="tf-li tq-book"><span class="tf-nm">${esc(b.title)}<small>${esc(b.book)}</small></span><input type="checkbox" class="switch" data-book="${esc(b.id)}"${st.books.has(b.id) ? " checked" : ""} /></label>`).join("") + `</div>` : "";
    }).join("");
  }
  function renderTags() {
    $("tqTags").innerHTML = `<button type="button" class="tq-chip${st.tags.size ? "" : " on"}" data-tag="">Все</button>` +
      cfg.tags.map((t) => `<button type="button" class="tq-chip${st.tags.has(t.id) ? " on" : ""}" data-tag="${esc(t.id)}">${esc(t.title)}</button>`).join("");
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
    const shown = [...st.quotes.values()].filter((q) => keys.includes(`${q.surah}:${q.ayah}`) && (!st.tags.size || st.tags.has(q.tag)));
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
    return `<article class="tq-card${on ? " on" : ""}" data-id="${esc(q.id)}">
      <div class="tq-top"><span class="tq-tag">${esc(tagTitle(q.tag))}</span><span class="tq-src">${esc(b?.title || q.book)}${q.translated ? " · перевод" : ""}</span><span class="tq-sec">≈ ${secOf(q.ru)} с</span></div>
      <p class="tq-ru">${esc(q.ru)}</p>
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
    return `${q.ru}\n\n${q.ar ? `${q.ar}\n\n` : ""}— ${b?.title || q.book}, «${b?.book || ""}», к аяту ${q.surah}:${q.ayah}${q.translated ? " (перевод с арабского)" : ""}`;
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
    const total = books.length * keys.length;
    let done = 0, failed = 0;
    const btn = $("tqFind");
    btn.textContent = "Ищу… нажмите, чтобы начать заново";
    const state = () => {
      if (run !== st.run) return;
      const n = [...st.quotes.values()].filter((q) => keys.includes(`${q.surah}:${q.ayah}`)).length;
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
            const r = await api("/quran/tafsir/quotes", { method: "POST", body: JSON.stringify({ book, surah, ayah }) });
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
      const ok = (p.quoteBooks || []).filter((id) => bookOf(id));
      st.books = new Set(ok.length ? ok : cfg.defaults);
      if (typeof p.quoteName === "boolean") $("tqName").checked = p.quoteName;
      renderBooks();
    },
    prefs: () => ({ quoteBooks: [...st.books], quoteName: $("tqName").checked }),
    /** Аяты поменялись: показываем цитаты только к выбранным. */
    refresh: renderList,
    init() { st.books = new Set(cfg.defaults); renderBooks(); renderTags(); },
  };
}
