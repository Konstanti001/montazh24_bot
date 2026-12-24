/**
 * Имя чтеца внутри готового описания (Mi 2026-12-24): заменить, вписать или убрать, остальной текст не трогая. Описание
 * могли поправить руками, а тафсир в нём упоминает учёных с такими же именами, поэтому имя меняем только в строке чтеца:
 * в той, что даёт шаблон, или в строке, которая начинается с «Чтец». Не нашлась — не гадаем, об этом узнаёт владелец.
 */
import { ownReciterOf, quranPost, type ReelJob } from "./publish-caption.ts";
import type { PostTemplate } from "./publish-template.ts";

/** One change of a text: `del` letters at `at` give way to `ins`. */
export interface Edit { at: number; del: number; ins: string }
export const applyEdit = (text: string, e: Edit): string => text.slice(0, e.at) + e.ins + text.slice(e.at + e.del);

/** «Чтец: …», «🎙 Читает …». A line that only has the word inside may be about the Prophet ﷺ or a scholar of that name. */
const RECITER_LINE = /^[^\p{L}]*(?:чтец|читает|reciter)/iu;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Where a name stands as whole words, or -1. */
const nameAt = (line: string, name: string): number => (name ? line.search(new RegExp(`(?<![\\p{L}\\p{N}-])${esc(name)}(?![\\p{L}\\p{N}-])`, "u")) : -1);

export interface NameChange {
  /** The names for the people who watch; "": nobody was, or is to be, named. */
  from: string; to: string;
  /** The description as the bot makes it now with the old name and with the new one: shows which line is the reciter's and what stands around it. */
  old: string; next: string;
}
/** What to change in `live` for the reciter to be named `to`; «same»: nothing, it is so already; null: the reciter's line is not found. */
export function reciterEdit(live: string, { from, to, old, next }: NameChange): Edit | "same" | null {
  if (from === to || old === next) return "same";
  const L = live.split("\n"), A = old.split("\n"), B = next.split("\n");
  const at = (k: number) => L.slice(0, k).reduce((n, l) => n + l.length + 1, 0);
  // The first line that differs is the reciter's: in both texts, or only in the one that has a name.
  let i = 0;
  while (i < A.length && i < B.length && A[i] === B[i]) i++;
  const line = (list: string[]) => { let k = i; while (k < list.length && !list[k]!.trim()) k++; return k; };
  const b = to ? line(B) : -1, was = from ? A[line(A)] : undefined, now = to ? B[b] : undefined;

  const swap = (k: number, pos: number): Edit => ({ at: at(k) + pos, del: from.length, ins: to });
  const drop = (k: number): Edit => {
    if (k === L.length - 1) { let from = k; while (from > 0 && !L[from - 1]!.trim()) from--; const a = Math.max(0, at(from) - 1); return { at: a, del: live.length - a, ins: "" }; }
    // Between two blank lines it goes together with one of them.
    const alone = (k === 0 || !L[k - 1]!.trim()) && !L[k + 1]!.trim();
    return { at: at(k), del: L[k]!.length + 1 + (alone ? L[k + 1]!.length + 1 : 0), ins: "" };
  };
  if (now && L.includes(now)) return "same";
  if (was && L.includes(was)) {
    const k = L.indexOf(was), pos = nameAt(was, from);
    if (!to) return drop(k);
    if (pos >= 0) return swap(k, pos);
  }
  // The person has changed the line, or the template is another one by now.
  for (const [k, l] of L.entries()) {
    if (!RECITER_LINE.test(l)) continue;
    const has = to && nameAt(l, to) >= 0, pos = nameAt(l, from);
    if (has && (pos < 0 || nameAt(to, from) >= 0)) return "same";
    if (pos >= 0) return to ? swap(k, pos) : new RegExp(`^\\s*чтец\\s*[:—–-]\\s*${esc(from)}\\s*\\.?\\s*$`, "i").test(l) ? drop(k) : null;
    const none = !from && /^(\s*чтец\s*[:—–-]\s*)((?:неизвест|unknown).*?)\s*$/i.exec(l);
    if (none) return { at: at(k) + none[1]!.length, del: none[2]!.length, ins: to };
  }
  if (from || !now) return null;
  // There was no name, so there is no line: it goes where the template has it, next to a line that is still there.
  let after = b + 1, before = b - 1;
  while (after < B.length && !B[after]!.trim()) after++;
  while (before >= 0 && !B[before]!.trim()) before--;
  const n = after < B.length ? L.indexOf(B[after]!) : -1;
  if (n >= 0) return { at: at(n), del: 0, ins: now + "\n".repeat(after - b) };
  const p = before >= 0 ? L.indexOf(B[before]!) : -1;
  return p >= 0 ? { at: at(p) + L[p]!.length, del: 0, ins: "\n".repeat(b - before) + now } : null;
}

/** The person's own words for a reel that has not come out yet: the name in them follows the reciter's new one. */
export function ownWords(job: ReelJob & { description?: string | null }, tpl?: PostTemplate): string | null {
  const text = job.description ?? null, r = text === null ? null : ownReciterOf(job);
  if (text === null || !r || r.was === r.now) return text;
  const post = (name: string) => quranPost({ ...job, reciter_now: name }, "ch", tpl)?.description ?? "";
  const e = reciterEdit(text, { from: r.was, to: r.now, old: post(r.was), next: post(r.now) });
  return e && e !== "same" ? applyEdit(text, e) : text;
}

/** The marks of a Telegram caption (links, bold) after the change: the ones behind it move, the ones around it stretch. */
export function moveEntities<T extends { offset: number; length: number }>(list: readonly T[], e: Edit): T[] {
  const by = e.ins.length - e.del, end = e.at + e.del;
  return list.flatMap((x) => {
    const stop = x.offset + x.length;
    if (stop <= e.at) return [x];
    if (x.offset >= end) return [{ ...x, offset: x.offset + by }];
    if (x.offset <= e.at && stop >= end) return x.length + by > 0 ? [{ ...x, length: x.length + by }] : [];
    // A mark that covers a part of what goes away keeps only the letters that stay.
    return x.offset < e.at ? [{ ...x, length: e.at - x.offset }] : [{ ...x, offset: e.at + e.ins.length, length: stop - end }];
  });
}
