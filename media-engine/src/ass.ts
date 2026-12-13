import { AYAH_NUMBER_RE, animMsOf, assAlign, lineBox, titleAnimOf, trAnimOf, type AnimSet, fontForWord, fontInfo, scriptOf, frameSize, NEUTRAL_FX, PERSPECTIVE_PX, titleLook, type ReelLabel, TRANSLATION_PLACE_Y, type Brandbook, type TextAnim, type TextFx, type Word } from "@montazher/shared";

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

/** Split words into on-screen groups: at most n words, break on long gaps and sentence ends. */
export function groupWords(words: Word[], n: number, maxGapSec = 0.6): Word[][] {
  const groups: Word[][] = [];
  let cur: Word[] = [];
  // Quran with the word highlight: the parts are already decided (`brk` starts each one).
  const marked = words.some((w) => w.brk);
  for (const w of words) {
    const prev = cur.at(-1);
    if (marked ? cur.length > 0 && w.brk : cur.length >= n || (prev && (w.start - prev.end > maxGapSec || SENTENCE_END.test(prev.w)))) {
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

/** ASS size for a font: sizes look alike whatever the font. */
function fontSize(font: string, sizePx: number): number {
  return Math.round(sizePx * fontInfo(font).k);
}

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
    const pad = Math.max(6, Math.round(l.sizePx * 0.22));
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

/**
 * Entrance and fade-out of a group of words, as tags for one of its lines. A group is several lines (one per
 * active word), so a long entrance goes on from line to line: the times are counted from the group's start and
 * may be negative here (libass carries the animation on). Repeated after every reset, so words after the active
 * one move with the rest. `glow`: the glow copy keeps its own blur.
 */
function animTags(s: { anim: TextAnim; animMs?: number }, l: Layer, at: AnimAt, glow = false): string {
  const ms = animMsOf(s), off = Math.round(at.off);
  const sx = l.fx.scaleX, sy = l.fx.scaleY;
  const sc = (k: number) => `\\fscx${Math.round(sx * k)}\\fscy${Math.round(sy * k)}`;
  const T = (a: number, b: number, tags: string) => `\\t(${Math.round(a) - off},${Math.round(b) - off},${tags})`;
  const blur = (from: number) => (glow ? "" : `\\blur${from}${T(0, ms, `\\blur${r1(l.fx.shadowBlur)}`)}`);
  let t = "", fadeIn = 0;
  if (off < ms) {
    if (s.anim === "fade") fadeIn = ms;
    if (s.anim === "zoom") t = `${sc(0.6)}${T(0, ms, sc(1))}`;
    if (s.anim === "bounce") t = `${sc(0.5)}${T(0, ms * 0.54, sc(1.15))}${T(ms * 0.54, ms, sc(1))}`;
    if (s.anim === "blur") { t = blur(10); fadeIn = Math.round((ms * 6) / 11); }
    // «Шихаб» (a falling star, from the Style Builder reference): the text drops from the sky, lands, bounces, lands again.
    if (s.anim === "shihab") t = `${sc(4)}${T(0, ms * 0.38, sc(0.95))}${T(ms * 0.38, ms * 0.64, sc(1.05))}${T(ms * 0.64, ms, sc(1))}`;
    // «Вдаль» (the Star Wars title): the text starts close to the viewer and flies away to its place, slowing down.
    if (s.anim === "away") { t = `${sc(1.9)}\\t(${-off},${Math.round(ms) - off},0.55,${sc(1)})`; fadeIn = Math.round(ms * 0.2); }
    if (s.anim === "cinema") { t = `${sc(1.12)}${T(0, ms, sc(1))}${blur(4)}`; fadeIn = Math.round(ms * 0.6); }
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
/** Tags of the ayah number sign's own look; also in the glow copy, so the sign never glows. */
function markLook(fs: number, even: number): string {
  // The dark edge: 2.2% of the sign's size outside the paper (the editor's SVG stroke 52 of 1327 units, half outside).
  return `\\c${assColor(AYAH_MARK_PAPER)}&\\3c${assColor(AYAH_MARK_INK)}&\\1a&H00&\\3a&H00&\\bord${r1(Math.max(1.5, fs * even / 100 * 0.022))}\\shad0\\blur0\\be0`;
}
function markWords(words: string[], l: Layer, arabicFont: string, after: string, active?: { i: number; color: string; pop: boolean }): string {
  const own = fontInfo(l.font);
  // Amiri's thin strokes and stacked vowel marks turn into a smudge among bold Cyrillic letters on a phone:
  // inside Russian or English text Arabic words take the bolder Noto Naskh instead.
  const arFont = !own.scripts.includes("ar") && /^Amiri/.test(arabicFont) ? "Noto Naskh Arabic Bold" : arabicFont;
  // Neighbouring words with the same markup share one run: «(رضي الله عنهم)» keeps its right-to-left order.
  const runs: { open: string; text: string; solo: boolean }[] = [];
  words.forEach((w0, i) => {
    // The ayah's number «۝٤»: only Noto Naskh draws the round mark with the digits inside (Amiri puts them beside it).
    const num = AYAH_NUMBER_RE.exec(w0);
    const w = num ? w0.slice(0, num.index) : w0;
    const f = fontForWord(w, l.font, arFont);
    // An Arabic word inside Russian or English text (a Quran word in a tafsir, ﷺ after a name) is drawn a bit
    // larger: Arabic letters with vowel marks look smaller than bold Cyrillic at the same size.
    const inline = f.scripts.includes("ar") && !own.scripts.includes("ar") ? 1.15 : 1;
    let open = f.id === own.id ? "" : `\\fn${f.id}\\fs${fontSize(f.id, l.sizePx * inline)}`;
    // Arabic letters are joined: the editor (a browser) puts no letter spacing inside an Arabic word, libass would
    // put it after every letter and vowel mark, and the ayah grew wider and broke onto two lines (Mi 2026-12-12).
    if (l.fx.spacing !== 0 && scriptOf(w) === "ar") open += "\\fsp0";
    const solo = !!active && i === active.i;
    if (solo) open += `\\c${active!.color}&${active!.pop ? `\\fscx${Math.round(l.fx.scaleX * 1.12)}\\fscy${Math.round(l.fx.scaleY * 1.12)}` : ""}`;
    const last = runs.at(-1);
    if (w) {
      if (last && !solo && !last.solo && last.open === open) last.text += ` ${w}`;
      else runs.push({ open, text: w, solo });
    }
    // The sign stays round (Mi 2026-12-12): scaled evenly by the line's height stretch, so it stands level with the
    // stretched letters, and without the slant; the editor undoes the same on it (`wordHtml`).
    const even = Math.round(l.fx.scaleY);
    const nfs = fontSize(NUMBER_METRICS, l.sizePx * 0.85);
    // A mushaf font that frames the digits itself (KFGQPC Uthmanic HAFS) draws the number in its own ornament, in the line's look.
    if (num && own.ownMark) runs.push({ open: "", text: num[1]!.slice(1), solo: false });
    else if (num) runs.push({ open: `\\fn${NUMBER_FONT}\\fs${nfs}\\fsp0\\fscx${even}\\fscy${even}\\fax0${markLook(nfs, even)}`, text: num[1]!, solo: true });
  });
  return runs.map((r) => (r.open ? `{${r.open}}${r.text}{\\r${after}}` : r.text)).join(" ");
}

export function buildAss(words: Word[], b: Brandbook, translationIn?: { to: string; lines: TranslationLine[] }, opts: { fit?: boolean; labels?: ReelLabel[] } = {}): string {
  const s = b.subtitles;
  // Layers switched off in the style editor are not drawn (and leave no room for themselves).
  const translation = translationIn && s.translation.on ? translationIn : undefined;
  const mainOn = s.enabled && s.mainOn;
  const { w: W, h: H } = frameSize(b);
  let marginV = Math.round((1 - s.positionY) * H);
  // Across the frame: the text is centred between the side margins, so uneven margins move its middle.
  const { cx, ml, mr } = lineBox(s.positionX, s.lineW, W);
  const active = assColor(s.activeWordColor);
  let main: Layer = { font: s.font, sizePx: s.sizePx, color: s.color, outlineColor: s.outlineColor, outlinePx: s.outlinePx, shadow: s.shadow, fx: shearFx(cameraFx(s.fx)) };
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
  const titleMv = Math.round((1 - s.title.positionY) * H);
  const { cx: titleCx, ml: titleMl, mr: titleMr } = lineBox(s.title.positionX, s.title.lineW, W);
  const titleOrg = { x: titleCx, y: H - titleMv - title.sizePx * 0.5 };
  const titleText = (text: string) => (tt.uppercase ? text.toUpperCase() : text).split(/\s+/);
  // The surah and ayah name: small, straight; the style may give it its own font, size, colour and spaced letters.
  const ls = s.label;
  const labelFx0 = cameraFx(s.headLook === "translation" ? t.fx : s.fx);
  const label: Layer = {
    ...head_, font: ls.font !== "auto" ? ls.font : head_.font, sizePx: ls.sizePx || Math.max(28, Math.round(head_.sizePx * 0.55)), color: ls.color || head_.color,
    fx: { ...labelFx0, rotate: 0, tilt: 0, turn: 0, skewY: 0, slant: 0, ...(ls.spacing ? { spacing: ls.spacing } : {}) },
  };
  const labelUpper = ls.uppercase ?? false;
  // The reciter's name: its own small layer, in the main line's outline colour for its glow.
  const rs = s.reciter;
  const reciter: Layer = { font: rs.font, sizePx: rs.sizePx, color: rs.color || s.color, outlineColor: rs.glow ? rs.color || s.color : s.outlineColor, outlinePx: rs.glow ? 0 : Math.min(2, s.outlinePx), shadow: false, fx: { ...NEUTRAL_FX, glow: rs.glow * 0.5 } };
  // Where the translation goes: under the main line (the main line moves up to make room), over it,
  // or at a place of its own in the frame.
  let place = t.place;
  // Its own height in the frame, when it has one.
  const ownY = place === "free" ? t.positionY : place === "below" || place === "above" ? null : TRANSLATION_PLACE_Y[place];
  // A long translation (or a long Arabic part of an ayah) wraps onto more lines: the other line moves further
  // away, so the two never overlap. Rough width: half the font size per letter, vowel marks not counted.
  const avail = Math.max(200, W - ml - mr - 40);
  // A free translation has its own middle across the frame, so its own room for a line.
  const ownBox = lineBox(t.positionX, t.lineW, W);
  const ownAvail = Math.max(200, 2 * ownBox.half - 40);
  const trAvail = () => (place === "free" ? ownAvail : avail);
  // Long text is measured closer to the real width (measured on Ayat al-Kursi: Arabic letters are narrow), with a small reserve.
  const per = (text: string) => (!opts.fit ? 0.5 : /[\u0600-\u06FF]/.test(text) ? 0.34 : 0.44);
  const linesOf = (text: string, l: Layer, room = avail) => Math.max(1, Math.ceil((text.replace(MARK_RE, "").length * l.sizePx * per(text) * (l.fx.scaleX / 100)) / room));
  const groups0 = groupWords(words, s.wordsOnScreen).map((g) => g.map((w) => w.w).join(" "));
  // Arabic with vowel marks needs taller lines.
  const mainLead = opts.fit ? 1.65 : 1.3;
  let trLines = 1, mainLines = 1, trH = 0, mainH = 0;
  const measure = () => {
    trLines = translation ? Math.min(opts.fit ? 14 : 6, Math.max(1, ...translation.lines.map((x) => linesOf(x.text, tr, trAvail())))) : 1;
    mainLines = (translation || opts.fit) && mainOn ? Math.min(opts.fit ? 10 : 4, Math.max(1, ...groups0.map((g) => linesOf(g, main)))) : 1;
    trH = Math.round(tr.sizePx * 1.5 * trLines + (tr.fx.box ? tr.sizePx * 0.4 : 0));
    mainH = Math.round(main.sizePx * mainLead * mainLines + (main.fx.box ? main.sizePx * 0.4 : 0));
  };
  measure();
  if (opts.fit) {
    // Both lines must fit into the frame: make them smaller together (not below 45%), then keep the block inside.
    const total = () => (mainOn ? mainH : 0) + (translation ? trH : 0);
    const main0 = main.sizePx, tr0 = tr.sizePx;
    for (let k = 0.95; total() > H * 0.86 && k >= 0.45; k -= 0.05) {
      main = { ...main, sizePx: Math.round(main0 * k) };
      tr = { ...tr, sizePx: Math.max(24, Math.round(tr0 * k)) };
      measure();
    }
    // Long text (a whole ayah). A translation with a place of its own keeps it while the two blocks stay apart and
    // inside the frame, as the editor shows; when they would run into each other it keeps its side (over or under
    // the ayah) but moves right next to it.
    if (translation && mainOn && ownY !== null) {
      const mv = Math.round(Math.max(H * 0.05, Math.min(marginV, H * 0.94 - mainH)));
      const mainTop = H - mv - mainH, mainBottom = H - mv;
      const trBottom = Math.round(ownY * H), trTop = trBottom - trH;
      const apart = (trBottom <= mainTop || trTop >= mainBottom) && trTop >= H * 0.03;
      if (apart) marginV = mv;
      else {
        place = ownY < s.positionY ? "above" : "below";
        measure();
      }
    }
    if (ownY === null || place === "below" || place === "above" || !translation || !mainOn) marginV = Math.round(Math.max(H * 0.05, Math.min(marginV, H * 0.94 - total())));
  }
  const subMarginV = translation && place === "below" ? marginV + trH : marginV;
  const trMarginV = place === "below" ? marginV : place === "above" ? marginV + (mainOn ? mainH : 0) : Math.round((1 - (place === "free" ? t.positionY : TRANSLATION_PLACE_Y[place])) * H);
  // A free translation is a layer of its own: its middle across the frame is its own too.
  const trCx = place === "free" ? ownBox.cx : cx;
  const trMl = place === "free" ? ownBox.ml : ml, trMr = place === "free" ? ownBox.mr : mr;

  /** Where the label of [start, end) goes: ASS alignment, MarginV and the middle of its line (for its \\org). */
  const timedGroups = groupWords(words, s.wordsOnScreen);
  const labelAt = (start: number, end: number): { an: number; mv: number; y: number } => {
    const gap = Math.round(label.sizePx * 0.7);
    if (ls.place === "top") return { an: 8, mv: Math.round(ls.positionY * H), y: ls.positionY * H + label.sizePx * 0.5 };
    const during = (a: number, b: number) => a < end && b > start;
    const mainL = Math.max(1, ...timedGroups.filter((g) => during(g[0]!.start, g.at(-1)!.end)).map((g) => linesOf(g.map((w) => w.w).join(" "), main)));
    const trL = translation ? Math.max(1, ...translation.lines.filter((x) => during(x.start, x.end)).map((x) => linesOf(x.text, tr, trAvail()))) : 0;
    const mainBottom = H - subMarginV, trBottom = H - trMarginV;
    const tops: number[] = [], bottoms: number[] = [];
    if (mainOn) { tops.push(mainBottom - main.sizePx * mainLead * Math.min(mainL, mainLines)); bottoms.push(mainBottom); }
    if (translation && trL) { tops.push(trBottom - tr.sizePx * 1.5 * Math.min(trL, trLines)); bottoms.push(trBottom); }
    if (!tops.length) return { an: 8, mv: Math.round(ls.positionY * H), y: ls.positionY * H + label.sizePx * 0.5 };
    if (ls.place === "above") {
      const bottom = Math.max(label.sizePx * 1.3, Math.min(...tops) - gap * 0.4);
      return { an: 2, mv: Math.round(H - bottom), y: bottom - label.sizePx * 0.5 };
    }
    const top = Math.min(H - label.sizePx * 1.5, Math.max(...bottoms) + gap);
    return { an: 8, mv: Math.round(top), y: top + label.sizePx * 0.5 };
  };
  const subShift = slantShift(main, mainLines), trShift = slantShift(tr, trLines), titleShift = slantShift(title);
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
    styleLine("Label", label, 8, Math.round(ls.positionY * H), active),
    styleLine("Reciter", reciter, 2, Math.round((1 - rs.positionY) * H), active),
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];

  const lines: string[] = [];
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
  /** A line on layer 1, with its glow copy on layer 0 when the layer glows. */
  const push = (start: number, end: number, style: string, l: Layer, text: (after: string) => string, extra = "", at?: AnimAt, a: AnimSet = s) => {
    const glow = glowTags(l);
    const org = style === "Sub" ? { x: cx, y: H - subMarginV - l.sizePx * 0.5 } : { x: trCx, y: H - trMarginV - l.sizePx * 0.5 };
    const base0 = fxTags(l, org);
    const fx = base0 + (at ? animTags(a, l, at) : "");
    const gfx = base0 + (at ? animTags(a, l, at, true) : "");
    // Each line kind has its own layers: libass moves lines that overlap on one layer out of each other's way,
    // and a glow copy would push the translation off its place.
    const base = style === "Tr" ? 2 : 0;
    if (glow) lines.push(`Dialogue: ${base},${assTime(start)},${assTime(end)},${style},,0,0,0,,{${extra}${gfx}${glow}}${text(gfx + glow)}`);
    lines.push(`Dialogue: ${base + (glow ? 1 : 0)},${assTime(start)},${assTime(end)},${style},,0,0,0,,${extra || fx ? `{${extra}${fx}}` : ""}${text(fx)}`);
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
    else if (l.kind === "reciter") {
      const glow = glowTags(reciter), fx = fxTags(reciter, { x: W / 2, y: rs.positionY * H });
      const words_ = text.split(/\s+/);
      if (glow) lines.push(`Dialogue: 8,${assTime(l.start)},${assTime(l.end)},Reciter,,0,0,0,,{\\fad(400,0)${fx}${glow}}${markWords(words_, reciter, s.arabicFont, fx + glow)}`);
      lines.push(`Dialogue: 9,${assTime(l.start)},${assTime(l.end)},Reciter,,0,0,0,,{\\fad(400,0)${fx}}${markWords(words_, reciter, s.arabicFont, fx)}`);
    }
    else {
      // «Над текстом» / «Под текстом»: right over the ayah (or the translation over it) or right under the lowest line,
      // measured on the text shown while this label is on screen, so a short ayah keeps its label close.
      const at = labelAt(l.start, l.end);
      const fx = fxTags(label, { x: W / 2, y: at.y });
      lines.push(`Dialogue: 10,${assTime(l.start)},${assTime(l.end)},Label,,0,0,${at.mv},,{\\an${at.an}${fx}}${markWords((labelUpper ? text.toUpperCase() : text).split(/\s+/), label, s.arabicFont, `\\an${at.an}${fx}`)}`);
    }
  }

  if (mainOn) {
    const clean = words
      .map((w) => ({ ...w, w: assText(s.uppercase ? w.w.toUpperCase() : w.w) }))
      .filter((w) => w.w.length > 0 && w.end > w.start);
    const groups = groupWords(clean, s.wordsOnScreen);
    groups.forEach((g, gi) => {
      const nextGroupStart = groups[gi + 1]?.[0]?.start ?? Infinity;
      const groupEnd = Math.min(g.at(-1)!.end + 0.25, nextGroupStart);
      g.forEach((w, i) => {
        const start = w.start;
        const end = i < g.length - 1 ? g[i + 1]!.start : groupEnd;
        if (end <= start) return;
        // The entrance starts on the first line of a group and goes on over the next ones while it lasts;
        // the fade-out takes the end of the group. A growing entrance takes the place of the active word's pop.
        const off = (start - g[0]!.start) * 1000, live = off < animMs;
        const out = outAt(s, g[0]!.start, groupEnd, start, end);
        const at = live || out ? { off, out } : undefined;
        const pop = s.popActiveWord && !(live && (s.anim === "zoom" || s.anim === "bounce" || s.anim === "cinema" || s.anim === "shihab" || s.anim === "away"));
        push(start, end, "Sub", main, (after) => markWords(g.map((x) => x.w), main, s.arabicFont, after, { i, color: active, pop }), "", at);
      });
    });
  }

  if (s.enabled && translation) {
    const tl = translation.lines.filter((l) => l.end > l.start && assText(l.text));
    tl.forEach((l, i) => {
      const end = Math.min(l.end + 0.3, tl[i + 1]?.start ?? Infinity);
      const text = assText(t.uppercase ? l.text.toUpperCase() : l.text);
      const out = outAt(trAnim, l.start, end, l.start, end);
      if (end > l.start) push(l.start, end, "Tr", tr, (after) => markWords(text.split(/\s+/), tr, s.arabicFont, after), "", trAnim.anim !== "none" || out ? { off: 0, out } : undefined, trAnim);
    });
  }

  return [...head, ...lines, ""].join("\n");
}
