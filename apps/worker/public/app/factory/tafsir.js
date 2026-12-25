// «Тафсир» треда «Коран по темам» (Mi 2026-12-25: «должен быть блок тафсир… какие книги, какие темы… какой ты хочешь стиль.
// Либо по промпту… гибкость какая-то должна быть»). Сверху текст, который встанет в описание ролика этой темы: его читают,
// правят и меняют на другой комментарий ещё до сборки. Ниже — как такие тексты искать: лесенка, книги по порядку, стиль, свой наказ.
// Кнопки «Сохранить» нет, всё сохраняется само; где пишет ИИ, цена стоит на кнопке или в вопросе перед ним.
import { icon, NAMES } from "../platforms.js?v=20261224trial";
import { openSheet, sheet } from "../sheet.js?v=20261224trial";

const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const plural = (n, a, b, c) => { const m = n % 100, k = n % 10; return `${n} ${m > 10 && m < 20 ? c : k === 1 ? a : k > 1 && k < 5 ? b : c}`; };
/** «~35 центов», «~$33»: сколько возьмёт ИИ. */
const price = (usd) => { const c = Math.max(1, Math.round(usd * 100)); return c < 100 ? `~${plural(c, "цент", "цента", "центов")}` : `~$${Math.round(usd)}`; };
const SAVE_MS = 700; // пауза в наборе, после которой текст сохраняется
const RETRY_MS = 10_000; // нет связи: когда попробовать ещё раз
const POLL_MS = 4_000; // как часто спрашивать, пока ИИ пишет
const STAGE = { reading: "Читаю книги…", writing: "Пишу…", checking: "Сверяю с книгами…" };
const PATHS = { prev: "M14.5 5.5 8 12l6.5 6.5", next: "M9.5 5.5 16 12l-6.5 6.5", down: "m6 9.5 6 6 6-6" };
const mark = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[d]}"/></svg>`;
const buzz = () => window.Telegram?.WebApp?.HapticFeedback?.selectionChanged?.();

/** Итог в свёрнутой строке настроек: что встанет под ближайший ролик. */
export const tafsirSum = (t) => (!t ? "" : !t.on ? "выключен" : t.busy ? "ИИ пишет" : t.own ? "ваш текст" : t.step || "нет текста");

/** Правки уходят по одной. `flush` — сохранить недописанное сейчас: страницу закрывают. */
let chain = Promise.resolve(), flush = null;
const leaving = () => flush?.({ keepalive: true });
addEventListener("pagehide", leaving);
document.addEventListener("visibilitychange", () => { if (document.hidden) leaving(); });

/**
 * Список, где строку переставляют за ручку справа (образцы: Reorder в Ionic, «Пункт управления» iOS). Строка едет за
 * пальцем, соседние расступаются, у края шторки список сам прокручивается; с клавиатуры — стрелками. `moved()` — порядок
 * другой.
 */
function sortable(list, moved) {
  const scroll = list.closest(".pb-scroll");
  let held = false;
  for (const grip of list.querySelectorAll(".grip")) {
    const row = grip.parentElement;
    grip.onkeydown = (e) => {
      const next = e.key === "ArrowUp" ? row.previousElementSibling : e.key === "ArrowDown" ? row.nextElementSibling : null;
      if (!next) return;
      e.preventDefault(); next[e.key === "ArrowUp" ? "before" : "after"](row); grip.focus(); moved();
    };
    grip.onpointerdown = (e) => {
      if (held || e.button) return;
      e.preventDefault(); held = true;
      const rows = [...list.children], from = rows.indexOf(row), at = rows.map((r) => ({ top: r.offsetTop, h: r.offsetHeight })), { top, h } = at[from], y0 = e.clientY, s0 = scroll.scrollTop;
      let to = from, y = y0, frame = 0;
      grip.setPointerCapture(e.pointerId); list.classList.add("sorting"); row.classList.add("up");
      const place = () => {
        const dy = y - y0 + scroll.scrollTop - s0, mid = top + dy + h / 2, now = at.filter((a, i) => i !== from && a.top + a.h / 2 < mid).length;
        // Из списка строка не выезжает: сверху и снизу её срезало бы скругление.
        row.style.transform = `translateY(${Math.max(-top, Math.min(list.offsetHeight - h - top, dy))}px)`;
        if (now === to) return;
        to = now; buzz();
        rows.forEach((r, i) => { if (i !== from) r.style.transform = i > from && i <= to ? `translateY(${-h}px)` : i < from && i >= to ? `translateY(${h}px)` : ""; });
      };
      const edge = () => {
        const b = scroll.getBoundingClientRect(), up = b.top + 48 - y, down = y - b.bottom + 48;
        if (up > 0 || down > 0) { scroll.scrollTop += (up > 0 ? -up : down) / 4; place(); }
        frame = requestAnimationFrame(edge);
      };
      frame = requestAnimationFrame(edge);
      grip.onpointermove = (ev) => { y = ev.clientY; place(); };
      grip.onpointerup = grip.onpointercancel = () => {
        cancelAnimationFrame(frame); grip.onpointermove = grip.onpointerup = grip.onpointercancel = null;
        const way = at.slice(Math.min(from + 1, to), Math.max(from, to + 1)).reduce((n, a) => n + a.h, 0);
        row.classList.add("down"); row.style.transform = `translateY(${to > from ? way : -way}px)`;
        setTimeout(() => {
          list.classList.remove("sorting"); row.classList.remove("up", "down");
          for (const r of rows) r.style.transform = "";
          held = false;
          if (to !== from) { rows[to][to > from ? "after" : "before"](row); moved(); }
        }, 160);
      };
    };
  }
}

/** `api`, `toast`, `ask` — страницы; `changed(итог)` — под ближайшим роликом теперь другой текст или его нет. */
export function tafsirBlock(id, { api, toast, ask, changed }) {
  const url = `/factory/cycles/${id}/tafsir`, el = document.createElement("div"), $ = (q) => el.querySelector(q);
  el.className = "tb";
  /** `v` — всё, что сказал бот; `next` — итог о ближайшем ролике, его тема `home`; `turn` — ответ о теме, с которой ушли, не нужен. */
  let v = null, home = "", next = null, told = "", turn = 0, poll = 0, flying = 0, show = false, tab = "youtube";
  const busy = () => STAGE[v.topic.state], stepName = (s) => v.steps.find((x) => x.id === s)?.title || "";
  /** Что стоит под роликом, одним словом: чьи комментарии выбраны или ступень рассказа. */
  const kind = (t) => (t.who === "picked" ? t.authors.join(", ") : stepName(t.step));
  const bad = (text) => { const w = $("[data-bad]"); w.textContent = text || ""; w.hidden = !text; };

  /** Ответ бота. Он о теме, с которой уже ушли, — берутся только настройки. */
  function take(x) { v = !v || x.topic.at === v.topic.at ? x : { ...x, topic: v.topic }; paint(); watch(); }
  /** Нажатое уходит к боту по очереди. Не вышло — всё показывается как у бота. */
  const act = (path, method, d) => {
    const body = JSON.stringify({ at: v.topic.at, ...d }), r = chain.then(() => api(url + path, { method, body }));
    flying++; chain = r.then(() => {}, () => {});
    return r.then((x) => { flying--; take(x); return true; }, (e) => { flying--; toast(e.message); paint(); return false; });
  };
  const set = (d) => act("", "PUT", d), write = (d) => act("/write", "POST", d);

  /** Поле, которое сохраняется само: после паузы в наборе, при выходе из него и при уходе со страницы. */
  const field = (q, path, name) => {
    let kept = "", timer = 0;
    const tx = () => $(q), grow = () => { tx().parentElement.dataset.v = tx().value; };
    const save = (init) => {
      clearTimeout(timer);
      const text = tx()?.value.trim() ?? kept, was = kept;
      if (text === kept) return chain;
      const body = JSON.stringify({ at: v.topic.at, [name]: text }), put = () => api(url + path, { method: "PUT", body, ...init });
      kept = text;
      // Страницу закрывают: очереди запросов уже не дождаться.
      return chain = (init ? put() : chain.then(put)).then(take, (e) => {
        if (kept === text) kept = was;
        bad(e.code ? e.message : "Не сохранилось: нет связи. Текст на месте, попробую ещё раз.");
        if (!e.code) timer = setTimeout(save, RETRY_MS);
      });
    };
    return {
      save,
      /** Всё, что в поле, у бота есть. */
      saved: () => tx().value.trim() === kept,
      /** Текст от бота; под руками у того, кто пишет, поле не меняется. */
      put(t) { if (document.activeElement === tx()) return; if (tx().value.trim() !== t) tx().value = t; kept = t; grow(); },
      wire() { tx().oninput = () => { grow(); clearTimeout(timer); timer = setTimeout(save, SAVE_MS); }; tx().onblur = () => save(); },
    };
  };
  const text = field("[data-text]", "/text", "text"), wish = field("[data-wish]", "", "wish");

  // ---------- что на странице ----------
  /** Текста нет, или его писали по прежним настройкам: «Попробовать» зовёт ИИ, и на кнопке стоит цена. */
  const paid = () => v.writer.ready && !busy() && (v.topic.text ? v.topic.stale && v.topic.who !== "own" : !v.topic.undo);
  const row = (key, name) => `<button type="button" class="li" data-order="${key}"><span class="nm">${name}</span><span class="val"></span><i class="chev"></i></button>`;
  const source = (s) => `<div class="tb-s"><b>${esc(s.title)}</b><small>${esc([s.book, `к аяту ${s.k.split(":")[1]}`].filter(Boolean).join(" · "))}</small><p>${esc(s.ru)}</p><p class="ar${s.mushaf ? " qa" : ""}" dir="rtl" lang="ar">${esc(s.ar)}</p></div>`;
  function draw() {
    el.innerHTML = `<label class="li"><span class="nm">Тафсир в описании</span><input type="checkbox" class="sw" data-on /></label><div data-body>`
      + `<div class="tb-t"><button type="button" data-go="prev" aria-label="Предыдущая тема">${mark("prev")}</button><span><b data-name></b><small data-place></small></span><button type="button" data-go="next" aria-label="Следующая тема">${mark("next")}</button></div>`
      + `<button type="button" class="tb-step" aria-haspopup="dialog"><span></span>${mark("down")}</button>`
      + `<label class="tb-x"><textarea data-text rows="1" maxlength="2000" aria-label="Тафсир к этой теме"></textarea></label>`
      + `<div class="note warn" data-bad hidden></div><button type="button" class="po-own" data-undo>Вернуть исходный</button>`
      + `<div class="grp fold" data-src><button type="button" class="li fold-h" aria-expanded="false"><span class="nm">Откуда взято</span><span class="val"></span><i class="chev"></i></button><div class="fold-b" inert><div class="fold-in"></div></div></div>`
      + `<button type="button" class="gl" data-try></button>`
      + `<div class="tb-set">${row("steps", "Лесенка")}${row("books", "Книги")}<label class="li"><span class="nm">Стиль</span><select data-style>${v.styles.map((x) => `<option value="${x.id}">${esc(x.title)}</option>`).join("")}</select></label>`
      + (v.writer.ready ? `<label class="li"><span class="nm">ИИ пишет сам<small data-left></small></span><input type="checkbox" class="sw" data-ai /></label>` : "") + `</div>`
      + `<div class="sub">Свой наказ</div><label class="tb-x"><textarea data-wish rows="2" maxlength="600" aria-label="Свой наказ" placeholder="Например: чаще приводи слова сподвижников"></textarea></label></div>`;
    text.wire(); wish.wire();
    const f = $("[data-src]"), h = f.firstElementChild;
    h.onclick = () => { const open = f.classList.toggle("open"); h.setAttribute("aria-expanded", String(open)); h.nextElementSibling.toggleAttribute("inert", !open); places(); };
    for (const b of el.querySelectorAll("[data-go]")) b.onclick = () => go(v.topic[b.dataset.go]);
    for (const b of el.querySelectorAll("[data-order]")) b.onclick = () => order(b.dataset.order);
    $(".tb-step").onclick = choose; $("[data-undo]").onclick = undo; $("[data-try]").onclick = tryIt;
    $("[data-on]").onchange = (e) => { $("[data-body]").hidden = !e.target.checked; set({ on: e.target.checked }); };
    $("[data-style]").onchange = (e) => set({ style: e.target.value });
    if ($("[data-ai]")) $("[data-ai]").onchange = async (e) => {
      const w = v.writer, on = e.target.checked;
      if (on && !(await ask(`ИИ напишет тафсир к каждому ролику, у которого его ещё нет: ${price(w.price)} за ролик.${w.left > 1 ? ` Впереди ${plural(w.left, "такая тема", "такие темы", "таких тем")}, это ${price(w.price * w.left)} за все.` : ""} Включить?`))) return paint();
      set({ ai: on });
    };
  }
  /** Места из книг рисуются, когда список открывают: до того шрифт мусхафа незачем и качать. */
  function places() {
    const f = $("[data-src]"), list = v.topic.sources.map(source).join("");
    if (f.classList.contains("open") && f._list !== list) f.querySelector(".fold-in").innerHTML = f._list = list;
  }
  /** Всё показанное — как у бота. Части меняются на месте: палец не промахивается мимо кнопки, которую успели нарисовать заново. */
  function paint() {
    if (flying) return;
    const t = v.topic, w = v.writer, on = (list) => list.filter((x) => x.on).length;
    $("[data-on]").checked = v.on; $("[data-body]").hidden = !v.on;
    $("[data-name]").textContent = t.name; $("[data-place]").textContent = t.place;
    for (const b of el.querySelectorAll("[data-go]")) b.disabled = !t[b.dataset.go];
    $(".tb-step").hidden = !t.step && !t.comments && !w.ready; $(".tb-step span").textContent = kind(t) || (t.comments ? "Выбрать комментарий" : "По лесенке");
    text.put(t.text); wish.put(v.wish); bad(t.error);
    $("[data-text]").placeholder = t.undo ? "Под этим роликом тафсира не будет" : "Текста к этой теме ещё нет";
    $("[data-undo]").hidden = !t.undo;
    $("[data-src]").hidden = !t.sources.length; $("[data-src] .val").textContent = plural(t.sources.length, "место", "места", "мест"); places();
    const go = $("[data-try]"); go.disabled = !!busy(); go.classList.toggle("live", !!busy()); go.textContent = busy() || (paid() ? `Попробовать · ${price(w.price)}` : "Попробовать");
    $('[data-order="steps"] .val').textContent = plural(on(v.steps), "ступень", "ступени", "ступеней");
    $('[data-order="books"] .val').textContent = plural(on(v.books), "книга", "книги", "книг");
    $("[data-style]").value = v.style;
    if ($("[data-ai]")) { $("[data-ai]").checked = v.ai; $("[data-left]").textContent = w.left ? `${plural(w.left, "тема", "темы", "тем")} ещё без текста, ${price(w.price)} за каждую` : "у всех тем текст уже есть"; }
    if (t.at === home) next = { step: kind(t), own: t.who === "own", busy: !!busy(), text: t.text };
    const now = JSON.stringify([v.on, next]);
    if (now !== told) { told = now; changed({ on: v.on, ...next }); }
  }

  // ---------- темы ----------
  const look = (at) => api(`${url}?at=${encodeURIComponent(at)}`);
  /** Соседняя тема. Сначала уходит недописанное: не ушло — остаёмся, иначе набранное пропадёт. */
  async function go(at) {
    const my = ++turn, body = $("[data-body]");
    document.activeElement?.blur?.(); await text.save();
    if (!text.saved() || my !== turn) return;
    body.classList.add("wait");
    try { const x = await look(at); if (my === turn) { v = x; show = false; paint(); watch(); } } catch (e) { toast(e.message); }
    if (my === turn) body.classList.remove("wait");
  }
  /** Пока ИИ пишет, спрашиваем, как дела. Ушли со страницы — перестаём: текст сохранится и без неё. */
  function watch() {
    clearTimeout(poll);
    if (!busy()) return;
    poll = setTimeout(async () => {
      const my = turn;
      if (!el.isConnected) return;
      try {
        const x = await look(v.topic.at);
        if (my !== turn) return;
        take(x);
        if (busy()) return;
        if (show && !v.topic.error && !sheet) posts();
        show = false;
      } catch { if (my === turn) watch(); }
    }, POLL_MS);
  }

  // ---------- «Попробовать» и ступень ----------
  /** ИИ берётся за текст; `after` — показать готовое описание, когда он закончит. */
  const begin = async (d, after) => { show = false; if (await write(d) && busy()) { show = after; toast("Это займёт несколько минут. Можно уйти со страницы: текст сохранится сам"); } };
  async function tryIt() {
    document.activeElement?.blur?.(); await text.save();
    if (!text.saved()) return;
    if (paid()) begin({}, true); else posts();
  }
  async function undo() {
    if (v.topic.who === "own" && !(await ask("Вернуть исходный текст? Ваш сотрётся."))) return;
    act("/text", "PUT", { text: null });
  }
  /** Готовое описание этой темы на каждой площадке: видно сразу, ролик для этого не собирается. */
  async function posts() {
    let list; try { list = (await api(`${url}/posts?at=${encodeURIComponent(v.topic.at)}`)).posts; } catch (e) { return toast(e.message); }
    const s = openSheet("Описание", () => {
      const x = list.find((p) => p.id === tab) ?? list[0];
      return `<div class="seg" role="tablist">${list.map((p) => `<button type="button" role="tab" aria-selected="${p === x}" aria-label="${NAMES[p.id]}" class="${p === x ? "on" : ""}" data-tab="${p.id}">${icon(p.id, "s")}</button>`).join("")}</div>`
        // Ссылки в примере только показаны: нажимать их здесь незачем.
        + `<div class="pv"><b>${esc(x.title)}</b><p>${x.html.replace(/<a href="[^"]*">/g, '<span class="lnk">').replace(/<\/a>/g, "</span>")}</p></div>`
        + (v.writer.ready && v.topic.step && !["own", "picked"].includes(v.topic.who) ? `<button type="button" class="gl" data-anew>Написать заново · ${price(v.writer.price)}</button>` : "");
    }, (box) => {
      for (const b of box.querySelectorAll("[data-tab]")) b.onclick = () => { tab = b.dataset.tab; buzz(); s.redraw(); };
      const anew = box.querySelector("[data-anew]");
      if (anew) anew.onclick = () => { s.close(); begin({ step: v.topic.step, fresh: true }, true); };
    }, { cls: "tall" });
  }
  /**
   * Комментарии книг к аятам темы по ступеням лесенки (Mi 2026-12-25: «у нас есть тема, к этой теме надо выбрать комментарий
   * тафсира»). Они уже переведены: нажатый сразу встаёт в описание, можно взять несколько. Рассказ от ИИ — последней строкой.
   */
  async function choose() {
    if (busy()) return toast("ИИ ещё пишет эту тему");
    document.activeElement?.blur?.(); await text.save();
    if (!text.saved()) return;
    if (!v.topic.comments && !v.topic.ready) return chooseStep();
    let d; try { d = await api(`${url}/comments?at=${encodeURIComponent(v.topic.at)}`); } catch (e) { return toast(e.message); }
    let on = new Set(d.groups.flatMap((g) => g.list.filter((c) => c.on).map((c) => c.id)));
    const first = Math.max(0, d.groups.findIndex((g) => g.list.some((c) => c.on)));
    const line = (id, title, body, foot) => `<button type="button" class="li cm" role="checkbox" aria-checked="false" data-id="${esc(id)}"><span class="nm">${esc(title)}<small>${esc(body)}</small>${foot ? `<small class="who">${esc(foot)}</small>` : ""}</span><i class="tick"></i></button>`;
    const s = openSheet("Комментарий", () => (d.ready ? `<div class="grp">${line("", "Готовый рассказ", d.ready.text.split("\n\n")[0], `${d.ready.step} · несколько книг`)}</div>` : "")
      + d.groups.map((g, i) => `<div class="grp fold${i === first ? " open" : ""}"><button type="button" class="li fold-h" aria-expanded="${i === first}"><span class="nm">${esc(g.title)}</span><span class="val"></span><i class="chev"></i></button><div class="fold-b"${i === first ? "" : " inert"}><div class="fold-in">${g.list.map((c) => line(c.id, c.stamp, c.ru, [c.by, c.book, `аят ${c.ayah}`].filter((x, j, a) => x && a.indexOf(x) === j).join(" · "))).join("")}</div></div></div>`).join("")
      + (v.writer.ready ? `<div class="grp"><button type="button" class="li" data-ai><span class="nm">Рассказ от ИИ</span><span class="val">${price(v.writer.price)}</span><i class="chev"></i></button></div>` : ""), (box) => {
      const mark = () => {
        for (const b of box.querySelectorAll("[data-id]")) b.setAttribute("aria-checked", String(b.dataset.id ? on.has(b.dataset.id) : !on.size && v.topic.who === "ready"));
        for (const f of box.querySelectorAll(".fold")) { const n = f.querySelectorAll('[aria-checked="true"]').length, all = f.querySelectorAll("[data-id]").length; f.querySelector(".val").textContent = n ? `${n} из ${all}` : all; f.classList.toggle("has", !!n); }
      };
      for (const f of box.querySelectorAll(".fold")) f.firstElementChild.onclick = () => { const open = f.classList.toggle("open"); f.firstElementChild.setAttribute("aria-expanded", String(open)); f.lastElementChild.toggleAttribute("inert", !open); };
      for (const b of box.querySelectorAll("[data-id]")) b.onclick = async () => {
        if (v.topic.who === "own" && !(await ask("Поставить этот комментарий? Ваш текст сотрётся."))) return;
        const was = on, id = b.dataset.id;
        on = new Set(on); if (!id) on.clear(); else if (!on.delete(id)) on.add(id);
        buzz(); mark();
        if (!(await act("/comments", "PUT", { ids: [...on] }))) on = was;
        mark();
      };
      if (box.querySelector("[data-ai]")) box.querySelector("[data-ai]").onclick = () => { s.close(); chooseStep(); };
      mark();
    }, { cls: "tall" });
  }
  /** Ступени лесенки: у пройденных видно, почему они не подошли. */
  function chooseStep() {
    const t = v.topic, why = new Map(t.passed.map((x) => [x.step, x.why || "К этим аятам ничего не нашлось"]));
    const s = openSheet("Ступень", () => `<div class="grp">${v.steps.map((x) => `<button type="button" class="li" role="radio" aria-checked="${x.id === t.step}" data-id="${x.id}"><span class="nm">${esc(x.title)}<small>${esc(why.get(x.id) || x.about)}</small></span><i class="tick"></i></button>`).join("")}</div>`, (box) => {
      for (const b of box.querySelectorAll("[data-id]")) b.onclick = async () => {
        const step = b.dataset.id, mine = t.who === "own" ? " Ваш текст сотрётся." : "";
        if (step === t.step) { s.close(); if (mine) undo(); return; }
        if (busy()) return toast("ИИ ещё пишет эту тему");
        if (step === t.ready ? mine && !(await ask(`Поставить готовый текст?${mine}`)) : v.writer.ready && !(await ask(`Написать текст ступени «${stepName(step)}»? ИИ возьмёт ${price(v.writer.price)}.${mine}`))) return;
        s.close(); begin({ step }, false);
      };
    });
  }

  // ---------- лесенка и книги ----------
  /** `key`: ступени или книги. Номер в кружке — что идёт в ход и каким по счёту, нажатие выключает; порядок меняют за ручку. */
  function order(key) {
    const steps = key === "steps", small = (x) => `<span class="nm">${esc(x.title)}<small>${esc(x.about ?? x.line)}</small></span>`;
    const s = openSheet(steps ? "Лесенка" : "Книги", () => `<div class="grp">${v[key].map((x) => `<div class="li sr${x.on ? " on" : ""}" data-id="${x.id}"><button type="button" class="acc-b"><i class="n"></i>${small(x)}</button><span class="grip" role="button" tabindex="0" aria-label="Переставить: ${esc(x.title)}"></span></div>`).join("")}</div>`
      + (steps || !v.more.length ? "" : `<div class="sec">Ещё книги</div><div class="grp">${v.more.map((x) => `<button type="button" class="li" data-add="${x.id}">${small(x)}<i class="plus"></i></button>`).join("")}</div>`), (box) => {
      const list = box.querySelector(".grp"), ids = (on) => [...list.children].filter((r) => on === undefined || r.classList.contains("on") === on).map((r) => r.dataset.id);
      const count = () => { let n = 0; for (const r of list.children) { const on = r.classList.contains("on"); r.querySelector(".n").textContent = on ? ++n : ""; r.firstElementChild.setAttribute("aria-pressed", String(on)); } };
      const keep = () => { count(); set({ [key]: ids(), [`${key}Off`]: ids(false) }); };
      for (const r of list.children) r.firstElementChild.onclick = () => {
        // Последняя не выключается: искать было бы негде.
        if (r.classList.contains("on") && ids(true).length === 1) return toast(steps ? "Хотя бы одна ступень нужна" : "Хотя бы одна книга нужна");
        r.classList.toggle("on"); buzz(); keep();
      };
      for (const b of box.querySelectorAll("[data-add]")) b.onclick = async () => { b.disabled = true; if (await set({ add: b.dataset.add })) s.redraw(); else b.disabled = false; };
      sortable(list, keep); count();
    });
  }

  const load = () => {
    el.innerHTML = '<div class="tb-load"></div>';
    chain.then(() => api(url)).then((x) => { v = x; home = x.topic.at; draw(); paint(); watch(); }, (e) => {
      el.innerHTML = `<div class="note warn">${esc(e.message)}</div><button type="button" class="po-own">Ещё раз</button>`;
      el.lastChild.onclick = load;
    });
  };
  const save = (init) => { if (v) { text.save(init); wish.save(init); } return chain; };
  flush?.(); flush = save;
  load();
  return { el, save };
}
