/**
 * «Вычитанные места» библиотеки тафсиров (Mi 2026-12-22: «ты сам это всё сделай без скриптов»): читает и переводит
 * человек или ассистент, а этот помощник только показывает книгу и сам вырезает арабский, слово в слово.
 *
 *   node scripts/tafsir-read.ts show <книга> <сура> <аят> [от-до]   предложения книги с номерами
 *   node scripts/tafsir-read.ts build [сура]…                       data/tafsir-read/*.txt → packages/shared/src/tafsir-read/
 * Книги берутся из сети один раз и лежат в ~/.cache/tafsir-read; в облачной сессии нужен NODE_USE_ENV_PROXY=1.
 *
 * Место в data/tafsir-read/<сура>.txt («@1:2-3» — текст книги к аяту 1, предложения 2–3; строки < и > обрезают край по
 * арабским словам):
 *   == tafsir-ibn-juzay 112:1-4 @1:23-27 tawhid,names
 *   < واعلم أن وصف الله
 *   # Фраза для подписи под аятом | чьи слова, если не автора книги
 *   Перевод. **Главное слово** жирным, между абзацами пустая строка.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { bookSentences, cleanBookText, isPlaceTheme, isQuoteBook, QUOTE_BOOKS, type QuoteBookId } from "../packages/shared/src/index.ts";
import { arBare, readProblems, type ReadPlace } from "../packages/shared/src/tafsir-read.ts";

const DATA = new URL("../data/tafsir-read/", import.meta.url);
const OUT = new URL("../packages/shared/src/tafsir-read/", import.meta.url);
const CACHE = join(homedir(), ".cache", "tafsir-read");
const BASES = ["https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main", "https://raw.githubusercontent.com/spa5k/tafsir_api/main"];

const books = new Map<string, { ayah: number; text: string }[]>();
async function surahOf(book: QuoteBookId, surah: number): Promise<{ ayah: number; text: string }[]> {
  const key = `${book}__${surah}.json`, file = join(CACHE, key);
  if (!books.has(key)) {
    if (!existsSync(file)) {
      let body = "";
      for (const base of BASES) {
        body = await fetch(`${base}/tafsir/${book}/${surah}.json`).then((r) => (r.ok ? r.text() : "")).catch(() => "");
        if (body) break;
      }
      if (!body) throw new Error(`книга не открылась: ${book} ${surah}`);
      mkdirSync(CACHE, { recursive: true });
      writeFileSync(file, body);
    }
    const j = JSON.parse(readFileSync(file, "utf8")) as { ayahs?: { ayah: number; text: string }[] } | { ayah: number; text: string }[];
    books.set(key, Array.isArray(j) ? j : j.ayahs ?? []);
  }
  return books.get(key)!;
}
async function textOf(book: QuoteBookId, surah: number, ayah: number): Promise<string> {
  const row = (await surahOf(book, surah)).find((r) => r.ayah === ayah);
  if (!row) throw new Error(`нет текста: ${book} ${surah}:${ayah}`);
  return cleanBookText(row.text, QUOTE_BOOKS[book].lang);
}

/** Position in `text` where the bare letters of `words` begin (or end, with `end`). */
function positionOf(text: string, words: string, end = false): number {
  const at: number[] = [];
  let bare = "";
  for (let i = 0; i < text.length; i++) for (const ch of arBare(text[i]!)) { bare += ch; at.push(i); }
  const want = arBare(words), i = !want ? -1 : end ? bare.lastIndexOf(want) : bare.indexOf(want);
  if (i < 0) throw new Error(`слова не найдены: ${words}`);
  // The quotes and brackets at the very edge stay with the words they embrace.
  if (!end) { let b = at[i]!; while (/["«“﴿(\[ ]/.test(text[b - 1] ?? "")) b--; return b; }
  let e = at[i + want.length - 1]! + 1;
  while (/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640"»”﴾)\] .]/.test(text[e] ?? "")) e++;
  return e;
}

interface Draft extends Omit<ReadPlace, "ar"> { from?: string; till?: string }
function drafts(source: string, name: string): Draft[] {
  return source.split(/^== /m).slice(1).map((block, k) => {
    const [head = "", ...lines] = block.trim().split("\n");
    const m = /^(\S+) (\d+):(\d+)(?:-(\d+))? @(\d+):(\d+)(?:-(\d+))? (\S+)$/.exec(head.trim());
    if (!m || !isQuoteBook(m[1])) throw new Error(`${name}, место ${k + 1}: не разобрано «${head}»`);
    const themes = m[8]!.split(",");
    const alien = themes.filter((t) => !isPlaceTheme(t));
    if (alien.length) throw new Error(`${name}, место ${k + 1}: нет темы ${alien.join(", ")}`);
    const d: Draft = { book: m[1], surah: +m[2]!, ayah: +m[3]!, to: +(m[4] ?? m[3]!), at: [+m[5]!, +m[6]!, +(m[7] ?? m[6]!)], themes: themes.filter(isPlaceTheme), stamp: "", ru: "" };
    const body: string[] = [];
    for (const l of lines) {
      if (l.startsWith("< ")) d.from = l.slice(2).trim();
      else if (l.startsWith("> ")) d.till = l.slice(2).trim();
      else if (l.startsWith("# ")) { const [s, by] = l.slice(2).split(" | "); d.stamp = s!.trim(); if (by) d.by = by.trim(); }
      else body.push(l);
    }
    d.ru = body.join("\n").trim().replace(/\n{3,}/g, "\n\n");
    return d;
  });
}
async function cut(d: Draft): Promise<ReadPlace> {
  const [file, a, b] = d.at, text = await textOf(d.book, d.surah, file), list = bookSentences(text);
  if (!list[a - 1] || !list[b - 1] || b < a) throw new Error(`${d.book} ${d.surah}:${file}: предложений ${list.length}, спрошено ${a}–${b}`);
  let ar = text.slice(list[a - 1]!.start, list[b - 1]!.end);
  if (d.till) ar = ar.slice(0, positionOf(ar, d.till, true));
  if (d.from) ar = ar.slice(positionOf(ar, d.from));
  const { from: _f, till: _t, ...place } = d;
  // The line breaks of the base fall in the middle of phrases; a comma or a colon at the very end leads nowhere.
  // A sentence also ends inside a source note, "﴾ [الروم: 21]": its cut-off beginning says nothing either.
  return { ...place, ar: ar.replace(/\s+/g, " ").trim().replace(/([^\s:،])\s*[[(](?:\p{L}|\p{M}|\.)*$/u, "$1").replace(/[\s؛،:]+$/, "") };
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === "show") {
  const [book, surah, ayah, range] = args;
  if (!isQuoteBook(book)) throw new Error(`нет книги ${book}`);
  const text = await textOf(book, Number(surah), Number(ayah)), list = bookSentences(text), [f = 1, l = list.length] = (range ?? "").split("-").filter(Boolean).map(Number);
  console.log(`${book} ${surah}:${ayah}, предложений ${list.length}`);
  for (const [i, s] of list.entries()) if (i + 1 >= f && i + 1 <= l) console.log(`[${i + 1}] ${text.slice(s.start, s.end).replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")}`);
} else if (cmd === "build") {
  const all = readdirSync(DATA).map((f) => /^(\d+)\.txt$/.exec(f)?.[1]).filter((x) => x !== undefined).map(Number).sort((a, b) => a - b);
  let bad = 0;
  for (const surah of args.length ? args.map(Number) : all) {
    const places: ReadPlace[] = [];
    for (const d of drafts(readFileSync(new URL(`${surah}.txt`, DATA), "utf8"), `${surah}.txt`)) {
      try { places.push(await cut(d)); } catch (e) { bad++; console.log(`${d.surah}:${d.ayah} «${d.stamp}»: ${(e as Error).message}`); }
    }
    places.sort((a, b) => a.ayah - b.ayah || b.to - a.to);
    for (const p of places) for (const x of p.surah === surah ? readProblems(p) : ["место другой суры"]) { bad++; console.log(`${p.surah}:${p.ayah} «${p.stamp}»: ${x}`); }
    writeFileSync(new URL(`${surah}.ts`, OUT), `// Собрано из data/tafsir-read/${surah}.txt: правьте там, потом node scripts/tafsir-read.ts build ${surah}\nimport type { ReadPlace } from "../tafsir-read.ts";\n\nexport const PLACES: ReadPlace[] = ${JSON.stringify(places, null, 1)};\n`);
    console.log(`сура ${surah}: мест ${places.length}`);
  }
  // Only what is already built: the list is imported by this very script.
  const built = all.filter((s) => existsSync(new URL(`${s}.ts`, OUT)));
  writeFileSync(new URL("index.ts", OUT), `// Собрано scripts/tafsir-read.ts\nimport type { ReadPlace } from "../tafsir-read.ts";\n${built.map((s) => `import { PLACES as S${s} } from "./${s}.ts";\n`).join("")}\nexport const READ_BY_SURAH: Record<number, ReadPlace[]> = { ${built.map((s) => `${s}: S${s}`).join(", ")} };\n`);
  process.exitCode = bad ? 1 : 0;
} else console.log("show или build: см. начало файла");
