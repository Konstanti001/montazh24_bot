// Как аят и перевод умещаются в кадр: число строк по ширине букв и меньший размер длинного текста. Копия счёта ролика
// (packages/shared/src/textfit.ts, его же зовёт media-engine/src/ass.ts), чтобы карточка, редактор стиля и ролик показывали
// один и тот же кадр (Mi 2026-12-24). Ширины букв приходят с сервера (`adv` у шрифтов). Оба файла сверяет
// tests/quran-textfit.test.mjs: меняя числа здесь, меняйте их и там.
const MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const ARABIC = /[\u0600-\u06FF]/;
/** Letters of a text, vowel marks not counted. */
export const fitLen = (text) => text.replace(MARKS, "").length;

/** Height of `n` lines in heights of one: letters stretched upwards stretch the pitch of the lines too. */
export const stackOf = (n, sy = 100) => (n > 0 ? 1 + ((n - 1) * sy) / 100 : 0);
/** Lines the text takes in a room `room` px wide, by the measured letter widths. */
export function realLines(text, l, room) {
  const n = fitLen(text), w = (l.adv ? l.adv[l.upper ? 1 : 0] * l.em : 0.5) * l.px;
  return Math.max(1, Math.ceil((n * (w * (l.sx / 100) + (ARABIC.test(text) ? 0 : l.sp))) / room));
}
/** The careful count with a reserve, by which a long text is made smaller. */
export function roughLines(text, l, room) {
  return Math.max(1, Math.ceil((fitLen(text) * l.px * (ARABIC.test(text) ? 0.34 : 0.44) * (l.sx / 100)) / room));
}

/**
 * Где строка переносится: тем же порядком, что libass в ролике (WrapStyle 0). Сначала слова ставятся, пока влезают, потом
 * последнее слово строки уходит на следующую, если так две соседние строки ближе по ширине. Браузерное `text-wrap:
 * balance` делит иначе: «Во имя Аллаха, Милостивого, / Милосердного!» в ролике, «Во имя Аллаха, / Милостивого,
 * Милосердного!» на карточке. `w` — ширины слов, `sp` — пробел, `room` — место; ответ — номера слов, с которых
 * начинаются строки (первая всегда 0).
 */
export function wrapAt(w, sp, room) {
  const at = [], width = (a, b) => { let x = 0; for (let i = a; i < b; i++) x += w[i]; return x + sp * Math.max(0, b - a - 1); };
  let start = 0;
  for (let i = 1; i < w.length; i++) if (width(start, i + 1) >= room) { at.push(i); start = i; }
  const brk = new Set(at);
  for (let go = true, guard = 0; go && guard < 200; guard++) {
    go = false;
    let s1 = -1, s2 = -1, s3 = 0;
    for (let i = 1; i <= w.length; i++) {
      if (i < w.length && !brk.has(i)) continue;
      s1 = s2; s2 = s3; s3 = i;
      if (s1 < 0 || !brk.has(s2)) continue;
      const m = s2 - 1;
      if (m > 0 && Math.abs((m > s1 ? width(s1, m) : 0) - width(m, s3)) < Math.abs(width(s1, s2) - width(s2, s3))) { brk.add(m); brk.delete(s2); go = true; }
    }
  }
  return [0, ...[...brk].sort((a, b) => a - b)];
}

/**
 * Sizes at which both lines fit: made smaller together, first by the careful count (not below 45 %), then, for a block in
 * the middle, while its real height is over 90 % of the frame (large capitals of the translation, a very long ayah).
 */
export function fitTexts(o) {
  const m0 = o.main?.px ?? 0, t0 = o.tr?.px ?? 0;
  let main = m0, tr = t0;
  const most = (texts, f) => texts.reduce((a, t) => Math.max(a, f(t)), 1);
  const at = () => {
    const mainLines = o.main ? Math.min(10, most(o.mainTexts, (t) => roughLines(t, { ...o.main, px: main }, o.mainRoom))) : 1;
    const trLines = o.tr ? Math.min(14, most(o.trTexts, (t) => roughLines(t, { ...o.tr, px: tr }, o.trRoom))) : 1;
    return {
      main, tr, mainLines, trLines,
      mainH: o.main ? Math.round(main * 1.65 * stackOf(mainLines, o.main.sy) + (o.main.box ? main * 0.4 : 0)) : 0,
      trH: o.tr ? Math.round(tr * 1.5 * stackOf(trLines, o.tr.sy) + (o.tr.box ? tr * 0.4 : 0)) : 0,
    };
  };
  let r = at(), k = 1;
  const shrink = (min) => { main = Math.round(m0 * k); tr = Math.max(min, Math.round(t0 * k)); r = at(); };
  while (r.mainH + r.trH > o.H * 0.86 && k > 0.451) { k = Math.round((k - 0.05) * 100) / 100; shrink(24); }
  if (o.centered) {
    const real = () => {
      const mh = o.main ? Math.round(main * o.main.k) * stackOf(most(o.mainTexts, (t) => realLines(t, { ...o.main, px: main }, o.mainRoom)), o.main.sy) : 0;
      const th = o.tr ? Math.round(tr * o.tr.k) * stackOf(most(o.trTexts, (t) => realLines(t, { ...o.tr, px: tr }, o.trRoom)), o.tr.sy) : 0;
      return mh + th + (mh && th ? tr * (o.between ? 1.1 : 0.45) : 0);
    };
    while (real() > o.H * 0.9 && k > 0.251) { k = Math.round((k - 0.05) * 100) / 100; shrink(16); }
  }
  return r;
}
