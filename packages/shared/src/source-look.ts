import { z } from "zod";
import { frameBars } from "./zones.ts";

/**
 * «Источник» (Mi 2026-12-22): «добавить в оформление подписи… кто сказал? Ар-Рази. Или Ибн Ашур. В книге такой-то, хадис
 * такой-то достоверный. Внизу как сноска… ещё один слой». The footnote of the frame while the tafsir is read: the author
 * and the book, then whose words these are, the hadith or «вывод самого автора» — the same lines as under a place in the
 * library. A short thin line stands over it, as over a footnote in a book.
 *
 * This file is how it looks and where it stands; what it says is made in `source-caption.ts`.
 * The rows are laid out once, by the font's own letter widths, and go ready to the card on the page and to the reel:
 * neither of them breaks a line by itself, so they cannot differ.
 */

export const SourceRowSchema = z.object({
  /** Size of the letters, px of the frame (1 em). */
  em: z.number().min(20).max(80),
  runs: z.array(z.object({ t: z.string().min(1).max(120), b: z.boolean().optional() })).min(1).max(4),
});
export type SourceRow = z.infer<typeof SourceRowSchema>;
export const SourceCaptionSchema = z.object({ rows: z.array(SourceRowSchema).min(1).max(5) });
export type SourceCaption = z.infer<typeof SourceCaptionSchema>;

/**
 * The look. Letters: 40 px of a 1080 frame are 14 pt on an iPhone and 34 px are 12 pt, not under the smallest caption of
 * iOS; white and light grey stay readable over a darkened photo. `lh`: libass gives a line the font's own height
 * (ascent + descent = 1.21 em), the card does the same.
 */
export const SOURCE_LOOK = {
  bold: "Golos Text Bold", text: "Golos Text Medium", family: "Golos Text", boldWeight: 700, textWeight: 500,
  em: 40, small: 34, lh: 1.21, gap: 4, color: "#FFFFFF", dim: "#E6E6E6",
  /** The thin line over the footnote: length, thickness, room under it. */
  rule: { w: 96, h: 3, gap: 14 },
  fadeMs: 400,
} as const;

/** Letter widths of Golos Text in thousandths of an em, as the font files give them: width → its letters. */
const WIDTHS: Record<"text" | "bold", Record<number, string>> = {
  text: { 220: "'", 250: " ", 270: "ij", 310: "!,.:;·", 320: "I", 325: "l", 365: "f", 380: "()-", 390: "r", 400: "\"t", 460: "г", 480: "/", 495: "1", 500: "т", 510: "z", 520: "„“", 530: "–", 535: "7з", 540: "sь", 545: "«»", 555: "cсэ", 560: "JxГхч", 570: "Lakав", 575: "я", 580: "evyекуё", 590: "25л", 595: "3Fuб", 600: "oоп", 605: "hn", 610: "Zийнъ", 615: "469EbdgpqЕдрЁ", 620: "8", 625: "ц", 630: "0TТ", 650: "SЗ", 660: "PYРЬ", 670: "Б", 675: "BВЧ", 680: "AVXАУХЯ", 685: "R", 690: "CСЭ", 695: "K", 705: "DК", 715: "G", 720: "Лм", 730: "—U", 740: "ДЪы", 750: "OQОПф", 760: "HNИЙН", 770: "Ц", 775: "ю", 810: "ж", 820: "ш", 830: "w", 855: "щ", 870: "MМ", 875: "m", 880: "Ф", 900: "Ы", 955: "Ю", 970: "…W", 980: "ЖШ", 1010: "Щ", 1100: "№" },
  bold: { 240: "'", 250: " ", 274: "ij", 320: "!,.:;·", 335: "l", 340: "I", 365: "f", 380: "()-", 390: "r", 400: "t", 460: "\"г", 480: "/", 510: "z", 515: "1", 520: "т", 530: "–", 535: "«»", 540: "„“", 545: "7", 550: "ь", 556: "з", 560: "sГ", 570: "JL", 575: "cсэ", 576: "ч", 580: "akxавкх", 585: "я", 590: "eеё", 595: "Fu", 596: "л", 600: "ovyопу", 605: "hnб", 610: "235ийн", 615: "bdgpqр", 620: "ъ", 624: "EЕЁ", 625: "4д", 630: "Z", 631: "ц", 635: "69", 640: "8", 650: "0TТ", 668: "З", 670: "PSРЬ", 680: "Б", 685: "Ч", 695: "R", 700: "YЯ", 705: "BВ", 710: "ACVАСУЭ", 715: "D", 720: "XХм", 725: "K", 729: "Л", 730: "—U", 735: "GК", 750: "ДПЪ", 760: "HNИЙНы", 770: "OQОф", 776: "Ц", 785: "ю", 820: "ж", 830: "w", 840: "ш", 875: "m", 880: "щ", 890: "MМ", 920: "Ы", 930: "Ф", 985: "Ю", 1000: "…WШ", 1020: "Ж", 1035: "Щ", 1110: "№" },
};
const TABLES = Object.fromEntries(Object.entries(WIDTHS).map(([k, x]) => [k, new Map(Object.entries(x).flatMap(([w, cs]) => [...cs].map((c) => [c, Number(w)] as const)))])) as Record<"text" | "bold", Map<string, number>>;
/** The width of a text of the footnote, px of the frame; a letter the table lacks counts as a wide one. */
export const sourceTextPx = (t: string, em: number, bold = false): number => [...t].reduce((n, c) => n + (TABLES[bold ? "bold" : "text"].get(c) ?? 700), 0) * em / 1000;
export const sourceRowPx = (r: SourceRow): number => r.runs.reduce((n, x) => n + sourceTextPx(x.t, r.em, x.b), 0);
/** The height of the rows with the thin line over them, px of the frame; `k`: the size chosen in the style editor (1 = as is). */
export const sourceHeight = (c: SourceCaption, k = 1): number => Math.round(SOURCE_LOOK.rule.h * k) + Math.round(SOURCE_LOOK.rule.gap * k)
  + c.rows.reduce((n, r) => n + Math.round(r.em * SOURCE_LOOK.lh * k), 0) + (c.rows.length - 1) * Math.round(SOURCE_LOOK.gap * k);

/**
 * Where the footnote stands: its left edge, its lowest edge and the room of a row, px. In a tall frame over the player's
 * captions (the lowest 14 %, `safeZone` of the page) and short of the column of buttons (it starts at x 900 of 1080); a
 * look with a window between black bars keeps it on the picture. Made larger (`k`), it starts closer to the frame's edge
 * when its longest row would not fit otherwise.
 */
export function sourcePlace(deco: Parameters<typeof frameBars>[0], W: number, H: number, k = 1): { x: number; bottom: number; room: number } {
  const tall = H / W > 1.5, fb = frameBars(deco, W, H), x = Math.round(Math.min((W - 920) / 2, (W - sourceRoom(tall) * k) / 2));
  const low = tall ? 0.86 * H : 0.94 * H;
  return { x, bottom: Math.round(Math.min(low, fb.bottom > 0 ? (1 - fb.bottom) * H - 40 : low)), room: sourceRoom(tall) };
}
/** The thin line over the footnote is gold in a look that has gold lines, white in the others. */
export const sourceRuleColor = (deco?: { line?: string; barEdge?: string; color?: string } | null): string => (deco?.color && ((deco.line ?? "none") !== "none" || deco.barEdge === "gold") ? deco.color : SOURCE_LOOK.color);
export const sourceRoom = (tall: boolean): number => (tall ? 780 : 920);
