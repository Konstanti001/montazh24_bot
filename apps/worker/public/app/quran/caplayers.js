// Подписи кадра как слои редактора стиля (Mi 2026-12-26: «чтобы любой слой можно было выделить, чтобы у него появилась рамка
// выделения, и чтобы его можно было настроить в плане цвет, обводка, тень, размер, шрифт»). Что показать в панели у подписи
// и куда записать правку. Пока подпись не трогали, она идёт за своим слоем, как раньше: в стиле появляется только то, что
// поменяли. Рисуют по стилю карточка (lookpv.js, frame.js) и ролик (caption-look.ts, ass.ts), здесь только правка.
import { AYAH_MARK_INK, AYAH_MARK_PAPER } from "../ayahsign.js?v=20261226lay";
import { hasTransform, TF_KEYS } from "../stylelayers.js";
import { layerLooks, NEUTRAL_FX, SOURCE_COLOR } from "./lookpv.js?v=20261226anim";

/** Слой редактора → поле стиля, и с чего начинается запись, которой ещё нет. */
export const CAP_KEY = { label: "label", topic: "topic", rec: "reciter", num: "sign", src: "source" };
const CAP_NEW = { topic: { font: "auto", sizePx: 0, color: "" }, num: { color: "", scale: 100 }, src: { color: "", scale: 100 } };
/** Размер: у подписей — буквы, px кадра, у знака номера и сноски — проценты от обычного (те же пределы, что в схеме стиля). */
export const CAP_SIZE = { label: [16, 140], topic: [16, 140], rec: [24, 120], num: [60, 130], src: [70, 110] };
/** Знак номера и сноска: шрифт у них свой, поворота, подложки и свечения нет. */
export const isMark = (id) => id === "num" || id === "src";

/** Оформление «Нумерации», которое сейчас ставит подписи свои шрифт и размер (`ctx.decor`), если их ещё не правили руками. */
const decorOf = (style, ctx) => (ctx.decor && style.label.decor !== ctx.decor.id ? ctx.decor : null);

/**
 * Вид подписи без «auto»: он стоит в панели. `ctx`: `fontInfo`, `under` — тема под заголовком, `decor` — выбранное
 * оформление «Нумерации» ({id, font, size, upper, sp}), `mark` — знак номера. `auto` — шрифт у подписи не свой.
 */
export function capView(id, style, ctx) {
  const L = layerLooks(style, ctx.fontInfo), o = style[CAP_KEY[id]] || {};
  if (id === "topic") return { ...L.topic(!!ctx.under), auto: !o.font || o.font === "auto" };
  if (id === "rec") return L.rec;
  if (id === "label") {
    const d = decorOf(style, ctx);
    return d ? { ...L.label, font: d.font, sizePx: d.size, uppercase: !!d.upper, fx: { ...L.label.fx, spacing: d.sp } } : { ...L.label, auto: !o.font || o.font === "auto" };
  }
  if (id === "src") return { font: "", sizePx: o.scale ?? 100, color: o.color || SOURCE_COLOR, outlineColor: o.outlineColor ?? "#000000", outlinePx: o.outlinePx ?? 0, shadow: o.shadow !== false, uppercase: false, fx: o.fx ?? { ...NEUTRAL_FX } };
  // Кольцо — рисунок со своими цветами (бумага и тёмная кромка), мусхаф и узор — буквы, у них вид строки аята.
  const ring = ctx.mark === "ring", st = L.st, f = st.fx;
  return {
    font: "", sizePx: o.scale ?? 100, color: o.color || (ring ? AYAH_MARK_PAPER : st.color), outlineColor: o.outlineColor || (ring ? AYAH_MARK_INK : st.outlineColor),
    outlinePx: o.outlinePx ?? (ring ? Math.round(st.sizePx * 0.028) / 2 : st.outlinePx), uppercase: false, shadow: o.shadow ?? (ring || o.fx ? false : st.shadow),
    fx: o.fx ?? { ...NEUTRAL_FX, ...(ring ? {} : { shadowX: f.shadowX, shadowY: f.shadowY, shadowBlur: f.shadowBlur }) },
  };
}

/** Записать правку подписи: её поля и `fx` — эффекты. Первая правка эффектов забирает в подпись весь её нынешний вид. */
export function capPut(id, style, ctx, { fx, ...rest }) {
  const v = capView(id, style, ctx), o = (style[CAP_KEY[id]] ??= { ...CAP_NEW[id] });
  if ("sizePx" in rest) { const [lo, hi] = CAP_SIZE[id], n = Math.round(Math.min(hi, Math.max(lo, rest.sizePx))); delete rest.sizePx; rest[isMark(id) ? "scale" : "sizePx"] = n; }
  // Обводки не было, а её цвет выбирают: она появляется сразу, иначе нажатие ничего не меняет.
  if (rest.outlineColor && !("outlinePx" in rest) && !v.outlinePx) rest.outlinePx = isMark(id) ? 2 : Math.max(1, Math.round(v.sizePx * 0.06));
  // Шрифт, размер, регистр и разрядку оформления «Нумерации» правят руками: дальше они из стиля (`label.decor`).
  if (id === "label" && decorOf(style, ctx) && (["font", "sizePx", "uppercase"].some((k) => k in rest) || (fx && "spacing" in fx))) {
    Object.assign(o, { font: v.font, sizePx: v.sizePx, uppercase: v.uppercase, decor: ctx.decor.id, fx: { ...(o.fx || v.fx), spacing: v.fx.spacing } });
  }
  if (fx) {
    if (!o.fx) { o.fx = { ...NEUTRAL_FX, ...v.fx }; if (id === "num") o.shadow ??= v.shadow; }
    Object.assign(o.fx, fx);
    // Мягкость у знака и сноски есть только вместе с тенью.
    if (isMark(id) && fx.shadowBlur && !o.fx.shadowX && !o.fx.shadowY) o.shadow = true;
  }
  return Object.assign(o, rest);
}

/** Готовый вид («Пресеты») на подпись: буквы и эффекты, размер, место и поворот остаются; тонкая строка — тонкая обводка. */
export function capLook(id, style, ctx, full, fontOk) {
  const v = capView(id, style, ctx), fx = { ...NEUTRAL_FX, ...full.fx };
  if (!hasTransform(full.fx)) for (const k of TF_KEYS) fx[k] = v.fx[k];
  capPut(id, style, ctx, {
    ...(fontOk ? { font: full.font } : {}), color: full.color, outlineColor: full.outlineColor, uppercase: !!full.uppercase, shadow: !!full.shadow, fx,
    outlinePx: full.outlinePx > 0 ? Math.min(12, Math.max(0.5, Math.round((full.outlinePx * v.sizePx * 2) / full.sizePx) / 2)) : 0,
  });
}
