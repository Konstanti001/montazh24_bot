// Барабан выбора аятов (решение владельца 2026-12-11, вариант «Три колеса из темноты»).
// Одна строка на странице вместо полей Сура/От/До; по нажатию экран гаснет и всплывают три колеса.
// Колёса на своём движке, без системной прокрутки: на iPhone она дёргалась и вставала между строками.

export const MAX_FRAGMENTS = 6;

// ---------- правила выбора (без DOM, проверяются тестом tests/ayah-drum.test.mjs) ----------
/** «Аль-Бакара 255–256». */
export const rowLabel = (r, name) => `${name} ${r.from}${r.to > r.from ? `–${r.to}` : ""}`;
/** Новая сура ставит аяты на первый. */
export const pickSurah = (r, surah) => ({ surah, from: 1, to: 1 });
/** «От» ведёт за собой «до», пока выбран один аят, и не даёт «до» остаться позади. */
export const pickFrom = (r, from) => ({ surah: r.surah, from, to: r.to === r.from || r.to < from ? from : r.to });
/** «До» растягивает связку; если ушло раньше «от», «от» идёт следом. */
export const pickTo = (r, to) => ({ surah: r.surah, from: Math.min(r.from, to), to });
/** Следующий фрагмент: аят после последнего, а в конце суры начало следующей. */
export function nextRow(last, ayahsOf) {
  return last.to < ayahsOf(last.surah) ? { surah: last.surah, from: last.to + 1, to: last.to + 1 } : { surah: Math.min(114, last.surah + 1), from: 1, to: 1 };
}
/**
 * Аяты в пределах ролика (Mi 2026-12-20: вверху стояло «Аль-Анфаль 11–75 · 65 аятов», а текст таких аятов сервер не
 * отдаёт, и карточка застывала на 94:5): лишнее срезается с конца, фрагменты целиком за пределом уходят, первый остаётся.
 */
export function capRows(rows, max, frags = MAX_FRAGMENTS) {
  const out = [];
  let left = max;
  for (const r of rows.slice(0, frags)) {
    if (left <= 0) break;
    const to = Math.min(r.to, r.from + left - 1);
    out.push({ surah: r.surah, from: r.from, to });
    left -= to - r.from + 1;
  }
  return out;
}
/**
 * Темы выбранных аятов для строки под надписью наверху барабана (просьба Mi 2026-12-19: «чтобы было понятно границы»):
 * `themes` — темы одной разметки ({surah, from, to, name}), ответ — темы, которых касаются аяты from…to суры, по порядку.
 */
export function topicsIn(themes, surah, from, to) {
  return (themes || []).filter((t) => t.surah === surah && t.to >= from && t.from <= to);
}
/** Аяты суры, с которых начинается новая тема (кроме первого): над ними в колёсах «от» и «до» черта границы. */
export function topicStarts(themes, surah) {
  return new Set((themes || []).filter((t) => t.surah === surah && t.from > 1).map((t) => t.from));
}
/** Где колесо остановится после броска: всегда ровно на строке и в пределах списка. */
export function settle(pos, velocity, rowH, count) {
  return Math.max(0, Math.min(count - 1, Math.round(pos - (velocity * 330) / rowH)));
}

// ---------- колесо ----------
const H = 44, DEG = 20, STEP = (DEG * Math.PI) / 180, POOL = 11;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** «аят», «аята», «аятов». */
const plural = (n) => (n % 10 === 1 && n % 100 !== 11 ? "аят" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? "аята" : "аятов");
const tg = () => globalThis.Telegram?.WebApp;

function wheel(el, o) {
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const items = [];
  for (let k = 0; k < POOL; k++) { const d = document.createElement("div"); d.className = "it"; el.append(d); items.push(d); }
  const w = { pos: 0, idx: 0, near: 0, user: false, raf: 0, goal: null };
  const last = () => o.count() - 1;
  w.paint = () => {
    const n = o.count(), c = Math.round(w.pos), min = o.min ? o.min() : 0, near = clamp(c, 0, n - 1);
    items.forEach((it, k) => {
      const i = c + k - 5;
      if (i < 0 || i >= n) { it.style.opacity = "0"; it._i = -1; return; }
      if (it._i !== i) { o.draw(it, i); it._i = i; }
      const d = i - w.pos, a = d * STEP;
      if (Math.abs(a) >= Math.PI / 2) { it.style.opacity = "0"; return; }
      it.style.transform = `translateY(${((H / STEP) * Math.sin(a)).toFixed(1)}px) perspective(520px) rotateX(${(-d * DEG).toFixed(1)}deg)`;
      it.style.opacity = (Math.pow(Math.cos(a), 1.7) * (i < min ? 0.32 : 1)).toFixed(2);
      it.classList.toggle("on", i === near && Math.abs(d) < 0.5);
    });
    if (near !== w.near) { w.near = near; if (w.user) o.tick(); }
  };
  const stop = () => { cancelAnimationFrame(w.raf); w.raf = 0; w.goal = null; };
  const run = (to, done) => {
    cancelAnimationFrame(w.raf); w.goal = to;
    const from = w.pos, dur = calm ? 1 : clamp(260 + Math.abs(to - from) * 45, 260, 1500), t0 = performance.now();
    const tick = (t) => {
      const k = Math.min(1, (t - t0) / dur);
      w.pos = from + (to - from) * (1 - Math.pow(1 - k, 4)); w.paint();
      if (k < 1) { w.raf = requestAnimationFrame(tick); return; }
      w.pos = to; w.raf = 0; w.goal = null; w.paint(); if (done) done();
    };
    w.raf = requestAnimationFrame(tick);
  };
  // Движение рукой: доехать до строки и запомнить выбор. Программная установка (set) ничего не выбирает.
  const hand = (to) => { w.user = true; run(clamp(to, 0, last()), () => { const i = w.pos; w.user = false; if (i !== w.idx) { w.idx = i; o.pick(i); } o.tick(); }); };
  w.set = (i, anim, from) => { stop(); w.user = false; w.idx = i; items.forEach((it) => { it._i = -1; }); if (from != null) w.pos = from; if (anim && !calm) run(i); else { w.pos = i; w.paint(); } };
  w.live = () => (w.user ? w.near : w.idx);
  /** Перерисовать строки (пришли темы или сменилась разметка: черты границ). */
  w.redraw = () => { items.forEach((it) => { it._i = -1; }); w.paint(); };

  let drag = null;
  el.addEventListener("pointerdown", (e) => {
    stop(); w.user = true;
    drag = { y: e.clientY, pos: w.pos, moved: false, tr: [{ t: e.timeStamp, y: e.clientY }] };
    try { el.setPointerCapture(e.pointerId); } catch { /* старые webview */ }
  });
  el.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dy = e.clientY - drag.y, n1 = last();
    if (Math.abs(dy) > 4) drag.moved = true;
    if (!drag.moved) return;
    let p = drag.pos - dy / H;
    if (p < 0) p *= 0.35; else if (p > n1) p = n1 + (p - n1) * 0.35;
    w.pos = p; w.paint();
    drag.tr.push({ t: e.timeStamp, y: e.clientY });
    while (drag.tr.length > 2 && e.timeStamp - drag.tr[0].t > 110) drag.tr.shift();
  });
  const up = (e) => {
    if (!drag) return; const d = drag; drag = null;
    if (!d.moved) {
      const r = el.getBoundingClientRect();
      hand(Math.round(w.pos) + Math.round((e.clientY - (r.top + r.height / 2)) / H)); return;
    }
    const a = d.tr[0], b = d.tr[d.tr.length - 1], dt = b.t - a.t;
    hand(settle(w.pos, dt > 8 && e.timeStamp - b.t < 70 ? (b.y - a.y) / dt : 0, H, o.count()));
  };
  el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  el.addEventListener("wheel", (e) => { e.preventDefault(); hand((w.goal ?? Math.round(w.pos)) + Math.sign(e.deltaY)); }, { passive: false });
  el.addEventListener("keydown", (e) => {
    const s = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0; if (!s) return;
    e.preventDefault(); hand((w.goal ?? Math.round(w.pos)) + s);
  });
  return w;
}

// ---------- темы под надписью: резинка до 3 строк, с 4 тем маленький барабан ----------
/** Высота строки темы (13 px текст, Mi 2026-12-20: «шрифт на 1 меньше, межстрочное на пиксель меньше»). Как --TL в quran.css. */
const TL = 21;
/** С какого числа тем полоса становится барабанчиком (Mi 2026-12-20: «давай сделаем 4, потом, может быть, исправим на 5»). */
export const TOPIC_WHEEL_FROM = 4;
/** Сколько строк по высоте занимает полоса: до барабана — по числу тем, барабан — 4 (одна посередине, по одной сверху
 *  и снизу и ещё по половинке у краёв, они гаснут). */
export const topicRows = (n) => (n >= TOPIC_WHEEL_FROM ? 4 : Math.max(1, n));
/**
 * Список тем в полосе `tp`, строки в `rail`. С TOPIC_WHEEL_FROM тем — барабанчик для просмотра: тянут пальцем или
 * колёсиком мыши, встаёт ровно на строку, средняя строка ярче, края гаснут. Нажатие без движения — `onTap`
 * (сменить разметку). Возвращает { set(hit, mark) → сколько строк по высоте }.
 */
function topicList(tp, rail, onTap) {
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let n = 0, pos = 0, raf = 0, key = "", drag = null, skip = false, wheelOn = false;
  const kids = [];
  const paint = () => {
    if (!wheelOn) { rail.style.transform = ""; kids.forEach((r) => { r.style.opacity = ""; r.classList.remove("on"); }); return; }
    // Средняя строка полосы стоит на высоте 1,5 строки сверху: выше неё одна целая и половинка, ниже так же.
    rail.style.transform = `translateY(${((1.5 - pos) * TL).toFixed(1)}px)`;
    const c = Math.round(pos);
    kids.forEach((r, i) => { const d = Math.abs(i - pos); r.style.opacity = Math.max(0, 1 - d * 0.3).toFixed(2); r.classList.toggle("on", i === c && d < 0.5); });
  };
  const go = (to) => {
    cancelAnimationFrame(raf); to = clamp(to, 0, n - 1);
    const from = pos, dur = calm ? 1 : clamp(220 + Math.abs(to - from) * 60, 220, 700), t0 = performance.now();
    const step = (t) => { const k = Math.min(1, (t - t0) / dur); pos = from + (to - from) * (1 - Math.pow(1 - k, 4)); paint(); if (k < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
  };
  tp.addEventListener("pointerdown", (e) => {
    cancelAnimationFrame(raf);
    drag = { y: e.clientY, pos, moved: false, tr: [{ t: e.timeStamp, y: e.clientY }] };
    try { tp.setPointerCapture(e.pointerId); } catch { /* старые webview */ }
  });
  tp.addEventListener("pointermove", (e) => {
    if (!drag || !wheelOn) return;
    const dy = e.clientY - drag.y;
    if (Math.abs(dy) > 4) drag.moved = true;
    if (!drag.moved) return;
    let p = drag.pos - dy / TL;
    if (p < 0) p *= 0.35; else if (p > n - 1) p = n - 1 + (p - n + 1) * 0.35;
    pos = p; paint();
    drag.tr.push({ t: e.timeStamp, y: e.clientY });
    while (drag.tr.length > 2 && e.timeStamp - drag.tr[0].t > 110) drag.tr.shift();
  });
  const up = (e) => {
    if (!drag) return; const d = drag; drag = null;
    if (!d.moved) return;
    skip = true;
    const a = d.tr[0], b = d.tr[d.tr.length - 1], dt = b.t - a.t;
    go(settle(pos, dt > 8 && e.timeStamp - b.t < 70 ? (b.y - a.y) / dt : 0, TL, n));
  };
  tp.addEventListener("pointerup", up); tp.addEventListener("pointercancel", up);
  tp.addEventListener("click", () => { if (skip) { skip = false; return; } onTap(); });
  tp.addEventListener("wheel", (e) => { if (!wheelOn) return; e.preventDefault(); go(Math.round(pos) + Math.sign(e.deltaY)); }, { passive: false });
  tp.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onTap(); return; }
    const s = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (s && wheelOn) { e.preventDefault(); go(Math.round(pos) + s); }
  });
  const mk = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = text; return el; };
  return {
    set(hit, mark) {
      const k = `${mark.length}|${hit.map((x) => `${x.from}-${x.to}:${x.name}`).join(";")}`;
      if (k !== key) {
        key = k; n = hit.length; cancelAnimationFrame(raf);
        wheelOn = n >= TOPIC_WHEEL_FROM;
        // Барабан открывается со второй темы посередине: сверху видна первая, а не пустая половинка.
        pos = wheelOn ? 1 : 0;
        rail.textContent = ""; kids.length = 0;
        for (const x of hit) {
          const r = mk("span", "tpl"), m = mk("span", "tpm"); m.innerHTML = mark;
          r.append(m, mk("b", null, x.name), mk("em", null, `${x.from}${x.to > x.from ? `–${x.to}` : ""}`));
          rail.append(r); kids.push(r);
        }
        tp.classList.toggle("whl", wheelOn);
        tp.style.setProperty("--tr", String(topicRows(n)));
        paint();
      }
      return topicRows(n);
    },
  };
}

// ---------- барабан на странице ----------
/**
 * o.field — кнопка-строка на странице; o.surahs — [{n, name, ayahs}]; o.rows() — живой массив фрагментов
 * ({surah, from, to}, барабан правит его на месте); o.maxAyahs; o.note (приписка к счётчику); o.onChange() после каждого выбора.
 * Единый экран Корана (Mi 2026-12-18): o.label — часть строки с названием суры и аятами (из неё вылетает золотая
 * надпись; в ней виден первый фрагмент и счётчик «+N»); o.extra — блок настроек под колёсами (чтец, «Начать с»,
 * «На экране»); o.onShow / o.onHide — когда тёмный режим открылся и закрылся;
 * o.fixed() — аяты менять нельзя (пост «Контент-завода»): вместо тёмного режима зовётся o.onFixed().
 * Темы (Mi 2026-12-19): o.topics() — темы выбранной разметки или null (нет доступа, ещё не пришли); o.topicSrc() — её
 * подпись («руку», для озвучки); o.topicMark() — знак разметки (SVG); o.topicKey() — её ключ (ruku, qul, zuhayli: размер знака); o.nextTopicSrc() — сменить разметку. Под названием
 * суры встаёт строка с темой и её аятами (вместо «аяты N–M»), в колёсах «от»
 * и «до» черта над аятом, с которого начинается новая тема. marks() — перерисовать их, когда темы пришли.
 * Возвращает { refresh, show, hide, isOpen, busy, setRange, marks, current }: busy — колесо сейчас едет; refresh — перерисовать строку после смены фрагментов снаружи,
 * setRange(r) — поставить аяты текущего фрагмента (колёса доезжают сами); current() — номер этого фрагмента с 0.
 */
export function mountDrum(o) {
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const name = (s) => o.surahs[s - 1]?.name ?? "";
  const ayahsOf = (s) => o.surahs[s - 1]?.ayahs ?? 1;
  const total = () => o.rows().reduce((n, r) => n + r.to - r.from + 1, 0);
  let cur = 0, open = false, home = null;
  const R = () => o.rows()[cur];

  let fv = o.label;
  if (!fv) {
    fv = mk("span", "v");
    const bars = mk("span", "w");
    bars.setAttribute("aria-hidden", "true"); bars.append(mk("span"), mk("span"), mk("span"));
    o.field.textContent = ""; o.field.append(fv, bars);
  }

  const root = mk("div", "drum"); root.setAttribute("role", "dialog"); root.setAttribute("aria-label", o.extra ? "Аяты и чтец" : "Выбор аятов");
  const veil = mk("div", "veil"), box = mk("div", "box");
  const live = mk("div", "live"), ln = mk("span", "ln"), la = mk("span", "la"); live.append(ln, la);
  const caps = mk("div", "caps"); caps.setAttribute("aria-hidden", "true"); caps.append(mk("span", null, "Сура"), mk("span", null, "от"), mk("span", null, "до"));
  const wz = mk("div", "wz"), wheels = mk("div", "wheels");
  const col = (label) => { const c = mk("div", "col"); c.tabIndex = 0; c.setAttribute("aria-label", label); wheels.append(c); return c; };
  const cs = col("Сура"), cf = col("От аята"), ct = col("До аята");
  wz.append(mk("div", "band"), wheels);
  const frs = mk("div", "frs"), foot = mk("div", "foot"), cnt = mk("span", "cnt"), done = mk("button", "done", "Готово"); done.type = "button";
  // Строка темы: название и аяты темы, нажатие меняет разметку (руку → подтемы → аз-Зухайли).
  // Mi 2026-12-20: каждая тема своей строкой со знаком разметки; полоса растёт резинкой до 4 строк (название суры
  // поднимается, колёса стоят), больше 4 — маленький барабан для просмотра с затуханием по краям.
  const tp = mk("div", "tp"), tpv = mk("div", "tpv"), tpr = mk("div", "tpr");
  tp.setAttribute("role", "button"); tp.tabIndex = 0; tp.hidden = true; tpv.append(tpr); tp.append(tpv);
  const nextSrc = () => { if (!o.nextTopicSrc) return; o.nextTopicSrc(); tg()?.HapticFeedback?.selectionChanged?.(); marks(); };
  const tl = topicList(tp, tpr, nextSrc);
  foot.append(cnt, done); box.append(live, tp, caps, wz, frs);
  if (o.extra) box.append(o.extra);
  box.append(foot); root.append(veil, box); document.body.append(root);
  // Окно до 545 px высотой: строки «аяты N–M» нет (screen.css, .drum.short .la). Высоту спрашивает скрипт и помечает только
  // барабан: @media по высоте пересчитывал стили всей страницы на каждом шаге клавиатуры (правило плавности).
  const shortWin = matchMedia("(max-height: 545px)");
  const markShort = () => root.classList.toggle("short", shortWin.matches);
  markShort();
  if (shortWin.addEventListener) shortWin.addEventListener("change", markShort); else shortWin.addListener(markShort);

  // Надпись наверху: пока колесо крутится, показывает то, что сейчас под золотой полосой.
  function head() {
    const r = R(), s = ws.live() + 1, same = s === r.surah;
    let f = same ? wf.live() + 1 : 1, t = same ? wt.live() + 1 : 1;
    if (t < f) { if (wt.user) f = t; else t = f; }
    ln.textContent = name(s);
    la.textContent = t > f ? `аяты ${f}–${t}` : `аят ${f}`;
    topicLine(s, f, t);
  }
  const themes = () => (o.topics ? o.topics() : null);
  /** Под надписью: темы выбранных аятов с их границами, каждая своей строкой со знаком разметки, «Лицемеры 8–20». */
  function topicLine(s, f, t) {
    const list = themes();
    const on = Boolean(list && list.length);
    tp.hidden = !on; root.classList.toggle("with-tp", on);
    // Со строкой тем «аяты N–M» не нужна (Mi 2026-12-19: «на барабанах и так написано»): темы встают прямо под сурой.
    la.hidden = on;
    if (!on) { root.style.removeProperty("--tpx"); return; }
    const hit = topicsIn(list, s, f, t), src = o.topicSrc ? o.topicSrc() : "тема";
    tp.dataset.src = o.topicKey ? o.topicKey() : "";
    const rows = tl.set(hit, o.topicMark ? o.topicMark() : "");
    // На сколько полоса выше двух строк: на столько же поднимается название суры, а колёса остаются на месте.
    root.style.setProperty("--tpx", `${(rows - 2) * TL}px`);
    tp.setAttribute("aria-label", `Темы, ${src}: ${hit.map((x) => `${x.name}, аяты ${x.from}–${x.to}`).join("; ")}. Нажмите, чтобы сменить разметку`);
  }
  // Черта над аятом, с которого начинается новая тема выбранной разметки.
  let starts = new Set(), startsOf = "";
  const startSet = () => {
    const list = themes(), key = `${R().surah}|${list ? list.length : 0}|${o.topicSrc ? o.topicSrc() : ""}`;
    if (key !== startsOf) { startsOf = key; starts = topicStarts(list, R().surah); }
    return starts;
  };
  const num = (it, i) => { it.textContent = String(i + 1); it.classList.toggle("tb", startSet().has(i + 1)); };
  function marks() { startsOf = ""; wf.redraw(); wt.redraw(); head(); }
  const apply = (next) => { Object.assign(R(), next); render(); o.onChange(); };
  const ws = wheel(cs, { count: () => o.surahs.length, tick: head,
    draw: (it, i) => { it.textContent = ""; it.append(mk("small", null, String(i + 1)), o.surahs[i].name); },
    pick: (i) => { apply(pickSurah(R(), i + 1)); wf.set(0); wt.set(0); } });
  const wf = wheel(cf, { count: () => ayahsOf(R().surah), draw: num, tick: head,
    pick: (i) => { apply(pickFrom(R(), i + 1)); wt.set(R().to - 1, true); } });
  const wt = wheel(ct, { count: () => ayahsOf(R().surah), draw: num, tick: head, min: () => R().from - 1,
    pick: (i) => { const f = R().from; apply(pickTo(R(), i + 1)); if (R().from !== f) wf.set(R().from - 1, true); } });

  function load(i, spin) {
    cur = clamp(i, 0, o.rows().length - 1); const r = R();
    const put = (w, v, k) => w.set(v, spin, spin ? (v >= 3 ? v - 3 : v + 3) - k * 0.5 : null);
    put(ws, r.surah - 1, 0); put(wf, r.from - 1, 1); put(wt, r.to - 1, 2);
    render();
  }
  function render() {
    const rows = o.rows(), n = total();
    cur = clamp(cur, 0, rows.length - 1);
    fv.textContent = "";
    if (o.label) {
      // В строке наверху места на одну надпись: первый фрагмент, остальные счётчиком «+N» (все видны в тёмном режиме).
      fv.append(mk("span", "hvt", rowLabel(rows[0], name(rows[0].surah))));
      if (rows.length > 1) fv.append(mk("b", "hvn", `+${rows.length - 1}`));
    } else rows.forEach((r, i) => { if (i) fv.append(mk("i", null, "·")); fv.append(rowLabel(r, name(r.surah))); });
    head();
    // Ограничение теперь по длине ролика (Mi 2026-12-20), число аятов только техническое: его не показываем, пока не упёрлись.
    cnt.textContent = n > o.maxAyahs ? `Выбрано ${n}, а можно ${o.maxAyahs}` : `Всего ${n} ${plural(n)}${o.note ? ` · ${o.note}` : ""}`;
    cnt.classList.toggle("over", n > o.maxAyahs);
    frs.textContent = "";
    const btn = (cls, text, fn) => { const b = mk("button", cls, text); b.type = "button"; b.onclick = fn; frs.append(b); return b; };
    if (rows.length > 1) rows.forEach((r, i) => {
      btn(i === cur ? "on" : "", rowLabel(r, name(r.surah)), () => { if (i !== cur) load(i, true); });
      if (i === cur) btn("fx", "✕", () => { rows.splice(i, 1); load(Math.min(i, rows.length - 1), true); o.onChange(); }).setAttribute("aria-label", "Убрать фрагмент");
      if (i < rows.length - 1) frs.append(mk("i", null, "·"));
    });
    btn("fadd", "＋ ещё фрагмент", () => { rows.push(nextRow(rows[rows.length - 1], ayahsOf)); load(rows.length - 1, true); o.onChange(); }).disabled = rows.length >= MAX_FRAGMENTS;
  }

  // Надпись вылетает из строки и возвращается в неё: считаем, куда сдвинуть её середину.
  function toField() {
    live.style.transition = "none"; live.style.transform = "";
    const l = live.getBoundingClientRect();
    return `translate(${(home.x - (l.left + l.width / 2)).toFixed(1)}px, ${(home.y - (l.top + l.height / 2)).toFixed(1)}px) scale(${o.label ? ".6" : ".64"})`;
  }
  // Откуда надпись вылетает: середина надписи наверху экрана или начало строки на странице.
  const homeOf = () => { const v = fv.getBoundingClientRect(); return { x: v.left + (o.label ? v.width : Math.min(v.width, 200)) / 2, y: v.top + v.height / 2 }; };
  function show() {
    if (open) return;
    // Аяты заданы извне (пост «Контент-завода»): тёмного режима нет, нажатие сразу открывает выбор чтеца (o.onFixed).
    if (o.fixed?.()) { o.onFixed?.(); return; }
    open = true;
    home = homeOf();
    load(cur, true);
    live.style.transform = toField(); void live.offsetWidth;
    live.style.transition = ""; live.style.transform = "";
    document.body.classList.add("picking");
    lockWindow(true);
    o.onShow?.();
  }
  function hide() {
    if (!open) return; open = false;
    // Закрыли с перебором: лишние аяты с конца уходят сразу, и строка наверху, карточка и полоска показывают то, что соберётся.
    const n = total();
    if (n > o.maxAyahs) {
      const rows = o.rows(), next = capRows(rows, o.maxAyahs);
      rows.splice(0, rows.length, ...next);
      cur = clamp(cur, 0, rows.length - 1);
      o.onChange();
      o.onTrim?.(n, next);
    }
    render();
    if (o.label) home = homeOf();
    const to = toField(); void live.offsetWidth;
    live.style.transition = "transform .5s cubic-bezier(.2,.8,.2,1), opacity .22s ease .26s"; live.style.transform = to;
    document.body.classList.remove("picking");
    lockWindow(false);
    o.onHide?.();
    setTimeout(() => { if (!open) { live.style.transition = ""; live.style.transform = ""; } }, 620);
  }
  // Пока барабан открыт, окно Telegram не должно опускаться от движения пальца по колесу (жалоба владельца 2026-12-11):
  // выключаем жест «потянуть вниз, чтобы свернуть» и не отдаём движение пальца странице.
  function lockWindow(on) {
    const tg = window.Telegram?.WebApp;
    try { if (on) { tg?.expand?.(); tg?.disableVerticalSwipes?.(); } } catch { /* старый Telegram */ }
    // Свайп вниз выключен и после закрытия барабана: окно Mini App не сворачивается никогда (tgwindow.js).
  }
  // Колёса не отдают движение пальца странице; список настроек под ними (o.extra) прокручивается сам.
  root.addEventListener("touchmove", (e) => { if (e.cancelable && !e.target.closest(".dx-scroll")) e.preventDefault(); }, { passive: false });
  o.field.onclick = show; done.onclick = hide; veil.onclick = hide;
  // Нажатие по краям (мимо колёс и настроек) возвращает на страницу.
  root.addEventListener("click", (e) => { if (e.target === root || e.target === box || e.target === live || e.target === caps || e.target === foot) hide(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && open) hide(); });
  load(0, false);
  return { refresh: () => load(0, false), show, hide, isOpen: () => open, busy: () => open && [ws, wf, wt].some((w) => w.raf || w.user), setRange: (r) => { Object.assign(R(), r); load(cur, true); o.onChange(); }, marks, current: () => cur };
}
