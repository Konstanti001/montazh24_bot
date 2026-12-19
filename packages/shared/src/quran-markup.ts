/**
 * Разметка Корана на отрывки «сура:от-до|название» (аз-Зухайли, подтемы QUL): разбор и поиск отрывка аята.
 * Номер темы — base + номер отрывка, у каждой разметки своя база, так все темы в одной таблице правок админа.
 */
import { SURAH_AYAHS } from "./quran.ts";

export interface MarkupSegment { surah: number; from: number; to: number; name: string }

export interface Markup {
  readonly base: number;
  readonly list: readonly MarkupSegment[];
  /** Номер темы аята (base + 1…), или 0. */
  of(surah: number, ayah: number): number;
  /** Отрывок темы n, или null. */
  segment(n: number): MarkupSegment | null;
  /** Принадлежит ли номер темы этой разметке. */
  has(n: number): boolean;
}

export function makeMarkup(raw: string, base: number): Markup {
  const list: MarkupSegment[] = raw.trim().split("\n").map((line) => {
    const [ref, name] = line.split("|") as [string, string];
    const [s, r] = ref.split(":") as [string, string];
    const [a, b] = r.split("-").map(Number) as [number, number];
    return { surah: Number(s), from: a, to: b, name };
  });
  const first: number[] = [];
  list.forEach((z, i) => { if (first[z.surah] === undefined) first[z.surah] = i; });
  const has = (n: number) => Number.isInteger(n) && n > base && n <= base + list.length;
  return {
    base, list, has,
    of(surah, ayah) {
      if (!Number.isInteger(surah) || surah < 1 || surah > 114) return 0;
      if (!Number.isInteger(ayah) || ayah < 1 || ayah > SURAH_AYAHS[surah - 1]!) return 0;
      let i = first[surah]!;
      while (i + 1 < list.length && list[i + 1]!.surah === surah && list[i + 1]!.from <= ayah) i++;
      return base + i + 1;
    },
    segment: (n) => (has(n) ? list[n - base - 1]! : null),
  };
}
