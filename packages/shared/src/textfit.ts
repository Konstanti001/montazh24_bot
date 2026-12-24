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
/** Letters of a text, vowel marks not counted. */
export const fitLen = (text: string): number => text.replace(MARKS, "").length;

/** A line of text as the count needs it: size, `em` (k × css), line height `k` per size unit, widths, stretch, spacing. */
export interface FitLine { px: number; em: number; k: number; adv?: readonly [number, number]; sx: number; sy?: number; sp: number; box?: boolean; upper?: boolean }

/**
 * Height of `n` lines in heights of one: letters stretched upwards («Стандартный»: 150 %) stretch the pitch of the lines
 * too, only the first line keeps its extra height in the room over the letters.
 */
export const stackOf = (n: number, sy = 100): number => (n > 0 ? 1 + ((n - 1) * sy) / 100 : 0);

/** Lines the text takes in a room `room` px wide, by the measured letter widths. */
export function realLines(text: string, l: FitLine, room: number): number {
  const n = fitLen(text), w = (l.adv ? l.adv[l.upper ? 1 : 0] * l.em : 0.5) * l.px;
  return Math.max(1, Math.ceil((n * (w * (l.sx / 100) + (ARABIC.test(text) ? 0 : l.sp))) / room));
}
/** The careful count with a reserve, by which a long text is made smaller. */
export function roughLines(text: string, l: FitLine, room: number): number {
  return Math.max(1, Math.ceil((fitLen(text) * l.px * (ARABIC.test(text) ? 0.34 : 0.44) * (l.sx / 100)) / room));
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
