// Знак номера аята держит форму, что бы ни делали со строкой (Mi 2026-12-25: «все кружки… не сгибались под текстом, если
// текст наклоняется, то кружки должны держать форму»). Один счёт для карточки (quran/frame.js) и редактора (subsettings.js);
// ролик считает так же: `signStretch` и `markWords` в media-engine/src/ass.ts. Сверяет tests/quran-card-num-mark.test.mjs.

const rad = (deg) => (deg * Math.PI) / 180, n4 = (v) => String(Math.round(v * 1e4) / 1e4);
/** Ширина знаков в em своего шрифта: мусхаф Медины и «Узор» (одна у одно-, двух- и трёхзначных номеров, замер холстом). */
export const SIGN_ADV = { mushaf: 0.779, rosette: 0.997 };

/** Растяжение знака, доли: ровно по высоте букв, а сжатое поворотом в 3D возвращено. */
export function signStretch(fx) {
  const y = (fx.sy ?? 100) / 100 || 1;
  return { x: (y * Math.cos(rad(fx.tilt || 0))) / Math.cos(rad(fx.turn || 0)), y };
}

/**
 * CSS знака внутри строки с этими эффектами: снимает с него растяжение и наклоны строки и растягивает ровно. Наклон ↕ ведёт
 * строку в гору, и знак поворачивается вместе с ней, как в ролике. `adv` — ширина знака вместе с полями, em; `gap` — поле с
 * каждой стороны, em: знаку шире букв нужно и места больше, иначе он заходит на соседнее слово. Прямой строке ничего не надо.
 */
export function signKeep(fx, adv, gap = 0) {
  const sx = (fx.sx ?? 100) / 100 || 1, sy = (fx.sy ?? 100) / 100 || 1, to = signStretch(fx);
  if (Math.abs(to.x - sx) < 1e-6 && Math.abs(to.y - sy) < 1e-6 && !fx.skewY && !fx.slant) return "";
  const t = [`scale(${n4(1 / sx)},${n4(1 / sy)})`];
  if (fx.skewY) t.push(`skewY(${-fx.skewY}deg)`);
  if (fx.slant) t.push(`skewX(${fx.slant}deg)`);
  if (fx.skewY) t.push(`rotate(${fx.skewY}deg)`);
  t.push(`scale(${n4(to.x)},${n4(to.y)})`);
  return `display:inline-block;margin:0 ${n4(gap + ((to.x / sx - 1) * adv) / 2)}em;transform:${t.join(" ")};`;
}
