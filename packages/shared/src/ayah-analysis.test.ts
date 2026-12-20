import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ANALYSIS_BOOK_CHARS, ANALYSIS_BOOKS, ANALYSIS_BOOKS_DEFAULT, ANALYSIS_MAX_BOOKS, ANALYSIS_PROMPT_DEFAULT, ANALYSIS_PROMPT_MAX,
  analysisBookText, analysisBooks, analysisMessage, analysisPrompt, analysisRefs, cleanAnalysis, expandAnalysisRefs, HADITH_BOOK, isQuoteBook, TAFSIR_BOOK_NOTES,
} from "./index.ts";

test("языковой разбор: книги — книги цитат с подписью, по умолчанию языковые", () => {
  for (const b of ANALYSIS_BOOKS) { assert.ok(b === HADITH_BOOK || isQuoteBook(b), b); assert.ok(TAFSIR_BOOK_NOTES[b], `подпись книги ${b}`); }
  // Mi 2026-12-20: три главных — Ибн Ашур, Абу Хайян, ат-Табари; сверять с Ибн Касиром; хадисы к аяту.
  for (const b of ["ar-tafseer-tahrir-al-tanwir", "al-bahr-al-muhit", "ar-tafsir-al-tabari", "ar-tafsir-ibn-kathir", HADITH_BOOK] as const) assert.ok(ANALYSIS_BOOKS_DEFAULT.includes(b), b);
  assert.ok(ANALYSIS_BOOKS_DEFAULT.length <= ANALYSIS_MAX_BOOKS);
});

test("языковой разбор: свой промпт Mi или исходный", () => {
  assert.equal(analysisPrompt(undefined), ANALYSIS_PROMPT_DEFAULT);
  assert.equal(analysisPrompt("   "), ANALYSIS_PROMPT_DEFAULT);
  assert.equal(analysisPrompt("  Мой промпт  "), "Мой промпт");
  assert.equal(analysisPrompt("я".repeat(ANALYSIS_PROMPT_MAX + 50)).length, ANALYSIS_PROMPT_MAX);
  // The starting prompt follows Mi's sample.
  for (const part of ["التفسير اللغوي", "Разбор по смысловым словосочетаниям", "Источник:", "Коран объясняет Коран", "Общий смысл аята", "Почему аят построен именно так?", "Пиши только по ним"]) {
    assert.ok(ANALYSIS_PROMPT_DEFAULT.includes(part), part);
  }
});

test("языковой разбор: книги запроса — известные, по порядку, не больше предела", () => {
  assert.deepEqual(analysisBooks(undefined), ANALYSIS_BOOKS_DEFAULT);
  assert.deepEqual(analysisBooks(["x", 5]), ANALYSIS_BOOKS_DEFAULT);
  assert.deepEqual(analysisBooks(["tafsir-al-razi", "al-bahr-al-muhit", "tafsir-al-razi"]), ["al-bahr-al-muhit", "tafsir-al-razi"]);
  assert.equal(analysisBooks([...ANALYSIS_BOOKS]).length, ANALYSIS_MAX_BOOKS);
});

test("языковой разбор: длинный текст книги режется на конце предложения", () => {
  assert.deepEqual(analysisBookText("قال. "), { text: "قال.", cut: false });
  const long = "كلمة كلمة كلمة. ".repeat(2000);
  const r = analysisBookText(long);
  assert.ok(r.cut && r.text.length <= ANALYSIS_BOOK_CHARS && r.text.endsWith("."));
});

test("языковой разбор: сообщение ИИ — аят из источника, книги и правило программы", () => {
  const m = analysisMessage({
    surah: 1, surahName: "Аль-Фатиха", ayah: 1, ar: "بِسْمِ ٱللَّهِ", tr: "Во имя Аллаха",
    around: [{ n: 2, ar: "ٱلْحَمْدُ لِلَّهِ", tr: "Хвала Аллаху" }],
    sources: [{ book: "al-dur-al-masun-lil-samin-al-halabi", text: "الباء للاستعانة." }],
  });
  assert.match(m, /Сура 1 «Аль-Фатиха», аят 1/);
  assert.match(m, /Перевод Кулиева: Во имя Аллаха/);
  assert.match(m, /ад-Дурр аль-Масун/);
  assert.match(m, /الباء للاستعانة/);
  assert.match(m, /не повторяй их/);
  assert.match(m, /\{\{39:2\}\}/);
  assert.doesNotMatch(m, /Разбор предыдущего аята/);
  const m2 = analysisMessage({ surah: 1, surahName: "Аль-Фатиха", ayah: 2, ar: "x", tr: "y", around: [], sources: [], prev: { ayah: 1, text: "Разбор басмалы" } });
  assert.match(m2, /Разбор предыдущего аята \(1\)[^\n]*\nРазбор басмалы/);
});

test("языковой разбор: аяты других сур вставляет программа из источника", () => {
  assert.deepEqual(analysisRefs("{{39:2}} и {{2:21-22}}, {{2:999}}, {{115:1}}"), [{ surah: 39, from: 2, to: 2 }, { surah: 2, from: 21, to: 22 }]);
  const ayahs = new Map([["39:2", { ar: "فَٱعْبُدِ ٱللَّهَ مُخْلِصًا", tr: "Поклоняйся же Аллаху" }]]);
  // Своей строкой: арабский текст и перевод Кулиева с названием суры.
  assert.equal(expandAnalysisRefs("Этот смысл есть и в других аятах:\n\n{{39:2}}\n\nИсточник: Ибн Касир.", ayahs),
    "Этот смысл есть и в других аятах:\n\nفَٱعْبُدِ ٱللَّهَ مُخْلِصًا\n«Поклоняйся же Аллаху» (Аз-Зумар, 39:2)\n\nИсточник: Ибн Касир.");
  // Внутри фразы: ссылка словами, текст аята следом.
  assert.equal(expandAnalysisRefs("Как сказано {{39:2}}, так и здесь.", ayahs), "Как сказано (Аз-Зумар, 39:2), так и здесь.\n\nفَٱعْبُدِ ٱللَّهَ مُخْلِصًا\n«Поклоняйся же Аллаху» (Аз-Зумар, 39:2)");
  // Нет текста — только ссылка; не аят — убирается.
  assert.equal(expandAnalysisRefs("{{2:21}}\nА {{2:999}} нет.", ayahs), "(Аль-Бакара, 2:21)\nА  нет.");
});

test("языковой разбор: ответ ИИ без разметки Markdown", () => {
  assert.equal(cleanAnalysis("## Разбор\n\n\n\n**Перевод**\n- один\n---\nдва  "), "Разбор\n\nПеревод\n* один\n⸻\nдва");
});
