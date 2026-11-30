import { frameSize, type Brandbook, type Word } from "@montazher/shared";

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

/** Arabic needs a font with Arabic letters; libass shapes it and sets right-to-left on its own. */
export const ARABIC_FONT = "Amiri";

export function buildAss(words: Word[], b: Brandbook, translation?: { to: string; lines: TranslationLine[] }): string {
  const s = b.subtitles;
  const { w: W, h: H } = frameSize(b);
  const marginV = Math.round((1 - s.positionY) * H);
  const primary = assColor(s.color);
  const active = assColor(s.activeWordColor);
  const outline = assColor(s.outlineColor);
  const shadow = s.shadow ? 3 : 0;
  const titleSize = Math.round(s.sizePx * 0.9);
  const trSize = Math.max(32, Math.round(s.sizePx * (translation?.to === "ar" ? 0.8 : 0.7)));
  const trFont = translation?.to === "ar" ? ARABIC_FONT : s.font;
  // The translation sits under the main line, so the main line moves up to make room.
  const subMarginV = translation ? marginV + Math.round(trSize * 1.5) : marginV;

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
    `Style: Sub,${s.font},${s.sizePx},${primary},${active},${outline},&H80000000,0,0,0,0,100,100,0,0,1,${s.outlinePx},${shadow},2,80,80,${subMarginV},-1`,
    `Style: Tr,${trFont},${trSize},${assColor("#FFFFFF")},${active},${outline},&H80000000,0,0,0,0,100,100,0,0,1,${Math.max(2, Math.round(s.outlinePx * 0.7))},${shadow},2,80,80,${marginV},-1`,
    `Style: Title,${s.font},${titleSize},${primary},${active},${outline},&H80000000,0,0,0,0,100,100,0,0,1,${s.outlinePx},${shadow},8,80,80,260,-1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];

  const lines: string[] = [];
  const title = assText(b.overlay.titleCard.text);
  if (title) {
    lines.push(`Dialogue: 1,${assTime(0)},${assTime(b.overlay.titleCard.durationSec)},Title,,0,0,0,,{\\fad(150,200)}${s.uppercase ? title.toUpperCase() : title}`);
  }

  if (s.enabled) {
    const clean = words
      .map((w) => ({ ...w, w: assText(s.uppercase ? w.w.toUpperCase() : w.w) }))
      .filter((w) => w.w.length > 0 && w.end > w.start);
    const groups = groupWords(clean, s.wordsOnScreen);
    const pop = s.popActiveWord ? "\\fscx112\\fscy112" : "";
    groups.forEach((g, gi) => {
      const nextGroupStart = groups[gi + 1]?.[0]?.start ?? Infinity;
      const groupEnd = Math.min(g.at(-1)!.end + 0.25, nextGroupStart);
      g.forEach((w, i) => {
        const start = w.start;
        const end = i < g.length - 1 ? g[i + 1]!.start : groupEnd;
        if (end <= start) return;
        const text = g
          .map((x, j) => (j === i ? `{\\c${active}&${pop}}${x.w}{\\r}` : x.w))
          .join(" ");
        lines.push(`Dialogue: 0,${assTime(start)},${assTime(end)},Sub,,0,0,0,,${text}`);
      });
    });
  }

  if (s.enabled && translation) {
    const tl = translation.lines.filter((l) => l.end > l.start && assText(l.text));
    tl.forEach((l, i) => {
      const end = Math.min(l.end + 0.3, tl[i + 1]?.start ?? Infinity);
      if (end > l.start) lines.push(`Dialogue: 0,${assTime(l.start)},${assTime(end)},Tr,,0,0,0,,${assText(l.text)}`);
    });
  }

  return [...head, ...lines, ""].join("\n");
}
