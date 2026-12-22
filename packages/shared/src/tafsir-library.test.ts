// «Библиотека тафсиров» (Mi 2026-12-22): темы, разборщики под книгу и вид материала, поиск без нейросети.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bookPlaces, ftsQuery, isPlaceTheme, LIBRARY_BOOKS, libraryCovers, libraryQuery, libraryWish, matchScore, MAX_THEMES, paragraphs, passageMarks, placeMarks, PLACE_THEMES, questionTheme, QUOTE_BOOKS, QUOTE_TAGS, russianSurah,
  stemsAr, stemsRu, THEME_IDS, THEME_OF_TAG, THEME_SECTIONS, themesOfSection, tidyRussian, type PlaceTheme, type QuoteBookId,
} from "./index.ts";

const themes = (t: { ar?: string; ru?: string }) => placeMarks(t).themes;
const has = (t: { ar?: string; ru?: string }, ...want: PlaceTheme[]) => { const got = themes(t); for (const w of want) assert.ok(got.includes(w), `${w} нет в ${got.join(", ")}: ${t.ru ?? t.ar}`); };
const hasNot = (t: { ar?: string; ru?: string }, ...not: PlaceTheme[]) => { const got = themes(t); for (const w of not) assert.ok(!got.includes(w), `лишнее ${w}: ${t.ru ?? t.ar}`); };

test("набор тем широкий: у каждой свой раздел и название, метки ИИ все в него переводятся", () => {
  assert.equal(Object.keys(THEME_SECTIONS).length, 8);
  assert.ok(THEME_IDS.length >= 50);
  for (const id of THEME_IDS) assert.ok(PLACE_THEMES[id].section in THEME_SECTIONS && PLACE_THEMES[id].title.length > 2, id);
  assert.equal(new Set(THEME_IDS.map((id) => PLACE_THEMES[id].title)).size, THEME_IDS.length, "два одинаковых названия");
  for (const s of Object.keys(THEME_SECTIONS)) assert.ok(themesOfSection(s as keyof typeof THEME_SECTIONS).length >= 2, s);
  for (const tag of Object.keys(QUOTE_TAGS)) assert.ok(isPlaceTheme(THEME_OF_TAG[tag as keyof typeof THEME_OF_TAG]), `метка ИИ «${tag}» без темы`);
});

test("хадис: сборник, передатчик и степень", () => {
  const m = placeMarks({ ru: "Передают от Аиши, что Посланник Аллаха ﷺ сказал: «Дела оцениваются по намерениям». Этот хадис привёл аль-Бухари." });
  assert.deepEqual(m.themes, ["hadith"]);
  assert.deepEqual(m.who, ["Аиша"]); assert.deepEqual(m.refs, ["аль-Бухари"]); assert.equal(m.grade, "sahih");
});

test("фикх: спор учёных о том, что обязательно; простое упоминание молитвы — не фикх", () => {
  has({ ru: "Учёные разошлись во мнениях: ночная молитва обязательна или желательна. Абу Ханифа считал её обязательной." }, "fiqh", "salah", "khilaf");
  has({ ar: "وقال أبو حنيفة: الوضوء واجب، وقال الشافعي: يستحب ولا يجب، واختلف العلماء في ذلك." }, "fiqh", "tahara", "khilaf");
  hasNot({ ru: "Он вставал на молитву ночью, и день сменял ночь." }, "fiqh", "salah", "khilaf");
  // «взаимный» — не «займ»: слово темы стоит в начале слова.
  hasNot({ ru: "Их взаимный спор запрещён, и нельзя обвинять друг друга." }, "money");
});

test("слово и оборот арабов («قولا ثقيلا»)", () => has({ ar: "قوله تعالى: قولا ثقيلا، الثقل في اللغة ضد الخفة، والعرب تقول" }, "word", "idiom"));

test("у каждой книги свой разборщик: места идут по порядку, не пересекаются, тем не больше шести", () => {
  const JAZAIRI = "شرح الكلمات:\n\nيا أيها المزمل: أي المتلفف بثيابه أي النبي ﷺ.\n\nقم الليل: أي صل.\n\nمعنى الآيات:\n\nقوله تعالى: يا أيها المزمل نادى الله رسوله وأمره بقيام الليل والصلاة فيه.\n\nهداية الآيات:\n\nمن هداية الآيات:\n\n١- الندب إلى قيام الليل.\n\n٢- الترغيب في ذكر الله.";
  const list = bookPlaces("abu-bakr-jabir-al-jazairi", JAZAIRI);
  assert.ok(list.some((p) => p.themes[0] === "word") && list.some((p) => p.themes[0] === "lesson"), JSON.stringify(list.map((p) => p.themes)));
  const TABARI = "القول في تأويل قوله تعالى: ﴿إِنَّا سَنُلْقِي عَلَيْكَ قَوْلا ثَقِيلا﴾\n\nاختلف أهل التأويل في تأويل قوله، فقال بعضهم: عُنى به العمل به.\n\n⁕ حدثني يعقوب، قال: ثنا ابن علية، عن أبي رجاء، عن الحسن، قال: العمل به.\n\nوأولى الأقوال في ذلك بالصواب عندنا أن يقال: إن الله وصفه بأنه قول ثقيل.";
  for (const [book, text] of [["abu-bakr-jabir-al-jazairi", JAZAIRI], ["ar-tafsir-al-tabari", TABARI], ["ar-tafseer-al-qurtubi", TABARI], ["ru-tafseer-al-saddi", "Первый абзац о молитве.\n\nВторой абзац о терпении."]] as [QuoteBookId, string][]) {
    let end = 0;
    const places = bookPlaces(book, text);
    assert.ok(places.length, book);
    for (const p of places) { assert.ok(p.start >= end && p.end > p.start && p.end <= text.length, book); assert.ok(p.themes.length <= MAX_THEMES && p.themes.every(isPlaceTheme), book); end = p.end; }
  }
  assert.ok(bookPlaces("ar-tafsir-al-tabari", TABARI).some((p) => p.who?.includes("аль-Хасан аль-Басри") || p.themes.includes("athar")), "слова Табиина у ат-Табари");
});

test("место, о теме которого ничего не известно, остаётся без темы: «Смысл» не свалка", () => {
  assert.deepEqual(placeMarks({ ru: "Подробнее об этом рассказывают многие книги." }).themes, []);
  const cut = russianSurah("ru-tafseer-al-saddi", [{ ayah: 1, text: "Люди слышат эти слова каждый день.\n\nПророк ﷺ сказал: «Дела оцениваются по намерениям». Хадис передал аль-Бухари." }]);
  assert.ok(cut.some((p) => p.themes[0] === "hadith")); assert.ok(cut.every((p) => p.themes[0] !== "sense"));
});

test("кусочек, который выбрал ИИ: первой идёт его метка, без метки и слов — «Смысл»", () => {
  assert.equal(passageMarks({ ru: "Так сказано ради мягкости обращения.", tag: "lang" }).themes[0], THEME_OF_TAG.lang);
  assert.deepEqual(passageMarks({ ru: "Обычные слова." }).themes, ["sense"]);
});

test("вопрос: имя, аяты и раздел узнаются из слов", () => {
  assert.deepEqual(libraryQuery("Адам").ru, [["адам"]]);
  assert.deepEqual(libraryQuery("73:1–5 фикх"), { ru: [], ar: [], at: { surah: 73, from: 1, to: 5 }, genre: { section: "fiqh" }, rest: "73:1–5" });
  assert.deepEqual(libraryQuery("Аль-Бакара 255").at, { surah: 2, from: 255, to: 255 });
  // Mi 2026-12-22: «вручную ввести, например, 2 5, сура 2, аят 5»; одно число — сура, число среди слов — просто слово.
  for (const [q, at] of [["2 5", [2, 5, 5]], ["2 5-7", [2, 5, 7]], ["73 1 5 фикх", [73, 1, 5]], ["2, 255", [2, 255, 255]], ["112", [112, 1, 4]]] as const) assert.deepEqual(libraryQuery(q).at, { surah: at[0], from: at[1], to: at[2] }, q);
  assert.equal(libraryQuery("7 небес").at, null); assert.equal(libraryQuery("300 5").at, null);
  const h = libraryQuery("хадис о терпении");
  assert.deepEqual(h.genre, { theme: "hadith" }); assert.ok(h.ru[0]!.includes(stemsRu("терпение")));
  assert.deepEqual(libraryQuery("قولا ثقيلا").ar, ["قول", "ثقيل"]);
  // Слова команд поиска стоят в кавычках: базе это просто слова.
  assert.equal(ftsQuery(libraryQuery("\"* OR мир) NEAR(")).replace(/s_(?:ru|ar) : "[^"]*"(?: \*)?|[()]|AND|OR|\s/g, ""), "");
});

test("падежи и огласовки поиску не мешают", () => {
  assert.equal(stemsRu("Адама Адаму Адамом"), "адам адам адам");
  assert.equal(stemsRu("милостыню"), stemsRu("милостыня"));
  assert.equal(stemsAr("ٱلَّيْلِ"), stemsAr("والليل"));
  assert.equal(matchScore(libraryQuery("терпение Адама"), { s_ru: stemsRu("Адам был терпелив, и терпение украшало его"), s_ar: "" }), 1);
  assert.equal(matchScore(libraryQuery("терпение"), { s_ru: stemsRu("Ночная молитва"), s_ar: "" }), 0);
});

test("русский текст приводится в порядок", () => {
  assert.equal(tidyRussian("Как сказано в хадисе: «:»  Текст ( ) дальше .  Конец"), "Как сказано в хадисе: Текст дальше. Конец");
  const long = Array.from({ length: 12 }, (_, i) => `Это предложение номер ${i + 1}, и оно достаточно длинное для проверки.`).join(" ");
  const paras = paragraphs(long);
  assert.ok(paras.length > 1); assert.equal(paras.join(" "), long);
});

test("общий текст к нескольким аятам лежит в базе один раз, с «от и до»", () => {
  const same = "Общий текст к двум аятам.";
  const list = russianSurah("russian-mokhtasar", [{ ayah: 1, text: same }, { ayah: 2, text: same }, { ayah: 3, text: "Третий текст о ночной молитве." }]);
  assert.deepEqual(list.map((p) => [p.ayah, p.to, p.ru]), [[1, 2, same], [3, 3, "Третий текст о ночной молитве."]]);
  for (const b of LIBRARY_BOOKS) assert.equal(QUOTE_BOOKS[b].lang, "ru", "книга на русском: без перевода и без ИИ");
});

test("библиотека отвечает за книгу, только если та уже прочитана и мест о нужном хватает", () => {
  const p = (ayah: number, ru: string, tag = "lang") => ({ ayah, tag, s_ru: stemsRu(ru), s_ar: "" });
  const kept = [p(1, "Закутавшийся: мягкость обращения"), p(5, "Тяжёлое слово: пот стекал с него"), p(5, "Тяжёлое слово: тяжело исполнять его"), p(9, "Другой аят")];
  const base = { read: true, mode: "sense" as const, from: 1, to: 5, chars: 1500 };
  assert.equal(libraryCovers(kept, { ...base, read: false }), null, "текст не читали — читаем");
  const ask = libraryCovers(kept, { ...base, about: "почему слово названо тяжёлым", ask: true });
  assert.ok(ask && ask[0]!.ayah === 5 && ask.every((x) => x.ayah <= 5), "сначала то, что о вопросе, чужих аятов нет");
  assert.equal(libraryCovers(kept, { ...base, about: "сколько было пророков", ask: true }), null, "о вопросе ничего нет — читаем книгу");
  assert.equal(libraryCovers(kept, { ...base, chars: 60_000 }), null, "для большого текста трёх мест мало");
});

test("завод спрашивает библиотеку темой или вопросом поста", () => {
  assert.deepEqual(libraryWish({ from: 1, to: 5 }), { from: 1, to: 5 });
  assert.deepEqual(libraryWish({ from: 1, to: 5 }, { title: "Ночная молитва", focus: "Почему ночью" }), { from: 1, to: 5, about: "Ночная молитва Почему ночью" });
  // У вопроса владельца общие слова наказа («суть ответа, грамматика…») в поиск не идут.
  assert.deepEqual(libraryWish({ from: 5, to: 5 }, questionTheme("Почему слово тяжёлое?", 5, 5)), { from: 5, to: 5, about: "Почему слово тяжёлое?", ask: true });
});
