import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cleanSelection, composeParts, readNeedsSense, surahFitsReel, ayahsByArabic, cleanAyahPick, arPlain, questionTheme, talkChars, ONCE_TALKS, cycleBooks, cycleReserve, factoryCandidates, JUZ_STARTS, nextUnit, parseCycleSettings, partPiece, QUOTE_BOOKS, QUOTE_MODES,
  quoteSentences, readCycleSettings, themeHints, reelChars, cleanThemes, reciteSec, themeChars, themeLines, themesSystem, themesUser, byCycleTags, fitPost, notebookChars, writeSystem, writeUser, rukuOf, selectionSystem, selectionUser, SURAH_AYAHS, templatePrefs, unitLabel, type TafsirQuote,
  BOOK_STRENGTHS, cleanHadithPick, plainRu, writerText,
  autoChars, isAutoSize, LESSON_BOOKS, pieceTag, proofInfo, selectionRefs, sourceLabel, sourceTitle, withRefs, type FactoryPart,
} from "./index.ts";

test("настройки цикла: значения по умолчанию, книги режима, запас", () => {
  const s = parseCycleSettings({});
  assert.equal(s.mode, "sense"); assert.equal(s.step, "themes"); assert.equal(s.maxChars, 1500); assert.equal(s.ahead, 7);
  assert.equal(s.tafsir, null, "тафсир в описании по нашим настройкам, пока их не меняли");
  assert.deepEqual(cycleBooks(s), [...QUOTE_MODES.sense.defaults, ...LESSON_BOOKS], "вместе с книгами причин ниспослания и пользы (Mi 2026-12-22)");
  assert.deepEqual(cycleBooks({ ...s, lessonBooks: [] }), [...QUOTE_MODES.sense.defaults], "их можно снять");
  assert.deepEqual(cycleBooks({ ...s, mode: "words" }), [...QUOTE_MODES.words.defaults], "слова и грамматика идут без них");
  assert.ok(cycleBooks({ ...s, mode: "words", once: { question: "что", talk: 0 } }).includes("tadabbur-wa-amal"), "разовый ролик всегда идёт по связке");
  assert.deepEqual(cycleBooks({ mode: "key", books: ["tafsir-as-saadi-russian"] }), ["tafsir-as-saadi-russian"]);
  assert.equal(cycleReserve({ times: ["09:00", "21:00"], ahead: 7 }), 14);
  assert.throws(() => parseCycleSettings({ start: { surah: 108, ayah: 4 } }), "в суре 108 три аята");
  assert.throws(() => parseCycleSettings({ times: ["25:00"] }));
  assert.throws(() => parseCycleSettings({ mode: "grammar" }));
  // Старая запись с полем, которое больше не подходит: остальное сохраняется.
  const old = readCycleSettings({ mode: "nope", level: "advanced", stepN: 3 });
  assert.equal(old.mode, "sense"); assert.equal(old.level, "advanced"); assert.equal(old.stepN, 3);
});

test("роликов в день от одного до пяти (Mi 2026-12-24: «там надо сделать выбор»): по умолчанию один, запас растёт вместе с числом", async () => {
  const { PER_DAY_MAX } = await import("./factory.ts");
  assert.equal(PER_DAY_MAX, 5);
  assert.deepEqual(parseCycleSettings({}).times, ["12:00"], "сам тред выпускает один ролик в день");
  const five = parseCycleSettings({ times: ["20:00", "08:00", "11:00", "14:00", "17:00"], ahead: 3 });
  assert.deepEqual(five.times, ["08:00", "11:00", "14:00", "17:00", "20:00"], "по порядку дня");
  assert.equal(cycleReserve(five), 15, "запас на три дня — пятнадцать роликов");
  assert.throws(() => parseCycleSettings({ times: ["08:00", "10:00", "12:00", "14:00", "16:00", "18:00"] }), "больше пяти нельзя");
  // «Пробный ролик» (Mi 2026-12-24): один ролик, сколько бы ни стояло в расписании; сам тред пробным не становится.
  assert.equal(parseCycleSettings({}).trial, false);
  assert.equal(cycleReserve({ ...five, trial: true }), 1);
  assert.throws(() => parseCycleSettings({ times: [] }));
  // Одинаковое время дважды — один выход: расписание ставит на него один ролик, и запас считается по нему же.
  const twice = parseCycleSettings({ times: ["12:00", "12:00"], ahead: 3 });
  assert.deepEqual([twice.times, cycleReserve(twice)], [["12:00"], 3]);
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
  // «Чтение по руку» (Mi 2026-12-20): всегда руку, а короткая сура с первого аята — целиком одним роликом.
  const read = { step: "ayahs" as const, stepN: 3, end: null, read: true };
  assert.deepEqual(nextUnit({ surah: 73, ayah: 1 }, read), u, "шаг «по 3 аята» у чтения не действует: идёт руку");
  assert.deepEqual(nextUnit({ surah: 73, ayah: 1 }, read, true), { surah: 73, from: 1, to: 20, next: { surah: 74, ayah: 1 } });
  assert.equal(nextUnit({ surah: 73, ayah: u.to + 1 }, read, true)!.from, u.to + 1, "с середины суры — только руку");
  assert.ok(surahFitsReel(150, 20)); assert.ok(!surahFitsReel(200, 20)); assert.ok(!surahFitsReel(100, 40), "больше 30 аятов в ролик не входит");
  assert.ok(readNeedsSense(30)); assert.ok(!readNeedsSense(60));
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
  assert.deepEqual(parts[0], { book: "ar-tafsir-al-tabari", pid: "a", k: "73:5", text: "Первое предложение. Второе предложение.", word: "قَوْلًا ثَقِيلًا", tag: "lang", translated: true, ar: "قول ثقيل" });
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
  const s = parseCycleSettings({ mode: "words", prompt: "Только грамматика.", level: "beginner", words: 2, maxChars: 900 });
  const sys = selectionSystem(s, "Грамматика джуза Амма");
  assert.ok(sys.includes("Грамматика джуза Амма") && sys.includes("900 characters") && sys.includes("about 2 for each ayah") && sys.includes("Только грамматика.") && sys.includes("does not know Arabic"));
  assert.ok(!selectionSystem(parseCycleSettings({ words: 0 }), "x").includes("for each ayah"));
  const cands = factoryCandidates([quote("a", "ar-tafsir-al-tabari", 5, "Раз. Два.")]);
  const user = selectionUser([{ n: 5, ar: "إِنَّا سَنُلْقِي", tr: "Мы непременно ниспошлём" }], 73, cands);
  assert.ok(user.includes("[1.1] Раз.") && user.includes("[1.2] Два.") && user.includes("ат-Табари") && user.includes("5: إِنَّا سَنُلْقِي — Мы непременно ниспошлём"));
});

test("«Суть и доводы» (Mi 2026-12-20): сначала суть аятов, потом доводы, что бы ни ответил ИИ", () => {
  const sense = selectionSystem(parseCycleSettings({ words: 1 }), "Смыслы");
  assert.ok(["Build the commentary as ONE short story", "THE SCENE. Look for it first", "THE ANSWER.", "WHAT MAKES IT FELT.", "THE HADITH.", "THE BENEFIT.", "find the ONE find"].every((x) => sense.includes(x)) && sense.includes('"point":true'));
  assert.ok(sense.includes("the point rests on: at most about 1 for each ayah") && !sense.includes("Go in the order of the ayahs. Do not"), "порядок задаёт режим, а не номера аятов");
  const words = selectionSystem(parseCycleSettings({ mode: "words" }), "Слова");
  assert.ok(!words.includes('"point"') && words.includes("Go in the order of the ayahs."), "прежние режимы идут по аятам");
  assert.ok(QUOTE_MODES.sense.focus.includes("WHY it is said so") && QUOTE_MODES.sense.focus.includes("as the Arabs understood it"));
  const cands = factoryCandidates([
    quote("a", "ar-tafsir-al-tabari", 5, "Тяжёлое значит весомое. Так говорили арабы."),
    quote("b", "ar-tafseer-tahrir-al-tanwir", 2, "Ночное стояние велено, потому что предстоит тяжёлое слово. Ночь укрепляет сердце для дел дня."),
  ]);
  // ИИ назвал суть второй: программа всё равно ставит её первой.
  const parts = cleanSelection('[{"q":1,"s":1,"e":2,"word":"قَوْلًا ثَقِيلًا"},{"q":2,"s":1,"e":2,"point":true}]', cands, 1500);
  assert.deepEqual(parts.map((p) => [p.book, p.point]), [["ar-tafseer-tahrir-al-tanwir", true], ["ar-tafsir-al-tabari", undefined]]);
  assert.ok(composeParts(parts).startsWith("Ибн Ашур: Ночное стояние велено"));
  // Места мало: суть входит первой, довод, который не поместился, пропускается.
  const tight = cleanSelection('[{"q":1,"s":1,"e":2},{"q":2,"s":1,"e":1,"point":true}]', cands, 80);
  assert.equal(tight.length, 1); assert.equal(tight[0]!.point, true);
  assert.equal(cleanSelection('[{"q":1,"s":1,"e":1,"point":"yes"}]', cands, 1500)[0]!.point, undefined, "суть только по точной отметке");
});

test("«Суть и доводы»: в связке несколько тем — блоки по порядку, в каждом суть первой (Mi 2026-12-20)", () => {
  const sys = selectionSystem(parseCycleSettings({}), "Смыслы");
  assert.ok(sys.includes("Often all the ayahs share ONE point") && sys.includes("make a block for each theme") && sys.includes('"g":1'));
  assert.ok(QUOTE_MODES.sense.focus.includes("why they stand in this order") && QUOTE_MODES.sense.focus.includes("a matter of creed that people dispute"));
  assert.ok(QUOTE_MODES.sense.tags.includes("order") && QUOTE_MODES.sense.tags.includes("aqida"));
  const cands = factoryCandidates([
    quote("a", "ar-tafsir-al-tabari", 30, "Халиф значит преемник. Так понимали арабы."),
    quote("b", "ar-tafseer-tahrir-al-tanwir", 30, "Рассказ об Адаме идёт после слов о сотворении земли. Порядок показывает, для кого она создана."),
    quote("c", "ar-tafseer-al-qurtubi", 34, "Аят — довод против тех, кто отрицает это. Иблис ослушался по своей воле."),
    quote("d", "tafsir-al-razi", 34, "Поклон был приветствием. Об этом сказали сподвижники."),
  ]);
  // ИИ перемешал куски: суть второго блока названа первой, суть первого — последней.
  const reply = '[{"q":3,"s":1,"e":2,"g":2,"point":true},{"q":1,"s":1,"e":2,"g":1,"word":"خَلِيفَةً"},{"q":4,"s":1,"e":2,"g":2},{"q":2,"s":1,"e":2,"g":1,"point":true}]';
  const parts = cleanSelection(reply, cands, 1500);
  assert.deepEqual(parts.map((p) => [p.g, p.point === true, QUOTE_BOOKS[p.book!].title]), [[1, true, "Ибн Ашур"], [1, false, "ат-Табари"], [2, true, "аль-Куртуби"], [2, false, "ар-Рази"]]);
  // Одна суть на все аяты: номера блока в кусках нет.
  assert.equal(cleanSelection('[{"q":2,"s":1,"e":1,"g":1,"point":true},{"q":1,"s":1,"e":1,"g":1}]', cands, 1500)[0]!.g, undefined);
  // Места мало: полный первый блок важнее второго.
  const tight = cleanSelection(reply, cands, 190);
  assert.deepEqual(tight.map((p) => p.g), [1, 1]);
  // Номер блока не число или вне пределов: кусок идёт в первый блок, порядок ИИ сохраняется.
  assert.deepEqual(cleanSelection('[{"q":1,"s":1,"e":1,"g":"x"},{"q":2,"s":1,"e":1,"g":77}]', cands, 1500).map((p) => QUOTE_BOOKS[p.book!].title), ["ат-Табари", "Ибн Ашур"]);
});

test("шаблон цикла не хранит то, что принадлежит одному посту", () => {
  const t = templatePrefs({ rows: [1], tafsirText: "x", tafsirFor: "y", picked: [], pin: "gold", pinFrames: { gold: { dy: 0.1 } } });
  assert.deepEqual(t, { pin: "gold", pinFrames: { gold: { dy: 0.1 } } });
});

test("три шага (Mi 2026-12-20): темы цикла, запас блокнота, наказ писателю, текст без разметки в пределах длины", () => {
  assert.deepEqual(parseCycleSettings({}).tags, []);
  assert.deepEqual(readCycleSettings({ tags: ["lang", "нет такой"] }).tags, [], "чужая тема — настройка по умолчанию");
  assert.deepEqual(parseCycleSettings({ tags: ["lang", "nuzul"] }).tags, ["lang", "nuzul"]);
  const list = [{ tag: "lang", n: 1 }, { tag: "nuzul", n: 2 }, { n: 3 }];
  assert.deepEqual(byCycleTags(list, []).map((x) => x.n), [1, 2, 3]);
  assert.deepEqual(byCycleTags(list, ["nuzul"]).map((x) => x.n), [2]);
  assert.equal(notebookChars(1500), 3750); assert.equal(notebookChars(300), 2500); assert.equal(notebookChars(6000), 6000);
  const sel = selectionSystem(parseCycleSettings({ tags: ["nuzul"] }), "x", 3750);
  assert.ok(sel.includes("notebook") && sel.includes("3750 characters") && sel.includes("Причина ниспослания"));
  const w = writeSystem(parseCycleSettings({ prompt: "Про ночь.", level: "advanced" }), "Смыслы");
  assert.ok(w.startsWith("You write the commentary") && w.includes("«Смыслы»") && w.includes("ONLY from this notebook") && w.includes("Про ночь.") && w.includes("advanced") && w.includes("1500 characters"));
  const u = writeUser([{ n: 1, ar: "يَا أَيُّهَا", tr: "О" }], 73, [{ book: "ar-tafsir-al-tabari", k: "73:1", text: "Раз.", point: true }, { note: true, k: "73:1", text: "Моё." }]);
  assert.ok(u.includes("1. ат-Табари · к аяту 1 · суть\nРаз.") && u.includes("2. Заметка владельца · к аяту 1\nМоё."));
  assert.equal(fitPost("## Суть\n\n**Ночь** — время.\n\n\n\n- Довод.", 100), "Суть\n\nНочь — время.\n\nДовод.");
  const long = fitPost("Первая мысль. Вторая мысль длиннее. Третья мысль не войдёт.", 40);
  assert.equal(long, "Первая мысль. Вторая мысль длиннее.");
});

test("разбор руку на темы (Mi 2026-12-20): темы покрывают руку по порядку, короткая тема расширяется, ролик до 3 минут", () => {
  const sec = () => 6;
  const u = { from: 1, to: 30 };
  const t = cleanThemes('Вот: [{"from":1,"to":5,"title":"Весть","focus":"Почему спрашивают"},{"from":6,"to":16,"title":"Мир вокруг человека","focus":"Знамения"},{"from":17,"to":30,"title":"День суда","focus":"Ад"}]', u, sec);
  assert.deepEqual(t.map((x) => [x.from, x.to, x.title, x.wide]), [[1, 5, "Весть", true], [6, 16, "Мир вокруг человека", true], [17, 30, "День суда", false]]);
  // Дыры и наложения чинятся: первая тема с начала руку, следующая — со следующего аята, хвост — к последней.
  const fixed = cleanThemes('[{"from":3,"to":8,"title":"A"},{"from":5,"to":20,"title":"B"},{"to":99,"title":"C"}]', u, sec);
  assert.deepEqual(fixed.map((x) => [x.from, x.to]), [[1, 8], [9, 30]]);
  // Ответа нет — одна тема на всё (не больше 30 аятов).
  assert.deepEqual(cleanThemes("не понял", { from: 1, to: 7 }, sec).map((x) => [x.from, x.to, x.title, x.wide]), [[1, 7, "", true]]);
  assert.deepEqual(cleanThemes("[]", { from: 1, to: 40 }, sec).map((x) => [x.from, x.to]), [[1, 30], [31, 40]]);
  // Время: чтец + текст ≤ 3 минут, но не больше длины из настроек.
  assert.equal(themeChars(30, 1500), 1500); assert.equal(themeChars(120, 6000), 770); assert.equal(themeChars(200, 1500), 300);
  assert.ok(reciteSec("إِنَّا أَنزَلْنَاهُ") > 1.2);
  assert.ok(themesSystem({ prompt: "Акцент на акыде.", level: "mid" }, "Смыслы").includes("Акцент на акыде.") && themesSystem({ prompt: "", level: "mid" }, "x").includes("180 seconds"));
  assert.ok(themesUser(78, [{ n: 1, ar: "عَمَّ يَتَسَاءَلُونَ", tr: "О чём они спрашивают" }]).includes("1 · "));
  assert.deepEqual(themeLines(undefined), []);
  assert.ok(themeLines(t[0]).join(" ").includes("«Весть»") && themeLines(t[0]).join(" ").includes("widen"));
  assert.ok(themeLines(t[2]).join(" ").includes("only the main point"));
});

test("разбор руку смотрит наши разметки (Mi 2026-12-20): руку, подтемы, аз-Зухайли; ИИ отмечает, что поменял", () => {
  const h = themeHints({ surah: 78, from: 1, to: 30 });
  assert.deepEqual(h.map((x) => [x.src, x.from, x.to]), [["руку", 1, 30], ["своя", 1, 5], ["своя", 6, 16], ["своя", 17, 20], ["своя", 21, 30], ["аз-Зухайли", 1, 16], ["аз-Зухайли", 17, 30]]);
  assert.equal(themeHints({ surah: 78, from: 1, to: 30 }, new Map([[20000 + 1 + h.length * 0, "x"]])).length, 7);
  assert.deepEqual(themeHints({ surah: 7, from: 127, to: 129 }).slice(0, 2).map((x) => [x.src, x.from, x.to]), [["руку", 127, 129], ["подтема", 127, 129]], "где нашего деления нет — QUL");
  const u = themesUser(78, [{ n: 1, ar: "عَمَّ", tr: "О чём" }], h);
  assert.ok(u.includes("Наши разметки этого руку:") && u.includes("аз-Зухайли 1–16: Великая весть"));
  assert.ok(themesSystem({ prompt: "", level: "mid" }, "x").includes("keep | rename | split | join | new"));
  const t = cleanThemes('[{"from":1,"to":16,"title":"«Великая весть»","focus":"…","change":"split"},{"from":17,"to":30,"title":"День решения","change":"что-то"}]', { from: 1, to: 30 }, () => 6);
  assert.deepEqual(t.map((x) => [x.title, x.change]), [["Великая весть", "split"], ["День решения", undefined]]);
  assert.equal(reelChars(1, 30), 350); assert.equal(reelChars(2, 30), 1190); assert.equal(reelChars(3, 200), 300);
});

test("разовый ролик: все аяты одним постом, вопрос — тема ролика, длина разъяснения в секундах", () => {
  const s = parseCycleSettings({ start: { surah: 73, ayah: 1 }, end: { surah: 73, ayah: 5 }, step: "ayahs", once: { question: " что такое قَوْلًا ثَقِيلًا ", talk: 90 } });
  assert.equal(s.once!.question, "что такое قَوْلًا ثَقِيلًا");
  assert.deepEqual(nextUnit(s.start, s), { surah: 73, from: 1, to: 5, next: null });
  // Не длиннее 30 аятов и конца суры.
  assert.equal(nextUnit({ surah: 2, ayah: 1 }, { ...s, end: { surah: 2, ayah: 100 } })!.to, 30);
  assert.equal(parseCycleSettings({}).once, null, "у цикла разового вопроса нет");
  assert.throws(() => parseCycleSettings({ once: { question: "  ", talk: 90 } }));
  assert.deepEqual([...ONCE_TALKS], [30, 60, 90, 120, 180]);
  assert.equal(talkChars(90), 1260); assert.equal(talkChars(10), 300);
  const t = questionTheme("что такое قَوْلًا ثَقِيلًا", 1, 5);
  assert.equal(t.ask, true); assert.equal(t.wide, true);
  const lines = themeLines(t).join("\n");
  assert.ok(lines.includes("answers the owner's question") && lines.includes("«что такое قَوْلًا ثَقِيلًا»") && !lines.includes("theme of the ruku"));
  const w = writeSystem({ prompt: "", level: "mid", maxChars: 1260 }, "Разовый", t);
  assert.ok(w.includes("does not cancel the scene") && w.includes("begin with the answer in essence") && !w.includes("what these ayahs are about"));
  assert.ok(writeSystem({ prompt: "", level: "mid", maxChars: 1260 }, "Цикл").includes("what these ayahs are about"));
});

test("«Найти в тафсирах»: аяты вопроса по арабскому слову без огласовок, номера от ИИ только из поста (Mi 2026-12-20)", () => {
  const ayahs = [{ n: 4, ar: "أَوْ زِدْ عَلَيْهِ وَرَتِّلِ ٱلْقُرْءَانَ تَرْتِيلًا" }, { n: 5, ar: "إِنَّا سَنُلْقِى عَلَيْكَ قَوْلًا ثَقِيلًا" }];
  assert.deepEqual(ayahsByArabic("что такое قولا ثقيلا", ayahs), [5]);
  assert.deepEqual(ayahsByArabic("что такое قَوْلًا ثَقِيلًا", ayahs), [5]);
  assert.deepEqual(ayahsByArabic("что значит алиф лям мим", ayahs), [], "без арабского — решает ИИ");
  assert.equal(arPlain("ٱلْقُرْءَانَ"), "القرءان");
  assert.deepEqual(cleanAyahPick("1, 3, 3, 99", [1, 2, 3, 4, 5]), [1, 3]);
  assert.deepEqual(cleanAyahPick("1,2,3,4", [1, 2, 3, 4]), [1, 2, 3], "не больше трёх аятов");
});

test("связка (Mi 2026-12-22): причина ниспослания → суть → доводы → размышление; места мало — уходит довод, а не польза", () => {
  const q = (id: string, tag: TafsirQuote["tag"], ru: string) => ({ ...quote(id, "ar-tafsir-ibn-kathir", 1, ru), tag });
  const cands = factoryCandidates([
    q("l", "lesson", "Урок: кому тяжело днём, тот ищет силы ночью в молитве."),
    q("p", "why", "Ночная молитва велена, потому что впереди тяжёлое слово."),
    q("w", "word", "Слово «муззаммиль» значит закутавшийся в одежду, так говорили арабы."),
    q("n", "nuzul", "Передают, что курайшиты назвали его колдуном, и он закутался."),
  ]);
  assert.ok(selectionUser([], 73, cands).includes("к аяту 1 · Причина ниспослания") && selectionUser([], 73, cands).includes("к аяту 1 · Назидание"), "ИИ видит тему каждого места");
  const reply = '[{"q":1,"s":1,"e":1},{"q":2,"s":1,"e":1,"point":true},{"q":3,"s":1,"e":1},{"q":4,"s":1,"e":1}]';
  assert.deepEqual(cleanSelection(reply, cands, 1500).map((p) => p.tag), ["nuzul", "why", "word", "lesson"]);
  assert.deepEqual(cleanSelection(reply, cands, 230).map((p) => p.tag), ["nuzul", "why", "lesson"], "довод не поместился");
  // Режим без сути («Слова и грамматика») идёт в порядке ИИ.
  assert.deepEqual(cleanSelection('[{"q":1,"s":1,"e":1},{"q":4,"s":1,"e":1}]', cands, 1500).map((p) => p.tag), ["lesson", "nuzul"]);
  const parts = cleanSelection(reply, cands, 1500);
  const ref: FactoryPart = { src: "quran:54:17", pid: "quran:54:17", k: "73:1", text: "Мы облегчили Коран для поминания.", tag: "quran" };
  assert.deepEqual(withRefs(parts, [ref]).map((p) => p.tag), ["nuzul", "why", "word", "quran", "lesson"], "другой аят — довод, встаёт перед пользой");
  const user = writeUser([], 73, withRefs(parts, [ref]));
  assert.ok(user.includes("к аяту 1 · причина ниспослания") && user.includes("· суть\n") && user.includes("· размышление\n"));
  assert.ok(user.includes("Другой аят Корана, сура «Аль-Камар», аят 17 (перевод дословно)"), user);
  assert.deepEqual(["nuzul", "lesson", "lang", undefined].map((t) => pieceTag(t)), ["Причина ниспослания", "Размышление", "Язык", ""]);
});

test("наказ для текста (Mi 2026-12-22): связка, одна находка, слово сначала по-арабски, размышление, а не философия", () => {
  const w = writeSystem({ prompt: "", level: "mid", maxChars: 1260 }, "Цикл");
  for (const x of ["1. The scene.", "2. The answer", "3. What makes it felt.", "4. The reflection (размышление, تدبر)", "never guess one", "What kills it: a lecture", "never give it as the speech of Allah", "Choose the ONE find", "FIRST write it in Arabic exactly as it stands in the ayah", "THEN say where it stands", "Do not list opinions", "«Передают, что…»"]) assert.ok(w.includes(x), x);
  assert.ok(w.indexOf("1. The scene.") < w.indexOf("2. The answer") && w.indexOf("3. What makes it felt.") < w.indexOf("4. The reflection"));
  // Длина: точная, короткая и «Авто» (сколько нужно теме, без сжатия).
  assert.ok(w.includes("from 1008 to 1260 characters"));
  assert.ok(writeSystem({ prompt: "", level: "mid", maxChars: 420 }, "Цикл").includes("Leave out the proof before you leave out the reflection"));
  const auto = writeSystem({ prompt: "", level: "mid", maxChars: 1680, auto: true }, "Цикл");
  assert.ok(auto.includes("as much as this theme needs") && auto.includes("Do not squeeze") && auto.includes("Choose one of three sizes") && auto.includes("the size and why a smaller one is not enough") && !auto.includes("the owner chose about"));
});

test("у каждой книги своя сильная сторона (Mi 2026-12-22): ИИ видит её для книг поста, аль-Бикаи среди книг по умолчанию", () => {
  const s = parseCycleSettings({});
  assert.ok(cycleBooks(s).includes("nazam-al-durar-al-biqa-i"));
  const sys = selectionSystem({ ...s, books: cycleBooks(s) }, "Смыслы", 3150);
  assert.ok(sys.includes("Where each book is strongest: Ибн Ашур: the answer") && sys.includes("аль-Бикаи: the answer and the benefit") && sys.includes("Ибн Касир: the scene"));
  assert.ok(!selectionSystem({ ...s, books: ["tafsir-as-saadi-russian"] }, "x").includes("Ибн Ашур:"), "только книги этого поста");
  assert.ok(!selectionSystem({ ...s, mode: "words", books: cycleBooks(s) }, "x").includes("Where each book is strongest"), "«Слова и грамматика» идут по-прежнему");
  assert.ok(selectionSystem(s, "x", 3150, questionTheme("о чём эти аяты", 1, 5)).includes("The scene and the benefit belong to the answer"));
  for (const id of Object.keys(BOOK_STRENGTHS)) assert.ok(Object.hasOwn(QUOTE_BOOKS, id), id);
});

test("ответ писателя: план в ролик не идёт, текст без меток берётся целиком", () => {
  assert.equal(writerText("<plan>находка: 1; сцена: 2</plan>\n<text>\nПервая мысль.\n\nВторая.\n</text>"), "Первая мысль.\n\nВторая.");
  assert.equal(writerText("<plan>находка</plan>\nТекст без меток."), "Текст без меток.");
  assert.equal(writerText("Просто текст."), "Просто текст.");
  assert.equal(writerText("<plan>план</plan><text>Оборванный ответ."), "Оборванный ответ.");
  assert.equal(writerText("<plan>только план, ответ оборвался"), "", "план вместо текста в ролик не попадёт");
});

test("хадисы к аятам: из многих ИИ называет подходящие номера, выдуманные отбрасываются", () => {
  assert.deepEqual(cleanHadithPick('Вот: {"take":[4,1,4,99,0]}', 12), { take: [3, 0], more: [] });
  assert.deepEqual(cleanHadithPick('{"take":[1,2,3,4,5,6,7,8],"more":[]}', 12)!.take, [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(cleanHadithPick('{"take":[]}', 12), { take: [], more: [] }, "ни один не подходит");
  assert.equal(cleanHadithPick("не знаю", 12), null);
  // Названные по номеру: только аль-Бухари и Муслим, с проверочным словом, не больше трёх.
  assert.deepEqual(cleanHadithPick('{"take":[],"more":[{"h":"Bukhari:1142","words":["Узлы","он","шайтан"]},{"h":"bukhari:1142","words":["узел"]},{"h":"tirmidhi:5","words":["ночь"]},{"h":"bukhari:2","words":[]},{"h":"bukhari:3","word":"ночь"},{"h":"muslim:746a","words":["нрав","нравом"]}]}', 0)!.more,
    [{ id: "hadith:bukhari:1142", words: ["узлы", "шайтан"] }, { id: "hadith:muslim:746a", words: ["нрав", "нравом"] }]);
  assert.equal(plainRu("Узлы, развяжутся: ВСЁ!"), "узлы развяжутся все");
});

test("длина «Авто»: у разового ролика до полутора минут речи, у треда — остаток трёх минут", () => {
  const once = parseCycleSettings({ once: { question: "что", talk: 0 } });
  assert.equal(once.once!.talk, 0);
  assert.equal(isAutoSize(once), true); assert.equal(isAutoSize(once, 60), false);
  assert.equal(autoChars(once, 30), 90 * 14);
  const cycle = parseCycleSettings({});
  assert.equal(isAutoSize(cycle), true); assert.equal(isAutoSize(cycle, 2), false); assert.equal(isAutoSize(cycle, 0), true);
  assert.equal(autoChars(cycle, 60), themeChars(60, cycle.maxChars));
  assert.equal(isAutoSize(parseCycleSettings({ read: true })), false, "у чтения по руку разъяснение своё, короткое");
});

test("хадис и другой аят в блокноте: имя берётся из номера, выдуманный номер ничего не значит", () => {
  assert.equal(sourceTitle({ src: "hadith:bukhari:1142" }), "аль-Бухари, № 1142");
  assert.equal(sourceLabel({ src: "hadith:muslim:746a" }), "Достоверный хадис, Муслим, № 746a");
  assert.equal(sourceTitle({ src: "quran:54:17" }), "Коран 54:17");
  assert.equal(sourceTitle({ book: "ar-tafsir-ibn-kathir" }), "Ибн Касир");
  for (const id of ["hadith:tirmidhi:1", "hadith:bukhari:0x1", "quran:115:1", "quran:112:5", "quran:0:1", "x", undefined]) assert.equal(proofInfo(id), null, String(id));
  // Аяты, которые назвал ИИ: только настоящие, не из этого ролика, не больше двух.
  const post = { surah: 73, from: 1, to: 5 };
  assert.deepEqual(selectionRefs('[{"q":1,"s":1,"e":1},{"ref":"54:17"},{"ref":"73:3"},{"ref":"200:1"},{"ref":"2:45"},{"ref":"2:46"}]', post), ["54:17", "2:45"]);
  assert.deepEqual(selectionRefs("не JSON", post), []);
});

test("нарезка треда чтения (Mi 2026-12-23): по руку, по темам аз-Зухайли или по N аятов; автомонтаж выключен, проверка включена", () => {
  const s = parseCycleSettings({});
  assert.deepEqual([s.cut, s.auto, s.check, s.reciter], ["ruku", false, true, null]);
  const read = { step: "ruku" as const, stepN: 1, end: null, read: true };
  // «По темам»: отрывки аз-Зухайли, ИИ не нужен. Ан-Наба: 1–16, 17–30, 31–36, 37–40.
  const themes = { ...read, cut: "themes" as const };
  assert.deepEqual(nextUnit({ surah: 78, ayah: 1 }, themes), { surah: 78, from: 1, to: 16, next: { surah: 78, ayah: 17 } });
  assert.deepEqual(nextUnit({ surah: 78, ayah: 17 }, themes), { surah: 78, from: 17, to: 30, next: { surah: 78, ayah: 31 } });
  assert.deepEqual(nextUnit({ surah: 78, ayah: 37 }, themes), { surah: 78, from: 37, to: 40, next: { surah: 79, ayah: 1 } });
  // «По N аятов»: короткая сура целиком не берётся, шаг держится.
  const two = { ...read, cut: "ayahs" as const, stepN: 2 };
  assert.deepEqual(nextUnit({ surah: 112, ayah: 1 }, two, true), { surah: 112, from: 1, to: 2, next: { surah: 112, ayah: 3 } });
  // «По руку» и «по темам»: короткая сура одним роликом.
  assert.equal(nextUnit({ surah: 112, ayah: 1 }, themes, true)!.to, 4);
  assert.equal(nextUnit({ surah: 1, ayah: 1 }, { ...read, cut: "ruku" as const }, true)!.to, 7);
  // Прежние треды чтения (без `cut`) идут по руку, как шли.
  assert.deepEqual(nextUnit({ surah: 78, ayah: 1 }, read), nextUnit({ surah: 78, ayah: 1 }, { ...read, cut: "ruku" as const }));
});

test("тред «по темам» (Mi 2026-12-24): одна короткая тема — один ролик, с правками тем из приложения; короткая сура тоже по темам", async () => {
  const { topicAt } = await import("./factory.ts");
  const read = { step: "ruku" as const, stepN: 1, end: null, read: true, cut: "topics" as const };
  // Ан-Наба в нашем делении: 1–5, 6–16, 17–20, 21–30, 31–36, 37–40.
  const walk: [number, number][] = [];
  let at: { surah: number; ayah: number } | null = { surah: 78, ayah: 1 };
  while (at && at.surah === 78) { const step: { from: number; to: number; next: { surah: number; ayah: number } | null } = nextUnit(at, read)!; walk.push([step.from, step.to]); at = step.next; }
  assert.deepEqual(walk, [[1, 5], [6, 16], [17, 20], [21, 30], [31, 36], [37, 40]]);
  assert.equal(topicAt(78, 3)?.name, "Спор о великой вести");
  assert.equal(topicAt(78, 40)?.name, "Когда встанут Дух и ангелы");
  // Правка Mi в приложении сильнее нашего деления: первый руку Ан-Наба поделён иначе.
  const r = (await import("./quran-themes.ts")).rukuOf(78, 1);
  const edits = new Map([[r, [[1, "Весть"], [12, "Небо"]] as [number, string][]]]);
  assert.deepEqual(nextUnit({ surah: 78, ayah: 1 }, read, false, edits), { surah: 78, from: 1, to: 11, next: { surah: 78, ayah: 12 } });
  assert.equal(topicAt(78, 12, edits)?.name, "Небо");
  // Короткая сура целиком не берётся, даже когда её чтение помещается в ролик.
  const u = nextUnit({ surah: 78, ayah: 1 }, read, true)!;
  assert.deepEqual([u.from, u.to], [1, 5]);
  // Конец треда режет тему, ролик не выходит за него.
  assert.deepEqual(nextUnit({ surah: 78, ayah: 1 }, { ...read, end: { surah: 78, ayah: 3 } }), { surah: 78, from: 1, to: 3, next: null });
});
test("«Коран по темам» (Mi 2026-12-24): счёт тем треда = счёт его роликов, ближайшие темы по названиям, тема целиком", async () => {
  const { isTopicsThread, topicsAhead, wholeTopic, parseCycleSettings } = await import("./factory.ts");
  const { allSubtopics, rukuOf } = await import("./quran-themes.ts");
  const start = { surah: 78, ayah: 1 };
  // Весь Коран и 30-й джуз: тред проходит каждую короткую тему один раз и ни одной не режет.
  assert.equal(topicsAhead({ surah: 1, ayah: 1 }, { end: null }).count, allSubtopics().length);
  assert.equal(topicsAhead(start, { end: null }).count, allSubtopics().filter((t) => t.surah >= 78).length);
  const near = topicsAhead({ surah: 78, ayah: 31 }, { end: null }, 3);
  assert.deepEqual(near.first.map((t) => [t.surah, t.from, t.to, t.name]).slice(0, 2), [[78, 31, 36, "Награда богобоязненных"], [78, 37, 40, "Когда встанут Дух и ангелы"]]);
  assert.deepEqual([near.first[2]!.surah, near.first[2]!.from], [79, 1], "дальше следующая сура");
  assert.deepEqual(topicsAhead(start, { end: { surah: 78, ayah: 40 } }, 1), { count: 6, first: [{ surah: 78, from: 1, to: 5, name: "Спор о великой вести" }] });
  assert.deepEqual(topicsAhead(null, { end: null }, 3), { count: 0, first: [] }, "аяты треда кончились");
  // Правка тем в приложении меняет и счёт, и названия.
  const edits = new Map([[rukuOf(78, 1), [[1, "Весть"], [12, "Небо"]] as [number, string][]]]);
  assert.deepEqual(topicsAhead(start, { end: { surah: 78, ayah: 30 } }, 2, edits), { count: 2, first: [{ surah: 78, from: 1, to: 11, name: "Весть" }, { surah: 78, from: 12, to: 30, name: "Небо" }] });
  assert.equal(wholeTopic(78, 1, 5)?.name, "Спор о великой вести");
  assert.equal(wholeTopic(78, 1, 4), null, "часть темы");
  assert.equal(wholeTopic(78, 1, 16), null, "две темы");
  assert.equal(isTopicsThread(parseCycleSettings({ read: true, cut: "topics" })), true);
  for (const s of [{ cut: "topics" }, { read: true }, { read: true, cut: "themes" }]) assert.equal(isTopicsThread(parseCycleSettings(s)), false);
});

test("«С конца» (Mi 2026-12-26): по сурам темы внутри суры идут по порядку, по темам — с последней; ни одна тема не теряется", async () => {
  const { firstPlace, topicsAhead, parseCycleSettings, readCycleSettings } = await import("./factory.ts");
  const { allSubtopics, rukuOf } = await import("./quran-themes.ts");
  const say = (l: { surah: number; from: number; to: number }[]) => l.map((t) => `${t.surah}:${t.from}-${t.to}`);
  const end = { surah: 1, ayah: 7 }, all = allSubtopics();
  // Аль-Маун (107) — две темы: 1–3 и 4–7. По сурам первая, вторая; по темам вторая, первая.
  const surahs = topicsAhead({ surah: 114, ayah: 1 }, { end, fromEnd: "surahs" }, Infinity), topics = topicsAhead({ surah: 114, ayah: 6 }, { end, fromEnd: "topics" }, Infinity);
  assert.deepEqual(say(surahs.first).slice(0, 10), ["114:1-6", "113:1-5", "112:1-4", "111:1-5", "110:1-3", "109:1-6", "108:1-3", "107:1-3", "107:4-7", "106:1-4"]);
  assert.deepEqual(say(topics.first).slice(6, 10), ["108:1-3", "107:4-7", "107:1-3", "106:1-4"]);
  assert.equal(topics.first[7]!.name, "Горе небрежным в намазе");
  // Весь Коран: каждая тема один раз и целиком, порядок «по темам» — ровно обратный обычному.
  assert.deepEqual(say(topics.first), say(all).reverse());
  assert.deepEqual([surahs.count, new Set(say(surahs.first)).size, topics.count], [all.length, all.length, all.length]);
  // Без конца — до Аль-Фатихи; с концом — до него, и последняя сура проходится целиком.
  assert.equal(topicsAhead({ surah: 114, ayah: 6 }, { end: null, fromEnd: "topics" }).count, all.length);
  const two = { end: { surah: 78, ayah: 40 }, fromEnd: "surahs" as const };
  assert.deepEqual(say(topicsAhead({ surah: 79, ayah: 34 }, two, Infinity).first), [...say(all.filter((t) => t.surah === 79 && t.from >= 34)), ...say(all.filter((t) => t.surah === 78))], "с середины суры — до её конца, потом предыдущая");
  assert.deepEqual(say(topicsAhead({ surah: 78, ayah: 20 }, { ...two, fromEnd: "topics" }, Infinity).first), ["78:17-20", "78:6-16", "78:1-5"]);
  assert.equal(topicsAhead({ surah: 77, ayah: 1 }, two).count, 0, "дальше конца треда идти некуда");
  // Правка тем в приложении между двумя роликами: следующая тема кончается там, где началась прошлая.
  const edits = new Map([[rukuOf(78, 1), [[1, "Весть"], [12, "Небо"]] as [number, string][]]]);
  assert.deepEqual(say(topicsAhead({ surah: 78, ayah: 16 }, { ...two, fromEnd: "topics" }, Infinity, edits).first), ["78:12-16", "78:1-11"]);
  // «Собрать заново» возвращает тред к той из тем, что стоит первой по его ходу.
  const made = [{ surah: 107, from: 1, to: 3 }, { surah: 107, from: 4, to: 7 }, { surah: 106, from: 1, to: 4 }];
  assert.deepEqual([firstPlace(made), firstPlace(made, "surahs"), firstPlace(made, "topics")], [{ surah: 106, ayah: 1 }, { surah: 107, ayah: 1 }, { surah: 107, ayah: 7 }]);
  // Старые треды идут вперёд, как шли.
  assert.equal(readCycleSettings({ read: true, cut: "topics" }).fromEnd, null);
  assert.throws(() => parseCycleSettings({ fromEnd: "ayahs" }));
});
