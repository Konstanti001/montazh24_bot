import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cleanSelection, composeParts, cycleBooks, cycleReserve, factoryCandidates, JUZ_STARTS, nextUnit, parseCycleSettings, partPiece, QUOTE_MODES,
  quoteSentences, readCycleSettings, rukuOf, selectionSystem, selectionUser, SURAH_AYAHS, templatePrefs, unitLabel, type TafsirQuote,
} from "./index.ts";

test("настройки цикла: значения по умолчанию, книги режима, запас", () => {
  const s = parseCycleSettings({});
  assert.equal(s.mode, "words"); assert.equal(s.step, "ruku"); assert.equal(s.maxChars, 1500); assert.equal(s.ahead, 14);
  assert.deepEqual(cycleBooks(s), [...QUOTE_MODES.words.defaults]);
  assert.deepEqual(cycleBooks({ mode: "key", books: ["tafsir-as-saadi-russian"] }), ["tafsir-as-saadi-russian"]);
  assert.equal(cycleReserve({ times: ["09:00", "21:00"], ahead: 7 }), 14);
  assert.throws(() => parseCycleSettings({ start: { surah: 108, ayah: 4 } }), "в суре 108 три аята");
  assert.throws(() => parseCycleSettings({ times: ["25:00"] }));
  assert.throws(() => parseCycleSettings({ mode: "grammar" }));
  // Старая запись с полем, которое больше не подходит: остальное сохраняется.
  const old = readCycleSettings({ mode: "nope", level: "advanced", stepN: 3 });
  assert.equal(old.mode, "words"); assert.equal(old.level, "advanced"); assert.equal(old.stepN, 3);
});

test("джузы: тридцать начал по порядку, каждое — настоящий аят", () => {
  assert.equal(JUZ_STARTS.length, 30);
  JUZ_STARTS.forEach(([s, a], i) => {
    assert.ok(a >= 1 && a <= SURAH_AYAHS[s - 1]!, `джуз ${i + 1}`);
    if (i) { const [ps, pa] = JUZ_STARTS[i - 1]!; assert.ok(s > ps || (s === ps && a > pa), `джуз ${i + 1} после ${i}`); }
  });
  assert.deepEqual(JUZ_STARTS[29], [78, 1]);
});

test("шаг цикла: по руку, по аяту, по N аятов; конец суры и конец цикла", () => {
  const ruku = { step: "ruku" as const, stepN: 1, end: null };
  const u = nextUnit({ surah: 73, ayah: 1 }, ruku)!;
  assert.equal(u.from, 1); assert.equal(rukuOf(73, u.to), rukuOf(73, 1)); assert.notEqual(rukuOf(73, u.to + 1), rukuOf(73, 1));
  assert.deepEqual(u.next, { surah: 73, ayah: u.to + 1 });
  // С середины руку — до его конца.
  assert.equal(nextUnit({ surah: 73, ayah: 3 }, ruku)!.to, u.to);
  // Последний руку суры: дальше следующая сура.
  let at = { surah: 73, ayah: 1 }, last = u;
  for (let i = 0; i < 10 && last.next && last.next.surah === 73; i++) { at = last.next; last = nextUnit(at, ruku)!; }
  assert.equal(last.to, SURAH_AYAHS[72]); assert.deepEqual(last.next, { surah: 74, ayah: 1 });
  const three = { step: "ayahs" as const, stepN: 3, end: null };
  assert.deepEqual(nextUnit({ surah: 2, ayah: 1 }, three), { surah: 2, from: 1, to: 3, next: { surah: 2, ayah: 4 } });
  assert.deepEqual(nextUnit({ surah: 108, ayah: 2 }, three), { surah: 108, from: 2, to: 3, next: { surah: 109, ayah: 1 } });
  assert.deepEqual(nextUnit({ surah: 114, ayah: 6 }, three), { surah: 114, from: 6, to: 6, next: null });
  // Конец цикла посреди шага.
  const end = { step: "ayahs" as const, stepN: 5, end: { surah: 2, ayah: 7 } };
  assert.deepEqual(nextUnit({ surah: 2, ayah: 5 }, end), { surah: 2, from: 5, to: 7, next: null });
  assert.equal(nextUnit({ surah: 2, ayah: 8 }, end), null);
  assert.equal(nextUnit({ surah: 2, ayah: 999 }, three), null);
  // Длинный руку не выходит за предел ролика.
  const long = nextUnit({ surah: 2, ayah: 1 }, { step: "ayahs", stepN: 10, end: null })!;
  assert.equal(long.to - long.from + 1, 10);
  assert.equal(unitLabel({ surah: 73, from: 1, to: 5 }), "73:1–5"); assert.equal(unitLabel({ surah: 73, from: 5, to: 5 }), "73:5");
});

const quote = (id: string, book: TafsirQuote["book"], ayah: number, ru: string, extra: Partial<TafsirQuote> = {}): TafsirQuote =>
  ({ id, book, surah: 73, ayah, tag: "lang", ru, translated: false, ...extra });

test("цитата режется на предложения дословно", () => {
  const t = "Тяжёлое слово — это Коран. Он тяжёл на весах! А что сказал Катада? «Тяжелы его законы». Конец";
  const s = quoteSentences(t);
  assert.deepEqual(s, ["Тяжёлое слово — это Коран.", "Он тяжёл на весах!", "А что сказал Катада?", "«Тяжелы его законы».", "Конец"]);
  assert.equal(s.join(" "), t);
  assert.deepEqual(quoteSentences("  "), []);
});

test("выбор ИИ: только настоящие предложения, без повторов, в пределах длины, слово только арабское", () => {
  const cands = factoryCandidates([
    quote("a", "ar-tafsir-al-tabari", 5, "Первое предложение. Второе предложение. Третье предложение.", { ar: "قول ثقيل", translated: true }),
    quote("b", "tafsir-as-saadi-russian", 5, "Одно длинное предложение о тяжести слова."),
    quote("c", "ar-tafsir-ibn-kathir", 4, "   "),
  ]);
  assert.equal(cands.length, 2, "пустая цитата не идёт в выбор");
  const reply = 'Вот: [{"q":1,"s":1,"e":2,"word":"قَوْلًا ثَقِيلًا"},{"q":1,"s":2,"e":3},{"q":2,"s":1,"e":1,"word":"слово"},{"q":9,"s":1,"e":1},{"q":2,"s":2,"e":2}]';
  const parts = cleanSelection(reply, cands, 1500);
  assert.equal(parts.length, 2);
  assert.deepEqual(parts[0], { book: "ar-tafsir-al-tabari", k: "73:5", text: "Первое предложение. Второе предложение.", word: "قَوْلًا ثَقِيلًا", tag: "lang", translated: true, ar: "قول ثقيل" });
  assert.equal(parts[1]!.word, undefined, "русское «слово» не слово аята");
  assert.equal(partPiece(parts[0]!), "«قَوْلًا ثَقِيلًا». ат-Табари: Первое предложение. Второе предложение.");
  assert.equal(composeParts(parts), `${partPiece(parts[0]!)}\n\n${partPiece(parts[1]!)}`);
  // Не входит целиком: теряет предложения с конца; то, что не входит совсем, пропускается.
  const tight = cleanSelection('[{"q":1,"s":1,"e":3},{"q":2,"s":1,"e":1}]', cands, 45);
  assert.equal(tight.length, 1); assert.equal(tight[0]!.text, "Первое предложение.");
  assert.ok(composeParts(tight).length <= 45);
  assert.deepEqual(cleanSelection("не JSON", cands, 1500), []);
  assert.deepEqual(cleanSelection('{"q":1}', cands, 1500), []);
});

test("промпт выбора: уровень, число слов, наказ владельца, нумерация предложений", () => {
  const s = parseCycleSettings({ prompt: "Только грамматика.", level: "beginner", words: 2, maxChars: 900 });
  const sys = selectionSystem(s, "Грамматика джуза Амма");
  assert.ok(sys.includes("Грамматика джуза Амма") && sys.includes("900 characters") && sys.includes("about 2 for each ayah") && sys.includes("Только грамматика.") && sys.includes("does not know Arabic"));
  assert.ok(!selectionSystem(parseCycleSettings({ words: 0 }), "x").includes("for each ayah"));
  const cands = factoryCandidates([quote("a", "ar-tafsir-al-tabari", 5, "Раз. Два.")]);
  const user = selectionUser([{ n: 5, ar: "إِنَّا سَنُلْقِي", tr: "Мы непременно ниспошлём" }], 73, cands);
  assert.ok(user.includes("[1.1] Раз.") && user.includes("[1.2] Два.") && user.includes("ат-Табари") && user.includes("5: إِنَّا سَنُلْقِي — Мы непременно ниспошлём"));
});

test("шаблон цикла не хранит то, что принадлежит одному посту", () => {
  const t = templatePrefs({ rows: [1], tafsirText: "x", tafsirFor: "y", picked: [], pin: "gold", pinFrames: { gold: { dy: 0.1 } } });
  assert.deepEqual(t, { pin: "gold", pinFrames: { gold: { dy: 0.1 } } });
});
