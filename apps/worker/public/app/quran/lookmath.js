// «Вид кадра»: цвет кадра в примерке считается теми же формулами, что FFmpeg в готовом ролике
// (gradeFilter и lookChain в media-engine/src/textreel.ts). Это перенос фильтров libavfilter eq, colorbalance,
// colortemperature, hue и vignette (в FFmpeg 5.1 и 6.1 их расчёт одинаков). Mi 2026-12-15: ползунки на iPhone не
// меняли картинку; фильтры и слои CSS браузеры рисуют по-разному, а пиксели на холсте везде одни и те же.

const r3 = (x) => Math.round(x * 1000) / 1000;
const clamp8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
const clip01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const f32 = Math.fround;

/** Сила цвета в процентах: до 100 — как задуман вид, до 200 — усиленный (Mi: «Кино» и «Ночь» на 100 % почти не видны). */
export const GRADE_MAX = 200;

/**
 * Шаги цвета с теми же числами, что gradeFilter (media-engine/src/textreel.ts): `k` = сила / 100, от 0 до 2.
 * eq — контраст, яркость, насыщенность, гамма; cb — colorbalance по теням, середине и светам; temp — цветовая
 * температура; hue — насыщенность для Ч/Б.
 */
export function gradeSteps(grade, k) {
  if (!grade || grade === "none" || !(k > 0)) return [];
  k = Math.min(GRADE_MAX / 100, k);
  const over = Math.max(0, k - 1);
  if (grade === "cinema") return [{ eq: { contrast: r3(1 + 0.12 * k), saturation: r3(1 - 0.15 * k) } }, { cb: { rs: r3(-0.08 * k), gs: r3(-0.02 * k), bs: r3(0.1 * k), rh: r3(0.1 * k), gh: r3(0.03 * k), bh: r3(-0.08 * k) } }];
  if (grade === "warm") return [{ temp: { kelvin: r3(3800 - 1300 * over), mix: r3(Math.min(1, k)) } }, { eq: { saturation: r3(1 + 0.08 * k), gamma: r3(1 + 0.03 * k) } }];
  if (grade === "night") return [{ cb: { rs: r3(-0.06 * k), bs: r3(0.1 * k), rm: r3(-0.04 * k), bm: r3(0.08 * k) } }, { eq: { brightness: r3(-0.07 * k), saturation: r3(1 - 0.3 * k), contrast: r3(1 + 0.08 * k) } }];
  if (grade === "bw") return [{ hue: { s: r3(Math.max(0, 1 - k)) } }, { eq: { contrast: r3(1 + 0.15 * k) } }];
  return [];
}

/** Одна плоскость фильтра eq (vf_eq.c: check_values, process_c, create_lut); null — плоскость не меняется. */
function eqLut(contrast, brightness, gamma) {
  if (contrast === 1 && brightness === 0 && gamma === 1) return null;
  const lut = new Uint8Array(256);
  if (gamma === 1 && Math.abs(contrast) < 7.9) {
    const c = Math.trunc(contrast * 256 * 16);
    const b = Math.trunc((Math.trunc(100 * brightness + 100) * 511) / 200) - 128 - Math.trunc(c / 32);
    for (let i = 0; i < 256; i++) lut[i] = clamp8(((i * c) >> 12) + b);
  } else {
    for (let i = 0; i < 256; i++) {
      let v = contrast * (i / 255 - 0.5) + 0.5 + brightness;
      if (v <= 0) { lut[i] = 0; continue; }
      v = Math.pow(v, 1 / gamma);
      lut[i] = v >= 1 ? 255 : Math.floor(256 * v);
    }
  }
  return lut;
}

/** Цветность фильтра hue без поворота (vf_hue.c create_chrominance_lut): только насыщенность. */
function hueLut(s) {
  const c = Math.round(65536 * s), lut = new Uint8Array(256);
  for (let i = 0; i < 256; i++) lut[i] = clamp8((c * (i - 128) + 32768 + (128 << 16)) >> 16);
  return lut;
}

/** Сдвиг одного канала colorbalance для каждой светлоты l = max + min (vf_colorbalance.c get_component), в уровнях 0–255. */
function balanceLut(s, m, h) {
  const lut = new Float32Array(511);
  for (let i = 0; i < 511; i++) {
    const l = i / 255;
    lut[i] = 255 * 0.7 * (s * clip01((0.333 - l) * 4 + 0.5) + m * clip01((l - 0.333) * 4 + 0.5) * clip01((1 - l - 0.333) * 4 + 0.5) + h * clip01((l + 0.333 - 1) * 4 + 0.5));
  }
  return lut;
}

/** Цвет источника света в кельвинах (vf_colortemperature.c kelvin2rgb). */
export function kelvinRgb(k) {
  const t = k / 100, rgb = [1, 1, 1];
  if (t <= 66) rgb[1] = clip01(0.39008157876901960784 * Math.log(t) - 0.63184144378862745098);
  else { const x = Math.max(t - 60, 0); rgb[0] = clip01(1.29293618606274509804 * Math.pow(x, -0.1332047592)); rgb[1] = clip01(1.12989086089529411765 * Math.pow(x, -0.0755148492)); }
  if (t < 66) rgb[2] = t <= 19 ? 0 : clip01(0.54320678911019607843 * Math.log(t - 10) - 1.19625408914);
  return rgb;
}

const EPS = 1.1920929e-7;

/**
 * Готовит функцию цвета: `apply(src, dst)` красит пиксели RGBA из `src` в `dst` (можно один и тот же массив).
 * null — цвет не меняется. Между шагами картинка, как в FFmpeg, переходит из RGB в YUV (BT.601, 16–235) и обратно.
 */
export function makeGrade(grade, k) {
  const steps = gradeSteps(grade, k);
  if (!steps.length) return null;
  // t: 1 = в YUV, 2 = в RGB, 3 = таблицы яркости и цветности, 4 = colorbalance, 5 = colortemperature
  const st = [];
  let yuv = false;
  const to = (y) => { if (yuv !== y) { st.push({ t: y ? 1 : 2 }); yuv = y; } };
  for (const s of steps) {
    if (s.eq) {
      const e = { contrast: 1, brightness: 0, saturation: 1, gamma: 1, ...s.eq };
      // FFmpeg хранит эти числа как float: без того же округления яркость −0,07 расходилась на 2 уровня.
      to(true); st.push({ t: 3, ly: eqLut(f32(e.contrast), f32(e.brightness), f32(e.gamma)), lc: eqLut(f32(e.saturation), 0, 1) });
    } else if (s.hue) { to(true); st.push({ t: 3, ly: null, lc: hueLut(f32(s.hue.s)) }); }
    else if (s.cb) {
      const c = { rs: 0, gs: 0, bs: 0, rm: 0, gm: 0, bm: 0, rh: 0, gh: 0, bh: 0, ...s.cb };
      to(false); st.push({ t: 4, r: balanceLut(c.rs, c.rm, c.rh), g: balanceLut(c.gs, c.gm, c.gh), b: balanceLut(c.bs, c.bm, c.bh) });
    } else if (s.temp) { to(false); st.push({ t: 5, c: kelvinRgb(s.temp.kelvin), mix: s.temp.mix }); }
  }
  to(false);
  const n = st.length;
  return (src, dst) => {
    for (let i = 0, len = src.length; i < len; i += 4) {
      let a = src[i], b = src[i + 1], c = src[i + 2];
      for (let j = 0; j < n; j++) {
        const s = st[j];
        if (s.t === 3) {
          if (s.ly) a = s.ly[a];
          if (s.lc) { b = s.lc[b]; c = s.lc[c]; }
        } else if (s.t === 1) {
          const y = (8414 * a + 16519 * b + 3208 * c + 540672) >> 15;
          const u = (-4865 * a - 9528 * b + 14392 * c + 4210688) >> 15;
          c = (14392 * a - 12061 * b - 2332 * c + 4210688) >> 15; a = y; b = u;
        } else if (s.t === 2) {
          const y = 76309 * (a - 16) + 32768, u = b - 128, v = c - 128;
          a = clamp8((y + 104597 * v) >> 16); b = clamp8((y - 25675 * u - 53279 * v) >> 16); c = clamp8((y + 132201 * u) >> 16);
        } else if (s.t === 4) {
          const mx = a > b ? (a > c ? a : c) : b > c ? b : c, mn = a < b ? (a < c ? a : c) : b < c ? b : c, l = mx + mn;
          a = clamp8(Math.round(a + s.r[l])); b = clamp8(Math.round(b + s.g[l])); c = clamp8(Math.round(c + s.b[l]));
        } else {
          let r = a + (a * s.c[0] - a) * s.mix, g = b + (b * s.c[1] - b) * s.mix, bl = c + (c * s.c[2] - c) * s.mix;
          const l0 = (a > b ? (a > c ? a : c) : b > c ? b : c) + (a < b ? (a < c ? a : c) : b < c ? b : c) + EPS;
          const l1 = (r > g ? (r > bl ? r : bl) : g > bl ? g : bl) + (r < g ? (r < bl ? r : bl) : g < bl ? g : bl) + EPS;
          const l = l0 / l1;
          a = clamp8(Math.trunc(r * l)); b = clamp8(Math.trunc(g * l)); c = clamp8(Math.trunc(bl * l));
        }
      }
      dst[i] = a; dst[i + 1] = b; dst[i + 2] = c; dst[i + 3] = src[i + 3];
    }
  };
}

/** Угол фильтра vignette для ползунка 0–100, как в lookChain; 0 — виньетки нет. */
export function vignetteAngle(vig) {
  const v = Math.min(100, Math.max(0, Math.round(vig || 0)));
  return v > 0 ? Number((0.15 + (v / 100) * 0.75).toFixed(3)) : 0;
}

/** Во сколько раз FFmpeg гасит точку кадра: cos⁴(угол × расстояние от центра / полудиагональ), как vf_vignette.c. */
export function vignetteFactor(angle, dx, dy, w, h) {
  const d = Math.hypot(dx, dy) / Math.hypot(w / 2, h / 2);
  if (d > 1) return 0;
  const c = Math.cos(angle * d);
  return c * c * c * c;
}

/**
 * Виньетка чёрной плёнкой поверх кадра: пиксели RGBA w×h, прозрачность точки = сколько света она гасит.
 * FFmpeg гасит яркость в YUV (чёрное там 16), поэтому тени уходят в чёрное чуть раньше: коэффициент 1,155
 * делает плёнку точной для средних тонов (расхождение в светах на краях до 4 %).
 */
export function vignetteMap(vig, w, h) {
  const out = new Uint8ClampedArray(w * h * 4), angle = vignetteAngle(vig);
  if (!angle) return out;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const f = vignetteFactor(angle, x + 0.5 - w / 2, y + 0.5 - h / 2, w, h);
    out[(y * w + x) * 4 + 3] = Math.round(255 * Math.min(1, (1 - f) * 1.155));
  }
  return out;
}
