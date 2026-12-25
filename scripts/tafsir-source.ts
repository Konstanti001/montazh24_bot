/**
 * Книги тафсира для помощников `tafsir-read.ts` и `topic-tafsir.ts`: текст книги из открытой базы (один раз из сети, дальше
 * из ~/.cache/tafsir-read; в облачной сессии нужен NODE_USE_ENV_PROXY=1) и место в нём по арабским словам, слово в слово.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { cleanBookText, QUOTE_BOOKS, type QuoteBookId } from "../packages/shared/src/index.ts";
import { arBare } from "../packages/shared/src/tafsir-read.ts";

const CACHE = join(homedir(), ".cache", "tafsir-read");
const BASES = ["https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main", "https://raw.githubusercontent.com/spa5k/tafsir_api/main"];

/** Файл из сети, один раз: первый адрес, который ответил. */
export async function cached(key: string, urls: readonly string[]): Promise<string> {
  const file = join(CACHE, key);
  if (!existsSync(file)) {
    let body = "";
    for (const url of urls) {
      body = await fetch(url).then((r) => (r.ok ? r.text() : "")).catch(() => "");
      if (body) break;
    }
    if (!body) throw new Error(`не открылось: ${key}`);
    mkdirSync(CACHE, { recursive: true });
    writeFileSync(file, body);
  }
  return readFileSync(file, "utf8");
}

const books = new Map<string, { ayah: number; text: string }[]>();
async function surahOf(book: QuoteBookId, surah: number): Promise<{ ayah: number; text: string }[]> {
  const key = `${book}__${surah}.json`;
  if (!books.has(key)) {
    const j = JSON.parse(await cached(key, BASES.map((base) => `${base}/tafsir/${book}/${surah}.json`))) as { ayahs?: { ayah: number; text: string }[] } | { ayah: number; text: string }[];
    books.set(key, Array.isArray(j) ? j : j.ayahs ?? []);
  }
  return books.get(key)!;
}
export async function textOf(book: QuoteBookId, surah: number, ayah: number): Promise<string> {
  const row = (await surahOf(book, surah)).find((r) => r.ayah === ayah);
  if (!row) throw new Error(`нет текста: ${book} ${surah}:${ayah}`);
  return cleanBookText(row.text, QUOTE_BOOKS[book].lang);
}

/** Position in `text` where the bare letters of `words` begin (or end, with `end`), not before `after`. */
export function positionOf(text: string, words: string, end = false, after = -1): number {
  const at: number[] = [];
  let bare = "";
  for (let i = 0; i < text.length; i++) for (const ch of arBare(text[i]!)) { bare += ch; at.push(i); }
  // With `after` the first such words from there on are meant, not the last ones of the text.
  const from = after < 0 ? 0 : at.findIndex((x) => x >= after);
  const want = arBare(words), i = !want || from < 0 ? -1 : end && after < 0 ? bare.lastIndexOf(want) : bare.indexOf(want, from);
  if (i < 0) throw new Error(`слова не найдены: ${words}`);
  // The quotes and brackets at the very edge stay with the words they embrace.
  if (!end) { let b = at[i]!; while (/["«“﴿(\[ ]/.test(text[b - 1] ?? "")) b--; return b; }
  let e = at[i + want.length - 1]! + 1;
  while (/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640"»”﴾)\] .]/.test(text[e] ?? "")) e++;
  return e;
}
/** The line breaks of the base fall in the middle of phrases; a comma or a colon at the very end leads nowhere. */
export const oneLine = (ar: string): string => ar.replace(/\s+/g, " ").trim().replace(/([^\s:،])\s*[[(](?:\p{L}|\p{M}|\.)*$/u, "$1").replace(/[\s؛،:]+$/, "");
