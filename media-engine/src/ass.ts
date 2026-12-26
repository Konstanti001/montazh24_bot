import { captionSize, placeApart, widestLine, labelLookOf, reciterLookOf, signLookOf, sourceLookOf, topicLookOf, SOURCE_LOOK, sourceHeight, sourcePlace, sourceRuleColor, AYAH_NUMBER_RE, MUSHAF_FONT_ID, mushafText, animMsOf, assAlign, lineBox, titleAnimOf, trAnimOf, type AnimSet, fontForWord, fontInfo, LABEL_ORNAMENTS, LABEL_SYMBOLS, ornamentColor, scriptOf, frameSize, NEUTRAL_FX, PERSPECTIVE_PX, titleLook, TOPIC_FADE_IN_MS, TOPIC_FADE_OUT_MS, TOPIC_GAP_EM, LABEL_HEAD_GAP_EM, type ReelLabel, TRANSLATION_PLACE_Y, type Brandbook, type TextAnim, type TextFx, type Word, stackZones, logoBaseY, logoDesignY, logoInStack, frameBars, FONT_ADV, fitTexts, roughLines, realLines, stackOf, type FitLine, type ZoneKey, type ZoneUnit } from "@montazher/shared";

/** #RRGGBB -> ASS &H00BBGGRR */
export function assColor(hex: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new Error(`bad color ${hex}`);
  return `&H00${m[3]}${m[2]}${m[1]}`.toUpperCase();
}

/** Seconds -> h:mm:ss.cc */
export function assTime(sec: number): string {
  const cs = Math.max(0, Math.round(sec * 100));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(c).padStart(2, "0")}`;
}

/** Strip everything that ASS would treat as markup. Text never reaches a shell. */
export function assText(s: string): string {
  return s.replace(/[\\{}]/g, "").replace(/[\r\n]+/g, " ").trim();
}

const SENTENCE_END = /[.!?…]$/;
/** The ayah fading out and the translation read alone fading in, in the same card (ms; NN/g: 200–300 ms for a change of content). */
export const SWAP_FADE_MS = 250;

/** Split words into on-screen groups: at most n words, break on long gaps and sentence ends. */
export function groupWords(words: Word[], n: number, maxGapSec = 0.6): Word[][] {
  const groups: Word[][] = [];
  let cur: Word[] = [];
  // Quran with the word highlight: the parts are already decided (`brk` starts each one).
  const marked = words.some((w) => w.brk);
  for (const w of words) {
    const prev = cur.at(-1);
    // Quran: a held part stays on screen with its group; an empty word (the translation shown alone, the tafsir) is a
    // group of its own, so the ayah's room is not kept for it.
    if (w.hold && cur.length) { cur.push(w); continue; }
    const empty = (x: Word | undefined) => !!x && !x.w && !x.hold;
    // A part shown again while the translation is read (`again`) is a group of its own, as the part was.
    if (cur.length > 0 && (empty(w) || empty(prev) || w.again)) {
      groups.push(cur);
      cur = [];
    } else if (marked ? cur.length > 0 && w.brk : cur.length >= n || (prev && (w.start - prev.end > maxGapSec || SENTENCE_END.test(prev.w)))) {
      groups.push(cur);
      cur = [];
    }
    cur.push(w);
  }
  if (cur.length) groups.push(cur);
  return groups;
}

/** Second subtitle line: a translated phrase with its time on the output video. */
export interface TranslationLine {
  start: number;
  end: number;
  text: string;
  /** Index of the phrase this line came from. */
  k?: number;
}

/** Arabic translation font when the style says "auto". libass shapes Arabic and sets right-to-left on its own. */
export const ARABIC_FONT = "Amiri Bold";

/** Arabic vowel marks and Quran signs: they sit over letters and take no width. */
/**
 * A sign of stopping stands in the text of the Quran as a word of its own («وَٱلْأَرْضَ ۖ وَلَا»). At the end of a line libass drops the space
 * together with the sign on it, so the sign is held to its word with a space that never breaks (2026-12-24).
 */
const holdStops = (line: string) => line.replace(/ (?=(?:\{[^}]*\})?[\u06D6-\u06DC\u06E9]+(?:[ {]|$))/g, "\u00A0");
const MARK_RE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;

const r1 = (n: number) => Math.round(n * 10) / 10;

/** One text layer (main line or translation) as the ASS engine needs it. */
interface Layer {
  font: string;
  /** Visual size; the ASS size is this times the font's factor. */
  sizePx: number;
  color: string;
  outlineColor: string;
  outlinePx: number;
  shadow: boolean;
  fx: TextFx;
  /** How the ayah number «۝N» is drawn (only the ayah line has one): the mushaf's ornament, our ring or the «узор». */
  numMark?: "mushaf" | "ring" | "rosette";
  /** The stretch of that sign, %: its own, see `signStretch`. */
  sign?: { x: number; y: number };
  /** What that sign has of its own (colour, outline, shadow, size), Mi 2026-12-26. */
  signLook?: ReturnType<typeof signLookOf>;
}

/**
 * libass looks at 3D text from 312.5 px away, the editor from PERSPECTIVE_PX: with the same angle the video would
 * be bent about twice as hard (and wide lines would fly out of the frame). A smaller angle with narrower letters
 * gives the editor's picture: exactly for one turn or one tilt, closely for both together.
 */
const CAMERA = 312.5 / PERSPECTIVE_PX;
export function cameraFx(fx: TextFx): TextFx {
  if (!fx.turn && !fx.tilt) return fx;
  const one = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return { deg: (Math.atan(CAMERA * Math.tan(a)) * 180) / Math.PI, k: Math.hypot(Math.cos(a), CAMERA * Math.sin(a)) };
  };
  const y = one(fx.turn), x = one(fx.tilt);
  return { ...fx, turn: y.deg, tilt: x.deg, scaleX: r1(fx.scaleX * y.k), scaleY: r1(fx.scaleY * x.k) };
}

/**
 * A vertical slant (`skewY`, ASS \fay) drawn as a turn plus a horizontal slant and a stretch: the same picture.
 * libass shears \fay glyph by glyph along the line in its own order, and in Arabic the letters of one word fell
 * apart (Mi 2026-12-12: «بِ» of «بِسْمِ» dropped a whole line, the digit left the ayah's medallion).
 * [[1, a], [k, 1]] = R(θ) · [[√(1+k²), c(a+k)], [0, c(1−ka)]] with tan θ = k, c = cos θ.
 */
export function shearFx(fx: TextFx): TextFx {
  if (!fx.skewY) return fx;
  const deg = (r: number) => (r * 180) / Math.PI;
  const a = -Math.tan((fx.slant * Math.PI) / 180), k = Math.tan((fx.skewY * Math.PI) / 180);
  const n = Math.hypot(1, k);
  return { ...fx, skewY: 0, slant: -deg(Math.atan((a + k) / (1 - k * a))), scaleX: r1(fx.scaleX * n), scaleY: r1((fx.scaleY * (1 - k * a)) / n),
    rotate: fx.rotate + deg(Math.atan(k)) };
}

/**
 * libass slants (\fax) around the top of the line box, the editor around the middle of the text, so a slanted
 * line stood ~2% of the frame aside (Mi: «у меня по центру, а здесь съезжает вправо»). The middle of the text is
 * about 0.53 of the font size under that top (from the fonts' ascent and descent), plus half a line per extra line.
 * Returns how far to move the line across (px, + = right) to put it back.
 */
export function slantShift(l: { font: string; sizePx: number; fx: TextFx }, lines = 1): number {
  if (!l.fx.slant) return 0;
  const f = fontSize(l.font, l.sizePx) * (l.fx.scaleY / 100);
  return Math.round(Math.tan((l.fx.slant * Math.PI) / 180) * f * (0.53 + (Math.max(1, lines) - 1) * 0.5));
}

/**
 * The ayah number's sign keeps its shape whatever the line looks like (Mi 2026-12-25: «все кружки… не сгибались под
 * текстом, если текст наклоняется, то кружки должны держать форму»): stretched evenly by the height of the letters, so it
 * stands level with them, and what a turn or a tilt in 3D would squeeze is given back. The page counts it the same way
 * (`signKeep` in app/ayahsign.js, for the card and the style editor).
 */
export function signStretch(fx: TextFx): { x: number; y: number } {
  const cos = (deg: number) => Math.cos((deg * Math.PI) / 180), cam = cameraFx({ ...fx, scaleX: 100, scaleY: 100 });
  const y = (fx.scaleY * cam.scaleY) / 100;
  return { x: Math.round((y * cos(cam.tilt)) / cos(cam.turn)), y: Math.round(y) };
}

/** ASS size for a font: sizes look alike whatever the font. */
function fontSize(font: string, sizePx: number): number {
  return Math.round(sizePx * fontInfo(font).k);
}

/** A layer as the count of its lines needs it (packages/shared/src/textfit.ts). */
function fitLine(l: Layer, upper: boolean): FitLine {
  const f = fontInfo(l.font);
  return { px: l.sizePx, em: f.k * f.css, k: f.k, adv: FONT_ADV[f.id], sx: l.fx.scaleX, sy: l.fx.scaleY, sp: l.fx.spacing, box: l.fx.box, upper, ...(l.sign ? { num: (l.sign.x / l.fx.scaleX) * (l.signLook?.k ?? 1) } : {}) };
}

/**
 * libass keeps the plate of a line (BorderStyle 4) level however the line is turned or slanted, and the card turns it with
 * the letters. So the plate of a turned caption is drawn as a shape of its own (`plate` in `buildAss`), and its style has none.
 */
const turnedPlate = (l: Layer): boolean => l.fx.box && !!(l.fx.rotate || l.fx.tilt || l.fx.turn || l.fx.slant);
const bare = (l: Layer): Layer => (turnedPlate(l) ? { ...l, outlinePx: 0, fx: { ...l.fx, box: false } } : l);
const platePad = (sizePx: number): number => Math.max(6, Math.round(sizePx * 0.22));

/** Style line of a layer: font, colours, outline or plate, plain shadow, spacing and width. */
function styleLine(name: string, l: Layer, align: number, marginV: number, active: string, ml = 80, mr = 80): string {
  const box = l.fx.box;
  const ownShadow = l.fx.shadowX !== 0 || l.fx.shadowY !== 0;
  const shadow = ownShadow ? 0 : l.shadow ? 3 : 0;
  if (box) {
    // A plate: BorderStyle 4 draws one box for the whole line in the back colour (3 would draw a box per
    // coloured word, and see-through boxes would overlap). The invisible outline is the padding.
    const alpha = Math.round((1 - l.fx.boxOpacity) * 255).toString(16).padStart(2, "0").toUpperCase();
    const back = assColor(l.fx.boxColor).replace(/^&H00/, `&H${alpha}`);
    const pad = platePad(l.sizePx);
    return `Style: ${name},${l.font},${fontSize(l.font, l.sizePx)},${assColor(l.color)},${active},&HFF000000,${back},0,0,0,0,${r1(l.fx.scaleX)},${r1(l.fx.scaleY)},${r1(l.fx.spacing)},0,4,${pad},0,${align},${ml},${mr},${marginV},-1`;
  }
  return `Style: ${name},${l.font},${fontSize(l.font, l.sizePx)},${assColor(l.color)},${active},${assColor(l.outlineColor)},&H80000000,0,0,0,0,${l.fx.scaleX},${l.fx.scaleY},${r1(l.fx.spacing)},0,1,${l.outlinePx},${shadow},${align},${ml},${mr},${marginV},-1`;
}

/**
 * Override tags of a layer, put at the start of a line and again after every reset:
 * shadow offset, soft shadow, slant, rotation and 3D tilt around the middle of the line.
 */
function fxTags(l: Layer, org: { x: number; y: number }): string {
  const fx = l.fx;
  let t = "";
  if (fx.shadowX !== 0 || fx.shadowY !== 0) t += `\\xshad${fx.shadowX}\\yshad${fx.shadowY}`;
  if (fx.shadowBlur > 0) {
    // Without an outline, \blur would blur the letters too: a see-through 1 px outline takes the blur instead.
    if (!fx.box && l.outlinePx === 0) t += "\\bord1\\3a&HFF&";
    t += `\\blur${r1(fx.shadowBlur)}`;
  }
  // libass slants a letter before it stretches it (\fscx, \fscy), the editor after: a lean of tan(slant) on screen
  // needs tan(slant) · scaleY / scaleX in \fax (Mi's tall «Высокий» leaned twice as much in the video as in the editor).
  if (fx.slant) t += `\\fax${((-Math.tan((fx.slant * Math.PI) / 180) * fx.scaleY) / fx.scaleX).toFixed(3)}`;
  if (fx.skewY) t += `\\fay${Math.tan((fx.skewY * Math.PI) / 180).toFixed(3)}`;
  if (fx.rotate || fx.tilt || fx.turn) t += `\\org(${Math.round(org.x)},${Math.round(org.y)})`;
  if (fx.rotate) t += `\\frz${r1(-fx.rotate)}`;
  if (fx.tilt) t += `\\frx${r1(fx.tilt)}`;
  if (fx.turn) t += `\\fry${r1(fx.turn)}`;
  return t;
}

/** Where a line stands in the life of its group of words: ms since the group came, and the fade-out window (ms from the line start). */
type AnimAt = { off: number; out?: [number, number] };

/** The part of the entrance that changes the size of the letters, from a stretch of `size`; nothing when it does not or is over. */
function growTags(s: { anim: TextAnim; animMs?: number }, size: { x: number; y: number }, at: AnimAt): string {
  const ms = animMsOf(s), off = Math.round(at.off);
  if (off >= ms) return "";
  const sc = (k: number) => `\\fscx${Math.round(size.x * k)}\\fscy${Math.round(size.y * k)}`;
  const T = (a: number, b: number, tags: string) => `\\t(${Math.round(a) - off},${Math.round(b) - off},${tags})`;
  if (s.anim === "zoom") return `${sc(0.6)}${T(0, ms, sc(1))}`;
  if (s.anim === "bounce") return `${sc(0.5)}${T(0, ms * 0.54, sc(1.15))}${T(ms * 0.54, ms, sc(1))}`;
  // «Шихаб» (a falling star, from the Style Builder reference): the text drops from the sky, lands, bounces, lands again.
  if (s.anim === "shihab") return `${sc(4)}${T(0, ms * 0.38, sc(0.95))}${T(ms * 0.38, ms * 0.64, sc(1.05))}${T(ms * 0.64, ms, sc(1))}`;
  // «Вдаль» (the Star Wars title): the text starts close to the viewer and flies away to its place, slowing down.
  if (s.anim === "away") return `${sc(1.9)}\\t(${-off},${Math.round(ms) - off},0.55,${sc(1)})`;
  if (s.anim === "cinema") return `${sc(1.12)}${T(0, ms, sc(1))}`;
  return "";
}

/**
 * Entrance and fade-out of a group of words, as tags for one of its lines. A group is several lines (one per
 * active word), so a long entrance goes on from line to line: the times are counted from the group's start and
 * may be negative here (libass carries the animation on). Repeated after every reset, so words after the active
 * one move with the rest. `glow`: the glow copy keeps its own blur.
 */
function animTags(s: { anim: TextAnim; animMs?: number }, l: Layer, at: AnimAt, glow = false): string {
  const ms = animMsOf(s), off = Math.round(at.off);
  const T = (a: number, b: number, tags: string) => `\\t(${Math.round(a) - off},${Math.round(b) - off},${tags})`;
  const blur = (from: number) => (glow ? "" : `\\blur${from}${T(0, ms, `\\blur${r1(l.fx.shadowBlur)}`)}`);
  let t = growTags(s, { x: l.fx.scaleX, y: l.fx.scaleY }, at), fadeIn = 0;
  if (off < ms) {
    if (s.anim === "fade") fadeIn = ms;
    if (s.anim === "blur") { t = blur(10); fadeIn = Math.round((ms * 6) / 11); }
    if (s.anim === "away") fadeIn = Math.round(ms * 0.2);
    if (s.anim === "cinema") { t += blur(4); fadeIn = Math.round(ms * 0.6); }
  }
  if (!fadeIn && !at.out) return t;
  if (!at.out && off === 0) return `${t}\\fad(${fadeIn},0)`;
  const far = 90000000; // "never" for the half that is not used
  const [o1, o2] = at.out ? at.out.map(Math.round) : [far, far];
  return `${t}\\fade(${fadeIn ? 255 : 0},0,${at.out ? 255 : 0},${-off},${fadeIn - off},${o1},${o2})`;
}

/** Tags of the glow copy drawn under the text: a wide soft outline, no letters, no shadow. */
function glowTags(l: Layer): string {
  if (!l.fx.glow || l.fx.box) return "";
  return `\\bord${r1(l.outlinePx + l.fx.glow * 1.6)}\\blur${r1(l.fx.glow * 2)}\\3c${assColor(l.outlineColor)}&\\1a&HFF&\\shad0\\xshad0\\yshad0`;
}

/**
 * Words of a line with markup: the active word coloured (and enlarged), and a word whose letters
 * the layer's font lacks (Arabic in Montserrat, Russian in Amiri Quran) drawn with a fallback font.
 */
/** Noto Naskh Arabic Bold's «۝» and digits with the digits made smaller (scripts/ayah-number-font.py), so three-digit
 * numbers sit inside the ring (Mi 2026-12-12). Same metrics as Noto, so its size is Noto's. */
const NUMBER_FONT = "Firdaws Ayah Number Bold", NUMBER_METRICS = "Noto Naskh Arabic Bold";
/**
 * The ayah number sign has a look of its own whatever the line has (Mi 2026-12-12: «на него не должны влиять обводка,
 * цвет шрифта, свечение … своя обводочка, видна и на белом, и на чёрном»): paper colour with a thin dark edge, sharp,
 * no shadow. The same colours in the editor (subsettings.js AYAH_MARK_PAPER / AYAH_MARK_INK).
 */
const AYAH_MARK_PAPER = "#F1E4C3", AYAH_MARK_INK = "#2A1F14";
/**
 * «Узор» (Mi 2026-12-16): the end-of-ayah ornament of Scheherazade New Bold with the number inside, a glyph per number
 * (scripts/ayah-rosette-font.py). Its metrics are Scheherazade's, so its size is that font's; ROSETTE_SIZE of the line's
 * size, as in the look «Ромб и линия» where Mi saw the sign (the line's own font drew it there at the line's size).
 */
const ROSETTE_FONT = "Firdaws Ayah Rosette Bold", ROSETTE_METRICS = "Scheherazade New Bold", ROSETTE_SIZE = 1;
/** The mushaf of Medina's font: digits typed after an ayah come out inside its own ornament (Mi 2026-12-13 default). */
const MUSHAF_FONT = "KFGQPC Uthmanic Script HAFS";
/**
 * Tags of the ayah number sign's own look; also in the glow copy, so the sign never glows. `own`: what the person gave the
 * sign in the style editor; its shadow is drawn once, not in the glow copy (`under`) too.
 */
function markLook(fs: number, tall: number, own: NonNullable<Layer["signLook"]> = {}, under = false): string {
  // The dark edge: 2.2% of the sign's size outside the paper (the editor's SVG stroke 52 of 1327 units, half outside).
  const usual = Math.max(1.5, fs * tall / 100 * 0.022), edge = own.ol && own.ol[0] >= 0 ? own.ol[0] : usual;
  const look = `\\c${assColor(own.color ?? AYAH_MARK_PAPER)}&\\3c${assColor(own.ol?.[1] ?? AYAH_MARK_INK)}&\\1a&H00&\\3a&H00&\\bord${r1(edge)}\\shad0\\blur0\\be0`;
  return look + (own.sh && !under ? shadowTags(own.sh, edge) : "");
}
/** A shadow of a caption's own: how far it falls and how soft it is (letters without an outline must not blur themselves). */
const shadowTags = (sh: readonly [number, number, number], outlinePx: number): string =>
  `\\xshad${sh[0]}\\yshad${sh[1]}${sh[2] > 0 ? `${outlinePx ? "" : "\\bord1\\3a&HFF&"}\\blur${r1(sh[2])}` : ""}`;
/** The same for the mushaf's sign and the ornament, which otherwise look like the letters of their line. */
function signTags(l: Layer, under: boolean): string {
  const own = l.signLook;
  if (!own || under) return "";
  const edge = own.ol && own.ol[0] >= 0 ? own.ol[0] : l.outlinePx;
  return (own.color ? `\\c${assColor(own.color)}&` : "")
    // (a line without an outline has a see-through one for its soft shadow: the sign's own must be seen)
    + (own.ol ? `\\bord${r1(edge)}\\3c${assColor(own.ol[1] ?? l.outlineColor)}&\\3a&H00&` : "")
    + (own.sh !== undefined ? `\\shad0\\xshad0\\yshad0\\blur0${own.sh ? shadowTags(own.sh, edge) : ""}` : "");
}
function markWords(words: string[], l: Layer, arabicFont: string, after: string, active?: { i: number; color: string; pop: boolean }, signGrow = ""): string {
  const own = fontInfo(l.font);
  // Amiri's thin strokes and stacked vowel marks turn into a smudge among bold Cyrillic letters on a phone:
  // inside Russian or English text Arabic words take the bolder Noto Naskh instead.
  const arFont = !own.scripts.includes("ar") && /^Amiri/.test(arabicFont) ? "Noto Naskh Arabic Bold" : arabicFont;
  // The glow copy under the text (its letters are see-through); the sign's size and colours of its own (Mi 2026-12-26).
  const under = after.includes("\\1a&HFF&"), signK = l.signLook?.k ?? 1, signOwn = signTags(l, under);
  // Neighbouring words with the same markup share one run: «(رضي الله عنهم)» keeps its right-to-left order.
  const runs: { open: string; text: string; solo: boolean; sign?: boolean }[] = [];
  // Ayahs the reciter joined are one line with a number inside it too («… ۝٣ …», Mi 2026-12-16): each piece up to a
  // number is a word of its own here, so every number gets the sign's own look, not only the last one.
  const pieces = words.flatMap((w, i) => w.split(/(?<=\u06DD[\u0660-\u0669]+)\s+/).filter(Boolean).map((p) => [p, i] as const));
  pieces.forEach(([w0, i]) => {
    // A carved ornament of a decorated label («Нумерация», Mi 2026-12-24): a sign of our ornament font at the label's own
    // em (the font's em is its libass size), without the letters' spacing, in gold on a light label.
    if (LABEL_ORNAMENTS.re.test(w0)) {
      runs.push({ open: `\\fn${LABEL_ORNAMENTS.font}\\fs${Math.round(fontSize(l.font, l.sizePx) * own.css)}\\fsp0\\c${assColor(ornamentColor(l.color))}&`, text: w0, solo: true });
      return;
    }
    // The ayah's number «۝٤»: only Noto Naskh draws the round mark with the digits inside (Amiri puts them beside it).
    const num = AYAH_NUMBER_RE.exec(w0);
    const w1 = num ? w0.slice(0, num.index) : w0;
    const f = fontForWord(w1, l.font, arFont);
    // The mushaf's font draws two Tanzil signs as dotted circles: the same word in the signs it has.
    const w = f.id === MUSHAF_FONT_ID ? mushafText(w1) : w1;
    // An Arabic word inside Russian or English text (a Quran word in a tafsir, ﷺ after a name) is drawn a bit
    // larger: Arabic letters with vowel marks look smaller than bold Cyrillic at the same size.
    const inline = LABEL_SYMBOLS.re.test(w) ? LABEL_SYMBOLS.scale : f.scripts.includes("ar") && !own.scripts.includes("ar") ? 1.15 : 1;
    let open = f.id === own.id ? "" : `\\fn${f.id}\\fs${fontSize(f.id, l.sizePx * inline)}`;
    // Arabic letters are joined: the editor (a browser) puts no letter spacing inside an Arabic word, libass would
    // put it after every letter and vowel mark, and the ayah grew wider and broke onto two lines (Mi 2026-12-12).
    if (l.fx.spacing !== 0 && scriptOf(w) === "ar") open += "\\fsp0";
    const solo = !!active && i === active.i;
    // An Arabic line is long and close to the frame's width: a word that grew would push the line onto two lines and
    // back again from word to word (Mi 2026-12-13). The read Arabic word glows softly in its colour instead of growing.
    const grow = scriptOf(w) === "ar"
      ? `\\3c${active?.color}&\\3a&H90&\\bord${r1(Math.max(2, l.sizePx * 0.05))}\\blur${r1(Math.max(3, l.sizePx * 0.09))}`
      : `\\fscx${Math.round(l.fx.scaleX * 1.12)}\\fscy${Math.round(l.fx.scaleY * 1.12)}`;
    if (solo) open += `\\c${active!.color}&${active!.pop ? grow : ""}`;
    const last = runs.at(-1);
    if (w) {
      if (last && !solo && !last.solo && last.open === open) last.text += ` ${w}`;
      else runs.push({ open, text: w, solo });
    }
    // Every sign stays round (Mi 2026-12-12 and 2026-12-25): scaled evenly by the line's height stretch, so it stands level
    // with the stretched letters, and without the slant; it grows with them when they come in (`signGrow`). The editor and
    // the card undo the same on it (`signKeep`).
    const even = l.sign ?? signStretch(l.fx), level = `\\fsp0${signGrow || `\\fscx${even.x}\\fscy${even.y}`}\\fax0`;
    const nfs = fontSize(NUMBER_METRICS, l.sizePx * 0.85 * signK);
    // «Узор» (Mi 2026-12-16): Scheherazade New's ornament with the number inside, one ready glyph of our font (its rule
    // turns «۝» and the digits into it), in the line's colours like the mushaf's sign, round and level as below.
    const at = runs.length;
    if (num && l.numMark === "rosette") runs.push({ open: `\\fn${ROSETTE_FONT}\\fs${fontSize(ROSETTE_METRICS, l.sizePx * ROSETTE_SIZE * signK)}${level}${signOwn}`, text: num[1]!, solo: true });
    // A mushaf font that frames the digits itself (KFGQPC Uthmanic HAFS) draws the number in its own ornament, in the line's
    // colours and at its size, unless the ring was chosen (the editor and the page show the ring then too). Until 2026-12-25
    // it was a part of the line and was squeezed and slanted with it; a line with no stretch and no slant needs no tags.
    else if (num && own.ownMark && l.numMark !== "ring") {
      const plain = signK === 1 && !signOwn && !l.fx.slant && !l.fx.spacing && even.x === Math.round(l.fx.scaleX) && even.y === Math.round(l.fx.scaleY);
      runs.push(plain ? { open: "", text: num[1]!.slice(1), solo: false } : { open: `${signK === 1 ? "" : `\\fs${fontSize(l.font, l.sizePx * signK)}`}${level}${signOwn}`, text: num[1]!.slice(1), solo: true });
    }
    // The mushaf's sign in any other ayah font: the digits alone in its font, in the line's colours, round as above.
    else if (num && l.numMark === "mushaf") runs.push({ open: `\\fn${MUSHAF_FONT}\\fs${fontSize(MUSHAF_FONT, l.sizePx * 0.9 * signK)}${level}${signOwn}`, text: num[1]!.slice(1), solo: true });
    else if (num) runs.push({ open: `\\fn${NUMBER_FONT}\\fs${nfs}${level}${markLook(nfs, even.y, l.signLook, under)}`, text: num[1]!, solo: true });
    if (runs.length > at) runs[at]!.sign = true;
  });
  // libass moves slanted letters aside (`slantShift`), and the level sign stays: the space before it grows by as much and
  // the space after it gets smaller, so the sign keeps its distance to its word instead of running into it.
  const aside = l.fx.slant ? (slantShift(l) * 100) / l.fx.scaleX : 0, base = l.fx.spacing;
  const space = (r: (typeof runs)[number], prev?: (typeof runs)[number]) => {
    const by = (r.sign ? aside : 0) - (prev?.sign ? aside : 0);
    return !prev ? "" : by ? `{\\fsp${r1(base + by)}} {\\fsp${r1(base)}}` : " ";
  };
  return holdStops(runs.map((r, i) => space(r, runs[i - 1]) + (r.open ? `{${r.open}}${r.text}{\\r${after}}` : r.text)).join(""));
}

/**
 * What the reel's layout says back to the caller: where the logo's middle went (share of the frame's height) when it
 * stands in the column of captions of a Quran card look (see the zone pass in `buildAss`).
 */
export interface AssLayout {
  logoY?: number;
}

/**
 * `opts.logo`: the height of the logo picture in the frame (px), when the logo is drawn over the reel; a Quran card look
 * puts a logo at its standard middle place into the column of captions, and `opts.out.logoY` then says where it goes.
 */
export function buildAss(words: Word[], b: Brandbook, translationIn?: { to: string; lines: TranslationLine[] }, opts: { fit?: boolean; labels?: ReelLabel[]; logo?: { h: number }; qr?: { w: number; h?: number; layout?: string; x?: number; y?: number; bottom?: boolean; free?: boolean; from?: number; to?: number | null }; out?: AssLayout } = {}): string {
  const s = b.subtitles;
  /**
   * A look of the Quran single screen (Mi 2026-12-18; the server sets `zones`, empty when nothing was moved): its
   * captions are laid out like the card on the page (zone pass below) and the text block may be moved up or down.
   */
  const Z = s.zones;
  // Layers switched off in the style editor are not drawn (and leave no room for themselves).
  const translation = translationIn && s.translation.on ? translationIn : undefined;
  const mainOn = s.enabled && s.mainOn;
  const { w: W, h: H } = frameSize(b);
  /** The look's black bars: the window's own top and bottom in a tall frame (Mi 2026-12-21), or the cinema bars. */
  const fb = frameBars(s.deco, W, H);
  let marginV = Math.round((1 - s.positionY) * H);
  // Across the frame: the text is centred between the side margins, so uneven margins move its middle.
  const { cx, ml, mr } = lineBox(s.positionX, s.lineW, W);
  const active = assColor(s.activeWordColor);
  let main: Layer = { font: s.font, sizePx: s.sizePx, color: s.color, outlineColor: s.outlineColor, outlinePx: s.outlinePx, shadow: s.shadow, fx: shearFx(cameraFx(s.fx)), numMark: s.numMark, sign: signStretch(s.fx), signLook: signLookOf(s.sign) };
  const t = s.translation;
  const toAr = translation?.to === "ar";
  let tr: Layer = {
    font: t.font !== "auto" ? t.font : toAr ? (fontInfo(s.arabicFont).scripts.includes("ar") ? s.arabicFont : ARABIC_FONT) : s.font,
    sizePx: t.sizePx || Math.max(32, Math.round(s.sizePx * (toAr ? 0.8 : 0.7))),
    color: t.color,
    outlineColor: t.outlineColor || s.outlineColor,
    outlinePx: t.outlinePx >= 0 ? t.outlinePx : Math.max(2, Math.round(s.outlinePx * 0.7)),
    shadow: t.shadow ?? s.shadow,
    fx: shearFx(cameraFx(t.fx)),
  };
  // The title and the label take the look of one of the layers (in a Quran reel made from a non-Arabic style: the second).
  const head_ = s.headLook === "translation" ? tr : main;
  // The title is a layer of its own: what the style leaves to "auto" follows that layer.
  const headRaw = s.headLook === "translation" ? { uppercase: t.uppercase, fx: t.fx } : { uppercase: s.uppercase, fx: s.fx };
  const tt = titleLook(s.title, { ...head_, ...headRaw });
  const title: Layer = { font: tt.font, sizePx: tt.sizePx, color: tt.color, outlineColor: tt.outlineColor, outlinePx: tt.outlinePx, shadow: s.title.shadow ?? s.shadow, fx: shearFx(cameraFx(tt.fx)) };
  let titleMv = Math.round((1 - s.title.positionY) * H);
  const { cx: titleCx, ml: titleMl, mr: titleMr } = lineBox(s.title.positionX, s.title.lineW, W);
  let titleOrg = { x: titleCx, y: H - titleMv - title.sizePx * 0.5 };
  const titleText = (text: string) => (tt.uppercase ? text.toUpperCase() : text).split(/\s+/);
  // «Тема» (Mi 2026-12-17): the title's look. Alone it stands in the title's place at its size; with the title on
  // screen, a smaller line right under the title's last line (the title grows upwards from its baseline, so under it
  // there is always room it does not take). Numbers: `topicSizePx` and its note in @montazher/shared. A theme moved
  // apart from the title on the single screen (`Z.topic`) is no subheading any more and keeps its own size (Mi 2026-12-20).
  const headOn = s.title.on && (opts.labels ?? []).some((l) => l.big && assText(l.text));
  /** A caption's look as a layer of the engine. */
  const layerOf = (c: ReturnType<typeof topicLookOf>): Layer => ({ font: c.font, sizePx: c.sizePx, color: c.color, outlineColor: c.outlineColor, outlinePx: c.outlinePx, shadow: c.shadow, fx: shearFx(cameraFx(c.fx)) });
  // Since 2026-12-26 it may have a look of its own (`s.topic`); what it does not say is the title's.
  const tp = topicLookOf(s.topic, { ...tt, shadow: title.shadow }, headOn && !Z?.topic);
  const topicPx = tp.sizePx, topic: Layer = layerOf(tp);
  const topicText = (text: string) => (tp.uppercase ? text.toUpperCase() : text).split(/\s+/);
  const topicGap = Math.round(topicPx * TOPIC_GAP_EM);
  const topicAlign = headOn ? assAlign(s.title.align) + 6 : assAlign(s.title.align);
  let topicMv = headOn ? H - titleMv + topicGap : titleMv;
  let topicOrg = headOn ? { x: titleCx, y: H - titleMv + topicGap + topicPx * 0.5 } : titleOrg;
  // The surah and ayah name: small, straight; the style may give it its own font, size, colour and spaced letters.
  const ls = s.label;
  const labelFrom = { ...head_, fx: headRaw.fx }, lk = labelLookOf(ls, labelFrom), label: Layer = layerOf(lk);
  // The card draws the name straight even when the ayah is stretched («Стандартный»: 125 × 150 %), so the reel does too; a
  // frame laid out the old way (no zones) keeps the ayah's stretch.
  if (!ls.fx && !Z) { const f = cameraFx(headRaw.fx); label.fx = { ...label.fx, scaleX: f.scaleX, scaleY: f.scaleY }; }
  const labelUpper = lk.uppercase;
  // The reciter's name: its own small layer, a soft light of its own colour or the main line's thin outline.
  const rs = s.reciter;
  const reciter: Layer = layerOf(reciterLookOf(rs, s));
  /**
   * On a card of the Quran these two are one line whatever their size (`captionSize`, as on the page). Near the width of the
   * frame libass is told so, or it would break the line at the margins.
   */
  const oneRow = (l: Layer, upper: boolean, kind?: "reciter"): string => {
    const texts = Z ? (opts.labels ?? []).filter((x) => !x.big && x.kind === kind).map((x) => assText(x.text)).filter(Boolean) : [];
    if (!texts.length) return "";
    l.sizePx = Math.min(...texts.map((x) => captionSize(x, fitLine(l, upper), W)));
    return texts.some((x) => widestLine(x, fitLine(l, upper), Infinity) > (W - 160) * 0.85) ? "\\q2" : "";
  };
  const labelRow = oneRow(label, labelUpper), recRow = oneRow(reciter, rs.uppercase, "reciter");
  /** «Источник»: its colours and scale. */
  const srcLook = sourceLookOf(s.source);
  // Where the translation goes: under the main line (the main line moves up to make room), over it,
  // or at a place of its own in the frame.
  const place = t.place;
  // Its own height in the frame, when it has one.
  const ownY = place === "free" ? t.positionY : place === "below" || place === "above" ? null : TRANSLATION_PLACE_Y[place];
  /**
   * A Quran reel with the translation at a place of its own: the two are laid out moment by moment, each where it was put
   * (`placeApart`, Mi 2026-12-26). Before that the room was measured by the longest text of the reel, and a translation
   * put near the ayah jumped to its side and moved the ayah. Put there by hand (`near`, `pair`), the ayah keeps its place
   * with the translation switched off too.
   */
  const byHand = place === "free" && (t.near !== undefined || !!t.pair);
  const apart = !!(opts.fit && ownY !== null && (translation || byHand));
  // A long translation (or a long Arabic part of an ayah) wraps onto more lines: the other line moves further
  // away, so the two never overlap. Rough width: half the font size per letter, vowel marks not counted.
  const avail = Math.max(200, W - ml - mr - 40);
  // A free translation has its own middle across the frame, so its own room for a line.
  const ownBox = lineBox(t.positionX, t.lineW, W);
  const ownAvail = Math.max(200, 2 * ownBox.half - 40);
  const trAvail = () => (place === "free" ? ownAvail : avail);
  // Long text is measured closer to the real width (measured on Ayat al-Kursi: Arabic letters are narrow), with a small reserve.
  const linesOf = (text: string, l: Layer, room = avail, upper = s.uppercase) => (opts.fit ? roughLines(text, fitLine(l, upper), room)
    : Math.max(1, Math.ceil((text.replace(MARK_RE, "").length * l.sizePx * 0.5 * (l.fx.scaleX / 100)) / room)));
  /** The text a group of words shows (a held part's empty word adds nothing). */
  const groupText = (g: Word[]) => g.map((w) => w.w).filter(Boolean).join(" ");
  const groups0 = groupWords(words, s.wordsOnScreen).map(groupText).filter(Boolean);
  // Arabic with vowel marks needs taller lines.
  const mainLead = opts.fit ? 1.65 : 1.3;
  let trLines = 1, mainLines = 1, trH = 0, mainH = 0;
  const measure = () => {
    trLines = translation ? Math.min(opts.fit ? 14 : 6, Math.max(1, ...translation.lines.map((x) => linesOf(x.text, tr, trAvail(), !!t.uppercase)))) : 1;
    mainLines = (translation || opts.fit) && mainOn ? Math.min(opts.fit ? 10 : 4, Math.max(1, ...groups0.map((g) => linesOf(g, main)))) : 1;
    trH = Math.round(tr.sizePx * 1.5 * stackOf(trLines, opts.fit ? tr.fx.scaleY : 100) + (tr.fx.box ? tr.sizePx * 0.4 : 0));
    mainH = Math.round(main.sizePx * mainLead * stackOf(mainLines, opts.fit ? main.fx.scaleY : 100) + (main.fx.box ? main.sizePx * 0.4 : 0));
  };
  measure();
  /**
   * How much further from the ayah than usual the translation was moved with a finger (`gap`, Mi 2026-12-24: «не могу
   * передвинуть перевод»), px: only right under or over it, and never so far that the two leave the frame.
   */
  const pushed = (room: number) => (translation && mainOn && (place === "below" || place === "above") ? Math.max(0, Math.min(Math.round((t.gap ?? 0) * H), Math.round(H * 0.94 - room))) : 0);
  if (opts.fit) {
    // Both lines must fit into the frame: made smaller together (`fitTexts`, the same count as on the card), then the
    // block is kept inside.
    const total = () => (mainOn ? mainH : 0) + (translation ? trH : 0);
    const f = fitTexts({
      H, main: mainOn ? fitLine(main, s.uppercase) : null, tr: translation ? fitLine(tr, !!t.uppercase) : null,
      mainTexts: groups0, trTexts: translation?.lines.map((x) => x.text) ?? [], mainRoom: avail, trRoom: trAvail(),
      centered: !!s.deco?.center && !byHand && (!translation || place === "below" || (place === "above" && t.gap !== undefined)), between: s.deco?.line === "between",
    });
    main = { ...main, sizePx: mainOn ? f.main : main.sizePx };
    tr = { ...tr, sizePx: translation ? f.tr : tr.sizePx };
    measure();
    if (!apart) marginV = Math.round(Math.max(H * 0.05, Math.min(marginV, H * 0.94 - total() - pushed(total()))));
  }
  /**
   * The block in the very middle of the frame (Quran looks, Mi 2026-12-13: «если 9/16, то 16 на 2 разделить и всё
   * центрировать»). Each moment is measured on its own text with the letter widths measured on the fonts, and the
   * ayah, the translation, the label, the line and the card all take their places from it.
   */
  // The translation over the ayah: in the middle too once it was moved there on the card (`gap` is set); an older style
  // of the user's own keeps its place.
  const centered = !!s.deco?.center && !(opts.fit && byHand) && (!translation || place === "below" || (place === "above" && t.gap !== undefined));
  /** The extra room between the ayah and a translation tied to it, when the block is laid from its bottom up. */
  const trPush = centered ? 0 : pushed((mainOn ? mainH : 0) + trH);
  /**
   * The text moved up or down with a finger on the card (Quran single screen, `blockDy`: share of the frame's height,
   * + = down): the ayah, the translation tied to it and everything that follows them (the label at the block, the card,
   * the line) move together, and the block stays inside the frame. A translation at a place of its own stays there, as it
   * does on the card (Mi 2026-12-24: «я не могу передвинуть, например, перевод»).
   */
  const blockDy = Z ? Math.round((s.blockDy ?? 0) * H) : 0;
  if (blockDy && !centered && !apart) {
    const tied = translation && (place === "below" || place === "above") ? trH + trPush : 0;
    const room = (mainOn ? mainH : 0) + tied;
    marginV = Math.round(Math.max(H * 0.02, Math.min(marginV - blockDy, H * 0.98 - room)));
  }
  const subMarginV = translation && place === "below" ? marginV + trH + trPush : marginV;
  const trMarginV = place === "below" ? marginV : place === "above" ? marginV + (mainOn ? mainH : 0) + trPush
    : Math.max(0, Math.round((1 - (place === "free" ? t.positionY : TRANSLATION_PLACE_Y[place])) * H));
  // A free translation is a layer of its own: its middle across the frame is its own too.
  const trCx = place === "free" ? ownBox.cx : cx;
  const trMl = place === "free" ? ownBox.ml : ml, trMr = place === "free" ? ownBox.mr : mr;

  /** The two texts take their places from the text of each moment (`geomAt`), not from the longest one. */
  const byMoment = centered || apart;
  /** Side by side across the frame: such texts do not get in each other's way. */
  const beside = apart && (trMl >= W - mr || trMr >= W - ml);

  /** Where the label of [start, end) goes: ASS alignment, MarginV and the middle of its line (for its \\org). */
  const timedGroups = groupWords(words, s.wordsOnScreen);
  const visLines = (text: string, l: Layer, room: number, upper: boolean) => realLines(text, fitLine(l, upper), room);
  /** libass gives every line of a layer the height of its font size. */
  const lineH = (l: Layer) => fontSize(l.font, l.sizePx);
  const tall = (l: Layer) => lineH(l) * ((l.fx.scaleY || 100) / 100);
  /** Where the zone pass put the captions (px); null = where the style puts them. */
  let labelTop: number | null = null, headBottom: number | null = null, topicTop: number | null = null, recBottom: number | null = null;
  /** «Источник» (Mi 2026-12-22): the footnote stands at its own place, or where the zone pass put it. */
  const srcCap = (opts.labels ?? []).find((l) => l.kind === "source" && l.rows?.length), srcAt = sourcePlace(s.deco, W, H, srcLook.k);
  let srcBottom = srcAt.bottom;
  let labelPlace = ls.place, fixedLineY = s.deco.positionY * H;
  /**
   * Quran single screen (Mi 2026-12-18: «все слои регулируются: тему, номер аята, чтеца, заголовок, логотип можно
   * перенести вверх или вниз»): the captions stand in two zones, over the ayah and under it, each at its own place or
   * where the person put it, and never on each other. The same pass as the card on the page (`stackZones` in
   * packages/shared/src/zones.ts; the page measures its lines, the reel takes the font sizes), the same captions as
   * there: «lb» the surah and ayah label, «ln» the line at its own height, «hd» the title with its theme hanging under
   * it (or the theme alone in the title's place), «tp» the theme moved apart, «logo», «rec» the reciter's name.
   */
  if (Z) {
    const all = opts.labels ?? [];
    const zOf = (y: number): "top" | "bottom" => (y < 0.5 ? "top" : "bottom");
    const labTexts = all.filter((l) => !l.big && !l.kind).map((l) => assText(l.text)).filter(Boolean);
    const headTexts = s.title.on ? all.filter((l) => l.big).map((l) => assText(l.text)).filter(Boolean) : [];
    const topicTexts = all.filter((l) => l.kind === "topic").map((l) => assText(l.text)).filter(Boolean);
    const room = Math.max(200, W - titleMl - titleMr);
    const rows = (texts: string[], l: Layer) => Math.max(1, ...texts.map((x) => visLines(x, l, room, l === topic ? tp.uppercase : !!tt.uppercase)));
    /** A moved caption keeps its top edge in the upper zone and its bottom edge in the lower one; without a height it
     *  joins the column from the ayah's side (the 10 % here only tell the pass the side, as on the card). */
    const spot = (k: ZoneKey, natural: "top" | "bottom", top: number, h: number) => {
      const a = Z[k];
      if (!a || a.z === "ayah") return { z: natural, moved: false, inner: false, top };
      if (a.y === null) return { z: a.z, moved: true, inner: true, top: a.z === "top" ? 0.1 * H : 0.9 * H - h };
      return { z: a.z, moved: true, inner: false, top: a.z === "top" ? a.y * H : a.y * H - h };
    };
    const units: (ZoneUnit & { put: (dy: number) => void })[] = [];
    // A QR code in a top corner (not on a window's edge) stays put; captions that would run into it go under it. Put at
    // the bottom («Настройки → QR-код»), it stays put there and the captions of the bottom go over it. Moved by hand to any
    // place (`free`, Mi 2026-12-24), it left the window's edge and is such a unit too, in the half of the frame it stands in.
    const qz = opts.qr;
    const qrOnEdge = !!(qz && !qz.free && fb.window && fb.top > 0);
    if (qz?.h && qz.y !== undefined && !qrOnEdge) units.push({ id: "qr", z: qz.bottom ? "bottom" : "top", fixed: true, top: qz.y, bottom: qz.y + qz.h, h: qz.h, put: () => {} });
    const d = s.deco;
    // The card's line is 0.3 % of the frame's width thick; the reel draws its own, about as thick, at the same height.
    const lineTh = Math.max(1, 0.003 * W);
    const hasHead = headTexts.length > 0 || topicTexts.length > 0;
    // «Подпись внизу»: the gold line over the theme at the bottom goes wherever the theme goes.
    const lineWithHead = d.line === "fixed" && s.title.positionY >= 0.5 && d.positionY < s.title.positionY && hasHead;
    const lz = labTexts.length ? (Z.label ? Z.label.z : ls.place === "top" ? zOf(ls.positionY) : "ayah") : null;
    if (lz === "ayah" && ls.place === "top") labelPlace = "below";
    if (lz && lz !== "ayah") {
      const h = tall(label), p = spot("label", lz, ls.positionY * H, h);
      units.push({ id: "lb", ...p, bottom: p.top + h, h, put: (dy) => { labelTop = p.top + dy; } });
    }
    if (d.line === "fixed" && !lineWithHead) {
      const y = d.positionY * H;
      units.push({ id: "ln", z: zOf(d.positionY), top: y, bottom: y + lineTh, h: lineTh, put: (dy) => { fixedLineY = y + dy; } });
    }
    const sepTopic = headTexts.length > 0 && topicTexts.length > 0 && !!Z.topic;
    const topicH = tall(topic) * rows(topicTexts, topic);
    if (hasHead) {
      const own = headTexts.length ? title : topic;
      const headH = tall(own) * rows(headTexts.length ? headTexts : topicTexts, own);
      const hang = headTexts.length > 0 && topicTexts.length > 0 && !sepTopic;
      const p = spot(headTexts.length ? "head" : "topic", zOf(s.title.positionY), s.title.positionY * H - headH, headH);
      const lineOff = lineWithHead ? (s.title.positionY - d.positionY) * H : 0;
      units.push({ id: "hd", ...p, top: Math.min(p.top, p.top + headH - lineOff), bottom: p.top + headH + (hang ? topicGap + topicH : 0), h: headH,
        put: (dy) => { headBottom = p.top + headH + dy; if (lineWithHead) fixedLineY = headBottom - lineOff; } });
    }
    if (sepTopic) {
      const p = spot("topic", zOf(s.title.positionY), 0, topicH);
      units.push({ id: "tp", ...p, bottom: p.top + topicH, h: topicH, put: (dy) => { topicTop = p.top + dy; } });
    }
    const lg = b.overlay.logo;
    if (opts.logo && opts.logo.h > 0 && lg.enabled && logoInStack(lg)) {
      const h = opts.logo.h, base = logoBaseY(lg, H, h);
      // A QR code on the window's top edge stands in the logo's middle place: the logo goes under it.
      const edge = opts.qr?.h && qrOnEdge ? fb.top + opts.qr.h / 2 / H : fb.top;
      const y = logoDesignY(base, ls.place === "top" && labTexts.length ? ls.positionY : null, edge);
      const p = spot("logo", zOf(base), y * H - h / 2, h);
      units.push({ id: "logo", ...p, bottom: p.top + h, h, put: (dy) => { if (opts.out) opts.out.logoY = Math.round(((p.top + dy + h / 2) / H) * 10000) / 10000; } });
    }
    if (all.some((l) => l.kind === "reciter" && assText(l.text))) {
      const h = tall(reciter), p = spot("rec", zOf(rs.positionY), rs.positionY * H - h, h);
      units.push({ id: "rec", ...p, bottom: p.top + h, h, put: (dy) => { recBottom = p.top + h + dy; } });
    }
    if (srcCap) {
      const h = sourceHeight({ rows: srcCap.rows! }, srcLook.k), p = spot("src", "bottom", srcAt.bottom - h, h);
      units.push({ id: "src", ...p, bottom: p.top + h, h, put: (dy) => { srcBottom = Math.round(p.top + h + dy); } });
    }
    stackZones(units, H, 0).forEach((dy, i) => units[i]!.put(dy));
    if (headBottom !== null) {
      if (headOn) {
        titleMv = Math.round(H - headBottom);
        titleOrg = { x: titleCx, y: headBottom - title.sizePx * 0.5 };
        if (!sepTopic) {
          topicMv = Math.round(headBottom + topicGap);
          topicOrg = { x: titleCx, y: headBottom + topicGap + topicPx * 0.5 };
        }
      } else {
        topicMv = Math.round(H - headBottom);
        topicOrg = { x: titleCx, y: headBottom - topicPx * 0.5 };
      }
    }
    if (topicTop !== null) {
      topicMv = Math.round(topicTop);
      topicOrg = { x: titleCx, y: topicTop + topicPx * 0.5 };
    }
  }
  /**
   * The title and «Тема» never run into the surah and ayah label standing at its own height (Mi 2026-12-17: «тема на
   * заголовок налезла… тему вниз поставить»). The looks keep them apart in 9:16; a lower frame (4:5, 1:1, 16:9) has
   * less height for the same letters, and then the title with its theme moves right under the label.
   * (A look of the single screen has the zone pass above instead.)
   */
  const headShift = Z ? 0 : (() => {
    const all = opts.labels ?? [];
    if (ls.place !== "top" || !all.some((l) => !l.big && !l.kind && assText(l.text))) return 0;
    const room = Math.max(200, W - titleMl - titleMr);
    const heads = s.title.on ? [...all.filter((l) => l.big).map((l) => l.text), b.overlay.titleCard.text].map(assText).filter(Boolean) : [];
    const topics = all.filter((l) => l.kind === "topic").map((l) => assText(l.text)).filter(Boolean);
    if (!heads.length && !topics.length) return 0;
    const linesOf_ = (texts: string[], l: Layer) => Math.max(0, ...texts.map((x) => visLines(x, l, room, l === topic ? tp.uppercase : !!tt.uppercase)));
    const base = H - titleMv;
    const headH = tall(title) * linesOf_(heads, title);
    const topicH = tall(topic) * linesOf_(topics, topic);
    // The head block: the title over its baseline and the theme right under it, or the theme alone in the title's place.
    const top = headOn ? base - headH : base - topicH;
    const bottom = headOn ? base + (topicH ? topicGap + topicH : 0) : base;
    const labTop = ls.positionY * H, labBottom = labTop + tall(label), gap = Math.round(label.sizePx * LABEL_HEAD_GAP_EM);
    if (bottom <= labTop - gap || top >= labBottom + gap) return 0;
    return Math.round(labBottom + gap - top);
  })();
  if (headShift) {
    titleMv -= headShift;
    titleOrg = { ...titleOrg, y: titleOrg.y + headShift };
    topicMv = headOn ? topicMv + headShift : titleMv;
    topicOrg = headOn ? { ...topicOrg, y: topicOrg.y + headShift } : titleOrg;
  }
  const geomAt = (a: number, b: number): { main: [number, number] | null; tr: [number, number] | null; subMV: number; trMV: number; oneMain: boolean; oneTr: boolean } => {
    const t0 = (a + b) / 2;
    const g = mainOn ? timedGroups.find((x, i) => x[0]!.start <= t0 && t0 < Math.min(x.at(-1)!.end + 0.25, timedGroups[i + 1]?.[0]?.start ?? Infinity)) : undefined;
    const tl = translation?.lines.find((x) => x.start <= t0 && t0 < x.end + 0.3);
    // The translation read alone (an empty first line): no room for the ayah, the translation alone in the middle.
    const gt = g ? groupText(g) : "";
    const mL = gt ? visLines(gt, main, W - ml - mr, s.uppercase) : 0;
    const tL = tl ? visLines(tl.text, tr, W - trMl - trMr, !!t.uppercase) : 0;
    const mh = lineH(main) * stackOf(mL, main.fx.scaleY), th = lineH(tr) * stackOf(tL, tr.fx.scaleY);
    const usual = tr.sizePx * (s.deco.line === "between" ? 1.1 : 0.45), gap0 = mh && th ? usual : 0;
    if (apart) {
      const at = placeApart({ H, ar: s.positionY * H + blockDy, tr: ownY! * H, arH: mh, trH: th, arLine: lineH(main), trLine: lineH(tr), usual,
        ...(place === "free" && t.near !== undefined ? { near: t.near * H } : {}), ...(place === "free" && t.pair ? { pair: t.pair } : {}), beside });
      return {
        main: mh ? [at.ar - mh, at.ar] : null, tr: th ? [at.tr - th, at.tr] : null,
        subMV: Math.round(H - at.ar), trMV: Math.round(H - at.tr), oneMain: mL === 1, oneTr: tL === 1,
      };
    }
    const gap = gap0 ? gap0 + pushed(mh + gap0 + th) : 0;
    // Moved with a finger on the card (`blockDy`), the block keeps its moment-by-moment centring and stays inside the frame.
    // In a window between bars of its own the block stands in the window's middle (`centerY`), else in the frame's.
    // Without a window the block keeps inside the frame at a middle of its own too (a look saved under a new name).
    const all = mh + gap + th, mid0 = fb.centerY * H - all / 2;
    const mid = fb.window ? mid0 : Math.max(H * 0.02, Math.min(mid0, H * 0.98 - all));
    const top = blockDy ? Math.max(Math.min(mid, H * 0.02), Math.min(mid + blockDy, Math.max(mid, H * 0.98 - mh - gap - th))) : mid;
    // Under each other: the ayah and its translation, or the translation moved over the ayah.
    const mainTop = place === "above" && th ? top + th + gap : top, trTop = place === "above" ? top : top + mh + gap;
    return {
      main: mh ? [mainTop, mainTop + mh] : null, tr: th ? [trTop, trTop + th] : null,
      subMV: Math.round(H - mainTop - mh), trMV: Math.round(H - trTop - th), oneMain: mL === 1, oneTr: tL === 1,
    };
  };
  /** The moments the text on screen changes. */
  const cutTimes = () => {
    const cuts = new Set<number>();
    for (const g of timedGroups) { cuts.add(g[0]!.start); cuts.add(g.at(-1)!.end + 0.25); }
    for (const x of translation?.lines ?? []) { cuts.add(x.start); cuts.add(x.end + 0.3); }
    return [...cuts].sort((a, b) => a - b);
  };
  /** The ayah's and the translation's boxes (top and bottom, px) while [start, end) is on screen; null = not shown. */
  const blockAt = (start: number, end: number, loose = false): { main: [number, number] | null; tr: [number, number] | null } => {
    if (byMoment && !loose) return geomAt(start, end);
    if (byMoment) {
      // A label over a whole ayah: the farthest edges of every moment it covers.
      const times = cutTimes().filter((x) => x > start && x < end);
      const gs = [start, ...times, end].slice(0, -1).map((x, i, arr) => geomAt(x, i + 1 < arr.length ? arr[i + 1]! : end)).filter((x) => x.main || x.tr);
      if (gs.length) {
        const tops = gs.flatMap((x) => [x.main?.[0], x.tr?.[0]]).filter((x): x is number => x !== undefined);
        const bottoms = gs.flatMap((x) => [x.main?.[1], x.tr?.[1]]).filter((x): x is number => x !== undefined);
        return { main: [Math.min(...tops), Math.max(...bottoms)], tr: null };
      }
    }
    const during = (a: number, b: number) => a < end && b > start;
    const mg = timedGroups.filter((g) => during(g[0]!.start, g.at(-1)!.end) && groupText(g));
    const tl = translation ? translation.lines.filter((x) => during(x.start, x.end)) : [];
    const mainL = Math.max(1, ...mg.map((g) => linesOf(groupText(g), main)));
    const trL = Math.max(1, ...tl.map((x) => linesOf(x.text, tr, trAvail(), !!t.uppercase)));
    const mainBottom = H - subMarginV, trBottom = H - trMarginV;
    return {
      main: mainOn && (loose || mg.length) ? [mainBottom - main.sizePx * mainLead * stackOf(Math.min(mainL, mainLines), opts.fit ? main.fx.scaleY : 100), mainBottom] : null,
      tr: translation && (loose || tl.length) ? [trBottom - tr.sizePx * 1.5 * stackOf(Math.min(trL, trLines), opts.fit ? tr.fx.scaleY : 100), trBottom] : null,
    };
  };
  const labelAt = (start: number, end: number): { an: number; mv: number; y: number } => {
    const gap = Math.round(label.sizePx * 0.7);
    // In the column of captions of a single screen look: where the zone pass put it.
    if (labelTop !== null) return { an: 8, mv: Math.round(labelTop), y: labelTop + label.sizePx * 0.5 };
    if (labelPlace === "top") return { an: 8, mv: Math.round(ls.positionY * H), y: ls.positionY * H + label.sizePx * 0.5 };
    const bk = blockAt(start, end, true);
    const boxes = [bk.main, bk.tr].filter((x): x is [number, number] => !!x);
    const tops = boxes.map((x) => x[0]), bottoms = boxes.map((x) => x[1]);
    if (!tops.length) return { an: 8, mv: Math.round(ls.positionY * H), y: ls.positionY * H + label.sizePx * 0.5 };
    if (labelPlace === "above") {
      const bottom = Math.max(label.sizePx * 1.3, Math.min(...tops) - gap * 0.4);
      return { an: 2, mv: Math.round(H - bottom), y: bottom - label.sizePx * 0.5 };
    }
    const top = Math.min(H - label.sizePx * 1.5, Math.max(...bottoms) + gap);
    return { an: 8, mv: Math.round(top), y: top + label.sizePx * 0.5 };
  };
  /** The frame's decoration (Quran looks): black bars, a card behind the text, a thin line with a diamond. */
  function decoLines(out: string[]): void {
    const d = s.deco;
    const ends = [...words.map((w) => w.end), ...(translation?.lines.map((x) => x.end) ?? []), ...(opts.labels ?? []).map((l) => l.end)];
    const reelEnd = Math.max(0, ...ends) + 0.3;
    if (reelEnd <= 0.3) return;
    const shape = (start: number, end: number, layer: number, look: string, path: string) =>
      out.push(`Dialogue: ${layer},${assTime(start)},${assTime(end)},Deco,,0,0,0,,{\\an7\\pos(0,0)${look}\\p1}${path}{\\p0}`);
    const fill = (hex: string, opacity: number) => `\\c${assColor(hex)}&\\1a&H${Math.round((1 - opacity) * 255).toString(16).padStart(2, "0").toUpperCase()}&\\bord0\\shad0`;
    const rect = (x1: number, y1: number, x2: number, y2: number) => `m ${Math.round(x1)} ${Math.round(y1)} l ${Math.round(x2)} ${Math.round(y1)} ${Math.round(x2)} ${Math.round(y2)} ${Math.round(x1)} ${Math.round(y2)}`;
    // Cinema bars: over the picture for the whole reel, under all the text (the label and the name sit on them).
    if (fb.top > 0 || fb.bottom > 0) {
      const tb = Math.round(fb.top * H), bb = Math.round(fb.bottom * H);
      shape(0, reelEnd, 0, fill("#000000", 1), [tb ? rect(0, 0, W, tb) : "", bb ? rect(0, H - bb, W, H) : ""].filter(Boolean).join(" "));
      // The window's edge (Mi 2026-12-21): a soft fade of the black into the picture, 150 px in 50 steps of 3 px
      // (2 % of opacity each: no bands), or a thin gold thread fading out at the frame's sides, cut around the QR code
      // that stands in the middle of the top edge.
      if (fb.window && fb.edge === "soft") {
        const n = 50, step = Math.round(H * 0.0016 * 0.9) || 3;
        for (let i = 0; i < n; i++) {
          const op = 1 - (i + 0.5) / n;
          if (tb) shape(0, reelEnd, 0, fill("#000000", op), rect(0, tb + i * step, W, tb + (i + 1) * step));
          if (bb) shape(0, reelEnd, 0, fill("#000000", op), rect(0, H - bb - (i + 1) * step, W, H - bb - i * step));
        }
      }
      if (fb.window && fb.edge === "gold") {
        const th = Math.max(2, Math.round(H * 0.0016));
        const thread = (y: number, cut: number, mid: number, t0: number, t1: number) => {
          if (t1 <= t0) return;
          const runs: [number, number][] = cut ? [[0, mid - cut], [mid + cut, W]] : [[0, W]];
          const ramp = W * 0.1;
          for (const [a, b] of runs) {
            if (b <= a) continue;
            // Bright in the middle, fading to nothing over the outer tenth of the frame (four steps).
            const mid1 = Math.max(a, ramp), mid2 = Math.min(b, W - ramp);
            if (mid2 > mid1) shape(t0, t1, 0, fill(d.color, 1), rect(mid1, y - th / 2, mid2, y + th / 2));
            for (let k = 0; k < 4; k++) {
              const op = (k + 0.5) / 4, x1 = (k * ramp) / 4, x2 = ((k + 1) * ramp) / 4;
              if (x2 > a && x1 < b) shape(t0, t1, 0, fill(d.color, op), rect(Math.max(a, x1), y - th / 2, Math.min(b, x2), y + th / 2));
              if (W - x1 > a && W - x2 < b) shape(t0, t1, 0, fill(d.color, op), rect(Math.max(a, W - x2), y - th / 2, Math.min(b, W - x1), y + th / 2));
            }
          }
        };
        // The thread breaks around the QR code only while the code is on screen (all the reel, its start or its end),
        // wherever across the frame it was moved.
        const q = opts.qr && opts.qr.w > 0 && !opts.qr.free ? opts.qr : null;
        if (tb && q) {
          const from = Math.max(0, q.from ?? 0), to = Math.min(reelEnd, q.to ?? reelEnd);
          const cut = q.w / 2 + Math.round(W * 0.022), mid = q.x ?? cx;
          thread(tb, 0, cx, 0, from);
          thread(tb, cut, mid, from, to);
          thread(tb, 0, cx, to, reelEnd);
        } else if (tb) thread(tb, 0, cx, 0, reelEnd);
        if (bb) thread(H - bb, 0, cx, 0, reelEnd);
      }
    }
    // A window open at the bottom: the picture darkens under the player's captions (72 % at the bottom edge, a soft curve).
    if (fb.shade > 0) {
      const y0 = Math.round(H * (1 - fb.shade)), n = 60, step = (H - y0) / n;
      for (let i = 0; i < n; i++) shape(0, reelEnd, 0, fill("#000000", 0.72 * Math.pow((i + 0.5) / n, 1.3)), rect(0, y0 + i * step, W, y0 + (i + 1) * step));
    }
    // A line, brighter in the middle and fading to the ends, with a small diamond on it.
    const line = (start: number, end: number, y: number, fade: string) => {
      const half = (d.width * W) / 2, th = Math.max(2, Math.round(H * 0.0016));
      const steps = [[0, 0.35, 1], [0.35, 0.6, 0.75], [0.6, 0.8, 0.45], [0.8, 1, 0.2]] as const;
      for (const [a, b, op] of steps) {
        shape(start, end, 3, fade + fill(d.color, op), `${rect(cx + a * half, y - th / 2, cx + b * half, y + th / 2)} ${rect(cx - b * half, y - th / 2, cx - a * half, y + th / 2)}`);
      }
      if (d.diamond) {
        const r = Math.round(H * 0.0085);
        shape(start, end, 3, fade + fill(d.color, 1), `m ${Math.round(cx)} ${Math.round(y - r)} l ${Math.round(cx + r)} ${Math.round(y)} ${Math.round(cx)} ${Math.round(y + r)} ${Math.round(cx - r)} ${Math.round(y)}`);
      }
    };
    if (d.line === "fixed") line(0, reelEnd, fixedLineY, "\\fad(400,0)");
    if (d.plate === 0 && (d.line === "none" || d.line === "fixed")) return;
    // The text changes over time: the card and the line follow what is on screen, piece by piece.
    const times = cutTimes();
    type Piece = { start: number; end: number; key: string; top: number; bottom: number; lineY: number | null; ar?: boolean; solo?: boolean };
    const pieces: Piece[] = [];
    for (let i = 0; i + 1 < times.length; i++) {
      const a = times[i]!, b = times[i + 1]!;
      if (b - a < 0.05) continue;
      const bk = blockAt(a, b);
      const boxes = [bk.main, bk.tr].filter((x): x is [number, number] => !!x);
      if (!boxes.length) continue;
      const top = Math.min(...boxes.map((x) => x[0])), bottom = Math.max(...boxes.map((x) => x[1]));
      let lineY: number | null = null;
      if (byMoment && d.line === "between" && bk.main && bk.tr) {
        // Texts put closer than the line needs (`near`) stand without it: it would cross the letters.
        const [a1, b1] = bk.main[0] <= bk.tr[0] ? [bk.main[1], bk.tr[0]] : [bk.tr[1], bk.main[0]];
        if (b1 - a1 >= tr.sizePx * 0.3) lineY = (a1 + b1) / 2;
      }
      else if (d.line === "between" && bk.main && bk.tr) {
        // Between the letters as they stand: the translation is laid from its bottom up, and the room left for
        // it is measured with a reserve, so its real top is found with a closer width (Manrope ≈ 0.36 em a letter).
        const shown = (translation?.lines ?? []).filter((x) => x.start < b && x.end > a);
        const real = Math.max(1, ...shown.map((x) => Math.ceil((x.text.length * tr.sizePx * 0.36 * (tr.fx.scaleX / 100)) / trAvail())));
        const trTop = bk.tr[1] - tr.sizePx * 1.25 * Math.min(real, trLines);
        const mainLow = bk.main[1] - main.sizePx * 0.18;
        lineY = bk.main[0] <= bk.tr[0] ? (mainLow + trTop) / 2 : (bk.tr[1] + bk.main[0] + main.sizePx * 0.25) / 2;
      }
      if (d.line === "under") lineY = bottom + tr.sizePx * 0.6;
      const key = `${Math.round(top)}:${Math.round(bottom)}:${lineY === null ? "" : Math.round(lineY)}`;
      const last = pieces.at(-1);
      if (last && last.key === key && Math.abs(last.end - a) < 0.01) last.end = b;
      else pieces.push({ start: a, end: b, key, top, bottom, lineY, ar: !!bk.main, solo: !bk.main && !!bk.tr });
    }
    // The ayah and then its translation read alone (Mi 2026-12-17: «плашку не рисовать вторую … в этой же плашке
    // подменить арабский текст на русский»): one card over both, as big as the bigger of the two, so only the text changes.
    for (let i = 0; i + 1 < pieces.length; i++) {
      const p = pieces[i]!, q = pieces[i + 1]!;
      if (!p.ar || !q.solo || q.start - p.end > 1 || p.lineY !== null || q.lineY !== null) continue;
      let k = i + 1;
      while (pieces[k + 1]?.solo && pieces[k + 1]!.start - pieces[k]!.end < 0.05) k++;
      const run = pieces.slice(i, k + 1);
      const top = Math.min(...run.map((x) => x.top)), bottom = Math.max(...run.map((x) => x.bottom));
      pieces.splice(i, k - i + 1, { ...p, end: pieces[k]!.end, top, bottom, key: `${Math.round(top)}:${Math.round(bottom)}:`, ar: false, solo: false });
    }
    pieces.forEach((p, i) => {
      const fade = `\\fad(${i && Math.abs(pieces[i - 1]!.end - p.start) < 0.01 ? 0 : 250},${pieces[i + 1] && Math.abs(pieces[i + 1]!.start - p.end) < 0.01 ? 0 : 200})`;
      if (d.plate > 0) {
        // A smoky glass card with a thin light edge and round corners, a little wider than the text room.
        const pad = Math.round(main.sizePx * 0.32), x1 = Math.max(W * 0.04, ml - pad * 0.5), x2 = Math.min(W * 0.96, W - mr + pad * 0.5);
        // Centred text sits in the font's own line boxes (room above and below the letters): an even padding keeps it in the middle.
        const y1 = p.top - (centered ? pad * 0.55 : pad), y2 = p.bottom + (centered ? pad * 0.55 : pad * 0.6), r = Math.round(Math.min(48, (y2 - y1) / 2));
        const k = Math.round(r * 0.45);
        const path = `m ${Math.round(x1 + r)} ${Math.round(y1)} l ${Math.round(x2 - r)} ${Math.round(y1)} b ${Math.round(x2 - k)} ${Math.round(y1)} ${Math.round(x2)} ${Math.round(y1 + k)} ${Math.round(x2)} ${Math.round(y1 + r)} `
          + `l ${Math.round(x2)} ${Math.round(y2 - r)} b ${Math.round(x2)} ${Math.round(y2 - k)} ${Math.round(x2 - k)} ${Math.round(y2)} ${Math.round(x2 - r)} ${Math.round(y2)} `
          + `l ${Math.round(x1 + r)} ${Math.round(y2)} b ${Math.round(x1 + k)} ${Math.round(y2)} ${Math.round(x1)} ${Math.round(y2 - k)} ${Math.round(x1)} ${Math.round(y2 - r)} `
          + `l ${Math.round(x1)} ${Math.round(y1 + r)} b ${Math.round(x1)} ${Math.round(y1 + k)} ${Math.round(x1 + k)} ${Math.round(y1)} ${Math.round(x1 + r)} ${Math.round(y1)}`;
        shape(p.start, p.end, 0, `${fade}${fill(d.plateColor, d.plate / 100)}\\bord2\\3c&HFFFFFF&\\3a&HA0&\\blur0.8`, path);
      }
      if (p.lineY !== null) line(p.start, p.end, p.lineY, fade);
    });
  }
  const subShift = slantShift(main, mainLines), trShift = slantShift(tr, trLines), titleShift = slantShift(title), topicShift = slantShift(topic), labelShift = slantShift(label), recShift = slantShift(reciter);
  const head = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${W}`,
    `PlayResY: ${H}`,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    // Encoding -1 = libass picks the text direction itself. With a fixed encoding, a colour tag on the
    // active word splits an Arabic line into runs that libass lays out in the wrong order.
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    styleLine("Sub", main, assAlign(s.align), subMarginV, active, Math.max(0, ml + subShift), Math.max(0, mr - subShift)),
    styleLine("Tr", tr, assAlign(t.align), trMarginV, active, Math.max(0, trMl + trShift), Math.max(0, trMr - trShift)),
    styleLine("Title", title, assAlign(s.title.align), titleMv, active, Math.max(0, titleMl + titleShift), Math.max(0, titleMr - titleShift)),
    styleLine("Topic", bare(topic), topicAlign, topicMv, active, Math.max(0, titleMl + topicShift), Math.max(0, titleMr - topicShift)),
    styleLine("Label", bare(label), 8, Math.round(ls.positionY * H), active, 80 + labelShift, 80 - labelShift),
    styleLine("Reciter", bare(reciter), 2, Math.round(H - (recBottom ?? rs.positionY * H)), active, 80 + recShift, 80 - recShift),
    `Style: Source,${SOURCE_LOOK.text},${r1(SOURCE_LOOK.em * SOURCE_LOOK.lh)},&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,-1`,
    // Shapes (lines, bars, the card): drawn with \\p1 at their own place, no outline or shadow of their own.
    "Style: Deco,Arial,20,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,-1",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];

  const lines: string[] = [];
  decoLines(lines);
  const animMs = animMsOf(s);
  // every layer has its own entrance: the main text, the translation, the title
  const trAnim = trAnimOf(s), titleAnim = titleAnimOf(s.title);
  /**
   * The fade-out window of a line (ms from its start), when the group it belongs to fades out and the line reaches
   * that time. The fade-out never eats the entrance: a short group fades for what is left after it.
   */
  const outAt = (a: AnimSet, groupStart: number, groupEnd: number, start: number, end: number): [number, number] | undefined => {
    const outMs = Math.min(a.animOutMs ?? 0, Math.max(0, (groupEnd - groupStart) * 1000 - animMsOf(a)));
    if (outMs < 40) return undefined;
    const from = groupEnd * 1000 - outMs;
    return end * 1000 > from ? [from - start * 1000, (groupEnd - start) * 1000] : undefined;
  };
  /**
   * Side margins of an ayah's line that ends with its number, when the letters are slanted: the space before the sign has
   * grown by the shift (`markWords`), and a line in the middle has already moved by half of it.
   */
  const signSide = (shown: string[]): string => {
    if (!subShift || mainLines > 1 || (s.align ?? "center") !== "center" || !AYAH_NUMBER_RE.test(shown.at(-1) ?? "")) return "0,0";
    const by = subShift - Math.round(subShift / 2);
    return `${Math.max(1, ml + by)},${Math.max(1, mr - by)}`;
  };
  /**
   * The ayah number's sign made larger than usual (`signLook.k`) has a deeper descent than the letters, and libass would lift
   * the line by the difference; the card keeps the line where it is, so the reel lowers it by as much, px.
   */
  const signDrop = (() => {
    const k = main.signLook?.k ?? 1;
    if (k <= 1) return 0;
    const low = (id: string, sizePx: number) => { const f = fontInfo(id); return (f.wd ?? 0) * sizePx * f.k * f.css; };
    const [font, base] = main.numMark === "rosette" ? [ROSETTE_METRICS, ROSETTE_SIZE] : main.numMark === "ring" ? [NUMBER_METRICS, 0.85] : fontInfo(main.font).ownMark ? [main.font, 1] : [MUSHAF_FONT, 0.9];
    return Math.max(0, Math.round((low(font, main.sizePx * base * k) - low(main.font, main.sizePx)) * ((main.sign?.y ?? 100) / 100)));
  })();
  /** A line on layer 1, with its glow copy on layer 0 when the layer glows. */
  const push = (start: number, end: number, style: string, l: Layer, text: (after: string, signGrow: string) => string, extra = "", at?: AnimAt, a: AnimSet = s, side = "0,0", low = 0) => {
    const glow = glowTags(l);
    const gm = byMoment ? geomAt(start, end) : null;
    const mv = (gm ? (style === "Sub" ? gm.subMV : gm.trMV) : 0) || (low ? subMarginV : 0), at0 = mv && Math.max(1, mv - low);
    // A line measured as one line stays one line (libass would otherwise break a line that is a little longer than
    // measured, and the block would no longer be where the card, the line and the label are). A window look with the
    // translation on the black («Квадрат и титры») is measured the same way, though its block is not centred.
    const g1 = gm ?? (fb.window && opts.fit ? geomAt(start, end) : null);
    if (g1 && (style === "Sub" ? g1.oneMain : g1.oneTr)) extra = `\\q2${extra}`;
    const org = style === "Sub" ? { x: cx, y: H - (mv || subMarginV) - l.sizePx * 0.5 } : { x: trCx, y: H - (mv || trMarginV) - l.sizePx * 0.5 };
    const base0 = fxTags(l, org);
    const fx = base0 + (at ? animTags(a, l, at) : "");
    const gfx = base0 + (at ? animTags(a, l, at, true) : ""), signGrow = l.sign && at ? growTags(a, l.sign, at) : "";
    // Each line kind has its own layers: libass moves lines that overlap on one layer out of each other's way,
    // and a glow copy would push the translation off its place.
    const base = style === "Tr" ? 2 : 0;
    if (glow) lines.push(`Dialogue: ${base},${assTime(start)},${assTime(end)},${style},,${side},${at0},,{${extra}${gfx}${glow}}${text(gfx + glow, signGrow)}`);
    lines.push(`Dialogue: ${base + (glow ? 1 : 0)},${assTime(start)},${assTime(end)},${style},,${side},${at0},,${extra || fx ? `{${extra}${fx}}` : ""}${text(fx, signGrow)}`);
  };

  /** How many lines a caption takes in its room and how high one of them is, px. */
  const capRows = (l: Layer, text: string, upper: boolean, room: number) => ({ n: realLines(text, fitLine(l, upper), room), h: fontSize(l.font, l.sizePx) * (l.fx.scaleY / 100) });
  /**
   * The plate of a turned caption: a rectangle around its lines, turned about the same point. `y` is the top of its lines
   * (`an` 8) or their bottom (`an` 2), `x` their middle, or their side with `al`.
   */
  const plate = (o: { l: Layer; text: string; upper: boolean; room: number; start: number; end: number; layer: number; fade: string; org: { x: number; y: number }; x: number; al?: string; an: number; y: number }) => {
    const { l } = o;
    if (!turnedPlate(l)) return;
    const { n, h } = capRows(l, o.text, o.upper, o.room), pad = platePad(l.sizePx), tw = widestLine(o.text, fitLine(l, o.upper), o.room);
    const w = Math.round(tw + 2 * pad), hh = Math.round(n * h + 2 * pad), lean = Math.round(Math.tan((l.fx.slant * Math.PI) / 180) * hh), d = Math.max(0, lean), u = Math.max(0, -lean);
    const cx = o.al === "left" ? o.x + tw / 2 : o.al === "right" ? o.x - tw / 2 : o.x, cy = o.an === 8 ? o.y + (n * h) / 2 : o.y - (n * h) / 2;
    const turn = fxTags({ ...l, fx: { ...NEUTRAL_FX, rotate: l.fx.rotate, tilt: l.fx.tilt, turn: l.fx.turn } }, o.org);
    const a = Math.round((1 - l.fx.boxOpacity) * 255).toString(16).padStart(2, "0").toUpperCase();
    lines.push(`Dialogue: ${o.layer},${assTime(o.start)},${assTime(o.end)},Deco,,0,0,0,,{${o.fade}\\an5\\pos(${Math.round(cx)},${Math.round(cy)})${turn}\\c${assColor(l.fx.boxColor).replace("&H00", "&H")}&\\1a&H${a}&\\p1}m ${d} 0 l ${w + d} 0 ${w + u} ${hh} ${u} ${hh}{\\p0}`);
  };

  /** The title's own entrance tags, for the text and for its glow copy; without one it keeps the usual soft fade. */
  const titleFade = (usual: string) => (titleAnim ? "" : usual);
  const titleIn = (start: number, end: number): [string, string] => {
    if (!titleAnim) return ["", ""];
    const at = { off: 0, out: outAt(titleAnim, start, end, start, end) };
    return [animTags(titleAnim, title, at), animTags(titleAnim, title, at, true)];
  };
  const title_ = assText(b.overlay.titleCard.text);
  if (title_ && s.title.on) {
    const tw = titleText(title_);
    const tl: Layer = title;
    const glow = glowTags(tl);
    const fx = fxTags(tl, titleOrg);
    const dur = b.overlay.titleCard.durationSec;
    const [a, ag] = titleIn(0, dur), f0 = titleFade("\\fad(150,200)");
    if (glow) lines.push(`Dialogue: 4,${assTime(0)},${assTime(dur)},Title,,0,0,0,,{${f0}${fx}${ag}${glow}}${markWords(tw, tl, s.arabicFont, fx + ag + glow)}`);
    lines.push(`Dialogue: ${glow ? 5 : 1},${assTime(0)},${assTime(dur)},Title,,0,0,0,,{${f0}${fx}${a}}${markWords(tw, tl, s.arabicFont, fx + a)}`);
  }

  for (const l of opts.labels ?? []) {
    const text = assText(l.text);
    if (!text || l.end <= l.start) continue;
    // A big one is the reel's title (Quran «Заголовок»): the title layer, held over the whole reel.
    if (l.big) {
      if (!s.title.on) continue;
      const fx = fxTags(title, titleOrg), glow = glowTags(title);
      const [a, ag] = titleIn(l.start, l.end), f0 = titleFade("\\fad(150,0)");
      if (glow) lines.push(`Dialogue: 6,${assTime(l.start)},${assTime(l.end)},Title,,0,0,0,,{${f0}${fx}${ag}${glow}}${markWords(titleText(text), title, s.arabicFont, fx + ag + glow)}`);
      lines.push(`Dialogue: ${glow ? 7 : 6},${assTime(l.start)},${assTime(l.end)},Title,,0,0,0,,{${f0}${fx}${a}}${markWords(titleText(text), title, s.arabicFont, fx + a)}`);
    }
    else if (l.kind === "topic") {
      // One theme after another: the old one fades out, the new one fades in («Fade through»); the first comes in
      // with the reel, the last stays to the end.
      const first = l.start <= 0.05, last = !(opts.labels ?? []).some((o) => o.kind === "topic" && o.start >= l.end - 0.01 && o !== l);
      const f0 = `\\fad(${first ? 150 : TOPIC_FADE_IN_MS},${last ? 0 : TOPIC_FADE_OUT_MS})`;
      // Its lines are turned about the middle of them all, as on the card: with two lines it is half a line further.
      const words_ = topicText(text), room = W - titleMl - titleMr, up = tp.uppercase, more = capRows(topic, text, up, room), an = topicAlign > 6 ? 8 : 2;
      const org = { ...topicOrg, y: topicOrg.y + ((an === 8 ? 1 : -1) * (more.n - 1) * more.h) / 2 };
      const fx = fxTags(bare(topic), org), glow = glowTags(topic);
      plate({ l: topic, text, upper: up, room, start: l.start, end: l.end, layer: 11, fade: f0, org, an, y: an === 8 ? topicMv : H - topicMv, x: s.title.align === "left" ? titleMl : s.title.align === "right" ? W - titleMr : titleCx, al: s.title.align });
      if (glow) lines.push(`Dialogue: 11,${assTime(l.start)},${assTime(l.end)},Topic,,0,0,0,,{${f0}${fx}${glow}}${markWords(words_, topic, s.arabicFont, fx + glow)}`);
      lines.push(`Dialogue: ${glow ? 12 : 11},${assTime(l.start)},${assTime(l.end)},Topic,,0,0,0,,{${f0}${fx}}${markWords(words_, topic, s.arabicFont, fx)}`);
    }
    else if (l.kind === "reciter") {
      const bottom = recBottom ?? rs.positionY * H, org = { x: W / 2, y: bottom - reciter.sizePx * 0.5 }, glow = glowTags(reciter), fx = recRow + fxTags(bare(reciter), org);
      plate({ l: reciter, text, upper: rs.uppercase, room: recRow ? Infinity : W - 160, start: l.start, end: l.end, layer: 8, fade: "\\fad(400,0)", org, an: 2, y: bottom, x: W / 2 });
      const words_ = (rs.uppercase ? text.toUpperCase() : text).split(/\s+/);
      if (glow) lines.push(`Dialogue: 8,${assTime(l.start)},${assTime(l.end)},Reciter,,0,0,0,,{\\fad(400,0)${fx}${glow}}${markWords(words_, reciter, s.arabicFont, fx + glow)}`);
      lines.push(`Dialogue: 9,${assTime(l.start)},${assTime(l.end)},Reciter,,0,0,0,,{\\fad(400,0)${fx}}${markWords(words_, reciter, s.arabicFont, fx)}`);
    }
    else if (l.kind === "source") {
      // The footnote: a short thin line, then its rows one under another, each at its own place (no line breaks here).
      // A soft dark halo under the letters keeps them readable on a bright picture.
      const L = SOURCE_LOOK, k = srcLook.k, rows = l.rows ?? [], at = `${assTime(l.start)},${assTime(l.end)}`, fade = `\\fad(${L.fadeMs},${L.fadeMs})`;
      const c = (hex: string, n = 1) => `\\${n}c${assColor(hex).replace("&H00", "&H")}&`;
      const own = (srcLook.ol ? `\\bord${r1(srcLook.ol[0])}${c(srcLook.ol[1], 3)}` : "") + (srcLook.sh ? `\\4c&H000000&\\4a&H80&${shadowTags(srcLook.sh, srcLook.ol?.[0] ?? 0)}` : "");
      let y = srcBottom - sourceHeight({ rows }, k);
      const rw = Math.round(L.rule.w * k), rh = Math.round(L.rule.h * k);
      lines.push(`Dialogue: 9,${at},Deco,,0,0,0,,{${fade}\\an7\\pos(${srcAt.x},${y})${c(sourceRuleColor(s.deco))}\\bord0\\p1}m 0 0 l ${rw} 0 ${rw} ${rh} 0 ${rh}{\\p0}`);
      y += rh + Math.round(L.rule.gap * k);
      for (const r of rows) {
        const tags = `${fade}\\an7\\q2\\pos(${srcAt.x},${y})\\fs${r1(r.em * L.lh * k)}`;
        const runs = r.runs.map((x) => `{\\fn${x.b ? L.bold : L.text}${c(x.b ? srcLook.color : srcLook.dim)}}${x.t.replace(/[\\{}\r\n]/g, "")}`).join("");
        if (srcLook.halo) lines.push(`Dialogue: 8,${at},Source,,0,0,0,,{${tags}\\1a&HFF&\\3c&H000000&\\3a&H50&\\bord4\\blur6}${runs}`);
        lines.push(`Dialogue: 9,${at},Source,,0,0,0,,{${tags}${own}}${runs}`);
        y += Math.round(r.em * L.lh * k) + Math.round(L.gap * k);
      }
    }
    else {
      // «Над текстом» / «Под текстом»: right over the ayah (or the translation over it) or right under the lowest line,
      // measured on the text shown while this label is on screen, so a short ayah keeps its label close.
      const at = labelAt(l.start, l.end);
      const org = { x: W / 2, y: at.y }, fx = `${labelRow}\\an${at.an}${fxTags(bare(label), org)}`, glow = glowTags(label);
      plate({ l: label, text, upper: labelUpper, room: labelRow ? Infinity : W - 160, start: l.start, end: l.end, layer: 10, fade: "", org, an: at.an, y: at.an === 8 ? at.mv : H - at.mv, x: W / 2 });
      const words_ = (labelUpper ? text.toUpperCase() : text).split(/\s+/);
      // The glow is a copy of its own under the letters, as at the other layers (the card and the editor have always shown it).
      if (glow) lines.push(`Dialogue: 10,${assTime(l.start)},${assTime(l.end)},Label,,0,0,${at.mv},,{${fx}${glow}}${markWords(words_, label, s.arabicFont, fx + glow)}`);
      lines.push(`Dialogue: ${glow ? 13 : 10},${assTime(l.start)},${assTime(l.end)},Label,,0,0,${at.mv},,{${fx}}${markWords(words_, label, s.arabicFont, fx)}`);
    }
  }

  if (mainOn) {
    const clean = words
      .map((w) => ({ ...w, w: assText(s.uppercase ? w.w.toUpperCase() : w.w) }))
      .filter((w) => (w.w.length > 0 || w.hold) && w.end > w.start);
    const groups = groupWords(clean, s.wordsOnScreen).filter((g) => g.some((w) => w.w));
    groups.forEach((g, gi) => {
      const nextGroupStart = groups[gi + 1]?.[0]?.start ?? Infinity;
      const groupEnd = Math.min(g.at(-1)!.end + 0.25, nextGroupStart);
      const shownWords = g.filter((w) => w.w).map((x) => x.w);
      // The ayah's last part gives its place to the translation read alone (Mi 2026-12-17: «арабский плавно исчезает,
      // русский плавно появляется»): a soft fade-out, unless the style has its own.
      const swap = !g.at(-1)!.hold && words.some((w) => !w.w && !w.hold && w.start >= g.at(-1)!.end - 0.01 && w.start - g.at(-1)!.end < 1);
      g.forEach((w, i) => {
        const start = w.start;
        const end = i < g.length - 1 ? g[i + 1]!.start : groupEnd;
        if (end <= start) return;
        // The entrance starts on the first line of a group and goes on over the next ones while it lasts;
        // the fade-out takes the end of the group. A growing entrance takes the place of the active word's pop.
        const off = (start - g[0]!.start) * 1000, live = off < animMs;
        const out = outAt(swap && !(s.animOutMs ?? 0) ? { ...s, animOutMs: SWAP_FADE_MS } : s, g[0]!.start, groupEnd, start, end);
        const at = live || out ? { off, out } : undefined;
        const pop = s.popActiveWord && !(live && (s.anim === "zoom" || s.anim === "bounce" || s.anim === "cinema" || s.anim === "shihab" || s.anim === "away"));
        // A held part (or one shown again): the same words, none of them lit, while its translation is read.
        push(start, end, "Sub", main, (after, signGrow) => markWords(shownWords, main, s.arabicFont, after, { i: w.hold || w.again ? -1 : i, color: active, pop }, signGrow), "", at, s, signSide(shownWords), AYAH_NUMBER_RE.test(shownWords.at(-1) ?? "") ? signDrop : 0);
      });
    });
  }

  if (s.enabled && translation) {
    const tl = translation.lines.filter((l) => l.end > l.start && assText(l.text));
    tl.forEach((l, i) => {
      const end = Math.min(l.end + 0.3, tl[i + 1]?.start ?? Infinity);
      const text = assText(t.uppercase ? l.text.toUpperCase() : l.text);
      // The translation read alone takes the ayah's place softly (Mi 2026-12-17), unless the style has its own entrance.
      const alone = trAnim.anim === "none" && words.some((w) => !w.w && !w.hold && Math.abs(w.start - l.start) < 0.02);
      const a = alone ? { ...trAnim, anim: "fade" as const, animMs: SWAP_FADE_MS } : trAnim;
      const out = outAt(a, l.start, end, l.start, end);
      if (end > l.start) push(l.start, end, "Tr", tr, (after) => markWords(text.split(/\s+/), tr, s.arabicFont, after), "", a.anim !== "none" || out ? { off: 0, out } : undefined, a);
    });
  }

  return [...head, ...lines, ""].join("\n");
}
