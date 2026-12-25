// Как ИИ пишет тафсир к теме (Mi 2026-12-25): что он читает и что программа делает с его ответом.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  aiCost, bookAyahRefs, bookLines, checkerUser, CHECKER_SYSTEM, cutLines, joinAyahs, readChecker, readWriter, tafsirSettings, tidyRu, topicProblems, writerMaterial, writerPieces, writerRepair,
  writerSystem, writerTask, type WriterMaterial,
} from "./index.ts";

const TABARI = "القول في تأويل قوله تعالى: عم يتساءلون عن النبأ العظيم.\nحَدَّثَنَا بِشْرٌ، قَالَ: ثَنَا يَزِيدُ، قَالَ: ثَنَا سَعِيدٌ، عَنْ قَتَادَةَ، قَوْلَهُ: عَنِ النَّبَإِ الْعَظِيمِ، وَهُوَ الْبَعْثُ بَعْدَ الْمَوْتِ.\nحدثني يونس، قال: أخبرنا ابن وهب، قال: قال ابن زيد في قوله: عم يتساءلون، قال: يوم القيامة.";
const at = { surah: 78, from: 1, to: 5 };
const AYAHS = [
  { n: 1, ar: "عَمَّ يَتَسَاءَلُونَ", tr: "О чем они расспрашивают друг друга?" }, { n: 2, ar: "عَنِ النَّبَإِ الْعَظِيمِ", tr: "О великой вести," },
  { n: 3, ar: "الَّذِي هُمْ فِيهِ مُخْتَلِفُونَ", tr: "относительно которой они расходятся во мнениях." }, { n: 4, ar: "كَلَّا سَيَعْلَمُونَ", tr: "Но нет, они узнают!" }, { n: 5, ar: "ثُمَّ كَلَّا سَيَعْلَمُونَ", tr: "Еще раз нет, они узнают!" },
];
const material = (): WriterMaterial => ({
  at, name: "Спор о великой вести", ayahs: AYAHS, pieces: writerPieces([{ book: "ar-tafsir-al-tabari", ayah: 1, text: TABARI }], at, AYAHS),
  hadiths: [{ id: "hadith:bukhari:103", ru: "Перевод хадиса.", ar: "متن الحديث الشريف" }], others: [{ key: "38:67-68", ar: "قُلْ هُوَ نَبَأٌ عَظِيمٌ (٦٧) أَنتُمْ عَنْهُ مُعْرِضُونَ (٦٨)", tr: "Скажи: «Это - великая весть, от которой вы отворачиваетесь»." }],
});

test("книга идёт строками; цепочка рассказчиков не показывается, а слова первых поколений видны с их именем", () => {
  const show = bookLines(TABARI).map((l) => l.show);
  assert.equal(show.length, 3);
  assert.ok(show[1]!.startsWith("عن قتادة"), show[1]);
  assert.ok(show[2]!.startsWith("قال ابن زيد"), show[2]);
  assert.ok(show.every((t) => !/حدثنا|ثنا/.test(t)));
});

test("место вырезает программа: огласовки и буквы книги целы, пропущенное между строками отмечено", () => {
  const [p] = material().pieces;
  assert.equal(cutLines(p!, 2, 2), "عَنْ قَتَادَةَ، قَوْلَهُ: عَنِ النَّبَإِ الْعَظِيمِ، وَهُوَ الْبَعْثُ بَعْدَ الْمَوْتِ.");
  assert.match(cutLines(p!, 2, 3), / … قال ابن زيد/);
});

test("текст, который книга повторяет у каждого аята связки, читается один раз; чужие аяты не читаются", () => {
  const one = writerPieces([{ book: "ar-tafsir-al-tabari", ayah: 1, text: TABARI }, { book: "ar-tafsir-al-tabari", ayah: 2, text: TABARI }], at, AYAHS);
  assert.equal(one.length, 1);
  const next = [...AYAHS, { n: 6, ar: "أَلَمْ نَجْعَلِ الْأَرْضَ مِهَادًا", tr: "Разве Мы не сделали землю ложем," }];
  const [p] = writerPieces([{ book: "ar-tafsir-al-tabari", ayah: 5, text: "﴿ثم كلا سيعلمون﴾ وعيد بعد وعيد للمشركين.\n﴿ألم نجعل الأرض مهادا﴾ أي ممهدة للخلائق ذلولا لهم."}], at, next);
  assert.deepEqual(p!.seen, [0], "строка к аяту 6 не показана");
});

test("длинная книга показывается началом и концом, первые книги получают больше места", () => {
  const long = (k: string) => Array.from({ length: 60 }, (_, i) => `هذا كلام طويل من كتاب ${k} في معنى الآية رقم ${"ابتثجحخدذر"[i % 10]} وبيانها للناس كلهم.`).join("\n");
  const books = ["ar-tafsir-al-tabari", "tafsir-ibn-abi-hatim", "tafsir-ibn-al-jawzi", "tafsir-ibn-al-qayyim", "ar-tafsir-al-baghawi", "ar-tafseer-al-qurtubi"] as const;
  const list = writerPieces(books.map((book) => ({ book, ayah: 1, text: long(book) })), at, AYAHS, 6000), size = (i: number) => list[i]!.seen.reduce((n, k) => n + list[i]!.lines[k]!.show.length, 0);
  assert.ok(size(0) > size(5) && list.reduce((n, _, i) => n + size(i), 0) <= 6000);
  assert.equal(list[0]!.seen[0], 0); assert.equal(list[0]!.seen.at(-1), list[0]!.lines.length - 1, "конец книги виден");
});

test("аяты, на которые книга сама ссылается по имени суры, узнаются; аяты темы не считаются", () => {
  assert.deepEqual(bookAyahRefs("كما قال: قل هو نبأ عظيم [ص: ٦٧، ٦٨]، وقال [سورة النبأ: ٢] وقوله (الإسراء: 49)", at), ["38:67-68", "17:49"]);
  assert.deepEqual(bookAyahRefs("[ص: 67] [ص: ٦٧] [انظر: 15]"), ["38:67"]);
});

test("аяты подряд: номера между ними, речь, которая не закрыта, закрывается", () => {
  assert.deepEqual(joinAyahs([{ n: 67, ar: "قل هو", tr: "Скажи: «Это" }, { n: 68, ar: "أنتم عنه", tr: "от которой." }]), { ar: "قل هو (٦٧) أنتم عنه (٦٨)", tr: "Скажи: «Это от которой.»" });
  assert.deepEqual(joinAyahs([{ n: 67, ar: "قل  هو", tr: "Скажи." }]), { ar: "قل هو", tr: "Скажи." });
});

test("что читает ИИ: аяты, хадисы по номерам, чужие аяты, книги с номерами строк; лесенка владельца по порядку", () => {
  const m = writerMaterial(material());
  for (const part of ["Ан-Наба, 78:1–5, «Спор о великой вести»", "[hadith:bukhari:103] аль-Бухари, № 103", "[quran:38:67-68]", "=== B1 · ат-Табари", "2: عن قتادة"]) assert.ok(m.includes(part), part);
  const task = writerTask(tafsirSettings({ steps: ["quran", "sunna"], stepsOff: ["order"], wish: "Говори проще" }));
  assert.ok(task.indexOf("1. quran") > 0 && task.indexOf("2. sunna") > task.indexOf("1. quran") && !task.includes("Перечисление") && task.includes("Говори проще"));
  const one = writerTask(tafsirSettings({}), "phrase");
  assert.ok(one.includes("phrase («Словосочетание»)") && !one.includes("sunna"));
  assert.ok(!/кулиев/i.test(writerSystem() + m), "имя переводчика ИИ не знает");
});

const REPLY = {
  passed: [{ step: "sunna", why: "Хадиса к этим аятам нет" }], step: "quran",
  text: ["О какой вести они спорили? Ответ в другой суре: «Это - великая весть, от которой вы отворачиваетесь» (38:67-68).", "От Катады, ученика сподвижников, передают : это воскресение после смерти."],
  sources: [{ id: "quran:38:67-68", from: 0, to: 0, ayah: 2, ru: "" }, { id: "B1", from: 2, to: 2, ayah: 2, ru: "От Катады о словах «о великой вести»: это воскресение после смерти, оживление." }],
};

test("ответ ИИ: оригиналы вставляет программа, мелкие знаки правятся сами, текст проходит проверку", () => {
  const r = readWriter(`Вот: ${JSON.stringify(REPLY)}`, material());
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.passed, [{ step: "sunna", why: "Хадиса к этим аятам нет" }]);
  assert.equal(r.t!.sources[0]!.ar, "قُلْ هُوَ نَبَأٌ عَظِيمٌ (٦٧) أَنتُمْ عَنْهُ مُعْرِضُونَ (٦٨)");
  assert.equal(r.t!.sources[1]!.book, "ar-tafsir-al-tabari"); assert.match(r.t!.sources[1]!.ar, /^عَنْ قَتَادَةَ/);
  assert.ok(r.t!.text.includes("(38:67–68)") && r.t!.text.includes("передают: это") && r.t!.text.includes("\n\n"));
  assert.deepEqual(topicProblems(r.t!), []);
});

test("ответ ИИ: выдуманный источник, несуществующие строки, пересказ вместо перевода и слишком длинное место уходят на исправление", () => {
  const with_ = (sources: unknown[]) => readWriter(JSON.stringify({ ...REPLY, sources }), material()).problems.join("; ");
  assert.match(with_([{ id: "hadith:muslim:1", from: 0, to: 0, ayah: 1, ru: "" }]), /hadith:muslim:1 в материале нет/);
  assert.match(with_([{ id: "B1", from: 3, to: 9, ayah: 1, ru: "Перевод" }]), /таких строк нет/);
  assert.match(with_([{ id: "B1", from: 2, to: 2, ayah: 1, ru: "Коротко." }]), /перевод неполный/);
  assert.match(readWriter("извините", material()).problems[0]!, /не разобран/);
  assert.match(writerRepair(["одно", "другое"]), /- одно\n- другое/);
});

test("ничего не нашлось — это ответ, а не ошибка; одно место дважды не встаёт; аят вне темы берётся у места", () => {
  const none = readWriter(JSON.stringify({ passed: [{ step: "sunna", why: "Нет." }], step: "none", text: [], sources: [] }), material());
  assert.deepEqual([none.t, none.none, none.problems], [null, true, []]);
  const s = REPLY.sources[1]!, r = readWriter(JSON.stringify({ ...REPLY, sources: [s, { ...s, ayah: 40 }] }), material());
  assert.equal(r.t!.sources.length, 1); assert.equal(r.t!.sources[0]!.k, "78:2");
  assert.equal(readWriter(JSON.stringify({ ...REPLY, sources: [{ ...s, ayah: 40 }] }), material()).t!.sources[0]!.k, "78:1");
});

test("знаки: кавычки, тире, многоточие и диапазоны", () => {
  assert.equal(tidyRu('Он сказал : "да" - и ушёл... (38:67-68) , **так**'), "Он сказал: «да» — и ушёл… (38:67–68), так");
});

test("второе чтение видит аяты, текст и места; его замечания читаются, пустой список — всё верно", () => {
  const t = readWriter(JSON.stringify(REPLY), material()).t!, u = checkerUser(t, AYAHS);
  assert.ok(u.includes("ТЕКСТ:") && u.includes("ат-Табари, к аяту 2") && u.includes("Коран 38:67–68, к аяту 2") && CHECKER_SYSTEM.length > 500);
  assert.deepEqual(readChecker('{"problems":[]}'), []);
  assert.deepEqual(readChecker('{"problems":[{"where":"от Катады","fix":"Это слова Ибн Зейда."},{"where":"","fix":""}]}'), ["«от Катады»: Это слова Ибн Зейда."]);
});

test("цена: по тарифу модели, у незнакомой неизвестна", () => {
  assert.equal(aiCost("claude-opus-5-5", { input_tokens: 10_000, output_tokens: 5_000, cache_creation_input_tokens: 20_000, cache_read_input_tokens: 100_000 }), 0.04 + 0.1 + 0.1 + 0.02);
  assert.equal(aiCost("другая", { input_tokens: 1, output_tokens: 1 }), null);
});
