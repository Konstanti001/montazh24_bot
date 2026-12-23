// «Вычитано» (Mi 2026-12-22): места, прочитанные и переведённые руками; ошибок в русском и потерянных мест быть не должно.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { arBare, isPlaceTheme, isQuoteBook, QUOTE_BOOKS, READ_PLACES, READ_SURAHS, readProblems, SURAH_AYAHS, type ReadPlace } from "./index.ts";

const DATA = new URL("../../../data/tafsir-read/", import.meta.url);
const at = (p: ReadPlace) => `${p.surah}:${p.ayah} «${p.stamp}»`;

test("каждое место: русский без ошибок в знаках, арабский есть, книга, аяты и темы настоящие", () => {
  assert.ok(READ_PLACES.length >= 3020);
  for (const p of READ_PLACES) {
    assert.deepEqual(readProblems(p), [], at(p));
    assert.ok(isQuoteBook(p.book) && QUOTE_BOOKS[p.book].lang === "ar", at(p));
    assert.ok(p.ayah >= 1 && p.to >= p.ayah && p.to <= SURAH_AYAHS[p.surah - 1]!, at(p));
    assert.ok(p.themes.every(isPlaceTheme) && new Set(p.themes).size === p.themes.length, at(p));
    assert.ok(p.at[1] >= 1 && p.at[2] >= p.at[1], at(p));
    assert.ok(!/[؛،:]$|\n/.test(p.ar), at(p));
  }
});

// Search by ayah looks at the header: a place about 80:19 filed under the group's first ayah, 80:17, is never found.
test("место стоит у того аята, о котором говорит", () => {
  for (const p of READ_PLACES) {
    const own = [...p.ru.matchAll(/\((\d+):(\d+)(?:[–-](\d+))?\)/g)].filter((m) => Number(m[1]) === p.surah);
    assert.ok(!own.length || own.some((m) => Number(m[2]) <= p.to && Number(m[3] ?? m[2]) >= p.ayah), `${at(p)}: в тексте ${own.map((m) => m[0]).join(" ")}`);
  }
});

test("подпись не повторяется в суре, и одно место книги не взято дважды", () => {
  for (const s of READ_SURAHS) {
    const list = READ_PLACES.filter((p) => p.surah === s);
    assert.equal(new Set(list.map((p) => p.stamp)).size, list.length, `сура ${s}: одинаковые подписи`);
    assert.equal(new Set(list.map((p) => `${p.book}|${arBare(p.ar)}`)).size, list.length, `сура ${s}: место взято дважды`);
  }
});

test("собранное совпадает с тем, что лежит в data/tafsir-read", () => {
  const files = readdirSync(DATA).filter((f) => f.endsWith(".txt")).map((f) => Number(f.slice(0, -4))).sort((a, b) => a - b);
  assert.deepEqual(files, READ_SURAHS);
  for (const s of files) {
    const blocks = readFileSync(new URL(`${s}.txt`, DATA), "utf8").split(/^== /m).slice(1).map((b) => {
      const lines = b.trim().split("\n");
      return { stamp: lines.find((l) => l.startsWith("# "))!.slice(2).split(" | ")[0]!.trim(), ru: lines.slice(1).filter((l) => !/^[<>#] /.test(l)).join("\n").trim() };
    });
    const built = new Map(READ_PLACES.filter((p) => p.surah === s).map((p) => [p.stamp, p.ru]));
    assert.equal(built.size, blocks.length, `сура ${s}: соберите заново — node scripts/tafsir-read.ts build ${s}`);
    for (const b of blocks) assert.equal(built.get(b.stamp), b.ru, `сура ${s} «${b.stamp}»: соберите заново`);
  }
});

test("проверка русского ловит то, что портит подпись", () => {
  const good = { stamp: "Не родил и не был рождён", ru: "Он **Вечный**.", ar: "الذي لم يلد ولم يولد", ayah: 3, to: 3, themes: ["tawhid" as const] };
  assert.deepEqual(readProblems(good), []);
  for (const [k, v] of [["stamp", "Не родил и не был рождён."], ["stamp", "не родил и не был рождён"], ["stamp", "Коротко"], ["ru", "Он Вечный."], ["ru", "Он **Вечный** - так."], ["ru", "Он \"**Вечный**\"."], ["ru", "Он **Вечный** , так."], ["ru", "Он «**Вечный**."], ["ru", "Он он **Вечный**."], ["ru", "Он **Вечный**"]] as const)
    assert.ok(readProblems({ ...good, [k]: v }).length > 0, `${k}: ${v}`);
});
