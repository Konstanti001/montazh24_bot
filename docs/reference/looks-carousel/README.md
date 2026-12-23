# Образец: лента видов со свайпами карточек и окошко «Вид кадра»

Решение Mi (2026-12-15, после проверки на iPhone): «Да, сейчас сделано великолепно. Где-нибудь зафиксирую в журнале
решений, что вот это вот свайпы… может даже сохранить где-то кусок этого кода, как сейчас делаются свайпы карточек.
Наши виды. Где-нибудь их прям сохрани. Будет наш референс.»

Это наш собственный образец. Его не переделываем и не «улучшаем» по своей инициативе, а новые карусели карточек и
всплывающие окошки настроек в приложении строим так же. Правило для ассистентов: `.claude/rules/quran-looks-approved.md`.

| Что | Где |
|---|---|
| В приложении | до 2026-12-18: Mini App → «Коран → Reels» → шаг «Вид и фон»: лента карточек; второе нажатие на выбранную карточку открывает «Вид кадра». С 2026-12-18 страница Корана — единый экран, лента видов на нём, отличия в разделе 8 |
| Одобренное состояние кода | коммит `01d3fdc` (PR #223), выпуск `deploy-20261215-150420` |
| Посмотреть без телефона | стенд: `NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt node tests/stand/quran.ts 8766 <папка с фото>` → `http://localhost:8766/app/quran/` |
| Достать любой файл этого состояния | `git show deploy-20261215-150420:apps/worker/public/app/quran/lookstudio.js` (так же `quran.js`, `quran.css`, `lookmath.js`) |

Куски кода ниже скопированы дословно из одобренного состояния. Если живой код потом изменится, образцом остаётся этот файл.

## Из чего состоит

| Часть | Файл | Что смотреть |
|---|---|---|
| Лента карточек | `apps/worker/public/app/quran/quran.js` | `paintPins`, `flowPins`, `pinToFront`, `pinFrame` (что нарисовано на карточке) |
| Вид ленты и карточек | `apps/worker/public/app/quran/quran.css` | `.pins`, `.pin`, `.pk-pv`, `.pk-gear`, `.pk-i` |
| Нажатия по карточке | `quran.js` | обработчик в `paintPins`, `pickPin`, `editPin`, `openFrameLook`, `openStudio` |
| Окошко «Вид кадра» | `apps/worker/public/app/quran/lookstudio.js` | `openLookStudio`: разворот карточки (`flip`, `liftUp`, `close`), четыре слова и плашка (`sheet`), ползунок (`mountSlider`) |
| Цвет кадра и виньетка | `apps/worker/public/app/quran/lookmath.js` | `makeGrade`, `gradeSteps`, `vignetteMap`: те же формулы, что FFmpeg в ролике |
| Вид окошка | `quran.css` | `.ls-*`, особенно `.ls-pop`, `.ls-phone`, `.ls-sl-*` |
| Семь видов | `packages/shared/src/quran-looks.ts` | `QURAN_PIN_LOOKS`: стиль текста, фото, вид кадра каждой карточки |
| Проверка | `tests/quran-bg-look.test.mjs`, `tests/stand/quran.ts` | тесты и стенд |

## 1. Лента: как сделаны свайпы карточек

Смысл: лента листается пальцем вбок родной прокруткой телефона (она сама даёт инерцию и ход «за пальцем»), каждая
карточка после отпускания встаёт ровно в середину, а соседние выглядывают с обеих сторон, чуть меньше и бледнее.

Рецепт:

1. Лента — строка `display: flex` с `overflow-x: auto` и `scroll-snap-type: x mandatory`. У карточки
   `scroll-snap-align: center`. Свой движок прокрутки не нужен: карточки крупные, родная доводка iPhone здесь ровная.
   (Для барабана аятов с мелкими строками родная доводка дёргалась, там движок свой.)
2. Ширина карточки `44cqw` (44 % ширины ленты), высота `44cqw × 16 / 9`. Размеры считаются от ленты
   (`container-type: inline-size`), без `aspect-ratio`: с ним лента на iPhone раздувалась по высоте и ходила вверх-вниз.
3. Чтобы первая и последняя карточка могли встать в середину, по краям ленты стоят пустые распорки
   `calc(28cqw - 12px)`: (100 − 44) / 2 = 28 % ленты минус промежуток 12 px.
4. Лента листается только вбок: `overflow-y: hidden`, `overscroll-behavior-x: contain`, полоса прокрутки спрятана.
5. Эффект карусели даёт `flowPins`: при каждой прокрутке (не чаще кадра экрана, через `requestAnimationFrame`) каждая
   карточка получает масштаб и прозрачность по расстоянию от середины ленты. В середине 1 и 1, на расстоянии в одну
   карточку 0,9 и 0,65. Меняются только `transform` и `opacity`. При «Уменьшении движения» эффект выключен.
6. Карточка имеет форму телефона: скругление 14 % ширины, тёмная кромка и тонкий светлый край тенью (углы не
   режутся), «остров» сверху. Выбранная обведена золотом, на ней появляется шестерёнка-подсказка.

```css
.pins { display: flex; align-items: flex-start; gap: 12px; overflow-x: auto; overflow-y: hidden; container-type: inline-size; scroll-snap-type: x mandatory; margin: 8px -16px 4px; padding: 4px 0 8px; scrollbar-width: none; -webkit-overflow-scrolling: touch; overscroll-behavior-x: contain; }
.pins::-webkit-scrollbar { display: none; }
.pin { flex: 0 0 44cqw; width: 44cqw; display: flex; flex-direction: column; align-items: center; gap: 8px; margin: 0; padding: 0; border: 0; background: none; box-shadow: none; color: var(--text); scroll-snap-align: center; transform-origin: 50% 50%; will-change: transform; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.pin .pk-pv { position: relative; display: block; flex: 0 0 auto; width: 44cqw; height: calc(44cqw * 16 / 9); border-radius: 14px; overflow: hidden; container-type: inline-size; background: #0b1020;
  box-shadow: 0 0 0 1px rgba(255,255,255,.08), 0 6px 20px rgba(0,0,0,.4); transition: box-shadow .2s ease, transform .2s ease; }
.pin.on .pk-pv { box-shadow: 0 0 0 2px #E8C36A, 0 6px 22px rgba(232,195,106,.25); }
.pin:active .pk-pv { transform: scale(.98); }
.pin .pk-pn { font-size: 13px; line-height: 1.25; font-weight: 600; text-align: center; color: var(--hint); }
.pin.on .pk-pn { color: var(--text); }
.pin .pk-pn { font-size: 15px; }
.pins::before, .pins::after { content: ""; flex: 0 0 calc(28cqw - 12px); }
.pins { padding-top: 9px; padding-bottom: 12px; }
.pin .pk-pv { border-radius: calc(44cqw * .14); box-shadow: 0 0 0 3px #0b0b0d, 0 0 0 4px rgba(255,255,255,.2), 0 8px 22px rgba(0,0,0,.45); }
.pin.on .pk-pv { box-shadow: 0 0 0 3px #0b0b0d, 0 0 0 5px #E8C36A, 0 8px 24px rgba(232,195,106,.25); }
.pin .pk-pv::after { content: ""; position: absolute; z-index: 4; top: 2.2%; left: 50%; width: 30%; height: 3.4%; border-radius: 999px; background: #000; transform: translateX(-50%); pointer-events: none; }
.pin .pk-gear { position: absolute; z-index: 5; top: 7px; right: 7px; width: 26px; height: 26px; display: grid; place-items: center; border-radius: 50%; background: rgba(20,18,14,.55); -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); opacity: 0; transform: scale(.6); transition: opacity .2s ease, transform .25s cubic-bezier(.2,.8,.2,1); pointer-events: none; }
.pin .pk-gear svg { width: 16px; height: 16px; fill: none; stroke: #F3EAD6; stroke-width: 1.6; }
.pin.on .pk-gear { opacity: 1; transform: none; }
```

```js
/**
 * Лента как карусель (Mi 2026-12-14: «перелистываются тяжело, без анимации»): карточка в центре в полный рост, соседние
 * плавно уменьшаются и темнеют по мере удаления от центра, вслед за пальцем.
 */
function flowPins() {
  const box = $("pins");
  if (!box || reduceMotion()) return;
  const mid = box.getBoundingClientRect().left + box.clientWidth / 2;
  for (const b of box.querySelectorAll(".pin")) {
    const r = b.getBoundingClientRect();
    const d = Math.min(1, Math.abs(r.left + r.width / 2 - mid) / r.width);
    b.style.transform = `scale(${(1 - 0.1 * d).toFixed(3)})`;
    b.style.opacity = (1 - 0.35 * d).toFixed(3);
  }
}
```

Числа и откуда они:

| Что | Значение | Почему |
|---|---|---|
| Ширина карточки | 44 % ленты | Mi 2026-12-13: в ленте карточка меньше кадра в окошке, соседние видны с обеих сторон |
| Промежуток | 12 px | сетка 4 px; между нажимаемыми не меньше 8 px (Material 3) |
| Соседи | масштаб до 0,9, прозрачность до 0,65 | образцы Mi: карусели Dribbble (Life360, parallax) и coverflow; взгляд держится на средней карточке |
| Доводка | в середину, родной прокруткой | всё, что двигается за пальцем, идёт 1:1 с пальцем, после отпускания доводка по скорости (как в iOS) |
| Перерисовка | не чаще кадра экрана, только `transform` и `opacity` | web.dev «animations guide» |
| Подпись карточки | 15 px | iOS Subheadline |
| Обводка выбранной | золото 2 px | толще 1 px только у выбранного и фокуса (WCAG 2.4.7) |

## 2. Нажатия: первое выбирает, второе разворачивает

- Первое нажатие по карточке (и по краю соседней, выглядывающей сбоку) выбирает её и плавно привозит в середину.
- Второе нажатие по уже выбранной карточке поднимает её в окошко «Вид кадра». Нажимается вся карточка: карандаш в
  углу Mi отверг, в него трудно попасть. Шестерёнка на выбранной карточке только подсказка.
- Буква «i» в левом верхнем углу открывает шторку со шрифтами вида.
- Каждое нажатие отвечает лёгкой отдачей (`HapticFeedback.selectionChanged`).

```js
  box.scrollLeft = keep;
  flowPins();
  if (!box.dataset.flow) {
    box.dataset.flow = "1";
    let raf = 0;
    box.addEventListener("scroll", () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; flowPins(); }); }, { passive: true });
  }
  // A tap on a card (the one peeking from the edge too) picks it and brings it to the first place; the next one rides in.
  for (const b of box.querySelectorAll(".pin")) b.onclick = (e) => {
    haptic();
    // Mi 2026-12-13 (вместо карандаша, в который трудно попасть): первое нажатие выбирает карточку (золотая обводка),
    // второе нажатие на выбранную разворачивает именно её, и из-под неё выезжают настройки «Вид кадра».
    if (b.classList.contains("on") && !e.target.closest(".pk-i")) { pinToFront(b.dataset.id, false); openFrameLook(); return; }
    // The «i» (Mi 2026-12-13): the fonts of the look in a sheet from below, large enough to read.
    if (e.target.closest(".pk-i")) { const p = S.cfg.pins.find((x) => x.id === b.dataset.id); if (p) openPinFonts(p, smp); return; }
    pickPin(b.dataset.id, true); pinToFront(b.dataset.id, true);
  };
```

```js
/** The card of `id` slides to the middle of the strip (the big cards snap to the centre, neighbours peek at both edges). */
function pinToFront(id, smooth) {
  const box = $("pins"), b = box?.querySelector(`.pin[data-id="${CSS.escape(id || "")}"]`);
  if (!b) return;
  const left = b.getBoundingClientRect().left - box.getBoundingClientRect().left + box.scrollLeft - (box.clientWidth - b.offsetWidth) / 2;
  box.scrollTo({ left, behavior: smooth && !reduceMotion() ? "smooth" : "auto" });
}
```

```js
// The pencil (Mi 2026-12-13, corrected): the card rises and grows into the frame, and under it the four steps of
// «Вид кадра» (colour, edges and grain, camera, transition) are tried on it; «Сохранить» lands it back. The style
// editor is not opened from here (it will come later as «Тонкие настройки»).
function editPin(id, card) {
  const p = pinOf(id);
  if (!p) return;
  if (S.pin !== id) { pickPin(id, true); paintPins(); card = $("pins").querySelector(`.pin[data-id="${id}"]`); }
  const pv = card?.querySelector(".pk-pv");
  // The look's own lines over the frame; the frame's picture and colour come from the studio itself.
  const smp = pinSample(), strip = (x) => pinFrame(x, smp).replace(/^<div class="pk-pbg"[^>]*><\/div>/, "");
  // Соседние виды по бокам, свайп листает их прямо в настройке (Mi 2026-12-13, по образцам каруселей).
  // В настройке только эта карточка, без соседей и свайпов (Mi 2026-12-14): листают виды в ленте.
  openStudio({ from: pv, title: p.title, overlay: strip(p) });
}
/**
 * «Вид кадра» (Mi 2026-12-13): the selected card rises as a window (not the whole screen) with the ready looks and the
 * four steps; a tap on the empty space folds it back (asking «Сохранить изменения?» when something was changed).
 */
function openFrameLook() {
  const id = S.pin || "";
  pinToFront(id, false);
  const card = $("pins").querySelector(`.pin[data-id="${CSS.escape(id)}"]`);
  if (id && pinOf(id)) return editPin(id, card);
  openStudio({ from: card?.querySelector(".pk-pv"), title: "Вид кадра" });
}
```

## 3. Разворот карточки в кадр

Смысл: окошко не «открывается», а вырастает из самой карточки и в неё же опускается. Это приём FLIP: меряем, где
карточка стоит сейчас и где будет стоять кадр, ставим кадр на его место и проигрываем движение от карточки к кадру
одним `transform`.

- Подъём: корпус телефона летит от карточки на своё место 440 мс, кривая `cubic-bezier(.2,.8,.2,1)`. Карточка в ленте
  на это время спрятана. Подложка становится матовым стеклом (размытие 24 px) за 320 мс. Шапка проявляется, слова
  и настройки выезжают из-под кадра с шагом 40 мс.
- Спуск: всё, кроме кадра, гаснет за 160 мс, кадр возвращается в карточку за 360 мс (закрытие короче открытия).
- При «Уменьшении движения» анимаций нет: окошко просто появляется и исчезает.

```js
  // Карточка вида: кадр вылетает из неё и в неё же опускается (как поднимаются аяты на барабане).
  const still = !lift?.from || !root.animate || globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const flip = () => {
    const a = lift.from.getBoundingClientRect(), b = body().getBoundingClientRect();
    return { transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${a.height / b.height})` };
  };
  const EASE = "cubic-bezier(.2,.8,.2,1)";
  const rest = () => [$(".ls-h"), $(".ls-steps"), $(".ls-body"), $(".ls-f")];
  const liftUp = () => {
    if (still) return;
    lift.from.style.visibility = "hidden";
    // Сама карточка поднимается и вырастает в телефон (Mi 2026-12-13), подложка становится матовым стеклом, а настройки
    // выезжают из-под кадра вниз; шапка проявляется сверху.
    body().animate([flip(), { transform: "none" }], { duration: 440, easing: EASE });
    root.animate([{ backgroundColor: "rgba(16,14,12,0)", backdropFilter: "blur(0) saturate(100%)" }, { backgroundColor: "rgba(16,14,12,.38)", backdropFilter: "blur(24px) saturate(160%)" }], { duration: 320, easing: "ease-out" });
    $(".ls-h")?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: 200, fill: "backwards" });
    [$(".ls-steps"), $(".ls-body"), $(".ls-f")].forEach((x, i) => x?.animate([{ opacity: 0, transform: "translateY(-56px)" }, { opacity: 1, transform: "none" }], { duration: 380, delay: 220 + i * 40, easing: EASE, fill: "backwards" }));
  };
  let closing = false;
  const close = (after) => {
    if (closing) return;
    closing = true;
    clearTimeout(timer);
    const done = () => {
      root.remove();
      urls.forEach((u) => URL.revokeObjectURL(u));
      if (lift?.from) lift.from.style.visibility = "";
      document.documentElement.classList.remove("ls-open");
      unback?.();
      if (typeof after === "function") after();
    };
    // Пролистали к другому виду: кадр опускается в его карточку.
    if (looks && li !== startLook) {
      const to = lift.fromFor?.(looks[li].id);
      if (to?.isConnected) { lift.from.style.visibility = ""; lift.from = to; }
    }
    if (still || !lift.from.isConnected) return done();
    rest().forEach((x) => x?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: "forwards" }));
    root.animate([{ backgroundColor: "rgba(16,14,12,.38)", backdropFilter: "blur(24px) saturate(160%)" }, { backgroundColor: "rgba(16,14,12,0)", backdropFilter: "blur(0) saturate(100%)" }], { duration: 340, easing: "ease-in", fill: "forwards" });
    body().animate([{ transform: "none" }, flip()], { duration: 360, easing: EASE, fill: "forwards" }).onfinish = done;
  };
```

## 4. Окошко «Вид кадра»

- Не на весь экран: кадр в корпусе телефона (кромка 5 px, «остров»), высота кадра `min(50vh, 480px)`, вокруг матовое
  стекло. Надписи цвета бумаги `#F3EAD6`, не золотые.
- Под кадром только четыре слова в одну строку: «Цвет», «Края и зерно», «Камера», «Переход». Нажатие на слово выдвигает
  стеклянную плашку с его настройками, повторное нажатие или нажатие по кадру убирает её.
- Без плашки кадр стоит. Движение камеры видно только на «Камера», смена кадров только на «Переход».
- «Отмена» закрывает без вопроса. Нажатие мимо окна и «Назад» Telegram спрашивают «Сохранить изменения? Нет / Да»,
  если выбор менялся (диалог как алерт iOS: 270 px, кнопки 44 px).
- Кадр рисуется на холсте, цвет считает сама страница теми же формулами, что FFmpeg в готовом ролике
  (`lookmath.js`), поэтому примерка и ролик совпадают, а ползунок меняет кадр прямо за пальцем.

```css
.ls.ls-pop { background: rgba(16,14,12,.38); -webkit-backdrop-filter: blur(24px) saturate(160%); backdrop-filter: blur(24px) saturate(160%); align-items: center; justify-content: center; padding: calc(var(--tg-top, 0px) + 12px) 12px calc(var(--tg-bottom, 0px) + 12px); }
.ls-pop .ls-phone { position: relative; z-index: 1; padding: 5px; border-radius: calc(var(--fh) * 9 / 16 * .14 + 5px); background: #0b0b0d; box-shadow: 0 0 0 1px rgba(255,255,255,.24), 0 22px 50px rgba(0,0,0,.55); transform-origin: 0 0; will-change: transform; }
.ls-pop .ls-frame { box-sizing: border-box; border-radius: calc(var(--fh) * 9 / 16 * .14); clip-path: inset(0 round calc(var(--fh) * 9 / 16 * .14)); box-shadow: none; transform: none; will-change: auto; }
.ls-island { position: absolute; z-index: 6; top: 2.2%; left: 50%; width: 30%; height: 3.4%; border-radius: 999px; background: #000; transform: translateX(-50%); pointer-events: none; }
.ls-pop { --fh: min(50vh, 480px); }
.ls-pop .ls-frame { height: var(--fh); width: calc(var(--fh) * 9 / 16); }
.ls-pop .ls-steps { display: flex; justify-content: space-between; gap: 0; padding: 6px 12px 0; }
.ls-pop .ls-steps i { display: none; }
/* Четыре слова в одну строку на любом телефоне (Mi 2026-12-15: «Края и зерно» ломалось на две): слова не переносятся,
   шрифт 15 px и чуть мельче на узком экране, но не меньше 13 px (HIG Footnote). */
.ls-pop .ls-steps button { flex: 0 1 auto; min-height: 44px; padding: 4px 8px; font-size: clamp(13px, 3.9vw, 15px); white-space: nowrap; color: rgba(255,255,255,.7); }
.ls-pop .ls-steps button.on { color: var(--accent); }
.ls-pop .ls-steps button span { position: relative; }
.ls-pop .ls-steps button.on span::after { content: ""; position: absolute; left: 50%; bottom: -7px; width: 4px; height: 4px; border-radius: 50%; background: currentColor; transform: translateX(-50%); }
.ls-pop:not(.sheet) .ls-body { display: none; }
.ls-pop .ls-body { min-height: 0; margin: 8px 12px 0; padding: 14px 16px 6px; border-radius: 16px; background: rgba(40,36,30,.55); -webkit-backdrop-filter: blur(20px) saturate(150%); backdrop-filter: blur(20px) saturate(150%); box-shadow: 0 0 0 1px rgba(255,255,255,.08); }
```

```js
  // ---------- шаги ----------
  // С карточки (Mi 2026-12-13, по образцу coverflow): пока листаешь виды, внизу только четыре слова; нажатие на слово
  // плавно выдвигает плашку с его настройками, повторное нажатие (или тап по кадру) убирает её, кадр снова стоит.
  const sheet = (i) => {
    const open = i >= 0 && !(root.classList.contains("sheet") && step === i);
    step = open ? i : -1;
    root.classList.toggle("sheet", open);
    root.querySelectorAll(".ls-steps button").forEach((b, k) => b.classList.toggle("on", k === step));
    root.querySelectorAll(".ls-body section").forEach((x, k) => { x.hidden = k !== step; });
    if (open && !still) $(".ls-body").animate([{ opacity: 0, transform: "translateY(18px) scale(.98)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" });
    // Ползунки ставят бегунок по ширине дорожки: она известна, только когда плашка показана.
    sliders.forEach((s) => s());
    restart();
  };
  const showStep = (i) => {
```

### Ползунок под палец

Системный ползунок на iPhone имеет бегунок высотой 16 px, пальцем его не поймать. Свой ползунок: дорожка ловит палец
на высоте 44 px (Apple HIG, минимум области нажатия), нажатие в любом месте ставит туда бегунок, дальше он едет за
пальцем. Полоса 6 px, бегунок 28 px (как у UISlider). У «Силы цвета» засечка на 100 %, бегунок к ней прилипает.

```js
/** Строка ползунка: подпись, число и дорожка 44 px под палец; `tick` — засечка на дорожке. */
const sliderHtml = (cls, title, vcls, max, tick) => `<div class="ls-sl ${cls}"><div class="ls-sl-h"><span>${title}</span><b class="${vcls}"></b></div>`
  + `<div class="ls-sl-t" role="slider" tabindex="0" aria-label="${title}" aria-valuemin="0" aria-valuemax="${max}"><i class="ls-sl-r"><i class="ls-sl-f"></i></i>`
  + `${tick ? `<i class="ls-sl-m" style="left:calc(14px + (100% - 28px) * ${tick / max})"></i>` : ""}<i class="ls-sl-k"></i></div></div>`;

/**
 * Свой ползунок вместо системного (Mi 2026-12-15: на iPhone бегунок высотой 16 px было не поймать пальцем).
 * Вся дорожка высотой 44 px ловит палец, нажатие в любом месте ставит туда бегунок, дальше он едет за пальцем.
 * `snap` — значение, к которому бегунок прилипает (±3), `done` зовётся, когда палец отпущен.
 * Возвращает функцию, которая ставит бегунок по значению.
 */
function mountSlider(el, { max, snap = null, get, set, done = null }) {
  const track = el.querySelector(".ls-sl-t"), fill = el.querySelector(".ls-sl-f"), knob = el.querySelector(".ls-sl-k");
  const PAD = 14;
  const show = () => {
    const p = Math.min(1, Math.max(0, get() / max));
    knob.style.transform = `translateX(${(p * Math.max(0, track.clientWidth - 2 * PAD)).toFixed(1)}px)`;
    fill.style.transform = `scaleX(${p.toFixed(4)})`;
    track.setAttribute("aria-valuenow", String(get()));
  };
  const put = (val) => {
    let x = Math.min(max, Math.max(0, Math.round(val)));
    if (snap !== null && Math.abs(x - snap) <= 3) x = snap;
    if (x === get()) return;
    if (x === snap || x === 0 || x === max) haptic();
    set(x); show();
  };
  const at = (e) => { const r = track.getBoundingClientRect(); return ((e.clientX - r.left - PAD) / Math.max(1, r.width - 2 * PAD)) * max; };
  let id = null;
  track.addEventListener("pointerdown", (e) => {
    id = e.pointerId;
    try { track.setPointerCapture(id); } catch { /* старый браузер */ }
    el.classList.add("drag");
    put(at(e));
    e.preventDefault();
  });
  track.addEventListener("pointermove", (e) => { if (e.pointerId === id) put(at(e)); });
  const end = (e) => { if (e.pointerId === id) { id = null; el.classList.remove("drag"); done?.(); } };
  track.addEventListener("pointerup", end);
  track.addEventListener("pointercancel", end);
  // Движение пальца по дорожке не отдаём странице: ни прокрутки, ни жестов окна.
  track.addEventListener("touchmove", (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  track.addEventListener("keydown", (e) => {
    const d = e.key === "ArrowRight" || e.key === "ArrowUp" ? 5 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -5 : 0;
    if (d) { e.preventDefault(); put(get() + d); }
  });
  return show;
}
```

```css
.ls-body section[hidden] { display: none; }
/* Свой ползунок (Mi 2026-12-15: системный бегунок на iPhone высотой 16 px пальцем не поймать). Дорожка ловит палец
   на высоте 44 px (Apple HIG, минимум области нажатия), полоса 6 px, бегунок 28 px как у UISlider, засечка на 100 %. */
.ls-sl { margin: 0 0 6px; }
.ls-sl.hidden { display: none; }
.ls-sl-h { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; font-size: 15px; color: var(--text); }
.ls-sl-h b { font-weight: 500; color: var(--hint); font-variant-numeric: tabular-nums; }
.ls-sl-t { position: relative; height: 44px; touch-action: none; cursor: pointer; outline: none; -webkit-tap-highlight-color: transparent; -webkit-user-select: none; user-select: none; }
.ls-sl-r { position: absolute; left: 14px; right: 14px; top: 19px; height: 6px; border-radius: 3px; background: rgba(255,255,255,.2); overflow: hidden; }
.ls-sl-f { position: absolute; inset: 0; background: var(--accent); transform-origin: 0 50%; transform: scaleX(0); }
.ls-sl-m { position: absolute; top: 12px; width: 2px; height: 5px; margin-left: -1px; border-radius: 1px; background: rgba(255,255,255,.45); }
.ls-sl-k { position: absolute; left: 0; top: 8px; width: 28px; height: 28px; border-radius: 50%; background: #fff; box-shadow: 0 1px 4px rgba(0,0,0,.35), 0 0 0 .5px rgba(0,0,0,.12); will-change: transform; }
.ls-sl-k::after { content: ""; position: absolute; inset: 0; border-radius: 50%; box-shadow: 0 0 0 8px rgba(255,255,255,.16); opacity: 0; transition: opacity .15s; }
.ls-sl.drag .ls-sl-k::after { opacity: 1; }
.ls-sl-t:focus-visible .ls-sl-k { box-shadow: 0 0 0 2px var(--accent), 0 1px 4px rgba(0,0,0,.35); }
@media (prefers-reduced-motion: reduce) { .ls-sl-k::after { transition: none; } }
```

## 5. Наши виды

Семь карточек ленты (`QURAN_PIN_LOOKS`), выбранные Mi 2026-12-13 по образцам Pinterest:

| Вид | Шрифт аята | Фото вида | Вид кадра | Затемнение | Подпись | Имя чтеца | Номер аята |
|---|---|---|---|---|---|---|---|
| Тёмная ночь | KFGQPC HAFS (мусхаф Медины) | пустыня ночью | Ночь | 65 % | нет | вязью | да |
| Ночная тетрадь | Amiri Quran | лес | Ночь | 55 % | «2 \| 255» | вязью | да |
| Кинотитры | Noto Naskh Arabic Bold | море | Кино | 25 % | «Аль-Бакара · 255» | по-русски | да |
| Ромб и линия | Scheherazade New Bold | Медина | Кино | 35 % | «2:255» | нет | да |
| Воздух | Lateef Bold | цветы | Чисто | 30 % | «2 \| 255» | нет | нет |
| Стеклянная карточка | Noto Kufi Arabic ExtraBold | снежные горы | Кино | 15 % | «Аль-Бакара · 255» | нет | да |
| Золотая полоса | Amiri Bold | Мекка | Кино | 30 % | «Аль-Бакара · 255» | по-русски | да |

Готовые виды кадра в окошке (`LOOK_PRESETS`): Кино (цвет 60 %, виньетка 40 %, зерно, камера «Авто», «Растворение»),
Чисто (без цвета, виньетка 15 %, наезд), Тёплый (70 %, виньетка 35 %, зерно, «Из тумана»), Ночь (65 %, виньетка 60 %,
зерно, отъезд, «Через чёрный»), Ч/Б (100 %, виньетка 50 %, зерно, «Через чёрный»). Вид кадра помнится за карточкой.

Полное описание семи видов дословно из `packages/shared/src/quran-looks.ts` одобренного состояния: шрифты, размеры,
цвета и места каждой строки. `on({...})` накладывает перечисленное на стандартный стиль Корана, `positionY` — доля
высоты кадра (низ блока аята с переводом), размеры в пикселях кадра 1080×1920. Размер аята у каждого вида свой, но
подобран так, чтобы строка была той же ширины, что шрифт мусхафа на 112 (правило «Строка 1000 px»).

```ts
const soft = { shadowX: 0, shadowY: 2, shadowBlur: 4 };

/**
 * The ayah's size in every look (Mi 2026-12-13: «оптимальный, чтобы в один ряд помещалось… в ряду 1000 пикселей,
 * возьми допуск»). Measured on all 15 228 pieces of «в одну строку» of the whole Quran in KFGQPC HAFS: at 112, 91% of
 * them stand in one line of the 920 px room (the 1000 px row minus the tolerance), the median piece is 619 px wide
 * (57% of the frame, as in the Pinterest samples: 44–71%, median 59%), and the samples' ayahs measure 93–116 in this
 * font, median 109–112. Larger sizes break more pieces into two lines: 120 → 84%, 128 → 78%, 140 → 67%.
 * Rule and how to measure: `.claude/rules/subtitles-fonts.md`, «Строка 1000 px».
 */
export const QURAN_AYAH_PX = 112;
/** The frame's row for one line of text: 1080 minus 40 px at each side. */
export const QURAN_ROW_PX = 1000;
/** Where the lines of a look are laid out: the row minus the tolerance (80 px margins, `lineBox` without `lineW`). */
export const QURAN_ROOM_PX = 920;

/** The ayah in the mushaf of Medina's own letters (KFGQPC HAFS), as on the try-on page Mi chose from. */
const MUSHAF = { font: "KFGQPC Uthmanic Script HAFS", arabicFont: "KFGQPC Uthmanic Script HAFS" } as const;
/**
 * Each look writes the ayah in its own Arabic font made for the Quran (Mi 2026-12-13: «шрифты должны быть все разные…
 * для Корана, которые приспособлены»). All of them have every sign of the Tanzil Uthmani text (checked with HarfBuzz on
 * Al-Baqara and Ya-Sin: no missing glyph). The size gives the same median line width as the mushaf font at 112
 * (the «Строка 1000 px» rule): HarfBuzz advance × k × css on the same pieces of up to five words.
 */
const AYAH_FONT = {
  night: { ...MUSHAF, sizePx: QURAN_AYAH_PX },
  notebook: { font: "Amiri Quran Regular", arabicFont: "Amiri Quran Regular", sizePx: 115 },
  letterbox: { font: "Noto Naskh Arabic Bold", arabicFont: "Noto Naskh Arabic Bold", sizePx: 100 },
  diamond: { font: "Scheherazade New Bold", arabicFont: "Scheherazade New Bold", sizePx: 101 },
  air: { font: "Lateef Bold", arabicFont: "Lateef Bold", sizePx: 116 },
  glass: { font: "Noto Kufi Arabic ExtraBold", arabicFont: "Noto Kufi Arabic ExtraBold", sizePx: 81 },
  band: { font: "Amiri Bold", arabicFont: "Amiri Bold", sizePx: 117 },
} as const;
const GOLD = "#E8C36A";
/** The translation right under the ayah: the block keeps together, and a line between them has its place. */
const under = { place: "below" as const };

// 2026-12-16 (просьба Mi): русские шрифты перевода и нумерация аятов у каждого вида свои. Снимок ниже — одобренное
// состояние 01d3fdc; актуальные шрифты и форматы номера смотрите в packages/shared/src/quran-looks.ts.
/**
 * The looks of the feed, chosen by Mi on the try-on page (2026-12-13): «Тёмная ночь», «Ночная тетрадь», «Кинотитры»,
 * «Ромб и линия», «Воздух», «Стеклянная карточка», «Золотая полоса» (the gold frame without the frame: the line at the
 * bottom stays). positionY is the bottom of the ayah and translation block.
 */
export const QURAN_PIN_LOOKS: QuranPinLook[] = [
  {
    id: "night", title: "Тёмная ночь", note: "Белый аят светится на тёмном, имя чтеца вязью внизу",
    bg: { q: "desert night stars", title: "пустыня ночью" },
    fonts: [F_MUSHAF, ruFont("Перевод", "Tenor Sans", "Лёгкий и изящный, буквы «Л» и «Д» домиком."), F_RUQAA],
    style: on({
      ...AYAH_FONT.night, color: "#FFFFFF", outlineColor: "#6F8FC0", outlinePx: 0, fx: { glow: 2, shadowY: 0, shadowBlur: 0 },
      translation: { ...under, font: "Tenor Sans", sizePx: 48, color: "#E6E6E6", outlinePx: 0, fx: soft },
      reciter: { font: "Aref Ruqaa Bold", sizePx: 62, positionY: 0.86, glow: 1 },
      deco: { center: true },
    }),
    page: { bgLook: "night", dim: 65, label: "", reciter: true, num: true },
  },
  {
    id: "notebook", title: "Ночная тетрадь", note: "Золотой аят мягко светится, имя чтеца вязью внизу",
    bg: { q: "forest fog", title: "лес" },
    fonts: [F_AMIRI_Q, ruFont("Перевод и подпись", "Tenor Sans", "Лёгкий и изящный, буквы «Л» и «Д» домиком."), F_RUQAA],
    style: on({
      ...AYAH_FONT.notebook, color: "#F6DC97", activeWordColor: "#F6DC97", outlineColor: "#A87A22", outlinePx: 0, positionY: 0.66, fx: { glow: 2, shadowY: 0, shadowBlur: 0 },
      translation: { ...under, font: "Tenor Sans", sizePx: 48, color: "#E8E2D2", outlinePx: 0, fx: soft },
      label: { place: "top", positionY: 0.2, font: "Tenor Sans", sizePx: 38, color: GOLD, spacing: 10 },
      reciter: { font: "Aref Ruqaa Bold", sizePx: 62, color: "#FFFFFF", positionY: 0.86, glow: 1 },
      deco: { center: true },
    }),
    page: { bgLook: "night", dim: 55, label: "pipe", reciter: true, num: true },
  },
  {
    id: "letterbox", title: "Кинотитры", note: "Чёрные полосы как в кино: название суры сверху, чтец снизу",
    bg: { q: "sea sunset", title: "море" },
    fonts: [F_NASKH, ruFont("Перевод, сура и чтец", "Forum", "Тонкие заглавные буквы, как в титрах кино.")],
    style: on({
      ...AYAH_FONT.letterbox, color: "#FFFFFF", outlinePx: 0, positionY: 0.7, fx: soft,
      translation: { ...under, font: "Forum", sizePx: 54, color: "#F0F0F0", outlinePx: 0, uppercase: true, fx: { ...soft, spacing: 1 } },
      label: { place: "top", positionY: 0.07, font: "Forum", sizePx: 42, color: "#D9D9D9", uppercase: true, spacing: 12 },
      reciter: { font: "Forum", sizePx: 40, color: "#EEEEEE", positionY: 0.95, lang: "ru", uppercase: true, spacing: 4 },
      deco: { bars: 0.12, center: true },
    }),
    page: { bgLook: "cinema", dim: 25, label: "name", reciter: true, num: true },
  },
  {
    id: "diamond", title: "Ромб и линия", note: "Тонкая золотая линия с ромбом между аятом и переводом",
    bg: { q: "medina mosque", title: "Медина" },
    fonts: [F_SCHEH, ruFont("Перевод и подпись", "Manrope", MANROPE)],
    style: on({
      ...AYAH_FONT.diamond, color: "#FFFFFF", outlinePx: 0, positionY: 0.72, fx: soft,
      translation: { ...under, font: "Manrope Bold", sizePx: 48, color: "#FFFFFF", outlinePx: 0, fx: soft },
      label: { place: "below", font: "Manrope Bold", sizePx: 34, color: GOLD, spacing: 8 },
      deco: { line: "between", diamond: true, color: GOLD, width: 0.62, center: true },
    }),
    page: { bgLook: "cinema", dim: 35, label: "colon", reciter: false, num: true },
  },
  {
    id: "air", title: "Воздух", note: "Только аят и маленькая подпись, много пустоты",
    bg: { q: "flowers field", title: "цветы" },
    fonts: [F_LATEEF, ruFont("Перевод и подпись", "Manrope", MANROPE)],
    style: on({
      ...AYAH_FONT.air, color: "#FFFFFF", outlinePx: 0, positionY: 0.66, fx: { shadowY: 3, shadowBlur: 6 },
      translation: { ...under, font: "Manrope Bold", sizePx: 40, color: "#D9D9D9", outlinePx: 0, fx: soft },
      label: { place: "top", positionY: 0.84, font: "Manrope Bold", sizePx: 36, color: "#B0B0B0", spacing: 10 },
      deco: { center: true },
    }),
    page: { bgLook: "clean", dim: 30, label: "pipe", reciter: false, num: false },
  },
  {
    id: "glass", title: "Стеклянная карточка", note: "Аят и перевод на дымчатом стекле со светлой кромкой",
    bg: { q: "snowy mountains", title: "снежные горы" },
    fonts: [F_KUFI, ruFont("Перевод и подпись", "Manrope", MANROPE)],
    style: on({
      ...AYAH_FONT.glass, color: "#FFFFFF", outlinePx: 0, positionY: 0.68, fx: soft,
      translation: { ...under, font: "Manrope Bold", sizePx: 46, color: "#FFFFFF", outlinePx: 0, fx: soft },
      label: { place: "top", positionY: 0.17, font: "Manrope Bold", sizePx: 36, color: "#FFFFFF", spacing: 4 },
      deco: { line: "between", color: "#FFFFFF", width: 0.3, plate: 42, plateColor: "#0E1520", center: true },
    }),
    page: { bgLook: "cinema", dim: 15, label: "name", reciter: false, num: true },
  },
  {
    id: "band", title: "Золотая полоса", note: "Название суры сверху, золотая линия и имя чтеца внизу",
    bg: { q: "kaaba mecca", title: "Мекка" },
    fonts: [F_AMIRI, ruFont("Перевод", "Cormorant Garamond", "Книжный шрифт с засечками в духе XVI века."), ruFont("Сура и чтец", "Manrope", MANROPE, "label")],
    style: on({
      ...AYAH_FONT.band, color: "#FFFFFF", outlinePx: 0, positionY: 0.82, fx: soft,
      translation: { ...under, font: "Cormorant Garamond SemiBold", sizePx: 58, color: "#F3EFE6", outlinePx: 0, fx: soft },
      label: { place: "top", positionY: 0.06, font: "Manrope Bold", sizePx: 34, color: GOLD, uppercase: true, spacing: 10 },
      reciter: { font: "Manrope Bold", sizePx: 36, color: "#EEEEEE", positionY: 0.925, lang: "ru" },
      deco: { line: "fixed", positionY: 0.865, color: GOLD, width: 0.84, center: true },
    }),
    page: { bgLook: "cinema", dim: 30, label: "name", reciter: true, num: true },
  },
];
```

## 6. Грабли: что уже ломалось

| Что пробовали | Чем кончилось | Как сделано теперь |
|---|---|---|
| `aspect-ratio` у карточек | на iPhone лента раздувалась и ходила вверх-вниз | размеры в `cqw` ленты, `overflow-y: hidden` |
| Карандаш в углу карточки | пальцем трудно попасть | второе нажатие по всей карточке, шестерёнка только подсказка |
| Свайпы между видами внутри окошка | путали, Mi отменил 2026-12-14 | виды листаются только в ленте |
| Текст на карточке крупнее, чем в ролике | Mi: «такие же огромные» | карточка — точная уменьшенная копия кадра |
| Цвет кадра SVG-фильтром | на iPhone не работал | цвет считает страница на холсте |
| Цвет кадра CSS-фильтром и слоями `mix-blend-mode` | браузеры рисуют по-разному, на iPhone ползунок не менял кадр | то же, холст |
| Системный ползунок `<input type="range">` | бегунок 16 px, пальцем не поймать | свой ползунок с дорожкой 44 px |
| Кромка телефона обводкой у кадра | обрезалась на углах | отдельный корпус `.ls-phone`, у карточек кромка тенью |
| Переходы и камера на всех шагах | мешали выбирать цвет | камера только на «Камера», смена кадров только на «Переход» |
| Слои кадра без порядка | на iPhone фото ложилось поверх текста | у слоёв явный `z-index` |
| Мелкая подпись шрифтов поверх картинки | не читалась (замечание Mi 2026-12-13) | буква «i» открывает шторку снизу крупным текстом |
| Выпуск без новой метки файлов | Telegram держал старый код | метки `?v=` у `quran.js`, `quran.css`, `lookstudio.js`, `lookmath.js` меняем вместе |

## 7. Как повторить это в другом месте

1. Лента: `flex` + `overflow-x: auto` + `scroll-snap-type: x mandatory`, карточки `scroll-snap-align: center`, размеры
   в `cqw`, распорки по краям, `overflow-y: hidden`.
2. Карусель: функция вроде `flowPins` на событии `scroll` через `requestAnimationFrame`, только `transform` и `opacity`.
3. Нажатие выбирает и привозит в середину (`scrollTo` с `behavior: "smooth"`), повторное нажатие раскрывает.
4. Раскрытие: FLIP от карточки к окну и обратно, закрытие короче открытия, без анимаций при «Уменьшении движения».
5. Настройки под окном: несколько слов в одну строку, плашка выезжает по нажатию; любая область нажатия не меньше 44 px.
6. Проверить на стенде настоящим касанием и на узком экране 320 px, выпустить с новой меткой `?v=`.

## 8. Единый экран «Reels Коран» (Mi 2026-12-18)

Mi одобрил примерку единого экрана (https://claude.ai/artifact/WaCYYegjjCyJRtGuHgctAh , «Можно делать в рабочий бот»),
и лента видов переехала на него: `apps/worker/public/app/quran/screen.js` (лента, плашка), `frame.js` (кадр карточки),
`screen.css`. Прежний шаг «Вид и фон» скрыт вместе со всем разделом шагов, но не удалён (Mi: «можно не удалять, а пока
скрыть»). Правила экрана: `.claude/rules/quran-one-screen.md`.

Что осталось как в образце: родная прокрутка вбок со `scroll-snap`, доводка в середину, карусель `flowPins`
(масштаб `1 − 0,1·d`, прозрачность `1 − 0,35·d`, только `transform` и `opacity`), форма телефона, виды, цвет кадра на
холсте (`makeGrade`, `vignetteMap` из `lookmath.js`), ползунки под палец.

Что изменилось по словам Mi:

| Было в образце | На едином экране | Откуда |
|---|---|---|
| Карточка 44 % ширины ленты | Телефон по свободной высоте экрана, не шире 64 % (`--pw` в `layout`), соседи видны по краям | «телефончик крупнее, где есть место», механику не трогать (2026-12-18) |
| Второе нажатие разворачивает «Вид кадра» | Второго нажатия нет | «она и так крупная» (2026-12-18) |
| Окошко с четырьмя словами и плашкой | Под телефоном шесть слов (Текст, Фон, Цвет, Края и зерно, Камера, Переход), стеклянная плашка выезжает снизу; телефон, капсулы и слова идут за плашкой 1:1 и при открытии, и когда её тянут вниз; 0,5 с `cubic-bezier(.33, 1, .68, 1)`, закрытие дальше четверти или быстрее 0,5 px/мс | «Окно закрывается, телефон увеличивается. Окно открывается, телефон уменьшается» (2026-12-18) |
| Формат кадра в шаге «Ролик» | Плашка формата на самом телефоне (9:16, 4:5, 1:1, 16:9, MP3), формат меняется внутри телефона, телефон стоит на месте | список настроек, согласованный с Mi 2026-12-18 |

Раздел 1–7 выше описывает одобренное состояние 2026-12-15 и остаётся образцом для новых каруселей в других местах.
