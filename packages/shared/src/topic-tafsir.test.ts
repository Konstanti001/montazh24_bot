// «Тафсир» в описании роликов «Коран по темам» (Mi 2026-12-25): лесенка, книги по порядку, готовые тексты и чем они доказаны.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  booksOn, isTopicBook, namedWithoutPlace, proofInfo, QUOTE_BOOKS, readyExact, readyFits, readyTafsir, stepsOn, TAFSIR_STEP_IDS, tafsirParagraphs, tafsirSettings, tafsirSig, TOPIC_BOOKS,
  TOPIC_BOOKS_MORE, TOPIC_PARA_MAX, topicAt, topicDalil, topicKey, topicProblems, topicTafsir, withTopicBook, type TafsirSettings, type TopicText,
} from "./index.ts";
import { TOPIC_TEXTS } from "./topic-tafsir/index.ts";

const set = (x: Partial<TafsirSettings> = {}) => tafsirSettings(x);
const quran = readyTafsir({ surah: 78, from: 1, to: 5 })!, sunna = readyTafsir({ surah: 84, from: 6, to: 9 })!;

test("лесенка стоит в порядке Mi: Сунна, Коран Кораном, вероубеждение, неочевидный смысл, перечисление, словосочетание, основная мысль", () => {
  assert.deepEqual(TAFSIR_STEP_IDS, ["sunna", "quran", "aqida", "subtle", "order", "phrase", "main"]);
  assert.deepEqual(stepsOn(set()), TAFSIR_STEP_IDS);
});

test("книги: первые поколения, ханбалиты, другие классики, авторы XX века в конце; все на арабском", () => {
  assert.deepEqual(TOPIC_BOOKS.slice(0, 4), ["ar-tafsir-al-tabari", "tafsir-ibn-abi-hatim", "tafsir-ibn-al-jawzi", "tafsir-ibn-al-qayyim"]);
  assert.deepEqual(TOPIC_BOOKS.slice(-3), ["adwa-al-bayan", "ar-tafseer-al-saddi", "ar-tafseer-tahrir-al-tanwir"]);
  for (const id of [...TOPIC_BOOKS, ...TOPIC_BOOKS_MORE]) assert.equal(QUOTE_BOOKS[id].lang, "ar", id);
  assert.equal(new Set([...TOPIC_BOOKS, ...TOPIC_BOOKS_MORE]).size, TOPIC_BOOKS.length + TOPIC_BOOKS_MORE.length);
});

test("ещё одна книга: классик встаёт перед авторами XX века, поздний автор в самый конец", () => {
  const more = withTopicBook(TOPIC_BOOKS, "tafsir-al-samarqandi");
  assert.equal(more[more.indexOf("adwa-al-bayan") - 1], "tafsir-al-samarqandi");
  assert.equal(withTopicBook(TOPIC_BOOKS, "abu-bakr-jabir-al-jazairi").at(-1), "abu-bakr-jabir-al-jazairi");
  assert.deepEqual(withTopicBook(more, "tafsir-al-samarqandi"), more);
  assert.ok(isTopicBook("tafsir-al-samarqandi") && !isTopicBook("ru-tafseer-al-saddi") && !isTopicBook("нет такой"));
});

test("настройки: пусто или мусор — наши; каждая ступень есть, хотя бы одна ступень и одна книга работают всегда", () => {
  assert.deepEqual(tafsirSettings(null), tafsirSettings({ steps: "что-то" }));
  const s = set({ steps: ["phrase", "phrase", "sunna"], stepsOff: [...TAFSIR_STEP_IDS], books: ["tafsir-ibn-al-jawzi", "ar-tafsir-al-tabari"], booksOff: ["tafsir-ibn-al-jawzi", "ar-tafsir-al-tabari"] });
  assert.deepEqual(s.steps, ["phrase", "sunna", "quran", "aqida", "subtle", "order", "main"]);
  assert.deepEqual(stepsOn(s), ["main"]);
  assert.deepEqual(booksOn(s), ["tafsir-ibn-al-jawzi"]);
  assert.deepEqual(set({ books: [] }).books, [...TOPIC_BOOKS]);
  assert.equal(s.on, true); assert.equal(s.ai, false, "платный ИИ включает только владелец");
});

test("подпись настроек меняется от порядка, книг, стиля, наказа и ступени, но не от выключенного", () => {
  const base = tafsirSig(set());
  for (const x of [{ steps: ["quran", "sunna"] }, { booksOff: ["ar-tafsir-al-tabari"] }, { style: "short" }, { wish: "проще" }] as Partial<TafsirSettings>[]) assert.notEqual(tafsirSig(set(x)), base, JSON.stringify(x));
  assert.notEqual(tafsirSig(set(), "sunna"), base);
  assert.equal(tafsirSig(set({ stepsOff: ["main"], steps: ["main"] })), tafsirSig(set({ stepsOff: ["main"] })), "где стоит выключенная ступень, неважно");
  assert.equal(tafsirSig(set({ ai: true })), base);
});

test("готовый текст подходит, пока его ступень и книги включены и выше неё нет непроверенных ступеней", () => {
  assert.equal(quran.step, "quran");
  assert.ok(readyFits(quran, set()));
  assert.ok(!readyFits(quran, set({ stepsOff: ["quran"] })));
  assert.ok(!readyFits(quran, set({ booksOff: ["tafsir-ibn-al-jawzi"] })), "на этой книге стоит текст");
  assert.ok(readyFits(quran, set({ booksOff: ["ar-tafseer-al-saddi"] })), "этой книги в тексте нет");
  assert.ok(!readyFits(quran, set({ steps: ["phrase", "sunna", "quran"] })), "словосочетание для этой темы не искали");
  assert.ok(readyFits(quran, set({ steps: ["quran", "sunna"] })));
  assert.ok(readyExact(quran, set()) && !readyExact(quran, set({ style: "short" })) && !readyExact(quran, set({ wish: "проще" })));
});

test("под роликом стоит своё, иначе написанное ИИ, иначе готовое; пустое своё — тафсира нет", () => {
  const at = { surah: 78, from: 1, to: 5 }, s = set(), ai = { step: "phrase" as const, text: "От ИИ.", sources: [sunna.sources[0]!] };
  assert.equal(topicTafsir(at, s)!.from, "ready");
  assert.deepEqual(topicTafsir(at, s, ai), { from: "ai", step: "phrase", text: "От ИИ.", sources: ai.sources });
  assert.deepEqual(topicTafsir(at, s, { ...ai, own: " Своё. " }), { from: "own", step: "phrase", text: "Своё.", sources: ai.sources });
  assert.equal(topicTafsir(at, s, { ...ai, own: "" }), null);
  assert.equal(topicTafsir(at, set({ stepsOff: ["quran"] })), null);
  assert.equal(topicTafsir({ surah: 2, from: 1, to: 5 }, s), null);
});

test("каждый готовый текст без ошибок, стоит у настоящей темы и подходит нашим настройкам", () => {
  const all = Object.values(TOPIC_TEXTS);
  assert.ok(all.length >= 6);
  for (const t of all) {
    const key = topicKey(t);
    assert.deepEqual(topicProblems(t), [], key);
    assert.ok(readyExact(t, set()), key);
    const topic = topicAt(t.surah, t.from);
    assert.deepEqual([topic?.from, topic?.to], [t.from, t.to], `${key}: такой темы в треде нет`);
    assert.ok(tafsirParagraphs(t.text)[0]!.length <= TOPIC_PARA_MAX, key);
  }
});

test("проверка ловит: длинный абзац, чужой аят, неточную цитату, названного без места, хадис без источника", () => {
  const bad = (x: Partial<TopicText>) => topicProblems({ ...quran, ...x }).join("; ");
  assert.match(bad({ text: `${"слово ".repeat(80).trim()}.` }), /нужно до 420/);
  assert.match(bad({ text: quran.text.replace("великая весть, от которой", "большая весть, от которой") }), /38:67 приведён не дословно/);
  assert.match(bad({ text: `${quran.text} Об этом сказано и там (2:255).` }), /аят 2:255 не лежит среди источников/);
  assert.match(bad({ text: `${quran.text} Так считал и аль-Куртуби.` }), /назван аль-Куртуби, а места из его книги нет/);
  assert.match(bad({ text: `${quran.text} «Слова» (аль-Бухари, 103).` }), /назван хадис hadith:bukhari:103/);
  assert.match(bad({ sources: [{ ...quran.sources[0]!, k: "78:9" }] }), /аят 78:9 не из этой темы/);
  assert.match(bad({ sources: [{ ...quran.sources[0]!, book: "ru-tafseer-al-saddi" }] }), /не арабский оригинал/);
  assert.match(bad({ sources: [] }), /нет источников/);
  assert.deepEqual(topicProblems({ ...quran, text: "" }), ["текст пустой"]);
  // У Муслима один хадис бывает под буквами: в тексте «Муслим, 8», источник 8a.
  const muslim = { ...sunna, text: "Об этом есть хадис (Муслим, 8).", sources: [{ ...sunna.sources[0]!, book: "hadith:muslim:8a" }] };
  assert.deepEqual(topicProblems(muslim), []);
});

test("автор узнаётся в любом падеже, «аль-Кайим» не путается с другими", () => {
  assert.deepEqual(namedWithoutPlace("По Ибн Касиру, это воскресение.", []), ["Ибн Касир"]);
  assert.deepEqual(namedWithoutPlace("По Ибн Касиру, это воскресение.", [{ book: "ar-tafsir-ibn-kathir" }]), []);
  assert.deepEqual(namedWithoutPlace("Слова Ибн аль-Кайима.", []), ["Ибн аль-Кайим"]);
  assert.deepEqual(namedWithoutPlace("Табари — город", []), [], "без «ат-» это не автор");
});

test("на странице источников у хадиса и аята стоит, что это; несколько аятов подряд идут одним местом", () => {
  assert.deepEqual([proofInfo("quran:38:67-68")!.title, proofInfo("quran:38:67-68")!.arBook], ["Коран 38:67–68", "سورة ص، الآيات ٦٧–٦٨"]);
  for (const id of ["quran:38:68-67", "quran:38:67-67", "quran:38:80-99", "quran:115:1"]) assert.equal(proofInfo(id), null, id);
  const tags = new Map(topicDalil([...quran.sources, ...sunna.sources]).map((x) => [x.book, x.tag]));
  assert.equal(tags.get("quran:38:67-68"), "Коран Кораном");
  assert.equal([...tags].find(([b]) => b.startsWith("hadith:"))![1], "Достоверный хадис");
  assert.equal(tags.get("tafsir-ibn-al-jawzi"), "");
});
