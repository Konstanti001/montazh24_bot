// Как аят и перевод умещаются в кадр: число строк по ширине букв и меньший размер длинного текста. Копия счёта ролика
// (packages/shared/src/textfit.ts, его же зовёт media-engine/src/ass.ts), чтобы карточка, редактор стиля и ролик показывали
// один и тот же кадр (Mi 2026-12-24). Ширины букв приходят с сервера (`adv` у шрифтов). Оба файла сверяет
// tests/quran-textfit.test.mjs: меняя числа здесь, меняйте их и там.
const MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const ARABIC = /[\u0600-\u06FF]/;
const RUSSIAN = /[А-Яа-яЁё]/;
/** Widths of the Russian letters in shares of the average letter, % (measured, see shared/textfit.ts). */
const LETTERS = Object.fromEntries((
  "а103 б113 в106 г86 д118 е105 ё105 ж158 з96 и118 й118 к109 л115 м137 н118 о112 п116 р116 с101 т97 у104 ф147 х104 ц120 ч109 ш163 щ167 ъ119 ы150 ь104 э102 ю156 я109 "
  + "А111 Б104 В105 Г89 Д121 Е97 Ё97 Ж163 З98 И123 Й123 К111 Л118 М143 Н122 О123 П121 Р100 С111 Т99 У105 Ф138 Х108 Ц125 Ч112 Ш165 Щ170 Ъ120 Ы147 Ь102 Э110 Ю165 Я108 "
  + ".52 ,51 -76 :53 ;56 !57 ?99 (67 )67 —181"
).split(" ").map((x) => [x[0], Number(x.slice(1)) / 100]));
/** The Arabic letters the same way: at the end of a joined part, in its middle, alone, at its start. */
const FORMS = Object.fromEntries((
  "بتث246,78,232,57 ن181,77,159,55 يئى189,80,192,57 جحخ176,160,166,152 دذ143,143,115,115 رز111,111,99,99 سش296,187,271,164 صض311,206,298,190 "
  + "طظ213,166,198,151 عغ146,116,149,122 ف261,112,241,90 ق188,112,180,90 ك226,154,182,129 ل177,73,155,53 م154,129,126,106 ه128,125,121,128 "
  + "ة128,128,102,102 وؤ125,125,117,117 اأإآٱ82,82,62,62 ء109,109,109,109 ـ50,50,50,50"
).split(" ").flatMap((g) => { const w = g.replace(/^\D+/, "").split(",").map((x) => Number(x) / 100); return [...g.replace(/[\d,]+$/, "")].map((c) => [c, w]); }));
/** Letters that never join the next one. */
const ENDS = new Set("اأإآٱدذرزوؤةء");
/** Letters of a text, vowel marks not counted. */
export const fitLen = (text) => text.replace(MARKS, "").length;

/** Height of `n` lines in heights of one: letters stretched upwards stretch the pitch of the lines too. */
export const stackOf = (n, sy = 100) => (n > 0 ? 1 + ((n - 1) * sy) / 100 : 0);
const seen = new Map();
/**
 * The words of a text in shares of the average letter. The size does not matter here, and one text is counted at many
 * sizes and on every card of the feed, so the words of the last texts are kept.
 */
function wordsOf(text, upper) {
  const key = `${upper ? 1 : 0}${text}`, had = seen.get(key);
  if (had) return had;
  const ar = ARABIC.test(text), list = (upper ? text.toUpperCase() : text).replace(MARKS, "").split(/\s+/).filter(Boolean), ru = !ar && RUSSIAN.test(text);
  // The signs of a line in capitals are as small as in small letters, while the average letter is larger.
  const sign = upper ? 0.82 : 1;
  const share = (c, i, w) => {
    if (ru) return (LETTERS[c] ?? 1) * (RUSSIAN.test(c) ? 1 : sign);
    if (!ar || !FORMS[c]) return 1;
    const next = i + 1 < w.length && !ENDS.has(c) && w[i + 1] !== "ء", prev = i > 0 && !ENDS.has(w[i - 1]) && c !== "ء";
    return FORMS[c][prev ? (next ? 1 : 0) : next ? 3 : 2];
  };
  const out = { ar, letters: fitLen(text), space: ru ? 0.51 * sign : ar ? 0.65 : 1, words: list.map((w) => ({ share: [...w].reduce((s, c, i) => s + share(c, i, w), 0), n: w.length, num: ar && /^[\u0660-\u0669]+$/.test(w) })) };
  if (seen.size > 80) seen.clear();
  seen.set(key, out);
  return out;
}
/**
 * Lines the text takes in a room `room` px wide: words are put in a line while they fit, as libass does, by the measured
 * widths of their letters (`LETTERS`, `FORMS`; any other letter is the average one of the font).
 */
export function realLines(text, l, room) {
  return rowsOf(text, l, room).n;
}
/** Ширина самой широкой из этих строк, px. */
export const widestLine = (text, l, room) => rowsOf(text, l, room).w;
function rowsOf(text, l, room) {
  const t = wordsOf(text, !!l.upper), a = (l.adv ? l.adv[l.upper ? 1 : 0] * l.em : 0.5) * l.px * (l.sx / 100), sp = t.ar ? 0 : l.sp, space = t.space * a + sp;
  // The ayah's number is drawn as wide as its sign: it does not narrow or widen with the letters.
  const wide = (w) => w.share * a * (w.num ? l.num ?? 1 : 1) + w.n * sp, more = t.words.reduce((s, w) => s + (w.num ? w.n * a * ((l.num ?? 1) - 1) : 0), 0);
  const all = t.words.reduce((s, w) => s + wide(w), 0) + space * Math.max(0, t.words.length - 1);
  // An ayah stays in one line when its letters fit it on the average and it does not leave the frame's 1000 px row
  // (the rule «Строка 1000 px»); more lines are counted 2 % wider: a missed line would lie on the translation.
  if (all <= room || (t.ar && t.letters * a + more <= room && all <= (room * 1000) / 920)) return { n: 1, w: all };
  let n = 1, x = 0, most = 0;
  for (const one of t.words) {
    const w = wide(one) * (t.ar ? 1.02 : 1);
    if (x && x + space + w > room) { n++; x = w; } else x += (x ? space : 0) + w;
    most = Math.max(most, x);
  }
  return { n: t.ar ? Math.max(2, n) : n, w: most };
}
/**
 * Подпись в одну строку (сура, чтец) в редакторе делают крупной, а у длинного имени она не должна уйти за кадр: какой размер
 * ей оставить, px, чтобы строка была не шире 1000 px из 1080 (правило «Строка 1000 px»). Любое число считается за три цифры,
 * поэтому размер один у всех аятов ролика.
 */
export function captionSize(text, l, W) {
  const t = text.replace(/\d+/g, "000"), room = (W * 1000) / 1080, w = widestLine(t, l, Infinity), sp = widestLine(t, { ...l, px: 0 }, Infinity);
  return w <= room ? l.px : Math.max(16, Math.floor((l.px * Math.max(0, room - sp)) / (w - sp)));
}
/** The careful count with a reserve, by which a long text is made smaller; never fewer lines than the real count. */
export function roughLines(text, l, room) {
  return Math.max(realLines(text, l, room), Math.ceil((fitLen(text) * l.px * (ARABIC.test(text) ? 0.34 : 0.44) * (l.sx / 100)) / room));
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

/**
 * Аят и перевод на своих местах (Mi 2026-12-26: «я тащу один, двигается другой… внезапно прыгает наверх… не может подойти
 * близко к арабскому»). Каждый стоит ровно там, где его поставили. Только если более длинный текст этого же ролика наехал
 * бы на другой, перевод отступает от аята на то расстояние, которое между ними оставили; аят сдвигается, лишь когда
 * переводу не хватает кадра. Перевод на магните (`pair`) идёт за аятом. Считается для каждого момента по его тексту.
 * Копия placeApart в packages/shared/src/textfit.ts.
 *  ar, tr — низы строк, как их поставили, px от верха; arH, trH — высоты сейчас (0 — нет на экране); arLine, trLine — высота
 *  одной строки; usual — обычный просвет, near — оставленный человеком; beside — стоят рядом по ширине и не мешают.
 */
export function placeApart(o) {
  const lo = o.H * 0.02, hi = o.H * 0.98, keep = (b, h) => Math.min(hi, Math.max(lo + h, b));
  // Кто выше, решает одна строка каждого: длинный текст растёт вверх и поменял бы стороны.
  const up = o.pair ? o.pair === "above" : o.tr - o.trLine / 2 < o.ar - o.arLine / 2, d = o.near ?? o.usual;
  if (!o.arH) return { ar: o.ar, tr: keep(o.pair ? (up ? o.ar - o.arLine - d : o.ar + d + o.trH) : o.tr, o.trH), up };
  let ar = keep(o.ar, o.arH), tr = keep(o.tr, o.trH);
  if (!o.trH) return { ar, tr, up };
  const gap = up ? ar - o.arH - tr : tr - o.trH - ar;
  // Прежний стиль не помнит, как близко их поставили: они только не ложатся друг на друга.
  const need = o.pair ? d : o.near !== undefined ? Math.min(o.near, o.usual) : gap < 0 ? o.usual : gap;
  if (!o.pair && (gap >= need || o.beside)) return { ar, tr, up };
  tr = up ? ar - o.arH - need : ar + need + o.trH;
  if (up && tr - o.trH < lo) { tr = lo + o.trH; ar = Math.min(hi, tr + need + o.arH); }
  if (!up && tr > hi) { tr = hi; ar = Math.max(lo + o.arH, tr - o.trH - need); }
  return { ar, tr, up };
}
