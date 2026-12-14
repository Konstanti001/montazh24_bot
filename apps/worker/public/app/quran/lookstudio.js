// «Вид кадра»: примерка на своём кадре (просьба Mi 2026-12-13). Отдельная страница поверх шага «Фон»:
// живой кадр 9:16 с аятом, под ним шаги 1 Цвет, 2 Края и зерно, 3 Камера, 4 Переход, в конце «Сохранить».
// Предпросмотр приблизительный (фильтры браузера), сам ролик делает FFmpeg теми же числами: см. gradeFilter,
// lookChain, autoMotion и glowFilter в media-engine/src/textreel.ts.
import { pushBack } from "../backstack.js";

const tg = () => globalThis.Telegram?.WebApp;
const haptic = () => { try { tg()?.HapticFeedback?.selectionChanged?.(); } catch { /* старый Telegram */ } };

/** Пять готовых видов; тот же набор, что плитки в шаге «Фон» (BG_LOOKS в quran.js). */
export const LOOK_PRESETS = {
  cinema: { title: "Кино", grade: "cinema", amt: 60, vig: 40, grain: true, motion: "auto", tr: "fade" },
  clean: { title: "Чисто", grade: "none", amt: 0, vig: 15, grain: false, motion: "zoomin", tr: "fade" },
  warm: { title: "Тёплый", grade: "warm", amt: 70, vig: 35, grain: true, motion: "auto", tr: "fog" },
  night: { title: "Ночь", grade: "night", amt: 65, vig: 60, grain: true, motion: "zoomout", tr: "fadeblack" },
  bw: { title: "Ч/Б", grade: "bw", amt: 100, vig: 50, grain: true, motion: "auto", tr: "fadeblack" },
};

/** Цвет кадра фильтрами браузера: те же направления, что у FFmpeg, сила от 0 до 1. */
export function cssGrade(grade, k) {
  if (grade === "cinema") return `contrast(${1 + 0.14 * k}) saturate(${1 - 0.22 * k}) sepia(${0.18 * k}) hue-rotate(${-8 * k}deg)`;
  if (grade === "warm") return `sepia(${0.35 * k}) saturate(${1 + 0.2 * k}) contrast(${1 + 0.05 * k}) brightness(${1 + 0.03 * k})`;
  if (grade === "night") return `brightness(${1 - 0.3 * k}) saturate(${1 - 0.35 * k}) hue-rotate(${18 * k}deg) contrast(${1 + 0.1 * k})`;
  if (grade === "bw") return `grayscale(${k}) contrast(${1 + 0.15 * k})`;
  return "none";
}

/**
 * Цвет кадра в примерке теми же числами, что FFmpeg (gradeFilter в media-engine/src/textreel.ts), фильтром SVG:
 * eq (контраст, насыщенность, яркость, гамма), colorbalance (тени, середина, света по каналам), hue=s (Ч/Б).
 * Жалоба Mi 2026-12-13: на CSS-фильтрах «Кино 95 %» и «Ч/Б 5 %» выглядели одинаково.
 */
export function gradeSteps(grade, k) {
  if (!grade || grade === "none" || !(k > 0)) return [];
  const eq = (o) => ({ eq: o }), cb = (o) => ({ cb: o });
  if (grade === "cinema") return [eq({ contrast: 1 + 0.12 * k, saturation: 1 - 0.15 * k }), cb({ rs: -0.08 * k, gs: -0.02 * k, bs: 0.1 * k, rh: 0.1 * k, gh: 0.03 * k, bh: -0.08 * k })];
  if (grade === "warm") return [cb({ rs: 0.1 * k, gs: 0.03 * k, bs: -0.1 * k, rm: 0.07 * k, bm: -0.06 * k, rh: 0.05 * k }), eq({ saturation: 1 + 0.12 * k, gamma: 1 + 0.03 * k })];
  if (grade === "night") return [cb({ rs: -0.06 * k, bs: 0.1 * k, rm: -0.04 * k, bm: 0.08 * k }), eq({ brightness: -0.07 * k, saturation: 1 - 0.3 * k, contrast: 1 + 0.08 * k })];
  if (grade === "bw") return [eq({ saturation: 1 - k, contrast: 1 + 0.15 * k })];
  return [];
}
const table = (f) => Array.from({ length: 17 }, (_, i) => Math.min(1, Math.max(0, f(i / 16))).toFixed(4)).join(" ");
/** Узлы фильтра SVG для gradeSteps. */
export function gradeSvg(grade, k) {
  const out = [];
  for (const st of gradeSteps(grade, k)) {
    if (st.eq) {
      const { contrast = 1, saturation = 1, brightness = 0, gamma = 1 } = st.eq;
      if (saturation !== 1) out.push(`<feColorMatrix type="saturate" values="${Math.max(0, saturation).toFixed(4)}"/>`);
      const f = (v) => ((v - 0.5) * contrast + 0.5 + brightness) ** (1 / gamma);
      const t = table((v) => Math.max(0, f(v)));
      out.push(`<feComponentTransfer><feFuncR type="table" tableValues="${t}"/><feFuncG type="table" tableValues="${t}"/><feFuncB type="table" tableValues="${t}"/></feComponentTransfer>`);
    } else {
      const c = st.cb, ch = (x) => (v) => v + (c[`${x}s`] || 0) * (1 - v) ** 2 + (c[`${x}m`] || 0) * 4 * v * (1 - v) + (c[`${x}h`] || 0) * v * v;
      out.push(`<feComponentTransfer><feFuncR type="table" tableValues="${table(ch("r"))}"/><feFuncG type="table" tableValues="${table(ch("g"))}"/><feFuncB type="table" tableValues="${table(ch("b"))}"/></feComponentTransfer>`);
    }
  }
  return out.join("");
}

/**
 * Тот же цвет средствами CSS (Mi 2026-12-14: на iPhone ползунок и виды ничего не меняли). Safari не накладывает
 * SVG-фильтр `url(#…)` на слои, которые двигает видеокарта (фото с камерой), поэтому примерка берёт CSS-фильтр
 * (насыщенность, контраст, яркость) и два цветных слоя поверх фото: «screen» поднимает тени, «multiply» гасит канал.
 * Числа подобраны по настоящим кадрам FFmpeg gradeFilter на 100 % (подбор: scipy по тестовой картинке, средняя
 * ошибка 2–3 уровня из 255), между 0 и 100 % — по прямой. Ч/Б считается напрямую: hue=s и контраст.
 */
const CSS_FIT = {
  cinema: { scr: [0.0, 0.027, 0.0], mul: [1.0, 0.95, 0.857], sat: 0.785, con: 1.092, bri: 1.074 },
  warm: { scr: [0.029, 0.009, 0.0], mul: [1.0, 1.0, 0.99], sat: 1.044, con: 1.0, bri: 1.012 },
  night: { scr: [0.0, 0.0, 0.033], mul: [0.936, 0.949, 0.926], sat: 0.709, con: 1.288, bri: 0.879 },
};
export function gradeCss(grade, k) {
  const c255 = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  const none = { filter: "none", screen: "rgb(0,0,0)", multiply: "rgb(255,255,255)" };
  if (!(k > 0)) return none;
  let f = null;
  if (grade === "bw") f = { scr: [0, 0, 0], mul: [1, 1, 1], sat: 0, con: 1.15, bri: 1 };
  else f = CSS_FIT[grade];
  if (!f) return none;
  const lerp = (a, b) => a + (b - a) * k;
  const sat = lerp(1, f.sat), con = lerp(1, f.con), bri = lerp(1, f.bri);
  const parts = [Math.abs(sat - 1) > 1e-3 && `saturate(${sat.toFixed(3)})`, Math.abs(con - 1) > 1e-3 && `contrast(${con.toFixed(3)})`, Math.abs(bri - 1) > 1e-3 && `brightness(${bri.toFixed(3)})`].filter(Boolean);
  return { filter: parts.join(" ") || "none", screen: `rgb(${f.scr.map((x) => c255(x * k)).join(",")})`, multiply: `rgb(${f.mul.map((x) => c255(lerp(1, x))).join(",")})` };
}

/** Длина перехода в мс: как overlapFor в монтаже. */
export const TRANSITION_MS = { fade: 800, fadeblack: 1000, fog: 1000, flash: 600, hblur: 600, cut: 0 };
const SHOT_MS = 5200;

const STEPS = [
  { id: "color", title: "Цвет" },
  { id: "edges", title: "Края и зерно" },
  { id: "camera", title: "Камера" },
  { id: "trans", title: "Переход" },
];

/** Запасные кадры, когда фото ещё не выбраны: горы на рассвете и барханы ночью (рисунок, без сети). */
const SCENES = [
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 948 533"><defs><linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2B4A7A"/><stop offset=".55" stop-color="#E9A86A"/><stop offset="1" stop-color="#F6D7A0"/></linearGradient></defs><rect width="948" height="533" fill="url(#a)"/><circle cx="640" cy="290" r="44" fill="#FFF1C9"/><ellipse cx="220" cy="130" rx="110" ry="16" fill="#fff" opacity=".35"/><path d="M0 360 L120 250 L210 320 L330 190 L460 330 L560 260 L700 350 L820 230 L948 320 L948 533 L0 533Z" fill="#5B5F86"/><path d="M0 420 L150 330 L280 410 L400 320 L540 420 L680 340 L800 410 L948 350 L948 533 L0 533Z" fill="#3A3D5E"/><path d="M0 480 L200 410 L380 470 L560 400 L760 480 L948 430 L948 533 L0 533Z" fill="#23243A"/></svg>`,
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 948 533"><defs><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0B1330"/><stop offset=".6" stop-color="#2D2A5A"/><stop offset="1" stop-color="#7A5070"/></linearGradient></defs><rect width="948" height="533" fill="url(#b)"/><circle cx="560" cy="120" r="28" fill="#F5E6B8"/><circle cx="572" cy="112" r="26" fill="#10173A"/><circle cx="380" cy="80" r="2" fill="#fff"/><circle cx="620" cy="60" r="2" fill="#fff"/><circle cx="500" cy="200" r="1.5" fill="#fff"/><path d="M0 400 Q200 320 420 380 T948 360 L948 533 L0 533Z" fill="#8A5A4A"/><path d="M0 450 Q260 390 500 440 T948 430 L948 533 L0 533Z" fill="#5E3B3A"/><path d="M0 500 Q300 450 560 490 T948 480 L948 533 L0 533Z" fill="#3A2428"/></svg>`,
].map((s) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s)}`);

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/** Какое движение у кадра i: «Авто» — широкое фото панорамой, остальные наезд и отъезд по очереди. */
export function shotMotion(motion, wide, i) {
  if (motion === "auto") return wide ? "panwide" : i % 2 ? "zoomout" : "zoomin";
  if (motion === "pan") return wide ? "panwide" : "pan";
  return motion;
}

/**
 * Открывает примерку. `value`: { look, gradeAmt, vignette, grain, motion, transition };
 * `photos`: адреса картинок выбранных кадров; `ayah`: { ar, tr } для текста поверх; `onSave(value)`.
 * `lift` (карандаш на карточке вида, Mi 2026-12-13): { from: карточка, title, overlay: текст вида поверх кадра }.
 * Карточка поднимается и вырастает в кадр, под ней те же четыре шага; «Сохранить» опускает её на место.
 */
export function openLookStudio({ value, photos = [], ayah = null, motions = [], transitions = [], onSave, lift = null }) {
  // Соседние виды по бокам (Mi 2026-12-13, по образцам каруселей): `lift.looks` = [{ id, title, overlay, photo }],
  // `lift.index` — открытый; свайп по кадру листает виды, оставаясь в настройке. `lift.fromFor(id)` — карточка вида.
  const looks = lift?.looks?.length ? lift.looks : null;
  let li = looks ? Math.max(0, Math.min(looks.length - 1, lift.index ?? 0)) : 0;
  const startLook = li;
  const sidePic = (L) => (photos.length ? photos[0] : L?.photo || SCENES[0]);
  const v = { look: "cinema", gradeAmt: 60, vignette: 40, grain: true, motion: "auto", transition: "fade", ...value };
  if (!LOOK_PRESETS[v.look]) v.look = "cinema";
  let step = 0;
  const start = JSON.stringify(v);
  let shots = [];
  const setShots = () => {
    const own = photos.length ? photos : looks?.[li]?.photo ? [looks[li].photo] : SCENES;
    shots = own.slice(0, 6);
    if (shots.length === 1) shots.push(shots[0]);
  };
  setShots();

  const root = document.createElement("div");
  // С карточки (Mi 2026-12-13): окошко поверх страницы, не на весь экран; тап по пустому месту складывает его.
  root.className = lift ? "ls ls-lift ls-pop" : "ls";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "Вид кадра");
  root.innerHTML = `${lift ? `<div class="ls-panel">` : ""}
    <header class="ls-h"><button type="button" class="ls-x">Отмена</button><b>${esc(lift?.title || "Вид кадра")}</b><button type="button" class="ls-ok">Сохранить</button></header>
    <div class="ls-stage">${looks ? `<button type="button" class="ls-side ls-sprev" aria-label="Предыдущий вид"></button><button type="button" class="ls-side ls-snext" aria-label="Следующий вид"></button>` : ""}${lift ? `<div class="ls-phone">` : ""}<div class="ls-frame">
      ${lift ? `<i class="ls-island" aria-hidden="true"></i>` : ""}<div class="ls-pic"><div class="ls-shot"><img alt="" /></div><div class="ls-shot"><img alt="" /></div><i class="ls-tint ls-scr"></i><i class="ls-tint ls-mul"></i></div>
      <div class="ls-glow"></div><div class="ls-vig"></div>
      <svg class="ls-grain" aria-hidden="true"><filter id="lsGr"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2"/></filter><rect width="100%" height="100%" filter="url(#lsGr)"/></svg>
      ${lift?.overlay ? `<div class="pk-pv ls-pin">${lift.overlay}</div>` : ayah ? `<div class="ls-text"><div class="ls-ar" dir="rtl">${esc(ayah.ar)}</div>${ayah.tr ? `<div class="ls-tr">${esc(ayah.tr)}</div>` : ""}</div>` : ""}
    </div>${lift ? `</div>` : ""}</div>
    <nav class="ls-steps">${STEPS.map((s, i) => `<button type="button" data-i="${i}"><i>${i + 1}</i><span>${s.title}</span></button>`).join("")}</nav>
    <div class="ls-body">
      <section data-step="color">
        <div class="formats looks ls-looks">${Object.entries(LOOK_PRESETS).map(([id, p]) => `<button type="button" data-l="${id}"><i></i><b>${p.title}</b></button>`).join("")}</div>
        <label class="ls-range" data-amt>Сила цвета <b class="ls-amtv"></b><input type="range" min="0" max="100" step="5" class="ls-amt" /></label>
      </section>
      <section data-step="edges">
        <label class="ls-range">Виньетка (затемнение краёв) <b class="ls-vigv"></b><input type="range" min="0" max="100" step="5" class="ls-vigr" /></label>
        <label class="q sm ls-sw"><span class="qt"><b>Зерно плёнки</b></span><input type="checkbox" class="switch ls-grainr" /></label>
      </section>
      <section data-step="camera"><div class="chips ls-chips ls-motion">${motions.map((m) => `<button type="button" class="chip" data-v="${esc(m.id)}">${esc(m.title)}</button>`).join("")}</div></section>
      <section data-step="trans"><div class="chips ls-chips ls-trans">${transitions.map((t) => `<button type="button" class="chip" data-v="${esc(t.id)}">${esc(t.title)}</button>`).join("")}</div></section>
    </div>
    <footer class="ls-f"><button type="button" class="ls-next">Далее</button></footer>${lift ? "</div>" : ""}`;
  document.body.append(root);
  document.documentElement.classList.add("ls-open");
  const $ = (s) => root.querySelector(s);
  const layers = [...root.querySelectorAll(".ls-shot")];
  const imgs = layers.map((l) => l.querySelector("img"));

  // ---------- кадр ----------
  const paint = () => {
    const p = LOOK_PRESETS[v.look];
    const g = gradeCss(p.grade, v.gradeAmt / 100);
    root.querySelectorAll(".ls-pic, .ls-sidepic").forEach((x) => { x.style.filter = g.filter; });
    $(".ls-scr").style.backgroundColor = g.screen;
    $(".ls-mul").style.backgroundColor = g.multiply;
    $(".ls-vig").style.background = `radial-gradient(ellipse 75% 65% at 50% 50%, rgba(0,0,0,0) 40%, rgba(0,0,0,${(v.vignette / 100 * 0.85).toFixed(2)}) 100%)`;
    $(".ls-grain").style.display = v.grain ? "" : "none";
    root.querySelectorAll(".ls-looks button").forEach((b) => b.classList.toggle("selected", b.dataset.l === v.look));
    $(".ls-amt").value = String(v.gradeAmt); $(".ls-amtv").textContent = `${v.gradeAmt}%`;
    $("[data-amt]").classList.toggle("hidden", p.grade === "none");
    $(".ls-vigr").value = String(v.vignette); $(".ls-vigv").textContent = `${v.vignette}%`;
    $(".ls-grainr").checked = v.grain;
    root.querySelectorAll(".ls-motion button").forEach((b) => b.classList.toggle("on", b.dataset.v === v.motion));
    root.querySelectorAll(".ls-trans button").forEach((b) => b.classList.toggle("on", b.dataset.v === v.transition));
  };

  const sideHtml = (L) => L ? `<span class="ls-sidepic" style="background-image:url('${String(sidePic(L)).replace(/'/g, "%27")}')"></span><span class="pk-pv ls-pin">${L.overlay || ""}</span>` : "";
  const paintSides = () => {
    if (!looks) return;
    const pv = $(".ls-sprev"), nx = $(".ls-snext");
    pv.innerHTML = sideHtml(looks[li - 1]); pv.hidden = !looks[li - 1];
    nx.innerHTML = sideHtml(looks[li + 1]); nx.hidden = !looks[li + 1];
    $(".ls-h b").textContent = looks[li].title;
    const pin = $(".ls-frame .ls-pin");
    if (pin) pin.innerHTML = looks[li].overlay || "";
    paint();
  };
  /** Следующий или прежний вид: кадр уезжает вбок, на его место въезжает соседний (как в образцах Mi). */
  const go = (d) => {
    if (!looks || !looks[li + d]) return;
    haptic();
    li += d;
    paintSides();
    setShots();
    imgs.forEach((im) => { im.dataset.src = ""; });
    restart();
    if (!still) body().animate([{ transform: `translateX(${d * 38}%) scale(.86)`, opacity: 0.4 }, { transform: "none", opacity: 1 }], { duration: 300, easing: "cubic-bezier(.2,.8,.2,1)" });
  };

  let cur = 0, shot = 0, timer = null, anims = [];
  const frameBox = () => $(".ls-frame").getBoundingClientRect();
  // Корпус телефона с кромкой (Mi 2026-12-14: углы обрезались) летает вместе с кадром.
  const body = () => $(".ls-phone") || $(".ls-frame");
  const stopAnims = (layer) => { anims = anims.filter((a) => { if (a.layer === layer) { a.a.cancel(); return false; } return true; }); };
  const anim = (layer, el, frames, opts) => { const a = el.animate(frames, { fill: "forwards", ...opts }); anims.push({ layer, a }); return a; };

  /** Движение камеры на кадре в слое `li`. */
  // Жалоба Mi 2026-12-13: на «Цвет» шли переходы. Движение камеры только на шаге «Камера» (по кругу туда-обратно),
  // смена кадров с переходом только на шаге «Переход»; на остальных шагах кадр стоит.
  const move = (li, i) => {
    const img = imgs[li];
    stopAnims(li);
    if (step !== 2) { img.className = ""; img.style.transform = "none"; return; }
    const box = frameBox();
    const wide = img.naturalWidth && img.naturalHeight && img.naturalWidth / img.naturalHeight >= (box.width / box.height) * 1.5;
    const m = shotMotion(v.motion, wide, i);
    img.className = m === "panwide" ? "wide" : "";
    const dur = SHOT_MS + 1200;
    const loop = (l, e, f, o) => anim(l, e, f, { ...o, iterations: Infinity, direction: "alternate" });
    if (m === "zoomin") loop(li, img, [{ transform: "scale(1)" }, { transform: "scale(1.15)" }], { duration: dur, easing: "linear" });
    else if (m === "zoomout") loop(li, img, [{ transform: "scale(1.15)" }, { transform: "scale(1)" }], { duration: dur, easing: "linear" });
    else if (m === "pan") loop(li, img, [{ transform: "scale(1.15) translateX(6%)" }, { transform: "scale(1.15) translateX(-6%)" }], { duration: dur, easing: "linear" });
    else if (m === "panwide") {
      const w = box.height * img.naturalWidth / img.naturalHeight;
      loop(li, img, [{ transform: "translateX(0)" }, { transform: `translateX(${-(w - box.width)}px)` }], { duration: dur, easing: "linear" });
    } else img.style.transform = "none";
  };
  const load = (li, i) => new Promise((ok) => {
    const img = imgs[li];
    const src = shots[i % shots.length];
    if (img.dataset.src === src && img.complete) return ok();
    img.onload = img.onerror = () => ok();
    img.dataset.src = src; img.src = src;
  });

  /** Смена кадра выбранным переходом. */
  const next = async () => {
    const inc = 1 - cur;
    shot += 1;
    await load(inc, shot);
    if (!root.isConnected || step !== 3) return;
    const tr = v.transition, ms = TRANSITION_MS[tr] ?? 800;
    const L = layers[inc], O = layers[cur], glow = $(".ls-glow");
    L.style.zIndex = "2"; O.style.zIndex = "1";
    move(inc, shot);
    const opt = { duration: Math.max(1, ms), easing: "ease-in-out" };
    L.getAnimations().forEach((a) => a.cancel()); O.getAnimations().forEach((a) => a.cancel());
    glow.getAnimations().forEach((a) => a.cancel());
    if (tr === "cut") L.animate([{ opacity: 1 }, { opacity: 1 }], { duration: 1, fill: "forwards" });
    else if (tr === "fadeblack") {
      glow.style.background = "#000";
      glow.animate([{ opacity: 0 }, { opacity: 1, offset: 0.45 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }], opt);
      L.animate([{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1, offset: 0.5 }, { opacity: 1 }], { ...opt, fill: "forwards" });
    } else if (tr === "fog") {
      glow.style.background = "#F4EFE6";
      glow.animate([{ opacity: 0 }, { opacity: 0.85, offset: 0.45 }, { opacity: 0 }], opt);
      L.animate([{ opacity: 0, filter: "blur(14px)" }, { opacity: 1, filter: "blur(10px)", offset: 0.5 }, { opacity: 1, filter: "blur(0)" }], { ...opt, fill: "forwards" });
    } else if (tr === "flash") {
      glow.style.background = "#FFE9C2";
      glow.animate([{ opacity: 0 }, { opacity: 0.9, offset: 0.4 }, { opacity: 0 }], opt);
      L.animate([{ opacity: 0 }, { opacity: 1, offset: 0.45 }, { opacity: 1 }], { ...opt, fill: "forwards" });
    } else if (tr === "hblur") {
      O.animate([{ filter: "blur(0)" }, { filter: "blur(18px)" }], { ...opt, fill: "forwards" });
      L.animate([{ opacity: 0, filter: "blur(18px)" }, { opacity: 1, filter: "blur(0)" }], { ...opt, fill: "forwards" });
    } else L.animate([{ opacity: 0 }, { opacity: 1 }], { ...opt, fill: "forwards" });
    cur = inc;
    timer = step === 3 ? setTimeout(next, SHOT_MS) : null;
  };
  const restart = async () => {
    clearTimeout(timer);
    layers.forEach((l) => { l.getAnimations().forEach((a) => a.cancel()); l.style.opacity = "0"; });
    await load(cur, shot);
    if (!root.isConnected) return;
    layers[cur].animate([{ opacity: 1 }, { opacity: 1 }], { duration: 1, fill: "forwards" });
    move(cur, shot);
    // На шаге «Переход» смена кадра наступает быстрее, чтобы её было видно сразу.
    if (step === 3) timer = setTimeout(next, 1500);
  };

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
    restart();
  };
  const showStep = (i) => {
    if (lift) return sheet(i);
    step = Math.max(0, Math.min(STEPS.length - 1, i));
    root.querySelectorAll(".ls-steps button").forEach((b, k) => { b.classList.toggle("on", k === step); b.classList.toggle("done", k < step); });
    root.querySelectorAll(".ls-body section").forEach((s, k) => { s.hidden = k !== step; });
    $(".ls-next").textContent = step === STEPS.length - 1 ? "Сохранить" : "Далее";
    restart();
  };

  root.querySelectorAll(".ls-steps button").forEach((b) => { b.onclick = () => { haptic(); showStep(Number(b.dataset.i)); }; });
  root.querySelectorAll(".ls-looks button").forEach((b) => {
    b.onclick = () => {
      haptic();
      const p = LOOK_PRESETS[b.dataset.l];
      Object.assign(v, { look: b.dataset.l, gradeAmt: p.amt, vignette: p.vig, grain: p.grain, motion: p.motion, transition: p.tr });
      paint();
    };
  });
  // Ползунок: перерисовка не чаще кадра экрана (Mi 2026-12-14: ползунки дёргались, фильтр пересобирался на каждое событие).
  let painting = 0;
  const paintSoon = () => { if (!painting) painting = requestAnimationFrame(() => { painting = 0; paint(); }); };
  $(".ls-amt").oninput = (e) => { v.gradeAmt = Number(e.target.value); paintSoon(); };
  $(".ls-vigr").oninput = (e) => { v.vignette = Number(e.target.value); paintSoon(); };
  $(".ls-grainr").onchange = (e) => { v.grain = e.target.checked; paint(); };
  root.querySelectorAll(".ls-motion button").forEach((b) => { b.onclick = () => { haptic(); v.motion = b.dataset.v; paint(); restart(); }; });
  root.querySelectorAll(".ls-trans button").forEach((b) => { b.onclick = () => { haptic(); v.transition = b.dataset.v; paint(); clearTimeout(timer); if (step === 3) timer = setTimeout(next, 400); }; });

  let unback = null;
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
  const save = () => { haptic(); const out = { ...v }, id = looks?.[li]?.id; close(() => onSave?.(out, id)); };
  // Предохранитель (Mi 2026-12-13): окно закрыли тапом мимо или «Назад», а выбор менялся — «Сохранить изменения?».
  // Диалог как алерт iOS: 270 pt, две кнопки 44 pt, «Да» жирнее (Apple HIG, Alerts).
  let asking = null;
  const ask = () => {
    if (asking) return;
    asking = document.createElement("div");
    asking.className = "ls-ask";
    asking.setAttribute("role", "alertdialog");
    asking.innerHTML = `<div><b>Сохранить изменения?</b><nav><button type="button" data-a="no">Нет</button><button type="button" data-a="yes">Да</button></nav></div>`;
    root.append(asking);
    haptic();
    asking.onclick = (e) => {
      const a = e.target.closest("button")?.dataset.a;
      if (!a) return;
      asking.remove(); asking = null;
      a === "yes" ? save() : close();
    };
  };
  const softClose = () => {
    if (closing) return;
    if (JSON.stringify(v) === start && li === startLook) return close();
    ask();
  };
  $(".ls-x").onclick = () => close();
  $(".ls-ok").onclick = save;
  $(".ls-next").onclick = () => (step === STEPS.length - 1 ? save() : showStep(step + 1));
  if (lift) root.addEventListener("click", (e) => { if (e.target === root || e.target === $(".ls-panel") || e.target === $(".ls-stage")) softClose(); });
  // Тап по самому кадру при открытой плашке убирает её.
  if (lift) $(".ls-frame").addEventListener("click", () => { if (!swiped && root.classList.contains("sheet")) sheet(step); });
  if (looks) {
    $(".ls-sprev").onclick = () => go(-1);
    $(".ls-snext").onclick = () => go(1);
    // Свайп по кадру: больше 40 px вбок (и больше, чем вверх-вниз) листает вид.
    let x0 = null, y0 = 0;
    var swiped = false;
    const stage = $(".ls-stage");
    stage.addEventListener("pointerdown", (e) => { x0 = e.clientX; y0 = e.clientY; });
    stage.addEventListener("pointerup", (e) => {
      if (x0 === null) return;
      const dx = e.clientX - x0, dy = e.clientY - y0;
      x0 = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { swiped = true; setTimeout(() => { swiped = false; }, 50); go(dx < 0 ? 1 : -1); }
    });
    stage.addEventListener("pointercancel", () => { x0 = null; });
    stage.style.touchAction = "pan-y";
  }
  unback = pushBack(lift ? softClose : () => close());

  paint();
  paintSides();
  if (lift) { step = -1; restart(); } else showStep(0);
  liftUp();
  return { close };
}
