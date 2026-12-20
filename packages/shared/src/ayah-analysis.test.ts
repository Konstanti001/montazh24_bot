import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ANALYSIS_BOOK_CHARS, ANALYSIS_BOOKS, ANALYSIS_BOOKS_DEFAULT, ANALYSIS_MAX_BOOKS, ANALYSIS_PROMPT_DEFAULT, ANALYSIS_PROMPT_MAX,
  analysisBookText, analysisBooks, analysisMessage, analysisPrompt, cleanAnalysis, isQuoteBook, TAFSIR_BOOK_NOTES,
} from "./index.ts";

test("языковой разбор: книги — книги цитат с подписью, по умолчанию языковые", () => {
  for (const b of ANALYSIS_BOOKS) { assert.ok(isQuoteBook(b), b); assert.ok(TAFSIR_BOOK_NOTES[b], `подпись книги ${b}`); }
  assert.ok(ANALYSIS_BOOKS_DEFAULT.includes("al-dur-al-masun-lil-samin-al-halabi"));
  assert.ok(ANALYSIS_BOOKS_DEFAULT.length <= ANALYSIS_MAX_BOOKS);
});

test("языковой разбор: свой промпт Mi или исходный", () => {
  assert.equal(analysisPrompt(undefined), ANALYSIS_PROMPT_DEFAULT);
  assert.equal(analysisPrompt("   "), ANALYSIS_PROMPT_DEFAULT);
  assert.equal(analysisPrompt("  Мой промпт  "), "Мой промпт");
  assert.equal(analysisPrompt("я".repeat(ANALYSIS_PROMPT_MAX + 50)).length, ANALYSIS_PROMPT_MAX);
  // The starting prompt follows Mi's sample.
  for (const part of ["التفسير اللغوي", "Неочевидный смысл", "Редкая или интересная форма слова", "Скрытый или глубокий смысл", "[Тафсир: автор]", "Связь с соседними аятами", "Общий смысл аята", "Почему аят построен именно так?"]) {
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
  assert.match(m, /Не повторяй их/);
});

test("языковой разбор: ответ ИИ без разметки Markdown", () => {
  assert.equal(cleanAnalysis("## Разбор\n\n\n\n**Перевод**\n- один\n---\nдва  "), "Разбор\n\nПеревод\n* один\n⸻\nдва");
});
