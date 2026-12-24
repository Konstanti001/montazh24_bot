// «Название роликов» и «Описание роликов» треда «Коран по темам» (Mi 2026-12-24: «на этом этапе нужно иметь возможность
// отредактировать название в соцсетях, описание… чтобы подстановки были, чтобы можно было выбрать»). Текст один на все
// ролики треда: вставки бот заменяет данными каждого. Стоит под пробным роликом, а у запущенного треда — в настройках;
// что вышло, видно тут же на ролике («Как в YouTube», ../ytlayer.js) или строкой под полем. Кнопки «Сохранить» нет:
// набранное сохраняется само.
import { shortsLayer } from "../ytlayer.js?v=20261224post";
import { addToText, addToTitle, dropFromText, dropFromTitle, fieldsIn, fillTitle, plain, solid, titleLength, wholeFields } from "./posttitle.js?v=20261224name";

const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const SAVE_MS = 700; // пауза в наборе, после которой текст сохраняется
const RETRY_MS = 10_000; // нет связи: когда попробовать ещё раз
/** Правки уходят по одной, и новая страница того же треда ждёт последнюю. `flush` — сохранить недописанное сейчас. */
let chain = Promise.resolve(), flush = null;
const leaving = () => flush?.({ keepalive: true });
addEventListener("pagehide", leaving);
document.addEventListener("visibilitychange", () => { if (document.hidden) leaving(); });

/**
 * Поле, где вставка — капсула. Под прозрачным текстом поля лежит тот же текст: вставки в нём закрашены, а их скобки
 * невидимы и служат капсуле полями. Набирают в обычном поле, поэтому курсор, выделение и клавиатура телефона родные.
 * Пробелы внутри вставки в поле неразрывные (`solid`): капсула переходит на новую строку целиком.
 * `line` — текст в одну строку, `drop` — как убрать из него вставку, которую стёрли с клавиатуры. `edited()` зовётся
 * после каждой правки, `left()` — когда из поля вышли.
 */
function pillField({ name, max, line, drop, fields }, edited, left) {
  const ids = fields.map((f) => f.id), box = document.createElement("div");
  box.className = "tf";
  box.innerHTML = `<div aria-hidden="true"></div><textarea rows="1" maxlength="${max}" aria-label="${name}" autocomplete="off" autocorrect="off" spellcheck="false"${line ? ' enterkeyhint="done"' : ""}></textarea>`;
  const [back, tx] = box.children;
  let was = "", caret = null, last = 0;
  const paint = () => {
    let html = "", at = 0;
    for (const t of fieldsIn(was, ids)) {
      const none = !fields.find((f) => f.id === t.id).value;
      html += `${esc(was.slice(at, t.from))}<b${none ? ' class="none"' : ""}><i>{</i>${esc(was.slice(t.from + 1, t.to - 1))}<i>}</i></b>`;
      at = t.to;
    }
    // Последняя пустая строка тоже имеет высоту: поле растёт вместе с текстом под ним.
    back.innerHTML = `${html}${esc(was.slice(at))}\u200b`;
  };
  const set = (t, to) => {
    const text = solid(t);
    if (tx.value !== text) tx.value = text;
    if (to !== undefined) {
      const live = document.activeElement === tx;
      if (live) tx.setSelectionRange(to, to);
      // Место, где человек стоял, после замены текста другое; без него вставка описания встаёт новой строкой в конце.
      caret = live || caret ? [to, to] : null;
    }
    was = text; paint();
  };
  tx.oninput = () => {
    let now = tx.value, at = tx.selectionEnd;
    if (line && now.includes("\n")) { const head = now.slice(0, at).replace(/\s*\n\s*/g, " "); now = head + now.slice(at).replace(/\s*\n\s*/g, " "); at = head.length; }
    const less = now.length < was.length;
    [now, at] = wholeFields(was, now, at, ids) ?? [now, at];
    // Стёртая вставка уходит из названия вместе со своим знаком, как снятая капсулой.
    const gone = drop && less ? fieldsIn(was, ids).filter((t) => !fieldsIn(now, ids).some((x) => x.id === t.id)) : [];
    if (gone.length === 1 && now.length >= was.length - (gone[0].to - gone[0].from) - 1) {
      now = drop(was, gone[0].id, ids);
      for (at = 0; at < now.length && now[at] === was[at];) at++;
    }
    set(now, tx.value === solid(now) ? undefined : at);
    edited();
  };
  // Курсор не встаёт внутрь вставки: нажали на неё — он у ближнего края, шагнули стрелкой — у дальнего.
  const aside = () => {
    if (document.activeElement !== tx) return;
    const p = tx.selectionStart, t = p === tx.selectionEnd && fieldsIn(was, ids).find((x) => p > x.from && p < x.to);
    if (t) { const to = p - last === 1 ? t.to : last - p === 1 ? t.from : p - t.from < t.to - p ? t.from : t.to; last = to; tx.setSelectionRange(to, to); } else last = p;
  };
  tx.onfocus = () => document.addEventListener("selectionchange", aside);
  tx.onblur = () => { document.removeEventListener("selectionchange", aside); caret = [tx.selectionStart, tx.selectionEnd]; left(); };
  if (line) tx.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); tx.blur(); } };
  return {
    box, set,
    get text() { return plain(was); },
    get busy() { return document.activeElement === tx; },
    get caret() { return document.activeElement === tx ? [tx.selectionStart, tx.selectionEnd] : caret; },
    has: (id) => fieldsIn(was, ids).some((t) => t.id === id),
  };
}

/**
 * `api`, `toast`, `ask` — страницы. Ответ: сам блок `el` и экран YouTube для проигрывателя `layer`; `save()` — отправить
 * недописанное сейчас, `renamed()` — у треда новое название: вставка на ролике и в примерах следует за ним.
 */
export function postTexts(id, { api, toast, ask }) {
  const el = document.createElement("div"), layer = shortsLayer(), url = `/factory/cycles/${id}/post`;
  el.className = "po";
  let view = null, timer = 0;
  /** Что стоит в полях, что из этого уже есть у бота и о чём ещё не сказано «сохранено». */
  const f = {}, kept = {}, fresh = new Set();
  const KINDS = { title: { name: "Название роликов", own: "Вернуть исходное название", saved: "Название сохранено для всех роликов треда" }, text: { name: "Описание роликов", own: "Вернуть общий шаблон", saved: "Описание сохранено для всех роликов треда" } };
  const $ = (q) => el.querySelector(q);

  /** Всё, что зависит от набранного: название на ролике, счётчик, какие вставки взяты. */
  const show = () => {
    const values = Object.fromEntries(view.title.fields.map((x) => [x.id, x.value])), own = f.title.text.trim() || view.title.text;
    const title = fillTitle(own, values, view.title.max), n = titleLength(own, values), long = n > view.title.max;
    layer.update({ title, text: view.youtube.description });
    $("[data-n]").textContent = `${n} из ${view.title.max}${long ? ", тема сократится" : ""}`;
    $("[data-n]").classList.toggle("warn", long);
    $('[data-ex="title"]').textContent = title;
    $('[data-ex="text"]').textContent = view.youtube.description;
    $("[data-state]").textContent = view.text.own ? "своё" : "общее";
    for (const k of Object.keys(KINDS)) {
      $(`[data-own="${k}"]`).hidden = !view[k].own;
      for (const b of el.querySelectorAll(`[data-in="${k}"]`)) { const on = f[k].has(b.dataset.f); b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); }
    }
  };
  const bad = (k, text) => { const w = $(`[data-bad="${k}"]`); w.textContent = text; w.hidden = !text; };
  const tell = (k) => { if (fresh.delete(k)) toast(KINDS[k].saved); };

  /** Отправляет то, чего у бота ещё нет. */
  const save = (init) => {
    clearTimeout(timer);
    if (!view) return chain;
    const d = Object.fromEntries(Object.keys(KINDS).map((k) => [k, f[k].text.trim()]).filter(([k, v]) => v !== kept[k]));
    if (!Object.keys(d).length) return chain;
    const put = () => api(url, { method: "PUT", body: JSON.stringify(d), ...init });
    const before = { ...kept }; Object.assign(kept, d);
    // Страницу закрывают: очереди запросов уже не дождаться.
    return chain = (init ? put() : chain.then(put)).then((v) => {
      view = v;
      for (const k of Object.keys(d)) {
        bad(k, "");
        if (f[k].text.trim() !== d[k]) continue;
        kept[k] = v[k].text;
        // Пустое поле снова получает исходный текст, но не под руками у того, кто его только что очистил.
        if (!f[k].busy) f[k].set(v[k].text);
      }
      show();
      // Пока набирают, молчим; скажем, когда из поля выйдут.
      for (const k of Object.keys(d)) { fresh.add(k); if (!f[k].busy) tell(k); }
    }, (e) => {
      for (const k of Object.keys(d)) { if (kept[k] === d[k]) kept[k] = before[k]; bad(k, e.code ? e.message : "Не сохранилось: нет связи. Текст на месте, попробую ещё раз."); }
      if (!e.code) timer = setTimeout(save, RETRY_MS);
    });
  };
  const typed = (k) => { bad(k, ""); show(); clearTimeout(timer); timer = setTimeout(save, SAVE_MS); };
  const put = (k, text, at = text.length) => { f[k].set(text, at); typed(k); };
  const leave = (k) => save().then(() => { tell(k); if (!f[k].busy && !f[k].text.trim()) f[k].set(view[k].text); });

  const chips = (k) => `<div class="chips">${view[k].fields.map((x) => `<button type="button" class="chip" data-in="${k}" data-f="${esc(x.id)}">${esc(x.name)}</button>`).join("")}</div>`
    + `<div class="note warn" data-bad="${k}" hidden></div><button type="button" class="po-own" data-own="${k}" hidden>${KINDS[k].own}</button>`;
  function draw() {
    el.innerHTML = `<div class="sub">${KINDS.title.name}<small data-n></small></div><i data-at="title"></i>${chips("title")}<div class="po-ex" data-ex="title"></div>`
      + `<div class="grp fold"><button type="button" class="li fold-h" aria-expanded="false"><span class="nm">${KINDS.text.name}</span><span class="val" data-state></span><i class="chev"></i></button><div class="fold-b" inert><div class="fold-in"><i data-at="text"></i>${chips("text")}<div class="po-ex" data-ex="text"></div></div></div></div>`;
    for (const k of Object.keys(KINDS)) {
      f[k] = pillField({ name: KINDS[k].name, max: k === "title" ? 200 : view.text.max, line: k === "title", drop: k === "title" && dropFromTitle, fields: view[k].fields }, () => typed(k), () => leave(k));
      f[k].set(view[k].text); kept[k] = view[k].text;
      $(`[data-at="${k}"]`).replaceWith(f[k].box);
    }
    for (const b of el.querySelectorAll("[data-in]")) {
      // Клавиатура не прячется: нажатие не забирает фокус у поля.
      b.onpointerdown = b.onmousedown = (e) => e.preventDefault();
      b.onclick = () => {
        const k = b.dataset.in, x = b.dataset.f, ids = view[k].fields.map((y) => y.id), t = f[k].text, on = f[k].has(x), one = view[k].fields.find((y) => y.id === x);
        if (k === "title") put(k, on ? dropFromTitle(t, x, ids) : addToTitle(t, x, ids, one.value));
        else if (on) put(k, dropFromText(t, x, ids)); else put(k, ...addToText(t, x, f[k].caret));
        if (!on && !one.value) toast(`«${one.name}» у этого ролика пусто: бот пропустит эту вставку`);
      };
    }
    for (const b of el.querySelectorAll("[data-own]")) b.onclick = async () => {
      const k = b.dataset.own;
      if (!(await ask(`${KINDS[k].own}? Ваш текст сотрётся.`))) return;
      f[k].set(""); kept[k] = null; save();
    };
    const fold = $(".fold"), h = $(".fold-h");
    h.onclick = () => {
      const open = fold.classList.toggle("open");
      h.setAttribute("aria-expanded", String(open)); $(".fold-b").toggleAttribute("inert", !open);
      // Описание зритель открывает нажатием на название: на ролике оно открыто, пока его правят.
      layer.about(open);
    };
    show();
  }
  const load = () => {
    el.replaceChildren();
    return chain.then(() => api(url)).then((v) => { view = v; draw(); }, (e) => {
      el.innerHTML = `<div class="note warn">${esc(e.message)}</div><button type="button" class="po-own">Ещё раз</button>`;
      el.lastChild.onclick = load;
    });
  };
  const renamed = () => (view ? chain = chain.then(() => api(url)).then((v) => { view = v; show(); }, () => { /* без связи покажет в другой раз */ }) : load());
  flush?.(); flush = save;
  load();
  api("/factory/channel").then((r) => layer.update({ channel: r.channel }), () => { /* без канала — его буква */ });
  return { el, layer, save, renamed };
}
