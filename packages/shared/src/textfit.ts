/**
 * How the ayah and its translation are fitted into the frame of a Quran reel: the letter widths of the fonts, the number
 * of lines and the smaller size of a long text. The reel (media-engine/src/ass.ts) and the card on the page
 * (apps/worker/public/app/quran/textfit.js, a copy of the maths) count it the same way, so the card, the style editor and
 * the reel show one and the same frame (Mi 2026-12-24: «открываться именно так… как они и выглядят в реальности»).
 * tests/quran-textfit.test.mjs runs both files on the same data: change the numbers here and there together.
 */

/**
 * Letter widths, em per letter, vowel marks not counted: lower case and capitals. The fonts of the ready looks were
 * measured with HarfBuzz and PIL + raqm on a Quran and a Kuliev sample (2026-12-13…21); every other font with Arabic or
 * Cyrillic letters on Al-Baqara 1–25 with Kuliev (2026-12-24, PIL + raqm; the same count gives the first ones within 3 %).
 * The ready looks' fonts whose `css` was made exact that day were scaled back by the same factor: the row of a look was
 * chosen with these counts (the approved «в одну строку» piece), so a line that was one stays one.
 */
export const FONT_ADV: Readonly<Record<string, readonly [number, number]>> = {
  "Montserrat ExtraBold": [0.603, 0.693], "Montserrat Black": [0.616, 0.701], "Manrope Bold": [0.5379, 0.6102], "Rubik Bold": [0.5506, 0.6291],
  "Oswald SemiBold": [0.447, 0.508], "Playfair Display Bold": [0.5226, 0.6311], "Unbounded ExtraBold": [0.712, 0.814], "Russo One": [0.565, 0.639],
  "Prosto One": [0.618, 0.733], "Comfortaa Bold": [0.605, 0.693], "Noto Sans ExtraBold": [0.567, 0.634], "Lobster Regular": [0.459, 0.558],
  "Marck Script": [0.468, 0.682], "Bad Script Regular": [0.399, 0.635], "Caveat Bold": [0.388, 0.527], "Amatic SC Bold": [0.315, 0.316],
  "Yeseva One Regular": [0.565, 0.639], "Ruslan Display Regular": [0.651, 0.652], "Philosopher Bold": [0.493, 0.595], "Lora Bold": [0.54, 0.64],
  "Alice Regular": [0.5, 0.604], "Kelly Slab": [0.49, 0.557], "Exo 2 ExtraBold": [0.539, 0.601], "Fira Sans ExtraBold": [0.507, 0.558],
  "Raleway ExtraBold": [0.543, 0.626], "Nunito Black": [0.554, 0.657], "Jost Bold": [0.52, 0.639], "Golos Text Bold": [0.538, 0.634],
  "Onest ExtraBold": [0.545, 0.642], "Inter ExtraBold": [0.558, 0.649], "Roboto Condensed ExtraBold": [0.457, 0.526],
  "PT Sans Narrow Bold": [0.391, 0.453], "Dela Gothic One Regular": [0.637, 0.798], "Rubik Mono One Regular": [0.85, 0.85],
  "Seymour One Regular": [0.788, 0.974], "Pattaya Regular": [0.463, 0.563], "Neucha": [0.411, 0.459], "Press Start 2P Regular": [1.0, 1.0],
  "Rubik Wet Paint Regular": [0.581, 0.662], "Rubik Glitch Regular": [0.581, 0.662], "Rubik Moonrocks Regular": [0.581, 0.662],
  "Pacifico Regular": [0.474, 0.735], "Forum": [0.447, 0.53], "Cormorant Garamond SemiBold": [0.435, 0.605], "Tenor Sans": [0.544, 0.693],
  "Prata Regular": [0.54, 0.69], "Old Standard TT Bold": [0.489, 0.663], "Ysabeau SemiBold": [0.462, 0.617],
  "KFGQPC Uthmanic Script HAFS": [0.358, 0.358], "Amiri Quran Regular": [0.3321, 0.3321], "Amiri Bold": [0.3371, 0.3371],
  "Scheherazade New Bold": [0.3864, 0.3864], "Noto Naskh Arabic Bold": [0.397, 0.397], "Reem Kufi Bold": [0.406, 0.406],
  "Noto Kufi Arabic ExtraBold": [0.536, 0.536], "Cairo ExtraBold": [0.5, 0.5], "Tajawal ExtraBold": [0.494, 0.494], "Aref Ruqaa Bold": [0.332, 0.332],
  "Lalezar Regular": [0.39, 0.39], "Reem Kufi Fun Bold": [0.406, 0.406], "Rakkas Regular": [0.344, 0.344], "Jomhuria Regular": [0.269, 0.269],
  "Lemonada Bold": [0.709, 0.709], "Marhey Bold": [0.475, 0.475], "Blaka Regular": [0.358, 0.358], "Katibeh Regular": [0.315, 0.315],
  "Badeen Display Regular": [0.469, 0.469], "Changa ExtraBold": [0.53, 0.53], "El Messiri Bold": [0.493, 0.597], "Mada Black": [0.463, 0.463],
  "Harmattan Bold": [0.355, 0.355], "Almarai Extrabold": [0.488, 0.488], "Readex Pro Bold": [0.519, 0.519],
  "Baloo Bhaijaan 2 ExtraBold": [0.473, 0.473], "IBM Plex Sans Arabic Bold": [0.415, 0.415], "Noto Sans Arabic Bold": [0.451, 0.451],
  "Alexandria ExtraBold": [0.576, 0.576], "Kufam ExtraBold": [0.575, 0.575], "Lateef Bold": [0.262, 0.262], "Mirza Bold": [0.359, 0.359],
  "Vibes Regular": [0.346, 0.346],
};

const MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const ARABIC = /[\u0600-\u06FF]/;
const RUSSIAN = /[А-Яа-яЁё]/;
/**
 * Widths of the Russian letters in shares of the average letter of a text, %: the mean of the 18 fonts of the «Текст»
 * plate, measured in Chromium on Kuliev's translation (2026-12-24). Large letters leave few words in a line, so the lines
 * are counted word by word with them: against the real widths the count is right for 93–98 % of the translations (the
 * plain «letters × average» missed a line in every third one at 84 px in capitals, and the translation lay on the ayah).
 */
const LETTERS: Readonly<Record<string, number>> = Object.fromEntries((
  "а103 б113 в106 г86 д118 е105 ё105 ж158 з96 и118 й118 к109 л115 м137 н118 о112 п116 р116 с101 т97 у104 ф147 х104 ц120 ч109 ш163 щ167 ъ119 ы150 ь104 э102 ю156 я109 "
  + "А111 Б104 В105 Г89 Д121 Е97 Ё97 Ж163 З98 И123 Й123 К111 Л118 М143 Н122 О123 П121 Р100 С111 Т99 У105 Ф138 Х108 Ц125 Ч112 Ш165 Щ170 Ъ120 Ы147 Ь102 Э110 Ю165 Я108 "
  + ".52 ,51 -76 :53 ;56 !57 ?99 (67 )67 —181"
).split(" ").map((x) => [x[0], Number(x.slice(1)) / 100]));
/**
 * The Arabic letters the same way: at the end of a joined word part, in its middle, alone, at its start (the mean of the
 * fonts of the plate, 220 ayahs). The lines of an ayah are right for 93–96 % (the plain average: 83–89 %).
 */
const FORMS: Readonly<Record<string, readonly number[]>> = Object.fromEntries((
  "بتث246,78,232,57 ن181,77,159,55 يئى189,80,192,57 جحخ176,160,166,152 دذ143,143,115,115 رز111,111,99,99 سش296,187,271,164 صض311,206,298,190 "
  + "طظ213,166,198,151 عغ146,116,149,122 ف261,112,241,90 ق188,112,180,90 ك226,154,182,129 ل177,73,155,53 م154,129,126,106 ه128,125,121,128 "
  + "ة128,128,102,102 وؤ125,125,117,117 اأإآٱ82,82,62,62 ء109,109,109,109 ـ50,50,50,50"
).split(" ").flatMap((g) => { const w = g.replace(/^\D+/, "").split(",").map((x) => Number(x) / 100); return [...g.replace(/[\d,]+$/, "")].map((c) => [c, w]); }));
/** Letters that never join the next one. */
const ENDS = new Set("اأإآٱدذرزوؤةء");
/** Letters of a text, vowel marks not counted. */
export const fitLen = (text: string): number => text.replace(MARKS, "").length;

/** A line of text as the count needs it: size, `em` (k × css), line height `k` per size unit, widths, stretch, spacing. */
export interface FitLine { px: number; em: number; k: number; adv?: readonly [number, number]; sx: number; sy?: number; sp: number; box?: boolean; upper?: boolean;
  /** How much wider than the letters the sign of the ayah's number is stretched (`signStretch`); 1 when they are the same. */
  num?: number }

/**
 * Height of `n` lines in heights of one: letters stretched upwards («Стандартный»: 150 %) stretch the pitch of the lines
 * too, only the first line keeps its extra height in the room over the letters.
 */
export const stackOf = (n: number, sy = 100): number => (n > 0 ? 1 + ((n - 1) * sy) / 100 : 0);

interface Words { ar: boolean; letters: number; space: number; words: { share: number; n: number; num: boolean }[] }
const seen = new Map<string, Words>();
/**
 * The words of a text in shares of the average letter. The size does not matter here, and one text is counted at many
 * sizes and on every card of the feed, so the words of the last texts are kept.
 */
function wordsOf(text: string, upper: boolean): Words {
  const key = `${upper ? 1 : 0}${text}`, had = seen.get(key);
  if (had) return had;
  const ar = ARABIC.test(text), list = (upper ? text.toUpperCase() : text).replace(MARKS, "").split(/\s+/).filter(Boolean), ru = !ar && RUSSIAN.test(text);
  // The signs of a line in capitals are as small as in small letters, while the average letter is larger.
  const sign = upper ? 0.82 : 1;
  const share = (c: string, i: number, w: string): number => {
    if (ru) return (LETTERS[c] ?? 1) * (RUSSIAN.test(c) ? 1 : sign);
    if (!ar || !FORMS[c]) return 1;
    const next = i + 1 < w.length && !ENDS.has(c) && w[i + 1] !== "ء", prev = i > 0 && !ENDS.has(w[i - 1]!) && c !== "ء";
    return FORMS[c][prev ? (next ? 1 : 0) : next ? 3 : 2]!;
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
export function realLines(text: string, l: FitLine, room: number): number {
  return rowsOf(text, l, room).n;
}
/** How wide the widest of those lines is, px. */
export const widestLine = (text: string, l: FitLine, room: number): number => rowsOf(text, l, room).w;
function rowsOf(text: string, l: FitLine, room: number): { n: number; w: number } {
  const t = wordsOf(text, !!l.upper), a = (l.adv ? l.adv[l.upper ? 1 : 0] * l.em : 0.5) * l.px * (l.sx / 100), sp = t.ar ? 0 : l.sp, space = t.space * a + sp;
  // The ayah's number is drawn as wide as its sign: it does not narrow or widen with the letters.
  const wide = (w: Words["words"][number]) => w.share * a * (w.num ? l.num ?? 1 : 1) + w.n * sp, more = t.words.reduce((s, w) => s + (w.num ? w.n * a * ((l.num ?? 1) - 1) : 0), 0);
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
 * A caption of one line (the surah's name, the reciter) is made large in the editor and must not leave the frame at a longer
 * name: the size it keeps, px, so that the line is not wider than 1000 px of 1080 (the rule «Строка 1000 px»). Every number
 * counts as three digits, so the size is the same at every ayah of the reel.
 */
export function captionSize(text: string, l: FitLine, W: number): number {
  const t = text.replace(/\d+/g, "000"), room = (W * 1000) / 1080, w = widestLine(t, l, Infinity), sp = widestLine(t, { ...l, px: 0 }, Infinity);
  return w <= room ? l.px : Math.max(16, Math.floor((l.px * Math.max(0, room - sp)) / (w - sp)));
}
/** The careful count with a reserve, by which a long text is made smaller; never fewer lines than the real count. */
export function roughLines(text: string, l: FitLine, room: number): number {
  return Math.max(realLines(text, l, room), Math.ceil((fitLen(text) * l.px * (ARABIC.test(text) ? 0.34 : 0.44) * (l.sx / 100)) / room));
}

export interface FitIn {
  H: number;
  /** The ayah and the translation; null = not on screen. */
  main: FitLine | null; tr: FitLine | null;
  /** Everything the two lines show over the reel. */
  mainTexts: readonly string[]; trTexts: readonly string[];
  mainRoom: number; trRoom: number;
  /** The block stands in the middle of the frame (its height is counted by the real widths too); a line between the two. */
  centered: boolean; between: boolean;
}
export interface FitOut { main: number; tr: number; mainLines: number; trLines: number; mainH: number; trH: number }

/**
 * Sizes at which both lines fit: made smaller together, first by the careful count (not below 45 %), then, for a block in
 * the middle, while its real height is over 90 % of the frame (large capitals of the translation, a very long ayah).
 */
export function fitTexts(o: FitIn): FitOut {
  const m0 = o.main?.px ?? 0, t0 = o.tr?.px ?? 0;
  let main = m0, tr = t0;
  const most = (texts: readonly string[], f: (t: string) => number) => texts.reduce((a, t) => Math.max(a, f(t)), 1);
  const at = () => {
    const mainLines = o.main ? Math.min(10, most(o.mainTexts, (t) => roughLines(t, { ...o.main!, px: main }, o.mainRoom))) : 1;
    const trLines = o.tr ? Math.min(14, most(o.trTexts, (t) => roughLines(t, { ...o.tr!, px: tr }, o.trRoom))) : 1;
    return {
      main, tr, mainLines, trLines,
      mainH: o.main ? Math.round(main * 1.65 * stackOf(mainLines, o.main.sy) + (o.main.box ? main * 0.4 : 0)) : 0,
      trH: o.tr ? Math.round(tr * 1.5 * stackOf(trLines, o.tr.sy) + (o.tr.box ? tr * 0.4 : 0)) : 0,
    };
  };
  let r = at(), k = 1;
  const shrink = (min: number) => { main = Math.round(m0 * k); tr = Math.max(min, Math.round(t0 * k)); r = at(); };
  while (r.mainH + r.trH > o.H * 0.86 && k > 0.451) { k = Math.round((k - 0.05) * 100) / 100; shrink(24); }
  if (o.centered) {
    const real = () => {
      const mh = o.main ? Math.round(main * o.main.k) * stackOf(most(o.mainTexts, (t) => realLines(t, { ...o.main!, px: main }, o.mainRoom)), o.main.sy) : 0;
      const th = o.tr ? Math.round(tr * o.tr.k) * stackOf(most(o.trTexts, (t) => realLines(t, { ...o.tr!, px: tr }, o.trRoom)), o.tr.sy) : 0;
      return mh + th + (mh && th ? tr * (o.between ? 1.1 : 0.45) : 0);
    };
    while (real() > o.H * 0.9 && k > 0.251) { k = Math.round((k - 0.05) * 100) / 100; shrink(16); }
  }
  return r;
}

export interface ApartIn {
  H: number;
  /** Bottoms of the two texts where the user put them, px from the top of the frame. */
  ar: number; tr: number;
  /** Their heights on this moment's text (0 = not on screen) and the height of one line of each. */
  arH: number; trH: number; arLine: number; trLine: number;
  /** The usual distance between the two, px, and the one the user put them at (`near` of the style), px. */
  usual: number; near?: number;
  pair?: "below" | "above";
  /** Side by side across the frame: they cannot run into each other. */
  beside?: boolean;
}
export interface ApartOut { ar: number; tr: number; up: boolean }
/**
 * The ayah and a translation at a place of its own (Mi 2026-12-26: «я тащу один, двигается другой… он внезапно прыгает
 * наверх… он не может подойти близко к арабскому»). Each stands exactly where it was put. Only when a longer text of the
 * reel would run into the other one does the translation step aside, away from the ayah, to the distance the user left
 * between them; the ayah moves only if the translation would leave the frame. A translation held by the magnet (`pair`)
 * follows the ayah. Counted for every moment on its own text; the card and the editor (textfit.js) count the same.
 */
export function placeApart(o: ApartIn): ApartOut {
  const lo = o.H * 0.02, hi = o.H * 0.98, keep = (b: number, h: number) => Math.min(hi, Math.max(lo + h, b));
  // One line of each says which one is higher: a long text grows upwards and would change the sides.
  const up = o.pair ? o.pair === "above" : o.tr - o.trLine / 2 < o.ar - o.arLine / 2, d = o.near ?? o.usual;
  if (!o.arH) return { ar: o.ar, tr: keep(o.pair ? (up ? o.ar - o.arLine - d : o.ar + d + o.trH) : o.tr, o.trH), up };
  let ar = keep(o.ar, o.arH), tr = keep(o.tr, o.trH);
  if (!o.trH) return { ar, tr, up };
  const gap = up ? ar - o.arH - tr : tr - o.trH - ar;
  // An older style does not say how close the two were put: they only never lie on each other.
  const need = o.pair ? d : o.near !== undefined ? Math.min(o.near, o.usual) : gap < 0 ? o.usual : gap;
  if (!o.pair && (gap >= need || o.beside)) return { ar, tr, up };
  tr = up ? ar - o.arH - need : ar + need + o.trH;
  if (up && tr - o.trH < lo) { tr = lo + o.trH; ar = Math.min(hi, tr + need + o.arH); }
  if (!up && tr > hi) { tr = hi; ar = Math.max(lo + o.arH, tr - o.trH - need); }
  return { ar, tr, up };
}
