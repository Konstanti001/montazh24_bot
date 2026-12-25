import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LISTED_BOOKS, QUOTE_BOOKS, QUOTE_BOOKS_DEFAULT, TAFSIR_BOOK_NOTES, tafsirBookLine, QUOTE_TAGS, QURAN_TAFSIRS, arabicSkeleton, ayahOfPassage, ayahOfRuMark, bookSentences,
  cleanBookText, cleanQuotePicks, isQuoteBook, isQuoteMode, passageText, QUOTE_MODES, quoteBudget, withoutPageMarks, withoutRuMarks,
} from "./index.ts";

// 46:24–25 (Uthmani, as alquran.cloud gives it), shortened.
const AYAHS = [
  { n: 24, ar: "فَلَمَّا رَأَوْهُ عَارِضًا مُّسْتَقْبِلَ أَوْدِيَتِهِمْ قَالُوا۟ هَٰذَا عَارِضٌ مُّمْطِرُنَا" },
  { n: 25, ar: "تُدَمِّرُ كُلَّ شَىْءٍۭ بِأَمْرِ رَبِّهَا فَأَصْبَحُوا۟ لَا يُرَىٰٓ إِلَّا مَسَٰكِنُهُمْ" },
];

test("книги цитат: все русские тафсиры бота вошли, по умолчанию — книги из списка", () => {
  for (const [id, t] of Object.entries(QURAN_TAFSIRS)) if (t.lang === "ru" && t.group === "ru") assert.ok(isQuoteBook(id), `русский тафсир ${id} есть среди книг цитат`);
  for (const id of QUOTE_BOOKS_DEFAULT) assert.ok(isQuoteBook(id));
  assert.ok(!isQuoteBook("ar-tafsir-al-kashshaf"));
  for (const b of Object.values(QUOTE_BOOKS)) assert.ok(b.title && b.book && b.author);
  assert.ok("aqida" in QUOTE_TAGS && "nuzul" in QUOTE_TAGS && "lang" in QUOTE_TAGS);
});

test("текст книги: сноски издателя и разделители убраны, переносы в русском склеены, остальное как было", () => {
  assert.equal(cleanBookText("قال ابن عباس[[في ت: قال]] هو الريح .\n* *\nثم قال", "ar"), "قال ابن عباس هو الريح.\n\nثم قال", "на месте разделителя — новый абзац");
  assert.equal(cleanBookText("Аллах пре- дупредил их", "ru"), "Аллах предупредил их");
  assert.equal(cleanBookText("Ибн Аббас - да будет доволен", "ru"), "Ибн Аббас - да будет доволен", "тире между словами не трогаем");
});

test("предложения: режем по точкам и вопросам, не внутри цитаты аята, короткие куски приклеиваются", () => {
  const t = "قوله تعالى: ﴿تُدَمِّرُ كُلَّ شَيْءٍ. بِأَمْرِ رَبِّهَا﴾ أي تهلك كل شيء مرت به من عاد. وقال قتادة: هي الريح العقيم؟ نعم.";
  const s = bookSentences(t).map((x) => t.slice(x.start, x.end));
  assert.ok(s.every((x) => (x.match(/﴿/g) || []).length === (x.match(/﴾/g) || []).length), "цитата аята целиком в одном куске");
  assert.ok(s.some((x) => x.startsWith("وقال قتادة")));
  assert.ok(!s.includes("نعم."), "кусок короче 12 букв приклеен к соседнему");
  assert.equal(passageText(t, bookSentences(t), 1, 1), s[0]);
});

test("аят кусочка: по цитате книги, хамза и алифы не мешают, иначе ближайшая цитата выше", () => {
  assert.equal(arabicSkeleton("ءَالِهَتِنَا"), arabicSkeleton("آلهتنا"));
  const t = "﴿فلما رأوه عارضا﴾ قال: ظنوه سحابا. ثم أخبر فقال ﴿تدمر كل شيء بأمر ربها﴾ أي تهلك. وقال مجاهد: الريح.";
  const iMujahid = t.indexOf("وقال");
  assert.equal(ayahOfPassage(t, 0, 30, AYAHS, 25)?.ayah, 24);
  assert.equal(ayahOfPassage(t, iMujahid, t.length, AYAHS, 25)?.ayah, 25, "без своей цитаты — по цитате выше");
  // Al-Qurtubi quotes the ayah in plain quotes.
  const q = 'قوله تعالى: "تدمر كل شيء بأمر ربها" أي كل شيء أمرت به.';
  assert.equal(ayahOfPassage(q, 0, q.length, AYAHS, 24)?.ayah, 25);
  assert.equal(ayahOfPassage("لا قول هنا.", 0, 10, AYAHS, 25), null);
});

test("ответ ИИ: только настоящие номера предложений, без пересечений, с переводом у арабских книг", () => {
  const t = "Первое предложение довольно длинное. Второе предложение тоже длинное. Третье предложение снова длинное. Четвёртое предложение последнее.";
  const s = bookSentences(t);
  assert.equal(s.length, 4);
  const reply = `Вот: [
    {"s":1,"e":2,"tag":"aqida","ayah":25,"ru":"Перевод"},
    {"s":2,"e":3,"tag":"lang","ayah":24,"ru":"пересекается"},
    {"s":9,"e":9,"tag":"lang","ayah":24,"ru":"нет такого"},
    {"s":4,"tag":"чужая","ayah":99,"ru":"Четвёртое"},
    {"s":3,"e":3,"tag":"nuzul","ayah":24}
  ]`;
  const p = cleanQuotePicks(reply, t, s, { max: 10, ayahs: [24, 25], needRu: true });
  assert.deepEqual(p.map((x) => [x.s, x.e, x.tag, x.ayah]), [[1, 2, "aqida", 25], [4, 4, "meaning", null]]);
  const ru = cleanQuotePicks(reply, t, s, { max: 1, ayahs: [24, 25], needRu: false });
  assert.equal(ru.length, 1, "не больше max");
  assert.equal(ru[0]!.ru, null);
  assert.deepEqual(cleanQuotePicks("не JSON", t, s, { max: 5, ayahs: [], needRu: false }), []);
});

test("русские книги: аят по пометке «(24-25)» перед кусочком; сколько кусочков просить", () => {
  const t = "(21) Вспомни брата адитов.\n(24-25) Когда они увидели тучу, сказали: «Это туча».\nДалее разъяснение.";
  assert.equal(ayahOfRuMark(t, t.indexOf("Далее"), [24, 25]), 24);
  assert.equal(ayahOfRuMark(t, t.indexOf("Вспомни"), [24, 25]), null);
  assert.equal(ayahOfRuMark("Вот текст. (25) Ветер разрушил всё.", 20, [24, 25]), 25, "пометка посреди строки");
  assert.equal(withoutRuMarks("(24-25) Когда они увидели тучу. (26) Мы укрепили их"), "Когда они увидели тучу. Мы укрепили их");
  assert.equal(withoutRuMarks("в 2 раза (см. выше) больше"), "в 2 раза (см. выше) больше");
  assert.equal(quoteBudget(300), 1);
  assert.equal(quoteBudget(2200), 3);
  assert.equal(quoteBudget(40000), 20);
});

test("режимы выборки: книги и темы настоящие, «Логика связки» берёт четыре книги о смысле аятов и просит пояснение", () => {
  for (const [id, m] of Object.entries(QUOTE_MODES)) {
    assert.ok(isQuoteMode(id) && m.title && m.about && m.focus, id);
    for (const b of m.defaults) assert.ok(isQuoteBook(b), `${id}: ${b}`);
    for (const t of m.tags) assert.ok(t in QUOTE_TAGS, `${id}: ${t}`);
  }
  assert.ok(!isQuoteMode("grammar"));
  const logic = ["ar-tafseer-tahrir-al-tanwir", "tafsir-al-razi", "nazam-al-durar-al-biqa-i", "al-bahr-al-muhit"];
  assert.deepEqual([...QUOTE_MODES.logic.defaults], logic);
  for (const id of logic) {
    assert.equal(QUOTE_BOOKS[id as keyof typeof QUOTE_BOOKS].group, "logic", id);
    assert.equal(QURAN_TAFSIRS[id as keyof typeof QURAN_TAFSIRS].group, "logic", `${id} в списке тафсиров своей группой`);
    assert.equal(QURAN_TAFSIRS[id as keyof typeof QURAN_TAFSIRS].access, "lib", `${id} только для библиотеки`);
  }
  assert.ok(QUOTE_MODES.logic.explain && !QUOTE_MODES.key.explain);
  assert.ok(!isQuoteBook("ar-tafseer-tanwir-al-miqbas"), "этот слаг источника отдаёт не ту книгу");
});

test("номера страниц издания убраны: (p-٣٥٨) у Абу Хайяна и аль-Бикаи, «صفحة ١٥١» у ар-Рази", () => {
  assert.equal(withoutPageMarks("(p-٣٥٨)(سُورَةُ المُزَّمِّلِ مَكِّيَّةٌ)"), "(سُورَةُ المُزَّمِّلِ مَكِّيَّةٌ)");
  assert.equal(withoutPageMarks("صفحة ١٥١ (سُورَةُ المُزَّمِّلِ)"), "(سُورَةُ المُزَّمِّلِ)");
  assert.equal(withoutPageMarks("قال كذا.\n\nصفحة ١٥٢\nثم قال"), "قال كذا.\n\nثم قال");
  assert.equal(withoutPageMarks("وسَيِّدُ\nصفحة ٤\nالقُرْآنِ"), "وسَيِّدُ القُرْآنِ", "страница посреди предложения не рвёт его");
  assert.equal(withoutPageMarks("في هذه الصفحة كلام"), "في هذه الصفحة كلام", "слово в тексте не трогаем");
  assert.equal(cleanBookText("(p-١)بِسْمِ اللَّهِ", "ar"), "بِسْمِ اللَّهِ");
});

test("ответ ИИ в «Логике связки»: только темы режима, без пояснения кусочек отбрасывается", () => {
  const t = "Первое предложение довольно длинное. Второе предложение тоже длинное. Третье предложение снова длинное. Четвёртое предложение последнее.";
  const s = bookSentences(t);
  const reply = `[
    {"s":1,"e":1,"tag":"link","ayah":5,"why":"Ибн Ашур видит связь с приказом встать ночью."},
    {"s":2,"e":2,"tag":"aqida","ayah":5,"why":"Чужая тема заменяется первой темой режима."},
    {"s":3,"e":3,"tag":"word","ayah":5}
  ]`;
  const p = cleanQuotePicks(reply, t, s, { max: 10, ayahs: [5], needRu: false, tags: QUOTE_MODES.logic.tags, needWhy: true });
  assert.deepEqual(p.map((x) => [x.s, x.tag]), [[1, "link"], [2, "link"]]);
  assert.ok(p[0]!.why?.startsWith("Ибн Ашур"));
  const k = cleanQuotePicks('[{"s":1,"e":1,"tag":"link","ayah":5}]', t, s, { max: 10, ayahs: [5], needRu: false });
  assert.equal(k[0]!.tag, "meaning", "в ключевых цитатах темы логики не берутся");
});

test("у каждой книги понятная подпись: перевод названия и чем она выдающаяся (Mi 2026-12-20)", () => {
  for (const id of [...Object.keys(QUOTE_BOOKS), ...Object.keys(QURAN_TAFSIRS)]) {
    const n = TAFSIR_BOOK_NOTES[id];
    assert.ok(n, `подпись для ${id}`);
    assert.ok(n.name && n.fame.length >= 40 && n.fame.length <= 130, `${id}: «чем выдающаяся» в одну-две строки`);
  }
  assert.equal(tafsirBookLine("nazam-al-durar-al-biqa-i"), "Назм ад-дурар — «Нанизывание жемчужин», XV\u00a0век");
  assert.equal(tafsirBookLine("нет-такой"), "");
});

test("арабский ас-Саади читается только для описания роликов: в списках книг его нет, рядом остаются русские издания", () => {
  assert.equal(QUOTE_BOOKS["ar-tafseer-al-saddi"].lang, "ar");
  assert.ok(!LISTED_BOOKS.some(([id]) => id === "ar-tafseer-al-saddi"));
  assert.equal(LISTED_BOOKS.length, Object.values(QUOTE_BOOKS).filter((b) => b.group !== "post").length);
});
