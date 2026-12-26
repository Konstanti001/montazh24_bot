// «⚙ Настройки → Шрифты и субтитры»: a visual editor of the subtitle look (after the ASS Style Builder reference).
//  · A frame (9:16, 4:5, 1:1 or 16:9) with the example text over the user's own photo. The text has two layers,
//    the main line and the translation: tap one and every panel works on it.
//  · On the Quran page every caption of the frame is a layer too (the topic, the surah and ayah, the reciter, the ayah's number,
//    the source, the QR code): a tap puts a frame around it, and «Текст» has its colour, outline, shadow, size and font.
//  · The chosen layer lies on a glass plate with round handles. «Aa» mode: size and rotation. «SF» mode adds
//    width/height, slants and the two 3D turns. Drag the plate to move the layer, pinch to resize, twist to turn.
//  · Dock: Пресеты (ready looks for the chosen layer; the size stays), Текст, Эффекты (outline, plate, shadow),
//    Форма (shape presets), Анимация, Слои, ⭐ Мои.
//  · Every change is saved by itself as the last look (it goes into every new video). «Сохранить как» keeps it
//    under a name («Коран», «YouTube»); a named style can be picked, changed and saved again, renamed or deleted.
import { LOGO_CUTS, LOGO_FRAMES, LOGO_PLATES, LOGO_SHAPES, LOGO_TINTS, bakeLogo, fileCanvas, logoBody, logoPlace, logoSource, sendLogo } from "./logostyle.js";
import { pushBack } from "./backstack.js";
import {
  AYAH, CARD_TEXT, LANG_NAMES, SCRIPT, TR_PLACES, TR_PLACE_Y,
  S, STD_ID, STD_NAME, clone, esc, fillStyle, standardStyle, fontOf, has, lineCss, lineTransform, lookStyle, paint, paintTitle, saved, titleLayer, trLayer,
} from "./subsettings.js?v=20261226lay";
import {
  OUTLINE_PRESETS, TF_KEYS, TF_NEUTRAL, TRANSFORM_PRESETS,
  anchorOf, anchorPlace, pullRoom, scaleRoom, applyLookToLayer, dragHandle, formLabel, handleLabel, skewAxis, snapAngle, lineBox, presetAnim, transformIdOf, transformOf,
} from "./stylelayers.js";

const FORMATS = { "9:16": [1080, 1920], "4:5": [1080, 1350], "1:1": [1080, 1080], "16:9": [1920, 1080] };
/** Середина кадра ловит слой только в 2–3 px экрана от неё (Mi 2026-12-26: «другие слои должны настраиваться точно»). */
const MID_X = 0.006;
// top of the phone's own colour window, share of the screen height (iOS colour picker, Mi's screenshot 2026-12-12: 38%)
const PICKER_TOP = 0.36;
const SWATCHES = ["#FFFFFF", "#000000", "#FFE600", "#F0D79A", "#C5A059", "#FF4D4D", "#FF7AB6", "#2BF0A0", "#00B7FF", "#7C5CFF", "#111111", "#F3E9D2"];
const LAYER_SHORT = { main: "Основной", tr: "Перевод", title: "Заголовок", label: "Сура · аят", topic: "Тема", rec: "Чтец", num: "Номер", src: "Источник", qr: "QR-код", logo: "Логотип" };
/** The captions of the Quran page's frame as layers, in the order of the lists; its scene knows where they are and what they have. */
const CAPS = ["topic", "label", "rec", "num", "src"];
/** Which panels of the dock work on a layer: a caption has no entrance of its own, a sign and the footnote no shape and no ready looks. */
const PANES_OF = { main: "presets text tf anim", tr: "presets text tf anim", title: "presets text tf anim", topic: "presets text tf", label: "presets text tf", rec: "presets text tf", num: "text", src: "text", qr: "text", logo: "text" };
// The names people know from CapCut and other editors, with the English word editors use.
const ANIMS = [
  ["none", "Без анимации", "Слова просто появляются"],
  ["fade", "Плавно", "Fade in: проявляются"],
  ["zoom", "Зум", "Zoom in: вырастают"],
  ["bounce", "Отскок", "Bounce: пружинят"],
  ["blur", "Из размытия", "Blur in: из дымки"],
  ["cinema", "Кино", "Cinematic: медленно, мягко"],
  ["shihab", "Шихаб", "Падает с неба и отскакивает"],
  ["away", "Вдаль", "Star Wars: улетает от зрителя"],
];
/** How long each entrance takes by itself, ms (shared ANIM_MS); the slider replaces it. */
const ANIM_MS = { none: 0, fade: 160, zoom: 180, bounce: 260, blur: 220, cinema: 700, shihab: 520, away: 900 };
/** Buttons of the bottom dock: each opens its pop-up panel over the frame (as in the ASS Style Builder reference). */
const TABS = [
  ["presets", "Пресеты", "Пресеты"],
  ["text", "Текст", "Текст"],
  ["tf", "Форма", "Форма"],
  ["anim", "Анимация", "Анимация"],
  ["layers", "Слои", "Слои"],
  ["my", "Мои", "Мои стили"],
];
const ICONS = {
  presets: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  text: '<path d="M4 20 10 4h1l6 16"/><path d="M6.5 14h8"/><path d="M17 8h4M19 6v4"/>',
  look: '<circle cx="10" cy="10" r="6"/><path d="M15.5 15.5 20 20"/><path d="M10 7v6M7 10h6" opacity=".6"/>',
  tf: '<path d="M4 17 17 4"/><path d="M12 4h5v5"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
  anim: '<path d="m12 3-1.7 4.3L6 9l4.3 1.7L12 15l1.7-4.3L18 9l-4.3-1.7L12 3Z"/><path d="m19 15-.8 2.2L16 18l2.2.8L19 21l.8-2.2L22 18l-2.2-.8L19 15Z"/>',
  grid: '<rect x="3" y="3" width="4" height="4" rx="1"/><rect x="10" y="3" width="4" height="4" rx="1"/><rect x="17" y="3" width="4" height="4" rx="1"/><rect x="3" y="10" width="4" height="4" rx="1"/><rect x="10" y="10" width="4" height="4" rx="1"/><rect x="17" y="10" width="4" height="4" rx="1"/><path d="M5 20h14M5 18v4M19 18v4"/>',
  layers: '<path d="m12 3 9 4.5-9 4.5-9-4.5Z"/><path d="m3 12 9 4.5 9-4.5"/><path d="m3 16.5 9 4.5 9-4.5"/>',
  my: '<path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8Z"/>',
  spark: '<path d="M11 3.5 12.9 9l5.6 2-5.6 2L11 18.5 9.1 13l-5.6-2 5.6-2Z"/><path d="m18.5 15.5.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8Z"/>',
  // the Shorts mask: a phone with the column of buttons on the right and the channel line at the bottom
  phone: '<rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M15 11.5v.01M15 14.5v.01M8.8 17.6h3.6"/>',
  play: '<path d="M8.5 5.8v12.4a.6.6 0 0 0 .9.5l9.9-6.2a.6.6 0 0 0 0-1L9.4 5.3a.6.6 0 0 0-.9.5Z"/>',
  pause: '<path d="M9 5.5v13M15 5.5v13"/>',
  photo: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m4.5 18 5.2-5.2 3.4 3.4 2.5-2.5 3.9 4.3"/>',
  // the plate under the text: a rounded bar with a line of text on it
  plate: '<rect x="3" y="6.5" width="18" height="11" rx="3.5"/><path d="M8 12h8"/>',
  chev: '<path d="m7 10 5 5 5-5"/>',
  back: '<path d="M14.5 5.5 8 12l6.5 6.5"/>',
  pen: '<path d="M4 20l1-4.2L16.3 4.5a1.8 1.8 0 0 1 2.6 0l.6.6a1.8 1.8 0 0 1 0 2.6L8.2 19 4 20Z"/><path d="m14.5 6.3 3.2 3.2"/>',
  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
};
const LOOK_GROUPS = [["base", "Базовые"], ["known", "Известные"], ["color", "Цветные"]];
// «Текст» holds everything about the letters (the owner's choice, 2026-12-12): one tab, four sections.
const LOOK_TABS = [["text", "Текст"], ["outline", "Обводка"], ["box", "Подложка"], ["shadow", "Тень"]];
/** Exact sliders of the «Форма» panel (the handles on the plate do the same by hand): key, label, min, max, step, unit. */
const TF = [
  ["scaleX", "Ширина", 60, 150, 1, "%"],
  ["scaleY", "Высота", 60, 150, 1, "%"],
  ["slant", "Наклон ↔\uFE0E", -25, 25, 1, "°"],
  ["skewY", "Наклон ↕\uFE0E", -25, 25, 1, "°"],
  ["tilt", "3D вверх/вниз", -70, 70, 1, "°"],
  ["turn", "3D влево/вправо", -70, 70, 1, "°"],
  ["rotate", "Поворот", -180, 180, 1, "°"],
];
const SHADOW = [
  ["shadowX", "Тень ←→", -16, 16, 1, ""],
  ["shadowY", "Тень ↑↓", -16, 16, 1, ""],
  ["shadowBlur", "Мягкость краёв", 0, 12, 0.5, ""],
  ["glow", "Свечение", 0, 12, 0.5, ""],
];
/** The QR code's plate, rim and shadow (qrstyle.ts): key, label, min, max, step, unit. */
const QR_SL = {
  rimW: ["rimW", "Толщина", 0, 4, 0.5, ""], plateA: ["plateA", "Плотность", 0, 100, 1, "%"],
  shA: ["shA", "Сила тени", 0, 100, 1, "%"], shX: ["shX", "Тень ←→", -24, 24, 1, ""], shY: ["shY", "Тень ↑↓", -24, 24, 1, ""], shB: ["shB", "Мягкость краёв", 0, 24, 1, ""],
};
const QR_SIZES = [["s", "Маленький"], ["m", "Средний"], ["l", "Большой"]];
const UNITS = Object.fromEntries([...TF, ...SHADOW, ...Object.values(QR_SL)].map((x) => [x[0], x[5]]));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const r3 = (v) => Math.round(v * 1000) / 1000, r4 = (v) => Math.round(v * 1e4) / 1e4;
const store = {
  get(k, d) { try { return localStorage.getItem(`fs.${k}`) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(`fs.${k}`, v); } catch { /* private mode */ } },
};

let cssReady = null;
/** The editor's own styles, loaded once; resolves when they apply (the frame is sized after that). */
function loadCss() {
  if (cssReady) return cssReady;
  cssReady = new Promise((res) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = new URL("./fontstudio.css?v=20261226lay", import.meta.url).href;
    link.onload = link.onerror = () => res();
    document.head.append(link);
  });
  return cssReady;
}

/**
 * A slider for a finger (design-foundations.md, «Ползунок под палец»; the same numbers as the approved «Вид кадра» one):
 * the track takes the finger over 44 px of height, the bar is 6 px, the knob 28 px, a tap anywhere puts the knob there.
 * The range input stays inside, unseen: it keeps the value and its `input` event, the keyboard and the screen reader.
 */
const track = (attrs) => `<i class="fs-slt"><input type="range" ${attrs} /><i class="fs-slr"><i class="fs-slf"></i></i><i class="fs-slk"></i></i>`;
const slider = (group, [k, label, a, b, st]) =>
  `<label class="fs-sl"><span>${label}<b data-val="${group}.${k}"></b></span>${track(`data-r="${group}.${k}" min="${a}" max="${b}" step="${st}"`)}</label>`;
const swatches = (key) =>
  `<div class="fs-sw" data-sw="${key}">${SWATCHES.map((c) => `<button type="button" data-c="${c}" style="--c:${c}" aria-label="${c}"></button>`).join("")}<label class="fs-swc" title="Свой цвет"><input type="color" data-cc="${key}" /></label></div>`;
const toggle = (key, label) => `<label class="fs-tg"><span>${label}</span><input type="checkbox" data-t="${key}" class="switch" /></label>`;
const svg = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>`;
/** The round handles of the glass plate. The last four show in «SF» mode only. */
const HANDLES = `<i class="fs-h rot" data-h="rot"><b>&#8634;</b></i><i class="fs-h size" data-h="size"><svg viewBox="0 0 36 36" aria-hidden="true"><path d="M29.52,22.52,18,10.6,6.48,22.52a1.7,1.7,0,0,0,2.45,2.36L18,15.49l9.08,9.39a1.7,1.7,0,0,0,2.45-2.36Z"/></svg></i>
  <i class="fs-h sf scale" data-h="scale"></i><i class="fs-h sf skew" data-h="skew"></i><i class="fs-h sf turn" data-h="turn"></i><i class="fs-h sf tilt" data-h="tilt"></i><i class="fs-side l" data-h="sideL"></i><i class="fs-side r" data-h="sideR"></i>`;

const HTML = `
<div class="fs-top">
  <button type="button" class="fs-ib" data-fs="close" aria-label="Готово">${svg("back")}</button>
  <div class="fs-title"><b data-fs="name">Последний вариант</b><small data-fs="sub">Сохраняется само</small></div>
  <button type="button" class="fs-pbtn primary hidden" data-fs="update">Сохранить</button>
  <button type="button" class="fs-pbtn" data-fs="saveAs" title="Сохранить как мой стиль">Сохранить как</button>
</div>
<div class="fs-tools">
  <button type="button" class="fs-fontbtn" data-fs="fontBtn"><span data-fs="fontName">Montserrat</span>${svg("chev")}</button>
  <button type="button" class="fs-tb fs-colbtn" data-fs="colBtn" title="Цвет" aria-label="Цвет"><i data-fs="colDot"></i></button>
  <button type="button" class="fs-tb" data-fs="italic" title="Курсив" aria-label="Курсив"><i>I</i></button>
  <button type="button" class="fs-tb" data-fs="caps" title="Заглавные" aria-label="Заглавные">AA</button>
  <button type="button" class="fs-tb" data-fs="boxQuick" title="Подложка под текстом" aria-label="Подложка под текстом">${svg("plate")}</button>
  <button type="button" class="fs-tb" data-fs="lang" title="Основной язык" aria-label="Основной язык">RU</button>
</div>
<div class="fs-stagewrap" data-fs="wrap">
  <div class="fs-rail" data-fs="rail">
    <button type="button" data-fs="layBtn" title="Слои: включить и выключить" aria-haspopup="true">${svg("layers")}</button>
    <button type="button" data-fs="anBtn" title="Место в кадре и длина строки" aria-haspopup="true">${svg("grid")}</button>
    <button type="button" data-fs="bgBtn" title="Фото на фон">${svg("photo")}</button>
    <button type="button" class="fs-fmtbtn" data-fs="fmt" title="Формат кадра">9:16</button>
    <button type="button" class="fs-sfbtn fs-fmtbtn" data-fs="sfBtn" title="SF, спецэффекты: студия, 3D и готовые формы" aria-label="SF, спецэффекты" aria-pressed="false">SF</button>
    <button type="button" class="hidden" data-fs="maskBtn" title="Интерфейс Shorts поверх кадра" aria-label="Интерфейс Shorts поверх кадра" aria-pressed="false">${svg("phone")}</button>
    <button type="button" class="hidden" data-fs="playBtn" title="Проиграть" aria-label="Проиграть">${svg("play")}</button>
  </div>
  <div class="fs-laymenu hidden" data-fs="layMenu" role="menu"></div>
  <div class="fs-anmenu hidden" data-fs="anMenu" aria-label="Место в кадре и длина строки">
    <b data-fs="anTitle">Место в кадре</b>
    <div class="fs-angrid" role="group" aria-label="Девять мест в кадре">${[7, 8, 9, 4, 5, 6, 1, 2, 3].map((n) => `<button type="button" data-an="${n}">${n}</button>`).join("")}</div>
    <label class="fs-sl fs-anlen"><span>Длина строки<b data-fs="anLenVal"></b></span>${track('data-fs="anLen" min="20" max="100" step="1"')}</label>
  </div>
  <div class="fs-hold" data-fs="hold">
  <div class="fs-stage" data-fs="stage">
    <img class="fs-bg hidden" data-fs="bg" alt="" />
    <i class="fs-island" aria-hidden="true"></i>
    <i class="fs-guide v" data-fs="gv"></i><i class="fs-guide h" data-fs="gh"></i>
    <div class="fs-line" data-fs="mainLine">
      <div class="fs-sel" data-layer="main" data-fs="sel">
        <div class="fs-anim" data-fs="anim"><div class="fs-txt" data-fs="txt"></div></div>${HANDLES}
      </div><i class="fs-edge l" data-h="edgeL" data-layer="main"></i><i class="fs-edge r" data-h="edgeR" data-layer="main"></i>
    </div>
    <div class="fs-line tr" data-fs="trLine"><div class="fs-sel" data-layer="tr" data-fs="trSel"><div class="fs-anim" data-fs="trAnim"><div class="fs-txt" data-fs="trTxt"></div></div>${HANDLES}</div><i class="fs-edge l" data-h="edgeL" data-layer="tr"></i><i class="fs-edge r" data-h="edgeR" data-layer="tr"></i></div>
    <div class="fs-line ti" data-fs="tiLine"><div class="fs-sel" data-layer="title" data-fs="tiSel"><div class="fs-anim" data-fs="tiAnim"><div class="fs-txt" data-fs="tiTxt"></div></div>${HANDLES}</div><i class="fs-edge l" data-h="edgeL" data-layer="title"></i><i class="fs-edge r" data-h="edgeR" data-layer="title"></i></div>
    <div class="fs-line tp hidden" data-fs="tpLine"><div class="fs-txt" data-fs="tpTxt" data-drag="topic"></div></div>
    <div class="fs-rec hidden" data-fs="rec" data-drag="rec" aria-hidden="true"></div>
    <div class="fs-logo hidden" data-fs="logo"><img alt="" draggable="false" data-fs="logoImg" /><i class="fs-lh" data-lh></i></div>
    <div class="fs-infopic hidden" data-fs="infoPic" aria-hidden="true"></div>
    <div class="fs-cap hidden" data-fs="cap">${HANDLES}</div>
    <button type="button" class="fs-capgo hidden" data-fs="capGo">Настроить</button>
    <div class="fs-modes" data-fs="modes">
      <button type="button" class="hidden" data-fs="aa" tabindex="-1">Aa</button><button type="button" class="hidden" data-fs="sf" tabindex="-1">SF</button>
      <button type="button" data-al="left" title="Прижать к левому полю"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h9M4 18h13"/></svg></button><button type="button" data-al="center" title="По центру"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7.5 12h9M5.5 18h13"/></svg></button><button type="button" data-al="right" title="Прижать к правому полю"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M11 12h9M7 18h13"/></svg></button>
    </div>
    <div class="fs-mask hidden" data-fs="mask" aria-hidden="true"></div>
    <div class="fs-tl hidden" data-fs="tl" role="slider" aria-label="Время в ролике" tabindex="0"><i class="fs-tlbar"><i data-fs="tlFill"></i></i><i class="fs-tlknob" data-fs="tlKnob"></i></div>
    <i class="fs-mz l" data-fs="mzL"></i><i class="fs-mz r" data-fs="mzR"></i>
    <span class="fs-studio" aria-hidden="true"><i></i>СТУДИЯ ЭФФЕКТОВ</span>
    <span class="fs-hint gone" data-fs="hint"></span>
  </div>
  </div>
</div>
<div class="fs-pop hidden" data-fs="panel" role="dialog">
  <div class="fs-pophead"><b data-fs="popTitle"></b><div class="fs-seg fs-layseg" data-fs="laySeg" role="tablist" aria-label="Какой слой настраивается"></div><button type="button" class="fs-x" data-fs="popClose" aria-label="Скрыть">${svg("close")}</button></div>
  <div class="fs-body">
    <div data-pane="presets">
      <div class="fs-row" data-fs="langRow"><span class="fs-lbl">Язык речи</span><div class="fs-seg" data-fs="langSeg">${Object.entries(LANG_NAMES).map(([k, v]) => `<button type="button" data-l="${k}">${v}</button>`).join("")}</div></div>
      <div class="fs-chips" data-fs="groups"></div>
      <div class="fs-cards" data-fs="cards"></div>
    </div>
    <div data-pane="text" class="hidden">
      <div class="fs-seg fs-wide" data-fs="lookSeg">${LOOK_TABS.map(([k, t]) => `<button type="button" data-lt="${k}">${t}</button>`).join("")}</div>
      <div data-fs="qrBox" class="hidden">
        <div data-qlook="text">
          <div class="fs-row"><span class="fs-lbl">Размер</span><div class="fs-seg" data-fs="qrSize">${QR_SIZES.map(([k, t]) => `<button type="button" data-qs="${k}">${t}</button>`).join("")}</div></div>
          <div data-fs="qrInk"><div class="fs-lbl">Цвет надписей</div>${swatches("qr.ink")}</div>
          <div data-fs="qrArBox"><div class="fs-lbl">Арабский шрифт</div><div class="fs-fonts" data-fs="qrAr"></div></div>
          <div data-fs="qrRuBox"><div class="fs-lbl">Русский шрифт</div><div class="fs-fonts" data-fs="qrRu"></div></div>
          <button type="button" class="fs-reset" data-fs="qrAll">Все настройки QR-кода</button>
          <p class="fs-note">Вид QR-кода один для всех видов.</p>
        </div>
        <div data-qlook="outline"><div class="fs-lbl">Цвет обводки</div>${swatches("qr.rim")}${slider("qr", QR_SL.rimW)}</div>
        <div data-qlook="box"><div class="fs-lbl">Цвет подложки</div>${swatches("qr.plate")}${slider("qr", QR_SL.plateA)}</div>
        <div data-qlook="shadow">${toggle("qr.shOn", "Тень")}<div class="fs-grid" data-fs="qrShBox">${slider("qr", QR_SL.shA)}${slider("qr", QR_SL.shB)}${slider("qr", QR_SL.shX)}${slider("qr", QR_SL.shY)}</div></div>
      </div>
      <div data-look="text">
      <div class="fs-lbl" data-fs="fontsLbl">Шрифт</div>
      <div class="fs-fonts" data-fs="fonts"></div>
      <div data-fs="numBox" class="hidden"><div class="fs-lbl">Номер аята</div><div class="fs-fonts fs-nums" data-fs="nums"></div></div>
      <label class="fs-row fs-arrow hidden" data-fs="arBox"><span class="fs-lbl">Арабские слова</span><select data-fs="arFont"></select></label>
      ${slider("L", ["sizePx", "Размер", 36, 140, 1])}
      <div class="fs-lbl" data-fs="colorLbl">Цвет текста</div>${swatches("L.color")}
      <div data-fs="activeBox"><div class="fs-lbl">Активное слово</div>${swatches("m.activeWordColor")}</div>
      ${slider("fx", ["spacing", "Между буквами", -4, 20, 0.5])}
      <div class="fs-row" data-fs="alignRow"><span class="fs-lbl">Выравнивание текста</span><div class="fs-seg" data-fs="alignSeg"><button type="button" data-al="left">⇤ Слева</button><button type="button" data-al="center">По центру</button><button type="button" data-al="right">Справа ⇥</button></div></div>
      </div>
      <div data-look="outline" class="hidden">
        <div class="fs-lbl">Цвет обводки</div>${swatches("L.outlineColor")}
        ${slider("L", ["outlinePx", "Толщина", 0, 12, 0.5])}
        <div class="fs-lbl">Готовые обводки</div>
        <div class="fs-ochips">${OUTLINE_PRESETS.map((p) => `<button type="button" data-op="${p.id}"><i style="--c:${p.color}"></i>${p.title}</button>`).join("")}</div>
        <p class="fs-note hidden" data-fs="outlineNote">С подложкой обводка не рисуется.</p>
      </div>
      <div data-look="box" class="hidden">
        ${toggle("fx.box", "Подложка под текстом")}
        <div data-fs="boxOpts">
          <div class="fs-lbl">Цвет подложки</div>${swatches("fx.boxColor")}
          ${slider("fx", ["boxOpacity", "Плотность", 0.1, 1, 0.05])}
        </div>
      </div>
      <div data-look="shadow" class="hidden">
        <div data-fs="shadowBox">${toggle("sh.shadow", "Простая тень")}</div>
        <div class="fs-grid">${SHADOW.map((x) => slider("fx", x)).join("")}</div>
        <button type="button" class="fs-reset" data-fs="fxReset">Убрать тень и свечение</button>
      </div>
    </div>
    <div data-pane="tf" class="hidden">
      <div class="fs-tfp" data-fs="tfPresets">${TRANSFORM_PRESETS.map((p) => `<button type="button" data-tp="${p.id}"><span><b>Аа</b></span><small>${p.title}</small></button>`).join("")}</div>
      <div class="fs-legend" aria-label="Рычажки на плашке"><span class="c-y">поворот</span><span class="c-c">размер</span><span class="c-g">ширина и высота</span><span class="c-p">наклоны</span><span class="c-b">3D ↔&#xFE0E;</span><span class="c-v">3D ↕&#xFE0E;</span></div>
      <button type="button" class="fs-reset" data-fs="tfReset">Выровнять текст</button>
      <details class="fs-more"><summary>Тонкие настройки</summary>
        <div class="fs-grid">${TF.map((x) => slider("tf", x)).join("")}
          <div data-fs="posBox">${slider("pos", ["positionX", "Место ←→", 0.1, 0.9, 0.01])}${slider("pos", ["positionY", "Место ↑↓", 0.1, 0.95, 0.01])}</div></div>
      </details>
    </div>
    <div data-pane="anim" class="hidden">
      <div class="fs-anims" data-fs="anims">${ANIMS.map(([k, t, d]) => `<button type="button" data-a="${k}"><span class="fs-ademo"><b class="a-${k}">Аа</b></span><b>${t}</b><small>${d}</small></button>`).join("")}</div>
      <div class="fs-grid">
        <label class="fs-sl" data-fs="animMsBox"><span>Появление<b data-fs="animMsVal"></b></span>${track('data-fs="animMs" min="100" max="1500" step="50"')}</label>
        <label class="fs-sl"><span>Затухание<b data-fs="animOutVal"></b></span>${track('data-fs="animOut" min="0" max="1000" step="50"')}</label>
      </div>
      ${toggle("m.popActiveWord", "Увеличивать активное слово")}
    </div>
    <div data-pane="layers" class="hidden">
      <div class="fs-laylist" data-fs="layList"></div>
      <div class="fs-row" data-fs="trLangRow"><span class="fs-lbl">Язык перевода в примере</span><div class="fs-seg" data-fs="trLangSeg"></div></div>
      <label class="fs-row"><span class="fs-lbl">Где перевод</span><select data-fs="trPlace">${TR_PLACES.map(([v, t]) => `<option value="${v}">${t}</option>`).join("")}</select></label>
    </div>
    <div data-pane="logo" class="hidden">
      <div class="fs-lgtop">
        <span class="fs-lgprev" data-fs="lgPrev"><img alt="" data-fs="lgPrevImg" /></span>
        <div class="fs-lgbtns">
          <label class="fs-lgup"><input type="file" data-fs="lgFile" accept="image/png,image/jpeg,image/webp" /><span data-fs="lgUp">＋ Загрузить логотип</span></label>
          <button type="button" data-fs="lgWm" title="Только знак, белый и полупрозрачный">Водяной знак</button>
          <button type="button" data-fs="lgReset" title="Показать логотип как загружен">Как есть</button>
        </div>
      </div>
      <p class="fs-note fs-lgmsg" data-fs="lgMsg"></p>
      <div data-fs="lgOpts">
        <div class="fs-lgrow"><span class="fs-lbl">Фон</span><div class="fs-seg fs-wide" data-lgk="cut">${LOGO_CUTS.map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join("")}</div></div>
        <div data-fs="lgTintBox"><div class="fs-lgrow"><span class="fs-lbl">Цвет знака</span><div class="fs-seg fs-wide" data-lgk="tint">${LOGO_TINTS.map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join("")}</div></div></div>
        <div class="fs-lgrow"><span class="fs-lbl">Форма</span><div class="fs-seg fs-wide" data-lgk="shape">${LOGO_SHAPES.map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join("")}</div></div>
        <div class="fs-lgrow"><span class="fs-lbl">Подложка</span><div class="fs-seg fs-wide" data-lgk="plate">${LOGO_PLATES.map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join("")}</div></div>
        <div class="fs-lgrow"><span class="fs-lbl">Рамка</span><div class="fs-seg fs-wide" data-lgk="frame">${LOGO_FRAMES.map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join("")}</div></div>
        <label class="fs-tg"><span>Тень</span><input type="checkbox" data-fs="lgShadow" class="switch" /></label>
        <label class="fs-sl"><span>Прозрачность<b data-fs="lgOpVal"></b></span>${track('data-fs="lgOp" min="0.1" max="1" step="0.05"')}</label>
      </div>
    </div>
    <div data-pane="my" class="hidden">
      <div data-fs="myList" class="fs-mylist"></div>
    </div>
    <div data-pane="bg" class="hidden">
      <div class="fs-bgs" data-fs="bgList"></div>
      <p class="fs-note hidden" data-fs="bgNote"></p>
    </div>
  </div>
</div>
<nav class="fs-dock" data-fs="dock">${TABS.map(([k, t]) => `<button type="button" data-tab="${k}">${svg(k)}<span>${t}</span></button>`).join("")}</nav>
<div class="fs-dlg hidden" data-fs="saveDlg" role="dialog" aria-modal="true">
  <div class="fs-dlgbox">
    <b>Сохранить стиль</b>
    <input type="text" maxlength="40" data-fs="saveName" placeholder="Название нового стиля" />
    <div class="fs-dlgbtns"><button type="button" class="fs-pbtn" data-fs="saveCancel">Отмена</button><button type="button" class="fs-pbtn primary" data-fs="saveOk">Сохранить</button></div>
    <div class="fs-into hidden" data-fs="saveInto"></div>
  </div>
</div>`;

let root = null;

/**
 * Open the editor over the page. opts.translationLang(): language of the translation on the page; opts.onClose().
 * opts.sample: {ar, ru, …} text of the example; opts.layers {main, tr} + opts.onLayers(): the page's own line switches.
 * opts.look {id, title, style, save(style), leave(), edited(), reset()}: a ready look of the Quran page is edited, and every
 * change is kept in it; opts.scene: the frame is that page's own card (`scene` in quran/screen.js), opts.at: its moment.
 * opts.fontsOf: the layer whose fonts are open at once («все шрифты» on the card's «Текст»).
 */
export async function openFontStudio(opts = {}) {
  await loadCss();
  if (root) root.remove();
  root = document.createElement("div");
  root.className = "fs";
  root.innerHTML = HTML;
  document.body.append(root);
  document.body.classList.add("noscroll");
  const tg = window.Telegram?.WebApp;
  const haptic = (k = "light") => tg?.HapticFeedback?.impactOccurred?.(k);
  const q = (k) => root.querySelector(`[data-fs="${k}"]`);
  const all = (sel) => [...root.querySelectorAll(sel)];
  // Чей стиль правят. Готовый вид ленты Корана — стиль самого пользователя (Mi 2026-12-24: «он их может менять… как он их
  // отредактировал, так они и сохраняются»): правки пишутся в этот вид (`look.save`), общий стиль человека не меняется. Выбрали
  // свой стиль в «Мои» или сохранили вид под новым именем — дальше правится уже он (`toOwn`).
  let LK = opts.look || null;
  let cell = LK ? { style: fillStyle(clone(LK.style)) } : S;
  const s = () => cell.style;
  let lkSig = "";
  /** Стиль изменился: записать туда, откуда он взят. Перенос текста пальцем у готового вида — настройка кадра, стиль при нём тот же. */
  function keep() {
    if (!LK) return saved();
    const sig = JSON.stringify(cell.style);
    if (sig !== lkSig) { lkSig = sig; LK.save(clone(cell.style)); }
  }
  /** Дальше правится свой стиль; `named` — это сам вид, сохранённый под новым именем. */
  function toOwn(style, named) {
    S.style = clone(style); // правки не должны попадать в сам список «Мои» до «Сохранить»
    if (!LK) return;
    LK = null; cell = S;
    opts.look.leave?.(named);
    SC?.useOwn();
  }
  // Сцена: вместо примера с фотографией в кадре стоит сама карточка вида, текст слоёв рисуется её буквами на её местах.
  const SC = opts.scene || null;
  /** The look of the QR code, one for the user (`opts.qr`): style(), set(patch), all() opens all its settings, fonts. */
  const QR = (SC && opts.qr) || null;
  /** Последний ответ сцены и где на её кадре стоят низы строк слоёв, доли высоты кадра. */
  let shot = null;
  const AT = { main: 0, tr: 0, title: 0 };
  const lang = () => s().mainLang || "ru";
  const V = {
    tab: store.get("tab", "presets"),
    // A page that knows its frame (the Quran page) opens the editor in that frame.
    fmt: FORMATS[opts.format] ? opts.format : store.get("fmt", "9:16"),
    layer: "main",
    // Is the chosen layer shown on its glass plate? A tap on the empty frame takes the plate away.
    // Сцена открывается чистым кадром: он точно как карточка вида (Mi 2026-12-24).
    picked: !opts.scene,
    mode: "aa", // the editor always opens simple; the studio of special effects is entered by its button
    lookTab: "text",
    group: null,
    tick: 0,
    trLang: null,
    scale: 0.3,
    renaming: null,
    photos: [],
    bg: null,
    trY: 0.86,
    // the see-through Shorts interface over the 9:16 frame: off whenever the editor opens
    mask: false,
  };
  /** The reel's timeline (Quran page): {data: {duration, words, phrases}, at: seconds, cur: {ar, tr, i}}. */
  const TL = { data: null, at: 0, cur: null, playing: false, raf: 0, last: { ar: "", tr: "" }, out: { ar: false, tr: false, title: false } };
  if (!FORMATS[V.fmt]) V.fmt = "9:16";
  if (V.tab === "look") V.tab = "text"; // «Эффекты» became a part of «Текст»
  if (!TABS.some(([k]) => k === V.tab)) V.tab = "presets";
  // The Quran page (opts.ayah): its reel always shows the ayah and its translation. With a main language other than
  // Arabic the main layer is the translation's text and the second layer is the ayah, and the reel is drawn the same.
  // A main layer in an Arabic font is made for the ayah too (same rule as ayahIsMain in shared/fonts.ts).
  const ayahMain = () => lang() === "ar" || (has(fontOf(s().font), "ar") && !has(fontOf(s().font), "cyr"));
  const flip = () => Boolean(opts.ayah) && !ayahMain();
  /** Language of the main layer's example. */
  const mainL = () => (opts.ayah && !flip() ? "ar" : lang());
  const trLang = () => {
    if (flip()) return "ar";
    if (opts.ayah) return opts.translationLang?.() || "ru";
    let t = V.trLang || opts.translationLang?.() || (lang() === "ar" ? "ru" : "ar");
    if (!LANG_NAMES[t] || t === lang()) t = lang() === "ar" ? "ru" : "ar";
    return t;
  };
  const lookOf = (id) => S.cat.looks.find((l) => l.id === id);
  const myOf = (styleId) => (styleId?.startsWith("my:") ? S.my.find((m) => `my:${m.id}` === styleId) : null);
  // What a style looks like without the bookkeeping, to tell whether a named style has unsaved changes.
  const sig = (st) => JSON.stringify({ ...st, styleId: "", translation: { ...st.translation, styleId: "" }, title: { ...st.title, styleId: "" } });

  /* ---------- layers: the main line and the translation ---------- */
  const isTr = () => V.layer === "tr";
  /** The title: a layer of its own (the short title of a video, the Quran reel's «Заголовок»). */
  const isTitle = () => V.layer === "title";
  // «Нужно, чтобы любой слой можно было выделить, чтобы у него появилась рамка выделения, и чтобы его можно было настроить
  // в плане цвет, обводка, тень, размер, шрифт» (Mi 2026-12-26). A caption of the scene is drawn by the card itself; what it
  // has now and where a change goes is counted by the scene (`capView`, `capPut`, quran/caplayers.js).
  const isCap = (id = V.layer) => CAPS.includes(id);
  const isQr = () => V.layer === "qr";
  /** A layer whose letters the card draws: its frame is `cap`, not a glass plate under the text. */
  const onCard = () => isCap() || isQr();
  /** The ayah's number and the source: a sign and a footnote with fonts of their own, sized in percent. */
  const isSign = () => V.layer === "num" || V.layer === "src";
  const sub = () => isTr() || isTitle() || onCard();
  /** Where the chosen layer's values are kept. */
  const raw = () => (isTitle() ? s().title : isTr() ? s().translation : s());
  /** The chosen layer as it is drawn ("auto" values of the translation and of the title worked out). */
  const view = () => (isCap() ? SC.capView(V.layer, s()) : isTitle() ? titleLayer(s()) : isTr() ? trLayer(s(), trLang()) : s());
  /** Effects of the chosen layer. A title that still followed the main line gets its own copy once it is worked on. */
  const fx = () => {
    const r = raw();
    if (!r.fx) {
      const v = titleLayer(s());
      r.fx = { ...TF_NEUTRAL, ...v.fx };
      if (r.uppercase === undefined) r.uppercase = Boolean(v.uppercase);
    }
    return r.fx;
  };
  /** The effects as they are drawn. A caption gets its own copy with the first change, not by being chosen. */
  const fxNow = () => (onCard() ? (isCap() ? view().fx : TF_NEUTRAL) : fx());
  /** A change of the chosen layer: its own values, `fx` its effects. */
  function put({ fx: f, ...rest }) {
    if (isCap()) { SC.capPut(V.layer, s(), { ...rest, ...(f ? { fx: f } : {}) }); return; }
    if (f) Object.assign(fx(), f);
    Object.assign(raw(), rest);
  }
  /** The example of the title: the page's own (the Quran page's «Заголовок») or a plain word. */
  // The title's text: typed here (the pencil in «Слои»), else the page's own, else a stand-in. A page that opened the
  // editor takes the typed text into its title field (opts.onTitle); without a page it stays here as the example.
  let titleOwn = opts.onTitle ? null : store.get("title", "") || null, titleEdit = false;
  const titleText = () => (titleOwn ?? opts.sample?.title) || "Заголовок";
  /**
   * «Тема» Корана (Mi 2026-12-17): без ручек — она в виде заголовка, двигается пальцем вместе с местом заголовка (infoG). Те же числа, что в кадре
   * (TOPIC_SCALE, TOPIC_GAP_EM в shared/quran-themes.ts): с заголовком строкой под ним в 0.6 его размера, без — на его месте.
   */
  const paintTopic = (st, k, H, tiB, withTitle) => {
    const tp = infoLayers().find((x) => x.id === "topic");
    const line = q("tpLine"), txt = q("tpTxt"), text = tp?.on() ? tp.text?.() : "";
    line.classList.toggle("hidden", !text);
    if (!text) return;
    const tl = titleLayer(st), px = withTitle ? Math.max(30, Math.round(tl.sizePx * 0.6)) : tl.sizePx;
    const outline = withTitle ? Math.round(tl.outlinePx * (px / tl.sizePx) * 10) / 10 : tl.outlinePx;
    paintTitle(txt, { ...st, title: { ...st.title, sizePx: px, outlinePx: outline } }, k, text, /[\u0600-\u06FF]/.test(text) ? "ar" : "ru");
    const ti = q("tiLine");
    line.style.left = ti.style.left; line.style.width = ti.style.width; line.style.textAlign = ti.style.textAlign;
    // Under the title's text as it stands (its plate and stretch moved it a little off its line's box), without the
    // half-leading of both lines (line-height 1.25): libass puts the line boxes edge to edge, then the gap.
    if (withTitle) {
      const r = q("tiTxt").getBoundingClientRect(), top0 = line.offsetParent.getBoundingClientRect().top;
      line.style.bottom = ""; line.style.top = `${r.bottom - top0 - 0.125 * tl.sizePx * k + (Math.round(px * 0.2) - 0.125 * px) * k}px`;
    }
    else { line.style.top = ""; line.style.bottom = `${tiB}px`; }
    txt.style.transform = lineTransform(tl.fx, k, txt.offsetHeight);
  };
  function setTitle(v) {
    titleOwn = v.slice(0, 80);
    if (opts.onTitle) opts.onTitle(titleOwn); else store.set("title", titleOwn);
    if (titleOwn.trim() && !layerOn("title")) { setLayerOn("title", true); changed({ refill: true, look: false }); }
    else draw();
  }
  const PEN = (what, label) => `<button type="button" class="fs-pen" data-pen="${what}" aria-label="${label}">${svg("pen")}</button>`;
  const titleInput = () => (titleEdit ? `<input type="text" class="fs-tiin" data-tiin maxlength="80" enterkeyhint="done" placeholder="Текст заголовка" value="${esc((titleOwn ?? opts.sample?.title) || "")}" />` : "");
  /** The pencil of the title row and its field, in the drop-down and in the «Слои» panel alike. */
  function bindTitleEdit(box, again) {
    const pen = box.querySelector('[data-pen="title"]'), inp = box.querySelector("[data-tiin]");
    if (pen) pen.onclick = (e) => {
      e.stopPropagation();
      haptic();
      titleEdit = !titleEdit;
      if (titleEdit) setLayer("title", { quiet: true });
      again();
      box.querySelector("[data-tiin]")?.focus();
    };
    if (!inp) return;
    inp.onclick = (e) => e.stopPropagation();
    inp.oninput = () => {
      setTitle(inp.value);
      box.querySelectorAll("[data-tisub]").forEach((x) => (x.textContent = titleSub()));
    };
    inp.onkeydown = (e) => { if (e.key === "Enter") { titleEdit = false; inp.blur(); again(); } };
  }
  const titleSub = () => (titleOwn ?? opts.sample?.title)?.trim() || "Название ролика";
  const titleLang = () => (/[\u0600-\u06FF]/.test(titleText()) ? "ar" : lang() === "ar" ? "ru" : lang());
  /** Whose letters a caption has: the reciter's name as the style says, the label and the topic as they are written now. */
  const capLang = () => {
    if (V.layer === "rec") return s().reciter.lang === "ru" ? "ru" : "ar";
    const t = isCap() && !isSign() ? stage.querySelector(`.fs-scene .txt [data-k="${V.layer}"]`)?.textContent || "" : "";
    return /[\u0600-\u06FF]/.test(t) ? "ar" : /[\u0400-\u04FF]/.test(t) || !t ? "ru" : "en";
  };
  const layerLang = () => (onCard() ? capLang() : isTitle() ? titleLang() : isTr() ? trLang() : mainL());
  const selEl = () => q(onCard() ? "cap" : isTitle() ? "tiSel" : isTr() ? "trSel" : "sel");
  /** The translation becomes a layer of its own, starting from where it is drawn now. */
  function trFree() {
    const t = s().translation;
    if (t.place === "free") return t;
    const g = SC?.pairDrag("tr");
    if (g) { putPair(g.still()); return t; }
    t.positionX = s().positionX ?? 0.5;
    t.positionY = r3(clamp(SC ? AT.tr : V.trY, 0.1, 0.95));
    if (s().lineW !== undefined) t.lineW = s().lineW; // it leaves with the room it had
    delete t.gap;
    t.place = "free";
    return t;
  }
  /** Перевод стоит при аяте (под ним или над ним), а не своим местом. */
  const tied = () => s().translation.place !== "free";
  /**
   * Места аята и перевода в стиль (ответ `pairDrag` в quran/frame.js): каждый стоит сам, `near` и `pair` помнят, как близко
   * их поставили. Свой стиль хранит место аята без общего сдвига своих стилей (`dy`), у готового вида этот сдвиг уходит в место.
   */
  function putPair(r) {
    const st = s(), t = st.translation, fl = flip(), y = (v) => r4(clamp(v, 0.1, 0.95));
    if (tied()) { t.positionX = st.positionX ?? 0.5; if (st.lineW !== undefined) t.lineW = st.lineW; else delete t.lineW; }
    if (LK) SC.setDy(0, true);
    const ar = y(r.ar - SC.dy()), tr = y(r.tr);
    st.positionY = fl ? tr : ar; t.positionY = fl ? ar : tr;
    t.place = "free";
    for (const k of ["gap", "near", "pair"]) delete t[k];
    if (r.near !== undefined) t.near = r.near;
    if (r.pair) t.pair = (r.pair === "above") !== fl ? "above" : "below";
  }
  /**
   * Свой стиль с текстом по центру держит середину блока в себе (`deco.centerY`): сдвиг кадра (`dy`) у своих стилей общий,
   * и перенос в одном двигал бы текст всех. У вида с окном в 4:5 и 1:1 середина всегда посередине кадра, там остаётся сдвиг.
   */
  const ownMid = () => { const d = s().deco || {}, [W, H] = FORMATS[V.fmt]; return !LK && shot.centered && (H / W >= 1.6 || !(d.barTop || d.barBottom || d.shade)); };
  /** Блок аята с переводом при нём: ответ `(dy) => …` ставит его, куда его сдвинули (сдвиг кадра от места вида, как на карточке). */
  function blockAt() {
    const o = !tied() && flip() ? s().translation : s(), y0 = o.positionY, dy0 = SC.dy(), mid0 = ownMid() ? s().deco.centerY ?? 0.5 : null, byDy = LK || shot.centered;
    return (dy) => {
      if (mid0 !== null) s().deco = { ...s().deco, centerY: r4(clamp(mid0 + dy - dy0, 0.2, 0.8)) };
      else if (byDy) SC.setDy(dy, true);
      else o.positionY = r4(clamp(y0 + dy - dy0, 0.1, 0.95));
    };
  }
  /**
   * Аят или перевод ролика ведут отдельно от другого (Mi 2026-12-26): `to(d)` ставит слой, куда пришёл палец (d — ход, доля
   * высоты кадра; exact — без магнита), другой стоит на месте. Аят с переводом, который стоит при нём, едет с ним вместе.
   */
  function carry() {
    const g = SC.pairDrag(role(V.layer) === "tr" ? "tr" : "ar"), block = g && blockAt();
    let r = null;
    return g && {
      both: g.both,
      to(d, exact) { r = g.to(d, exact); if (r.dy !== undefined) block(r.dy); else putPair(r); return r; },
      /** Палец отпустили. */
      end() {
        if (!r || r.dy !== undefined) return;
        r = g.end(r); putPair(r);
        // Пара снова там, где её держит вид с блоком по центру: блок опять встаёт по центру каждого текста.
        const st = s(), t = st.translation;
        if (!r.pair || !st.deco?.center || (t.positionX ?? 0.5) !== (st.positionX ?? 0.5) || t.lineW !== st.lineW) return;
        const was = clone(t);
        t.place = t.pair;
        for (const k of ["near", "pair"]) delete t[k];
        if (r.pair === "above") t.gap = 0;
        const h = g.home(r, st);
        if (!h) { st.translation = was; return; }
        draw(); blockAt()(h.dy);
      },
    };
  }
  /** Низ строки выбранного слоя — на высоту y кадра. */
  function putY(y) {
    if (!SC) own().positionY = r3(y);
    else if (isTitle()) { SC.home("head"); s().title.positionY = r4(clamp(y, 0.05, 0.95)); }
    else carry()?.to(y - AT[V.layer], true);
  }
  /** Размер букв выбранного слоя, каким он виден: длинный текст кадр уменьшает, и ручка размера тянет от видимого. */
  const sizeNow = () => {
    if (isQr()) return QR.style().size === "s" ? 4 : QR.style().size === "l" ? 6 : 5; // px of a module of the code
    const px = view().sizePx, seen = SC && shot && !isCap() && !isTitle() ? shot.px[role(V.layer) === "tr" ? "tr" : "ar"] : 0;
    return seen > 0 ? Math.min(px, seen) : px;
  };
  /** Where the chosen layer sits now (for the translation: where it is drawn, whatever its place). */
  const posView = () => {
    if (onCard()) return { x: 0.5, y: 0.5 }; // the card keeps the places of its captions
    if (SC) return { x: roomOf(V.layer).x, y: AT[V.layer] };
    if (isTitle()) return { x: s().title.positionX, y: s().title.positionY };
    if (!isTr()) return { x: s().positionX ?? 0.5, y: s().positionY };
    const t = s().translation;
    return t.place === "free" ? { x: t.positionX, y: t.positionY } : { x: s().positionX ?? 0.5, y: V.trY };
  };
  /** The room of a layer's lines as it is drawn: its middle and width (parts of the frame; width absent = the old rule). */
  const roomOf = (id) => {
    const st = s(), t = st.translation;
    if (id === "title") return { x: st.title.positionX, w: st.title.lineW };
    if (id === "tr" && t.place === "free") return { x: t.positionX, w: t.lineW };
    return { x: st.positionX ?? 0.5, w: st.lineW };
  };
  /** The shortest line the chosen layer may have, as a part of the frame: its longest word has to fit. */
  const minLine = () => {
    const el = q(ANIM_EL[V.layer]), keep = el.style.width;
    el.style.width = "min-content"; el.classList.add("fs-min");
    const w = el.offsetWidth;
    el.style.width = keep; el.classList.remove("fs-min");
    // the letters are drawn stretched (scaleX), and so is the longest word
    return clamp((w / V.scale) * ((fx().scaleX ?? 100) / 100) * 1.02 / FORMATS[V.fmt][0] + 0.01, 0.2, 1);
  };
  /** Which row of the 3×3 places the chosen layer stands in, and where its top and middle are (parts of the frame). */
  const rowNow = () => {
    const pv = posView(), b = blockOf(), an = anchorOf(raw().align, pv.x, b.w, pv.y, b.h);
    return { row: an >= 7 ? "top" : an >= 4 ? "mid" : "bot", top0: pv.y - b.h, mid0: pv.y - b.h / 2, y0: pv.y };
  };
  /**
   * After the height of the block changed: a block put at the top keeps its top, one in the middle its middle
   * (the anchor point stays), any other grows upwards from its bottom as before; none leaves the frame at the top.
   */
  function holdRow(row, top0, mid0, y0) {
    if (SC) {
      // Блок по центру и перевод, стоящий при аяте, кадр ставит сам, у остальных слоёв место держится так же.
      if (!isTitle() && (shot.centered || (role(V.layer) === "tr" && (tied() || s().translation.pair)))) return;
      const h = blockOf().h, y = row === "top" ? top0 + h : row === "mid" ? mid0 + h / 2 : y0;
      if (Math.abs(y - AT[V.layer]) > 0.001) { putY(y); draw(); }
      return;
    }
    const o = own(), h = blockOf().h, lo = isTitle() ? 0.05 : 0.1;
    let y = row === "top" ? top0 + h : row === "mid" ? mid0 + h / 2 : o.positionY;
    y = r3(clamp(Math.max(y, h + 0.01), lo, 0.95));
    if (y !== o.positionY) { o.positionY = y; draw(); }
  }
  /** Where the chosen layer keeps its place. */
  // На сцене слой, у которого сейчас нет соседа, остаётся в общей с ним комнате строк.
  const own = () => (isTitle() ? s().title : isTr() ? (SC && tied() && !SC.pairDrag("tr")?.both ? s() : trFree()) : s());
  /** The chosen layer is no longer its ready look. */
  const unlook = () => {
    if (onCard()) return;
    if (isTitle()) s().title.styleId = "";
    else if (isTr()) s().translation.styleId = "";
    else if (!s().styleId.startsWith("my:")) s().styleId = "";
  };
  /**
   * The size of the letters of the chosen layer. The room of its lines grows and shrinks with them (the owner's rule:
   * the plate follows the size of the font), around the anchor point. `from` = the size and the sides of the room
   * when a gesture began, so a long pull does not add up rounding. A translation tied to the main text lives in the
   * room of the main text, which is left alone.
   */
  const setSize = (v, from) => {
    if (isQr()) { const size = v < 4.5 ? "s" : v < 5.5 ? "m" : "l"; if (size !== QR.style().size) { QR.set({ size }); haptic(); } return; }
    // (a caption of one line grows until it is as wide as the frame's row)
    if (isCap()) { put({ sizePx: Math.min(v, SC.capMax(V.layer, SC.capSize[V.layer][1])) }); return; }
    const W = FORMATS[V.fmt][0], room = roomOf(V.layer), box = lineBox(room.x, room.w, W);
    const base = from ?? { size: sizeNow(), L: box.left / W, R: (box.left + box.width) / W };
    const n = Math.round(clamp(v, isTitle() || isTr() ? 24 : 36, 140));
    if (isTitle()) s().title.sizePx = n; else if (isTr()) s().translation.sizePx = n; else s().sizePx = n;
    if (!(base.size > 0) || (isTr() && s().translation.place !== "free")) return;
    const r = scaleRoom(raw().align, base.L, base.R, n / base.size), o = own();
    o.positionX = r3(clamp((r.L + r.R) / 2, 0.1, 0.9));
    o.lineW = r3(clamp(r.R - r.L, 0.2, 1));
  };
  /** A layer can be switched off: then it is not drawn in the example nor in the videos. One of the two always stays. */
  // A page with its own switches for the two lines (the Quran page: «Аят на арабском», «Перевод смыслов») owns them:
  // the editor opens with them and a tick here moves the switch there. The saved style keeps its own layers, so the
  // other pages (Видео, Текст) are not changed by it.
  const P = opts.layers ? { main: opts.layers.main !== false, tr: opts.layers.tr !== false, ...(typeof opts.layers.title === "boolean" ? { title: opts.layers.title } : {}) } : null;
  // The page's switches are for the ayah (main) and the translation (tr), whichever layer shows them here.
  const pk = (id) => (flip() ? (id === "tr" ? "main" : "tr") : id);
  // What a layer is for the reel: in a Quran reel the ayah is the main text and the other line its translation,
  // whichever of the two layers of the style holds it. Names, hints and the order of the rows follow that.
  const role = (id) => (id === "main" || id === "tr" ? pk(id) : id);
  const layOrder = () => (flip() ? ["tr", "main", "title"] : ["main", "tr", "title"]);
  /** The name a layer goes by: in a Quran reel the main text is called what it is, «Аят». */
  const layName = (id) => (opts.ayah && role(id) === "main" ? "Аят" : LAYER_SHORT[role(id)]);
  // The Quran page has its own «Заголовок» switch (Mi 2026-12-13: the editor showed a title the reel didn't have).
  const layerOn = (id) => (id === "logo" ? lgOn() : id === "rec" ? recOn() : isCap(id) || id === "qr" ? Boolean(infoOf(id)?.on()) : id === "title" ? (P && "title" in P ? P.title : s().title.on !== false) : P ? P[pk(id)] : id === "tr" ? s().translation.on !== false : s().mainOn !== false);
  function setLayerOn(id, on) {
    if (id === "rec") { opts.reciter.onToggle(on); return; }
    if (isCap(id) || id === "qr") { infoOf(id)?.onToggle(on); return; }
    // The title is an extra: it goes on and off by itself, the two lines of text keep at least one of them.
    if (id === "title") {
      if (P && "title" in P) { P.title = on; opts.onLayers?.({ ...P }); if (on) s().title.on = true; } else s().title.on = on;
      return;
    }
    if (P) P[pk(id)] = on;
    else if (id === "tr") s().translation.on = on; else s().mainOn = on;
    const other = id === "tr" ? "main" : "tr";
    if (!on && !layerOn(other)) setLayerOn(other, true);
    if (P) opts.onLayers?.({ ...P });
  }
  /** The example: the page's own text (the chosen ayah and its translation) or the ayah 2:152. */
  // On the timeline (the Quran page) the example is what the reel shows at that moment: the part of the ayah and
  // its translation; an empty line is hidden then (the ayah leaves while the narrator reads, Mi 2026-12-11).
  const now = () => (TL.data ? TL.cur : null);
  const sample = (L) => {
    const n = now();
    if (n && (L === "ar" || L === opts.translationLang?.())) return L === "ar" ? n.ar : n.tr;
    return opts.sample?.[L] || AYAH[L];
  };
  /** Text of the main layer: on the Quran page with a non-Arabic main language it is the chosen translation. */
  const mainText = () => {
    const n = now();
    if (n) return flip() ? n.tr : n.ar;
    return (flip() && opts.sample?.[opts.translationLang?.()]) || sample(mainL());
  };
  /** Every layer of the frame that may be chosen, in the order of the lists: the texts, the captions of the card, the logo. */
  const infoOf = (id) => infoLayers().find((x) => x.id === id);
  const capIds = () => (SC ? [...CAPS.filter((id) => (id === "rec" ? opts.reciter : infoOf(id))), ...(QR && infoOf("qr") ? ["qr"] : [])] : []);
  const works = (id, tab) => PANES_OF[id].split(" ").includes(tab);
  /** What the panel works on: the logo has its own choice (`logoPick`). */
  const nowOn = () => (logoPicked() ? "logo" : V.layer);
  function setLayer(layer, { quiet = false } = {}) {
    logoPick(false);
    // Choosing a layer that is switched off switches it on.
    if (!layerOn(layer)) { setLayerOn(layer, true); keep(); }
    if (V.layer === layer && V.picked && !quiet) return;
    V.picked = true;
    V.layer = layer;
    V.group = null;
    tg?.HapticFeedback?.selectionChanged?.();
    draw(); // first: a caption that has just been switched on is measured where it stands
    fillPanes();
    head();
    // The open panel cannot work on this layer: «Текст» can on any.
    if (V.open === "logo" || (["presets", "tf", "anim"].includes(V.open) && !works(layer, V.open))) showTab("text");
    else if (V.open === "presets") renderCards();
    fitStage();
  }

  /* ---------- open / close ---------- */
  function close() {
    clearInterval(timer);
    TL.playing = false;
    voiceStop();
    ro?.disconnect();
    releaseBack();
    SC?.unmount();
    root.remove();
    root = null;
    document.body.classList.remove("noscroll");
    opts.onClose?.();
  }
  q("close").onclick = close;
  const releaseBack = pushBack(close);

  /**
   * A change by hand. A change of the look (font, colours, effects) means the layer is no longer its ready look;
   * moving, resizing and bending keep the look chosen. A named style stays named but shows «есть изменения».
   */
  /** Any change by hand turns «Стандартный» into the last look; the standard itself stays as it is. */
  function leaveStd() { if (s().styleId === STD_ID) s().styleId = ""; }
  function changed({ refill = false, cards = false, look = true } = {}) {
    if (look) unlook();
    leaveStd();
    keep();
    if (refill) fillPanes();
    if (cards) renderCards();
    draw();
    head();
    fitStage();
  }

  /* ---------- header: which style, which layer, saved or not ---------- */
  function head() {
    const st = s();
    const my = LK ? null : myOf(st.styleId);
    const look = lookOf(st.styleId);
    const std = st.styleId === STD_ID;
    q("name").textContent = LK ? LK.title : std ? STD_NAME : my ? `⭐ ${my.name}` : look ? look.title : "Последний вариант";
    const dirty = Boolean(my) && sig(fillStyle(my.style)) !== sig(st);
    q("sub").textContent = dirty ? "Есть изменения · нажмите «Сохранить»" : `${layName(V.layer)}${onCard() && !(isCap() && view().font) ? "" : ` · ${fontOf(view().font).label}`}${my ? "" : " · сохраняется само"}`;
    q("update").classList.toggle("hidden", !dirty);
    q("lang").classList.toggle("hidden", Boolean(LK)); // у готового вида главная строка — аят
    // Which layer the panel works on: every layer that is switched on, in sight, one tap away (it was a chip that went round them).
    // Only the layers this panel can change; with many of them the row is swiped sideways, the chosen one is always in sight.
    const seg = q("laySeg"), cur = nowOn(), tab = V.open === "logo" ? "text" : V.open;
    const list = [...layOrder(), ...capIds(), ...(lgOn() ? ["logo"] : [])].filter((id) => (layerOn(id) || id === cur) && (!tab || !PANES_OF.main.includes(tab) || works(id, tab)));
    const html = list.map((id) => `<button type="button" role="tab" data-ls="${id}" aria-selected="${id === cur}" class="${id === cur ? "on" : ""}">${layName(id)}</button>`).join("");
    if (seg._html !== html) { seg._html = html; seg.innerHTML = html; seg._at = ""; }
    // (the row has a width only when the panel is open; a row the finger has scrolled is left alone)
    if (seg._at === cur || !seg.clientWidth) return;
    seg._at = cur;
    const on = seg.querySelector(".on");
    if (on) seg.scrollLeft = on.offsetLeft - (seg.clientWidth - on.offsetWidth) / 2;
    segMore();
  }
  /** A layer row that goes on past its side fades out there, so it is seen that there is more. */
  const segMore = () => {
    const seg = q("laySeg");
    seg.classList.toggle("moreL", seg.scrollLeft > 4);
    seg.classList.toggle("moreR", seg.scrollWidth - seg.clientWidth - seg.scrollLeft > 4);
  };
  q("laySeg").addEventListener("scroll", segMore, { passive: true });
  q("laySeg").onclick = (e) => {
    const b = e.target.closest("[data-ls]");
    if (!b) return;
    haptic();
    if (b.dataset.ls === "logo") { logoPick(true); showTab("logo"); } else setLayer(b.dataset.ls);
  };
  q("update").onclick = async () => {
    const my = myOf(s().styleId);
    if (!my) return;
    q("update").disabled = true;
    try {
      S.my = await S.api(`/text-presets/${encodeURIComponent(my.id)}`, { method: "PUT", body: JSON.stringify({ style: s() }) });
      tg?.HapticFeedback?.notificationOccurred?.("success");
      head();
      renderMy();
    } catch (e) { alertMsg(`Не сохранилось: ${e.message}`); } finally { q("update").disabled = false; }
  };
  const dlg = (on) => q("saveDlg").classList.toggle("hidden", !on);
  q("saveAs").onclick = () => {
    const my = LK ? null : myOf(s().styleId), look = LK || lookOf(s().styleId);
    q("saveName").value = my ? `${my.name} 2` : look ? `${look.title} (мой)` : "";
    // «Сохранить в своём пресете, в других пресетах в своих» (Mi 2026-12-24): the look can go into any of the own styles.
    q("saveInto").classList.toggle("hidden", !S.my.length);
    q("saveInto").innerHTML = S.my.length ? `<span class="fs-lbl">Или заменить мой стиль</span><div class="fs-ochips">${S.my.map((m) => `<button type="button" data-into="${esc(m.id)}">${esc(m.name)}</button>`).join("")}</div>` : "";
    dlg(true);
    setTimeout(() => q("saveName").focus(), 50);
  };
  q("saveCancel").onclick = () => dlg(false);
  q("saveDlg").onclick = (e) => { if (e.target === q("saveDlg")) dlg(false); };
  q("saveName").addEventListener("keydown", (e) => { if (e.key === "Enter") q("saveOk").click(); });
  /** The look as it stands becomes the own style `id` (a new one right after it was made, or one that is overwritten). */
  function nowOwn(style, id) {
    toOwn({ ...style, styleId: `my:${id}` }, true);
    SC?.dropPut(id); // места с карточки заменённого стиля больше не его
    saved();
    if (SC) { fillPanes(); draw(); }
    q("saveName").blur();
    dlg(false);
    tg?.HapticFeedback?.notificationOccurred?.("success");
    head();
    renderMy();
  }
  q("saveOk").onclick = async () => {
    const name = q("saveName").value.trim();
    if (!name) return q("saveName").focus();
    q("saveOk").disabled = true;
    try {
      const style = LK ? asOwn() : s();
      const list = await S.api("/text-presets", { method: "POST", body: JSON.stringify({ name, style }) });
      S.my = list;
      nowOwn(style, list[0].id);
    } catch (e) { alertMsg(`Не сохранилось: ${e.message}`); } finally { q("saveOk").disabled = false; }
  };
  q("saveInto").onclick = async (e) => {
    const m = S.my.find((x) => x.id === e.target.closest("[data-into]")?.dataset.into);
    if (!m || !(await confirmMsg(`Заменить стиль «${m.name}» тем, что сейчас в кадре?`))) return;
    try {
      const style = LK ? asOwn() : s();
      S.my = await S.api(`/text-presets/${encodeURIComponent(m.id)}`, { method: "PUT", body: JSON.stringify({ style }) });
      nowOwn(style, m.id);
    } catch (err) { alertMsg(`Не сохранилось: ${err.message}`); }
  };
  /** Готовый вид под новым именем — свой стиль: места, которые держал кадр вида, переходят в сам стиль, текст не сдвигается. */
  function asOwn() {
    if (!SC) return s();
    const st = clone(s());
    // Блок по центру остаётся по центру, только середина у него теперь своя: при любой длине аята он стоит, как в виде.
    if (shot.centered) st.deco.centerY = r4(clamp(shot.mid, 0.2, 0.8));
    else st.positionY = r4(clamp(tied() && st.translation.place === "below" && layerOn("tr") ? AT.tr : AT.main, 0.1, 0.95));
    if (layerOn("title")) st.title.positionY = r4(clamp(AT.title, 0.05, 0.95));
    return st;
  }
  function alertMsg(t) { if (tg?.showAlert) tg.showAlert(t); else console.warn(t); }

  /* ---------- pop-up panels over the frame, opened from the dock ---------- */
  const TITLES = { ...Object.fromEntries(TABS.map(([k, , t]) => [k, t])), bg: "Фото на фон", logo: "Логотип" };
  all("[data-tab]").forEach((b) => (b.onclick = () => (V.open === b.dataset.tab ? hidePop() : showTab(b.dataset.tab))));
  q("popClose").onclick = () => hidePop();
  // A tap beside the panel closes it too, so there is no need to aim at the cross. The text and its handles,
  // the dock and the tools around the frame keep working with the panel open.
  q("wrap").addEventListener("pointerdown", (e) => {
    if (V.open && !infoG && !e.target.closest("[data-layer], [data-fs=modes], [data-fs=rail], [data-fs=layMenu], [data-fs=anMenu], [data-fs=logo], [data-fs=cap]")) hidePop();
  });
  function hidePop() {
    V.open = null;
    q("panel").classList.add("hidden");
    placeCap();
    all("[data-tab]").forEach((b) => b.classList.remove("on"));
    modes();
    fitStage();
  }
  function showTab(t) {
    // «Текст» of the chosen logo is the logo's own panel; a panel that has nothing for the chosen caption works on the text.
    if (t === "text" && logoPicked()) t = "logo";
    V.open = t;
    const other = ["presets", "tf", "anim"].includes(t) && !works(V.layer, t);
    if (other) V.layer = layOrder().find((id) => layerOn(id)) || "main";
    if (t !== "bg" && t !== "logo") { V.tab = t; store.set("tab", t); }
    // The studio hides the photo: picking one there showed nothing (the editor leaves the studio first).
    if (t === "bg" && V.mode === "sf") { setMode("aa"); draw(); }
    // The «Форма» panel works with the handles of the «SF» mode.
    if (t === "tf") setMode("sf");
    if (t === "tf" || other || (SC && !V.picked && ["presets", "text", "anim"].includes(t))) { logoPick(false); V.picked = true; draw(); }
    if (other) fillPanes();
    placeCap();
    q("panel").classList.remove("hidden");
    q("panel").classList.toggle("tall", t === "logo"); // every setting of the logo in sight at once
    q("popTitle").textContent = TITLES[t] || "";
    // A panel that works on one layer shows the layers instead of its name (the dock already says which panel it is).
    const whole = ["layers", "my", "bg"].includes(t) || (t === "logo" && !logoPicked());
    q("laySeg").classList.toggle("hidden", whole);
    q("popTitle").classList.toggle("hidden", !whole);
    all("[data-tab]").forEach((b) => b.classList.toggle("on", b.dataset.tab === (t === "logo" && logoPicked() ? "text" : t)));
    all("[data-pane]").forEach((p) => p.classList.toggle("hidden", p.dataset.pane !== t));
    root.querySelector(".fs-body").scrollTop = 0;
    root.querySelector(`.fs-dock [data-tab="${t}"]`)?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
    modes();
    if (t === "presets") renderCards();
    if (t === "my") renderMy();
    if (t === "layers") renderLayers();
    if (t === "bg") renderBg();
    if (t === "logo") renderLogoPane();
    head();
    fitStage();
  }

  /* ---------- «Aa» and «SF»: the two modes of the glass plate ---------- */
  function setMode(m) {
    V.mode = m;
    store.set("mode", m);
    modes();
  }
  function modes() {
    root.classList.toggle("sf", V.mode === "sf");
    q("aa").classList.toggle("on", V.mode === "aa" && V.open === "text");
    q("sf").classList.toggle("on", V.mode === "sf");
    q("sfBtn").classList.toggle("on", V.mode === "sf");
    q("sfBtn").setAttribute("aria-pressed", String(V.mode === "sf"));
  }
  // «Aa»: the simple plate (size, rotation) and the look of the letters.
  q("aa").onclick = () => {
    haptic();
    if (V.mode === "aa" && V.open === "text") return hidePop();
    setMode("aa");
    showTab("text");
  };
  // «SF»: the plate grows its shape handles; the panel offers ready shapes.
  q("sf").onclick = () => {
    haptic();
    if (V.mode === "sf") { setMode("aa"); if (V.open === "tf") hidePop(); else draw(); return; }
    showTab("tf");
  };
  // The same switch stands in the left column, under the format: into the studio and back.
  q("sfBtn").onclick = q("sf").onclick;

  /* ---------- toolbar ---------- */
  q("fontBtn").onclick = () => { V.lookTab = "text"; fillPanes(); showTab("text"); root.querySelector(".fs-fonts .on")?.scrollIntoView({ block: "nearest", inline: "center" }); };
  q("colBtn").onclick = () => { V.lookTab = "text"; fillPanes(); showTab("text"); };
  q("italic").onclick = () => { put({ fx: { slant: fxNow().slant ? 0 : 12 } }); haptic(); changed({ refill: true, look: false }); };
  q("caps").onclick = () => { if (isCap()) put({ uppercase: !view().uppercase }); else { fx(); raw().uppercase = !raw().uppercase; } haptic(); changed({ refill: true }); };
  q("lang").onclick = () => { const order = ["ru", "en", "ar"]; setLang(order[(order.indexOf(lang()) + 1) % 3]); };
  q("fmt").onclick = () => {
    const order = Object.keys(FORMATS);
    V.fmt = order[(order.indexOf(V.fmt) + 1) % order.length];
    store.set("fmt", V.fmt);
    haptic();
    layout();
  };
  /* ---------- layers: one list of ticks, in the drop-down beside the frame and in the «Слои» panel ---------- */
  // A tick switches a layer on or off (the same in the reels), a tap on the name of a text layer chooses it.
  const TICK = (on, attr = "") => `<i class="fs-chk${on ? " on" : ""}"${attr}></i>`;
  function layRows() {
    const st = s(), look = { main: st, tr: trLayer(st, trLang()), title: titleLayer(st) };
    return layOrder().map((id) => {
      const on = layerOn(id), l = look[id];
      const sub = id === "title" ? `<small data-tisub>${esc(titleSub())}</small>` : `<small>${esc(fontOf(l.font).label)} · ${Math.round(l.sizePx)}</small>`;
      return `<div class="fs-lm${V.layer === id && on && !logoPicked() ? " cur" : ""}${on ? "" : " off"}" data-lm="${id}" role="menuitemcheckbox" aria-checked="${on}">${TICK(on, ` data-chk="${id}"`)}<span><b>${layName(id)}</b>${sub}</span>${id === "title" ? PEN("title", "Вписать заголовок") : ""}</div>${id === "title" ? titleInput() : ""}`;
    }).join("") + recRow() + infoRows() + logoRow() + modeRows();
  }
  function renderLayRows(box, headHtml = "") {
    box.innerHTML = headHtml + layRows();
    bindLogoRow(box, layAgain);
    bindTitleEdit(box, layAgain);
    bindRecRow(box, layAgain);
    bindInfoRows(box, layAgain);
    box.querySelectorAll("[data-mode]").forEach((el) => (el.onclick = () => {
      const m = opts.modes(), k = el.dataset.mode;
      if (k === "hl" && !m.hlCan) return;
      haptic();
      opts.onModes?.({ hl: m.hl, learn: m.learn, [k]: !m[k] });
      layAgain();
      loadTimeline();
    }));
    box.querySelectorAll("[data-lm]:not([data-lg])").forEach((el) => (el.onclick = (e) => {
      const id = el.dataset.lm;
      haptic();
      if (e.target.closest("[data-chk]")) {
        setLayerOn(id, !layerOn(id));
        changed({ refill: true, look: false });
      } else setLayer(id, { quiet: true });
      layAgain();
    }));
  }
  const renderLayMenu = () => renderLayRows(q("layMenu"), "<b>Слои</b>");
  const renderLayers = () => renderLayRows(q("layList"));
  /** The lists in sight are drawn anew. While the title is being typed, its field stays as it is: only the ticks follow. */
  function layAgain() {
    for (const [box, shown, again] of [[q("layMenu"), !q("layMenu").classList.contains("hidden"), renderLayMenu], [q("layList"), V.open === "layers", renderLayers]]) {
      if (!shown) continue;
      if (box.contains(document.activeElement) && document.activeElement.matches("[data-tiin]")) {
        box.querySelectorAll("[data-lm]:not([data-lg])").forEach((el) => {
          const on = layerOn(el.dataset.lm);
          el.classList.toggle("off", !on);
          el.querySelector(".fs-chk").classList.toggle("on", on);
        });
      } else again();
    }
  }
  // «Чтец» (Mi 2026-12-13): the reciter's name of a Quran reel is a layer with its tick, the page's own switch
  // (opts.reciter: on(), ar, ru, onToggle). Its look and place come from the style (style.reciter); it is dragged up and down by hand (infoG).
  const recOn = () => Boolean(opts.reciter?.on());
  const recName = () => (s().reciter.lang === "ru" ? opts.reciter.ru : opts.reciter.ar) || "";
  function recRow() {
    if (!opts.reciter) return "";
    const on = recOn(), name = recName();
    return `<div class="fs-lm${on ? "" : " off"}${curRow("rec")}" data-rc role="menuitemcheckbox" aria-checked="${on}">${TICK(on, " data-chk")}<span><b>Чтец</b>${name ? `<small>${esc(name)}</small>` : ""}</span></div>`;
  }
  function bindRecRow(box, again) {
    const el = box.querySelector("[data-rc]");
    if (!el) return;
    el.onclick = (e) => {
      haptic();
      if (SC && !e.target.closest("[data-chk]")) setLayer("rec", { quiet: true });
      else { opts.reciter.onToggle(!recOn()); draw(); fillPanes(); head(); }
      again();
    };
  }
  /** The chosen layer's row: the name of a caption chooses it, as the name of a text does (Mi 2026-12-26). */
  const curRow = (id) => (V.picked && V.layer === id && layerOn(id) ? " cur" : "");
  // Подписи-сведения Корана (Mi 2026-12-17: «тема отдельным слоем… туда будем добавлять все слои другие»: джуз, хизб,
  // мекканская/мединская): opts.infoLayers = [{ id, name, sub(), on(), onToggle(v) }], каждая — галочка страницы, как «Чтец».
  // Вид у них — вид заголовка: «Тема». QR-код (Mi 2026-12-21) — картинка в кадре: `frame(W, H, k, style)` отдаёт его
  // разметку и место (`left`, `top`) там, где он будет в ролике; пальцем в редакторе он не двигается (его двигают на карточке).
  const infoLayers = () => opts.infoLayers || [];
  function drawInfoPic(st, W, H, k) {
    const box = q("infoPic"), x = infoLayers().find((i) => i.frame && i.on());
    const f = x ? x.frame(W, H, k, st) : null;
    box.classList.toggle("hidden", !f);
    if (!f) return;
    if (box._html !== f.html) { box._html = f.html; box.innerHTML = f.html; }
    const el = box.firstElementChild;
    if (el) { el.style.left = f.left; el.style.top = f.top; }
  }
  function infoRows() {
    return infoLayers().map((x) => {
      const on = Boolean(x.on()), sub = x.sub?.() || "";
      return `<div class="fs-lm${on ? "" : " off"}${curRow(x.id)}" data-info="${esc(x.id)}" role="menuitemcheckbox" aria-checked="${on}">${TICK(on, " data-chk")}<span><b>${esc(x.name)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span></div>`;
    }).join("");
  }
  function bindInfoRows(box, again) {
    box.querySelectorAll("[data-info]").forEach((el) => {
      const x = infoLayers().find((i) => i.id === el.dataset.info);
      if (x) el.onclick = (e) => {
        haptic();
        if (capIds().includes(x.id) && !e.target.closest("[data-chk]")) setLayer(x.id, { quiet: true });
        else { x.onToggle(!x.on()); draw(); fillPanes(); head(); }
        again();
      };
    });
  }
  /** The reciter's name in the frame as the reel draws it: the line's bottom at style.reciter.positionY. */
  function drawRec(st, W, H, k) {
    const box = q("rec");
    box.classList.toggle("hidden", !recOn());
    if (!recOn()) return;
    const r = st.reciter, c = r.color || st.color;
    const l = { font: r.font, sizePx: r.sizePx, color: c, outlineColor: c, outlinePx: 0, shadow: false, fx: { shadowX: 0, shadowY: 0, shadowBlur: 0, glow: r.glow, box: false, spacing: r.spacing } };
    box.setAttribute("style", `${lineCss(l, k, false)}bottom:${((1 - r.positionY) * H * k).toFixed(1)}px;`);
    box.dir = r.lang === "ar" ? "rtl" : "ltr";
    const t = recName();
    box.textContent = r.uppercase ? t.toUpperCase() : t;
  }
  // «Подсветка слова» and «Обучающий режим» of the Quran page live here too (Mi 2026-12-12): the same ticks as on the
  // page, and the frame shows them at once on the timeline.
  function modeRows() {
    if (!opts.modes) return "";
    const m = opts.modes();
    const row = (k, name, sub, off) => `<div class="fs-lm fs-mode${off ? " none" : ""}" data-mode="${k}" role="menuitemcheckbox" aria-checked="${Boolean(m[k])}"${off ? ' aria-disabled="true"' : ""}>${TICK(m[k] && !off)}<span><b>${name}</b>${sub ? `<small>${sub}</small>` : ""}</span></div>`;
    return `<b class="fs-lmh">Режим</b>` + row("hl", "Подсветка слова", m.hlCan ? "" : "нет у этого чтеца", !m.hlCan) + row("learn", "Обучающий режим", "", false);
  }
  function layMenu(on) {
    q("layMenu").classList.toggle("hidden", !on);
    q("layBtn").classList.toggle("on", on);
    if (on) renderLayMenu();
  }
  q("layBtn").onclick = () => layMenu(q("layMenu").classList.contains("hidden"));
  // a tap anywhere else closes the drop-down
  root.addEventListener("pointerdown", (e) => {
    if (!q("layMenu").classList.contains("hidden") && !e.target.closest("[data-fs=layMenu], [data-fs=layBtn]")) layMenu(false);
  }, true);
  // The 3×3 grid as in the reference: nine places of the frame for the chosen layer and the length of its line.
  function anMenu(on) {
    q("anMenu").classList.toggle("hidden", !on);
    q("anBtn").classList.toggle("on", on);
    // The nine places are for the texts; a caption is moved by the finger.
    if (on) { layMenu(false); if (onCard()) V.layer = layOrder().find((id) => layerOn(id)) || "main"; V.picked = true; logoPick(false); draw(); fillPanes(); head(); }
  }
  q("anBtn").onclick = () => anMenu(q("anMenu").classList.contains("hidden"));
  root.addEventListener("pointerdown", (e) => {
    if (!q("anMenu").classList.contains("hidden") && !e.target.closest("[data-fs=anMenu], [data-fs=anBtn], [data-layer], [data-h]")) anMenu(false);
  }, true);
  /** The width of the room and the height of the text block of the chosen layer, as parts of the frame. */
  const blockOf = () => {
    const [W, H] = FORMATS[V.fmt], room = roomOf(V.layer);
    const line = q({ main: "mainLine", tr: "trLine", title: "tiLine" }[V.layer]);
    // a tall text (scaleY) grows up from its bottom, as in the video
    return { w: lineBox(room.x, room.w, W).width / W, h: (line.offsetHeight * ((fx().scaleY ?? 100) / 100)) / (H * V.scale) };
  };
  all("[data-an]").forEach((b) => (b.onclick = () => {
    const { w, h } = blockOf(), p = anchorPlace(Number(b.dataset.an), Math.max(w, minLine()), h);
    if (SC && !isTitle() && role(V.layer) === "tr" && SC.pairDrag("tr")?.both) trFree(); // место из сетки — своё место перевода
    const o = own(), a = raw();
    if (p.align === "center") delete a.align; else a.align = p.align;
    o.positionX = p.x; o.lineW = p.lineW;
    if (SC) putY(p.y); else o.positionY = p.y;
    haptic();
    changed({ refill: true, look: false });
  }));
  q("bgBtn").onclick = () => (V.open === "bg" ? hidePop() : showTab("bg"));
  /** ▭: the plate on or off for both lines at once. */
  q("boxQuick").onclick = () => {
    put({ fx: { box: !fxNow().box } }); // the chosen layer only
    haptic();
    changed({ refill: true, look: false });
  };

  function setLang(L) {
    const st = s();
    const look = lookOf(st.styleId);
    st.mainLang = L;
    // The ready look of the main line follows the language (an Arabic font for Arabic); size and place stay.
    if (look && look.langs.includes(L)) cell.style = applyLookToLayer(st, lookStyle(look, L, st), "main");
    else if (!has(fontOf(st.font), SCRIPT[L])) st.font = L === "ar" ? st.arabicFont : "Montserrat ExtraBold";
    V.trLang = null;
    leaveStd();
    keep();
    fillPanes();
    renderCards();
    draw();
    head();
  }
  all("[data-l]").forEach((b) => (b.onclick = () => setLang(b.dataset.l)));

  /* ---------- the frame ---------- */
  function layout() {
    const wrap = q("hold"), stage = q("stage");
    const [W, H] = FORMATS[V.fmt];
    const aw = wrap.clientWidth - 8, ah = wrap.clientHeight - 8;
    const k = Math.min(aw / W, ah / H);
    const w = Math.round(W * k);
    stage.style.width = `${w}px`;
    stage.style.height = `${Math.round(H * k)}px`;
    stage.dataset.fmt = V.fmt;
    V.scale = SC ? w / W : k; // буквы карточки считаются от ширины кадра
    q("fmt").textContent = V.fmt;
    draw();
    drawMask();
    fitStage();
  }
  /**
   * The pop-up panel lies over the bottom of the frame. If the chosen layer would hide under it,
   * the frame slides up just enough to keep it in sight.
   */
  function fitStage() {
    const stage = q("stage");
    let lift = 0;
    if (V.open || V.picking) {
      // positions as if the frame were not lifted (it may still be sliding)
      const was = -new DOMMatrix(getComputedStyle(stage).transform).m42;
      // with the logo panel open it is the logo that stays in sight above the panel, not the text
      const logo = V.open === "logo" && !q("logo").classList.contains("hidden");
      // the phone's own colour window covers the lower ~62% of the screen (iOS, Mi's screenshot 2026-12-12)
      const pop = V.picking ? { top: Math.min(q("panel").getBoundingClientRect().top, innerHeight * PICKER_TOP) } : q("panel").getBoundingClientRect(), sel = (logo ? q("logo") : selEl()).getBoundingClientRect(), wrap = q("wrap").getBoundingClientRect();
      // the two mode buttons under the plate stay in sight too
      const low = logo ? sel.bottom : Math.max(sel.bottom, q("modes").getBoundingClientRect().bottom);
      const need = low + was + 10 - pop.top;
      if (need > 0) lift = Math.max(0, Math.min(need, sel.top + was - wrap.top - 6));
    }
    V.lift = lift;
    stage.style.transform = lift ? `translateY(${-lift}px)` : "";
  }

  /**
   * The plate hugs the letters with the same room above and below (Mi 2026-12-12: «сверху больше расстояние, снизу
   * меньше, огласовки выходят и хвостики торчат»), and the text stands where libass puts it. The browser lays a line
   * out by the font's own ascent and descent inside line-height 1.25, so a font with a tall ascent (Amiri Quran 1.8 em)
   * sat at the very bottom of its box with the marks and tails below it. libass puts the baseline the font's Windows
   * descent (`wd`) above the line's bottom (positionY). The letters' real top and bottom are measured on a canvas.
   * Returns the height to stretch the text from (scaleY grows from the line's bottom, as in libass).
   */
  const fitCtx = document.createElement("canvas").getContext("2d");
  function fitPlate(sel, txt, fontId) {
    const wd = fontOf(fontId)?.wd;
    if (wd === undefined) { sel.style.marginBottom = ""; return txt.offsetHeight; } // an old font list: as before
    const cs = getComputedStyle(txt), E = parseFloat(cs.fontSize) || 1, L = parseFloat(cs.lineHeight) || E * 1.25;
    fitCtx.font = `${cs.fontWeight} ${E}px ${cs.fontFamily}`;
    const m = fitCtx.measureText(txt.textContent.trim() || "Ag");
    const b = (L - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent; // baseline from the line's top
    const mark = txt.querySelector(".anum"); // the ayah number sign: 1.17 em tall, .245 em under the baseline
    const inkA = Math.max(m.actualBoundingBoxAscent, mark ? E * 0.93 : 0), inkD = Math.max(m.actualBoundingBoxDescent, mark ? E * 0.25 : 0);
    const g = E * 0.12;
    txt.style.marginTop = `${(inkA + g - b).toFixed(1)}px`;
    txt.style.marginBottom = `${(inkD + g - (L - b)).toFixed(1)}px`;
    // (на сцене — и на поле плашки с её рамкой, 9 px: карточка держит низ строки точно)
    const under = wd * E - inkD - g - (SC ? 9 : 0); // from the plate's bottom down to the line's bottom in the video
    sel.style.marginBottom = `${under.toFixed(1)}px`;
    return sel.offsetHeight + 2 * under;
  }
  /**
   * Кадр сцены: карточка рисует фон, полосы, подписи и QR-код, а буквы аята, перевода и заголовка переходят от неё в рамки
   * слоёв (лежат на стеклянной плашке, их держат ручки и анимация). Поворот, ширину строки и поля ставит сам редактор.
   */
  const MIR_OFF = ["transform", "width", "margin-left", "align-self", "max-width", "text-align"];
  const TXT_EL = { main: "txt", tr: "trTxt", title: "tiTxt" };
  function mirror(id, ln, hl) {
    const box = q(TXT_EL[id]);
    q(ANIM_EL[id]).style.visibility = ln ? "" : "hidden"; // строки сейчас нет: её рамка ждёт на своём месте
    if (!ln) return;
    AT[id] = ln.y;
    const css = ln.el.getAttribute("style"), html = ln.el.innerHTML;
    if (box._css !== css) { box._css = css; box.setAttribute("style", css); for (const k of MIR_OFF) box.style.removeProperty(k); }
    if (box._html !== html) { box._html = html; box.innerHTML = html; }
    box.classList.add("fs-mir");
    box.dir = id !== "title" && role(id) === "main" ? "rtl" : "ltr";
    box.style.whiteSpace = ln.one ? "nowrap" : "normal";
    box.style.setProperty("--hl", hl);
  }
  function drawScene() {
    const n = TL.data && TL.cur;
    shot = SC.paint({ style: s(), fmt: V.fmt, logo: LG && { ...LG, url: lgShown || LG.url }, ...(n ? { t: TL.at, ar: n.ar, tr: n.tr, act: n.act } : {}) });
    mirror("main", flip() ? shot.tr : shot.ar, shot.hl);
    mirror("tr", flip() ? shot.ar : shot.tr, shot.hl);
    mirror("title", shot.head, shot.hl);
  }
  /** Пример без сцены: слова страницы или аят 2:152, буквами редактора. */
  function drawSample(st, L, T, W, H, k) {
    const words = mainText().split(" ");
    // A Quran reel has no highlighted word, so the example has none either.
    // On the timeline with the word highlight on, the word the reciter reads is lit as in the reel.
    const lit = TL.data && TL.cur?.act && !flip() ? TL.cur.act : null;
    const active = lit || (opts.ayah ? -1 : V.tick % words.length);
    const mt = mainText(), tt = sample(T);
    if (TL.data) {
      // an empty line keeps the last text for its size and place, unseen
      if (mt) TL.last.m = mt; if (tt) TL.last.t = tt;
      q("anim").style.visibility = mt ? "" : "hidden";
      q("trAnim").style.visibility = tt ? "" : "hidden";
    }
    const hlSt = lit ? { ...st, popActiveWord: true, activeWordColor: (st.activeWordColor || "").toUpperCase() === (st.color || "").toUpperCase() ? "#F5C451" : st.activeWordColor || "#F5C451" } : st;
    paint(q("txt"), q("trTxt"), hlSt, k, mt || TL.last.m || " ", tt || TL.last.t || " ", L, T, active, false);
    paintTitle(q("tiTxt"), st, k, titleText(), titleLang());
    drawRec(st, W, H, k);
    drawInfoPic(st, W, H, k);
  }
  /**
   * Draw the example where the render puts it. Places are parts of the frame (0…1), so the text keeps its place
   * in any format: the main line's baseline at positionY and its middle at positionX, the translation under or
   * over it, at a fixed height, or (as a layer of its own) at its own place.
   */
  function draw() {
    if (!root || (SC && !q("stage").clientWidth)) return; // карточка меряет строки: сначала у кадра должен быть размер
    const st = s(), L = mainL(), T = trLang(), t = st.translation;
    const [W, H] = FORMATS[V.fmt];
    const k = V.scale;
    const ti = st.title, tiL = titleLayer(st);
    if (SC) drawScene(); else drawSample(st, L, T, W, H, k);
    const hMain = fitPlate(q("sel"), q("txt"), st.font), hTr = fitPlate(q("trSel"), q("trTxt"), trLayer(st, T).font), hTi = fitPlate(q("tiSel"), q("tiTxt"), tiL.font);
    q("sel").style.transform = lineTransform(st.fx, k, hMain);
    q("trSel").style.transform = lineTransform(t.fx, k, hTr);
    q("tiSel").style.transform = lineTransform(tiL.fx, k, hTi);
    const free = t.place === "free";
    // Each line div is the room of its layer between the side margins; the text stands in it by its alignment,
    // and turns around the middle of the room, as in the video.
    // The room is drawn stretched with the letters (scaleX), so the text breaks its lines inside room / scaleX: as
    // libass does, which breaks lines after stretching (Mi's «Высокий» stood on one line past the frame here and on
    // two lines in the video). Stretched around its middle, the room again covers exactly its margins.
    const span = (id, el, sel, align, fx) => {
      const room = roomOf(id), box = lineBox(room.x, room.w, W), sx = (fx?.scaleX ?? 100) / 100 || 1, w = (box.width * k) / sx;
      el.style.left = `${box.left * k + (box.width * k - w) / 2}px`;
      el.style.width = `${w}px`;
      el.style.textAlign = align || "center";
      // a word longer than the room sticks out away from the side the text is pinned to, never past that side
      sel.style.justifyContent = align || "center";
      sel.style.transformOrigin = `${w / 2 - sel.offsetLeft}px 50%`;
    };
    span("main", q("mainLine"), q("sel"), st.align, st.fx);
    span("tr", q("trLine"), q("trSel"), t.align, t.fx);
    span("title", q("tiLine"), q("tiSel"), ti.align, tiL.fx);
    // На сцене слой, которого карточка ещё не показывала (перевод читают позже), пока не виден.
    const seen = (id) => layerOn(id) && (!SC || AT[id] > 0);
    const showTr = seen("tr"), showMain = seen("main"), showTi = seen("title");
    q("tiLine").classList.toggle("hidden", !showTi);
    q("trLine").classList.toggle("hidden", !showTr);
    q("mainLine").classList.toggle("hidden", !showMain);
    const mh = showMain ? q("mainLine").offsetHeight : 0, th = showTr ? q("trLine").offsetHeight : 0;
    const bottomOf = (y) => (1 - y) * H * k;
    const place = t.place;
    const mainB = SC ? bottomOf(AT.main) : bottomOf(st.positionY) + (showTr && place === "below" ? th : 0);
    const trB = SC ? bottomOf(AT.tr) : place === "below" ? bottomOf(st.positionY) : place === "above" ? bottomOf(st.positionY) + mh : bottomOf(free ? t.positionY : TR_PLACE_Y[place]);
    q("mainLine").style.bottom = `${mainB}px`;
    q("trLine").style.bottom = `${trB}px`;
    const tiB = bottomOf(SC ? AT.title : ti.positionY);
    q("tiLine").style.bottom = `${tiB}px`;
    if (!SC) paintTopic(st, k, H, tiB, showTi);
    V.trY = 1 - trB / (H * k);
    // The glass plate with its handles goes to the chosen layer; the two mode buttons sit under it.
    if (onCard() && !layerOn(V.layer)) { V.layer = "main"; V.picked = false; } // its tick was taken off
    const cap = onCard();
    if (cap) {
      for (const id of ["sel", "trSel", "tiSel", "mainLine", "trLine", "tiLine"]) q(id).classList.remove("act");
      q("modes").classList.add("hidden");
    } else {
      const act = isTitle() ? (showTi ? "title" : showMain ? "main" : "tr") : isTr() && !showTr ? "main" : !isTr() && !showMain ? "tr" : V.layer;
      if (act !== V.layer) V.layer = act;
      q("sel").classList.toggle("act", V.picked && act === "main");
      q("trSel").classList.toggle("act", V.picked && act === "tr");
      q("tiSel").classList.toggle("act", V.picked && act === "title");
      q("modes").classList.toggle("hidden", !V.picked);
      for (const [id, el] of [["main", "mainLine"], ["tr", "trLine"], ["title", "tiLine"]]) q(el).classList.toggle("act", V.picked && act === id);
      const line = q({ main: "mainLine", tr: "trLine", title: "tiLine" }[act]), y = 1 - { main: mainB, tr: trB, title: tiB }[act] / (H * k);
      if (q("modes").parentElement !== line) line.append(q("modes"));
      // the block hangs 3 px under the plate itself, not under the line's bottom in the video (see fitPlate)
      q("modes").style.marginTop = `${11 - (parseFloat(q({ main: "sel", tr: "trSel", title: "tiSel" }[act]).style.marginBottom) || 0)}px`;
      // The handles and the two buttons never change sides (the owner's rule, as in the reference): the buttons sit
      // under the left corner of the plate, the handles keep their corners.
      const plate = selEl();
      // (in special effects they step right, clear of the grip of the left margin)
      q("modes").style.left = `${plate.offsetLeft}px`;
      plate.classList.toggle("compact", plate.offsetHeight < 32);
      // The levers stick out of the corners on a slant, as in the reference. Near the side of the frame they step
      // inwards, so the frame does not cut them off.
      // (measured as the plate is seen: a line stretched wide (scaleX) reaches further than its box, and its levers are
      // stretched with it, so the room they need and the step inwards are counted in the plate's own pixels)
      const sr = q("stage").getBoundingClientRect(), br = plate.getBoundingClientRect(), sx = Math.max(0.6, (view().fx?.scaleX ?? 100) / 100);
      plate.style.setProperty("--inL", `${Math.max(0, Math.min(30, 31 - (br.left - sr.left) / sx)).toFixed(1)}px`);
      plate.style.setProperty("--inR", `${Math.max(0, Math.min(30, 31 - (sr.right - br.right) / sx)).toFixed(1)}px`);
      // The buttons step over the other layer when it lies right under the plate.
      // (the block hangs on the lower left corner of the plate in every mode and never steps away from it)
    }
    placeCap();
    const v = isQr() ? { color: QR.style().ink, outlineColor: QR.style().rim } : view();
    q("fontName").textContent = isQr() ? "QR-код" : isSign() ? layName(V.layer) : fontOf(v.font).label;
    q("colDot").style.background = v.color;
    q("colDot").style.borderColor = v.outlineColor;
    // A sign, the footnote and the code have no slant, capitals or plate under the letters.
    for (const k of ["italic", "caps", "boxQuick"]) q(k).classList.toggle("fs-dim", isQr() || isSign());
    q("italic").classList.toggle("on", Boolean(fxNow().slant) && !isQr());
    q("caps").classList.toggle("on", Boolean(isTitle() || cap ? v.uppercase : raw().uppercase));
    q("boxQuick").classList.toggle("on", Boolean(v.fx?.box));
    q("lang").textContent = L.toUpperCase();
    placeLogo();
  }
  /**
   * The frame of the chosen caption (the topic, the surah and ayah, the reciter, the number's sign, the source, the QR code).
   * The card draws the letters, so the frame lies over them: exactly on the letters, turned and slanted with them, with the
   * same balls as the plate of a text. «Настроить» under it opens the settings of this layer.
   */
  const numEls = () => all(".fs-line:not(.hidden) .fs-mir [data-k=\"num\"]");
  function capBox() {
    if (V.layer !== "num") return SC.box(V.layer);
    const el = numEls().at(-1), R = stage.getBoundingClientRect(), r = el?.getBoundingClientRect();
    if (!r?.width || el.closest(".fs-anim").style.visibility === "hidden") return null;
    // The sign is about as tall as it is wide; its line has no height of its own, whatever room its font asks for.
    const h = r.width * 1.1;
    return { x: r.left - R.left, y: r.top - R.top + (r.height - h) / 2, w: r.width, h, m: "", o: "" };
  }
  /** Is the finger on the sign of the ayah's number? */
  const onSign = (x, y) => numEls().some((el) => {
    const b = el.getBoundingClientRect(), h = b.width * 1.1;
    return b.width && x > b.left - 4 && x < b.right + 4 && Math.abs(y - b.top - b.height / 2) < h / 2 + 4;
  });
  function placeCap() {
    const box = q("cap"), go = q("capGo"), b = onCard() && V.picked && !logoPicked() ? capBox() : null;
    box.classList.toggle("hidden", !b);
    go.classList.toggle("hidden", !b || Boolean(V.open));
    if (!b) return;
    const pad = 6, W = stage.clientWidth, H = stage.clientHeight;
    box.classList.toggle("mark", isQr() || isSign());
    box.classList.toggle("num", V.layer === "num");
    // The levers of the special effects stand all around it: a thin line gets a frame with room for them.
    if (V.mode === "sf" && !isQr() && !isSign()) {
      const dx = Math.max(0, 96 - b.w) / 2, dy = Math.max(0, 40 - b.h) / 2;
      Object.assign(b, { x: b.x - dx, y: b.y - dy, w: b.w + 2 * dx, h: b.h + 2 * dy });
      if (b.o) { const [ox, oy] = b.o.split(" ").map(parseFloat); b.o = `${ox + dx}px ${oy + dy}px`; }
    }
    Object.assign(box.style, { left: `${b.x - pad}px`, top: `${b.y - pad}px`, width: `${b.w + 2 * pad}px`, height: `${b.h + 2 * pad}px`, transform: b.m });
    if (b.o) { const [ox, oy] = b.o.split(" ").map(parseFloat); box.style.transformOrigin = `${ox + pad}px ${oy + pad}px`; } else box.style.transformOrigin = "";
    // Near the side of the frame the balls step inwards, near its top and bottom too: the frame would cut them off.
    box.style.setProperty("--inL", `${Math.max(0, 31 - (b.x - pad)).toFixed(1)}px`);
    box.style.setProperty("--inR", `${Math.max(0, 31 - (W - b.x - b.w - pad)).toFixed(1)}px`);
    box.classList.toggle("attop", b.y - pad < 34);
    box.classList.toggle("atbot", H - b.y - b.h - pad < 34);
    if (V.open) return;
    // Under the frame as it stands (turned, too), beside the ball of its lower corner; no room beside it, lower than the ball.
    const S0 = stage.getBoundingClientRect(), at = (el) => { const r = el.getBoundingClientRect(); return { l: r.left - S0.left, r: r.right - S0.left, t: r.top - S0.top, b: r.bottom - S0.top }; };
    const c = at(box), ball = at(box.querySelector(".fs-h.size")), gw = go.offsetWidth, gh = go.offsetHeight;
    const fit = (x) => clamp(x, 8, Math.max(8, W - gw - 8)), meets = (x, y) => x < ball.r - 6 && x + gw > ball.l + 6 && y < ball.b - 6 && y + gh > ball.t + 6;
    let x = fit((c.l + c.r - gw) / 2), y = c.b + 12;
    if (meets(x, y)) x = fit(ball.l + 6 - gw);
    if (meets(x, y)) { x = fit((c.l + c.r - gw) / 2); y = ball.b; }
    if (y + gh > H - 6) y = Math.max(6, c.t - 12 - gh);
    go.style.left = `${x}px`;
    go.style.top = `${y}px`;
  }
  q("capGo").onclick = () => { haptic(); V.lookTab = "text"; fillPanes(); showTab("text"); };
  /** Play the entrance on the example when a new group of words starts. */
  // Every layer has its own entrance (the owner's rule: only the chosen layer is edited). A translation saved
  // before that follows the main text, a title left alone fades in and out the usual way (as the video does).
  const TITLE_USUAL = { anim: "fade", animMs: 150, animOutMs: 200 };
  const animStore = (id) => (id === "tr" ? s().translation : id === "title" ? s().title : s());
  const animOf = (id) => {
    if (!(id in ANIM_EL)) return { anim: "none" }; // a caption is on screen all the time
    const o = animStore(id);
    if (id === "main" || o.anim !== undefined) return { anim: o.anim || "none", animMs: o.animMs, animOutMs: o.animOutMs };
    return id === "title" ? TITLE_USUAL : { anim: s().anim || "none", animMs: s().animMs, animOutMs: s().animOutMs };
  };
  const msOf = (a) => (a.anim !== "none" ? a.animMs || ANIM_MS[a.anim] : 0);
  /** The chosen layer's entrance, ready to change: it gets its own copy, and the translation keeps what it had. */
  function animEdit() {
    const o = animStore(V.layer);
    if (V.layer === "main") { if (s().translation.anim === undefined) Object.assign(s().translation, animOf("tr")); }
    else if (o.anim === undefined) Object.assign(o, animOf(V.layer));
    return o;
  }
  /** A ready shape may bring its entrance («Звёздные войны» flies away, «Шихаб» falls); a plain one takes such an entrance off. */
  function setShapeAnim(p) {
    const now = animOf(V.layer).anim, next = presetAnim(p, now);
    if (next === now || onCard()) return;
    const o = animEdit();
    o.anim = next;
    delete o.animMs;
    setTimeout(() => root && playAnim(V.layer), 60);
  }
  const ANIM_EL = { main: "anim", tr: "trAnim", title: "tiAnim" };
  const TICK_MS = 800; // the example lights up a new word this often
  const animTimers = {};
  const later = (id, fn, ms) => (animTimers[id] ||= []).push(setTimeout(() => root && fn(), ms));
  /** Stop what the example of a layer is playing; the text stands plain and in sight. */
  function stopAnim(id) {
    (animTimers[id] || []).forEach(clearTimeout);
    animTimers[id] = [];
    q(ANIM_EL[id]).className = "fs-anim";
  }
  /** The entrance of one layer on the example, once. Returns its length. */
  function playIn(id) {
    stopAnim(id);
    const a = q(ANIM_EL[id]), set = animOf(id), ms = msOf(set);
    a.style.setProperty("--am", `${ms}ms`);
    if (set.anim !== "none") { void a.offsetWidth; a.classList.add(`a-${set.anim}`); }
    return ms;
  }
  /** The fade-out of one layer, once; `back` brings the text back afterwards, `max` cuts a fade longer than the room for it. */
  function playOut(id, back, max = 1e9) {
    const a = q(ANIM_EL[id]), out = Math.min(animOf(id).animOutMs || 0, max);
    if (out < 40) return;
    a.style.setProperty("--ao", `${out}ms`);
    a.className = "fs-anim a-out";
    if (back) later(id, () => (a.className = "fs-anim"), out + 500);
  }
  /**
   * The owner's rule: the example plays once, when a card or a slider is touched, and does not go round and round:
   * the entrance, a pause to read, the fade-out, and the text is back.
   */
  function playAnim(only) {
    for (const id of only ? [only] : Object.keys(ANIM_EL)) {
      const ms = playIn(id);
      later(id, () => playOut(id, true), ms + 900);
    }
  }
  /**
   * With words lit up in turn the example lives like a phrase in the video: it comes in when the first word lights
   * up and fades out after the last one has been lit.
   */
  function phraseAnim(i, n) {
    for (const id of Object.keys(ANIM_EL)) {
      if (i === 0) playIn(id);
      else if (i === n - 1) {
        const out = Math.min(animOf(id).animOutMs || 0, TICK_MS - 40);
        later(id, () => playOut(id, false, TICK_MS - 40), TICK_MS - out);
      }
    }
  }
  function fillAnim() {
    const set = animOf(V.layer), on = set.anim !== "none";
    all("[data-a]").forEach((b) => b.classList.toggle("on", b.dataset.a === set.anim));
    q("animMsBox").classList.toggle("fs-dim", !on);
    q("animMs").value = on ? msOf(set) : 100;
    q("animMsVal").textContent = on ? `${msOf(set)} мс` : "нет";
    q("animOut").value = set.animOutMs || 0;
    q("animOutVal").textContent = set.animOutMs ? `${set.animOutMs} мс` : "нет";
    // the pop of the active word belongs to the main text only
    root.querySelector('[data-t="m.popActiveWord"]').closest("label").classList.toggle("hidden", sub());
  }
  q("animMs").oninput = () => { animEdit().animMs = Number(q("animMs").value); fillAnim(); changed({ look: false }); playAnim(V.layer); };
  q("animOut").oninput = () => { const v = Number(q("animOut").value), o = animEdit(); if (v) o.animOutMs = v; else delete o.animOutMs; fillAnim(); changed({ look: false }); playAnim(V.layer); };

  /* ---------- gestures: drag, pinch, twist and the handles of the plate ---------- */
  const stage = q("stage");
  const ptrs = new Map();
  let G = null;
  const guides = (v, h) => { q("gv").classList.toggle("on", v); q("gh").classList.toggle("on", h); };
  const tip = (t) => { q("hint").textContent = t; q("hint").classList.toggle("gone", !t); root.classList.toggle("tipping", Boolean(t)); };
  /** What the gesture changes, and under it the whole shape of the layer (Mi: a slant must always be in sight). */
  const shapeTip = (head) => tip(`${head ? `${head}\n` : ""}${isQr() || isSign() ? "" : formLabel(fxNow())}`.trim());
  /** The same after a slider or a ready shape: it stays for a moment and goes. */
  let tipTimer = 0;
  const flashTip = (head) => { shapeTip(head); clearTimeout(tipTimer); tipTimer = setTimeout(() => root && !G && tip(""), 1800); };
  function centre() {
    const r = selEl().getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  function startGesture(handle) {
    const p = [...ptrs.values()], pv = posView();
    // The example stops playing while the text is held: a line that had faded out comes back and stays in sight.
    for (const id of Object.keys(ANIM_EL)) stopAnim(id);
    if (onCard()) {
      G = { cap: true, handle, size: sizeNow(), fx: { ...TF_NEUTRAL, ...fxNow() }, p0: p.map((x) => ({ ...x })), c: centre(), moved: false, axis: null };
      reach(p, handle);
      return;
    }
    // A dragged plate keeps its shape (the owner's rule): the text may go sideways only as far as its lines fit
    // as they are. Further than that the video would have to break the lines anew.
    // The room of the lines moves with the text and keeps its width; near a side of the frame it gets narrower, but
    // never narrower than the text itself.
    const W = FORMATS[V.fmt][0], need = ((q(ANIM_EL[V.layer]).offsetWidth / V.scale / 2) * 1.03 + 8) / W;
    const lo = Math.max(0.1, Math.min(pv.x, need)), hi = Math.min(0.9, Math.max(pv.x, 1 - need));
    const room = roomOf(V.layer), box = lineBox(room.x, room.w, W);
    // The plate is the room of the lines, so its side is the margin itself.
    if (handle === "sideL" || handle === "sideR") handle = handle === "sideL" ? "edgeL" : "edgeR";
    G = { ...rowNow(), minW: handle === "edgeL" || handle === "edgeR" ? minLine() : 0.2, lo, hi, lw0: box.width / W, L: box.left / W, R: (box.left + box.width) / W, handle, x: pv.x, y: pv.y, size: sizeNow(), fx: { ...TF_NEUTRAL, ...fx() }, p0: p.map((x) => ({ ...x })), c: centre(), moved: false, axis: null };
    if (SC && !handle && p.length === 1 && !isTitle()) { G.put = carry(); const t = s().translation; G.two = { x: [s().positionX ?? 0.5, t.positionX ?? 0.5], w: [s().lineW, t.lineW] }; }
    reach(p, handle);
  }
  /** How far apart the fingers are (or the finger and the middle of the plate) when a gesture begins, and at what angle. */
  function reach(p, handle) {
    if (p.length === 2) {
      G.d = Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y) || 1;
      G.a = Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x);
    } else if (handle) {
      G.d = Math.hypot(p[0].x - G.c.x, p[0].y - G.c.y) || 1;
      G.a = Math.atan2(p[0].y - G.c.y, p[0].x - G.c.x);
    }
  }
  /**
   * The balls and the pinch on the frame of a caption: size, turn and, in the special effects, the shape, as on the plate of a
   * text. One finger on it carries the caption (`infoG`), the same gesture as on the card.
   */
  function moveCap(p) {
    const dx = p[0].x - G.p0[0].x, dy = p[0].y - G.p0[0].y, turns = !isQr() && !isSign();
    const spin = (a) => { if (turns) put({ fx: { rotate: snapAngle(G.fx.rotate + ((a - G.a) * 180) / Math.PI) } }); };
    let size = false;
    if (p.length >= 2 && G.p0.length >= 2) {
      setSize(G.size * (Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y) / G.d), G);
      spin(Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x));
      size = true;
    } else if (G.handle === "size") {
      setSize(G.size * (Math.hypot(p[0].x - G.c.x, p[0].y - G.c.y) / G.d), G);
      size = true;
    } else if (G.handle === "rot") spin(Math.atan2(p[0].y - G.c.y, p[0].x - G.c.x));
    else if (G.handle && turns) {
      if (G.handle === "skew" && !G.axis) { G.axis = skewAxis(dx, dy); if (!G.axis) return; }
      put({ fx: dragHandle(G.handle, G.fx, dx, dy, G.axis) });
    } else return;
    G.moved = true;
    draw();
    shapeTip(size ? sizeTip() : "");
  }
  const sizeTip = () => (isQr() ? `Размер: ${QR_SIZES.find(([k]) => k === QR.style().size)[1].toLowerCase()}` : isSign() ? `Размер ${view().sizePx}%` : handleLabel("size", fxNow(), view().sizePx));
  /**
   * While a layer is moved or its side is pulled: both margins are shaded over the whole height of the frame, and
   * the line at the top says what is held: the length of the line and the margins, the font, the anchor point
   * (the middle of the room across the frame, the bottom of the text: what the video turns the text around).
   */
  function roomTip(shade) {
    const [W, H] = FORMATS[V.fmt], room = roomOf(V.layer), box = lineBox(room.x, room.w, W), pv = posView(), v = view();
    const L = box.left / W, R = (box.left + box.width) / W;
    shapeTip(`Длина строки: ${Math.round(box.width)} px · поля ${Math.round(box.left)} и ${Math.round(W - box.left - box.width)}\n${fontOf(v.font).label} ${Math.round(v.sizePx)} px · точка привязки x ${Math.round(pv.x * W)}, y ${Math.round(pv.y * H)}`);
    // The margins are shaded only while the length of the line is pulled, not while the text is simply moved.
    if (!shade) return;
    q("mzL").style.width = `${L * 100}%`;
    q("mzR").style.width = `${(1 - R) * 100}%`;
    q("mzL").classList.add("on");
    q("mzR").classList.add("on");
  }
  /**
   * Слой несут по кадру карточки: он идёт за пальцем точно и остаётся там, где его отпустили. Прилипают только аят и перевод
   * друг к другу, слегка (Mi 2026-12-26). Заголовок сам по себе. Вбок аят и перевод уходят, когда палец явно повёл вбок,
   * иначе, поднимая текст, его каждый раз сбивали бы с середины.
   */
  function moveOnScene(fx, fy, r) {
    const st = s(), t = st.translation;
    if (isTitle()) putY(G.y + fy);
    else {
      const at = G.put?.to(fy);
      if (at?.stuck && !G.stuck) tg?.HapticFeedback?.selectionChanged?.();
      G.stuck = at?.stuck;
      const slop = 12 / r.width;
      if (!G.side && Math.abs(fx) < slop) { guides(false, false); roomTip(); return; }
      G.side ||= Math.sign(fx) * slop;
      fx -= G.side;
    }
    let x = clamp(G.x + fx, G.lo, G.hi);
    const sv = Math.abs(x - 0.5) < MID_X;
    if (sv) x = 0.5;
    if (sv && !G.sv) tg?.HapticFeedback?.selectionChanged?.();
    G.sv = sv;
    guides(sv, false);
    x = r3(x);
    const o = isTitle() ? st.title : isTr() && !tied() ? t : st;
    const side = (o, x, x0, w0, lw) => {
      if (x !== r3(x0) || lw !== undefined) o.lineW = r3(clamp(Math.min(w0, 2 * x, 2 * (1 - x)), 0.2, 1));
      if (x !== r3(x0) || o.positionX !== undefined) o.positionX = x;
    };
    side(o, x, G.x, G.lw0, o.lineW);
    // Пара едет за аятом и вбок.
    if (t.pair && role(V.layer) === "main") {
      const k = o === t ? 0 : 1, x2 = r3(clamp(G.two.x[k] + x - G.x, 0.1, 0.9));
      side(k ? t : st, x2, G.two.x[k], G.two.w[k] ?? G.lw0, G.two.w[k]);
    }
    roomTip();
  }
  function moveGesture() {
    if (!G) return;
    if (G.cap) { moveCap([...ptrs.values()]); return; }
    const p = [...ptrs.values()], r = stage.getBoundingClientRect(), f = fx();
    const dx = p[0].x - G.p0[0].x, dy = p[0].y - G.p0[0].y;
    if (p.length >= 2 && G.p0.length >= 2) {
      const d = Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y);
      const a = Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x);
      setSize(G.size * (d / G.d), G);
      f.rotate = snapAngle(G.fx.rotate + ((a - G.a) * 180) / Math.PI);
      shapeTip(handleLabel("size", f, view().sizePx));
    } else if (G.handle === "edgeL" || G.handle === "edgeR") {
      // A side is pulled: the line gets longer or shorter and the anchor point stays (centre: both sides move).
      if (!G.moved && Math.abs(dx) < 4) return;
      const d = dx / r.width, W = FORMATS[V.fmt][0];
      const o = own(), { L, R } = pullRoom(raw().align, G.L, G.R, d, G.handle === "edgeL" ? "L" : "R", G.minW);
      o.positionX = r3(clamp((L + R) / 2, 0.1, 0.9));
      o.lineW = Math.ceil(clamp(R - L, 0.2, 1) * 1000) / 1000;
      roomTip(true);
    } else if (G.handle === "size") {
      setSize(G.size * (Math.hypot(p[0].x - G.c.x, p[0].y - G.c.y) / G.d), G);
      shapeTip(handleLabel("size", f, view().sizePx));
    } else if (G.handle === "rot") {
      const a = Math.atan2(p[0].y - G.c.y, p[0].x - G.c.x);
      f.rotate = snapAngle(G.fx.rotate + ((a - G.a) * 180) / Math.PI);
      shapeTip("");
    } else if (G.handle) {
      if (G.handle === "skew" && !G.axis) { G.axis = skewAxis(dx, dy); if (!G.axis) return; }
      Object.assign(f, dragHandle(G.handle, G.fx, dx, dy, G.axis));
      shapeTip("");
    } else if (p.length === 1) {
      // A tap only chooses the layer: the text moves once the finger has really moved.
      if (!G.moved && Math.hypot(dx, dy) < 5) return;
      G.moved = true;
      if (SC) { moveOnScene(dx / r.width, dy / r.height, r); draw(); return; }
      let x = clamp(G.x + dx / r.width, G.lo, G.hi);
      const y = clamp(G.y + dy / r.height, isTitle() ? 0.05 : 0.1, 0.95);
      const sv = Math.abs(x - 0.5) < MID_X, o = own();
      if (sv) x = 0.5;
      if (sv && o.positionX !== 0.5) tg?.HapticFeedback?.selectionChanged?.();
      guides(sv, false);
      o.positionX = r3(x);
      o.positionY = r3(y);
      if (o.positionX !== G.x || o.lineW !== undefined) o.lineW = r3(clamp(Math.min(G.lw0, 2 * x, 2 * (1 - x)), 0.2, 1));
      roomTip();
    }
    G.moved = true;
    draw();
    // The line got longer, shorter or its letters changed size: the block may have another number of lines now.
    if (G.handle === "edgeL" || G.handle === "edgeR" || G.handle === "size" || p.length >= 2) holdRow(G.row, G.top0, G.mid0, G.y);
  }
  // «Тема» и «Чтец» тоже двигаются пальцем (Mi 2026-12-20: «подпись не тащится вниз, вообще никуда не тащится»).
  // Тема стоит на месте заголовка (под ним или вместо него): при включённом заголовке её перенос — перенос заголовка,
  // при выключенном она двигает его место вверх и вниз, а сам заголовок не включается. Чтец двигается вверх и вниз
  // (style.reciter.positionY — низ его строки).
  let infoG = null, moveRaf = 0;
  const INFO_Y = { rec: [() => s().reciter, 0.05, 0.97], topic: [() => s().title, 0.05, 0.95] };
  stage.addEventListener("pointerdown", (e) => {
    if (e.target.closest("[data-fs=modes]")) return;
    if (e.target.closest("[data-fs=capGo]")) return;
    logoPick(false);
    let on = e.target.closest("[data-layer]");
    // The frame of a caption: its balls, and a second finger on it, change the size and the turn (moveCap).
    const inCap = e.target.closest("[data-fs=cap]"), ball = inCap && e.target.dataset.h;
    const hold = () => { e.preventDefault(); try { stage.setPointerCapture?.(e.pointerId); } catch { /* a pointer that is already gone */ } };
    if (infoG && onCard() && ptrs.size === 0 && e.pointerId !== infoG.id && infoG.kind === "card") {
      hold();
      SC.drop();
      ptrs.set(infoG.id, { x: infoG.x, y: infoG.y });
      infoG = null;
    } else if (infoG) return;
    if (onCard() && (ball || ptrs.size)) {
      hold();
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      startGesture(ptrs.size === 1 ? ball : null);
      return;
    }
    if (SC && ptrs.size === 0 && !(on && e.target.dataset.h)) {
      // Подпись суры, тема, чтец, сноска и QR-код карточки: нажали — слой выбран и в рамке, повели — тот же перенос, что на ней
      // самой. Строки в кадре тонкие, поэтому рядом с ней палец тоже попал; на плашке текста — только по самим буквам подписи.
      const k = SC.hit(e.clientX, e.clientY, on ? 0 : 14) || (inCap ? V.layer : "");
      if (k && capIds().includes(k)) {
        hold();
        if (k !== V.layer || !V.picked) setLayer(k);
        SC.grab(e, k);
        infoG = { id: e.pointerId, kind: "card", x: e.clientX, y: e.clientY };
        return;
      }
      // Знак номера стоит в строке аята: нажали на него — выбран он, повели — едет аят.
      if (on && capIds().includes("num") && onSign(e.clientX, e.clientY)) {
        hold();
        infoG = { id: e.pointerId, kind: "num", x: e.clientX, y: e.clientY, layer: on.dataset.layer };
        return;
      }
    }
    const dg = on ? "" : e.target.closest("[data-drag]")?.dataset.drag;
    if (dg === "topic" && layerOn("title")) on = q("tiSel");
    else if (dg && ptrs.size === 0) {
      e.preventDefault();
      try { stage.setPointerCapture?.(e.pointerId); } catch { /* a pointer that is already gone */ }
      infoG = { id: e.pointerId, y0: e.clientY, kind: dg, p0: INFO_Y[dg][0]().positionY, moved: false };
      return;
    }
    if (!on && ptrs.size === 0) {
      // An open panel is closed first (by the listener on the frame's surroundings); the next tap on the
      // empty frame takes away the plate, its handles and the mode buttons, and the clean frame stays.
      if (V.open) return;
      if (V.picked) { V.picked = false; draw(); }
      return;
    }
    e.preventDefault();
    try { stage.setPointerCapture?.(e.pointerId); } catch { /* a pointer that is already gone */ }
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (on && ptrs.size === 1 && (on.dataset.layer !== V.layer || !V.picked)) setLayer(on.dataset.layer);
    tip("");
    selEl().classList.add("on");
    startGesture(ptrs.size === 1 ? e.target.dataset.h || null : null);
  });
  stage.addEventListener("pointermove", (e) => {
    if (infoG && e.pointerId === infoG.id && infoG.kind === "card") {
      infoG.x = e.clientX; infoG.y = e.clientY;
      SC.drag(e);
      moveRaf ||= requestAnimationFrame(() => { moveRaf = 0; if (root && infoG) placeCap(); });
      return;
    }
    if (infoG && e.pointerId === infoG.id && infoG.kind === "num") {
      if (Math.hypot(e.clientX - infoG.x, e.clientY - infoG.y) < 5) return;
      const { x, y, layer } = infoG;
      infoG = null;
      setLayer(layer);
      ptrs.set(e.pointerId, { x, y });
      selEl().classList.add("on");
      startGesture(null);
    }
    if (infoG && e.pointerId === infoG.id) {
      const dy = e.clientY - infoG.y0, [of, lo, hi] = INFO_Y[infoG.kind];
      if (!infoG.moved && Math.abs(dy) < 5) return;
      infoG.moved = true;
      of().positionY = r3(clamp(infoG.p0 + dy / stage.getBoundingClientRect().height, lo, hi));
      draw();
      return;
    }
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    // Кадр карточки считается не чаще, чем рисует экран.
    if (!SC) moveGesture(); else moveRaf ||= requestAnimationFrame(() => { moveRaf = 0; if (root) moveGesture(); });
  });
  const up = (e) => {
    if (infoG && e.pointerId === infoG.id && infoG.kind === "card") {
      if (moveRaf) { cancelAnimationFrame(moveRaf); moveRaf = 0; }
      infoG = null;
      if (SC.drop()) { haptic("soft"); draw(); }
      return;
    }
    if (infoG && e.pointerId === infoG.id && infoG.kind === "num") {
      infoG = null;
      if (e.type === "pointerup") setLayer("num");
      return;
    }
    if (infoG && e.pointerId === infoG.id) {
      const moved = infoG.moved; infoG = null;
      if (moved) { haptic("soft"); changed({ refill: true, look: false }); }
      return;
    }
    if (moveRaf && ptrs.has(e.pointerId)) { cancelAnimationFrame(moveRaf); moveRaf = 0; moveGesture(); }
    if (!ptrs.delete(e.pointerId)) return;
    if (ptrs.size) return startGesture(null);
    const moved = G?.moved, put = moved && G.put;
    G = null;
    guides(false, false);
    tip("");
    all(".fs-sel").forEach((el) => el.classList.remove("on"));
    for (const z of [q("mzL"), q("mzR")]) z.classList.remove("on", "hot");
    if (!moved) return;
    haptic("soft");
    const was = put && { ...AT };
    put?.end();
    // Moving, resizing and bending keep the chosen ready look.
    changed({ refill: true, look: false });
    if (put && !matchMedia("(prefers-reduced-motion: reduce)").matches) for (const id of ["main", "tr"]) {
      // Отпустили буквами на буквах: слой встаёт рядом плавно.
      const d = (was[id] - AT[id]) * stage.getBoundingClientRect().height;
      if (Math.abs(d) > 1) q(id === "tr" ? "trSel" : "sel").animate([{ translate: `0 ${d.toFixed(1)}px` }, { translate: "0 0" }], { duration: 200, easing: "cubic-bezier(.2,.8,.2,1)" });
    }
    layAgain();
    fitStage();
  };
  // A long press on the letters of the card must not call the phone's own text tools: on an iPhone the magnifier with a
  // selected word lay over the topic that was being moved (Mi's screenshot 2026-12-26). The buttons keep their taps.
  stage.addEventListener("touchstart", (e) => { if (e.cancelable && !e.target.closest("button, input")) e.preventDefault(); }, { passive: false });
  stage.addEventListener("pointerup", up);
  stage.addEventListener("pointercancel", up);
  // Desktop: the wheel resizes.
  stage.addEventListener("wheel", (e) => {
    const on = e.target.closest("[data-layer]"), cap = !on && onCard() && V.picked && e.target.closest("[data-fs=cap]");
    if (!on && !cap) return;
    e.preventDefault();
    if (on && (on.dataset.layer !== V.layer || !V.picked)) setLayer(on.dataset.layer);
    setSize(sizeNow() - Math.sign(e.deltaY) * (isQr() ? 1 : 2));
    changed({ refill: true, look: false });
  }, { passive: false });

  /* ---------- Пресеты: ready looks for the chosen layer ---------- */
  function looksIn(group) {
    return S.cat.looks.filter((l) => (l.group || "base") === group && l.langs.includes(layerLang()));
  }
  const lookIdNow = () => (isCap() ? "" : isTitle() ? s().title.styleId : isTr() ? s().translation.styleId : s().styleId);
  function renderCards() {
    if (!V.group || !looksIn(V.group).length) V.group = lookOf(lookIdNow())?.group || "base";
    q("langRow").classList.toggle("hidden", sub() || Boolean(LK));
    q("langSeg").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.l === lang()));
    q("groups").innerHTML = LOOK_GROUPS.map(([g, t]) => {
      const n = looksIn(g).length;
      return n ? `<button type="button" class="${V.group === g ? "on" : ""}" data-g="${g}">${t} <small>${n}</small></button>` : "";
    }).join("");
    q("groups").querySelectorAll("button").forEach((b) => (b.onclick = () => { V.group = b.dataset.g; renderCards(); q("cards").scrollLeft = 0; }));
    const list = looksIn(V.group), L = layerLang(), cur = lookIdNow();
    q("cards").innerHTML = list.map((it) => `<button type="button" class="fs-card${cur === it.id ? " on" : ""}" data-id="${esc(it.id)}">
        <span class="fs-cprev"><span class="fs-cm"></span></span><b>${esc(it.title)}</b></button>`).join("");
    q("cards").querySelectorAll(".fs-card").forEach((el, i) => {
      const full = lookStyle(list[i], L, s());
      paint(el.querySelector(".fs-cm"), null, full, 0.24, CARD_TEXT[L], "", L, L, sub() || opts.ayah ? -1 : 0);
      el.onclick = () => {
        // Only the chosen layer takes the look; its size, its place and the other layer stay.
        const fontOk = has(fontOf(full.font), SCRIPT[L]);
        if (isCap()) SC.capLook(V.layer, s(), full, fontOk);
        else cell.style = applyLookToLayer(s(), full, V.layer, { trSize: view().sizePx, fontOk });
        tg?.HapticFeedback?.selectionChanged?.();
        leaveStd();
        keep();
        fillPanes();
        q("cards").querySelectorAll(".fs-card").forEach((c) => c.classList.toggle("on", c === el));
        draw();
        head();
      };
    });
    const sel = q("cards").querySelector(".fs-card.on");
    if (sel) q("cards").scrollLeft = sel.offsetLeft - (q("cards").clientWidth - sel.offsetWidth) / 2;
  }

  /* ---------- ⭐ Мои ---------- */
  function renderMy() {
    const box = q("myList");
    const cur = LK ? null : s().styleId;
    // Готовый вид, который правят, стоит над своими стилями; изменённый можно вернуть (Mi 2026-12-24).
    const lkRow = LK ? `<div class="fs-my on" data-lk="1"><span class="fs-cprev"><span class="fs-cm"></span></span>
        <span class="fs-myname"><b>${esc(LK.title)}</b><small>${LK.edited() ? "Готовый вид, изменён вами" : "Готовый вид"}</small></span>
        ${LK.edited() ? '<button type="button" class="fs-mb fs-back" data-act="base">↺ Исходный</button>' : ""}</div>` : "";
    // «Стандартный» is always first (Mi 2026-12-12): built in, picked like any style, not renamed or deleted.
    // (the standard look of the feed that is open here is that very row above: one «Стандартный», not two)
    const std = LK && LK.title === STD_NAME ? "" : `<div class="fs-my fs-std${cur === STD_ID ? " on" : ""}" data-std="1">
        <span class="fs-cprev"><span class="fs-cm"></span></span>
        <span class="fs-myname"><b>${STD_NAME}</b><small>${opts.ayah ? "Аят, перевод и заголовок" : "Вид по умолчанию"}</small></span>
      </div>`;
    const empty = S.my.length ? "" : `<p class="fs-empty">Своих стилей пока нет: «Сохранить как» вверху.</p>`;
    box.innerHTML = lkRow + std + empty + S.my.map((m) => `<div class="fs-my${cur === `my:${m.id}` ? " on" : ""}" data-id="${esc(m.id)}">
        <span class="fs-cprev"><span class="fs-cm"></span></span>
        ${V.renaming === m.id
          ? `<span class="fs-myname"><input type="text" maxlength="40" value="${esc(m.name)}" data-rn /></span><button type="button" class="fs-mb ok" data-act="rnok">OK</button>`
          : `<span class="fs-myname"><b>${esc(m.name)}</b><small>${esc(fontOf(m.style.font).label)}</small></span>
             <button type="button" class="fs-mb" data-act="rn" aria-label="Переименовать">${svg("pen")}</button><button type="button" class="fs-mb" data-act="del" aria-label="Удалить">${svg("close")}</button>`}
      </div>`).join("");
    if (LK) {
      const el = box.querySelector("[data-lk]");
      paint(el.querySelector(".fs-cm"), null, s(), 0.22, CARD_TEXT.ar, "", "ar", "ar", -1);
      const back = el.querySelector("[data-act=base]");
      if (back) back.onclick = async () => {
        if (!(await confirmMsg(`Вернуть виду «${LK.title}» исходные шрифты, цвета и места?`))) return;
        cell.style = fillStyle(clone(LK.reset()));
        lkSig = JSON.stringify(cell.style);
        V.group = null;
        fillPanes(); draw(); head(); renderMy();
      };
    }
    const stdEl = box.querySelector(".fs-std");
    if (stdEl) {
      const st = standardStyle(Boolean(opts.ayah)), L = st.mainLang || "ru";
      paint(stdEl.querySelector(".fs-cm"), null, st, 0.22, CARD_TEXT[L], "", L, L, 0);
      stdEl.onclick = () => {
        toOwn(standardStyle(Boolean(opts.ayah)));
        tg?.HapticFeedback?.selectionChanged?.();
        saved(); fillPanes(); draw(); head(); renderMy();
      };
    }
    box.querySelectorAll(".fs-my[data-id]").forEach((el) => {
      const m = S.my.find((x) => x.id === el.dataset.id);
      const st = fillStyle(m.style), L = st.mainLang || "ru";
      paint(el.querySelector(".fs-cm"), null, st, 0.22, CARD_TEXT[L], "", L, L, 0);
      el.onclick = async (e) => {
        const act = e.target.closest("[data-act]")?.dataset.act;
        if (e.target.matches("[data-rn]")) return;
        if (act === "rn") { V.renaming = m.id; renderMy(); box.querySelector("[data-rn]")?.focus(); return; }
        if (act === "rnok") {
          const name = box.querySelector("[data-rn]").value.trim();
          V.renaming = null;
          if (name && name !== m.name) S.my = await S.api(`/text-presets/${encodeURIComponent(m.id)}`, { method: "PUT", body: JSON.stringify({ name }) }).catch(() => S.my);
          renderMy(); head();
          return;
        }
        if (act === "del") {
          const ok = await confirmMsg(`Удалить стиль «${m.name}»?`);
          if (!ok) return;
          S.my = await S.api(`/text-presets/${encodeURIComponent(m.id)}`, { method: "DELETE" }).catch(() => S.my);
          if (S.style.styleId === `my:${m.id}`) { S.style.styleId = ""; saved(); }
          renderMy(); head();
          return;
        }
        // pick it: it becomes the look of every new video (both layers and their places), and can be changed right here
        toOwn({ ...fillStyle(m.style), styleId: `my:${m.id}` });
        SC?.takeTr(s(), flip(), m.id);
        tg?.HapticFeedback?.selectionChanged?.();
        saved();
        fillPanes();
        draw();
        head();
        renderMy();
      };
    });
    box.querySelector("[data-rn]")?.addEventListener("keydown", (e) => { if (e.key === "Enter") box.querySelector("[data-act=rnok]").click(); });
  }
  function confirmMsg(t) {
    return new Promise((res) => {
      if (tg?.showConfirm) {
        try { tg.showConfirm(t, (ok) => res(Boolean(ok))); return; } catch { /* old client */ }
      }
      res(window.confirm(t));
    });
  }

  /* ---------- the photo behind the example: from «Мои фото» ---------- */
  const picOf = (p) => (p.type === "image" ? p.thumb || p.url : p.thumb);
  function setBg(p, remember = true) {
    V.bg = p || null;
    const img = q("bg");
    img.classList.toggle("hidden", !p);
    root.classList.toggle("has-bg", Boolean(p));
    if (p) img.src = p.type === "image" ? p.url : p.thumb;
    else img.removeAttribute("src");
    if (remember && !SC) store.set("bg", p ? p.id || "" : "none");
    q("bgBtn").classList.toggle("on", Boolean(p));
  }
  /** By default the newest of the user's own photos lies behind the text (the last choice is remembered). */
  async function loadBg() {
    try { V.photos = ((await S.api("/photos")).photos || []).filter((p) => picOf(p)).slice(0, 30); } catch { V.photos = []; }
    if (!root) return;
    // На сцене стоит кадр самого вида: своё фото ложится под текст, только когда его выбрали здесь.
    const want = SC ? "none" : store.get("bg", "");
    if (want !== "none") setBg(V.photos.find((p) => p.id === want) || V.photos[0] || null, false);
    if (V.open === "bg") renderBg();
  }
  function renderBg() {
    const box = q("bgList");
    box.innerHTML = `<button type="button" class="fs-bgi none${V.bg ? "" : " on"}" data-bg="">${SC ? "Кадр вида" : "Без фото"}</button>
      <label class="fs-bgi add"><input type="file" accept="image/*" data-fs="bgFile" />＋<small>С телефона</small></label>`
      + V.photos.map((p, i) => `<button type="button" class="fs-bgi${V.bg === p ? " on" : ""}" data-bg="${i}"><img loading="lazy" alt="" src="${esc(picOf(p))}" /></button>`).join("");
    q("bgNote").textContent = "Фото только для примера, в ролик не попадает.";
    q("bgNote").classList.remove("hidden");
    box.querySelectorAll("[data-bg]").forEach((b) => (b.onclick = () => { setBg(b.dataset.bg === "" ? null : V.photos[Number(b.dataset.bg)]); haptic(); renderBg(); }));
    q("bgFile").onchange = (e) => { const f = e.target.files?.[0]; if (f) addBg(f); };
  }
  /** A photo from the phone: shown at once, and kept in «Мои фото» for the next time. */
  async function addBg(file) {
    const p = { type: "image", url: URL.createObjectURL(file), thumb: null };
    V.photos.unshift(p);
    setBg(p, false);
    renderBg();
    try {
      const r = await S.api("/photos", { method: "POST", body: JSON.stringify({ size: file.size, type: "image", name: file.name }) });
      const put = await fetch(r.uploadUrl, { method: "PUT", headers: { "Content-Type": file.type || "application/octet-stream" }, body: file });
      if (!put.ok) throw new Error(`загрузка не удалась (${put.status})`);
      await S.api(`/photos/${r.id}/done`, { method: "POST" });
      p.id = r.id;
      if (V.bg === p) store.set("bg", r.id);
    } catch (e) {
      // The photo still lies behind the example now; it just was not kept.
      if (root) q("bgNote").textContent = `Фото показано, но в «Мои фото» не сохранилось: ${e.message}`;
    }
  }

  /* ---------- the logo: a layer of the frame, kept in «Настройки → Логотип» (not in the text style) ---------- */
  // It is drawn where the video will have it. Dragging gives it a place of its own (parts of the frame), the
  // round handle and a pinch change its width; the tick in «Слои» is the same switch as in «Настройки → Логотип».
  let LG = null, lgTimer = 0;
  const lgOn = () => Boolean(LG?.has && LG.enabled);
  const logoPicked = () => q("logo").classList.contains("act");
  function logoPick(on) {
    if (!root || logoPicked() === on) return;
    q("logo").classList.toggle("act", on);
    if (on && V.picked) { V.picked = false; draw(); }
  }
  // The picture in the frame: the one the video takes, or the one just drawn here with a new look.
  let lgShown = "", lgSrc = null, lgSeq = 0, lgChain = Promise.resolve();
  /** Left top corner and size of the logo in frame pixels, as the render puts it. */
  function logoBox() {
    if (SC && shot?.logo) return shot.logo;
    const [W, H] = FORMATS[V.fmt], img = q("logoImg");
    return logoPlace(LG, W, H, img.naturalWidth ? img.naturalHeight / img.naturalWidth : 0.4);
  }
  const drawLogo = () => (SC ? draw() : placeLogo());
  function placeLogo() {
    const box = q("logo"), on = lgOn() && (!SC || shot?.logo);
    box.classList.toggle("hidden", !on);
    if (!on) return;
    const img = q("logoImg"), k = V.scale, url = lgShown || LG.url;
    if (img.dataset.src !== url) { img.dataset.src = url; img.src = url; img.onload = () => root && placeLogo(); }
    const b = logoBox();
    img.style.opacity = String(LG.opacity);
    Object.assign(box.style, { left: `${b.x * k}px`, top: `${b.y * k}px`, width: `${b.w * k}px` });
  }
  const putLogo = () => S.api("/logo", { method: "PUT", body: JSON.stringify(logoBody(LG)) }).then((x) => { if (x?.url) LG.url = x.url; opts.onLogo?.(x); });
  function saveLogo(now = false) {
    clearTimeout(lgTimer);
    const put = () => putLogo().catch((e) => alertMsg(`Логотип не сохранился: ${e.message}`));
    if (now) put(); else lgTimer = setTimeout(put, 500);
  }
  const lgText = () => (!LG ? "" : !LG.has ? "Не загружен" : `Ширина ${LG.widthPx}${LG.x !== undefined ? " · своё место" : ""}`);
  /** The logo's row in the list of layers. */
  function logoRow() {
    const on = lgOn(), cur = on && logoPicked(), sub = lgText();
    return `<div class="fs-lm${cur ? " cur" : ""}${on ? "" : " off"}" data-lm="logo" data-lg role="menuitemcheckbox" aria-checked="${on}">${TICK(on, " data-lgt")}<span><b>Логотип</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span>${PEN("logo", "Загрузить и оформить логотип")}</div>`;
  }
  function bindLogoRow(box, again) {
    const el = box.querySelector("[data-lg]");
    if (!el) return;
    el.onclick = (e) => {
      // the pencil, or a logo that is not uploaded yet: the logo panel (upload and look)
      if (e.target.closest("[data-pen]") || !LG?.has) {
        haptic();
        layMenu(false);
        if (LG?.has) { if (!LG.enabled) { LG.enabled = true; saveLogo(true); } logoPick(true); drawLogo(); }
        return showTab("logo");
      }
      haptic();
      if (e.target.closest("[data-lgt]")) { LG.enabled = !LG.enabled; if (!LG.enabled) logoPick(false); saveLogo(true); }
      else { if (!LG.enabled) { LG.enabled = true; saveLogo(true); } logoPick(true); }
      drawLogo();
      again();
    };
  }
  /* The logo panel: upload or replace the logo and give it a look. The look is drawn here from the logo as it was
     uploaded and sent as the picture the video takes, so the frame and the video show the same thing. */
  const lgMsg = (t, bad = false) => { q("lgMsg").textContent = t; q("lgMsg").classList.toggle("bad", bad); };
  function renderLogoPane() {
    const has = Boolean(LG?.has);
    q("lgUp").textContent = has ? "Заменить логотип" : "＋ Загрузить логотип";
    q("lgOpts").classList.toggle("fs-dim", !has);
    q("lgWm").disabled = q("lgReset").disabled = !has;
    if (!LG) return lgMsg("Логотип не загрузился. Закройте редактор и откройте снова.", true);
    // the panel can cover the logo in the frame, so it is shown here too, over the same photo
    const pi = q("lgPrevImg"), url = has ? lgShown || LG.url : "";
    if (pi.dataset.src !== url) { pi.dataset.src = url; if (url) pi.src = url; else pi.removeAttribute("src"); }
    pi.style.opacity = String(LG.opacity);
    q("lgPrev").style.backgroundImage = q("bg").classList.contains("hidden") ? "" : `url("${q("bg").src}")`;
    if (!has && !q("lgMsg").textContent) lgMsg("Загрузите картинку с логотипом: PNG, JPG или WebP.");
    root.querySelectorAll("[data-lgk]").forEach((seg) => {
      const k = seg.dataset.lgk, v = LG[k] || (k === "tint" ? "" : "none");
      seg.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === v));
    });
    q("lgTintBox").classList.toggle("hidden", LG.cut !== "mark");
    q("lgShadow").checked = Boolean(LG.shadow);
    q("lgOp").value = LG.opacity;
    q("lgOpVal").textContent = `${Math.round(LG.opacity * 100)}%`;
    slFill(q("lgOp"));
  }
  const lgSource = async () => (lgSrc ||= await logoSource(S.api));
  /** One thing after another: a file and the settings never overtake each other on the way to the server. */
  const lgQueue = (fn) => (lgChain = lgChain.then(fn, fn));
  /** A new look: drawn at once, then sent (only the last of several quick taps goes). */
  async function lgLook(patch) {
    if (!LG?.has) return;
    Object.assign(LG, patch);
    haptic();
    renderLogoPane();
    const my = ++lgSeq;
    try {
      const src = await lgSource();
      if (my !== lgSeq || !root) return;
      lgShown = bakeLogo(src, LG).toDataURL("image/png");
      drawLogo();
      requestAnimationFrame(() => root && fitStage());
      renderLogoPane();
      lgMsg("Сохраняю…");
      await lgQueue(async () => {
        if (my !== lgSeq) return;
        await sendLogo(S.api, src, LG, !LG.hasSrc);
        LG.hasSrc = true;
        await putLogo();
        if (my === lgSeq && root) lgMsg("✓ Сохранено");
      });
    } catch (e) { if (root) lgMsg(`Не сохранилось: ${e.message}`, true); }
  }
  q("lgFile").onclick = (e) => { e.target.value = ""; };
  q("lgFile").onchange = async (e) => {
    const f = e.target.files[0];
    if (!f || !LG) return;
    lgMsg("Загружаю логотип…");
    const my = ++lgSeq;
    try {
      const src = await fileCanvas(f);
      await lgQueue(async () => {
        const out = await sendLogo(S.api, src, LG, true);
        lgSrc = src;
        Object.assign(LG, { has: true, hasSrc: true, enabled: true }); // a new logo is meant to be used
        if (my === lgSeq) lgShown = out.toDataURL("image/png");
        await putLogo();
      });
      if (!root) return;
      haptic("success");
      lgMsg("✓ Логотип загружен");
      logoPick(true);
      drawLogo();
      renderLogoPane();
      layAgain();
    } catch (err) { if (root) lgMsg(err.message, true); }
  };
  root.querySelectorAll("[data-lgk]").forEach((seg) => seg.querySelectorAll("button").forEach((b) => (b.onclick = () => lgLook({ [seg.dataset.lgk]: b.dataset.v }))));
  q("lgShadow").onchange = () => lgLook({ shadow: q("lgShadow").checked });
  const LG_PLAIN = { cut: "none", tint: "", shape: "none", plate: "none", frame: "none", shadow: false };
  // «Водяной знак»: only the sign, white and half-transparent.
  q("lgWm").onclick = () => lgLook({ ...LG_PLAIN, cut: "mark", tint: "#ffffff", opacity: 0.35 });
  q("lgReset").onclick = () => lgLook({ ...LG_PLAIN, opacity: 0.85 });
  q("lgOp").oninput = () => {
    if (!LG?.has) return;
    LG.opacity = Math.round(Number(q("lgOp").value) * 100) / 100;
    q("lgOpVal").textContent = `${Math.round(LG.opacity * 100)}%`;
    drawLogo();
    q("lgPrevImg").style.opacity = String(LG.opacity);
    saveLogo();
  };
  async function loadLogo() {
    try { LG = await S.api("/logo"); } catch { LG = null; }
    if (!root || !LG) return;
    drawLogo();
    drawMask();
    layAgain();
    if (V.open === "logo") renderLogoPane();
  }
  {
    const box = q("logo"), lp = new Map();
    let g = null;
    const start = (handle) => {
      const p = [...lp.values()], b = logoBox(), r = box.getBoundingClientRect();
      g = { handle, b, w: LG.widthPx, p0: p.map((x) => ({ ...x })), c: { x: r.left + r.width / 2, y: r.top + r.height / 2 }, moved: false };
      g.d = p.length === 2 ? Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y) || 1 : Math.hypot(p[0].x - g.c.x, p[0].y - g.c.y) || 1;
    };
    box.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      try { box.setPointerCapture?.(e.pointerId); } catch { /* a pointer that is already gone */ }
      lp.set(e.pointerId, { x: e.clientX, y: e.clientY });
      logoPick(true);
      start(lp.size === 1 && e.target.closest("[data-lh]") ? "size" : null);
    });
    box.addEventListener("pointermove", (e) => {
      if (!lp.has(e.pointerId) || !g) return;
      lp.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const p = [...lp.values()], [W, H] = FORMATS[V.fmt], k = V.scale;
      const size = (ratio) => {
        // it grows and shrinks around its middle
        const cx = (g.b.x + g.b.w / 2) / W, cy = (g.b.y + g.b.h / 2) / H;
        LG.widthPx = Math.round(clamp(g.w * ratio, 60, 400));
        LG.x = r3(cx); LG.y = r3(cy);
        SC?.home("logo");
        tip(`Логотип: ширина ${LG.widthPx}`);
      };
      if (p.length >= 2 && g.p0.length >= 2) size(Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y) / g.d);
      else if (g.handle === "size") size(Math.hypot(p[0].x - g.c.x, p[0].y - g.c.y) / g.d);
      else {
        const dx = p[0].x - g.p0[0].x, dy = p[0].y - g.p0[0].y;
        if (!g.moved && Math.hypot(dx, dy) < 5) return;
        let x = clamp((g.b.x + g.b.w / 2 + dx / k) / W, 0, 1), y = clamp((g.b.y + g.b.h / 2 + dy / k) / H, 0, 1);
        const sv = Math.abs(x - 0.5) < MID_X;
        if (sv) x = 0.5;
        guides(sv, false);
        LG.x = r3(x); LG.y = r3(y);
        SC?.home("logo");
      }
      g.moved = true;
      drawLogo();
    });
    const end = (e) => {
      if (!lp.delete(e.pointerId)) return;
      if (lp.size) return start(null);
      const moved = g?.moved;
      g = null;
      guides(false, false);
      tip("");
      if (!moved) return;
      haptic("soft");
      // the place is kept as the render will clamp it, so the numbers and the picture agree
      const [W, H] = FORMATS[V.fmt], b0 = logoBox(), b = SC ? logoPlace(LG, W, H, b0.h / b0.w) : b0;
      LG.x = r3((b.x + b.w / 2) / W); LG.y = r3((b.y + b.h / 2) / H);
      if (SC) draw();
      saveLogo();
      layAgain();
    };
    box.addEventListener("pointerup", end);
    box.addEventListener("pointercancel", end);
    box.addEventListener("wheel", (e) => {
      e.preventDefault();
      logoPick(true);
      const [W, H] = FORMATS[V.fmt], b = logoBox();
      LG.x = r3((b.x + b.w / 2) / W); LG.y = r3((b.y + b.h / 2) / H);
      LG.widthPx = Math.round(clamp(LG.widthPx - Math.sign(e.deltaY) * 10, 60, 400));
      drawLogo();
      saveLogo();
    }, { passive: false });
  }

  /* ---------- controls of the panels (they work on the chosen layer) ---------- */
  const show = (key, v) => { const b = root.querySelector(`[data-val="${key}"]`); if (b) b.textContent = v; };
  /** Where each control's value is kept: L and fx belong to the chosen layer, m to the whole style. */
  // "sh": the simple shadow. Each layer has its own; before the main text's one changes, the translation and the
  // title (which followed it in older styles) keep what they had.
  const shadowStore = () => {
    const st = s();
    if (V.layer === "main") { for (const o of [st.translation, st.title]) if (o.shadow === undefined) o.shadow = st.shadow; return st; }
    return raw();
  };
  const target = { m: () => s(), sh: shadowStore };
  /** One value of the chosen layer is changed by a slider, a colour or a switch. */
  const setVal = (g, k, v) => {
    if (g === "qr") setQr(k, v);
    else if (g === "fx" || g === "tf") put({ fx: { [k]: v } });
    else if (g === "L" || (g === "sh" && isCap())) put({ [k]: v });
    else target[g]()[k] = v;
  };
  /**
   * The look of the QR code is one for the user, not a part of the style. What is chosen shows at once: a shadow or a rim that
   * was off comes on with its first change, a rim of a colour is dense enough to be seen on the picture.
   */
  const SH_ON = 55, RIM_ON = 90;
  function setQr(k, v) {
    const st = QR.style(), p = k === "shOn" ? { shA: v ? SH_ON : 0 } : { [k]: v };
    if (["shX", "shY", "shB"].includes(k) && !st.shA) p.shA = SH_ON;
    if (k === "rim") { p.rimA = v === "#FFFFFF" ? 38 : RIM_ON; if (!st.rimW) p.rimW = 1; }
    if (k === "plate" && !st.plateA) p.plateA = 47;
    QR.set(p);
  }
  const readVal = (g, k) => {
    if (g === "qr") return QR ? QR.style()[k] : 0;
    if (g === "pos") return k === "positionX" ? posView().x : posView().y;
    if (g === "L") return isQr() ? 0 : view()[k];
    const v = fxNow()[k];
    return v === undefined ? (g === "tf" ? TF_NEUTRAL[k] : 0) : v;
  };
  const labelOf = (g, k, v) => (g === "L" && k === "sizePx" && isSign() ? `${v}%` : g === "pos" || k === "boxOpacity" ? `${Math.round(v * 100)}%` : `${v}${UNITS[k] ?? ""}`);
  function fillPanes() {
    const st = s(), qr = isQr() ? QR.style() : null, v = qr ? { color: "#FFFFFF", outlineColor: "#000000", outlinePx: 0, shadow: false } : view(), f = fxNow(), tr = sub();
    const size = root.querySelector('[data-r="L.sizePx"]');
    [size.min, size.max] = SC && isCap() ? SC.capSize[V.layer] : [tr ? 24 : 36, 140];
    // What this layer has at all: a sign and the footnote have no plate, no glow and no letter spacing, a caption keeps its place.
    const sign = isSign(), cap = onCard();
    if (V.lookTab === "box" && sign) V.lookTab = "text";
    const hide = (k, on) => (typeof k === "string" ? q(k) : k)?.classList.toggle("hidden", on);
    const slBox = (k) => root.querySelector(`[data-r="${k}"]`)?.closest(".fs-sl");
    hide(root.querySelector('[data-lt="box"]'), sign);
    hide(slBox("fx.glow"), sign);
    hide("alignRow", cap); hide("posBox", cap);
    q("colorLbl").textContent = V.layer === "num" ? "Цвет знака" : "Цвет текста";
    all("[data-r]").forEach((inp) => {
      const [g, k] = inp.dataset.r.split(".");
      const val = readVal(g, k);
      inp.value = val;
      show(inp.dataset.r, labelOf(g, k, val));
    });
    const colours = { "L.color": v.color, "L.outlineColor": v.outlineColor, "m.activeWordColor": st.activeWordColor, "fx.boxColor": f.boxColor || "#000000", ...(QR ? { "qr.ink": QR.style().ink, "qr.rim": QR.style().rim, "qr.plate": QR.style().plate } : {}) };
    for (const [key, c] of Object.entries(colours)) {
      const sw = root.querySelector(`[data-sw="${key}"]`);
      sw.querySelectorAll("[data-c]").forEach((b) => b.classList.toggle("on", b.dataset.c.toUpperCase() === c.toUpperCase()));
      const own = sw.querySelector("[data-cc]");
      own.value = c.toLowerCase();
      own.parentElement.classList.toggle("on", !SWATCHES.some((x) => x.toUpperCase() === c.toUpperCase()));
      own.parentElement.style.setProperty("--c", c);
    }
    const toggles = { "sh.shadow": cap ? v.shadow : raw().shadow ?? st.shadow, "m.popActiveWord": st.popActiveWord, "fx.box": f.box, "qr.shOn": Boolean(QR?.style().shA) };
    for (const [key, on] of Object.entries(toggles)) root.querySelector(`[data-t="${key}"]`).checked = Boolean(on);
    q("activeBox").classList.toggle("hidden", tr);
    all("[data-al]").forEach((b) => b.classList.toggle("on", b.dataset.al === (raw().align || "center")));
    const room = roomOf(V.layer), lw = Math.round((lineBox(room.x, room.w, FORMATS[V.fmt][0]).width / FORMATS[V.fmt][0]) * 100);
    q("anLen").value = lw;
    q("anLenVal").textContent = `${Math.round(lineBox(room.x, room.w, FORMATS[V.fmt][0]).width)} px · ${lw}%`;
    q("anTitle").textContent = `Место: ${layName(V.layer)}`;
    const pv = posView(), blk = cap ? { w: 0, h: 0 } : blockOf(), cur = cap ? 0 : anchorOf(raw().align, pv.x, blk.w, pv.y, blk.h);
    all("[data-an]").forEach((b) => b.classList.toggle("on", Number(b.dataset.an) === cur));
    // a Quran reel has no word highlighted in turn
    if (opts.ayah) q("activeBox").classList.add("hidden");
    q("boxOpts").classList.toggle("hidden", !f.box);
    q("outlineNote").classList.toggle("hidden", !f.box);
    all("[data-lt]").forEach((b) => b.classList.toggle("on", b.dataset.lt === V.lookTab));
    all("[data-look]").forEach((p) => p.classList.toggle("hidden", Boolean(qr) || p.dataset.look !== V.lookTab));
    all("[data-qlook]").forEach((p) => p.classList.toggle("hidden", p.dataset.qlook !== V.lookTab));
    hide("qrBox", !qr);
    if (qr) fillQr(qr);
    all("[data-op]").forEach((b) => {
      const p = OUTLINE_PRESETS.find((x) => x.id === b.dataset.op);
      b.classList.toggle("on", !f.box && v.outlineColor.toUpperCase() === p.color && v.outlinePx === p.px && f.shadowBlur === p.blur);
    });
    const tfId = transformIdOf(f, animOf(V.layer).anim);
    all("[data-tp]").forEach((b) => b.classList.toggle("on", b.dataset.tp === tfId));
    fillAnim();
    renderFonts();
    q("arBox").classList.toggle("hidden", tr || has(fontOf(st.font), "ar"));
    fontSelect(q("arFont"), st.arabicFont, "ar");
    q("trPlace").value = st.translation.place;
    q("trLangSeg").innerHTML = Object.entries(LANG_NAMES).filter(([k]) => k !== lang()).map(([k, t]) => `<button type="button" data-tl="${k}" class="${k === trLang() ? "on" : ""}">${t}</button>`).join("");
    q("trLangSeg").querySelectorAll("button").forEach((b) => (b.onclick = () => { V.trLang = b.dataset.tl; fillPanes(); draw(); if (V.open === "presets") renderCards(); }));
    q("trLangRow").classList.toggle("hidden", Boolean(opts.ayah)); // a Quran reel has its translation chosen on the page
    // Arabic letters are joined: neither the frame nor the reel puts spacing inside an Arabic word (ass.ts `\\fsp0`), so
    // a layer of Arabic has no «Между буквами»: a slider that changes nothing reads as a broken one.
    hide(slBox("fx.spacing"), sign || layerLang() === "ar");
    layAgain();
    all(".fs-slt input").forEach(slFill);
  }
  /**
   * «Оформление аята» (Mi 2026-12-24: «выбор отображения аятов… выпадашка с примерами, по примеру, как мы выбираем шрифты…
   * в отдельно взятом виде выбрать любое отображение аятов, нумерации»). У слоя с аятом лента шрифтов — карточки с началом
   * самого аята этим письмом и выбранным знаком номера; под ней лента «Номер аята» (без номера и три знака). Шрифты с
   * полными знаками Корана стоят первыми (`opts.ayahLook.fonts`), и размер при смене такого шрифта пересчитывается, чтобы
   * строка осталась той же ширины (правило «Строка 1000 px», `ayahPxFor` на сервере). Номер — настройка кадра этого вида.
   */
  const AL = opts.ayahLook || null;
  const ayahLayer = () => Boolean(AL) && !isTitle() && !onCard() && layerLang() === "ar";
  const MARKS = [["", "Без номера"], ["mushaf", "Мусхаф"], ["ring", "Кольцо"], ["rosette", "Узор"]];
  // the sign as the reel draws it: the mushaf's own ornate digit, the ring «۝» of Noto Naskh, the rosette of our font
  const MARK_FONT = { mushaf: "'KFGQPC Uthmanic Script HAFS'", ring: "'Noto Naskh Arabic'", rosette: "'Firdaws Ayah Rosette'" };
  const markHtml = (m) => (MARK_FONT[m] ? `<span class="fs-mk" style="font-family:${MARK_FONT[m]},serif;font-weight:${m === "mushaf" ? 400 : 700}">${m === "rosette" ? String.fromCodePoint(0xE007) : m === "ring" ? "\u06DD٧" : "٧"}</span>` : "");
  /** The strip of the number's signs, under the writings of the ayah and as the «font» of the sign itself. */
  function renderNums() {
    const num = AL.num(), mark = num.on ? num.mark : "";
    q("nums").innerHTML = MARKS.map(([m, t]) => `<button type="button" class="${m === mark ? "on" : ""}" data-mk="${m}"><span dir="rtl">${markHtml(m) || "—"}</span><b>${t}</b></button>`).join("");
    q("nums").querySelectorAll("button").forEach((b) => (b.onclick = () => {
      haptic();
      AL.setNum(b.dataset.mk ? { on: true, mark: b.dataset.mk } : { on: false, mark: num.mark });
      draw(); if (V.layer === "num" || onCard()) { fillPanes(); head(); } else renderFonts(); layAgain();
    }));
  }
  /** The QR code in «Текст»: its size and the fonts of its lines; the rest of what it can is in «Все настройки QR-кода». */
  function fillQr(st) {
    all("[data-qs]").forEach((b) => b.classList.toggle("on", b.dataset.qs === st.size));
    const info = st.look !== "code", ru = info && (st.ru || st.origin || st.num);
    q("qrInk").classList.toggle("hidden", !(info && (st.ar || ru)));
    q("qrArBox").classList.toggle("hidden", !(info && st.ar));
    q("qrRuBox").classList.toggle("hidden", !ru);
    q("qrShBox").classList.toggle("fs-dim2", !st.shA);
    for (const [k, box, key, txt] of [["ar", "qrAr", "arFont", "سورة"], ["ru", "qrRu", "ruFont", "СУРА"]]) {
      q(box).innerHTML = QR.fonts[k].map((f) => `<button type="button" class="${f.id === st[key] ? "on" : ""}" data-qf="${esc(f.id)}"><span style="font-family:'${esc(f.family)}',sans-serif;font-weight:${f.weight}">${txt}</span><b>${esc(f.label)}</b></button>`).join("");
      q(box).querySelectorAll("button").forEach((b) => (b.onclick = () => { QR.set({ [key]: b.dataset.qf }); haptic(); draw(); fillPanes(); }));
    }
  }
  function renderFonts() {
    const sign = isSign(), qr = isQr();
    q("fonts").classList.toggle("hidden", sign || qr);
    q("fontsLbl").classList.toggle("hidden", sign || qr);
    if (sign || qr) { q("numBox").classList.toggle("hidden", V.layer !== "num"); if (V.layer === "num") renderNums(); return; }
    const cv = isCap() ? view() : null, tr = sub() && V.layer !== "rec", sc = SCRIPT[layerLang()], cur = cv ? (cv.auto ? "auto" : cv.font) : raw().font, ay = ayahLayer();
    let good = S.cat.fonts.filter((f) => has(f, sc));
    q("fontsLbl").textContent = ay ? "Написание аята" : "Шрифт";
    q("fonts").classList.toggle("fs-ayahs", ay);
    q("numBox").classList.toggle("hidden", !ay);
    if (ay) {
      const picks = AL.fonts().map((x) => x.id), num = AL.num(), mark = num.on ? num.mark : "";
      good = [...picks.map((id) => good.find((f) => f.id === id)).filter(Boolean), ...good.filter((f) => !picks.includes(f.id))];
      // the beginning of the ayah itself (two words) with the chosen number sign, as it will stand in the frame
      const words = (opts.sample?.ar || AYAH.ar).split(/\s+/).filter((w) => !/^\u06DD/.test(w)).slice(0, 2).join(" ");
      q("fonts").innerHTML = good.map((f) => `<button type="button" class="${f.id === cur ? "on" : ""}" data-font="${esc(f.id)}">
        <span dir="rtl" style="font-family:'${esc(f.family)}',serif;font-weight:${f.weight}">${esc(words)}${markHtml(mark)}</span><b>${esc(f.label)}</b></button>`).join("");
      renderNums();
    } else {
      const sample = { cyr: "Аа", lat: "Aa", ar: "بسم" }[sc];
      q("fonts").innerHTML = (tr ? `<button type="button" class="${cur === "auto" ? "on" : ""}" data-font="auto"><span>✦</span><b>Сам подберу</b></button>` : "")
        + good.map((f) => `<button type="button" class="${f.id === cur ? "on" : ""}" data-font="${esc(f.id)}">
        <span style="font-family:'${esc(f.family)}',sans-serif;font-weight:${f.weight}">${sample}</span><b>${esc(f.label)}</b></button>`).join("");
    }
    q("fonts").querySelectorAll("button").forEach((b) => (b.onclick = () => {
      if (cv) { put({ font: b.dataset.font }); haptic(); changed({ refill: true }); return; }
      const o = raw(), was = o.font;
      o.font = b.dataset.font;
      if (ay) {
        const px = (id) => AL.fonts().find((x) => x.id === id)?.px;
        if (px(was) && px(o.font)) setSize(Math.round((view().sizePx * px(o.font)) / px(was)));
        if (o === s()) o.arabicFont = o.font;
      }
      haptic();
      changed({ refill: true });
    }));
  }
  /** The fill of a slider's bar and the place of its knob: a share 0…1, written on the two parts that read it. */
  function slFill(inp) {
    const a = Number(inp.min) || 0, b = Number(inp.max) || 100, p = b > a ? clamp((Number(inp.value) - a) / (b - a), 0, 1) : 0;
    const box = inp.parentElement, v = p.toFixed(4);
    if (box._p === v) return;
    box._p = v;
    box.querySelector(".fs-slf").style.setProperty("--slp", v);
    box.querySelector(".fs-slk").style.setProperty("--slp", v);
  }
  /*
   * Sliders under a finger: a tap anywhere on the track puts the knob there, a drag carries it; a knob taken by itself
   * does not jump. The track takes the finger whole (touch-action: none) and holds it to the end (pointer capture from
   * the first touch): with the browser free to scroll, an iPhone took the finger away after a moment (Mi 2026-12-24:
   * «захватывается буквально на секунду, передвигается и всё»). The panel still scrolls up and down from a track: a
   * finger that starts along the height moves the panel by script, and the slider keeps its value.
   */
  {
    const KNOB = 28;
    let sl = null;
    const put = (inp, x) => {
      const r = inp.parentElement.getBoundingClientRect(), a = Number(inp.min) || 0, b = Number(inp.max) || 100, st = Number(inp.step) || 1;
      const f = clamp((x - r.left - KNOB / 2) / Math.max(1, r.width - KNOB), 0, 1);
      const v = String(Math.round(clamp(a + Math.round((f * (b - a)) / st) * st, a, b) * 1000) / 1000);
      if (v === inp.value) return;
      inp.value = v;
      inp.dispatchEvent(new Event("input", { bubbles: true }));
    };
    root.addEventListener("pointerdown", (e) => {
      const box = e.target.closest(".fs-slt");
      if (!box || e.button > 0 || sl) return;
      const inp = box.querySelector("input"), r = box.getBoundingClientRect();
      const at = r.left + KNOB / 2 + (Number(box._p) || 0) * (r.width - KNOB);
      const body = box.closest(".fs-body");
      sl = { id: e.pointerId, inp, box, x: e.clientX, y: e.clientY, on: false, off: Math.abs(e.clientX - at) <= 22 ? at - e.clientX : 0, body, top: body ? body.scrollTop : 0, scroll: false };
      try { box.setPointerCapture(sl.id); } catch { /* a pointer that is already gone */ }
    });
    root.addEventListener("pointermove", (e) => {
      if (!sl || e.pointerId !== sl.id) return;
      if (sl.scroll) { sl.body.scrollTop = sl.top - (e.clientY - sl.y); return; }
      if (!sl.on) {
        const dx = Math.abs(e.clientX - sl.x), dy = Math.abs(e.clientY - sl.y);
        // The finger is on a slider, so a sideways move of 4 px takes the knob, however the finger wobbles. Only a move
        // that goes plainly up or down (10 px, twice as far as sideways) scrolls the panel, if it has where to scroll.
        if (dx < 4) {
          if (dy >= 10 && dy > dx * 2 && sl.body && sl.body.scrollHeight > sl.body.clientHeight + 1) { sl.scroll = true; sl.body.scrollTop = sl.top - (e.clientY - sl.y); }
          return;
        }
        sl.on = true;
        sl.box.classList.add("drag");
      }
      put(sl.inp, e.clientX + sl.off);
    });
    const end = (e, tap) => {
      if (!sl || e.pointerId !== sl.id) return;
      const g = sl;
      sl = null;
      g.box.classList.remove("drag");
      try { g.box.releasePointerCapture(g.id); } catch { /* released by itself */ }
      if (tap && !g.on && !g.scroll && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 8) { put(g.inp, e.clientX); haptic(); }
    };
    root.addEventListener("pointerup", (e) => end(e, true));
    root.addEventListener("pointercancel", (e) => end(e, false));
    // the label of a slider must not hand its tap to the input a second time
    root.addEventListener("click", (e) => { if (e.target.closest(".fs-sl") && !e.target.closest("input")) e.preventDefault(); });
    root.addEventListener("input", (e) => { if (e.target.type === "range") slFill(e.target); });
  }
  function fontSelect(sel, current, script) {
    const good = S.cat.fonts.filter((f) => has(f, script));
    sel.innerHTML = good.map((f) => `<option value="${esc(f.id)}"${f.id === current ? " selected" : ""}>${esc(f.label)}</option>`).join("");
    if (![...sel.options].some((o) => o.value === current)) sel.insertAdjacentHTML("beforeend", `<option value="${esc(current)}" selected>${esc(fontOf(current).label)}</option>`);
  }

  all("[data-r]").forEach((inp) => inp.addEventListener("input", () => {
    const [g, k] = inp.dataset.r.split(".");
    const v = Number(inp.value);
    if (g === "pos" && k === "positionY") putY(v);
    else if (g === "pos") own()[k] = v;
    else if (g === "L" && k === "sizePx") setSize(v);
    else setVal(g, k, v);
    show(inp.dataset.r, labelOf(g, k, v));
    if (g === "qr") {
      const on = root.querySelector('[data-t="qr.shOn"]'), a = QR.style().shA, sl = root.querySelector('[data-r="qr.shA"]');
      on.checked = a > 0; q("qrShBox").classList.toggle("fs-dim2", !a);
      if (k !== "shA" && Number(sl.value) !== a) { sl.value = a; show("qr.shA", labelOf(g, "shA", a)); slFill(sl); }
      draw();
      return;
    }
    // Size, shape and place keep the chosen ready look; the look of the letters does not.
    const geometry = g === "pos" || g === "tf" || k === "sizePx";
    if (!geometry) unlook();
    leaveStd();
    keep();
    draw();
    head();
    if (g === "tf" || k === "sizePx") flashTip(k === "sizePx" ? sizeTip() : "");
    if (g === "tf") { const id = transformIdOf(fxNow(), animOf(V.layer).anim); all("[data-tp]").forEach((b) => b.classList.toggle("on", b.dataset.tp === id)); }
  }));
  all("[data-sw]").forEach((sw) => {
    const [g, k] = sw.dataset.sw.split(".");
    const set = (c) => { setVal(g, k, c.toUpperCase()); haptic(); if (g === "qr") { draw(); fillPanes(); } else changed({ refill: true }); };
    sw.querySelectorAll("[data-c]").forEach((b) => (b.onclick = () => set(b.dataset.c)));
    sw.querySelector("[data-cc]").addEventListener("input", (e) => set(e.target.value));
  });
  /**
   * The phone's colour window lies over the frame. While it is open, the frame slides up so the text being coloured
   * stays in sight above it, and comes back when the window closes (Mi 2026-12-12). The page is not told exactly
   * when the window closes, so any of change, blur, focus back or the next touch brings the frame back.
   */
  let pickAt = 0;
  const endPick = () => { if (!V.picking || Date.now() - pickAt < 400) return; V.picking = false; fitStage(); };
  all("[data-cc]").forEach((inp) => {
    inp.addEventListener("click", () => { V.picking = true; pickAt = Date.now(); fitStage(); });
    inp.addEventListener("change", () => { pickAt = 0; endPick(); });
    inp.addEventListener("blur", () => { pickAt = 0; endPick(); });
  });
  addEventListener("focus", endPick);
  root.addEventListener("pointerdown", endPick, true);
  all("[data-t]").forEach((inp) => inp.addEventListener("change", () => {
    const [g, k] = inp.dataset.t.split(".");
    setVal(g, k, inp.checked);
    if (g === "qr") { draw(); fillPanes(); return; }
    changed({ refill: k === "box" });
  }));
  all("[data-lt]").forEach((b) => (b.onclick = () => { V.lookTab = b.dataset.lt; fillPanes(); fitStage(); }));
  all("[data-op]").forEach((b) => (b.onclick = () => {
    const p = OUTLINE_PRESETS.find((x) => x.id === b.dataset.op);
    // (made for the big letters of a text: on a small caption the outline is thinner by as much)
    const thin = isCap() && !isSign() ? Math.min(1, view().sizePx / 72) : isSign() ? 0.5 : 1;
    put({ outlineColor: p.color, outlinePx: Math.max(0.5, Math.round(p.px * thin * 2) / 2), fx: isSign() ? {} : { shadowBlur: p.blur, box: false } });
    haptic();
    changed({ refill: true });
  }));
  all("[data-tp]").forEach((b) => {
    const p = TRANSFORM_PRESETS.find((x) => x.id === b.dataset.tp);
    b.querySelector("b").style.transform = lineTransform(transformOf(p), 0.12);
    b.onclick = () => { put({ fx: transformOf(p) }); setShapeAnim(p); haptic(); changed({ refill: true, look: false }); fitStage(); flashTip(p.title); };
  });
  all("[data-a]").forEach((b) => (b.onclick = () => { const o = animEdit(); o.anim = b.dataset.a; delete o.animMs; /* a new effect starts with its own length */ haptic(); changed({ refill: true, look: false }); playAnim(V.layer); }));
  /**
   * Strips that scroll sideways (fonts, colours, outlines, shapes): a tap on a card at the edge, cut off or the last one
   * in sight, turns the strip by one card, so that card comes out whole and the next one stands under the finger
   * (Mi 2026-12-12: «тапнул, он на один пролистнулся; следующий тап ещё на один»). Measured before the tap rebuilds
   * the strip, turned on the next frame, smoothly, like a carousel.
   */
  for (const id of ["fonts", "tfPresets", "laySeg"]) nudgeStrip(q(id));
  all(".fs-sw, .fs-ochips").forEach(nudgeStrip);
  function nudgeStrip(strip) {
    strip.addEventListener("click", (e) => {
      const card = e.target.closest("button, label");
      if (!card || card.parentElement !== strip) return;
      const r = card.getBoundingClientRect(), box = strip.getBoundingClientRect();
      const gap = parseFloat(getComputedStyle(strip).columnGap) || 0, step = r.width + gap;
      let dx = 0;
      if (r.right + step / 2 > box.right) dx = Math.max(step, r.right - box.right + 1);
      else if (r.left - step / 2 < box.left) dx = -Math.max(step, box.left - r.left + 1);
      if (!dx) return;
      requestAnimationFrame(() => strip.scrollBy({ left: dx, behavior: "smooth" }));
    }, true);
  }
  all("[data-qs]").forEach((b) => (b.onclick = () => { QR.set({ size: b.dataset.qs }); haptic(); draw(); fillPanes(); }));
  q("qrAll").onclick = () => { haptic(); QR.all(() => { if (root) { draw(); fillPanes(); } }); };
  q("arFont").onchange = () => { s().arabicFont = q("arFont").value; changed(); };
  q("trPlace").onchange = () => {
    const t = s().translation, place = q("trPlace").value;
    setLayerOn("tr", true);
    if (SC) draw();
    if (place === "free") trFree(); else { t.place = place; for (const k of ["gap", "near", "pair"]) delete t[k]; }
    changed({ refill: true, look: false });
  };
  // Alignment and the width of the room of the lines: only the chosen layer.
  all("[data-al]").forEach((b) => (b.onclick = () => {
    const o = raw();
    if (b.dataset.al === "center") delete o.align; else o.align = b.dataset.al;
    haptic();
    changed({ refill: true, look: false });
  }));
  // (the slider under the 3×3 grid; the side the text is pinned to stays put)
  for (const name of ["anLen"]) q(name).oninput = () => {
    const o = own(), w = Math.max(Number(q(name).value) / 100, minLine()), al = raw().align || "center";
    const box = lineBox(o.positionX ?? 0.5, o.lineW, 1000), L = box.left / 1000, R = (box.left + box.width) / 1000;
    o.lineW = w;
    const x = al === "left" ? L + w / 2 : al === "right" ? R - w / 2 : o.positionX ?? 0.5;
    const at = rowNow();
    o.positionX = r3(clamp(x, Math.max(0.1, w / 2), Math.min(0.9, 1 - w / 2)));
    draw();
    holdRow(at.row, at.top0, at.mid0, at.y0);
    changed({ refill: true, look: false });
  };
  q("tfReset").onclick = () => { put({ fx: { ...TF_NEUTRAL } }); setShapeAnim({}); haptic("medium"); changed({ refill: true, look: false }); flashTip("Текст выровнен"); };
  q("fxReset").onclick = () => {
    put({ fx: { shadowX: 0, shadowY: 0, shadowBlur: 0, glow: 0 }, ...(isCap() || !sub() ? { shadow: false } : {}) });
    haptic("medium");
    changed({ refill: true });
  };


  /* ---------- the reel's timeline and the Shorts mask (Mi 2026-12-12) ---------- */
  // The timeline: the page counts the reel as the render does (`previewTimeline`), the editor shows what is on screen at
  // the moment the bar stands on. It lies at the bottom of the frame, where a Shorts player has its progress bar.
  const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  function timedAt(t) {
    const d = TL.data, ws = d.words;
    let i = 0;
    for (let k = 0; k < ws.length; k++) { if (ws[k].start <= t) i = k; else break; }
    const ph = d.phrases.find((p) => p.i0 <= i && i <= p.i1);
    // The translation read after the ayah while it is already under it (`hold`): the part before stays, nothing lit.
    const held = ws[i]?.hold ? ws[i] : null;
    if (held) while (i > 0 && ws[i].hold) i--;
    // «Подсветка слова» and «Обучающий режим»: the timeline has a word (or a word group) per entry, `brk` on the first of
    // each on-screen part. The frame shows the whole part with the word being read highlighted, as the reel does.
    if (ws[i]?.w && ws.some((w) => w.brk)) {
      let gs = i, ge = i;
      while (gs > 0 && !ws[gs].brk && ws[gs - 1].w) gs--;
      while (ge + 1 < ws.length && !ws[ge + 1].brk && ws[ge + 1].w) ge++;
      const parts = ws.slice(gs, ge + 1).map((w) => w.w);
      const from = parts.slice(0, i - gs).join(" ").split(" ").filter(Boolean).length;
      const n = parts[i - gs].split(" ").filter(Boolean).length;
      const end = ws[ge + 1]?.hold ? ws[ge + 1].end : ws[ge].end;
      // A part of a cut ayah shown again while its piece of the translation is read (`again`): nothing lit.
      return { ar: parts.join(" "), tr: ph?.text ?? "", i: held ? `${i}h` : i, act: held || ws[i].again ? null : [from, from + n - 1], arEnd: end, trEnd: ph ? ws[ph.i1]?.end : end };
    }
    if (held) return { ar: ws[i]?.w ?? "", tr: ph?.text ?? "", i: `${i}h`, arEnd: held.end, trEnd: ph ? ws[ph.i1]?.end ?? held.end : held.end };
    const arEnd = ws[i]?.end ?? d.duration;
    return { ar: ws[i]?.w ?? "", tr: ph?.text ?? "", i, arEnd, trEnd: ph ? ws[ph.i1]?.end ?? arEnd : arEnd };
  }
  function setAt(t, { show = false } = {}) {
    const d = TL.data;
    TL.at = clamp(t, 0, d.duration);
    const was = TL.cur;
    TL.cur = timedAt(TL.at);
    const pc = `${(TL.at / d.duration) * 100}%`;
    q("tlFill").style.width = pc;
    q("tlKnob").style.left = pc;
    q("tl").setAttribute("aria-valuenow", String(Math.round(TL.at)));
    q("tl").setAttribute("aria-valuetext", `${mmss(TL.at)} из ${mmss(d.duration)}`);
    if (show) tip(`${mmss(TL.at)} / ${mmss(d.duration)}`);
    if (!was || was.i !== TL.cur.i) {
      if (TL.playing) voiceAt(TL.at);
      draw();
      // while it plays, each new part comes in with the layer's own entrance, as in the reel
      if (TL.playing && was) {
        if (TL.cur.ar && was.ar !== TL.cur.ar) { playIn(flip() ? "tr" : "main"); TL.out.ar = false; }
        if (TL.cur.tr && was.tr !== TL.cur.tr) { playIn(flip() ? "main" : "tr"); TL.out.tr = false; }
      }
    }
    if (TL.playing) fadeOuts();
  }
  /**
   * While it plays, a part fades out at its end with the layer's own «Плавное затухание», as the reel does at the end
   * of each group of words (Mi 2026-12-12: «плавное появление, в конце плавное затухание … и другие анимации»).
   * The title comes in at the start of the reel and fades out at its very end.
   */
  function fadeOuts() {
    const c = TL.cur, t = TL.at;
    const outOf = (id) => (animOf(id).animOutMs || 0) / 1000;
    for (const [k, id, end] of [["ar", flip() ? "tr" : "main", c.arEnd], ["tr", flip() ? "main" : "tr", c.trEnd]]) {
      if (!c[k] || TL.out[k] || end == null) continue;
      if (t >= end - outOf(id)) { TL.out[k] = true; playOut(id, false); }
    }
    if (!TL.out.title && t >= TL.data.duration - outOf("title")) { TL.out.title = true; playOut("title", false); }
  }
  /** The start of playing: whatever is on screen now comes in with its entrance, the title too when it starts at 0. */
  function playInAll(fromStart) {
    TL.out = { ar: false, tr: false, title: false };
    const c = TL.cur;
    if (c?.ar) playIn(flip() ? "tr" : "main");
    if (c?.tr) playIn(flip() ? "main" : "tr");
    if (fromStart) playIn("title");
  }
  // The reciter's voice under the timeline (Mi 2026-12-12): the page's answer carries a file per ayah with the moment it
  // starts in the reel (`at`) and where in the file the reading begins (`from`). One audio element follows the bar.
  const voice = { el: null, seg: -1 };
  function voiceAt(t) {
    // Только целые файлы со ссылкой: кусок предложения (`cut`) и голос «Диктора» (`tts`) здесь не играем.
    const list = TL.data?.audio?.filter((x) => x.url && !x.cut);
    if (!list?.length) return;
    let k = -1;
    for (let j = 0; j < list.length; j++) if (list[j].at <= t + 0.02) k = j;
    const a = voice.el || (voice.el = new Audio());
    if (k < 0) { a.pause(); voice.seg = -1; return; }
    const sg = list[k], pos = (sg.from || 0) + (t - sg.at);
    if (voice.seg !== k) {
      voice.seg = k;
      a.src = sg.url;
      a.currentTime = Math.max(0, pos);
      a.play().catch(() => {});
    } else if (a.paused && !a.ended) {
      a.currentTime = Math.max(0, pos);
      a.play().catch(() => {});
    }
  }
  function voiceStop() { voice.el?.pause(); voice.seg = -1; }
  function playTl(on) {
    if (!TL.data) return;
    TL.playing = on;
    if (on) { voice.seg = -1; voiceAt(TL.at >= TL.data.duration - 0.05 ? 0 : TL.at); } else voiceStop();
    q("playBtn").innerHTML = svg(on ? "pause" : "play");
    q("playBtn").title = on ? "Пауза" : "Проиграть";
    q("playBtn").setAttribute("aria-label", q("playBtn").title);
    q("playBtn").classList.toggle("on", on);
    cancelAnimationFrame(TL.raf);
    if (!on) { Object.keys(ANIM_EL).forEach(stopAnim); return; } // paused: the text stands in sight
    if (TL.at >= TL.data.duration - 0.05) setAt(0);
    playInAll(TL.at < 0.05);
    let t0 = performance.now(), a0 = TL.at;
    const step = (ts) => {
      if (!root || !TL.playing) return;
      const t = a0 + (ts - t0) / 1000;
      if (t >= TL.data.duration) { setAt(TL.data.duration); playTl(false); return; }
      setAt(t);
      TL.raf = requestAnimationFrame(step);
    };
    TL.raf = requestAnimationFrame(step);
  }
  q("playBtn").onclick = () => { haptic(); playTl(!TL.playing); };
  {
    const bar = q("tl");
    let id = null, tipOff = 0;
    const at = (e) => { const r = bar.getBoundingClientRect(); return ((e.clientX - r.left) / r.width) * TL.data.duration; };
    bar.addEventListener("pointerdown", (e) => {
      if (!TL.data) return;
      // the bar is its own control: no text gesture, no closing of the panel under it
      e.stopPropagation();
      e.preventDefault();
      id = e.pointerId;
      try { bar.setPointerCapture?.(id); } catch { /* a synthetic pointer */ }
      bar.classList.add("on");
      playTl(false);
      clearTimeout(tipOff);
      setAt(at(e), { show: true });
      tg?.HapticFeedback?.selectionChanged?.();
    });
    bar.addEventListener("pointermove", (e) => { if (e.pointerId === id) setAt(at(e), { show: true }); });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      bar.classList.remove("on");
      tipOff = setTimeout(() => root && !G && tip(""), 900);
    };
    bar.addEventListener("pointerup", end);
    bar.addEventListener("pointercancel", end);
    bar.addEventListener("keydown", (e) => {
      if (!TL.data || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
      e.preventDefault();
      setAt(TL.at + (e.key === "ArrowRight" ? 1 : -1), { show: true });
    });
  }
  function loadTimeline() {
    if (!opts.timeline) return;
    const ask = (TL.ask = (TL.ask || 0) + 1);
    Promise.resolve().then(() => opts.timeline()).then((d) => {
      if (!root || ask !== TL.ask || !d?.words?.length || !(d.duration > 0)) return;
      const at = TL.data ? TL.at : opts.at || 0;
      playTl(false);
      TL.data = d;
      TL.cur = null;
      q("tl").classList.remove("hidden");
      q("tl").setAttribute("aria-valuemin", "0");
      q("tl").setAttribute("aria-valuemax", String(Math.round(d.duration)));
      q("playBtn").classList.remove("hidden");
      setAt(Math.min(at, d.duration));
      draw();
    }).catch((e) => console.warn("timeline", e));
  }
  loadTimeline();

  // The mask: the Shorts player's interface drawn thin and see-through over the 9:16 frame, to see whether the
  // buttons and the caption cover the text. Laid out after Mi's screenshots of a Shorts player (iPhone, 1320 px wide):
  // sizes follow the width, the top row from the top, the rest from the bottom, where the progress bar is. Our own
  // line icons and our data: the user's logo as the channel's picture, their name, the reel's title; no brand marks.
  function maskSvg() {
    const u = tg?.initDataUnsafe?.user;
    const name = opts.reelInfo?.channel || (u?.username ? `@${u.username}` : u?.first_name) || "@канал";
    const cut = (t, n) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);
    const caption = cut(opts.reelInfo?.caption || titleSub(), 46);
    const sound = cut(opts.reelInfo?.sound || "Оригинальный звук", 40);
    const logo = LG?.url ? esc(LG.url) : "";
    // the subscribe button stands right after the name, as in the player
    const nameW = Math.min(300, [...name].length * 16.5);
    const sx = 132 + nameW + 22;
    const t = (x, y, size, txt, more = "") => `<text x="${x}" y="${y}" font-size="${size}" ${more}>${esc(txt)}</text>`;
    return `<svg viewBox="0 0 921 1637" preserveAspectRatio="none" font-family="-apple-system, 'SF Pro Text', Roboto, sans-serif">
  <defs>
    <linearGradient id="fsMg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></linearGradient>
    <linearGradient id="fsMt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".35"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>
    <clipPath id="fsMa"><circle cx="75" cy="1439" r="36"/></clipPath><clipPath id="fsMs"><rect x="822" y="1534" width="64" height="64" rx="12"/></clipPath>
  </defs>
  <rect width="921" height="260" fill="url(#fsMt)"/><rect y="1240" width="921" height="397" fill="url(#fsMg)"/>
  <g fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M66 164 45 185l21 21"/>
    <circle cx="758" cy="181" r="19"/><path d="m772 195 15 15"/>
    <path d="M851 1047v32h-17v-32Z"/><path d="M851 1047l13-22c7 0 10 5 9 11l-3 11h15c5 0 8 4 7 9l-5 21c-1 4-4 6-8 6h-28"/>
    <path d="M837 1155h33a8 8 0 0 1 8 8v21a8 8 0 0 1-8 8h-18l-12 10v-10h-3a8 8 0 0 1-8-8v-21a8 8 0 0 1 8-8Z"/>
    <path d="M858 1284l22 19-22 19v-11c-15 0-26 4-34 14 3-18 13-29 34-31Z"/>
    <path d="M831 1430a23 23 0 0 1 40-16"/><path d="M875 1424a23 23 0 0 1-40 16"/><path d="M872 1402v12h-12"/><path d="M834 1452v-12h12"/>
    <circle cx="75" cy="1439" r="38"/>
    <rect x="822" y="1534" width="64" height="64" rx="12"/>
  </g>
  <g fill="#fff"><circle cx="848" cy="184" r="4.5"/><circle cx="866" cy="184" r="4.5"/><circle cx="884" cy="184" r="4.5"/></g>
  ${logo ? `<image href="${logo}" x="37" y="1401" width="76" height="76" preserveAspectRatio="xMidYMid slice" clip-path="url(#fsMa)"/><image href="${logo}" x="822" y="1534" width="64" height="64" preserveAspectRatio="xMidYMid slice" clip-path="url(#fsMs)"/>` : ""}
  <g fill="#fff" font-weight="600" text-anchor="middle">
    ${t(853, 1100, 22, "12 тыс.")}${t(853, 1225, 22, "348")}${t(853, 1351, 20, "Поделиться")}${t(853, 1476, 22, "57")}
  </g>
  <g fill="#fff">
    ${t(132, 1450, 29, name, 'font-weight="700"')}
    <rect x="${sx}" y="1407" width="190" height="64" rx="32" fill-opacity=".92"/>
    ${t(sx + 95, 1447, 21, "Подписаться", 'font-weight="700" fill="#111" text-anchor="middle"')}
    ${t(35, 1522, 23, caption)}
    <rect x="35" y="1552" width="745" height="50" rx="25" fill-opacity=".16"/>
    <path d="M60 1565l17 12-17 12Z"/>
    ${t(92, 1585, 21, sound)}
    ${TL.data ? "" : '<rect y="1631" width="921" height="6" fill-opacity=".35"/>'}
  </g>
</svg>`;
  }
  function drawMask() {
    const tall = V.fmt === "9:16";
    q("maskBtn").classList.toggle("hidden", !tall);
    const on = tall && V.mask;
    q("maskBtn").classList.toggle("on", on);
    q("maskBtn").setAttribute("aria-pressed", String(on));
    q("stage").classList.toggle("masked", on);
    q("mask").classList.toggle("hidden", !on);
    if (on) q("mask").innerHTML = maskSvg();
  }
  q("maskBtn").onclick = () => { V.mask = !V.mask; haptic(); drawMask(); };

  /* ---------- start ---------- */
  if (SC) {
    root.classList.add("scn");
    SC.mount(stage, root.querySelector(".fs-island"), () => root && draw());
    if (!LK && SC.takeTr(s(), flip())) saved(); // у готового вида место перевода уже в стиле
  }
  if (!SC && s().positionX === undefined) s().positionX = 0.5;
  if (!s().anim) s().anim = "none";
  s().title = fillStyle(s()).title;
  for (const f of [s().fx, s().translation.fx]) for (const k of TF_KEYS) if (f[k] === undefined) f[k] = TF_NEUTRAL[k];
  if (LK) lkSig = JSON.stringify(s());
  fillPanes();
  modes();
  // The editor opens with every panel closed (the owner's choice): the clean frame first, panels from the dock.
  // «Все шрифты» of the Quran card («Текст») asks for one thing: the fonts of that layer are open at once.
  if (opts.fontsOf) { V.layer = opts.fontsOf; q("fontBtn").onclick(); }
  head();
  loadBg();
  loadLogo();
  // «Нажмите на текст…» is said on the first three openings only, and never over the card of a look (it lay on its captions).
  const seen = Number(store.get("hintN", "0")) || 0;
  if (!SC && seen < 3) {
    store.set("hintN", String(seen + 1));
    tip("Нажмите на текст, чтобы выбрать");
    setTimeout(() => root && !G && tip(""), 3500);
  }
  // The frame takes the room left between the tools and the panel, whatever the screen.
  const ro = window.ResizeObserver ? new ResizeObserver(() => layout()) : null;
  if (ro) ro.observe(q("wrap")); else addEventListener("resize", layout);
  requestAnimationFrame(layout);
  const timer = setInterval(() => {
    if (G || SC) return; // карточка сама знает, когда ей перерисоваться
    V.tick++;
    const n = mainText().split(" ").length;
    // Words are lit up in turn (not in a Quran reel): the entrance with the first word, the fade-out after the last.
    if (!opts.ayah) phraseAnim(V.tick % n, n);
    draw();
  }, TICK_MS);
  document.fonts?.ready?.then(() => { if (root) { draw(); if (V.open === "presets") renderCards(); } });
}
