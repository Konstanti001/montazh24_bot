// «⚙ Настройки → Шрифты и субтитры»: a visual editor of the subtitle look (after the ASS Style Builder reference).
//  · A frame (9:16, 1:1 or 16:9) with the example text: drag it, pinch to resize, twist two fingers to turn it,
//    or use the round handles; it snaps to the middle and to the usual heights.
//  · Tabs: Пресеты (ready looks), Текст (font, size, colours, outline), Эффекты (shadow, glow, plate),
//    Трансформация (width, height, slants, 3D, rotation, place), Анимация (how words appear), Перевод, ⭐ Мои.
//  · Every change is saved by itself as the last look (it goes into every new video). «Сохранить как» keeps it
//    under a name («Коран», «YouTube»); a named style can be picked, changed and saved again, renamed or deleted.
import {
  AYAH, CARD_TEXT, CARD_TR, LANG_NAMES, SCRIPT, TR_PLACES, TR_PLACE_Y,
  S, clone, esc, fillStyle, fontOf, has, lineCss, lineTransform, lookStyle, paint, saved, trLayer,
} from "./subsettings.js";

const FORMATS = { "9:16": [1080, 1920], "4:5": [1080, 1350], "1:1": [1080, 1080], "16:9": [1920, 1080] };
const SNAP_Y = [0.22, 0.5, 0.72, 0.86];
const SWATCHES = ["#FFFFFF", "#000000", "#FFE600", "#F0D79A", "#C5A059", "#FF4D4D", "#FF7AB6", "#2BF0A0", "#00B7FF", "#7C5CFF", "#111111", "#F3E9D2"];
const ANIMS = [
  ["none", "Без анимации", "Слова просто появляются"],
  ["fade", "Появление", "Мягко проявляются"],
  ["zoom", "Зум", "Вырастают из центра"],
  ["bounce", "Пружина", "Выпрыгивают и пружинят"],
  ["blur", "Размытие", "Проявляются из дымки"],
];
/** Buttons of the bottom dock: each opens its pop-up panel over the frame (as in the ASS Style Builder reference). */
const TABS = [
  ["presets", "Стили", "Готовые стили"],
  ["text", "Текст", "Шрифт, размер и цвет"],
  ["box", "Подложка", "Подложка под текстом"],
  ["fx", "Тень", "Тень, свечение, буквы"],
  ["tf", "Форма", "Наклон, 3D, поворот, место"],
  ["anim", "Анимация", "Как появляются слова"],
  ["tr", "Перевод", "Строка перевода"],
  ["my", "Мои", "⭐ Мои стили"],
];
const ICONS = {
  presets: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  text: '<path d="M4 20 10 4h1l6 16"/><path d="M6.5 14h8"/><path d="M17 8h4M19 6v4"/>',
  box: '<rect x="3" y="7" width="18" height="10" rx="3"/><path d="M7 12h10"/>',
  fx: '<circle cx="10" cy="10" r="6"/><path d="M15.5 15.5 20 20"/><path d="M10 7v6M7 10h6" opacity=".6"/>',
  tf: '<path d="M4 17 17 4"/><path d="M12 4h5v5"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
  anim: '<path d="m12 3-1.7 4.3L6 9l4.3 1.7L12 15l1.7-4.3L18 9l-4.3-1.7L12 3Z"/><path d="m19 15-.8 2.2L16 18l2.2.8L19 21l.8-2.2L22 18l-2.2-.8L19 15Z"/>',
  tr: '<path d="M4 5h8M8 3v2M5.5 5c1 3.5 3.5 6 6.5 7"/><path d="M10.5 5c-1 3.5-3 6.5-6.5 8"/><path d="m13 21 4-10 4 10M14.5 17.5h5"/>',
  my: '<path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8Z"/>',
};
const LOOK_GROUPS = [["base", "Базовые"], ["known", "Известные"], ["color", "Цветные"]];
/** Sliders of the «Трансформация» tab: key, label, min, max, step, unit. */
const TF = [
  ["scaleX", "Ширина", 60, 150, 1, "%"],
  ["scaleY", "Высота", 60, 150, 1, "%"],
  ["slant", "Наклон ↔", -25, 25, 1, "°"],
  ["skewY", "Наклон ↕", -25, 25, 1, "°"],
  ["tilt", "3D вверх/вниз", -50, 50, 1, "°"],
  ["turn", "3D влево/вправо", -60, 60, 1, "°"],
  ["rotate", "Поворот", -45, 45, 1, "°"],
];
const FX = [
  ["shadowX", "Тень ←→", -16, 16, 1, ""],
  ["shadowY", "Тень ↑↓", -16, 16, 1, ""],
  ["shadowBlur", "Мягкость тени", 0, 12, 0.5, ""],
  ["glow", "Свечение", 0, 12, 0.5, ""],
  ["spacing", "Между буквами", -4, 20, 0.5, ""],
];
const TF_KEYS = TF.map((x) => x[0]);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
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
    link.href = new URL("./fontstudio.css", import.meta.url).href;
    link.onload = link.onerror = () => res();
    document.head.append(link);
  });
  return cssReady;
}

const slider = (group, [k, label, a, b, st]) =>
  `<label class="fs-sl"><span>${label}<b data-val="${group}.${k}"></b></span><input type="range" data-r="${group}.${k}" min="${a}" max="${b}" step="${st}" /></label>`;
const swatches = (key) =>
  `<div class="fs-sw" data-sw="${key}">${SWATCHES.map((c) => `<button type="button" data-c="${c}" style="--c:${c}" aria-label="${c}"></button>`).join("")}<label class="fs-swc" title="Свой цвет"><input type="color" data-cc="${key}" /></label></div>`;
const toggle = (key, label) => `<label class="fs-tg"><span>${label}</span><input type="checkbox" data-t="${key}" class="switch" /></label>`;

const HTML = `
<div class="fs-top">
  <button type="button" class="fs-ib" data-fs="close" aria-label="Готово">‹</button>
  <div class="fs-title"><b data-fs="name">Последний вариант</b><small data-fs="sub">Сохраняется само</small></div>
  <button type="button" class="fs-pbtn primary hidden" data-fs="update">Сохранить</button>
  <button type="button" class="fs-pbtn" data-fs="saveAs" title="Сохранить как мой стиль">Сохранить как</button>
</div>
<div class="fs-tools">
  <button type="button" class="fs-fontbtn" data-fs="fontBtn"><span data-fs="fontName">Montserrat</span><i>▾</i></button>
  <button type="button" class="fs-colbtn" data-fs="colBtn" title="Цвет"><i data-fs="colDot"></i></button>
  <div class="fs-seg fs-mini">
    <button type="button" data-fs="italic" title="Курсив"><i>I</i></button>
    <button type="button" data-fs="caps" title="Заглавные">AA</button>
    <button type="button" data-fs="boxQuick" title="Подложка под текстом">▭</button>
    <button type="button" data-fs="lang" title="Основной язык">RU</button>
  </div>
  <button type="button" class="fs-fmtbtn" data-fs="fmt" title="Формат кадра">9:16</button>
</div>
<div class="fs-stagewrap" data-fs="wrap">
  <div class="fs-stage" data-fs="stage">
    <i class="fs-guide v" data-fs="gv"></i><i class="fs-guide h" data-fs="gh"></i>
    <div class="fs-line" data-fs="mainLine">
      <div class="fs-sel" data-fs="sel">
        <div class="fs-anim" data-fs="anim"><div class="fs-txt" data-fs="txt"></div></div>
        <i class="fs-h rot" data-h="rot"></i><i class="fs-h size" data-h="size"></i>
      </div>
    </div>
    <div class="fs-line tr" data-fs="trLine"><div class="fs-trsel" data-fs="trSel"><div class="fs-txt" data-fs="trTxt"></div></div></div>
    <span class="fs-hint" data-fs="hint">Тяните текст · щипок — размер · два пальца — поворот</span>
  </div>
</div>
<div class="fs-pop hidden" data-fs="panel" role="dialog">
  <div class="fs-pophead"><b data-fs="popTitle"></b><button type="button" class="fs-x" data-fs="popClose" aria-label="Скрыть">✕</button></div>
  <div class="fs-body">
    <div data-pane="presets">
      <div class="fs-row"><span class="fs-lbl">Язык речи</span><div class="fs-seg" data-fs="langSeg">${Object.entries(LANG_NAMES).map(([k, v]) => `<button type="button" data-l="${k}">${v}</button>`).join("")}</div></div>
      <div class="fs-chips" data-fs="groups"></div>
      <div class="fs-cards" data-fs="cards"></div>
      <p class="fs-note">Нажмите на стиль, чтобы взять его. Место текста в кадре останется вашим. Понравилось — «Сохранить как» вверху.</p>
    </div>
    <div data-pane="text" class="hidden">
      <div class="fs-lbl">Шрифт</div>
      <div class="fs-fonts" data-fs="fonts"></div>
      <label class="fs-row fs-arrow hidden" data-fs="arBox"><span class="fs-lbl">Арабские слова</span><select data-fs="arFont"></select></label>
      ${slider("m", ["sizePx", "Размер", 36, 140, 1])}
      <div class="fs-lbl">Цвет текста</div>${swatches("m.color")}
      <div class="fs-lbl">Активное слово</div>${swatches("m.activeWordColor")}
      <div class="fs-lbl">Обводка</div>${swatches("m.outlineColor")}
      ${slider("m", ["outlinePx", "Толщина обводки", 0, 12, 0.5])}
      <div class="fs-2">${toggle("m.uppercase", "ЗАГЛАВНЫЕ")}${toggle("m.shadow", "Тень")}</div>
    </div>
    <div data-pane="fx" class="hidden">
      <div class="fs-grid">${FX.map((x) => slider("fx", x)).join("")}</div>
      <button type="button" class="fs-reset" data-fs="fxReset">Сбросить тень и свечение</button>
    </div>
    <div data-pane="box" class="hidden">
      ${toggle("bx.box", "Подложка под основным текстом")}
      <div data-fs="boxOpts">
        <div class="fs-lbl">Цвет подложки</div>${swatches("fx.boxColor")}
        ${slider("fx", ["boxOpacity", "Плотность", 0.1, 1, 0.05])}
      </div>
      ${toggle("tbx.box", "Подложка под переводом")}
      <div data-fs="trBoxOpts">
        <div class="fs-lbl">Цвет подложки перевода</div>${swatches("tfx.boxColor")}
        ${slider("tfx", ["boxOpacity", "Плотность", 0.1, 1, 0.05])}
      </div>
      <p class="fs-note">Без подложки текст держится на обводке и тени. Быстро включить и выключить подложку можно кнопкой ▭ вверху.</p>
    </div>
    <div data-pane="tf" class="hidden">
      <div class="fs-grid">${TF.map((x) => slider("tf", x)).join("")}
        ${slider("pos", ["positionX", "Место ←→", 0.1, 0.9, 0.01])}${slider("pos", ["positionY", "Место ↑↓", 0.1, 0.95, 0.01])}</div>
      <button type="button" class="fs-reset" data-fs="tfReset">Сбросить трансформацию</button>
    </div>
    <div data-pane="anim" class="hidden">
      <div class="fs-anims" data-fs="anims">${ANIMS.map(([k, t, d]) => `<button type="button" data-a="${k}"><span class="fs-ademo"><b class="a-${k}">Аа</b></span><b>${t}</b><small>${d}</small></button>`).join("")}</div>
      ${toggle("m.popActiveWord", "Увеличивать активное слово")}
      <p class="fs-note">Анимация играет, когда на экране появляется новая пара слов. Пример в кадре показывает её.</p>
    </div>
    <div data-pane="tr" class="hidden">
      ${toggle("v.showTr", "Показывать перевод в примере")}
      <div class="fs-row"><span class="fs-lbl">Язык примера</span><div class="fs-seg" data-fs="trLangSeg"></div></div>
      <label class="fs-row"><span class="fs-lbl">Где перевод</span><select data-fs="trPlace">${TR_PLACES.map(([v, t]) => `<option value="${v}">${t}</option>`).join("")}</select></label>
      <label class="fs-row"><span class="fs-lbl">Шрифт</span><select data-fs="trFont"></select></label>
      ${slider("t", ["sizePx", "Размер (0 = сам)", 0, 120, 1])}
      <div class="fs-lbl">Цвет</div>${swatches("t.color")}
      <div class="fs-lbl">Обводка</div>${swatches("t.outlineColor")}
      ${slider("t", ["outlinePx", "Толщина обводки", 0, 12, 0.5])}
      ${toggle("t.uppercase", "ЗАГЛАВНЫЕ")}
    </div>
    <div data-pane="my" class="hidden">
      <div data-fs="myList" class="fs-mylist"></div>
      <p class="fs-note">Нажмите на стиль, чтобы работать с ним: он станет стилем всех новых роликов, а изменения сохраните кнопкой «Сохранить». ✎ переименовать, ✕ удалить.</p>
    </div>
  </div>
</div>
<nav class="fs-dock" data-fs="dock">${TABS.map(([k, t]) => `<button type="button" data-tab="${k}"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg><span>${t}</span></button>`).join("")}</nav>
<div class="fs-dlg hidden" data-fs="saveDlg" role="dialog" aria-modal="true">
  <div class="fs-dlgbox">
    <b>Сохранить как мой стиль</b>
    <small>Дайте имя, например «Коран» или «YouTube». Стиль появится в «Мои» и в списке стилей в сценариях.</small>
    <input type="text" maxlength="40" data-fs="saveName" placeholder="Название стиля" />
    <div class="fs-dlgbtns"><button type="button" class="fs-pbtn" data-fs="saveCancel">Отмена</button><button type="button" class="fs-pbtn primary" data-fs="saveOk">Сохранить</button></div>
  </div>
</div>`;

let root = null;

/** Open the editor over the page. opts.translationLang(): language of the translation on the page; opts.onClose(). */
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
  const s = () => S.style;
  const lang = () => s().mainLang || "ru";
  const V = {
    tab: store.get("tab", "presets"),
    // A page that knows its frame (the Quran page) opens the editor in that frame.
    fmt: FORMATS[opts.format] ? opts.format : store.get("fmt", "9:16"),
    group: null,
    tick: 0,
    trLang: null,
    showTr: store.get("showTr", "1") === "1",
    scale: 0.3,
    renaming: null,
  };
  if (!FORMATS[V.fmt]) V.fmt = "9:16";
  if (!TABS.some(([k]) => k === V.tab)) V.tab = "presets";
  const trLang = () => {
    let t = V.trLang || opts.translationLang?.() || (lang() === "ar" ? "ru" : "ar");
    if (!LANG_NAMES[t] || t === lang()) t = lang() === "ar" ? "ru" : "ar";
    return t;
  };
  const lookOf = (id) => S.cat.looks.find((l) => l.id === id);
  const myOf = (styleId) => (styleId?.startsWith("my:") ? S.my.find((m) => `my:${m.id}` === styleId) : null);
  // What a style looks like without the bookkeeping, to tell whether a named style has unsaved changes.
  const sig = (st) => JSON.stringify({ ...st, styleId: "" });

  /* ---------- open / close ---------- */
  function close() {
    clearInterval(timer);
    ro?.disconnect();
    tg?.BackButton?.offClick?.(close);
    tg?.BackButton?.hide?.();
    root.remove();
    root = null;
    document.body.classList.remove("noscroll");
    opts.onClose?.();
  }
  q("close").onclick = close;
  tg?.BackButton?.show?.();
  tg?.BackButton?.onClick?.(close);

  /** A change by hand: a ready look stops being that look; a named style stays named but shows «есть изменения». */
  function changed({ refill = false, cards = false } = {}) {
    if (!s().styleId.startsWith("my:")) s().styleId = "";
    saved();
    if (refill) fillPanes();
    if (cards) renderCards();
    draw();
    head();
  }

  /* ---------- header of the panel: which style, saved or not ---------- */
  function head() {
    const st = s();
    const my = myOf(st.styleId);
    const look = lookOf(st.styleId);
    q("name").textContent = my ? `⭐ ${my.name}` : look ? look.title : "Последний вариант";
    const dirty = Boolean(my) && sig(fillStyle(my.style)) !== sig(st);
    q("sub").textContent = my ? (dirty ? "Есть изменения · нажмите «Сохранить»" : "Мой стиль · в каждом новом ролике") : `${fontOf(st.font).label} · сохраняется само`;
    q("update").classList.toggle("hidden", !dirty);
  }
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
    const my = myOf(s().styleId), look = lookOf(s().styleId);
    q("saveName").value = my ? `${my.name} 2` : look ? `${look.title} (мой)` : "";
    dlg(true);
    setTimeout(() => q("saveName").focus(), 50);
  };
  q("saveCancel").onclick = () => dlg(false);
  q("saveDlg").onclick = (e) => { if (e.target === q("saveDlg")) dlg(false); };
  q("saveName").addEventListener("keydown", (e) => { if (e.key === "Enter") q("saveOk").click(); });
  q("saveOk").onclick = async () => {
    const name = q("saveName").value.trim();
    if (!name) return q("saveName").focus();
    q("saveOk").disabled = true;
    try {
      const list = await S.api("/text-presets", { method: "POST", body: JSON.stringify({ name, style: s() }) });
      S.my = list;
      s().styleId = `my:${list[0].id}`;
      saved();
      q("saveName").blur();
      dlg(false);
      tg?.HapticFeedback?.notificationOccurred?.("success");
      head();
      renderMy();
    } catch (e) { alertMsg(`Не сохранилось: ${e.message}`); } finally { q("saveOk").disabled = false; }
  };
  function alertMsg(t) { if (tg?.showAlert) tg.showAlert(t); else console.warn(t); }

  /* ---------- pop-up panels over the frame, opened from the dock ---------- */
  all("[data-tab]").forEach((b) => (b.onclick = () => (V.open === b.dataset.tab ? hidePop() : showTab(b.dataset.tab))));
  q("popClose").onclick = () => hidePop();
  function hidePop() {
    V.open = null;
    q("panel").classList.add("hidden");
    all("[data-tab]").forEach((b) => b.classList.remove("on"));
    fitStage();
  }
  function showTab(t) {
    V.tab = t;
    V.open = t;
    store.set("tab", t);
    q("panel").classList.remove("hidden");
    q("popTitle").textContent = TABS.find(([k]) => k === t)?.[2] || "";
    all("[data-tab]").forEach((b) => b.classList.toggle("on", b.dataset.tab === t));
    all("[data-pane]").forEach((p) => p.classList.toggle("hidden", p.dataset.pane !== t));
    root.querySelector(".fs-body").scrollTop = 0;
    root.querySelector(`.fs-dock [data-tab="${t}"]`)?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
    fitStage();
    if (t === "presets") renderCards();
    if (t === "my") renderMy();
  }

  /* ---------- toolbar ---------- */
  q("fontBtn").onclick = () => { showTab("text"); root.querySelector(".fs-fonts .on")?.scrollIntoView({ block: "nearest", inline: "center" }); };
  q("colBtn").onclick = () => showTab("text");
  q("italic").onclick = () => { s().fx.slant = s().fx.slant ? 0 : 12; haptic(); changed({ refill: true }); };
  q("caps").onclick = () => { s().uppercase = !s().uppercase; haptic(); changed({ refill: true }); };
  q("lang").onclick = () => { const order = ["ru", "en", "ar"]; setLang(order[(order.indexOf(lang()) + 1) % 3]); };
  q("fmt").onclick = () => {
    const order = Object.keys(FORMATS);
    V.fmt = order[(order.indexOf(V.fmt) + 1) % order.length];
    store.set("fmt", V.fmt);
    haptic();
    layout();
  };
  /** ▭: the plate on or off for both lines at once. */
  q("boxQuick").onclick = () => {
    const on = !(s().fx.box || s().translation.fx.box);
    s().fx.box = on;
    s().translation.fx.box = on;
    haptic();
    changed({ refill: true });
  };

  function setLang(L) {
    const st = s();
    const look = lookOf(st.styleId);
    if (look && look.langs.includes(L)) S.style = lookStyle(look, L, st);
    else {
      st.mainLang = L;
      if (!has(fontOf(st.font), SCRIPT[L])) st.font = L === "ar" ? st.arabicFont : "Montserrat ExtraBold";
    }
    V.trLang = null;
    saved();
    fillPanes();
    renderCards();
    draw();
    head();
  }
  all("[data-l]").forEach((b) => (b.onclick = () => setLang(b.dataset.l)));

  /* ---------- the frame ---------- */
  function layout() {
    const wrap = q("wrap"), stage = q("stage");
    const [W, H] = FORMATS[V.fmt];
    const aw = wrap.clientWidth - 8, ah = wrap.clientHeight - 8;
    const k = Math.min(aw / W, ah / H);
    stage.style.width = `${Math.round(W * k)}px`;
    stage.style.height = `${Math.round(H * k)}px`;
    V.scale = k;
    q("fmt").textContent = V.fmt;
    draw();
    fitStage();
  }
  /**
   * The pop-up panel lies over the bottom of the frame. If the text would hide under it,
   * the frame slides up just enough to keep the text in sight.
   */
  function fitStage() {
    const stage = q("stage");
    let lift = 0;
    if (V.open) {
      // positions as if the frame were not lifted (it may still be sliding)
      const was = V.lift || 0;
      const pop = q("panel").getBoundingClientRect(), sel = q("sel").getBoundingClientRect(), wrap = q("wrap").getBoundingClientRect();
      const need = sel.bottom + was + 14 - pop.top;
      if (need > 0) lift = Math.max(0, Math.min(need, sel.top + was - wrap.top - 6));
    }
    V.lift = lift;
    stage.style.transform = lift ? `translateY(${-lift}px)` : "";
  }

  /** Draw the example where the render puts it: baseline at positionY, middle at positionX, the translation in its place. */
  function draw() {
    if (!root) return;
    const st = s(), L = lang(), T = trLang();
    const [W, H] = FORMATS[V.fmt];
    const k = V.scale;
    const words = AYAH[L].split(" ");
    const active = V.tick % words.length;
    const txt = q("txt"), trTxt = q("trTxt");
    paint(txt, trTxt, st, k, AYAH[L], AYAH[T], L, T, active, false);
    q("sel").style.transform = lineTransform(st.fx, k);
    q("trSel").style.transform = lineTransform(st.translation.fx, k);
    const cx = (st.positionX ?? 0.5) * W;
    const half = Math.max(160, Math.min(cx, W - cx) - 80);
    for (const el of [q("mainLine"), q("trLine")]) {
      el.style.left = `${(cx - half) * k}px`;
      el.style.width = `${half * 2 * k}px`;
    }
    const showTr = V.showTr;
    q("trLine").classList.toggle("hidden", !showTr);
    const mh = q("mainLine").offsetHeight, th = showTr ? q("trLine").offsetHeight : 0;
    const bottomOf = (y) => (1 - y) * H * k;
    const place = st.translation.place;
    q("mainLine").style.bottom = `${bottomOf(st.positionY) + (showTr && place === "below" ? th : 0)}px`;
    q("trLine").style.bottom = `${place === "below" ? bottomOf(st.positionY) : place === "above" ? bottomOf(st.positionY) + mh : bottomOf(TR_PLACE_Y[place])}px`;
    // Near the top of the frame the turning handle goes under the text, so it stays reachable.
    q("sel").classList.toggle("flip", st.positionY < 0.3);
    q("fontName").textContent = fontOf(st.font).label;
    q("colDot").style.background = st.color;
    q("colDot").style.borderColor = st.outlineColor;
    q("italic").classList.toggle("on", Boolean(st.fx.slant));
    q("caps").classList.toggle("on", Boolean(st.uppercase));
    q("boxQuick").classList.toggle("on", Boolean(st.fx.box || st.translation.fx.box));
    q("lang").textContent = L.toUpperCase();
  }
  /** Play the entrance on the example when a new group of words starts. */
  function playAnim() {
    const a = q("anim"), kind = s().anim || "none";
    a.className = "fs-anim";
    if (kind === "none") return;
    void a.offsetWidth;
    a.classList.add(`a-${kind}`);
  }

  /* ---------- gestures: drag, pinch, twist, handles ---------- */
  const stage = q("stage");
  const ptrs = new Map();
  let G = null;
  const guides = (v, h) => { q("gv").classList.toggle("on", v); q("gh").classList.toggle("on", h); };
  function centre() {
    const r = q("sel").getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  function startGesture(handle) {
    const st = s();
    const p = [...ptrs.values()];
    G = { handle, x: st.positionX ?? 0.5, y: st.positionY, size: st.sizePx, rot: st.fx.rotate, p0: p.map((x) => ({ ...x })), c: centre() };
    if (p.length === 2) {
      G.d = Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y) || 1;
      G.a = Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x);
    } else if (handle) {
      G.d = Math.hypot(p[0].x - G.c.x, p[0].y - G.c.y) || 1;
      G.a = Math.atan2(p[0].y - G.c.y, p[0].x - G.c.x);
    }
  }
  function moveGesture() {
    if (!G) return;
    const st = s(), p = [...ptrs.values()], r = stage.getBoundingClientRect();
    if (p.length >= 2 && G.p0.length >= 2) {
      const d = Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y);
      const a = Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x);
      st.sizePx = Math.round(clamp(G.size * (d / G.d), 36, 140));
      st.fx.rotate = snapAngle(G.rot + ((a - G.a) * 180) / Math.PI);
    } else if (G.handle === "size") {
      const d = Math.hypot(p[0].x - G.c.x, p[0].y - G.c.y);
      st.sizePx = Math.round(clamp(G.size * (d / G.d), 36, 140));
    } else if (G.handle === "rot") {
      const a = Math.atan2(p[0].y - G.c.y, p[0].x - G.c.x);
      st.fx.rotate = snapAngle(G.rot + ((a - G.a) * 180) / Math.PI);
    } else if (p.length === 1) {
      let x = clamp(G.x + (p[0].x - G.p0[0].x) / r.width, 0.1, 0.9);
      let y = clamp(G.y + (p[0].y - G.p0[0].y) / r.height, 0.1, 0.95);
      const sv = Math.abs(x - 0.5) < 0.025;
      if (sv) x = 0.5;
      const sy = SNAP_Y.find((v) => Math.abs(y - v) < 0.015);
      if (sy !== undefined) y = sy;
      if ((sv && st.positionX !== 0.5) || (sy !== undefined && st.positionY !== sy)) tg?.HapticFeedback?.selectionChanged?.();
      guides(sv, sy !== undefined);
      if (sy !== undefined) q("gh").style.top = `${sy * 100}%`;
      st.positionX = Math.round(x * 1000) / 1000;
      st.positionY = Math.round(y * 1000) / 1000;
    }
    draw();
  }
  function snapAngle(v) {
    const a = clamp(Math.round(v), -45, 45);
    return Math.abs(a) < 3 ? 0 : a;
  }
  stage.addEventListener("pointerdown", (e) => {
    const onText = e.target.closest("[data-fs=sel]");
    if (!onText && ptrs.size === 0) return;
    e.preventDefault();
    stage.setPointerCapture?.(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    q("hint").classList.add("gone");
    q("sel").classList.add("on");
    startGesture(ptrs.size === 1 ? e.target.dataset.h || null : null);
  });
  stage.addEventListener("pointermove", (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moveGesture();
  });
  const up = (e) => {
    if (!ptrs.delete(e.pointerId)) return;
    if (ptrs.size) return startGesture(null);
    G = null;
    guides(false, false);
    q("sel").classList.remove("on");
    haptic("soft");
    changed({ refill: true });
  };
  stage.addEventListener("pointerup", up);
  stage.addEventListener("pointercancel", up);
  // Desktop: the wheel resizes.
  stage.addEventListener("wheel", (e) => {
    if (!e.target.closest("[data-fs=sel]")) return;
    e.preventDefault();
    s().sizePx = Math.round(clamp(s().sizePx - Math.sign(e.deltaY) * 2, 36, 140));
    changed({ refill: true });
  }, { passive: false });

  /* ---------- Пресеты ---------- */
  function looksIn(group) {
    return S.cat.looks.filter((l) => (l.group || "base") === group && l.langs.includes(lang()));
  }
  function renderCards() {
    if (!V.group || !looksIn(V.group).length) V.group = lookOf(s().styleId)?.group || "base";
    q("langSeg").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.l === lang()));
    q("groups").innerHTML = LOOK_GROUPS.map(([g, t]) => {
      const n = looksIn(g).length;
      return n ? `<button type="button" class="${V.group === g ? "on" : ""}" data-g="${g}">${t} <small>${n}</small></button>` : "";
    }).join("");
    q("groups").querySelectorAll("button").forEach((b) => (b.onclick = () => { V.group = b.dataset.g; renderCards(); q("cards").scrollLeft = 0; }));
    const list = looksIn(V.group), L = lang(), T = trLang();
    q("cards").innerHTML = list.map((it) => `<button type="button" class="fs-card${s().styleId === it.id ? " on" : ""}" data-id="${esc(it.id)}">
        <span class="fs-cprev"><span class="fs-cm"></span><span class="fs-ct"></span></span><b>${esc(it.title)}</b></button>`).join("");
    q("cards").querySelectorAll(".fs-card").forEach((el, i) => {
      const st = lookStyle(list[i], L, s());
      paint(el.querySelector(".fs-cm"), el.querySelector(".fs-ct"), st, 0.24, CARD_TEXT[L], CARD_TR[T], L, T, 0);
      el.onclick = () => {
        const keep = s();
        S.style = lookStyle(list[i], L, keep);
        S.style.anim = keep.anim || "none";
        tg?.HapticFeedback?.selectionChanged?.();
        saved();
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
    if (!S.my.length) {
      box.innerHTML = `<p class="fs-empty">Пока нет своих стилей. Настройте вид текста и нажмите «Сохранить как…», например «Коран» или «YouTube».</p>`;
      return;
    }
    const cur = s().styleId;
    box.innerHTML = S.my.map((m) => `<div class="fs-my${cur === `my:${m.id}` ? " on" : ""}" data-id="${esc(m.id)}">
        <span class="fs-cprev"><span class="fs-cm"></span></span>
        ${V.renaming === m.id
          ? `<span class="fs-myname"><input type="text" maxlength="40" value="${esc(m.name)}" data-rn /></span><button type="button" class="fs-mb ok" data-act="rnok">OK</button>`
          : `<span class="fs-myname"><b>${esc(m.name)}</b><small>${esc(fontOf(m.style.font).label)}${cur === `my:${m.id}` ? " · сейчас выбран" : ""}</small></span>
             <button type="button" class="fs-mb" data-act="rn" aria-label="Переименовать">✎</button><button type="button" class="fs-mb" data-act="del" aria-label="Удалить">✕</button>`}
      </div>`).join("");
    box.querySelectorAll(".fs-my").forEach((el) => {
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
          if (s().styleId === `my:${m.id}`) { s().styleId = ""; saved(); }
          renderMy(); head();
          return;
        }
        // pick it: it becomes the look of every new video, and can be changed right here
        S.style = { ...fillStyle(m.style), styleId: `my:${m.id}` };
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

  /* ---------- controls of the tabs ---------- */
  const R = (key) => root.querySelector(`[data-r="${key}"]`);
  const show = (key, v) => { const b = root.querySelector(`[data-val="${key}"]`); if (b) b.textContent = v; };
  const unitOf = (key) => [...TF, ...FX].find((x) => key.endsWith(`.${x[0]}`))?.[5] ?? "";
  /** Where each slider's value lives. */
  const target = {
    m: () => s(), fx: () => s().fx, tf: () => s().fx, pos: () => s(), t: () => s().translation,
    bx: () => s().fx, tfx: () => s().translation.fx, tbx: () => s().translation.fx,
  };
  function fillPanes() {
    const st = s(), t = st.translation, tl = trLayer(st, trLang());
    all("[data-r]").forEach((inp) => {
      const [g, k] = inp.dataset.r.split(".");
      let v = target[g]()[k];
      if (g === "t" && k === "outlinePx") v = tl.outlinePx;
      if (v === undefined) v = g === "pos" ? 0.5 : g === "tf" ? (k.startsWith("scale") ? 100 : 0) : 0;
      inp.value = v;
      const label = g === "pos" ? `${Math.round(v * 100)}%` : g === "fx" && k === "boxOpacity" ? `${Math.round(v * 100)}%`
        : g === "t" && k === "sizePx" && !v ? `авто (${tl.sizePx})` : `${v}${unitOf(inp.dataset.r)}`;
      show(inp.dataset.r, label);
    });
    const colours = { "m.color": st.color, "m.activeWordColor": st.activeWordColor, "m.outlineColor": st.outlineColor, "fx.boxColor": st.fx.boxColor, "tfx.boxColor": t.fx.boxColor, "t.color": t.color, "t.outlineColor": tl.outlineColor };
    for (const [key, c] of Object.entries(colours)) {
      const sw = root.querySelector(`[data-sw="${key}"]`);
      sw.querySelectorAll("[data-c]").forEach((b) => b.classList.toggle("on", b.dataset.c.toUpperCase() === c.toUpperCase()));
      const own = sw.querySelector("[data-cc]");
      own.value = c.toLowerCase();
      own.parentElement.classList.toggle("on", !SWATCHES.some((x) => x.toUpperCase() === c.toUpperCase()));
      own.parentElement.style.setProperty("--c", c);
    }
    const toggles = { "m.uppercase": st.uppercase, "m.shadow": st.shadow, "m.popActiveWord": st.popActiveWord, "t.uppercase": t.uppercase, "v.showTr": V.showTr, "bx.box": st.fx.box, "tbx.box": t.fx.box };
    for (const [key, v] of Object.entries(toggles)) root.querySelector(`[data-t="${key}"]`).checked = Boolean(v);
    q("boxOpts").classList.toggle("hidden", !st.fx.box);
    q("trBoxOpts").classList.toggle("hidden", !t.fx.box);
    all("[data-a]").forEach((b) => b.classList.toggle("on", b.dataset.a === (st.anim || "none")));
    renderFonts();
    q("arBox").classList.toggle("hidden", has(fontOf(st.font), "ar"));
    fontSelect(q("arFont"), st.arabicFont, "ar", false);
    fontSelect(q("trFont"), t.font, SCRIPT[trLang()], true);
    q("trPlace").value = t.place;
    q("trLangSeg").innerHTML = Object.entries(LANG_NAMES).filter(([k]) => k !== lang()).map(([k, v]) => `<button type="button" data-tl="${k}" class="${k === trLang() ? "on" : ""}">${v}</button>`).join("");
    q("trLangSeg").querySelectorAll("button").forEach((b) => (b.onclick = () => { V.trLang = b.dataset.tl; fillPanes(); draw(); }));
  }
  function renderFonts() {
    const st = s(), sc = SCRIPT[lang()];
    const good = S.cat.fonts.filter((f) => has(f, sc));
    const sample = { cyr: "Аа", lat: "Aa", ar: "بسم" }[sc];
    q("fonts").innerHTML = good.map((f) => `<button type="button" class="${f.id === st.font ? "on" : ""}" data-font="${esc(f.id)}">
      <span style="font-family:'${esc(f.family)}',sans-serif;font-weight:${f.weight}">${sample}</span><b>${esc(f.label)}</b><small>${esc(f.note)}</small></button>`).join("");
    q("fonts").querySelectorAll("button").forEach((b) => (b.onclick = () => { s().font = b.dataset.font; haptic(); changed({ refill: true }); }));
  }
  function fontSelect(sel, current, script, withAuto) {
    const good = S.cat.fonts.filter((f) => has(f, script));
    const opt = (f) => `<option value="${esc(f.id)}"${f.id === current ? " selected" : ""}>${esc(f.label)}</option>`;
    sel.innerHTML = (withAuto ? `<option value="auto"${current === "auto" ? " selected" : ""}>Сам подберу</option>` : "") + good.map(opt).join("");
    if (![...sel.options].some((o) => o.value === current)) sel.insertAdjacentHTML("beforeend", `<option value="${esc(current)}" selected>${esc(fontOf(current).label)}</option>`);
  }

  all("[data-r]").forEach((inp) => inp.addEventListener("input", () => {
    const [g, k] = inp.dataset.r.split(".");
    target[g]()[k] = Number(inp.value);
    const v = Number(inp.value);
    show(inp.dataset.r, g === "pos" || k === "boxOpacity" ? `${Math.round(v * 100)}%` : `${v}${unitOf(inp.dataset.r)}`);
    if (!s().styleId.startsWith("my:")) s().styleId = "";
    saved();
    draw();
    head();
  }));
  all("[data-sw]").forEach((sw) => {
    const [g, k] = sw.dataset.sw.split(".");
    const set = (c) => { target[g]()[k] = c.toUpperCase(); haptic(); changed({ refill: true }); };
    sw.querySelectorAll("[data-c]").forEach((b) => (b.onclick = () => set(b.dataset.c)));
    sw.querySelector("[data-cc]").addEventListener("input", (e) => set(e.target.value));
  });
  all("[data-t]").forEach((inp) => inp.addEventListener("change", () => {
    const [g, k] = inp.dataset.t.split(".");
    if (g === "v") { V.showTr = inp.checked; store.set("showTr", inp.checked ? "1" : "0"); draw(); return; }
    target[g]()[k] = inp.checked;
    changed({ refill: g === "bx" || g === "tbx" });
  }));
  all("[data-a]").forEach((b) => (b.onclick = () => { s().anim = b.dataset.a; haptic(); changed({ refill: true }); playAnim(); }));
  q("arFont").onchange = () => { s().arabicFont = q("arFont").value; changed(); };
  q("trFont").onchange = () => { s().translation.font = q("trFont").value; changed({ refill: true }); };
  q("trPlace").onchange = () => { s().translation.place = q("trPlace").value; if (!V.showTr) { V.showTr = true; store.set("showTr", "1"); } changed({ refill: true }); };
  q("tfReset").onclick = () => {
    for (const k of TF_KEYS) s().fx[k] = k.startsWith("scale") ? 100 : 0;
    s().positionX = 0.5;
    haptic("medium");
    changed({ refill: true });
  };
  q("fxReset").onclick = () => {
    const look = lookOf(s().styleId);
    const from = look ? lookStyle(look, lang(), s()).fx : S.cat.base.fx;
    for (const [k] of FX) s().fx[k] = from[k];
    haptic("medium");
    changed({ refill: true });
  };

  /* ---------- start ---------- */
  if (s().positionX === undefined) s().positionX = 0.5;
  if (!s().anim) s().anim = "none";
  fillPanes();
  // Ready styles open first, so they are easy to find; the cross or the same dock button hides the panel.
  showTab(store.get("seen", "") ? V.tab : "presets");
  store.set("seen", "1");
  head();
  setTimeout(() => root && q("hint").classList.add("gone"), 5000);
  // The frame takes the room left between the tools and the panel, whatever the screen.
  const ro = window.ResizeObserver ? new ResizeObserver(() => layout()) : null;
  if (ro) ro.observe(q("wrap")); else addEventListener("resize", layout);
  requestAnimationFrame(layout);
  const timer = setInterval(() => {
    if (G) return;
    V.tick++;
    const n = AYAH[lang()].split(" ").length;
    // two words per group on screen, like the render: a new group starts every second word
    if (V.tick % 2 === 0 || V.tick % n === 0) playAnim();
    draw();
  }, 800);
  document.fonts?.ready?.then(() => { if (root) { draw(); if (V.tab === "presets") renderCards(); } });
}
