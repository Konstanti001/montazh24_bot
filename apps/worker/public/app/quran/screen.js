// «Reels Коран» на одном экране (Mi 2026-12-18): карусель видов, телефон с кадром, полоска времени со звуком чтеца,
// капсулы «что на кадре», слова настроек со стеклянной плашкой, низ со сводкой и «Сделать», тёмный режим с колёсами,
// шторки и меню. Перенос одобренной примерки (/mnt/project-files/ai-montazher/quran-one-screen/js/ui.js): жесты, числа
// и раскладка оттуда, данные — бота. Что рисует кадр — frame.js (`A`); сохранение, чтецы, кадры, сборка — quran.js (`H`).
import { stackZones } from "./zones.js?v=20261226lay";
import { mountDrum } from "./drum.js?v=20261224speed";
import { pushBack } from "../backstack.js";
import { SRC_MARK } from "./themes.js?v=20261220fzm";
import { softGlow } from "./softglow.js?v=20261224speed";
import { sameVoices, timelineVoice } from "./tlvoice.js?v=20261223voiced";
import { pinPreview } from "./lookpv.js?v=20261226anim";
import { animFor, BOX_ANIM, boxLives, framesIn, lifeAt, phaseAt } from "./textanim.js?v=20261226anim";
import { mountSwap } from "./frameswap.js?v=20261226every";
import { CAP_SIZE, capLook, capPut, capView } from "./caplayers.js?v=20261226anim";

/** Подпись разметки тем в строке темы барабана. */
const TOPIC_SRC_LABEL = { ruku: "руку", qul: "подтемы", zuhayli: "аз-Зухайли" };

export function mountScreen(A, H) {
  const { D, S, P, I, RATIO, BG_LOOKS, FMT, $, mk, esc, clamp, calm, plural, mmss, svg } = A;
  const app = $("app"), pins = $("deck"), stage = $("stage"), chips = $("chips"), words = $("words"), bar = $("dock"), plate = $("plate"), plBody = $("plBody");
  const chev = svg(I.right, "chev");
  const pinsAll = () => Array.from(pins.querySelectorAll(".ph"));
  const curPin = () => pins.querySelector(`.ph[data-id="${S.look}"]`);
  const look = () => A.lookOf(S.look);
  /** Вид карточки; у сцены редактора стиля (`scene`) — тот, который правят прямо сейчас. */
  const lookAt = (pin) => pin._look || A.lookOf(pin.dataset.id);

  // ---------- мелочи: подсказка, окно-вопрос, меню, шторка, страница ----------
  let toastT = 0;
  // Подсказка видна поверх всего, и поверх тёмного режима с колёсами, поэтому стоит в самой странице, а не в экране.
  const toastEl = mk("div", "q1-toast"); toastEl.setAttribute("role", "status"); document.body.append(toastEl);
  function toast(text, ms) {
    toastEl.textContent = text; toastEl.classList.add("in");
    clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove("in"), ms || 2800);
  }
  /** Окно-вопрос в духе iOS. buttons: [[текст, действие]], последняя кнопка главная. field — строка ввода. */
  function ask(title, text, buttons, field) {
    const root = mk("div", "ask", `<div role="alertdialog" aria-label="${esc(title)}"><b>${esc(title)}</b><p>${esc(text)}</p></div>`), box = root.firstChild;
    let input = null;
    if (field != null) {
      input = mk("input"); input.type = "text"; input.value = field; input.maxLength = 60; input.setAttribute("aria-label", title);
      input.style.cssText = "display:block;width:calc(100% - 32px);margin:0 16px 16px;height:36px;padding:0 10px;border-radius:8px;border:0;outline:0;background:rgba(0,0,0,.35);color:#fff;font:16px -apple-system,system-ui,sans-serif;-webkit-user-select:text;user-select:text";
      box.append(input);
    }
    const row = mk("div"); row.style.cssText = `display:grid;grid-template-columns:repeat(${buttons.length},1fr)`;
    buttons.forEach(([t, fn], i) => {
      const b = mk("button", "", esc(t)); if (i < buttons.length - 1) b.style.cssText = "font-weight:400;border-right:.5px solid rgba(255,255,255,.14)";
      b.type = "button";
      b.onclick = () => { release(); root.remove(); if (fn) fn(input ? input.value : undefined); };
      row.append(b);
    });
    box.append(row); app.append(root);
    // «Назад» Telegram закрывает вопрос без действия, как нажатие первой кнопки («Отмена»).
    const release = pushBack(() => { release(); root.remove(); });
    if (input) setTimeout(() => input.focus(), 250);
  }
  let floatEl = null, catchEl = null;
  function closeFloat(keepCatch) {
    if (catchEl && !keepCatch) { catchEl.remove(); catchEl = null; }
    if (floatEl) { const f = floatEl; floatEl = null; if (f.classList.contains("menu") && !calm) { f.classList.add("out"); setTimeout(() => f.remove(), 150); } else f.remove(); }
  }
  /** Ставит всплывающий блок у точки (координаты окна), не давая выйти за край экрана. */
  function floatAt(el, x, y, o) {
    closeFloat();
    // Нажатие мимо меню только закрывает его: слой остаётся до конца касания, чтобы оно не попало в кнопку под ним.
    const c = mk("div", "catch"); catchEl = c;
    const drop = () => { c.remove(); if (catchEl === c) catchEl = null; };
    c.addEventListener("pointerdown", (e) => { e.preventDefault(); closeFloat(true); setTimeout(drop, 450); });
    c.addEventListener("click", drop);
    app.append(catchEl, el); floatEl = el;
    const ar = app.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
    let left = o.align === "right" ? x - w : o.align === "center" ? x - w / 2 : x;
    left = clamp(left, ar.left + 8, ar.right - w - 8);
    let top = o.above ? y - h - 9 : y;
    top = clamp(top, ar.top + 8, ar.bottom - h - 8);
    el.style.left = `${left - ar.left}px`; el.style.top = `${top - ar.top}px`;
    el.style.setProperty("--ox", `${clamp(((x - left) / w) * 100, 0, 100)}%`);
    el.style.setProperty("--ax", `${clamp(x - left, 14, w - 14)}px`);
  }
  /** Меню iOS. items: {label, sub, tick, gly, red, fn} | "sep" | {cap}. */
  function menu(x, y, items, align) {
    const m = mk("div", "menu"); m.setAttribute("role", "menu");
    for (const it of items) {
      if (it === "sep") { m.append(mk("div", "sep")); continue; }
      if (it.cap) { m.append(mk("div", "cap", esc(it.cap))); continue; }
      const b = mk("button", it.red ? "red" : "", `<span class="l"><span>${esc(it.label)}</span>${it.sub ? `<small>${esc(it.sub)}</small>` : ""}</span>${it.tick ? svg(I.check, "tick") : it.gly ? svg(it.gly, "gly") : ""}`);
      b.setAttribute("role", "menuitem");
      b.onclick = () => { closeFloat(); it.fn(); };
      m.append(b);
    }
    floatAt(m, x, y, { align: align || "right" });
  }
  /** Шторка снизу, как список чтецов в боте: тянется вниз за ручку или заголовок, закрывается по фону. */
  function sheet(title, sub, bodyHTML, done) {
    const root = mk("div", "os-sheet", `<div class="os-veil"></div><div class="os-box" role="dialog" aria-label="${esc(title)}"><div class="os-grab"></div><div class="os-head">${esc(title)}${sub ? `<small>${esc(sub)}</small>` : ""}${done ? '<button type="button" class="os-done">Готово</button>' : ""}</div><div class="os-scroll">${bodyHTML}</div></div>`);
    app.append(root);
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add("in")));
    const box = root.querySelector(".os-box");
    let closed = false;
    const ret = { root, close: () => close(), body: root.querySelector(".os-scroll"), onClose: null };
    const close = () => { if (closed) return; closed = true; ret.onClose?.(); release(); root.classList.remove("in"); setTimeout(() => root.remove(), 220); };
    const release = pushBack(close);
    let y0 = null, t0 = 0, dy = 0;
    root.querySelectorAll(".os-grab, .os-head").forEach((h) => h.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".os-done")) return;
      y0 = e.clientY; t0 = performance.now(); dy = 0; box.style.transition = "none"; try { box.setPointerCapture(e.pointerId); } catch (_) { /* нет захвата */ }
    }));
    box.addEventListener("pointermove", (e) => { if (y0 === null) return; dy = Math.max(0, e.clientY - y0); box.style.transform = `translateY(${dy}px)`; });
    const up = () => {
      if (y0 === null) return;
      const v = dy / Math.max(1, performance.now() - t0);
      y0 = null; box.style.transition = ""; box.style.transform = "";
      if (dy > box.offsetHeight * 0.25 || v > 0.5) close();
    };
    box.addEventListener("pointerup", up); box.addEventListener("pointercancel", up);
    root.querySelector(".os-veil").onclick = close;
    const d = root.querySelector(".os-done"); if (d) d.onclick = close;
    return ret;
  }
  /** Страницы, которые в боте уже есть и остаются как есть: здесь только вход на них. */
  const PAGES = { say: () => H.openSay(), tafsir: () => H.openTafsir(), voice: () => H.openVoice(), editor: () => H.openEditor(), trFonts: () => H.openEditor("tr"), frames: () => H.openFrames(), logo: () => H.openLogo() };

  // ---------- карточки видов ----------
  let pwNow = 0;
  /**
   * Ширина телефона (`--pw`) пишется прямо на распорки, карточки и телефоны. Через `--pw: inherit` от ленты Safari оставлял
   * карточкам прежнее значение (ошибка WebKit 325900): карточки собрались, пока в редакторе стиля была открыта клавиатура,
   * клавиатура ушла, а телефон так и стоял маленьким (Mi 2026-12-22).
   */
  const ED_ROOM = 38, edBtn = $("edBtn");
  function putPw(pw) { pwNow = pw; pins.querySelectorAll(".sp, .ph, .pv").forEach((e) => { e.style.setProperty("--pw", `${pw}px`); }); }
  const FRAME = `<span class="pk-pbg"><span class="shot on"><canvas></canvas></span><span class="shot"><canvas></canvas></span><i class="fxv"></i></span>`
    + `<i class="pk-pfx vig"></i><i class="pk-pfx pk-pgrain"></i><span class="pk-pdim"></span><span class="txt"></span><span class="qrl"></span><i class="guide"></i>`;
  function buildPins() {
    const edge = `<i class="sp" aria-hidden="true"></i>`;
    pins.innerHTML = edge + A.looks().map((l) => `<div class="ph" data-id="${l.id}" role="radio" tabindex="0" aria-checked="false" aria-label="Вид «${esc(l.title)}»">`
      + `<span class="pv"><span class="scr"><span class="fr">${FRAME}</span><i class="fld t"></i><i class="fld b"></i><span class="sten"></span></span></span>`
      + `<span class="pk-pn">${esc(l.title)}</span></div>`).join("") + edge;
    if (pwNow) putPw(pwNow);
  }
  const scaleOf = (el) => (el.offsetWidth ? el.getBoundingClientRect().width / el.offsetWidth : 1);
  /**
   * Подписи кадра не наезжают друг на друга: в верхней зоне они встают столбиком сверху вниз, в нижней — снизу вверх.
   * Места считает `stackZones` — тот же проход, что раскладывает подписи в настоящем кадре ролика (shared/zones.ts);
   * сюда идут измеренные строки карточки. `jobs` — карточки, у которых поменялись надписи, размер, шрифт или QR-код:
   * сначала у всех снимается прежний сдвиг, потом всё меряется, потом пишется (правило плавности: чтения до записей).
   */
  function fixHeads(jobs) {
    jobs.forEach((j) => { j.els = Array.from(j.fr.querySelectorAll(".txt > [data-u]")); j.els.forEach((u) => { u.style.translate = ""; }); });
    jobs.forEach((j) => {
      const { fr, q, els } = j, f = fr.getBoundingClientRect(), Hh = f.height || 1;
      j.k = scaleOf(fr);
      const units = els.map((u) => {
        const r = u.getBoundingClientRect(); let top = r.top, bottom = r.bottom;
        u.querySelectorAll(".hd2, .hang").forEach((c) => { const q = c.getBoundingClientRect(); top = Math.min(top, q.top); bottom = Math.max(bottom, q.bottom); });
        return { id: u.dataset.u, z: u.dataset.z, moved: !!u.dataset.p, inner: u.dataset.inner === "1", top, bottom, h: r.height || 1 };
      });
      // QR-код в верхнем углу стоит на месте, подписи встают под ним (как в ролике). Места — по числам кода, а не по
      // рамке на экране: она в начале появления чуть уменьшена.
      // Код внизу («Настройки → QR-код») так же стоит на месте, подписи низа встают над ним.
      if (q && !q.win) { const s = Hh / q.Hf; units.unshift({ id: "qr", z: q.bottom ? "bottom" : "top", fixed: true, top: f.top + q.y * s, bottom: f.top + (q.y + q.h) * s, h: q.h * s }); }
      j.dys = stackZones(units, Hh, f.top);
      if (units[0] && units[0].id === "qr") j.dys.shift();
    });
    jobs.forEach(({ els, dys, k }) => dys.forEach((dy, i) => { if (Math.abs(dy) > 0.5) els[i].style.translate = `0 ${(dy / k).toFixed(1)}px`; }));
  }
  /**
   * Надписи карточки. Тот же текст не пишется заново, а картинки (QR-код, логотип) переходят в новую разметку теми же
   * узлами: iPhone, получив новый <img>, показывает пустое место, пока картинка не раскодирована, и при открытии экрана
   * QR-код и логотип моргали 5–6 раз подряд — столько раз надписи перерисовывались (шрифты, аяты, чтец, логотип), Mi 2026-12-20.
   */
  function setTxt(box, html) {
    if (box._html === html) return false;
    box._html = html;
    const old = new Map();
    box.querySelectorAll("img").forEach((im) => { const k = im.getAttribute("src"); if (!old.has(k)) old.set(k, im); });
    box.innerHTML = html;
    if (!old.size) return true;
    box.querySelectorAll("img").forEach((im) => {
      const k = im.getAttribute("src"), was = old.get(k);
      if (!was) return;
      old.delete(k);
      for (const a of Array.from(was.attributes)) if (!im.hasAttribute(a.name)) was.removeAttribute(a.name);
      for (const a of Array.from(im.attributes)) if (was.getAttribute(a.name) !== a.value) was.setAttribute(a.name, a.value);
      im.replaceWith(was);
    });
    return true;
  }
  /** У своего стиля что-то перенесено пальцем: подписи или сдвиг текста. Без этого ролик собирается, как раскладывает редактор. */
  const ownMoved = (p, l) => Object.keys(p.at || {}).length > 0 || Math.abs(p.dy || 0) >= 0.002 || !!A.putOf(l, p);
  /**
   * Слой QR-кода «Стекло» (Mi 2026-12-21). Свой, а не в надписях: надписи переписываются с каждым новым текстом аята,
   * а появление кода (стекло, затем строки по одной) должно играть один раз. Разметка меняется, только когда меняется сам
   * код (сура, призыв, логотип, формат); место ставится отдельно, поэтому перенос пальцем появление не повторяет.
   */
  let qrDragPin = null;
  function paintQr(pin, l) {
    const box = pin.querySelector(".qrl");
    if (!box) return;
    // Разметка кода — десятки килобайт: собирается, только когда поменялся её ключ (`key`), а не на каждую сверку.
    const q = A.qrLayer(l), key = q ? q.key : "";
    if ((box._key || "") !== key) {
      box._key = key;
      const html = q ? q.html : "";
      if ((box._html || "") !== html) {
        // Тот же код, только пришёл шрифт и строки встали по нему: появление второй раз не играет, иначе код моргает. В редакторе
        // стиля тоже: там его вид меняют ползунком, и на каждом шаге строки пропадали бы.
        box.classList.toggle("same", !!(q && (box._same === q.same || (l.scene && box._html)))); box._same = q ? q.same : "";
        box._html = html; box.innerHTML = html;
      }
    }
    const el = box.firstElementChild;
    if (el && q && qrDragPin !== pin) { el.style.left = q.left; el.style.top = q.top; }
    return q;
  }
  /**
   * Сдвиг текста (`--dy`, пиксели карточки) пишется прямо на блок аятов, а не на кадр с `--dy: inherit` у блока: Safari
   * (ошибка WebKit 325900) оставляет у такого блока прежнее значение, и на iPhone аят не двигался ни пальцем, ни кнопками
   * «Положение» (Mi 2026-12-21). Блок создаётся заново с новым текстом, поэтому paintText ставит сдвиг каждый раз.
   */
  function putDy(fr, px, h = frameH() || fr.offsetHeight) {
    const b = fr.querySelector(".txt > .pk-pblock");
    // Текст не уезжает за край кадра: те же границы, что у ролика (`dyMin`, `dyMax` в frame.js `layout`).
    const [lo, hi] = b && b.dataset.dy ? b.dataset.dy.split(",").map(Number) : [-1, 1], v = `${clamp(px, lo * h, hi * h).toFixed(1)}px`;
    if (b && b._dy !== v) { b._dy = v; b.style.setProperty("--dy", v); }
  }
  // Высота кадра у всех карточек одна: меряем раз после раскладки, а не у каждой на каждую смену текста.
  let frH = 0;
  const frameH = () => { if (!frH) frH = curPin()?.querySelector(".fr").offsetHeight || 0; return frH; };
  // Пришёл новый шрифт: строки могли стать другой ширины, подписи меряются заново.
  let fontGen = 0;
  /** Надписи карточек `list`: одна запись, одно измерение, одна запись на всех. */
  function paintTexts(list, smp) {
    const jobs = list.map((pin) => {
      const l = lookAt(pin), p = P(l.id), fr = pin.querySelector(".fr");
      pin._old &= ~OLD_TEXT;
      const fresh = setTxt(fr.querySelector(".txt"), A.textHTML(l, (!pin._look && H.postSample && H.postSample(pin.dataset.id)) || smp));
      const q = paintQr(pin, l);
      // Цвет звучащего слова — как в ролике: второй цвет вида, а если он равен цвету аята, золото (`pv.ar.hl` с сервера).
      const hl = (l.pv && l.pv.ar.hl) || "#F5C451", dim = `rgba(0,0,0,${p.dim / 100})`;
      if (fr._hl !== hl) { fr._hl = hl; fr.style.setProperty("--hl", hl); }
      if (fr._dim !== dim) { fr._dim = dim; fr.querySelector(".pk-pdim").style.background = dim; }
      // Свой стиль ролик раскладывает столбиком, только когда на карточке что-то перенесли (`moved` в quran.ts).
      // QR-код в углу: подписи своего стиля тоже встают под ним (сервер шлёт ролику зоны так же).
      return { fr, q, p, fresh, stack: !l.own || ownMoved(p, l) || !!(q && !q.win) };
    });
    const h = list[0]?._look ? jobs[0].fr.offsetHeight : frameH();
    jobs.forEach(({ fr, p }) => putDy(fr, p.dy * h, h));
    // Подписи меряются, только если поменялось то, от чего зависит их место.
    fixHeads(jobs.filter((j) => {
      const { fr, q, stack } = j, sig = stack ? `${pwNow}|${h}|${fontGen}|${q && !q.win ? `${q.y}|${q.h}|${q.Hf}|${q.bottom}` : ""}` : "";
      if (!j.fresh && fr._heads === sig) return false;
      fr._heads = sig;
      return stack;
    }));
  }
  const paintText = (pin, smp) => (pin._paint ? pin._paint() : paintTexts([pin], smp || A.sample()));

  // ---------- рисуется то, что видно ----------
  // В ленте около двадцати карточек, а на экране три: выбранная и края соседних. Раньше каждая новость (текст аята, шрифт,
  // логотип, картинка, размер) переписывала и меряла все двадцать, при открытии экрана по пять-шесть раз подряд: на
  // телефоне средней силы это 4 секунды занятого процессора (Mi 2026-12-23: «с андроида страшно дико тормозил»). Теперь
  // сразу рисуются только те, что на экране (`near`), остальные помечаются старыми (`_old`) и дорисовываются по одной, когда
  // экран свободен (`rest`). Дальше чем на одну от видимых — `.far`: их содержимое браузер пропускает (screen.css).
  const OLD_TEXT = 1, OLD_BG = 2, scrOf = (pin) => pin.querySelector(".scr");
  let near = 1; // сколько карточек с каждой стороны от выбранной хотя бы краем на экране; считает layout()
  // Первый кадр экрана — только выбранная карточка, края соседних встают следующим: экран появляется раньше.
  let first = true;
  const inView = (gap) => gap <= (first ? 0 : near);
  /** Карточки ленты и расстояние каждой до выбранной. */
  function byGap() { const all = pinsAll(), c = Math.max(0, all.indexOf(curPin())); return all.map((pin, i) => ({ pin, gap: Math.abs(i - c) })); }
  /** Нарисовать видимые карточки сразу, остальные пометить старыми. */
  function paintNear(what, draw) {
    // Под тёмным режимом с колёсами ленты не видно: она дорисуется между движениями колёс или когда он закроется.
    const now = [], dark = drum.isOpen();
    byGap().forEach(({ pin, gap }) => { if (inView(gap) && !dark) now.push(pin); else pin._old |= what; });
    if (now.length) draw(now);
    restSoon();
  }
  /** Дорисовать то, что у карточки устарело. */
  function freshen(pin) {
    const old = pin._old; if (!old) return;
    pin._old = 0;
    if (old & OLD_BG) paintBg(pin, pin === curPin() ? nowShot() : 0, "soft");
    if (old & OLD_TEXT) { paintText(pin); if (pin === curPin()) hlWord(); }
  }
  /** Соседи выбранной карточки готовы целиком, содержимое дальних браузер пропускает. */
  function keepNear() {
    byGap().forEach(({ pin, gap }) => {
      const far = gap > near + 1, scr = scrOf(pin);
      if (far !== scr.classList.contains("far")) scr.classList.toggle("far", far);
      if (inView(gap)) freshen(pin);
    });
    restSoon();
  }
  // Дорисовка в покое: одна карточка за раз, ближние первыми. Пока ролик играет, лента едет или палец на ней, она
  // ждёт: её зовут снова pause() и settle(). Пока крутится колесо тёмного режима, заглядывает позже.
  const idle = window.requestIdleCallback ? (fn) => window.requestIdleCallback(fn, { timeout: 1200 }) : (fn) => setTimeout(fn, 60);
  let resting = false;
  function restSoon() { if (!resting) { resting = true; idle(rest); } }
  function rest() {
    resting = false;
    if (first || S.playing || touching || settleT || g || document.hidden) return;
    if (drum.busy()) { setTimeout(restSoon, 300); return; }
    // Пока открыт тёмный режим, аяты ещё меняют: готовятся только те карточки, что покажутся, когда он закроется.
    const next = byGap().filter((x) => x.pin._old && (x.gap <= near || !drum.isOpen())).sort((a, b) => a.gap - b.gap)[0];
    if (!next) return;
    // Мерить строки спрятанной карточки нельзя: на это время она открыта. Кадра на экране между этими строками нет.
    const scr = scrOf(next.pin), far = (next.pin._old & OLD_TEXT) && scr.classList.contains("far");
    if (far) scr.classList.remove("far");
    freshen(next.pin);
    if (far) scr.classList.add("far");
    restSoon();
  }
  // В ленте цикла у каждой карточки свой пост: соседние показывают свой первый аят (`H.postSample`), выбранная — время полоски.
  function paintAllText() { paintNear(OLD_TEXT, (list) => paintTexts(list, A.sample())); hlWord(); }
  function paintAllBg(how) { paintNear(OLD_BG, (list) => list.forEach((pin) => { pin._old &= ~OLD_BG; paintBg(pin, pin === curPin() ? nowShot() : 0, how); })); }
  /** Подсветка звучащего слова на выбранной карточке. */
  function hlWord() {
    const pin = curPin(); if (!pin) return;
    pins.querySelectorAll(".w.hl").forEach((w) => w.classList.remove("hl"));
    const c = A.cur();
    if (!S.hl || c.word < 0 || !(S.playing || S.t > 0.01 || S.plate === "text")) return;
    for (let i = c.word; i <= Math.max(c.word, c.wordTo); i++) { const w = pin.querySelector(`.w[data-w="${i}"]`); if (w) w.classList.add("hl"); }
  }
  function paintFx(pin) {
    const p = P(pin.dataset.id), fr = pin.querySelector(".fr"), v = A.vigUrl(p.vignette);
    if (fr._fx && fr._fx.v === v && fr._fx.g === !!p.grain) return;
    fr._fx = { v, g: !!p.grain };
    fr.querySelector(".vig").style.background = v ? `url('${v}') center / 100% 100%` : "none";
    fr.querySelector(".pk-pgrain").style.backgroundImage = p.grain ? `url("${A.GRAIN_URL}")` : "none";
  }
  /** Фон карточки: кадр idx с видом кадра; how — переход от прошлого кадра (для выбранной карточки при проигрывании). */
  function paintBg(pin, idx, how) {
    const l = lookAt(pin), p = P(l.id), shot = (H.postShot && H.postShot(pin.dataset.id)) || A.shotAt(l, idx || 0);
    const layers = pin.querySelectorAll(".shot"), on = pin.querySelector(".shot.on"), off = on === layers[0] ? layers[1] : layers[0];
    // Выбранная карточка рисует полное фото, соседние — миниатюру (её хватает на их размер).
    const sharp = pin === curPin() || !!pin._look;
    if (how === "soft" && on.firstChild._key === A.shotKey(shot, p, sharp)) { paintFx(pin); return; }
    paintFx(pin);
    const cur = pin === curPin() ? ambientSoon : null;
    // Прямо на видимый холст: то, что готовилось для перехода, уже не нужно.
    if (!how || calm) { A.dropShot(off.firstChild); A.drawShot(on.firstChild, shot, p, sharp, { done: cur }); return; }
    // «soft» — та же карточка чётче или в новом цвете: проявляется, когда картинка готова. Переход ролика начинается сразу.
    A.drawShot(off.firstChild, shot, p, sharp, { sync: how !== "soft", done: () => {
      crossTo(pin, on, off, how); cur?.();
      if (how === "soft" && S.playing && pin === curPin()) moveShot(pin, nowShot(), shotDur(nowShot()) * 1000);
    } });
  }
  /** Следующий кадр ролика красится заранее, пока идёт этот: переход к нему не ждёт. */
  function cookNext(i) { if (i < A.shotCount() || S.plate === "trans") A.cookShot(A.shotAt(look(), i), P(), true); }
  function crossTo(pin, from, to, kind) {
    const fx = pin.querySelector(".fxv");
    to.classList.add("on"); from.classList.remove("on");
    const cross = (ms) => { from.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: "ease" }); to.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms, easing: "ease" }); };
    if (kind === "cut") return;
    if (kind === "soft") return cross(320);
    if (kind === "fadeblack") {
      from.animate([{ opacity: 1 }, { opacity: 0, offset: 0.45 }, { opacity: 0 }], { duration: 900 });
      to.animate([{ opacity: 0 }, { opacity: 0, offset: 0.55 }, { opacity: 1 }], { duration: 900 });
    } else if (kind === "fog") { cross(800); fx.style.background = "#E6EBF0"; fx.animate([{ opacity: 0 }, { opacity: 0.6 }, { opacity: 0 }], { duration: 1000, easing: "ease" }); }
    else if (kind === "flash") { cross(320); fx.style.background = "#FFF1D0"; fx.animate([{ opacity: 0 }, { opacity: 0.9, offset: 0.35 }, { opacity: 0 }], { duration: 560, easing: "ease-out" }); }
    else if (kind === "hblur") { cross(620); pin.querySelector(".pk-pbg").animate([{ filter: "blur(0px)" }, { filter: "blur(8px)" }, { filter: "blur(0px)" }], { duration: 620 }); }
    else cross(700);
  }
  /** Движение камеры по кадру (наезд, отъезд, панорама): только пока ролик играет или открыта плашка «Камера». */
  function moveShot(pin, idx, dur, loop) {
    stopMove(pin);
    const p = P(pin.dataset.id), cv = pin.querySelector(".shot.on canvas");
    let m = p.motion; if (m === "auto") m = idx % 2 ? "zoomout" : "zoomin";
    if (calm || m === "none" || !cv.animate) return;
    const kf = m === "zoomin" ? [{ transform: "scale(1)" }, { transform: "scale(1.16)" }] : m === "zoomout" ? [{ transform: "scale(1.16)" }, { transform: "scale(1)" }]
      : [{ transform: "scale(1.14) translateX(-5%)" }, { transform: "scale(1.14) translateX(5%)" }];
    pin._mv = cv.animate(kf, { duration: Math.max(800, dur), easing: "linear", fill: "both", iterations: loop ? Infinity : 1, direction: loop ? "alternate" : "normal" });
  }
  function stopMove(pin) { if (pin && pin._mv) { try { pin._mv.cancel(); } catch (_) { /* уже снято */ } pin._mv = null; } }

  // ---------- формат внутри телефона и трафарет соцсети ----------
  /** Шторки полей пишутся прямо на сами шторки: `--x: inherit` у ненаследуемой переменной Safari держит старым (см. putDy). */
  function putFields(pin, g) {
    pin.querySelector(".fld.t").style.setProperty("--ft", (g.top / 50).toFixed(4));
    pin.querySelector(".fld.b").style.setProperty("--fb", (g.bottom / 50).toFixed(4));
  }
  function applyGeom(pin, g) {
    const fr = pin.querySelector(".fr");
    fr.style.top = `${g.top.toFixed(3)}%`; fr.style.height = `${g.h.toFixed(3)}%`;
    putFields(pin, g);
  }
  function stencilHTML() {
    const g = A.geom(), f = S.format;
    const ic = (d, x, y, s) => `<svg viewBox="0 0 24 24" style="left:${x}%;top:${y}%;width:${s || 7.5}cqw;height:${s || 7.5}cqw">${d}</svg>`;
    const b = (cls, x, y, w, h, extra) => `<i class="${cls}" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%;${extra || ""}"></i>`;
    if (f === "9:16") {
      return ic(I.heart, 87, 50) + ic(I.comment, 87, 58) + ic(I.send, 87, 66) + ic(I.dots, 87, 73.5)
        + `<i class="sf" style="left:5%;top:76.2%;width:8cqw;height:8cqw"></i>` + b("sb", 16.5, 77.6, 27, 1.15) + b("sd", 5, 82.2, 62, 0.95) + b("sd", 5, 84.4, 44, 0.95);
    }
    if (f === "16:9") {
      const y = g.top + g.h;
      return b("sb", 4, y + 2.6, 78, 1.25) + b("sb", 4, y + 5.1, 52, 1.25) + b("sd", 4, y + 7.9, 38, 0.9)
        + `<i class="sf" style="left:4%;top:${y + 11}%;width:8cqw;height:8cqw"></i>` + b("sd", 16, y + 12.3, 30, 1.1) + b("sb", 72, y + 11.3, 24, 3.2)
        + b("sk", 4, y + 17.6, 20, 3.5) + b("sk", 27, y + 17.6, 20, 3.5) + b("sk", 50, y + 17.6, 20, 3.5) + b("sk", 73, y + 17.6, 23, 3.5)
        + b("sk", 4, y + 23.6, 92, 6.2) + b("sk", 4, y + 32.2, 42, 9.6) + b("sd", 50, y + 33.4, 44, 1.1) + b("sd", 50, y + 36, 30, 0.9);
    }
    // 4:5 и 1:1: лента с шапкой профиля над кадром и кнопками под ним.
    const y = g.top + g.h, t = g.top;
    return `<i class="sf" style="left:4.5%;top:${t - 4.5}%;width:6.6cqw;height:6.6cqw"></i>` + b("sb", 14, t - 3.3, 26, 1.15) + ic(I.dots, 88, t - 4.4, 6.5)
      + ic(I.heart, 4, y + 1.3, 7) + ic(I.comment, 14.5, y + 1.3, 7) + ic(I.send, 25, y + 1.3, 7) + ic(I.mark, 88.5, y + 1.3, 7)
      + (f === "1:1" ? b("sb", 4.5, y + 6.2, 30, 1.1) + b("sd", 4.5, y + 8.6, 70, 0.95) + b("sd", 4.5, y + 10.7, 46, 0.95) : "");
  }
  function paintStencil() {
    pinsAll().forEach((pin) => {
      const st = pin.querySelector(".sten"), on = pin === curPin() && S.stencil && S.format !== "mp3";
      if (on) st.innerHTML = stencilHTML();
      st.classList.toggle("on", on);
    });
    cr.querySelector(".cr-eye").classList.toggle("on", S.stencil);
    cr.querySelector(".cr-eye").setAttribute("aria-pressed", S.stencil);
  }
  /** Перерисовать кадр всех карточек под формат: поля-шторки съезжаются поверх старого кадра, потом кадр меняется. */
  function reframe(old) {
    const g = A.geom(), grow = old && (g.top > old.top + 0.01 || g.bottom > old.bottom + 0.01);
    const swap = () => {
      const frs = pinsAll().map((pin) => pin.querySelector(".fr"));
      frs.forEach((fr) => { fr.style.top = `${g.top.toFixed(3)}%`; fr.style.height = `${g.h.toFixed(3)}%`; if (old && !calm) fr.classList.remove("fr-in"); });
      frH = 0;
      paintAllBg(); paintAllText();
      if (old && !calm) { void pins.offsetWidth; frs.forEach((fr) => fr.classList.add("fr-in")); }
      ambient();
    };
    pinsAll().forEach((pin) => putFields(pin, g));
    if (grow && !calm) setTimeout(swap, 300); else swap();
  }
  // Формат на экране и геометрия кадра под него: чтобы шторки-поля съезжались от прежнего кадра к новому.
  let fmtShown = "9:16", geomShown = null;
  /** Показать формат, который сейчас стоит на странице. anim — с переходом от прежнего кадра. */
  function showFormat(anim) {
    const f = S.format, old = geomShown, was = fmtShown, mp3 = f === "mp3";
    fmtShown = f; geomShown = A.geom();
    app.classList.toggle("mp3on", mp3);
    chips.classList.toggle("dimmed", mp3); words.classList.toggle("dimmed", mp3);
    if (mp3) { closePlate(); showMp3(); } else { hideMp3(); reframe(anim && was !== "mp3" ? old : null); }
    cr.querySelector(".cr-f span").textContent = mp3 ? "MP3" : f;
    paintStencil(); sumPaint();
  }
  function setFormat(f) {
    if (f === S.format) return;
    S.format = f; showFormat(true); liveSoon();
  }
  function showMp3() {
    hideMp3();
    const bars = Array.from({ length: 22 }, (_, i) => `<i style="height:${(22 + 70 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.6))).toFixed(0)}%"></i>`).join("");
    const m = mk("span", "mp3", `<span class="cov"><canvas></canvas><div>${esc(A.surahName(S.rows[0].surah))}</div></span><b>${esc(A.selLabel())}</b><small>${esc(A.recOf().title)}</small><span class="wave">${bars}</span>`);
    curPin().querySelector(".scr").append(m);
    A.drawCover(m.querySelector("canvas"), A.shotAt(look(), 0), 300);
  }
  function hideMp3() { pins.querySelectorAll(".mp3").forEach((m) => m.remove()); }

  // ---------- кнопки на выбранном телефоне ----------
  const cr = mk("span", "cr", `<button type="button" class="cr-i" aria-label="Шрифты вида">i</button>`
    + `<button type="button" class="cr-g cr-f" aria-label="Формат кадра"><span>9:16</span>${svg(I.down, "")}</button>`
    + `<button type="button" class="cr-g cr-eye" aria-label="Показать, как ролик выглядит в соцсети" aria-pressed="false">${svg(I.eye, "")}</button>`
    + `<span class="cr-flash">${svg(I.play, "")}</span>`
    + `<span class="cr-tl"><button type="button" class="cr-play" aria-label="Проиграть">${svg(I.play, "pl")}${svg(I.pause, "pa")}</button>`
    + `<span class="cr-track" role="slider" tabindex="0" aria-label="Время ролика"><span class="cr-rail"><i class="cr-fill"></i></span><span class="cr-ticks"></span><i class="cr-knob"></i></span><span class="cr-time">0:00</span></span>`);
  const track = cr.querySelector(".cr-track"), fill = cr.querySelector(".cr-fill"), knobEl = cr.querySelector(".cr-knob"), timeEl = cr.querySelector(".cr-time"), ticks = cr.querySelector(".cr-ticks");
  // Край полосы внизу кадра рядом с ▶ (не сама полоска времени) — тоже кнопка: зона ▶ 70 px, см. nearPlay.
  cr.addEventListener("click", (e) => { e.stopPropagation(); if (e.target.classList.contains("cr-tl") && nearPlay(e)) togglePlay(false); });
  cr.addEventListener("pointerdown", (e) => e.stopPropagation());
  // Тафсир (Mi 2026-12-19): его длина видна хвостом полоски после аятов. Чтение аятов занимает долю tlK, хвост — тафсир.
  // Пока тафсир не озвучен, хвост только показывает, сколько он добавит; озвучен — хвост листается и звучит (Mi 2026-12-23).
  let tlK = 1, tfTail = 0;
  function paintTL() {
    const T = A.tl(), tot = T.total;
    tfTail = Math.max(0, Number(H.tailSec()) || 0);
    tlK = tot / (tot + tfTail);
    ticks.innerHTML = T.items.slice(1).map((x) => `<i class="cr-tick${x.fragStart ? " fr-gap" : ""}" style="left:${((x.t0 / tot) * tlK * 100).toFixed(2)}%"></i>`).join("")
      + (tfTail ? `<i class="cr-tf" style="left:${(tlK * 100).toFixed(2)}%"></i>` : "");
    knob();
  }
  // Ширина полоски зависит только от размера телефона: меряем один раз после раскладки, а не на каждом кадре.
  let trackW = 0, knobAt = "", knobSaid = "";
  const DOTS = Math.max(1, window.devicePixelRatio || 1);
  function knob() {
    const tot = A.tl().total;
    // Хвост тафсира листается, когда на нём есть строки (`tl().tail`): у постов цикла и у озвученного тафсира.
    const k = A.tl().tail && S.t > tot ? tlK + clamp((S.t - tot) / tfTail, 0, 1) * (1 - tlK) : clamp(S.t / tot, 0, 1) * tlK;
    if (!trackW) { trackW = track.clientWidth; knobAt = ""; }
    // Пока ролик играет, сюда приходят на каждом кадре, а ручка сдвигается на точку экрана раз в несколько кадров: пишем,
    // только когда она правда сдвинулась. Иначе страница перерисовывалась 60 раз в секунду впустую.
    const dot = Math.round(k * trackW * DOTS) / DOTS, at = dot.toFixed(2);
    if (knobAt !== at) { knobAt = at; fill.style.transform = `scaleX(${(trackW ? dot / trackW : k).toFixed(4)})`; knobEl.style.transform = `translateX(${at}px)`; }
    const s = mmss(Math.floor(S.t));
    if (timeEl.textContent !== s) timeEl.textContent = s;
    const said = `${mmss(S.t)} из ${mmss(A.limit())}${tfTail && !A.tl().tail ? `, потом тафсир ≈ ${mmss(tfTail)}` : ""}`;
    if (knobSaid !== said) { knobSaid = said; track.setAttribute("aria-valuetext", said); }
  }
  /** Кадр, который стоит на экране сейчас, и последний нарисованный. */
  const nowShot = () => A.shotNo(S.t, A.cur().i);
  let shotOn = 0;
  /** Показать кадр в момент S.t: текст части аята, фон аята, подсветка слова. */
  function renderAt(force) {
    const c = A.at(S.t), o = A.cur();
    // Кадр меняет аят или, при другой «Смене кадров», время (Mi 2026-12-26: «каждые 10 секунд»): текст и кадр меняются врозь.
    const n = A.shotNo(S.t, c.i);
    if (force || n !== shotOn) {
      shotOn = n;
      const pin = curPin(); paintBg(pin, n, S.playing && !force ? P().transition : null);
      if (S.playing) { moveShot(pin, n, shotDur(n) * 1000); cookNext(n + 1); } else stopMove(pin);
    }
    if (force || c.i !== o.i || c.part !== o.part) {
      A.setCur(c); paintAllText();
    } else if (c.word !== o.word || c.wordTo !== o.wordTo) { o.word = c.word; o.wordTo = c.wordTo; hlWord(); }
    knob();
  }

  // ---------- появление и затухание текста ----------
  // Пока ролик играет, аят, перевод и заголовок приходят и уходят анимацией своего слоя, как в ролике (Mi 2026-12-26: «там не
  // работает анимация показа… Нужно сделать, чтобы тоже применялись эффекты анимации»). Времена и кадры — textanim.js. На
  // паузе анимации сняты: текст стоит целиком, как в редакторе. Анимация заводится, только когда меняется её часть
  // (появление, стоит, затухание, нет текста), а не на каждом кадре; стили самих надписей она не трогает.
  let ta = null; // { pin, first, parts: [{ el, lives, an, show, frames, key, run }] }
  function textAnimOff() {
    if (!ta) return;
    ta.parts.forEach((x) => { if (x.run) x.run.cancel(); });
    ta = null;
  }
  /** Что на карточке анимируется: её тексты, а с ними плашка и линия у текста. `show` — простое проявление, `frames` — вид анимации. */
  function animParts(pin, box) {
    const pv = lookAt(pin).pv, L = A.tl().lives, el = (q) => box.querySelector(q), parts = [];
    if (!pv || !L || !box.animate) return parts;
    const px = pwNow / A.fmtOf().w, clear = [{ opacity: 0 }, { opacity: 1 }];
    // «Уменьшение движения» в телефоне: текст только проявляется, без полёта и роста.
    const add = (e, lives, an, al, show = clear) => { if (e && lives.length) parts.push({ el: e, lives, an, show, frames: (a) => (calm || a === "fade" ? show : framesIn(a, { px, al })), key: "", run: null }); };
    for (const k of ["ar", "tr"]) { const e = el(`[data-k="${k}"]`); add(e && e.closest(".pk-ln"), L[k], pv[k].an, pv[k].al); }
    // Плашка и линия приходят и уходят вместе с текстом. У стиля без анимации текст стоит до следующего, и они тоже.
    // Подпись суры внутри плашки не гаснет, поэтому проявляются только цвет плашки и её кромка.
    if (pv.ar.an || pv.tr.an) {
      const lives = boxLives(L, S.arOn && pv.mainOn, pv.tr.on && (S.trOn || !!A.tl().tail)), b = pv.deco.plate ? el(".pk-pblock") : null;
      if (b) add(b, lives, BOX_ANIM, "", [{ backgroundColor: "transparent", borderColor: "transparent" }, { backgroundColor: b.style.backgroundColor, borderColor: b.style.borderTopColor }]);
      box.querySelectorAll(".pk-pblock .pk-pline").forEach((e) => add(e, lives, BOX_ANIM));
    }
    add(el('.hd[data-k="head"]'), [{ start: 0, end: L.end }], pv.title.an, pv.title.al);
    return parts;
  }
  function textAnim() {
    const pin = curPin(), box = pin && pin.querySelector(".txt");
    // Текст под пальцем виден и стоит спокойно.
    if (!box || S.format === "mp3" || (g && g.mode && g.mode !== "scroll")) { textAnimOff(); return; }
    // Надписи переписаны (новый кусок текста, правка вида) или лента на другой карточке: части ищем заново.
    if (!ta || ta.pin !== pin || ta.first !== box.firstElementChild) { textAnimOff(); ta = { pin, first: box.firstElementChild, parts: animParts(pin, box) }; }
    for (const x of ta.parts) {
      const life = lifeAt(x.lives, S.t), an = animFor(x.an, life), now = an ? phaseAt(life, an, S.t) : { p: "on" }, was = x.key;
      x.key = `${life.start}|${now.p}`;
      // Затухший текст так и ждёт следующего: прятать его второй раз незачем.
      if (x.key === was || (now.p === "off" && was === `${life.start}|out`)) continue;
      if (x.run) { x.run.cancel(); x.run = null; }
      if (now.p === "on") continue;
      const comes = now.p === "in";
      x.run = x.el.animate(comes ? x.frames(an[0]) : [x.show[1], x.show[0]], { duration: now.ms || 1, easing: "linear", fill: comes ? "none" : "forwards" });
      x.run.currentTime = now.p === "off" ? 1 : now.at;
    }
  }

  // ---------- голос под полоской времени ----------
  // Чтец и озвучка перевода звучат так, как в ролике (tlvoice.js, Mi 2026-12-19): куски сервера {url, at, dur}
  // складываются в одну запись встык, без микропауз между файлами, и играют в одном <audio>. Пока голос звучит, время
  // ведёт он (текст и подсветка слова идут в такт); запись ещё собирается — полоска ждёт; звука нет — время ведут часы.
  // «Затихание на стыках» (Mi 2026-12-20, у всех): кускам, где чтец остановился (`stop`) или начал после паузы (`rise`),
  // страница добавляет силу и длины затухания; сменили их — запись полоски собирается заново (sameVoices сравнивает и их).
  let fadeMemo = { src: null, sig: "", out: null };
  function voiceList() {
    const src = A.tl().audio, f = H.stopFadeOn ? H.stopFadeOn() : null;
    if (!src || !f) return src;
    const sig = `${f.db}/${f.sec}/${f.inSec}`;
    if (fadeMemo.src !== src || fadeMemo.sig !== sig) fadeMemo = { src, sig, out: src.map((x) => (x.stop || x.rise ? { ...x, fade: f } : x)) };
    return fadeMemo.out;
  }
  const tv = timelineVoice({ list: voiceList, narration: () => (H.narration ? H.narration() : H.trNarration()), fetcher: (u) => H.fetchAudio(u) });
  const voice = { on: false, list: null };
  function voiceStart() { voice.list = voiceList(); voice.on = tv.play(S.t); }
  function voiceStop() { tv.stop(); voice.on = false; }
  // Запись собирается заранее, пока человек смотрит экран: первый ▶ звучит сразу.
  let warmTimer = 0;
  const warmSoon = () => { clearTimeout(warmTimer); warmTimer = setTimeout(() => tv.warm(), 1500); };
  const shotDur = (n) => { const [from, to] = A.shotSpan(n); return Math.max(0.1, to - from); };
  let raf = 0, lastT = 0;
  function play() {
    if (S.playing) return;
    if (S.t >= A.limit() - 0.05) { S.t = 0; renderAt(true); }
    H.stopListen();
    S.playing = true; app.classList.add("playing"); lastT = performance.now();
    cr.querySelector(".cr-play").setAttribute("aria-label", "Пауза");
    const n = nowShot(), [, till] = A.shotSpan(n);
    moveShot(curPin(), n, Math.max(0.1, till - S.t) * 1000);
    hlWord(); cookNext(n + 1);
    voiceStart();
    raf = requestAnimationFrame(tick);
  }
  function tick(now) {
    if (!S.playing) return;
    const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
    let t = S.t + dt;
    // Полоску пересчитали (пришли настоящие длины, сменили чтеца или перевод): голос встаёт заново с того же места.
    if (!sameVoices(voice.list, voiceList())) voiceStart();
    // Озвученный тафсир — тоже кусок записи: голос ведёт время и на хвосте полоски.
    const vt = voice.on && S.t < A.limit() ? tv.time() : null;
    if (vt !== null) t = Math.max(S.t, vt);
    // Голос ещё собирается: время стоит, и текст стоит, а не прячется в ожидании своего появления.
    const moved = t > S.t;
    S.t = t;
    if (S.t >= A.limit()) { S.t = A.limit(); renderAt(); pause(); return; }
    renderAt();
    if (moved) textAnim();
    raf = requestAnimationFrame(tick);
  }
  function pause() {
    if (!S.playing) return;
    voiceStop(); textAnimOff();
    S.playing = false; app.classList.remove("playing"); cancelAnimationFrame(raf);
    cr.querySelector(".cr-play").setAttribute("aria-label", "Проиграть");
    const pin = curPin(); if (pin && pin._mv) pin._mv.pause();
    restSoon();
  }
  function togglePlay(flash) {
    if (S.playing) pause(); else play();
    if (flash) {
      const f = cr.querySelector(".cr-flash"); f.innerHTML = svg(S.playing ? I.play : I.pause, "");
      f.classList.remove("go"); void f.offsetWidth; f.classList.add("go");
    }
  }
  function seek(t) { S.t = clamp(t, 0, A.limit()); stopMove(curPin()); renderAt(); if (S.playing) voiceStart(); }
  // Свернули Telegram или ушли со страницы: ролик на телефоне встаёт на паузу, звук не продолжает играть.
  document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); else restSoon(); });
  (function scrub() {
    let drag = false, was = false;
    const to = (e) => {
      const r = track.getBoundingClientRect(), x = clamp((e.clientX - r.left) / r.width, 0, 1);
      seek(A.tl().tail && x > tlK ? A.tl().total + ((x - tlK) / (1 - tlK)) * tfTail : clamp(x / tlK, 0, 1) * A.tl().total);
    };
    track.addEventListener("pointerdown", (e) => { drag = true; was = S.playing; pause(); track.classList.add("drag"); try { track.setPointerCapture(e.pointerId); } catch (_) { /* нет захвата */ } to(e); });
    track.addEventListener("pointermove", (e) => { if (drag) to(e); });
    const up = () => { if (!drag) return; drag = false; track.classList.remove("drag"); if (was) play(); };
    track.addEventListener("pointerup", up); track.addEventListener("pointercancel", up);
    track.addEventListener("keydown", (e) => { const s = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (!s) return; e.preventDefault(); e.stopPropagation(); seek(S.t + s * 2); });
  })();
  cr.querySelector(".cr-play").onclick = () => togglePlay(false);
  cr.querySelector(".cr-eye").onclick = () => {
    const old = A.geom(); S.stencil = !S.stencil;
    const g = A.geom(); if (Math.abs(g.top - old.top) > 0.01) reframe(old);
    geomShown = g;
    paintStencil();
    if (S.stencil && !paintStencil.told) { paintStencil.told = true; toast("Так ролик закроют кнопки соцсети"); }
  };
  cr.querySelector(".cr-f").onclick = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    menu(r.right, r.bottom + 6, ["9:16", "4:5", "1:1", "16:9", "mp3"].map((f) => ({ label: f === "mp3" ? "MP3" : f, sub: FMT[f].sub, tick: S.format === f, gly: RATIO[f], fn: () => setFormat(f) })));
  };
  cr.querySelector(".cr-i").onclick = () => openFonts();

  // ---------- карусель: выбранной становится карточка в центре ----------
  // Во время свайпа страница только уменьшает и гасит соседей (transform и opacity, без раскладки) и переставляет
  // золотую рамку. Всё тяжёлое (кадр нового вида, кнопки на телефоне, отсвет, плашка) делается, когда лента встала:
  // иначе на iPhone карточка на середине свайпа дёргается и рывком встаёт на место.
  // intent: ленту двигает человек (палец, мышь, нажатие на соседнюю карточку, стрелки). Сдвиг от раскладки (поворот,
  // клавиатура, догрузка шрифтов) вид не меняет: выбранная карточка просто возвращается в середину.
  let geo = null, touching = false, settleT = 0, sraf = 0, intent = false;
  function measurePins() { geo = pinsAll().map((b) => ({ b, c: b.offsetLeft + b.offsetWidth / 2, w: b.offsetWidth || 1, d: b._d })); }
  /** Масштаб и яркость соседей по месту ленты. Возвращает, на сколько пикселей лента не доехала до ближайшей карточки. */
  function flowPins() {
    if (!geo || !geo.length) measurePins();
    const half = pins.clientWidth / 2, mid = pins.scrollLeft + half, host = cr.closest(".ph");
    let best = null, bd = 1e9, hd = 1e9, hw = 1;
    for (const q of geo) {
      const dist = Math.abs(q.c - mid), d = Math.min(1, dist / q.w);
      // Дальние карточки стоят как стояли: пишем только тем, у кого масштаб поменялся.
      if (!calm && q.d !== d) { q.d = q.b._d = d; q.b.style.transform = `scale(${(1 - 0.1 * d).toFixed(3)})`; q.b.style.opacity = (1 - 0.35 * d).toFixed(3); }
      // Быстрый свайп через несколько карточек: та, что вот-вот покажется, рисуется до того, как её край выйдет на экран.
      if (!first && dist < half + q.w * 0.75 && (q.b._old || scrOf(q.b).classList.contains("far"))) { scrOf(q.b).classList.remove("far"); freshen(q.b); }
      if (dist < bd) { bd = dist; best = q; }
      if (q.b === host) { hd = dist; hw = q.w; }
    }
    if (best && best.b.dataset.id !== S.look && S.format !== "mp3" && intent) pickLight(best.b.dataset.id);
    const co = clamp(1.25 - (hd / hw) * 3, 0, 1).toFixed(2);
    if (cr._co !== co) { cr._co = co; cr.style.setProperty("--co", co); }
    return bd;
  }
  function scrollToPin(pin, smooth) {
    if (!pin) return;
    if (pin !== curPin()) intent = true;
    pins.scrollTo({ left: pin.offsetLeft - (pins.clientWidth - pin.offsetWidth) / 2, behavior: smooth === false || calm ? "auto" : "smooth" });
  }
  /** Лёгкая смена вида во время свайпа: рамка и капсулы. Остальное — в settle(), когда лента встанет. */
  function pickLight(id) {
    const prev = curPin(); if (prev) stopMove(prev);
    S.look = id;
    pinsAll().forEach((b) => { const on = b.dataset.id === id; b.classList.toggle("on", on); b.setAttribute("aria-checked", on); });
    chipsPaint(); settleSoon();
  }
  const settleSoon = () => { clearTimeout(settleT); settleT = setTimeout(settle, 150); };
  let restX = -1;
  function settle() {
    // Телефон не успевает за лентой: она уже у новой карточки, а кадр, в котором та стала бы выбранной, ещё ждёт очереди.
    // Место ленты читаем сейчас, иначе остаётся выбранной прежняя (на экране одна карточка, а рамка и кнопки у другой).
    if (sraf) { cancelAnimationFrame(sraf); sraf = 0; }
    const off = flowPins(), x = pins.scrollLeft;
    clearTimeout(settleT); settleT = 0;
    if (touching || (g && g.mode === "scroll")) { settleSoon(); return; }
    // Пауза между двумя событиями прокрутки, а не остановка: лента посреди пути и с прошлого раза сдвинулась.
    if (off > 2 && x !== restX) { restX = x; settleSoon(); return; }
    const pin = curPin(); if (!pin) return;
    intent = false;
    if (cr.closest(".ph") !== pin) {
      pin.querySelector(".scr").append(cr); flowPins();
      if (!calm) cr.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "ease-out" });
    }
    finishSelect(pin, true); keepNear(); navEnds(pin);
  }
  /** Кнопка «‹» гаснет на первом виде, «›» на последнем. */
  function navEnds(pin) {
    const all = pinsAll(), i = all.indexOf(pin || curPin());
    stage.querySelectorAll(".dkn").forEach((b) => { b.classList.toggle("end", Number(b.dataset.s) < 0 ? i <= 0 : i >= all.length - 1); });
  }
  let committed = null;
  /** Вид выбран окончательно (лента встала): страница запоминает его и ставит его настройки в поля, из которых собирается ролик. */
  function commitLook() {
    if (committed === S.look) return;
    committed = S.look;
    // Лента цикла: карточка — пост. Вид у всех один, поэтому страница получает не вид, а пост.
    if (H.postLook && H.postLook(S.look)) { H.pickPost(S.look); return; }
    H.pickLook(S.look, JSON.parse(JSON.stringify(P(S.look))));
  }
  function finishSelect(pin, soft) {
    commitLook();
    paintBg(pin, nowShot(), soft ? "soft" : null); paintStencil(); knob(); sumPaint(); ambient(); hlWord();
    if (S.playing) moveShot(pin, nowShot(), shotDur(nowShot()) * 1000);
    if (S.plate) { plateFill(); preview(); }
  }
  function select(id) {
    const prev = curPin(); if (prev) stopMove(prev);
    S.look = id;
    pinsAll().forEach((b) => { const on = b.dataset.id === id; b.classList.toggle("on", on); b.setAttribute("aria-checked", on); });
    const pin = curPin();
    pin.querySelector(".scr").append(cr);
    chipsPaint(); finishSelect(pin, false);
  }
  /**
   * Размер телефона: сколько позволяет место между строкой наверху и капсулами (с воздухом сверху и снизу), но не шире
   * 64 % ленты, чтобы соседи оставались видны, и не шире 320 px: дальше растёт скругление, и угол срезает «i» и ▶ (раскладной
   * телефон, 599 px). На низком экране и под открытой плашкой телефон уменьшается целиком.
   */
  let laid = "";
  function layout(forcePw) {
    const W = pins.clientWidth, sh = stage.clientHeight;
    // Под названием вида стоит «Редактор стиля» (ED_ROOM = 4 + 28 + 6 px, нижний отступ ленты в screen.css). Чтобы телефон
    // почти не уменьшился, воздух над и под лентой стал меньше: было clamp((sh − 300) · 0,08; 4; 24).
    const air = clamp((sh - 326) * 0.05, 2, 24);
    const pw = forcePw > 0 ? forcePw : Math.max(110, Math.floor(Math.min(W * 0.64, 320, ((sh - 9 - ED_ROOM - 8 - 19 - 2 * air) * 9) / 16)));
    // Лента стоит посередине сцены: кнопка в 4 px под названием вида (название 15 px × 1,25).
    edBtn.style.setProperty("--edy", `${((9 + (pw * 16) / 9 + 8 + 18.75 + ED_ROOM) / 2 - ED_ROOM + 4).toFixed(1)}px`);
    ambSize = { w: W * 1.24, h: app.clientHeight * 1.24 }; // .amb: на 12 % шире экрана с каждой стороны
    putPw(pw); laid = `${W}x${sh}`;
    stage.querySelectorAll(".dkn").forEach((b) => { b.style.setProperty("--nx", `${Math.round(pw / 2 + 30)}px`); }); // «‹ ›»: середина в 30 px за краем телефона
    geo = null; trackW = 0; frH = 0;
    near = Math.max(1, Math.ceil((W + pw) / 2 / (pw + 12)) - 1); // 12 px — промежуток ленты (.dk)
    // Одно чтение высоты, потом все записи (правило плавности): чтение после записи в цикле заставляло браузер заново
    // раскладывать ленту на каждой карточке — на пути клавиатуры это было 1,4 с из 1,6 с работы (замер 2026-12-21).
    const h = frameH();
    pinsAll().forEach((pin) => putDy(pin.querySelector(".fr"), P(pin.dataset.id).dy * h));
    keepNear();
    scrollToPin(curPin(), false); flowPins(); knob(); lift(); navEnds();
  }
  pins.addEventListener("scroll", () => { if (!sraf) sraf = requestAnimationFrame(() => { sraf = 0; flowPins(); }); settleSoon(); }, { passive: true });
  if ("onscrollend" in window) pins.addEventListener("scrollend", () => { if (!touching) { clearTimeout(settleT); settle(); } });
  pins.addEventListener("touchstart", () => { touching = true; intent = true; }, { passive: true });
  // Компьютер (Mi 2026-12-24: «на компьютере не работает прокрутка»): колесо мыши листает ленту по одному виду,
  // тачпад вбок двигает её родной прокруткой; кнопки «‹ ›» по бокам телефона видны только при мыши (screen.css).
  let wheelLock = 0;
  pins.addEventListener("wheel", (e) => {
    intent = true;
    if (e.ctrlKey || S.format === "mp3" || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
    e.preventDefault();
    const now = performance.now(); if (now < wheelLock) return;
    wheelLock = now + 320; // тачпад шлёт десятки мелких сдвигов на один жест: один вид, потом пауза
    stepPin(Math.sign(e.deltaY));
  }, { passive: false });
  function stepPin(s) {
    const all = pinsAll(), i = all.indexOf(curPin()) + s;
    if (all[i]) scrollToPin(all[i]);
  }
  stage.querySelectorAll(".dkn").forEach((b) => { b.onclick = () => { if (S.format !== "mp3") stepPin(Number(b.dataset.s)); }; });
  const untouch = () => { touching = false; settleSoon(); };
  pins.addEventListener("touchend", untouch, { passive: true }); pins.addEventListener("touchcancel", untouch, { passive: true });

  // Жесты на карусели: мышью лента тянется вбок; текст на выбранной карточке двигается вверх и вниз.
  let g = null, noClick = false;
  pins.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    intent = true;
    // Замочек ленты цикла закрыт: текст и подписи не двигаются (Mi 2026-12-19: «случайно не передвинет текст при чтении»).
    // Свой стиль тоже: подписи и текст двигаются, как у готовых видов (Mi 2026-12-20: «не могу перетащить, включается аудио»).
    const pin = e.target.closest(".ph"), on = pin && pin.classList.contains("on") && S.format !== "mp3" && !(H.locked && H.locked()) && !!A.lookOf(pin.dataset.id).pv;
    const lay = on ? e.target.closest(".txt [data-u]:not([data-fixed])") : null;
    g = { id: e.pointerId, x: e.clientX, y: e.clientY, left: pins.scrollLeft, mode: "", pin, mouse: e.pointerType === "mouse", lay,
      tr: on && !lay && !!e.target.closest(".pk-ln")?.querySelector('[data-k="tr"]'), blk: on && !lay ? e.target.closest(".pk-pblock") : null, qr: on ? e.target.closest(".qrl .pk-qr") : null };
  });
  pins.addEventListener("pointermove", (e) => {
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.mode) {
      // QR-код переносится пальцем в любое место кадра (Mi 2026-12-24: «перетаскивать пальцем… в любое место»).
      if (g.qr && Math.hypot(dx, dy) > 6) {
        g.mode = "qr"; qrStart(g);
        try { pins.setPointerCapture(e.pointerId); } catch (_) { /* нет захвата */ }
      }
      else if ((g.lay || g.blk || g.tr) && Math.abs(dy) > 6 && Math.abs(dy) > Math.abs(dx)) {
        // За перевод двигается один перевод, за аят — аят и перевод, который стоит при нём (Mi 2026-12-26).
        textAnimOff(); // места меряются у текста, который стоит, а не летит
        if (g.lay) { g.mode = "layer"; layerStart(g); } else if (pairStart(g, g.tr ? "tr" : "ar")) g.mode = "tr"; else if (g.blk) { g.mode = "text"; textStart(g); } else return;
        try { pins.setPointerCapture(e.pointerId); } catch (_) { /* нет захвата */ }
      }
      else if (g.mouse && Math.abs(dx) > 5 && S.format !== "mp3") { g.mode = "scroll"; pins.classList.add("drag"); try { pins.setPointerCapture(e.pointerId); } catch (_) { /* нет захвата */ } }
      else return;
    }
    if (g.mode === "text") textMove(g, dy); else if (g.mode === "tr") pairMove(g, dy); else if (g.mode === "layer") layerMove(g, dy); else if (g.mode === "qr") qrMove(g, dx, dy); else pins.scrollLeft = g.left - dx / scaleOf(pins);
  });
  const gEnd = (e) => {
    if (!g || e.pointerId !== g.id) return;
    const m = g; g = null;
    if (m.mode === "text") textEnd(m);
    if (m.mode === "tr") pairEnd(m);
    if (m.mode === "layer") layerEnd(m);
    if (m.mode === "qr") qrEnd(m);
    if (m.mode === "scroll") { pins.classList.remove("drag"); scrollToPin(curPin()); }
    if (m.mode) { noClick = true; setTimeout(() => { noClick = false; }, 80); }
  };
  pins.addEventListener("pointerup", gEnd); pins.addEventListener("pointercancel", gEnd);
  pins.addEventListener("click", (e) => {
    if (noClick) return;
    const pin = e.target.closest(".ph"); if (!pin) return;
    if (!pin.classList.contains("on")) { if (S.format !== "mp3") scrollToPin(pin); return; }
    if (e.target.closest("[data-own-go]")) { pause(); H.openEditor(); return; }
    const free = S.format !== "mp3" && !(H.locked && H.locked()) && !!A.lookOf(pin.dataset.id).pv;
    const u = free && e.target.closest(".txt [data-u]:not([data-fixed])");
    const hit = free && e.target.closest("[data-k]"), k = hit || (u && mainOf(u));
    // Mi 2026-12-24: «когда по экрану щёлкаешь, запускается плеер. Нужно, чтобы этот плеер запускался, когда щёлкаешь по
    // play… чтобы зона окружности была большая… шестьдесят, там 70… остальную зону оставь для текстов». Пустое место
    // кадра звук больше не включает и не останавливает. Надпись или QR-код под пальцем остаются своими (их меню), а
    // пустое место строки подписи рядом с ▶ отдаётся кнопке.
    if (hit) callout(hit); else if (nearPlay(e)) togglePlay(false); else if (k) callout(k);
  });
  // Зона ▶: угол кадра 70 × 70 px, где стоит кнопка (сам значок 11 px не растёт). Полоска времени в ней остаётся
  // полоской: её начало и кружок на нуле берутся пальцем, как раньше. Телефон уменьшен плашкой — зона уменьшается с ним.
  const PLAY_ZONE = 70;
  function nearPlay(e) {
    const tl = cr.querySelector(".cr-tl"), r = tl.getBoundingClientRect(), z = PLAY_ZONE * (r.width / (tl.offsetWidth || r.width || 1));
    return r.width > 0 && e.clientX >= r.left && e.clientX - r.left <= z && e.clientY <= r.bottom && r.bottom - e.clientY <= z;
  }
  pins.addEventListener("keydown", (e) => {
    const pin = e.target.closest && e.target.closest(".ph"); if (!pin || e.target !== pin) return;
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (pin.classList.contains("on")) togglePlay(true); else scrollToPin(pin); }
  });
  document.addEventListener("keydown", (e) => {
    if (document.body.classList.contains("picking") || app.querySelector(".os-sheet, .ask, .menu") || /INPUT/.test(e.target.tagName)) return;
    const s = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!s || S.format === "mp3") return;
    e.preventDefault(); stepPin(s);
  });

  // ---------- перенос QR-кода в любое место кадра ----------
  // Код едет за пальцем 1:1, не ближе 4,5 % ширины кадра к краям (как qrSpot в сборке). Встаёт точно, где отпустили (Mi
  // 2026-12-26: «QR-коды… должны настраиваться точно»): середина кадра и своя высота в виде (угол или граница окна) ловят его
  // только в 2–3 px экрана от них, чтобы туда можно было вернуться, и показывают направляющую. Место —
  // середина кода долями кадра: `qrX` по ширине и `qrY` по высоте; на высоте вида `qrY` нет, и код снова стоит по виду.
  function qrStart(m) {
    const l = lookAt(m.pin), q = A.qrLayer(l);
    if (!q) { m.mode = "none"; return; }
    m.fr = m.pin.querySelector(".fr"); m.l = l; m.q = q; m.nx = q.x; m.ny = q.y; m.home = true;
    m.ppf = m.fr.getBoundingClientRect().width / q.W;
    qrDragPin = m.pin;
    m.qr.classList.add("lift");
  }
  function qrMove(m, dx, dy = 0) {
    if (!m.q) return;
    const { W, w, h, Hf, home } = m.q, mx = Math.round(W * 0.045), guide = m.fr.querySelector(".guide");
    let nx = clamp(m.q.x + dx / m.ppf, mx, W - w - mx), ny = clamp(m.q.y + dy / m.ppf, mx, Hf - h - mx);
    const mid = (W - w) / 2, snap = Math.abs(nx - mid) < W * 0.006, atHome = Math.abs(ny - home) < Hf * 0.004;
    if (snap) nx = mid;
    if (atHome) ny = home;
    m.nx = nx; m.ny = ny; m.home = atHome;
    m.qr.style.left = `${(nx / (W / 100)).toFixed(2)}cqw`; m.qr.style.top = `${(ny / (W / 100)).toFixed(2)}cqw`;
    // Направляющая одна: у середины кадра она стоит вдоль, иначе на своей высоте кода лежит поперёк по его середине.
    const lie = !snap && atHome && Math.abs(dy) > 6;
    guide.classList.toggle("on", snap || lie); guide.classList.toggle("vert", snap);
    if (lie) guide.style.top = `${(((ny + h / 2) / Hf) * 100).toFixed(2)}%`;
  }
  function qrEnd(m) {
    qrDragPin = null;
    if (!m.q) return;
    m.qr.classList.remove("lift");
    const guide = m.fr.querySelector(".guide"); guide.classList.remove("on", "vert");
    const p = P(m.l.id);
    p.qrX = Math.round(((m.nx + m.q.w / 2) / m.q.W) * 1000) / 1000;
    if (m.home) delete p.qrY; else p.qrY = Math.round(((m.ny + m.q.h / 2) / m.q.Hf) * 1000) / 1000;
    // Сдвиг пальцем сильнее места из «Настройки → QR-код», пока там не выберут место заново.
    H.qrDragged();
    paintText(m.pin);
  }

  // ---------- перетаскивание текста вверх и вниз ----------
  const safeZone = () => (S.format === "9:16" ? { top: 0.1, bottom: S.stencil ? 0.2 : 0.14 } : { top: 0.04, bottom: 0.04 });
  function textStart(m) {
    const fr = m.pin.querySelector(".fr"), fb = fr.getBoundingClientRect(), bb = m.blk.getBoundingClientRect(), z = safeZone(), p = P();
    m.fr = fr; m.fb = fb; m.k = scaleOf(fr); m.dy0 = p.dy * fb.height;
    let hi = fb.top + z.top * fb.height, lo = fb.bottom - z.bottom * fb.height;
    // QR-код в верхнем или нижнем углу стоит на месте: аят не заезжает на него (подписи так же встают под ним, fixHeads).
    // Код, поставленный рукой в любое место, аят не держит (как в ролике: там аят стоит, где стоял).
    const q = A.qrLayer(A.lookOf(m.pin.dataset.id));
    if (q && !q.win && !q.free) {
      const s = fb.height / q.Hf, gap = fb.height * 0.012;
      if (q.bottom) lo = Math.min(lo, fb.top + q.y * s - gap); else hi = Math.max(hi, fb.top + (q.y + q.h) * s + gap);
    }
    m.min = Math.min(0, hi - bb.top); m.max = Math.max(0, lo - bb.bottom);
    m.mid = bb.top + bb.height / 2 - fb.top;
    fr.classList.add("moving");
  }
  function textMove(m, dy) {
    const fh = m.fb.height, guide = m.fr.querySelector(".guide");
    let d = clamp(dy, m.min, m.max), snap = null;
    // Середина, трети кадра и место вида ловят текст только в 2–3 px от них: он встаёт точно, где отпустили (Mi 2026-12-26).
    for (const t of [1 / 3, 1 / 2, 2 / 3]) { const dt = t * fh - m.mid; if (Math.abs(d - dt) < fh * 0.004 && dt >= m.min && dt <= m.max) { d = dt; snap = t; } }
    if (snap === null && Math.abs(d + m.dy0) < fh * 0.004) d = -m.dy0;
    guide.classList.toggle("on", snap !== null);
    if (snap !== null) guide.style.top = `${(snap * 100).toFixed(2)}%`;
    P().dy = (m.dy0 + d) / fh;
    putDy(m.fr, (m.dy0 + d) / m.k);
  }
  function textEnd(m) {
    m.fr.classList.remove("moving"); m.fr.querySelector(".guide").classList.remove("on");
    if (S.plate === "text") plateFill();
  }
  // ---------- аят и перевод двигаются каждый сам ----------
  // Mi 2026-12-26: «я тащу один, двигается другой… внезапно прыгает наверх». Ведомый текст идёт за пальцем, другой стоит,
  // рядом друг с другом они слегка примагничиваются и дальше едут за аятом вместе. Счёт — pairDrag в frame.js, тот же, что в
  // редакторе. Места карточка помнит у себя (`put`).
  function pairStart(m, who) {
    const fr = m.pin.querySelector(".fr"), l = lookAt(m.pin), drag = A.pairDrag(l, A.sample(), who);
    // Аят с переводом, стоящим при нём, и единственный на экране текст едут блоком, как стоят в виде.
    if (!drag || (drag.whole && drag.tied)) return false;
    m.fr = fr; m.fh = fr.getBoundingClientRect().height; m.drag = drag; m.l = l; m.d = 0;
    // Под полоску времени текст не уходит: оттуда его уже не взять пальцем.
    const low = Math.max(...(drag.whole ? ["ar", "tr"] : [who]).map((k) => fr.querySelector(`.txt [data-k="${k}"]`)?.closest(".pk-ln")?.getBoundingClientRect().bottom || 0));
    m.max = Math.max(0, cr.querySelector(".cr-tl").getBoundingClientRect().top - low) / m.fh;
    fr.classList.add("moving");
    return true;
  }
  function pairMove(m, dy) {
    m.d = Math.min(dy / m.fh, m.max);
    if (!m.raf) m.raf = requestAnimationFrame(() => { m.raf = 0; pairPut(m); });
  }
  function pairPut(m) {
    m.r = m.drag.to(m.d);
    if (m.r.stuck && !m.stuck) H.tick?.();
    m.stuck = m.r.stuck;
    keepPut(m.l, m.r);
    paintText(m.pin); hlWord();
  }
  // Сдвиг блока у вида уже в этих местах, у своих стилей он общий и остаётся как есть.
  const keepPut = (l, r) => { if (!l.own && P(l.id).dy) P(l.id).dy = 0; A.setPut(l, { ar: r.ar, tr: r.tr, ...(r.near !== undefined ? { near: r.near } : {}), ...(r.pair ? { pair: r.pair } : {}) }); };
  function pairEnd(m) {
    if (m.raf) { cancelAnimationFrame(m.raf); m.raf = 0; pairPut(m); }
    m.fr.classList.remove("moving");
    if (!m.r) return;
    const l = m.l, p = P(l.id), box = () => ["ar", "tr"].map((k) => m.fr.querySelector(`.txt [data-k="${k}"]`)?.closest(".pk-ln")), was = box().map((e) => e?.getBoundingClientRect().top), k = scaleOf(m.fr);
    const r = m.drag.end(m.r), up = r.pair === "above", tied = l.pv.tr.place !== "free" && r.pair;
    const over = tied && (up === (l.pv.tr.place === "above") && !l.pv.tr.gap ? { trUp: undefined, trGap: undefined } : { trUp: up, trGap: 0 });
    const home = tied && m.drag.home(r, l, { put: undefined, ...over });
    if (home) {
      // Снова пара, как в виде: блок по центру каждого текста.
      A.setPut(l, null); delete p.trUp; delete p.trGap;
      if (over.trUp !== undefined) Object.assign(p, over);
      p.dy = home.dy;
    } else keepPut(l, r);
    paintText(m.pin); hlWord();
    if (!calm) box().forEach((e, i) => { const d = e && was[i] != null ? (was[i] - e.getBoundingClientRect().top) / k : 0; if (Math.abs(d) > 1) e.animate([{ translate: `0 ${d.toFixed(1)}px` }, { translate: "0 0" }], { duration: 200, easing: "cubic-bezier(.2,.8,.2,1)" }); });
    if (S.plate === "text") plateKeep();
  }
  // ---------- перенос подписей пальцем и кнопкой ----------
  /** Сама надпись подписи: обёртка держит место, надпись внутри неё (у подписи внутри блока аята это она сама). */
  const mainOf = (u) => (u.matches("[data-k]") ? u : u.querySelector(":scope > [data-k]"));
  function layerStart(m) {
    const fr = m.pin.querySelector(".fr"), r = m.lay.getBoundingClientRect();
    m.fr = fr; m.fb = fr.getBoundingClientRect(); m.k = scaleOf(fr); m.d = 0;
    m.key = (mainOf(m.lay) || {}).dataset?.k || "";
    m.base = parseFloat(String(m.lay.style.translate || "0 0").split(" ")[1]) || 0;
    m.r0 = { top: r.top, bottom: r.bottom };
    m.lay.classList.add("lift");
    fr._heads = ""; // место подписи меняет палец: после него столбик меряется заново
  }
  function layerMove(m, dy) {
    const f = m.fb, d = clamp(dy, f.top + 0.02 * f.height - m.r0.top, f.bottom - 0.02 * f.height - m.r0.bottom);
    m.d = d; m.lay.style.translate = `0 ${(m.base + d / m.k).toFixed(1)}px`;
  }
  /** Подпись отпустили: выше середины аята — верхняя зона, ниже — нижняя; подпись суры над самим аятом встаёт в его блок.
   *  Подпись остаётся там, где её отпустили, остальные плавно расступаются. */
  function layerEnd(m) {
    m.lay.classList.remove("lift");
    const f = m.fb, d = m.d;
    // Подпись стоит точно там, где её отпустили (Mi 2026-12-26: «подписи, заголовки, QR-коды… должны настраиваться точно»).
    if (!m.key || Math.abs(d) < 1) { m.lay.style.translate = m.base ? `0 ${m.base}px` : ""; return; }
    const top = m.r0.top + d, bottom = m.r0.bottom + d, cy = (top + bottom) / 2;
    const blk = m.fr.querySelector(".pk-pblock"), b = blk ? blk.getBoundingClientRect() : null, bc = b ? (b.top + b.bottom) / 2 : f.top + f.height / 2;
    let z = cy < bc ? "top" : "bottom";
    if (m.key === "label" && b && cy > b.top && cy < b.bottom) z = "ayah";
    const l = lookAt(m.pin), p = P(l.id); p.at = Object.assign({}, p.at);
    if (z === "ayah") { if (A.zonesOf(l).label === "ayah") delete p.at.label; else p.at.label = { z, y: null }; }
    else p.at[m.key] = { z, y: clamp(((z === "top" ? top : bottom) - f.top) / f.height, z === "top" ? 0.03 : 0.3, z === "top" ? 0.7 : 0.97) };
    flipText(m.pin, () => paintText(m.pin)); hlWord();
    if (S.plate === "text") plateKeep();
  }
  /** Кнопкой из подсказки над подписью: подпись переезжает в другую зону и встаёт вплотную со стороны аята. */
  function moveLayer(key, z) {
    const pin = curPin(), l = look(), p = P(); p.at = Object.assign({}, p.at);
    const headZ = A.zoneOf(l, p, "head");
    if (key === "topic" && S.titleOn) { if (z === headZ) delete p.at.topic; else p.at.topic = { z, y: null }; }
    else if (z === A.zonesOf(l)[key]) delete p.at[key];
    else p.at[key] = { z, y: null };
    flipText(pin, () => paintText(pin)); hlWord();
    if (S.plate === "text") plateKeep();
  }
  /**
   * Плавный переезд подписей (приём FLIP): запомнить, где они стояли, перерисовать, и сдвигом вернуть их на старые
   * места, а потом за 0.32 с отпустить на новые. Обёртка держит своё место сдвигом, поэтому двигается её содержимое;
   * у вложенных (тема под заголовком, подпись внутри блока аята) свой сдвиг без учёта родителя.
   */
  function flipText(pin, change) {
    const fr = pin.querySelector(".fr"), k = scaleOf(fr), key = (e) => (e.classList.contains("pk-pblock") ? "blk" : e.dataset.u);
    const all = () => Array.from(fr.querySelectorAll(".txt [data-u], .txt .pk-pblock"));
    const before = new Map(all().map((e) => [key(e), e.getBoundingClientRect().top]));
    change();
    if (calm || !Element.prototype.animate) return;
    const moved = new Map();
    for (const e of all()) { const y0 = before.get(key(e)); if (y0 != null) moved.set(e, (y0 - e.getBoundingClientRect().top) / k); }
    const go = (el, dy) => { if (Math.abs(dy) > 0.5) el.animate([{ translate: `0 ${dy.toFixed(1)}px` }, { translate: "0 0" }], { duration: 320, easing: "cubic-bezier(.2,.8,.2,1)" }); };
    for (const [e, dy] of moved) {
      const blk = e.closest(".pk-pblock"), up = blk && blk !== e ? moved.get(blk) || 0 : 0;
      if (e.matches(".txt > [data-u]")) Array.from(e.children).forEach((c) => { if (!c.matches("[data-u]")) go(c, dy); });
      else go(e, dy - up);
    }
  }
  /** Подсказка над надписью кадра: что с ней можно сделать. */
  function callout(el) {
    const k = el.dataset.k, r = el.getBoundingClientRect();
    // Перенос в другую зону: подпись сверху можно опустить вниз, снизу — поднять наверх.
    const mv = (key) => { const z = A.zoneOf(look(), P(), key); return z === "top" ? [["Вниз", () => moveLayer(key, "bottom")]] : z === "bottom" ? [["Наверх", () => moveLayer(key, "top")]] : [["Наверх", () => moveLayer(key, "top")], ["Вниз", () => moveLayer(key, "bottom")]]; };
    const acts = {
      // У своего стиля шрифты задаёт редактор.
      // Mi 2026-12-24: написание, шрифт и знак номера выбирают тут же, у самого текста, списком с примерами. Пункт
      // называется по тому, что в списке («надо назвать просто не вид, а шрифт»): «Шрифт», «Нумерация», «Знак».
      ar: [["Шрифт", () => viewMenu("ar", r)], ["Скрыть", () => setFlag("arOn", false)]],
      tr: [["Шрифт", () => viewMenu("tr", r)], ["Скрыть", () => setFlag("trOn", false)]],
      // «Нумерация» (Mi 2026-12-24: «мне нужно, чтобы я мог изменить нумерацию аятов»): как написана подпись суры и аята.
      label: () => [["Нумерация", () => viewMenu("label", r)], ...mv("label"), ["Скрыть", () => setFlag("label", false)]],
      num: [["Знак", () => viewMenu("num", r)], ["Скрыть", () => setFlag("num", false)]],
      rec: () => [["Чтец", () => H.openReciters()], ...mv("rec"), ["Скрыть", () => setFlag("reciter", false)]],
      head: () => [["Изменить", editTitle], ...mv("head"), ["Скрыть", () => setFlag("titleOn", false)]],
      topic: () => [...mv("topic"), ["Скрыть", () => setFlag("topic", false)]],
      // Сноска «кто сказал» (Mi 2026-12-22): что в ней, решает текст поста, здесь её переносят или убирают.
      src: () => [...mv("src"), ["Скрыть", () => setFlag("srcOn", false)]],
      // Логотип в углу или на своём месте из «Настройки → Логотип» стоит там же, где в ролике: переносится только тот, что посередине.
      logo: () => [["Настроить", () => H.openLogo()], ...(el.closest('[data-u="logo"]') ? mv("logo") : []), ["Скрыть", () => setFlag("logoOn", false)]],
      // «Паспорт ролика»: QR-код на страницу источников цитат стоит на своём месте, как логотип в углу.
      // «Когда» (Mi 2026-12-21): QR-код на весь ролик, только в начале или только в конце.
      // «Настроить» — «Редактор QR-кода» (Mi 2026-12-21): размер, место, строки, подпись, шрифты, анимация.
      qr: [["Настроить", () => H.openQrSettings()], ["Когда", () => qrWhenMenu(r)], ["Цитаты", () => H.openTafsir()], ["Скрыть", () => setFlag("qrOn", false)]],
    }[k];
    if (!acts) return;
    const c = mk("div", "callout");
    (typeof acts === "function" ? acts() : acts).forEach(([t, fn]) => { const b = mk("button", "", t); b.type = "button"; b.onclick = () => { closeFloat(); fn(); }; c.append(b); });
    floatAt(c, r.left + r.width / 2, r.top, { align: "center", above: true });
  }
  /**
   * Вид надписи прямо на кадре («Шрифт», «Нумерация», «Знак» в меню по нажатию; Mi 2026-12-24: «это должно быть на рамке выделения. Тапаешь по нужному тексту… нажимаешь
   * вид, выпадает ещё выпадающее меню с разными видами»). Аят: написания с первыми словами этого аята и знак номера (тот же
   * набор, что «Оформление аята» в редакторе и плашка «Текст»). Перевод: шрифты с его первыми словами и «Заглавными».
   * Номер: знаки. Подпись «Сура · аят»: варианты записи («Ан-Наба · 1», «78:1», «Сура 78 · аят 1»…). Выбор виден на кадре сразу, меню остаётся открытым, пока не нажмут мимо: можно перебрать несколько.
   * У своего стиля шрифты задаёт редактор, в меню вход в него.
   */
  function viewMenu(k, r) {
    const m = mk("div", "menu vm"); m.setAttribute("role", "menu");
    const words = (t, n) => String(t || "").split(/\s+/).filter(Boolean).slice(0, n).join(" ");
    const tick = svg(I.check, "tick");
    const fill = () => {
      const l = look(), p = P(), pv = l.pv, smp = A.sample(), top = m.querySelector(".vm-list")?.scrollTop || 0;
      let h = "";
      if (k === "label") {
        // Подпись «Сура · аят»: «как в виде» и девять оформлений с резным узором (Mi 2026-12-24: «не как можно больше
        // комбинаций… разными шрифтами… разделитель резной»), каждое текстом этого же аята своим шрифтом, как встанет в
        // кадре. Запись, выбранная раньше из прежнего списка перестановок, остаётся строкой, пока её не сменят.
        const base = l.page.label || "name", cur = smp.label[p.labelFmt] ? p.labelFmt : "", decor = D.labelDecor.map((d) => d.id);
        const row = (v, own) => {
          const f = A.labelLook(pv.label, v), on = own ? !cur || cur === base : cur === v, em = (f.size || 30) * (f.em || 1), d = decor.includes(v);
          const css = `font-family:'${f.family}';font-weight:${f.weight || 400}${d ? `;font-size:${Math.max(13, Math.round(em / 34 * 16 * 10) / 10)}px;letter-spacing:${((f.fx.sp || 0) / em).toFixed(3)}em` : ""}${f.upper ? ";text-transform:uppercase" : ""}`;
          return `<button type="button" role="menuitemradio" aria-checked="${on}" data-vl="${own ? "" : v}"><span class="l"><b class="vm-s" style="${css}">${A.labelHTML(smp.label[v], "#fff")}</b>${own ? "<small>как в виде</small>" : ""}</span>${on ? tick : ""}</button>`;
        };
        const kept = cur && cur !== base && !decor.includes(cur) ? [cur] : [];
        h += `<div class="cap">Нумерация</div><div class="vm-list vm-lab">${row(base, true)}${[...kept, ...decor.filter((v) => v !== base)].map((v) => row(v)).join("")}</div>`;
      } else if (k !== "num" && l.own) {
        h += `<button type="button" role="menuitem" data-ved><span class="l"><span>Шрифты и размер</span><small>редактор стиля</small></span>${svg(I.right, "gly")}</button>`;
      } else if (k !== "num") {
        const ar = k === "ar", cur = ar ? p.arFont : p.trFont, base = pv[k];
        const caps = !ar && (typeof p.trCaps === "boolean" ? p.trCaps : !!pv.tr.upper);
        const txt = ar ? words(smp.words.join(" "), 2) : words(smp.tr, 3) || "Во имя Аллаха";
        const row = (f, own) => {
          const on = own ? !cur : cur === f.id;
          return `<button type="button" role="menuitemradio" aria-checked="${on}" data-vf="${own ? "" : esc(f.id)}"><span class="l"><b class="vm-s${ar ? " ar" : ""}"${ar ? ' dir="rtl"' : ""} style="font-family:'${f.family}';font-weight:${f.weight || 400}${caps ? ";text-transform:uppercase" : ""}">${esc(txt)}</b><small>${own ? "как в виде" : esc(f.label)}</small></span>${on ? tick : ""}</button>`;
        };
        h += `<div class="cap">${ar ? "Написание аята" : "Шрифт перевода"}</div><div class="vm-list">${row(base, true)}${(ar ? D.arFonts : D.trFonts).filter((f) => f.family !== base.family).map((f) => row(f)).join("")}</div>`;
        if (!ar) h += `<div class="sep"></div><button type="button" role="menuitemcheckbox" aria-checked="${caps}" data-vcaps><span>Заглавными</span>${caps ? tick : ""}</button>`;
      }
      if (k === "ar" || k === "num") {
        const dig = "٧", mkT = (v, name, inner) => `<button type="button" class="ft mk${(v ? p.num && p.numMark === v : !p.num) ? " on" : ""}" data-vmk="${v}" aria-label="${name}">${inner}</button>`;
        h += `<div class="cap">Номер аята</div><div class="vm-marks">`
          + (k === "ar" ? mkT("", "Без номера", `<small>без</small>`) : "")
          + mkT("mushaf", "Мусхаф", `<b>${dig}</b>`)
          + mkT("ring", "Кольцо", `<b style="font-family:'Noto Naskh Arabic'"><span class="anum"><span class="anum-d">${dig}</span></span></b>`)
          + mkT("rosette", "Узор", `<b style="font-family:'Firdaws Ayah Rosette';font-weight:700">${String.fromCodePoint(0xE007)}</b>`) + `</div>`;
      }
      m.innerHTML = h;
      const list = m.querySelector(".vm-list"); if (list) list.scrollTop = top;
    };
    m.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      const p = P(), d = b.dataset, pin = curPin();
      if ("ved" in d) { closeFloat(); pause(); H.openEditor(); return; }
      if ("vl" in d) { if (d.vl) p.labelFmt = d.vl; else delete p.labelFmt; }
      else if ("vf" in d) { if (k === "ar") p.arFont = d.vf; else p.trFont = d.vf; }
      else if ("vcaps" in d) { const v = !(typeof p.trCaps === "boolean" ? p.trCaps : !!look().pv.tr.upper); p.trCaps = v === !!look().pv.tr.upper ? undefined : v; }
      else if ("vmk" in d) { if (d.vmk) { p.numMark = d.vmk; p.num = true; } else p.num = false; chipsPaint(); }
      else return;
      paintText(pin); hlWord(); fill();
      if (S.plate === "text") plateKeep();
    });
    fill();
    // Под текстом, если там есть место, иначе над ним: выбранный текст остаётся на виду.
    const ar = app.getBoundingClientRect();
    app.append(m); const h = m.offsetHeight; m.remove();
    const below = ar.bottom - r.bottom - 16 >= h || ar.bottom - r.bottom >= r.top - ar.top;
    floatAt(m, r.left + r.width / 2, below ? r.bottom + 8 : r.top + 1, { align: "center", above: !below });
    if (!below) m.style.transformOrigin = "var(--ox, 50%) 100%";
  }
  /** Когда виден QR-код: выбранный пункт с галочкой, как меню iOS. */
  const QR_WHEN_NAMES = [["all", "Весь ролик"], ["start", "В начале"], ["end", "В конце"]];
  function qrWhenMenu(r) {
    const c = mk("div", "callout"), now = H.qrWhen();
    QR_WHEN_NAMES.forEach(([v, t]) => {
      const b = mk("button", v === now ? "on" : "", v === now ? `✓ ${t}` : t); b.type = "button";
      b.onclick = () => { closeFloat(); H.setQrWhen(v); };
      c.append(b);
    });
    floatAt(c, r.left + r.width / 2, r.top, { align: "center", above: true });
  }
  function editTitle() {
    ask("Заголовок", "Строка над аятом. Пустая строка вернёт название суры и аяты.", [["Отмена"], ["Готово", (v) => { S.titleText = (v || "").trim(); S.titleOn = true; paintAllText(); chipsPaint(); }]], A.headText());
  }

  // ---------- сцена редактора стиля ----------
  // Mi 2026-12-24: «шрифт, положение, всё должно открываться в редакторе стиля точно так же, как вот в стилях». Кадр
  // редактора — эта же карточка: тот же фон с видом кадра, полосы, подписи и QR-код, тот же счёт мест (frame.js `layout`),
  // тот же аят на том же месте полоски. Редактор кладёт поверх свои рамки слоёв с тем же текстом (fontstudio.js `draw`).
  let sc = null;
  /**
   * `id` — карточка, чей стиль правят, `fontInfo` — шрифт из списка редактора. Места в ответах — доли высоты кадра.
   */
  function scene({ id, fontInfo }) {
    const pin = mk("div", "fs-scene", `<span class="fr">${FRAME}</span>`), fr = pin.firstChild;
    pin.dataset.id = id;
    let lookId = id, now = null, smp = null, Y = null, m = null, labFmt = "", under = false;
    const p = () => P(lookId), Fh = () => FMT[now.fmt].h, inFrame = (fn) => A.framed(now.fmt, fn, now.logo);
    const r4 = (v) => Math.round(v * 1e4) / 1e4;
    /** Строка слоя: её элемент (рамка редактора берёт из него буквы), низ строки и переносится ли она. */
    const lineOf = (k, R) => {
      const el = fr.querySelector(`.txt [data-k="${k}"]`), slot = el && (k === "head" ? el.parentElement : el.closest(".pk-ln"));
      return slot ? { el, y: (slot.getBoundingClientRect().bottom - R.top) / R.height, one: slot.classList.contains("one") } : null;
    };
    // Подписи кадра тоже слои (Mi 2026-12-26: «чтобы любой слой можно было выделить… и настроить»): что у них стоит и куда
    // пишется правка, считает caplayers.js; здесь — где они в кадре.
    const capCtx = () => ({ fontInfo, under, decor: D.labelDecor.find((d) => d.id === labFmt) || null, mark: p().numMark });
    const capEl = (k) => (k === "qr" ? fr.querySelector(".qrl .pk-qr") : fr.querySelector(`.txt [data-k="${k}"]`));
    /** Рамка надписи на экране — по самим буквам, а не по строке во всю ширину. */
    const inkRect = (el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect(); };
    const api = {
      mount(box, before, redraw) { box.insertBefore(pin, before); sc = pin; pin._paint = redraw; },
      unmount() { if (sc === pin) sc = null; pin.remove(); },
      /** Стиль стал своим (выбран в «Мои» или сохранён под новым именем): вид кадра и подписи — своих стилей. */
      useOwn() { lookId = "own"; },
      /**
       * Нарисовать кадр: `style` — стиль, который правят, `ar`, `tr`, `act` — строки и звучащие слова в момент `t` (нет — как на
       * экране сейчас), `logo` — логотип, который двигают. Ответ: где встали строки слоёв и логотип.
       */
      paint(o) {
        now = o;
        const base = A.lookOf(lookId), T = A.tl(), c = A.cur(), i = o.t == null ? c.i : A.itemAt(o.t);
        const l = pin._look = { ...base, pv: pinPreview(o.style, fontInfo), scene: true };
        return inFrame(() => {
          smp = { ...A.sampleFor(T.items[i] || T.items[0], o.ar ?? c.ar, o.tr ?? c.tr, false), longest: T.longest };
          paintTexts([pin], smp);
          paintBg(pin, A.shotNo(o.t ?? S.t, i), pin._bg ? "soft" : null); pin._bg = true;
          fr.querySelectorAll(".w.hl").forEach((w) => w.classList.remove("hl"));
          if (o.act) for (let n = o.act[0]; n <= o.act[1]; n++) fr.querySelector(`.w[data-w="${n}"]`)?.classList.add("hl");
          // Тема без заголовка стоит на его месте и переносится сама; под заголовком она висит на нём.
          fr.querySelector('.txt > [data-u="hd"]')?.classList.toggle("topic", !S.titleOn);
          labFmt = (smp.label[p().labelFmt] ? p().labelFmt : "") || l.page.label || "name";
          under = !!fr.querySelector('.hd2[data-k="topic"]');
          Y = A.measure(l, smp);
          const R = fr.getBoundingClientRect(), lg = fr.querySelector('.txt [data-k="logo"]')?.getBoundingClientRect(), k = FMT[o.fmt].w / R.width;
          return {
            ar: lineOf("ar", R), tr: lineOf("tr", R), head: lineOf("head", R), hl: fr._hl,
            px: { ar: Y.ar, tr: Y.tr }, room: Y.room, own: Y.own, tied: Y.place !== "free", centered: Y.centered, mid: Y.centered ? (Y.top + Y.h / 2) / Fh() + clamp(p().dy || 0, Y.dyMin / Fh(), Y.dyMax / Fh()) : 0,
            logo: lg ? { x: (lg.left - R.left) * k, y: (lg.top - R.top) * k, w: lg.width * k, h: lg.height * k } : null,
          };
        });
      },
      /** Сдвиг блока аята от места вида — тот же, что пальцем на карточке. */
      dy: () => p().dy || 0,
      setDy(v, whole) { p().dy = r4(whole ? v : clamp(v, Y.dyMin / Fh(), Y.dyMax / Fh())); },
      /** Аят («ar») или перевод («tr») ведут отдельно от другого: тот же счёт, что пальцем на карточке. `home` — стиль с парой при
       *  аяте: где стоял бы блок (сдвиг `dy`), если он там же, где тексты сейчас. */
      pairDrag(who) {
        const t = inFrame(() => A.pairDrag(pin._look, smp, who));
        return t && { ...t, to: (d, exact) => inFrame(() => t.to(d, exact)), end: (r) => inFrame(() => t.end(r)), still: () => inFrame(() => t.still()),
          home: (r, style) => inFrame(() => t.home(r, { ...pin._look, pv: pinPreview(style, fontInfo) }, {})) };
      },
      /** Места текста, выбранные на карточке, переходят в стиль: дальше их ведёт редактор. `flip` — главный слой стиля и есть
       *  перевод, а слой перевода — аят; `sid` — другой свой стиль, выбранный в редакторе. */
      takeTr(style, flip, sid) {
        const f = p(), t = style.translation, free = t.place === "free";
        const l = sid ? { own: true, id: lookId, sid } : A.lookOf(lookId), put = A.putOf(l, f);
        const has = typeof f.trUp === "boolean" || typeof f.trGap === "number" || typeof f.trY === "number" || !!put;
        // Сдвиг текста у своих стилей общий (`dy`), карточка прибавит его к месту аята сама.
        if (put) { A.placeStyle(style, { ...put, ar: put.ar - (f.dy || 0) }, flip); A.setPut(l, null); return true; }
        if (free && typeof f.trY === "number") (flip ? style : t).positionY = f.trY;
        if (!free && typeof f.trUp === "boolean") t.place = f.trUp !== !!flip ? "above" : "below";
        if (!free && typeof f.trGap === "number") t.gap = f.trGap;
        delete f.trUp; delete f.trGap; delete f.trY;
        return has;
      },
      /** Свой стиль заменили тем, что в кадре редактора: места с его карточки больше не нужны. */
      dropPut(sid) { A.setPut({ own: true, id: lookId, sid }, null); },
      /** Подпись, перенесённая на карточке, снова стоит, где велит стиль: её двигают в редакторе. */
      home(k) { const at = { ...p().at }; if (at[k]) { delete at[k]; p().at = at; } },
      /** Вид подписи `k`, как она нарисована, правка в стиль и готовый вид на неё (caplayers.js). */
      capSize: CAP_SIZE,
      capMax: (k, px) => inFrame(() => A.capMax(pin._look, smp, k, px)),
      capView: (k, style) => capView(k, style, capCtx()),
      capPut: (k, style, patch) => capPut(k, style, capCtx(), patch),
      capLook: (k, style, full, fontOk) => capLook(k, style, capCtx(), full, fontOk),
      /**
       * Где на сцене слой `k` (label, topic, rec, src, qr), пиксели: рамка без поворота, его матрица и точка, вокруг которой он
       * повёрнут. Рамка редактора ложится на него вместе с наклонами и 3D.
       */
      box(k) {
        const el = capEl(k), R = fr.getBoundingClientRect();
        if (!el) return null;
        if (k === "qr") return { x: parseFloat(getComputedStyle(el).left) || 0, y: parseFloat(getComputedStyle(el).top) || 0, w: el.offsetWidth, h: el.offsetHeight, m: "", o: "" };
        const was = el.style.transform, mt = getComputedStyle(el).transform;
        el.style.transform = "none";
        const r = inkRect(el), b = el.getBoundingClientRect();
        el.style.transform = was;
        return { x: r.left - R.left, y: r.top - R.top, w: r.width, h: r.height, m: mt === "none" ? "" : mt, o: `${(b.left + b.width / 2 - r.left).toFixed(1)}px ${(b.top + b.height / 2 - r.top).toFixed(1)}px` };
      },
      /** Какая подпись под пальцем: строки в маленьком кадре тонкие, поэтому ближайшая не дальше `slack` пикселей. */
      hit(x, y, slack) {
        let best = null;
        for (const k of ["label", "topic", "rec", "src", "qr"]) {
          const el = capEl(k); if (!el) continue;
          const r = k === "qr" ? el.getBoundingClientRect() : inkRect(el), d = Math.max(r.left - x, x - r.right, r.top - y, y - r.bottom, 0);
          if (r.width && d <= slack && (!best || d < best.d)) best = { k, d };
        }
        return best?.k || "";
      },
      /** Подписи сцены переносятся тем же жестом, что на карточке: `k` — какую взяли. */
      grab(e, k) {
        const el = capEl(k);
        if (!el) return false;
        m = { pin, qr: k === "qr" ? el : null, lay: k === "qr" ? null : el.closest("[data-u]"), x: e.clientX, y: e.clientY, mode: "" };
        return true;
      },
      drag(e) {
        const dx = e.clientX - m.x, dy = e.clientY - m.y;
        inFrame(() => {
          if (!m.mode && (m.qr ? Math.hypot(dx, dy) : Math.abs(dy)) > 6) { m.mode = m.qr ? "qr" : "layer"; (m.qr ? qrStart : layerStart)(m); }
          if (m.mode === "layer") layerMove(m, dy); else if (m.mode === "qr") qrMove(m, dx, dy);
        });
      },
      drop() {
        const g1 = m; m = null;
        if (g1?.mode) inFrame(() => (g1.mode === "layer" ? layerEnd : qrEnd)(g1));
        return !!g1?.mode;
      },
    };
    return api;
  }

  // ---------- капсулы «что на кадре» ----------
  const CHIPS = [["arOn", "Арабский"], ["trOn", "Перевод"], ["num", "Номер"], ["label", "Сура · аят"], ["reciter", "Чтец"], ["titleOn", "Заголовок"], ["topic", "Тема"], ["logoOn", "Логотип"], ["srcOn", "Источник"], ["qrOn", "QR-код"]];
  /** «Тема» — где открыты «Аяты по темам», «QR-код» — где открыты «Цитаты», «Источник» — у постов «Контент-завода». */
  const chipList = () => CHIPS.filter(([k]) => (k !== "topic" || H.topicsOn()) && (k !== "qrOn" || H.quotesOn()) && (k !== "srcOn" || H.srcCan()));
  const PER = { num: 1, label: 1, reciter: 1, topic: 1 };
  const flag = (k) => (PER[k] ? P()[k] : S[k]);
  function setFlag(k, v) {
    if (PER[k]) P()[k] = v; else S[k] = v;
    if (PER[k]) { paintText(curPin()); hlWord(); } else paintAllText();
    chipsPaint(); dxPaint();
  }
  /** Капсулы (какие — chipList). */
  // Тот же набор не собирается заново, а новая капсула сразу встаёт включённой или выключенной: иначе зелёные галочки
  // гасли и проявлялись при каждом открытии экрана (Mi 2026-12-20: «моргает панель»).
  let chipSet = "";
  function buildChips() {
    const list = chipList();
    const set = list.map(([k]) => k).join("|");
    if (set === chipSet) return;
    chipSet = set;
    chips.innerHTML = list.map(([k, t]) => { const on = !!flag(k); return `<button type="button" class="cp${on ? " on" : ""}" data-k="${k}" role="switch" aria-checked="${on}"><i></i>${t}</button>`; }).join("");
  }
  chips.addEventListener("click", (e) => {
    const b = e.target.closest(".cp"); if (!b) return;
    const k = b.dataset.k, on = !flag(k);
    setFlag(k, on);
    // Сноска видна, пока звучит разъяснение: включили на аятах — полоска переходит к его началу.
    if (k === "srcOn" && on && !S.playing && A.tl().tail && S.t < A.tl().total) seek(A.tl().total + 0.01);
  });
  function chipsPaint() { chips.querySelectorAll(".cp").forEach((b) => { const on = !!flag(b.dataset.k); b.classList.toggle("on", on); b.setAttribute("aria-checked", on); }); }

  // ---------- слова и стеклянная плашка ----------
  const WORDS = [["text", "Текст"], ["bg", "Фон"], ["color", "Цвет"], ["edges", "Края и зерно"], ["camera", "Камера"], ["trans", "Переход"]];
  function buildWords() {
    words.innerHTML = WORDS.map(([k, t]) => `<button type="button" data-w="${k}" aria-expanded="false"><span>${t}</span></button>`).join("");
    words.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; if (S.plate === b.dataset.w) closePlate(); else openPlate(b.dataset.w); });
  }
  const wordsPaint = () => words.querySelectorAll("button").forEach((b) => { const on = b.dataset.w === S.plate; b.classList.toggle("on", on); b.setAttribute("aria-expanded", on); });
  function openPlate(id, focus) {
    if (S.format === "mp3") return;
    if (sd) sheetCancel();
    // Содержимое плашки готово до начала движения, и телефон с плашкой и словами трогаются в одном кадре, одной кривой.
    H.trace?.(`plate ${id}`);
    S.plate = id; wordsPaint(); plateFill(focus);
    plate.classList.add("in"); app.classList.add("plateopen");
    if (focus) requestAnimationFrame(() => { const el = plBody.querySelector(`[data-a="${focus}"]`); if (el) plBody.scrollTop = el.offsetTop - 4; });
    preview(); hlWord();
  }
  function closePlate() {
    if (sd) sheetCancel();
    if (!S.plate) return;
    // спрятанные капсулы проявляются, когда телефон уже ушёл с их места (примерно треть пути), а не сразу
    if (chips.style.opacity === "0" && !chips.style.transition) {
      chips.style.transition = "transform var(--plate-t) var(--plate-ease), opacity .2s ease .17s";
      clearTimeout(sheetT); sheetT = setTimeout(() => { chips.style.transition = ""; }, 600);
    }
    S.plate = null; wordsPaint(); plate.classList.remove("in"); app.classList.remove("plateopen");
    lift(); preview(); hlWord();
  }
  /**
   * Плашка закрывает низ экрана; телефон уменьшается и остаётся виден целиком, слова и капсулы встают над плашкой.
   * Геометрия открытой плашки: на сколько подняты слова (l), масштаб и сдвиг сцены, путь плашки до полного ухода вниз.
   */
  function sheetGeo() {
    const sh = stage.clientHeight, bh = pins.offsetHeight, off = (sh - bh) / 2, ch = chips.offsetHeight;
    const l = Math.max(0, plate.offsetHeight + 14 - bar.offsetHeight);
    let room = sh - l, hide = false;
    if (room / bh < 0.8) { hide = true; room += ch; }
    const s = clamp(room / bh, 0.3, 1), ty = Math.max(0, (room - bh * s) / 2) - off;
    // капсулы, спрятанные под открытой плашкой, проявляются, только когда телефон уже не заходит на них
    return { l, s, ty, hide, gc: hide ? off / (off + ch) : 1, off, travel: plate.offsetHeight + 40 };
  }
  /** Насколько открыта плашка: g = 1 — открыта, 0 — слова, капсулы и телефон на своих местах. Всё линейно по g,
   *  поэтому в любой промежуточной точке телефон помещается над словами и не заходит на капсулы. */
  function sheetSet(G, g) {
    const up = G.l * g, tf = up > 0.05 ? `translateY(${(-up).toFixed(1)}px)` : "";
    words.style.transform = tf; chips.style.transform = tf;
    const co = G.hide ? clamp((G.gc - g) / (G.gc * 0.35), 0, 1) : 1; // проявляются быстро, как только телефон ушёл с их места
    chips.style.opacity = co < 1 ? co.toFixed(3) : ""; chips.style.pointerEvents = co < 1 ? "none" : "";
    stage.style.transformOrigin = `50% ${G.off.toFixed(1)}px`;
    stage.style.transform = g > 0.0005 ? `translateY(${(G.ty * g).toFixed(1)}px) scale(${(1 + (G.s - 1) * g).toFixed(4)})` : "";
  }
  function lift() { sheetSet(sheetGeo(), S.plate ? 1 : 0); }
  /*
   * Плашку тянут вниз за ручку или за содержимое, когда оно прокручено к началу. Телефон, капсулы и слова идут
   * за пальцем вместе с ней 1:1 (слова прилипли к верху плашки, телефон растёт в освободившееся место).
   * Отпустили: дальше четверти высоты или рывком вниз (> 0,5 px/мс) — закрыть, иначе вернуть
   * (шторка в design-foundations, Sheet во Framework7). Доводка с той скорости, с какой отпустил палец.
   */
  const SHEET_MS = 500, SHEET_EASE = "cubic-bezier(.33, 1, .68, 1)", SHEET_SLOPE = 3; // наклон кривой в начале
  const SHEET_EL = [plate, words, chips, stage, bar];
  let sd = null, sheetT = 0, sheetNoClick = 0;
  function sheetStart(y) {
    if (!S.plate || sd) return false;
    clearTimeout(sheetT);
    // если плашка ещё доезжала, берём её с того места, где она сейчас
    const m = new DOMMatrixReadOnly(getComputedStyle(plate).transform), d0 = Math.max(0, m.m42 || 0);
    sd = { y0: y - d0, d: d0, G: sheetGeo(), pts: [{ y, t: performance.now() }], raf: 0 };
    for (const el of SHEET_EL) { el.style.transition = "none"; el.style.willChange = "transform, opacity"; }
    sheetPaint(sd);
    return true;
  }
  function sheetPaint(m) {
    m.raf = 0;
    const G = m.G, g = G.l > 0 ? clamp((G.l - m.d) / G.l, 0, 1) : clamp(1 - m.d / G.travel, 0, 1);
    plate.style.transform = `translateY(${m.d.toFixed(1)}px)`;
    sheetSet(G, g);
    bar.style.opacity = (1 - g).toFixed(3);
  }
  function sheetMove(y) {
    if (!sd) return;
    sd.d = Math.max(0, y - sd.y0);
    sd.pts.push({ y, t: performance.now() }); if (sd.pts.length > 8) sd.pts.shift();
    if (!sd.raf) { const m = sd; m.raf = requestAnimationFrame(() => { if (sd === m) sheetPaint(m); }); }
  }
  /** Плашку закрыли или сменили, пока её тянули: жест бросаем, дальше обычные переходы. */
  function sheetCancel() {
    if (sd.raf) cancelAnimationFrame(sd.raf);
    sd = null; plate.style.transform = ""; bar.style.opacity = "";
    for (const el of SHEET_EL) { el.style.transition = ""; el.style.willChange = ""; }
  }
  function sheetEnd(tap) {
    const m = sd; if (!m) return;
    sd = null; if (m.raf) cancelAnimationFrame(m.raf);
    sheetPaint(m);
    const now = performance.now(), last = m.pts[m.pts.length - 1], first = m.pts.find((q) => now - q.t < 100) || last;
    const v = last.t - first.t > 8 ? (last.y - first.y) / (last.t - first.t) : 0; // px/мс, плюс — вниз
    const close = tap || v > 0.5 || (m.d > plate.offsetHeight * 0.25 && v > -0.3);
    const dist = close ? Math.max(0, m.G.travel - m.d) : m.d;
    const ms = Math.round(Math.abs(v) > 0.05 ? clamp((SHEET_SLOPE * dist) / Math.abs(v), 240, SHEET_MS) : clamp(SHEET_MS * Math.sqrt(dist / m.G.travel), 240, SHEET_MS));
    const tr = `transform ${ms}ms ${SHEET_EASE}`;
    plate.style.transition = close ? `${tr}, visibility 0s linear ${ms}ms` : `${tr}, visibility 0s`;
    words.style.transition = tr; stage.style.transition = tr;
    chips.style.transition = `${tr}, opacity ${ms}ms ${SHEET_EASE}`; bar.style.transition = `opacity ${ms}ms ${SHEET_EASE}`;
    plate.style.transform = ""; bar.style.opacity = "";
    if (close) closePlate(); else lift();
    sheetT = setTimeout(() => { for (const el of SHEET_EL) { el.style.transition = ""; el.style.willChange = ""; } }, ms + 60);
  }
  // За ручку: мышью и пальцем. Нажатие на ручку без движения закрывает плашку.
  (function grab() {
    const h = $("plGrab"); let id = null, moved = false, y0 = 0;
    h.addEventListener("pointerdown", (e) => { if (!sheetStart(e.clientY)) return; id = e.pointerId; moved = false; y0 = e.clientY; try { h.setPointerCapture(e.pointerId); } catch (_) { /* нет захвата */ } });
    h.addEventListener("pointermove", (e) => { if (e.pointerId !== id) return; if (Math.abs(e.clientY - y0) > 3) moved = true; sheetMove(e.clientY); });
    const up = (e) => { if (e.pointerId !== id) return; id = null; sheetEnd(!moved && e.type === "pointerup"); };
    h.addEventListener("pointerup", up); h.addEventListener("pointercancel", up);
  })();
  // За содержимое, когда оно прокручено к самому началу, и за строку слов над плашкой: палец идёт вниз — тянется
  // плашка, иначе обычная прокрутка (вбок по миниатюрам и словам, вверх по содержимому). Ползунки и поля ввода жест
  // не отдают. Касания, а не pointer-события: прокрутку нужно уметь отменить.
  function pullFrom(el, atTop) {
    let t0 = null, mode = "";
    el.addEventListener("touchstart", (e) => {
      mode = ""; t0 = null;
      if (e.touches.length !== 1 || !S.plate || e.target.closest(".ls-sl-t, input, textarea, select")) return;
      const t = e.touches[0]; t0 = { x: t.clientX, y: t.clientY, top: atTop() };
    }, { passive: true });
    el.addEventListener("touchmove", (e) => {
      if (!t0 || mode === "native") return;
      const t = e.touches[0], dx = t.clientX - t0.x, dy = t.clientY - t0.y;
      if (!mode) {
        const down = t0.top && atTop() && dy > 0 && dy >= Math.abs(dx);
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) { if (down && e.cancelable) e.preventDefault(); return; }
        mode = down && sheetStart(t.clientY) ? "sheet" : "native";
        if (mode === "native") return;
      }
      if (e.cancelable) e.preventDefault();
      sheetMove(t.clientY);
    }, { passive: false });
    const end = () => { if (mode === "sheet") { sheetNoClick = performance.now(); sheetEnd(false); } t0 = null; mode = ""; };
    el.addEventListener("touchend", end, { passive: true }); el.addEventListener("touchcancel", end, { passive: true });
    // после жеста плашкой нажатие под пальцем не срабатывает
    el.addEventListener("click", (e) => { if (performance.now() - sheetNoClick < 400) { e.stopPropagation(); e.preventDefault(); } }, true);
  }
  pullFrom(plBody, () => plBody.scrollTop <= 0);
  pullFrom(words, () => true);
  /** Ползунок под палец из окошка «Вид кадра»: дорожка 44 px, кружок 28 px, прилипание к отметке. */
  function slider(o) {
    const el = mk("div", "ls-sl", `<div class="ls-sl-h"><span>${o.label}</span><b></b></div><div class="ls-sl-t" tabindex="0" role="slider" aria-label="${o.label}" aria-valuemin="${o.min}" aria-valuemax="${o.max}"><div class="ls-sl-r"><div class="ls-sl-f"></div></div>${o.mark != null ? '<i class="ls-sl-m"></i>' : ""}<div class="ls-sl-k"></div></div>`);
    const t = el.querySelector(".ls-sl-t"), f = el.querySelector(".ls-sl-f"), k = el.querySelector(".ls-sl-k"), b = el.querySelector("b"), m = el.querySelector(".ls-sl-m");
    let v = o.value;
    const paint = () => {
      const w = t.clientWidth - 28, x = (v - o.min) / (o.max - o.min);
      k.style.transform = `translateX(${(x * w).toFixed(1)}px)`; f.style.transform = `scaleX(${x.toFixed(4)})`; b.textContent = o.fmt ? o.fmt(v) : `${Math.round(v)} %`;
      if (m) m.style.left = `${14 + ((o.mark - o.min) / (o.max - o.min)) * w}px`;
      t.setAttribute("aria-valuenow", Math.round(v));
    };
    const put = (nv) => { nv = clamp(Math.round(nv), o.min, o.max); if (o.mark != null && Math.abs(nv - o.mark) <= 3) nv = o.mark; if (nv !== v) { v = nv; paint(); o.onInput(v); } };
    const at = (e) => { const r = t.getBoundingClientRect(); put(o.min + clamp((e.clientX - r.left - 14) / (r.width - 28), 0, 1) * (o.max - o.min)); };
    t.addEventListener("pointerdown", (e) => { el.classList.add("drag"); try { t.setPointerCapture(e.pointerId); } catch (_) { /* нет захвата */ } at(e); });
    t.addEventListener("pointermove", (e) => { if (el.classList.contains("drag")) at(e); });
    const up = () => el.classList.remove("drag");
    t.addEventListener("pointerup", up); t.addEventListener("pointercancel", up);
    t.addEventListener("keydown", (e) => { const s = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (s) { e.preventDefault(); e.stopPropagation(); v = clamp(v + s * (o.key || 5), o.min, o.max); paint(); o.onInput(v); } });
    requestAnimationFrame(paint);
    el.addEventListener("repaint", paint); // был спрятан (ширина 0): нарисовать заново, когда показали
    return el;
  }
  const seg = (name, items, val) => `<div class="sg" data-seg="${name}" role="tablist">${items.map(([v, t]) => `<button type="button" role="tab" data-v="${v}" aria-selected="${v === val}" class="${v === val ? "on" : ""}">${t}</button>`).join("")}</div>`;
  /** Миниатюра кадра в плашке «Фон»: фото или обложка видео; у видео без обложки — его первый кадр. */
  function thumbNode(x) {
    const src = x.thumb || x.url, video = !x.thumb && x.type === "video" && !/\.(jpe?g|png|webp)(\?|$)/i.test(src);
    const n = mk(video ? "video" : "img");
    if (video) { n.muted = true; n.preload = "metadata"; n.playsInline = true; } else { n.alt = ""; n.loading = "lazy"; n.draggable = false; }
    // «#t»: iPhone показывает кадр видео без обложки, только если указана секунда.
    n.src = video ? `${src}#t=0.1` : src;
    return n;
  }
  /** «Где на кадре»: каждая включённая подпись — сверху или снизу (подпись суры ещё и у самого аята). */
  const MOTION_T = { auto: "Авто", zoomin: "Приближение", zoomout: "Отдаление", pan: "Панорама", none: "Без движения" };
  // Короткие названия для строк «Менять кадры» и «Если видео короче» (полные — в списках страницы «Кадры и фото»).
  const FIT_T = { ayah: "с каждым аятом", last: "видео целиком", length: "длинные подрезать", equal: "равномерно" };
  /** Как меняются кадры, коротко: «с каждым аятом», «каждые 10 с». */
  const fitWord = () => (S.fit === "every" ? `каждые ${S.every} с` : FIT_T[S.fit] || "");
  const SLOW_T = { blend: "замедлить", flow: "замедлить чётче", off: "повторять" };
  // Кадры со стоков по теме вида: готовая подборка с сервера, общая для всех (один поиск на вид раз в полдня).
  const lookShots = new Map();
  function shotsOfLook(l) {
    const key = `${l.id}|${S.format === "16:9" ? "h" : "v"}`;
    let r = lookShots.get(key);
    if (!r) {
      r = { st: l.own ? "ok" : "load", shots: [], busy: false, full: false };
      lookShots.set(key, r);
      if (!l.own) H.lookShots(l.id).then((shots) => { r.shots = shots || []; r.st = "ok"; }, () => { r.st = "bad"; }).then(() => { if (S.plate === "bg") plateKeep(); });
    }
    return r;
  }
  // «По смыслу аятов» (Mi 2026-12-20): под каждый аят свой кадр по смыслу; эта же подборка уходит в ролик.
  const meaning = { sig: "", st: "load", shots: [] };
  function meaningOf() {
    const sig = H.meaningSig();
    if (meaning.sig !== sig) {
      Object.assign(meaning, { sig, st: "load", shots: [] });
      H.meaningShots().then((shots) => { if (meaning.sig === sig) { meaning.shots = shots; meaning.st = "ok"; } },
        () => { if (meaning.sig === sig) meaning.st = "bad"; }).then(() => { liveNow(); if (S.plate === "bg") plateKeep(); });
    }
    return meaning;
  }
  // Замена отдельных кадров этого ряда: галочка, «Обновить» и дискета (Mi 2026-12-24).
  const swap = mountSwap({ H, meaning, mk, esc, svg, plural, sheet, toast, thumbNode, ready: A.shotsReady, row: () => plBody.querySelector('[data-a="stock"]'), idle: () => fitNote(),
    redraw() { liveNow(); if (S.plate === "bg") plateKeep(); } });
  /** Что будет с кадрами по смыслу в ролике: строка над их рядом. */
  function fitNote() {
    if (S.fit === "ayah") return "Под каждый аят свой кадр";
    if (S.fit !== "every") return "Кадры по смыслу, по порядку аятов";
    const n = A.shotsIn(), all = meaning.shots.length;
    return `По смыслу, каждые ${S.every} с${n && n < all ? `: в ролик войдёт ≈ ${n} из ${all}` : ""}`;
  }
  // Выбрали переключатель «Подбор кадров по смыслу» или тему «Что в кадре» — телефон показывает эти же кадры, как
  // показывает выбранные нажатием (Mi 2026-12-24). Пока ничего не выбирали, у каждого вида своё фото, как было.
  let liveKey = "", liveT = 0;
  function liveNow() {
    const on = H.framesChosen() && !S.picked.length && !!H.cfg().stock, by = on && H.byMeaning(), q = on && !by && H.query();
    // Ищутся кадры новой темы или под другие аяты: пока их нет, на телефоне остаются прежние.
    if (by ? meaning.sig !== H.meaningSig() || meaning.st === "load" : q && ["", "load"].includes(H.topicState().st)) return;
    const list = by ? meaning.shots : q ? H.shots() : [];
    const key = list.length ? `${by ? "a" : "t"}|${list.map((x) => x.url).join("|")}` : "";
    if (key === liveKey) return;
    liveKey = key; A.setLive(key ? { list, byAyah: by } : null);
  }
  /** Подобрать кадры для телефона, когда человек перестал менять аяты и формат: каждый поиск — запрос к стокам. */
  function liveSoon() {
    liveNow();
    clearTimeout(liveT);
    if (!H.framesChosen() || S.picked.length || !H.cfg().stock) return;
    liveT = setTimeout(() => {
      if (document.hidden || drum.isOpen()) return liveSoon();
      if (H.byMeaning()) meaningOf(); else if (H.topicState().st === "") H.loadTopic();
      liveNow();
    }, 700);
  }
  async function moreLookShots(l, r) {
    if (r.busy) return;
    r.busy = true; plateKeep();
    try {
      const got = await H.stockSearch(l.bg.q, Math.min(60, r.shots.length + 24));
      const fresh = got.filter((s) => !r.shots.some((y) => y.url === s.url));
      r.shots.push(...fresh); r.full = !fresh.length || r.shots.length >= 60;
      if (!fresh.length) toast("По теме этого вида больше кадров нет. Выберите другую в «Что в кадре»");
    } catch (err) { toast((err && err.message) || "Не получилось найти кадры"); }
    r.busy = false;
    if (S.plate === "bg") plateKeep();
  }
  /**
   * «Что в кадре» (Mi 2026-12-24: «сделай разные варианты, чтобы уже были прописаны. Горы, небо, звёзды, солнце… Коран,
   * мечети»): готовые темы одним нажатием, своё слово — в поле сверху. Капсулы те же, что в «Камере» и «Переходе».
   */
  function openTopics() {
    const l = look(), groups = H.topics(), q = H.query(), own = !H.byMeaning() && q;
    const same = (a, b) => a.toLowerCase().replace(/ё/g, "е") === b.toLowerCase().replace(/ё/g, "е");
    const chip = (t, label, on) => `<button type="button" class="opt${on ? " on" : ""}" data-topic="${esc(t)}" aria-pressed="${!!on}">${esc(label)}</button>`;
    const ready = groups.some((g) => g.items.some((t) => same(t, q)));
    const sh = sheet("Что в кадре", "", `<form class="tq" action="#"><input type="search" enterkeyhint="search" maxlength="60" autocomplete="off" autocorrect="off" placeholder="Своё слово: водопад" aria-label="Своё слово" value="${ready || !own ? "" : esc(q)}" /><button type="submit">Найти</button></form>`
      + `<div class="opts">${chip("", l.own ? "Природа" : `Как в виде: ${l.bg.title}`, !H.byMeaning() && !q)}</div>`
      + groups.map((g) => `<div class="os-sec">${esc(g.title)}</div><div class="opts">${g.items.map((t) => chip(t, t, own && same(t, q))).join("")}</div>`).join(""));
    const pick = (t) => { sh.close(); H.pickTopic(t); plateKeep(); liveSoon(); };
    sh.body.addEventListener("click", (e) => { const b = e.target.closest("[data-topic]"); if (b) pick(b.dataset.topic); });
    sh.body.querySelector(".tq").addEventListener("submit", (e) => {
      e.preventDefault();
      const f = e.target.querySelector("input"), t = f.value.trim();
      if (t) { f.blur(); pick(t); } else f.focus();
    });
  }
  // Выбранные кадры стоят в начале ряда «Фон» по порядку ролика (Mi 2026-12-20: выбрал 13, а видно было 5).
  // Порядок запоминается, пока плашка открыта: нажатый кадр остаётся под пальцем, только получает или теряет номер.
  // Заново ряд строится при открытии плашки, смене вкладки, темы и переключателя «Подбор кадров по смыслу» и выборе
  // кадров в другом месте (страница «Кадры и фото»).
  const keyOf = (x) => (x.photo ? `p:${x.photo}` : x.url);
  let bgFront = null, bgSeen = "", bgTap = false, keeping = false, bgFor = "";
  function frontOfRow() {
    const sig = S.picked.map(keyOf).join("|"), of = H.meanOn() ? "по смыслу" : H.query();
    if (!keeping || !bgFront || of !== bgFor) { bgFor = of; bgFront = S.picked.slice(); }
    else if (sig !== bgSeen) { if (!bgTap) bgFront = S.picked.slice(); bgTap = false; }
    bgSeen = sig;
    return bgFront;
  }
  function plateFill(focus) {
    const id = S.plate, p = P(), l = look(), pv = l.pv;
    plBody.textContent = "";
    const add = (html) => { const d = mk("div"); d.innerHTML = html; while (d.firstChild) plBody.append(d.firstChild); };
    if (id === "text") {
      const dig = "٧";
      const showRow = `<div class="pr"><span>Аят</span>${seg("show", [["ayah", "Целиком"], ["parts", "Предложения"], ["lines", "Строка"]], S.show)}</div>`;
      const markRow = `<div class="pr"><span>Знак номера</span><div style="display:flex;gap:8px">`
        + `<button type="button" class="ft mk${p.numMark === "mushaf" ? " on" : ""}" data-mk="mushaf" aria-label="Мусхаф"><b>${dig}</b></button>`
        + `<button type="button" class="ft mk${p.numMark === "ring" ? " on" : ""}" data-mk="ring" aria-label="Кольцо"><b style="font-family:'Noto Naskh Arabic'"><span class="anum"><span class="anum-d">${dig}</span></span></b></button>`
        + `<button type="button" class="ft mk${p.numMark === "rosette" ? " on" : ""}" data-mk="rosette" aria-label="Узор"><b style="font-family:'Firdaws Ayah Rosette';font-weight:700">${String.fromCodePoint(0xE007)}</b></button></div></div>`;
      // Подсветку слова даёт только чтец, у которого есть время слов.
      const hlRow = A.hlCan() ? `<div class="pr"><span>Подсветка слова</span><button type="button" class="sw${S.hl ? " on" : ""}" data-sw="hl" role="switch" aria-checked="${S.hl}" aria-label="Подсветка слова"></button></div>` : "";
      if (l.own) {
        // «Мой стиль»: шрифты задаёт редактор стиля. Текст и подписи двигаются пальцем по кадру, как у готовых видов:
        // строк «Положение» и «Где на кадре» в плашке нет (Mi 2026-12-21: «должно настраиваться пальчиком по экрану»).
        add(showRow + markRow + hlRow
          + `<button type="button" class="pr lnk" data-go="editor" style="width:100%"><span>Шрифты и размер</span><span style="display:flex;align-items:center;gap:6px"><small>редактор стиля</small>${chev}</span></button>`);
      } else {
        const arCur = p.arFont, trCur = p.trFont;
        const arTile = (f, own) => `<button type="button" class="ft ar${(own ? !arCur : arCur === f.id) ? " on" : ""}" data-arf="${own ? "" : f.id}"><b style="font-family:'${f.family}';font-weight:${f.weight}">بِسْمِ</b><small>${own ? "как в виде" : esc(f.label)}</small></button>`;
        const trTile = (f, own) => `<button type="button" class="ft${(own ? !trCur : trCur === f.id) ? " on" : ""}" data-trf="${own ? "" : f.id}"><b style="font-family:'${f.family}';font-weight:${f.weight}">Аа</b><small>${own ? "как в виде" : esc(f.label)}</small></button>`;
        add(showRow
          + `<div class="pcol" data-a="arf"><span>Шрифт аята</span><div class="hrow">${arTile(pv.ar, true)}${D.arFonts.filter((f) => f.family !== pv.ar.family).map((f) => arTile(f)).join("")}</div></div>`
          + `<div class="pcol" data-a="trf"><span>Шрифт перевода</span><div class="hrow">${trTile(pv.tr, true)}${D.trFonts.filter((f) => f.family !== pv.tr.family).map((f) => trTile(f)).join("")}`
          + `<button type="button" class="ft more" data-go="trFonts"><b>${chev}</b><small>все шрифты</small></button></div></div>`);
        // Перевод крупнее и заглавными прямо здесь, отдельно от аята (Mi 2026-12-24: «чтобы перевод был крупными буквами»).
        // Как в виде — значит ничего не записано: правка самого вида в редакторе потом видна на карточке.
        const base = pv.tr.size, lim = D.trPx || { min: 28, max: 96 }, caps = typeof p.trCaps === "boolean" ? p.trCaps : !!pv.tr.upper;
        plBody.append(slider({ label: "Размер перевода", min: lim.min, max: lim.max, value: p.trPx || base, mark: base, key: 2, fmt: (v) => (v === base ? `${v} · как в виде` : String(v)),
          onInput: (v) => { p.trPx = v === base ? undefined : v; textSoon(); } }));
        add(`<div class="pr"><span>Перевод заглавными</span><button type="button" class="sw${caps ? " on" : ""}" data-sw="trCaps" role="switch" aria-checked="${caps}" aria-label="Перевод заглавными буквами"></button></div>`
          + markRow + hlRow
          + `<button type="button" class="pr lnk" data-go="editor" style="width:100%"><span>Тонкие настройки</span><span style="display:flex;align-items:center;gap:6px"><small>редактор стиля</small>${chev}</span></button>`);
      }
    } else if (id === "bg") {
      add(`<div class="pr"><div class="sg wide" data-seg="bgSrc" role="tablist">${[["stock", "Со стоков"], ["own", "Свои фото и видео"]].map(([v, t]) => `<button type="button" role="tab" data-v="${v}" class="${v === S.bgSrc ? "on" : ""}">${t}</button>`).join("")}</div></div>`);
      const n = S.picked.length, stock = !!H.cfg().stock;
      const chosen = `Выбрано ${n}: ${H.pool() ? "ролики берут их по очереди" : "кадры идут в этом порядке"}`;
      // Плитка кадра: нажатие берёт его в ролик (номер по порядку) или убирает.
      const tile = (x, item, label) => {
        const i = H.pickedAt(item), b = mk("button", `th${i >= 0 ? " on" : ""}`);
        b.type = "button"; b.setAttribute("aria-label", label); b.setAttribute("aria-pressed", i >= 0);
        b.append(thumbNode(x));
        if (x.type === "video") b.append(mk("em", "", `▶${x.dur > 0 ? ` ${mmss(x.dur)}` : ""}`));
        b.append(mk("u", "", i >= 0 ? String(i + 1) : ""));
        b.onclick = () => { bgTap = true; H.togglePick(item); };
        return b;
      };
      const front = frontOfRow(), inFront = new Set(front.map(keyOf));
      const frontTile = (x) => tile(x, x, x.photo ? (x.type === "video" ? "Моё видео" : "Моё фото") : "Выбранный кадр");
      // Кадры ролика по смыслу аятов.
      const by = H.byMeaning();
      if (S.bgSrc === "stock") {
        if (H.canMean()) add(`<div class="pr"><span>Подбор кадров по смыслу</span><button type="button" class="sw${by ? " on" : ""}" data-sw="meaning" role="switch" aria-checked="${by}" aria-label="Подбор кадров по смыслу аятов"></button></div>`);
        // Включён подбор — кадры по смыслу аятов (не нашлись — подборка по теме вида); выбрана тема — её кадры; иначе
        // подборка по теме вида.
        const m = stock && H.meanOn() ? meaningOf() : null, q = m ? "" : H.query(), mine = !m && (!!q || H.shots().length > 0);
        const byMeaning = !!m && (m.st === "load" || m.shots.length > 0);
        const r = mine || byMeaning ? null : shotsOfLook(l), list = mine ? H.shots() : byMeaning ? m.shots : r.shots;
        if (q && stock && H.topicState().st === "") H.loadTopic();
        const found = H.topicState().st, wait = stock && (byMeaning ? m.st === "load" : mine ? !!q && ["", "load"].includes(found) : r.st === "load");
        const head = n ? chosen
          : !stock ? "Стоки не подключены: возьмите свои фото и видео"
            : byMeaning ? (wait ? "Подбираю кадры по смыслу аятов…" : by ? swap.head() : "Под каждый аят свой кадр")
              : q ? (wait ? `Ищу кадры «${esc(q)}»…` : list.length ? `Кадры «${esc(q)}». Нажмите, чтобы выбрать` : found === "bad" ? "Не получилось найти кадры" : `«${esc(q)}»: ничего не нашлось, выберите другую тему`)
                : wait ? "Подбираю кадры по теме вида…"
                  : mine ? "Нажмите, чтобы выбрать кадры"
                    : list.length ? `Кадры вида: ${esc(l.bg.title)}. Нажмите, чтобы выбрать`
                      : "Нажмите «Что в кадре» и выберите тему";
        add(`<div class="pcol"><span>${head}</span><div class="hrow" data-a="stock"></div></div>`);
        const row = plBody.querySelector('[data-a="stock"]');
        if (stock) { const qb = mk("button", "th add what", `<b>⌕</b>${q ? esc(q) : "Что в кадре"}`); qb.type = "button"; qb.setAttribute("aria-haspopup", "dialog"); qb.onclick = openTopics; row.append(qb); }
        const stockTile = (s) => {
          const b = tile(s, { url: s.url, type: s.type, thumb: s.thumb, dur: s.dur, fps: s.fps }, s.type === "video" ? "Видео со стока" : "Фото со стока");
          // Под кадром по смыслу — номер аята и слова, по которым он найден.
          if (byMeaning && s.ayah) {
            const e = b.querySelector("em") || b.insertBefore(mk("em"), b.querySelector("u"));
            e.textContent = `${s.type === "video" ? "▶ " : ""}${s.ayah.split(":")[1]} · ${s.q || ""}`;
            b.setAttribute("aria-label", `Аят ${s.ayah}: ${s.q || ""}`);
          }
          return b;
        };
        // Подбор включён: каждый кадр стоит под своим аятом, его можно заменить, а не выбрать.
        if (by && byMeaning && !wait) row.append(...swap.tiles());
        else {
          swap.clear();
          // Сначала все выбранные кадры, и со стоков, и свои, по порядку ролика; кадр из нынешней выдачи — с её подписью.
          front.forEach((x) => { const s = !x.photo && list.find((y) => y.url === x.url); row.append(s ? stockTile(s) : frontTile(x)); });
          list.filter((s) => !inFront.has(s.url)).forEach((s) => row.append(stockTile(s)));
        }
        // Кадры ищутся: их места видны сразу, плашка не прыгает, когда они придут.
        if (wait) for (let i = 0; i < 6; i++) row.append(mk("span", "th sk"));
        const busy = r ? r.busy : found === "more", again = q && found === "bad";
        if (stock && !byMeaning && (again || (list.length && list.length < 60 && !(r ? r.full : H.topicState().full)))) {
          const more = mk("button", "th add", `<b>↻</b>${busy ? "Ищу…" : again ? "Ещё раз" : "Ещё кадры"}`); more.type = "button";
          more.onclick = () => (r ? moreLookShots(l, r) : H.loadTopic(!again)); row.append(more);
        }
      } else {
        add(`<div class="pcol"><span>${n ? chosen : "Свои фото и видео. Нажмите, чтобы взять в ролик"}</span><div class="hrow" data-a="own"><button type="button" class="th add" data-own><b>＋</b>Добавить</button></div></div>`);
        const row = plBody.querySelector('[data-a="own"]');
        front.forEach((x) => row.append(frontTile(x)));
        H.photos().forEach((m) => {
          // Файл ещё загружается: видно, сколько осталось, выбрать пока нельзя.
          if (!m.id || (m.pct != null && m.pct < 1)) { const w = mk("span", "th wait"); w.append(thumbNode(m), mk("em", "", `${Math.round((m.pct || 0) * 100)} %`)); row.append(w); return; }
          const it = H.photoItem(m);
          if (!inFront.has(keyOf(it))) row.append(tile(m, it, m.type === "video" ? "Моё видео" : "Моё фото"));
        });
      }
      plBody.append(slider({ label: "Затемнение фона", min: 0, max: 80, value: p.dim, onInput: (v) => { p.dim = v; curPin().querySelector(".pk-pdim").style.background = `rgba(0,0,0,${v / 100})`; } }));
      add(`<button type="button" class="pr lnk" data-go="shots" style="width:100%"><span>Смена кадров</span><span style="display:flex;align-items:center;gap:6px"><small>${fitWord()}</small>${chev}</span></button>`
        + `<button type="button" class="pr lnk" data-go="frames" style="width:100%"><span>Все кадры и фото</span>${chev}</button>`);
    } else if (id === "color") {
      add(`<div class="pr"><div class="sg wide" data-seg="look" role="tablist">${Object.entries(BG_LOOKS).map(([k, b]) => `<button type="button" role="tab" data-v="${k}" aria-selected="${p.bgLook === k}" class="${p.bgLook === k ? "on" : ""}">${b.name}</button>`).join("")}</div></div>`);
      if (BG_LOOKS[p.bgLook].grade !== "none") plBody.append(slider({ label: "Сила цвета", min: 0, max: 200, value: p.gradeAmt, mark: 100, onInput: (v) => { p.gradeAmt = v; paintBg(curPin(), nowShot()); ambientSoon(); } }));
    } else if (id === "edges") {
      plBody.append(slider({ label: "Виньетка", min: 0, max: 100, value: p.vignette, onInput: (v) => { p.vignette = v; paintFx(curPin()); } }));
      add(`<div class="pr"><span>Зерно</span><button type="button" class="sw${p.grain ? " on" : ""}" data-sw="grain" role="switch" aria-checked="${p.grain}" aria-label="Зерно"></button></div>`);
    } else if (id === "camera") {
      add(`<div class="opts">${D.motions.map((m) => `<button type="button" class="opt${p.motion === m.id ? " on" : ""}" data-motion="${m.id}">${MOTION_T[m.id] || esc(m.title)}</button>`).join("")}</div>`);
    } else if (id === "trans") {
      add(`<div class="opts">${D.transitions.map((m) => `<button type="button" class="opt${p.transition === m.id ? " on" : ""}" data-tr="${m.id}">${esc(m.title)}</button>`).join("")}</div>`);
    }
    lift();
  }
  plBody.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b || swap.click(b)) return;
    const p = P(), d = b.dataset, pin = curPin();
    const sg = b.parentElement.dataset.seg;
    if (sg === "show") { S.show = d.v; refreshTL(false); plateFill(); }
    else if (sg === "bgSrc") { S.bgSrc = d.v; plateFill(); }
    else if (d.arf != null) { p.arFont = d.arf; paintText(pin); hlWord(); plateKeep(); }
    else if (d.trf != null) { p.trFont = d.trf; paintText(pin); hlWord(); plateKeep(); }
    else if (d.mk) { p.numMark = d.mk; p.num = true; paintText(pin); hlWord(); chipsPaint(); plateKeep(); }
    else if (d.sw === "trCaps") { const v = !(typeof p.trCaps === "boolean" ? p.trCaps : !!look().pv.tr.upper); p.trCaps = v === !!look().pv.tr.upper ? undefined : v; paintText(pin); hlWord(); plateKeep(); }
    else if (d.sw === "hl") { S.hl = !S.hl; hlWord(); plateKeep(); }
    else if (d.sw === "meaning") { H.setMeaning(!H.byMeaning()); plateKeep(); liveSoon(); }
    else if (d.sw === "grain") { p.grain = !p.grain; paintFx(pin); plateKeep(); }
    else if (sg === "look") { const L = BG_LOOKS[d.v]; Object.assign(p, { bgLook: d.v, gradeAmt: L.amt, vignette: L.vig, grain: L.grain }); paintBg(pin, nowShot()); ambientSoon(); plateFill(); }
    else if (d.motion) { p.motion = d.motion; plateFill(); preview(); }
    else if (d.tr) { p.transition = d.tr; plateFill(); preview(); }
    else if (d.own != null) H.addPhotos();
    else if (d.go === "shots") { pause(); H.openShots(); }
    else if (d.go && PAGES[d.go]) { pause(); PAGES[d.go](); }
  });
  // Ползунок размера ведут пальцем: текст кадра перерисовывается не чаще раза за кадр экрана.
  let textRaf = 0;
  const textSoon = () => { textRaf ||= requestAnimationFrame(() => { textRaf = 0; paintText(curPin()); hlWord(); }); };
  /** Перерисовать плашку, не сбивая прокрутку списков в ней. */
  function plateKeep() {
    const top = plBody.scrollTop, rows = Array.from(plBody.querySelectorAll(".hrow")).map((r) => r.scrollLeft);
    keeping = true; try { plateFill(); } finally { keeping = false; }
    plBody.scrollTop = top; plBody.querySelectorAll(".hrow").forEach((r, i) => { r.scrollLeft = rows[i] || 0; });
  }
  /** Пока открыта «Камера», кадр движется; пока открыт «Переход», кадры сменяются: видно, что выбрано. */
  let prevT = 0, prevI = 0;
  function preview() {
    clearInterval(prevT); prevT = 0;
    const pin = curPin(); if (!pin) return;
    if (S.playing) return;
    stopMove(pin);
    if (S.plate === "camera") moveShot(pin, 0, 3600, true);
    else if (S.plate === "trans") { prevI = nowShot(); cookNext(prevI + 1); prevT = setInterval(() => { if (S.playing || S.plate !== "trans") return; prevI++; paintBg(curPin(), prevI, P().transition); cookNext(prevI + 1); }, 1900); }
    else paintBg(pin, nowShot());
  }

  // ---------- низ: сводка, «Ещё», «Сделать» ----------
  const ayahCount = () => S.rows.reduce((n, r) => n + (r.to - r.from + 1), 0);
  /** Длина ролика, как её показывает сводка: полоска времени и хвост тафсира. */
  const reelSec = () => A.tl().total + H.tailSec();
  let building = ""; // пока ролик собирается, вместо сводки идёт ход сборки
  function sumPaint() {
    const n = ayahCount();
    const lead = H.sumLead && H.sumLead();
    $("sum").textContent = building || `${lead ? `${lead} · ` : ""}${n} ${plural(n, "аят", "аята", "аятов")} · ≈ ${mmss(A.tl().total + H.tailSec())} · ${S.format === "mp3" ? "MP3" : S.format}`;
    // Длиннее, чем можно (Mi 2026-12-20: ролик до 3 минут, кроме админов): сводка красная, «Сделать» скажет, сколько убрать.
    $("sum").classList.toggle("over", !building && !!D.maxSec && reelSec() > D.maxSec);
    $("make").querySelector("span").textContent = building ? "Собираю…" : (H.makeLabel && H.makeLabel()) || (S.format === "mp3" ? "Сделать MP3" : "Сделать");
  }
  $("sum").onclick = () => {
    if (building) { H.openBuild(); return; }
    const l = look(), kv = (k, v) => `<div class="kv"><span>${k}</span><span>${esc(v)}</span></div>`;
    // Длина по частям и кадры — тот же блок «Данные ролика», что считает страница (Mi 2026-12-15).
    const data = H.reelData();
    sheet("Данные ролика", "", `<div class="os-grp" style="margin-top:8px">${kv("Аяты", A.selLabel())}${kv("Чтец", A.recOf().title)}${kv("Формат", S.format === "mp3" ? "MP3, только звук" : `${S.format}, ${FMT[S.format].sub}`)}${S.format === "mp3" ? "" : kv("Вид", l.own ? H.ownName() || l.title : l.title)}</div>`
      + (data ? `<div class="qdata" style="margin:12px 0 0">${data}</div>` : "")
      + (A.tl().real ? "" : `<div class="os-note">Длина посчитана заранее и уточнится по записи чтеца.</div>`), true);
  };
  const cyc = (list, cur) => { const ids = (list || []).map((x) => x.id), i = ids.indexOf(cur); return ids.length ? ids[(i + 1) % ids.length] : cur; };
  function openMore() {
    const sw = (k, on) => `<button type="button" class="sw${on ? " on" : ""}" data-sw="${k}" role="switch" aria-checked="${!!on}"></button>`;
    const extras = !!H.cfg().extras, owner = !!H.stopFade, by = H.byMeaning();
    const body = () => `<div class="os-sec">Звук</div><div class="os-grp">`
      + `<div class="li${A.auzuOk() ? "" : " dimmed"}"><span class="nm">Начать с аузу</span>${sw("istiadha", S.istiadha && A.auzuOk())}</div>`
      + `<div class="li${A.basmalaOk() ? "" : " dimmed"}"><span class="nm">Начать с басмалы</span>${sw("basmala", S.basmala && A.basmalaOk())}</div>`
      // Перевод голосом и тафсир — у админов и у тех, кому их открыли (как раньше в шаге «Аяты и чтец»).
      + (extras ? `<button type="button" class="li" data-go="voice"><span class="nm">Перевод голосом</span><span class="val">${esc(H.voiceLabel())}</span>${chev}</button>`
        + `<button type="button" class="li" data-go="tafsir"><span class="nm">Тафсир</span><span class="val">${esc(H.tafsirLabel())}</span>${chev}</button>` : "")
      // «Затихание на стыках» (Mi 2026-12-20): у всех, включено по умолчанию.
      + (owner ? `<div class="li"><span class="nm">Затихание на стыках</span>${sw("stopFade", H.stopFade().on)}</div>` : "") + `</div>`
      + (owner ? `<div class="os-grp sf-box"${H.stopFade().on ? "" : " hidden"}></div><div class="os-note sf-note"${H.stopFade().on ? "" : " hidden"}>Где чтец остановился, конец аята затихает, а не обрывается на эхе, а после паузы начало входит плавно. Сила — насколько тише на самом краю, затухание в начале и в конце — за сколько секунд (каждое не больше половины аята). Слышно на полоске под телефоном и в ролике.</div>` : "")
      + `<div class="os-sec">Кадры</div><div class="os-grp">`
      + `<button type="button" class="li" data-cyc="fit"><span class="nm">Менять кадры</span><span class="val">${fitWord()}</span></button>`
      + `<div class="li${by ? " dimmed" : ""}"><span class="nm">Перемешать</span>${sw("shuffle", S.shuffle && !by)}</div>`
      + `<button type="button" class="li" data-cyc="slow"><span class="nm">Если видео короче</span><span class="val">${SLOW_T[S.slow] || ""}</span></button>`
      + `<button type="button" class="li" data-go="frames"><span class="nm">Все кадры и фото</span>${chev}</button></div>`
      + `<div class="os-sec">Ещё</div><div class="os-grp">`
      + `<div class="li"><span class="nm">Обучающий режим</span>${sw("learn", S.learn)}</div>`
      + `<button type="button" class="li" data-go="editor"><span class="nm">Тонкие настройки</span>${chev}</button>`
      + `<button type="button" class="li" data-go="logo"><span class="nm">Логотип</span><span class="val">${esc(H.logoLabel())}</span>${chev}</button>`
      + `<label class="li"><span class="nm" style="flex:none">Название</span><input type="text" maxlength="60" placeholder="Коран ${esc(A.selLabel())}" value="${esc(S.name)}" aria-label="Название проекта" /></label></div>`
      + `<div class="os-note">Обучающий режим: словосочетание подсвечивается, под ним его перевод.</div>`;
    const sh = sheet("Ещё", "", body(), true);
    const sfBox = sh.body.querySelector(".sf-box");
    if (sfBox) {
      const f = H.stopFade();
      const fadeSet = (v) => { H.setStopFade(v); warmSoon(); };
      sfBox.append(
        slider({ label: "Сила затихания", min: 6, max: 60, key: 3, value: f.db, fmt: (v) => (v >= 60 ? "до тишины" : `тише на ${Math.round(v)} дБ`), onInput: (v) => fadeSet({ db: Math.round(v) }) }),
        slider({ label: "Затухание в начале", min: 0, max: 20, key: 1, value: Math.round(f.inSec * 10), fmt: (v) => (v ? `${(v / 10).toFixed(1).replace(".", ",")} с · ${v <= 3 ? "резко" : v >= 12 ? "медленно" : "плавно"}` : "нет"), onInput: (v) => fadeSet({ inSec: v / 10 }) }),
        slider({ label: "Затухание в конце", min: 1, max: 20, key: 1, value: Math.round(f.sec * 10), fmt: (v) => `${(v / 10).toFixed(1).replace(".", ",")} с · ${v <= 3 ? "резко" : v >= 12 ? "медленно" : "плавно"}`, onInput: (v) => fadeSet({ sec: v / 10 }) }));
    }
    sh.body.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      const d = b.dataset;
      if (d.sw === "stopFade") {
        const on = !H.stopFade().on; H.setStopFade({ on }); warmSoon();
        b.classList.toggle("on", on); b.setAttribute("aria-checked", on);
        sh.body.querySelectorAll(".sf-box, .sf-note").forEach((n) => { n.hidden = !on; });
        if (on) sfBox?.querySelectorAll(".ls-sl").forEach((n) => n.dispatchEvent(new Event("repaint")));
      } else if (d.sw) { S[d.sw] = !S[d.sw]; if (d.sw === "istiadha" || d.sw === "basmala") { refreshTL(false); dxPaint(); } b.classList.toggle("on", !!S[d.sw]); b.setAttribute("aria-checked", !!S[d.sw]); }
      else if (d.cyc === "fit") { S.fit = cyc(H.cfg().fits, S.fit); b.querySelector(".val").textContent = fitWord(); if (S.plate === "bg") plateFill(); }
      else if (d.cyc === "slow") { S.slow = cyc(H.cfg().slowmos, S.slow); b.querySelector(".val").textContent = SLOW_T[S.slow] || ""; }
      else if (d.go) { sh.close(); pause(); PAGES[d.go](); }
    });
    sh.body.addEventListener("input", (e) => { if (e.target.tagName === "INPUT") S.name = e.target.value; });
  }
  $("moreBtn").onclick = openMore;

  // ---------- «Ролик»: проверка перед сборкой (Mi 2026-12-21) ----------
  // Mi: «нажал на кнопку… и оно сразу начало собирать. Нужно перед тем, как собирать, показать вот это окно… с настройками
  // со всеми. И дать возможность человеку исправить. Вот я не хочу тафсир». «Сделать» открывает шторку: сверху «Данные
  // ролика» (то же окно, что на странице «Ролик»: длина по частям и кадры), под ними всё, что войдёт в ролик, строками iOS
  // с переключателями и входами, внизу «Собрать ролик» с длиной. Каждое переключение сразу пересчитывает длину.
  function openCheck() {
    const mp3 = S.format === "mp3", extras = !!H.cfg().extras;
    const sw = (k, on, dim) => `<button type="button" class="sw${on ? " on" : ""}" data-sw="${k}" role="switch" aria-checked="${!!on}"${dim ? " disabled" : ""}></button>`;
    const row = (go, nm, val) => `<button type="button" class="li" data-go="${go}"><span class="nm">${nm}</span><span class="val ck-v">${esc(val)}</span>${chev}</button>`;
    const swRow = (k, nm, on, dim, sub) => `<div class="li${dim ? " dimmed" : ""}"><span class="nm">${nm}${sub != null ? `<small class="ck-sub" data-sub="${k}">${esc(sub)}</small>` : ""}</span>${sw(k, on && !dim, dim)}</div>`;
    const l = look(), picked = (H.picked() || []).length, by = H.byMeaning();
    const tfOn = H.tafsirLabel() !== "выкл";
    const body = `<div class="qdata ck-data"></div>`
      + `<div class="os-sec">Что в ролике</div><div class="os-grp">`
      + row("ayahs", "Аяты", A.selLabel()) + row("reciter", "Чтец", A.recOf().title)
      + `<div class="li"><span class="nm">Формат</span><span class="val ck-v">${mp3 ? "MP3, только звук" : `${esc(S.format)} · ${esc(FMT[S.format].sub)}`}</span></div>`
      + (mp3 ? "" : `<div class="li"><span class="nm">Вид</span><span class="val ck-v">${esc(l.own ? H.ownName() || l.title : l.title)}</span></div>`) + `</div>`
      + `<div class="os-sec">Звук</div><div class="os-grp">`
      + swRow("istiadha", "Начать с аузу", S.istiadha, !A.auzuOk())
      + swRow("basmala", "Начать с басмалы", S.basmala, !A.basmalaOk())
      // Перевод голосом и тафсир — у тех, кому они открыты (как в «Ещё»).
      + (extras ? row("voice", "Перевод голосом", H.voiceLabel())
        + swRow("tafsir", "Тафсир после аятов", tfOn, false, tfOn ? H.tafsirLabel() : "")
        + `<button type="button" class="li" data-go="tafsir"${tfOn ? "" : " hidden"}><span class="nm">Какой тафсир и текст</span>${chev}</button>`
        // Mi 2026-12-23: ударения и интонация диктора — перед сборкой, рядом с тафсиром.
        + `<button type="button" class="li" data-go="say"${H.sayLabel() ? "" : " hidden"}><span class="nm">Текст для диктора</span><span class="val ck-v">${esc(H.sayLabel())}</span>${chev}</button>` : "") + `</div>`
      + (mp3 ? "" : `<div class="os-sec">На экране</div><div class="os-grp">`
        + chipList().map(([k, t]) => swRow(`f:${k}`, t, !!flag(k))).join("") + `</div>`
        + `<div class="os-sec">Кадры</div><div class="os-grp">`
        + row("frames", "Кадры и фото", picked ? `выбрано ${picked}` : H.framesWord())
        + `<button type="button" class="li" data-cyc="fit"><span class="nm">Менять кадры</span><span class="val ck-v">${fitWord()}</span></button></div>`);
    const sh = sheet("Ролик", "Проверьте перед сборкой", body);
    const foot = mk("div", "ck-foot", `<button type="button" class="make ck-go"><span></span></button>`);
    sh.root.querySelector(".os-box").append(foot);
    const goBtn = foot.querySelector(".ck-go"), data = sh.body.querySelector(".ck-data");
    /** Длина и «Данные ролика» после каждого переключения: тафсир выключили — его строки нет, общая длина меньше. */
    function refresh() {
      data.innerHTML = H.reelData();
      const sec = reelSec(), over = !!D.maxSec && sec > D.maxSec;
      goBtn.querySelector("span").textContent = `${mp3 ? "Собрать MP3" : "Собрать ролик"} · ${A.tl().real ? "" : "≈ "}${mmss(sec)}`;
      goBtn.classList.toggle("over", over);
      const sub = sh.body.querySelector('[data-sub="tafsir"]');
      if (sub) sub.textContent = H.tafsirLabel() !== "выкл" ? H.tafsirLabel() : "";
      const say = sh.body.querySelector('[data-go="say"]');
      if (say) { say.hidden = !H.sayLabel(); say.querySelector(".val").textContent = H.sayLabel(); }
    }
    refresh();
    sh.body.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b || b.disabled) return;
      const d = b.dataset;
      if (d.sw) {
        const set = (on) => { b.classList.toggle("on", on); b.setAttribute("aria-checked", on); };
        if (d.sw.startsWith("f:")) { const k = d.sw.slice(2), on = !flag(k); setFlag(k, on); set(on); }
        else if (d.sw === "tafsir") {
          const on = !b.classList.contains("on"); set(on);
          const more = sh.body.querySelector('[data-go="tafsir"]'); if (more) more.hidden = !on;
          // Включили — текст тафсира грузится, длина уточняется, когда он придёт.
          H.setTafsir(on).then(() => { refreshTL(false); refresh(); }); dxPaint();
        } else { S[d.sw] = !S[d.sw]; set(!!S[d.sw]); refreshTL(false); dxPaint(); }
        refresh();
      } else if (d.cyc === "fit") { S.fit = cyc(H.cfg().fits, S.fit); b.querySelector(".val").textContent = fitWord(); refresh(); }
      else if (d.go) {
        sh.close(); pause();
        if (d.go === "ayahs") drum.show();
        else if (d.go === "reciter") H.openReciters();
        else PAGES[d.go]();
      }
    });
    goBtn.onclick = () => { sh.close(); H.go(); };
  }
  // «Сделать»: сначала шторка «Ролик» с проверкой, собирает её кнопка (запуск и ход сборки ведёт страница, как раньше).
  // Во время сборки кнопка открывает ход сборки с «Отменить сборку». «Контент-завод» ведёт свою кнопку, как раньше.
  $("make").onclick = () => { pause(); if (building) H.openBuild(); else if (H.factory()) H.go(); else if (!H.reciterMissing()) openCheck(); };

  // ---------- отсвет кадра за экраном ----------
  // Размытие считается здесь, на картинке 24 × 42, а не фильтром CSS: фильтр `blur(34px)` на весь экран видеокарта слабого
  // телефона пересчитывала на каждом кадре, пока отсвет проявлялся, то есть 0,7 с после каждого свайпа (Mi 2026-12-23).
  const ambs = Array.from(app.querySelectorAll(".amb canvas")); let ambT = 0, ambCtx = null, ambSize = null;
  const AMB = { w: 24, h: 42, blur: 34, saturate: 1.25 };
  function ambient() {
    const pin = curPin(); if (!pin) return;
    const src = pin.querySelector(".shot.on canvas"); if (!src.width || !(ambSize?.w > 0 && ambSize.h > 0)) return;
    const key = `${src._key}|${ambSize.w}x${ambSize.h}`;
    if (key === ambient.key) return;
    ambient.key = key;
    const next = ambs[0].classList.contains("on") ? ambs[1] : ambs[0], prev = next === ambs[0] ? ambs[1] : ambs[0];
    const { w, h } = AMB;
    if (!ambCtx) { ambCtx = document.createElement("canvas").getContext("2d", { willReadFrequently: true }); ambCtx.canvas.width = w; ambCtx.canvas.height = h; }
    ambCtx.clearRect(0, 0, w, h); ambCtx.drawImage(src, 0, 0, w, h);
    const im = ambCtx.getImageData(0, 0, w, h);
    softGlow(im, (AMB.blur * w) / ambSize.w, (AMB.blur * h) / ambSize.h, AMB.saturate);
    if (next.width !== w) { next.width = w; next.height = h; }
    next.getContext("2d").putImageData(im, 0, 0);
    next.classList.add("on"); prev.classList.remove("on");
  }
  const ambientSoon = () => { clearTimeout(ambT); ambT = setTimeout(ambient, 250); };

  // ---------- шрифты вида («i») ----------
  function openFonts() {
    const l = look();
    // У «Моего стиля» шрифты задаёт редактор: «i» ведёт в него.
    if (l.own) { pause(); H.openEditor(); return; }
    const smp = A.sample(), pv = l.pv;
    const wordsOf = (t, n) => String(t || "").split(/\s+/).filter(Boolean).slice(0, n).join(" ");
    const sampleOf = (f) => {
      const v = pv[f.layer] || {};
      if (f.layer === "ar") return `<div class="pf-smp pf-ar" dir="rtl" style="font-family:'${v.family}';font-weight:${v.weight || 400}">${esc(wordsOf(smp.words.join(" "), 4))}</div>`;
      if (f.layer === "rec" && v.lang === "ar") return `<div class="pf-smp" dir="rtl" style="font-family:'${v.family}';font-weight:${v.weight}">${esc(smp.rec.ar)}</div>`;
      const t = f.layer === "title" ? smp.topic || "Облегчение после тягости" : f.layer === "rec" ? smp.rec.ru : f.layer === "label" ? smp.label[l.page.label] || smp.label.name : wordsOf(smp.tr, 4) || "Во имя Аллаха";
      return `<div class="pf-smp" style="font-family:'${v.family}';font-weight:${v.weight};${v.upper ? "text-transform:uppercase;letter-spacing:.06em;" : ""}">${esc(t)}</div>`;
    };
    // «Шрифт темы» — только там, где тема есть («Аяты по темам» открыты).
    sheet("Шрифты", l.title, (l.fonts || []).filter((f) => f.layer !== "title" || H.topicsOn()).map((f) => `<div class="os-sec">${esc(f.role)} · ${esc(f.use)}</div><div class="os-grp pf-grp">${sampleOf(f)}<div class="pf-name">${esc(f.name)}</div><div class="pf-about">${esc(f.about)}</div></div>`).join("")
      + `<div class="os-note">Сменить шрифт аята и перевода можно под телефоном: «Текст».</div>`, true);
  }

  // ---------- верх: строка «сура, аяты, чтец» и тёмный режим с колёсами ----------
  // Перевод голосом и тафсир (Mi 2026-12-24: «чтобы пользователь видел сразу, включён ли у него тафсир… без необходимости
  // входить внутрь… и чтобы он мог его включить и выключить»): галочка с названием включает, стрелка открывает настройки.
  const dxOn = (k, t) => `<div class="dx-on"><button type="button" class="ck" data-ck="${k}" role="checkbox"><i></i>${t}</button><button type="button" class="dx-go" data-go="${k}" aria-label="${t}: настройки">${chev}</button></div>`;
  const dx = mk("div", "dx dx-scroll", `<div class="dx-row"><button type="button" class="dx-play" aria-label="Послушать чтеца">${svg(I.playO, "")}</button><button type="button" class="dx-rec"><span></span>${chev}</button><button type="button" class="dx-th" aria-label="Аяты по темам">${svg(I.book)}</button></div>`
    + `<div class="dx-row"><span class="dx-l">Начать с</span><div class="grow"><button type="button" class="ck" data-ck="istiadha" role="checkbox"><i></i>аузу</button><button type="button" class="ck" data-ck="basmala" role="checkbox"><i></i>басмалы</button></div></div>`
    + `<div class="dx-two">${dxOn("voice", "Перевод голосом")}${dxOn("tafsir", "Тафсир")}</div>`);
  // Строка наверху должна входить в экран. Порядок: обычный размер; чуть мельче (как заголовки iOS, не мельче 13 px);
  // длинное имя чтеца с многоточием, если ему остаётся хотя бы 76 px (около восьми букв); без имени чтеца (сура и аяты
  // важнее, чтец виден по нажатию); и только в самом крайнем случае многоточие у суры.
  // Меряем настоящую ширину строки без ограничений (.meas) с запасом 1.5 px. Обрезка включается классом лишь там, где она
  // нужна: если оставить её всегда, доли пикселя дают многоточие и у надписи, которая входит целиком.
  function hdrFit() {
    const h = $("hdr"), s = $("hs"), top = h.parentElement;
    h.setAttribute("aria-label", `${A.selLabel()}, чтец ${A.recOf().title}. Открыть аяты и чтеца`);
    const cs = getComputedStyle(top), room = top.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 1.5;
    const set = (tight, k) => { h.classList.toggle("tight", tight); if (k < 1) h.style.setProperty("--hk", k); else h.style.removeProperty("--hk"); };
    const fits = (tight) => [1, 0.94, 0.88].some((k) => { set(tight, k); return h.offsetWidth <= room; });
    h.classList.add("meas"); h.classList.remove("cut", "clip");
    let mode = "";
    if (!fits(false)) {
      if (room - (h.offsetWidth - s.offsetWidth) >= 76) mode = "cut";
      else if (!fits(true)) mode = "clip";
    }
    h.classList.remove("meas");
    if (mode) h.classList.add(mode);
  }
  function dxPaint() {
    const rec = A.recOf();
    dx.querySelector(".dx-rec span").textContent = rec.title;
    // Свою запись и своего чтеца зовут как назвал человек: их имя не сокращаем до последнего слова.
    $("hs").textContent = rec.lost || /^own\./.test(rec.id) ? rec.title : A.shortName(rec.title);
    $("hs").classList.toggle("lost", Boolean(rec.lost));
    hdrFit();
    dx.querySelector(".dx-th").style.display = H.topicsOn() ? "" : "none";
    dx.querySelector(".dx-two").style.display = H.cfg().extras ? "" : "none";
    dx.querySelectorAll(".ck").forEach((b) => {
      const k = b.dataset.ck, ok = k === "istiadha" ? A.auzuOk() : k === "basmala" ? A.basmalaOk() : true;
      const on = k === "voice" ? H.voiceOn() : k === "tafsir" ? H.tafsirOn() : !!S[k] && ok;
      b.classList.toggle("on", on); b.classList.toggle("off", !ok); b.setAttribute("aria-checked", on);
    });
  }
  dx.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    const k = b.dataset.ck;
    if (k === "istiadha" && !A.auzuOk()) { toast(H.istiadhaWhy()); return; }
    if (k === "basmala" && !A.basmalaOk()) { toast(S.rows[0].surah === 9 ? "Сура Ат-Тауба читается без басмалы" : S.rows[0].from > 1 ? "Басмала ставится, когда ролик начинается с первого аята суры" : "Басмала — первый аят Аль-Фатихи, отдельно она не ставится"); return; }
    // Строки «На экране» здесь нет (Mi 2026-12-19): Арабский и Перевод включаются на главном экране.
    if (k === "voice") { H.setVoice(!H.voiceOn()); refreshTL(false); }
    // Включили тафсир — его текст грузится, длина на полоске уточняется, когда он придёт.
    else if (k === "tafsir") { H.setTafsir(!H.tafsirOn()).then(() => refreshTL(false)); refreshTL(false); }
    else if (k) { S[k] = !S[k]; refreshTL(false); }
    else if (b.dataset.go) PAGES[b.dataset.go]();
    else if (b.classList.contains("dx-rec")) H.openReciters();
    else if (b.classList.contains("dx-th")) H.openThemes();
    else if (b.classList.contains("dx-play")) H.listenToggle();
    dxPaint();
  });
  /** ▶ у чтеца в тёмном режиме: играет страница (то же начало, что у ролика), кнопка показывает, идёт ли звук. */
  function listenState(on) {
    const b = dx.querySelector(".dx-play");
    b.classList.toggle("playing", !!on); b.innerHTML = svg(on ? I.pauseO : I.playO, "");
    b.setAttribute("aria-label", on ? "Пауза" : "Послушать чтеца");
  }
  /** Аяты поменяли колёсами: страница грузит их текст и считает длину, экран сразу перерисовывается тем, что уже есть. */
  function onRows() {
    H.rowsChanged();
    refreshTL(true); dxPaint();
    if (S.format === "mp3") showMp3();
  }
  /** Пересобрать шкалу времени и всё, что от неё зависит. reset — аяты другие: время встаёт в начало. */
  function refreshTL(reset) {
    // Пришла точная шкала с сервера, пока ролик играет: он идёт дальше, звук сам встанет на своё место (tick сверяет куски).
    if (reset) pause();
    A.buildTL();
    warmSoon();
    if (reset) S.t = 0;
    S.t = Math.min(S.t, A.limit());
    A.setCur(A.at(S.t));
    // Одна новость приходит сюда несколько раз подряд (поменялись аяты, пришёл их текст, встал пост): надписи пишутся один раз
    // в ближайшем кадре.
    repaint(); paintTL(); sumPaint(); paintBg(curPin(), shotOn = nowShot());
    liveSoon();
  }
  let dxBack = null;
  const feed = () => Boolean(H.posts && H.posts());
  // Лента «Контент-завода» (замочек открыт): аяты у поста свои, строка наверху сразу открывает «Кто читает» одной
  // шторкой, без тёмного режима с колёсами (Mi 2026-12-20: шторка поверх тёмного режима в ленте вешала Telegram на iPhone).
  const drum = mountDrum({ fixed: feed, onFixed: () => { pause(); closeFloat(); H.openReciters(); }, field: $("hdr"), label: $("hv"), surahs: D.surahs, rows: () => S.rows, maxAyahs: D.maxAyahs, note: D.maxSec ? `ролик до ${D.maxSec / 60} мин` : "", extra: dx, onChange: onRows,
    onTrim: () => toast(`Не больше ${D.maxAyahs} аятов в ролике: оставил ${A.selLabel()}`),
    // Темы выбранных аятов и их границы (Mi 2026-12-19), только где открыты «Аяты по темам».
    topics: () => (H.topicsOn() ? H.themeList() : null), topicSrc: () => TOPIC_SRC_LABEL[H.topicSrc()] || "руку", topicMark: () => SRC_MARK[H.topicSrc()] || SRC_MARK.ruku, topicKey: () => H.topicSrc(),
    nextTopicSrc: () => { const order = ["ruku", "qul", "zuhayli"]; H.setTopicSrc(order[(order.indexOf(H.topicSrc()) + 1) % order.length]); },
    onShow: () => { H.trace?.("drum open"); pause(); closeFloat(); dxBack = pushBack(() => drum.hide()); },
    onHide: () => { if (dxBack) { dxBack(); dxBack = null; } keepNear(); hlWord(); } });

  // «Редактор стиля» под названием вида: тот же вход, что строка в «⋯».
  edBtn.onclick = () => { pause(); closeFloat(); H.openEditor(); };

  // ---------- меню «⋯» ----------
  const goLook = (id) => scrollToPin(pins.querySelector(`.ph[data-id="${id}"]`));
  $("menuBtn").onclick = (e) => {
    const r = e.currentTarget.getBoundingClientRect(), proj = H.projectLabel(), mine = H.styles();
    menu(r.right, r.bottom + 6, [
      ...(proj ? [{ cap: proj }] : []),
      { label: "Стандартный", sub: "вид бота по умолчанию", tick: S.look === "std", fn: () => goLook("std") },
      // «Последний вариант» и «Мои стили»: стили из редактора, как раньше в строке «Стиль текста».
      ...mine.map((s) => ({ label: s.title, sub: s.sub, tick: !!A.lookOf(S.look).own && s.on, fn: () => H.useStyle(s.id) })),
      "sep",
      { label: "Редактор стиля", sub: "шрифты, слои, анимации", fn: () => { pause(); H.openEditor(); } },
      // Готовые виды — стили самого пользователя (Mi 2026-12-24): правки остаются в виде, а вернуть его можно отсюда.
      ...(H.lookEdited() ? [{ label: "Вернуть исходный вид", sub: `«${look().title}», как был`, fn: () => ask(`Вернуть вид «${look().title}»?`, "Шрифты, цвета, места и вид кадра станут как были. Ролики, которые уже собраны, не изменятся.", [["Отмена"], ["Вернуть", () => H.resetLook()]]) }] : []),
      { label: "Сбросить настройки", red: true, fn: () => ask("Сбросить настройки?", "Вид, текст и фон вернутся к стандартным. Аяты и чтец останутся.", [["Отмена"], ["Сбросить", () => { H.reset(); toast("Настройки сброшены"); }]]) },
      ...(H.cfg().isAdmin ? ["sep", { label: "Инструменты админа", fn: () => H.openAdmin() }] : []),
    ]);
  };

  // ---------- запуск ----------
  let pinIds = "";
  /** Карточки ленты: собрать заново, когда их состав поменялся (свои стили: новый, удалённый, переименованный). */
  function freshPins() {
    const ids = A.looks().map((l) => `${l.id}=${l.title}`).join("|");
    if (ids === pinIds) return false;
    pinIds = ids; cr.remove(); buildPins(); geo = null;
    const g0 = A.geom(); pinsAll().forEach((pin) => applyGeom(pin, g0));
    return true;
  }
  /**
   * Страница поставила свои настройки (открытие, сохранённый выбор с сервера, сброс, стиль из редактора): экран читает
   * всё заново. id — вид, который должен стоять в центре ленты.
   */
  function sync(id) {
    A.forget();
    freshPins();
    const want = A.cardId(id || S.look);
    S.look = A.looks().some((l) => l.id === want) ? want : H.posts && H.posts() ? A.looks()[0].id : "std";
    committed = S.look;
    buildChips(); chipsPaint();
    A.buildTL(); S.t = Math.min(S.t, A.limit()); A.setCur(A.at(S.t));
    pinsAll().forEach((b) => b.classList.toggle("on", b.dataset.id === S.look));
    layout();
    paintAllBg(); paintAllText(); select(S.look); scrollToPin(curPin(), false); flowPins();
    paintTL(); dxPaint(); wordsPaint(); showFormat(false);
    if (S.plate) plateFill();
    liveSoon();
  }
  let txRaf = 0, bgRaf = 0;
  /** Поменялось то, что написано в кадре (текст аятов, темы, логотип, заголовок): перерисовать надписи, не чаще кадра экрана. */
  function repaint() {
    if (txRaf) return;
    txRaf = requestAnimationFrame(() => { txRaf = 0; paintAllText(); sc?._paint(); chipsPaint(); if (drum.isOpen()) drum.marks(); });
  }
  /** Пришла картинка кадра или поменялись выбранные кадры: фон карточек, обложка MP3, отсвет. */
  function repaintBg() {
    if (bgRaf) return;
    bgRaf = requestAnimationFrame(() => {
      bgRaf = 0;
      paintAllBg("soft"); sc?._paint(); if (S.playing) cookNext(nowShot() + 1);
      if (S.format === "mp3") showMp3();
      ambientSoon();
    });
  }
  /** Выбранные кадры, «Мои фото» или выдача стоков поменялись. */
  function frames() { repaintBg(); sumPaint(); if (S.plate === "bg") plateKeep(); liveSoon(); }
  /** Ход сборки: text — что сейчас делается (пусто — сборки нет). */
  function build(text) { building = text || ""; $("make").classList.toggle("going", !!building); sumPaint(); }
  function boot() {
    buildWords();
    sync(S.look);
    // Клавиатура и поворот меняют окно несколькими шагами: экран пересчитывается не чаще раза за кадр. Кадр, запрошенный
    // из события resize, рисуется в том же кадре, поэтому лента не отстаёт от окна.
    let rzRaf = 0;
    const refit = () => { layout(); paintAllText(); hdrFit(); };
    window.addEventListener("resize", () => { if (!rzRaf) rzRaf = requestAnimationFrame(() => { rzRaf = 0; refit(); }); });
    // Событие resize на iPhone приходит раньше, чем страница получит новую высоту (клавиатура ушла), а кнопки внизу меняют
    // высоту и вовсе без него. Поэтому место телефона сторожим ещё и по самому блоку; пересчёт только при другом размере.
    if ("ResizeObserver" in window) new ResizeObserver(() => { if (stage.clientHeight && laid !== `${pins.clientWidth}x${stage.clientHeight}`) refit(); }).observe(stage);
    // Экран стоит на месте. Запасной ход для браузеров без overflow: clip: если страницу или экран всё же прокрутило, возвращаем.
    // Пока открыта клавиатура, iPhone сам сдвигает страницу к полю ввода: не мешаем, а возвращаем, когда поле отпустили.
    const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "");
    const home = () => {
      if (typing() || !document.body.classList.contains("q1")) return;
      const d = document.scrollingElement; [app, d].forEach((e) => { if (e && (e.scrollTop || e.scrollLeft)) { e.scrollTop = 0; e.scrollLeft = 0; } });
    };
    app.addEventListener("scroll", home, { passive: true }); window.addEventListener("scroll", home, { passive: true });
    document.addEventListener("focusout", () => setTimeout(home, 80));
    // Шрифты видов догружаются после первого показа: тогда надписи встают заново, уже по своим размерам.
    if (document.fonts) {
      const again = () => { fontGen++; paintAllText(); sc?._paint(); };
      if (document.fonts.ready) document.fonts.ready.then(again);
      let ft = 0;
      if (document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", () => { clearTimeout(ft); ft = setTimeout(again, 80); });
    }
  }
  boot();
  requestAnimationFrame(() => setTimeout(() => { first = false; keepNear(); }));
  /** «Смотреть предпросмотр» со страницы тафсира: ролик играет с начала толкования. Вызывать из нажатия (звук на iPhone). */
  function watchTail() {
    closeFloat(); closePlate(); pause();
    seek(A.tl().tail ? A.tl().total + 0.01 : 0);
    play();
  }
  return { watchTail, drum, toast, play, pause, layout, sync, repaint, repaintBg, frames, refreshTL, build, listenState, sumPaint, reelSec,
    flags: () => { chipsPaint(); dxPaint(); if (S.plate) plateKeep(); },
    /** Набор капсул поменялся (пришли «Цитаты» с сервера: капсула «QR-код»). */
    chips: () => { buildChips(); chipsPaint(); }, openMore, openPlate, closePlate, setFormat, look: () => S.look,
    // Для ленты цикла «Контент-завода»: шторка и окно-вопрос экрана, чтобы его панели выглядели так же.
    sheet, ask, seek, scene };
}
