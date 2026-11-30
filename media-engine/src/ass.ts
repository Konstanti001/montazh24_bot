import { fontForWord, fontInfo, frameSize, TRANSLATION_PLACE_Y, type Brandbook, type TextFx, type Word } from "@montazher/shared";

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
  for (const w of words) {
    const prev = cur.at(-1);
    if (cur.length >= n || (prev && (w.start - prev.end > maxGapSec || SENTENCE_END.test(prev.w)))) {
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

/** ASS size for a font: sizes look alike whatever the font. */
function fontSize(font: string, sizePx: number): number {
  return Math.round(sizePx * fontInfo(font).k);
}

/** Style line of a layer: font, colours, outline or plate, plain shadow, spacing and width. */
function styleLine(name: string, l: Layer, align: number, marginV: number, active: string): string {
  const box = l.fx.box;
  const ownShadow = l.fx.shadowX !== 0 || l.fx.shadowY !== 0;
  const shadow = ownShadow ? 0 : l.shadow ? 3 : 0;
  if (box) {
    // A plate: BorderStyle 4 draws one box for the whole line in the back colour (3 would draw a box per
    // coloured word, and see-through boxes would overlap). The invisible outline is the padding.
    const alpha = Math.round((1 - l.fx.boxOpacity) * 255).toString(16).padStart(2, "0").toUpperCase();
    const back = assColor(l.fx.boxColor).replace(/^&H00/, `&H${alpha}`);
    const pad = Math.max(6, Math.round(l.sizePx * 0.22));
    return `Style: ${name},${l.font},${fontSize(l.font, l.sizePx)},${assColor(l.color)},${active},&HFF000000,${back},0,0,0,0,${l.fx.scaleX},100,${r1(l.fx.spacing)},0,4,${pad},0,${align},80,80,${marginV},-1`;
  }
  return `Style: ${name},${l.font},${fontSize(l.font, l.sizePx)},${assColor(l.color)},${active},${assColor(l.outlineColor)},&H80000000,0,0,0,0,${l.fx.scaleX},100,${r1(l.fx.spacing)},0,1,${l.outlinePx},${shadow},${align},80,80,${marginV},-1`;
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
  if (fx.slant) t += `\\fax${(-Math.tan((fx.slant * Math.PI) / 180)).toFixed(3)}`;
  if (fx.rotate || fx.tilt) t += `\\org(${Math.round(org.x)},${Math.round(org.y)})`;
  if (fx.rotate) t += `\\frz${r1(-fx.rotate)}`;
  if (fx.tilt) t += `\\frx${r1(fx.tilt)}`;
  return t;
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
function markWords(words: string[], l: Layer, arabicFont: string, after: string, active?: { i: number; color: string; pop: boolean }): string {
  return words
    .map((w, i) => {
      const f = fontForWord(w, l.font, arabicFont);
      let open = f.id === fontInfo(l.font).id ? "" : `\\fn${f.id}\\fs${fontSize(f.id, l.sizePx)}`;
      if (active && i === active.i) open += `\\c${active.color}&${active.pop ? "\\fscx112\\fscy112" : ""}`;
      return open ? `{${open}}${w}{\\r${after}}` : w;
    })
    .join(" ");
}

export function buildAss(words: Word[], b: Brandbook, translation?: { to: string; lines: TranslationLine[] }): string {
  const s = b.subtitles;
  const { w: W, h: H } = frameSize(b);
  const marginV = Math.round((1 - s.positionY) * H);
  const active = assColor(s.activeWordColor);
  const main: Layer = { font: s.font, sizePx: s.sizePx, color: s.color, outlineColor: s.outlineColor, outlinePx: s.outlinePx, shadow: s.shadow, fx: s.fx };
  const t = s.translation;
  const toAr = translation?.to === "ar";
  const tr: Layer = {
    font: t.font !== "auto" ? t.font : toAr ? (fontInfo(s.arabicFont).scripts.includes("ar") ? s.arabicFont : ARABIC_FONT) : s.font,
    sizePx: t.sizePx || Math.max(32, Math.round(s.sizePx * (toAr ? 0.8 : 0.7))),
    color: t.color,
    outlineColor: t.outlineColor || s.outlineColor,
    outlinePx: t.outlinePx >= 0 ? t.outlinePx : Math.max(2, Math.round(s.outlinePx * 0.7)),
    shadow: s.shadow,
    fx: t.fx,
  };
  const title: Layer = { ...main, sizePx: Math.round(s.sizePx * 0.9), fx: { ...main.fx, rotate: 0, tilt: 0 } };
  // Where the translation goes: under the main line (the main line moves up to make room), over it,
  // or at a place of its own in the frame.
  const place = t.place;
  const trH = Math.round(tr.sizePx * 1.5 + (tr.fx.box ? tr.sizePx * 0.4 : 0));
  const mainH = Math.round(s.sizePx * 1.3 + (main.fx.box ? s.sizePx * 0.4 : 0));
  const subMarginV = translation && place === "below" ? marginV + trH : marginV;
  const trMarginV = place === "below" ? marginV : place === "above" ? marginV + mainH : Math.round((1 - TRANSLATION_PLACE_Y[place]) * H);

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
    styleLine("Sub", main, 2, subMarginV, active),
    styleLine("Tr", tr, 2, trMarginV, active),
    styleLine("Title", title, 8, 260, active),
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];

  const lines: string[] = [];
  /** A line on layer 1, with its glow copy on layer 0 when the layer glows. */
  const push = (start: number, end: number, style: string, l: Layer, text: (after: string) => string, extra = "") => {
    const glow = glowTags(l);
    const org = { x: W / 2, y: H - (style === "Sub" ? subMarginV : trMarginV) - l.sizePx * 0.5 };
    const fx = fxTags(l, org);
    // Each line kind has its own layers: libass moves lines that overlap on one layer out of each other's way,
    // and a glow copy would push the translation off its place.
    const base = style === "Tr" ? 2 : 0;
    if (glow) lines.push(`Dialogue: ${base},${assTime(start)},${assTime(end)},${style},,0,0,0,,{${extra}${fx}${glow}}${text(fx + glow)}`);
    lines.push(`Dialogue: ${base + (glow ? 1 : 0)},${assTime(start)},${assTime(end)},${style},,0,0,0,,${extra || fx ? `{${extra}${fx}}` : ""}${text(fx)}`);
  };

  const title_ = assText(b.overlay.titleCard.text);
  if (title_) {
    const tw = (s.uppercase ? title_.toUpperCase() : title_).split(/\s+/);
    const tl: Layer = title;
    const glow = glowTags(tl);
    const fx = fxTags(tl, { x: W / 2, y: 260 });
    if (glow) lines.push(`Dialogue: 4,${assTime(0)},${assTime(b.overlay.titleCard.durationSec)},Title,,0,0,0,,{\\fad(150,200)${fx}${glow}}${markWords(tw, tl, s.arabicFont, fx + glow)}`);
    lines.push(`Dialogue: ${glow ? 5 : 1},${assTime(0)},${assTime(b.overlay.titleCard.durationSec)},Title,,0,0,0,,{\\fad(150,200)${fx}}${markWords(tw, tl, s.arabicFont, fx)}`);
  }

  if (s.enabled) {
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
        push(start, end, "Sub", main, (after) => markWords(g.map((x) => x.w), main, s.arabicFont, after, { i, color: active, pop: s.popActiveWord }));
      });
    });
  }

  if (s.enabled && translation) {
    const tl = translation.lines.filter((l) => l.end > l.start && assText(l.text));
    tl.forEach((l, i) => {
      const end = Math.min(l.end + 0.3, tl[i + 1]?.start ?? Infinity);
      const text = assText(t.uppercase ? l.text.toUpperCase() : l.text);
      if (end > l.start) push(l.start, end, "Tr", tr, (after) => markWords(text.split(/\s+/), tr, s.arabicFont, after));
    });
  }

  return [...head, ...lines, ""].join("\n");
}
