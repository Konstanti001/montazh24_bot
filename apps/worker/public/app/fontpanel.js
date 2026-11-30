// «Шрифт субтитров»: ready-made looks by language, fonts, colours, the translation line and fine settings.
// The look is saved for the user and goes with every new video and text reel, whatever scenario.

const FX_SLIDERS = [
  ["shadowX", "Тень: влево ← → вправо", -16, 16, 1],
  ["shadowY", "Тень: вверх ← → вниз", -16, 16, 1],
  ["shadowBlur", "Мягкость тени", 0, 12, 0.5],
  ["glow", "Свечение", 0, 12, 0.5],
  ["slant", "Наклон (курсив)", -25, 25, 1],
  ["rotate", "Поворот", -20, 20, 1],
  ["tilt", "3D-наклон назад", 0, 50, 1],
  ["spacing", "Расстояние между буквами", -4, 20, 0.5],
  ["scaleX", "Ширина букв, %", 60, 150, 1],
];
/** Preview text: an ayah in Arabic and in translation (2:152, chosen by the owner). The main line is in the speech language. */
const AYAT = [
  { ref: "2:152", ar: "فَاذْكُرُونِي أَذْكُرْكُمْ", ru: "Поминайте Меня, и Я буду помнить о вас", en: "Remember Me, and I will remember you" },
];
const SCRIPT = { ru: "cyr", en: "lat", ar: "ar" };
const AR = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;
const CYR = /[Ѐ-ӿ]/;
const clone = (x) => JSON.parse(JSON.stringify(x));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

let catalog = null;
let fontsCss = false;

/** Fonts and looks from the server, once per page. */
async function loadCatalog(api) {
  if (!catalog) catalog = await api("/fonts");
  if (!fontsCss) {
    fontsCss = true;
    const fams = new Map();
    for (const f of catalog.fonts) {
      if (f.family === "DejaVu Sans") continue;
      const w = fams.get(f.family) || new Set();
      w.add(f.weight);
      fams.set(f.family, w);
    }
    const q = [...fams].map(([fam, ws]) => `family=${fam.replace(/ /g, "+")}${[...ws].some((w) => w !== 400) ? `:wght@${[...ws].sort((a, b) => a - b).join(";")}` : ""}`).join("&");
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = `https://fonts.googleapis.com/css2?${q}&display=swap`;
    document.head.append(link);
  }
  return catalog;
}

const fontOf = (id) => catalog.fonts.find((f) => f.id === id) || catalog.fonts[0];
const has = (f, sc) => f.scripts.includes(sc);
function scriptOf(w) { return AR.test(w) ? "ar" : CYR.test(w) ? "cyr" : "lat"; }

/**
 * Mount the panel into `box`.
 * opts.api: the page's API function; opts.lang(): speech language (ru/en/ar/auto);
 * opts.translation(): whether the translation line is on; opts.translationLang(): its language.
 */
export async function mountFontPanel(box, opts) {
  const cat = await loadCatalog(opts.api);
  const saved = await opts.api("/text-style").then((r) => r.style).catch(() => null);
  const P = {
    style: saved ? clone(saved) : null,
    /** True once the user has a look of their own: saved before or changed now. Only then it goes with renders. */
    own: Boolean(saved),
    layer: "main",
    tick: 0,
    timer: null,
  };
  const defaults = clone(cat.looks.find((l) => l.id === "youtube").style);
  if (!P.style) P.style = defaults;

  box.innerHTML = `
    <div class="fp-preview" data-fp="preview"><div class="fp-cap"><div class="fp-main" data-fp="main"></div><div class="fp-tr" data-fp="tr"></div></div><span class="fp-ref" data-fp="ref"></span></div>
    <div class="flabel">Готовый стиль текста</div>
    <div class="fp-chips" data-fp="looks"></div>
    <label>Шрифт <select data-fp="font"></select></label>
    <label data-fp="arBox">Шрифт для арабских слов <small class="muted">(аяты, хадисы внутри текста)</small> <select data-fp="arabicFont"></select></label>
    <label>Размер текста <input data-fp="sizePx" type="range" min="36" max="140" step="1" /></label>
    <div class="fp-colors">
      <label>Текст <input data-fp="color" type="color" /></label>
      <label>Активное слово <input data-fp="activeWordColor" type="color" /></label>
      <label>Обводка <input data-fp="outlineColor" type="color" /></label>
    </div>
    <label>Толщина обводки <input data-fp="outlinePx" type="range" min="0" max="12" step="0.5" /></label>
    <label class="check"><input data-fp="uppercase" type="checkbox" /> ЗАГЛАВНЫЕ БУКВЫ</label>
    <label class="check"><input data-fp="popActiveWord" type="checkbox" /> Увеличивать активное слово</label>
    <label class="check"><input data-fp="shadow" type="checkbox" /> Тень</label>
    <details data-fp="trBox">
      <summary>🌐 Строка перевода</summary>
      <label>Шрифт перевода <select data-fp="tr.font"></select></label>
      <label>Размер перевода <small class="muted">(0 = сам подберу)</small> <input data-fp="tr.sizePx" type="range" min="0" max="120" step="1" /></label>
      <div class="fp-colors">
        <label>Цвет <input data-fp="tr.color" type="color" /></label>
        <label>Обводка <input data-fp="tr.outlineColor" type="color" /></label>
      </div>
      <label>Толщина обводки перевода <input data-fp="tr.outlinePx" type="range" min="0" max="12" step="0.5" /></label>
      <label class="check"><input data-fp="tr.uppercase" type="checkbox" /> ЗАГЛАВНЫЕ БУКВЫ</label>
    </details>
    <details>
      <summary>🎛 Тонкие настройки текста</summary>
      <div class="fp-seg" data-fp="layerSeg"><button type="button" data-v="main">Основной текст</button><button type="button" data-v="tr">Перевод</button></div>
      ${FX_SLIDERS.map(([k, l, a, b, st]) => `<label>${l} <b class="fp-val" data-fpv="${k}"></b><input data-fx="${k}" type="range" min="${a}" max="${b}" step="${st}" /></label>`).join("")}
      <div class="fp-colors"><label class="check"><input data-fx="box" type="checkbox" /> Плашка под текстом</label><label>Цвет плашки <input data-fx="boxColor" type="color" /></label></div>
      <button type="button" class="secondary" data-fp="resetFx">Сбросить тонкие настройки</button>
    </details>
    <p class="muted small">Ваш стиль текста сохраняется и будет во всех роликах и сценариях, пока вы его не поменяете. Превью примерное, в видео шрифт тот же.</p>`;
  const q = (k) => box.querySelector(`[data-fp="${k}"]`);
  const fxEl = (k) => box.querySelector(`[data-fx="${k}"]`);

  const lang = () => { const l = opts.lang(); return l === "ar" || l === "en" ? l : "ru"; };
  const layer = () => (P.layer === "tr" ? P.style.translation : P.style);

  function fontOptions(sel, current, script, withAuto) {
    const good = cat.fonts.filter((f) => has(f, script));
    const other = cat.fonts.filter((f) => !has(f, script));
    const opt = (f) => `<option value="${esc(f.id)}"${f.id === current ? " selected" : ""}>${esc(f.label)} · ${esc(f.note)}</option>`;
    sel.innerHTML = (withAuto ? `<option value="auto"${current === "auto" ? " selected" : ""}>Сам подберу</option>` : "")
      + `<optgroup label="Подходят для этого языка">${good.map(opt).join("")}</optgroup>`
      + (other.length ? `<optgroup label="Другие (буквы без своих подменятся)">${other.map(opt).join("")}</optgroup>` : "");
  }

  function renderLooks() {
    const l = opts.lang();
    const list = cat.looks.filter((x) => l === "auto" || x.langs.includes(lang()));
    q("looks").innerHTML = list.map((x) => `<button type="button" class="fp-chip${P.style.styleId === x.id ? " selected" : ""}" data-look="${x.id}">${esc(x.title)}${l === "auto" && x.langs.includes("ar") ? " (ар.)" : ""}</button>`).join("");
    q("looks").querySelectorAll("button").forEach((b) => (b.onclick = () => {
      const look = cat.looks.find((x) => x.id === b.dataset.look);
      P.style = clone(look.style);
      changed();
      fill();
    }));
  }

  function fill() {
    const s = P.style;
    renderLooks();
    fontOptions(q("font"), s.font, SCRIPT[lang()], false);
    fontOptions(q("arabicFont"), s.arabicFont, "ar", false);
    q("arBox").classList.toggle("hidden", has(fontOf(s.font), "ar"));
    fontOptions(q("tr.font"), s.translation.font, SCRIPT[opts.translationLang?.() || "ru"] || "cyr", true);
    for (const k of ["sizePx", "color", "activeWordColor", "outlineColor", "outlinePx"]) q(k).value = typeof s[k] === "string" ? s[k].toLowerCase() : s[k];
    for (const k of ["uppercase", "popActiveWord", "shadow"]) q(k).checked = Boolean(s[k]);
    q("tr.sizePx").value = s.translation.sizePx;
    q("tr.color").value = s.translation.color.toLowerCase();
    q("tr.outlineColor").value = (s.translation.outlineColor || s.outlineColor).toLowerCase();
    q("tr.outlinePx").value = s.translation.outlinePx < 0 ? Math.max(2, Math.round(s.outlinePx * 0.7)) : s.translation.outlinePx;
    q("tr.uppercase").checked = Boolean(s.translation.uppercase);
    q("trBox").classList.toggle("hidden", !opts.translation());
    q("layerSeg").classList.toggle("hidden", !opts.translation());
    if (!opts.translation()) P.layer = "main";
    q("layerSeg").querySelectorAll("button").forEach((b) => b.classList.toggle("selected", b.dataset.v === P.layer));
    fillFx();
    draw();
  }

  function fillFx() {
    const fx = layer().fx;
    for (const [k] of FX_SLIDERS) { fxEl(k).value = fx[k]; box.querySelector(`[data-fpv="${k}"]`).textContent = fx[k]; }
    fxEl("box").checked = fx.box;
    fxEl("boxColor").value = fx.boxColor.toLowerCase();
  }

  /** CSS for one line, close to what libass draws. */
  function lineCss(l, scale) {
    const f = fontOf(l.font);
    const px = l.sizePx * f.k * f.css * scale;
    const fx = l.fx;
    const sh = [];
    const shadowOn = fx.shadowX || fx.shadowY ? [fx.shadowX, fx.shadowY] : l.shadow ? [3, 3] : null;
    if (shadowOn && !fx.box) sh.push(`${shadowOn[0] * scale}px ${shadowOn[1] * scale}px ${fx.shadowBlur * scale * 2}px rgba(0,0,0,.75)`);
    if (fx.glow && !fx.box) sh.push(`0 0 ${fx.glow * scale * 3}px ${l.outlineColor}`, `0 0 ${fx.glow * scale * 6}px ${l.outlineColor}`);
    const tr = [];
    if (fx.tilt) tr.push(`perspective(${Math.round(600 * scale)}px) rotateX(${fx.tilt}deg)`);
    if (fx.rotate) tr.push(`rotate(${fx.rotate}deg)`);
    if (fx.slant) tr.push(`skewX(${-fx.slant}deg)`);
    if (fx.scaleX !== 100) tr.push(`scaleX(${fx.scaleX / 100})`);
    const fam = f.family === "DejaVu Sans" ? "Verdana, sans-serif" : `'${f.family}', sans-serif`;
    return `font-family:${fam};font-weight:${f.weight};font-size:${px.toFixed(1)}px;color:${l.color};letter-spacing:${(fx.spacing * scale).toFixed(1)}px;`
      + (l.outlinePx && !fx.box ? `-webkit-text-stroke:${(l.outlinePx * 2 * scale).toFixed(1)}px ${l.outlineColor};paint-order:stroke fill;` : "")
      + (sh.length ? `text-shadow:${sh.join(",")};` : "")
      + (tr.length ? `transform:${tr.join(" ")};` : "")
      + (fx.box ? `background:${fx.boxColor};padding:.1em .4em;border-radius:.15em;` : "");
  }

  function wordHtml(w, l, extra = "") {
    const f = fontOf(l.font);
    const sc = scriptOf(w);
    let style = extra;
    if (!has(f, sc)) {
      const fb = fontOf(sc === "ar" ? P.style.arabicFont : "Montserrat ExtraBold");
      style += `font-family:'${fb.family}',sans-serif;font-weight:${fb.weight};font-size:${(l.sizePx * fb.k * fb.css * scaleNow()).toFixed(1)}px;`;
    }
    return style ? `<span style="${style}">${esc(w)}</span>` : esc(w);
  }
  const scaleNow = () => (q("preview").clientWidth || 320) / 1080;

  function trLayer() {
    const s = P.style, t = s.translation, toAr = (opts.translationLang?.() || "ru") === "ar";
    return {
      font: t.font !== "auto" ? t.font : toAr ? (has(fontOf(s.arabicFont), "ar") ? s.arabicFont : "Amiri Bold") : s.font,
      sizePx: t.sizePx || Math.max(32, Math.round(s.sizePx * (toAr ? 0.8 : 0.7))),
      color: t.color, outlineColor: t.outlineColor || s.outlineColor,
      outlinePx: t.outlinePx >= 0 ? t.outlinePx : Math.max(2, Math.round(s.outlinePx * 0.7)),
      shadow: s.shadow, fx: t.fx,
    };
  }

  function draw() {
    const s = P.style;
    const L = lang();
    const words = (w) => w.split(" ");
    // A new ayah every two rounds of the highlighted word.
    const lens = AYAT.map((x) => words(x[L]).length * 2);
    let t = P.tick % lens.reduce((x, y) => x + y, 0), k = 0;
    while (t >= lens[k]) t -= lens[k++];
    const ayah = AYAT[k];
    const ws = words(ayah[L]);
    const a = t % ws.length;
    const scale = scaleNow();
    const main = q("main");
    main.setAttribute("style", lineCss(s, scale));
    main.dir = L === "ar" ? "rtl" : "ltr";
    main.innerHTML = ws.map((w0, i) => {
      const w = s.uppercase ? w0.toUpperCase() : w0;
      return wordHtml(w, s, i === a ? `color:${s.activeWordColor};${s.popActiveWord ? "font-size:1.12em;" : ""}` : "");
    }).join(" ");
    const tr = q("tr");
    tr.classList.toggle("hidden", !opts.translation());
    if (opts.translation()) {
      const tl = trLayer();
      let to = opts.translationLang?.() || "ru";
      if (to === L) to = L === "ar" ? "ru" : "ar";
      const text = ayah[to];
      tr.setAttribute("style", lineCss(tl, scale));
      tr.dir = to === "ar" ? "rtl" : "ltr";
      tr.innerHTML = (s.translation.uppercase ? text.toUpperCase() : text).split(" ").map((w) => wordHtml(w, tl)).join(" ");
    }
    q("ref").textContent = `Коран, ${ayah.ref}`;
  }

  /** Something changed: the look is now the user's own, saved shortly after the last change. */
  function changed(byHand = false) {
    if (byHand) P.style.styleId = "";
    P.own = true;
    clearTimeout(P.timer);
    P.timer = setTimeout(() => opts.api("/text-style", { method: "PUT", body: JSON.stringify({ style: P.style }) }).catch(() => {}), 700);
    draw();
    opts.onChange?.(P.style);
  }

  // Main line controls.
  const bindVal = (k, conv, set) => q(k).addEventListener("input", () => { set(conv(q(k))); changed(true); if (k === "font") fill(); });
  const num = (el) => Number(el.value), str = (el) => el.value, col = (el) => el.value.toUpperCase(), chk = (el) => el.checked;
  bindVal("font", str, (v) => (P.style.font = v));
  bindVal("arabicFont", str, (v) => (P.style.arabicFont = v));
  bindVal("sizePx", num, (v) => (P.style.sizePx = v));
  for (const k of ["color", "activeWordColor", "outlineColor"]) bindVal(k, col, (v) => (P.style[k] = v));
  bindVal("outlinePx", num, (v) => (P.style.outlinePx = v));
  for (const k of ["uppercase", "popActiveWord", "shadow"]) bindVal(k, chk, (v) => (P.style[k] = v));
  bindVal("tr.font", str, (v) => (P.style.translation.font = v));
  bindVal("tr.sizePx", num, (v) => (P.style.translation.sizePx = v));
  bindVal("tr.color", col, (v) => (P.style.translation.color = v));
  bindVal("tr.outlineColor", col, (v) => (P.style.translation.outlineColor = v));
  bindVal("tr.outlinePx", num, (v) => (P.style.translation.outlinePx = v));
  bindVal("tr.uppercase", chk, (v) => (P.style.translation.uppercase = v));
  // Fine settings of the chosen line.
  for (const [k] of FX_SLIDERS) fxEl(k).addEventListener("input", () => {
    layer().fx[k] = Number(fxEl(k).value);
    box.querySelector(`[data-fpv="${k}"]`).textContent = fxEl(k).value;
    changed(true);
  });
  fxEl("box").addEventListener("change", () => { layer().fx.box = fxEl("box").checked; changed(true); });
  fxEl("boxColor").addEventListener("input", () => { layer().fx.boxColor = fxEl("boxColor").value.toUpperCase(); changed(true); });
  q("resetFx").onclick = () => { layer().fx = clone(defaults.fx); fillFx(); changed(true); };
  q("layerSeg").querySelectorAll("button").forEach((b) => (b.onclick = () => { P.layer = b.dataset.v; fill(); }));

  fill();
  setInterval(() => { P.tick++; if (box.offsetParent) draw(); }, 700);

  return {
    /** The look to send with a render, or undefined while the user has none of their own. */
    get: () => (P.own ? clone(P.style) : undefined),
    /** Size of the main line (also used where the page sends only the size). */
    size: () => P.style.sizePx,
    /** Show a video's own look when the user has none saved yet (style cards, rebuild of an older video). */
    showFrom(subtitles) {
      if (P.own || !subtitles) return;
      const keep = ["styleId", "font", "arabicFont", "sizePx", "color", "activeWordColor", "outlineColor", "outlinePx", "shadow", "uppercase", "popActiveWord"];
      for (const k of keep) if (subtitles[k] !== undefined) P.style[k] = subtitles[k];
      if (subtitles.fx) P.style.fx = { ...defaults.fx, ...subtitles.fx };
      if (subtitles.translation) P.style.translation = { ...defaults.translation, ...subtitles.translation, fx: { ...defaults.translation.fx, ...(subtitles.translation.fx || {}) } };
      fill();
    },
    /** Language or translation switched on the page. */
    refresh: fill,
  };
}
