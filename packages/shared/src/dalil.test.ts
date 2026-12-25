import { test } from "node:test";
import assert from "node:assert/strict";
import { arDigits, dalilArSource, HADITH_SETS, QUOTE_BOOKS, dalilCite, dalilFromStart, dalilLink, dalilSources, isDalilId, MAX_DALIL_SOURCES, newDalilId, parseTextReelSpec, reelQr, REELS_QR_LINK, qrInfo, juzOf, qrLines, qrLinesFor, qrLayoutOfStyle, qrModuleFor, qrSpan, qrStyleOf, QR_CTA, QR_CTA_COLORS, QR_SHOW_SEC, QR_STYLE_DEFAULT, parseUiPrefs, reelsLink, startSource, START_SOURCES } from "./index.ts";

test("passport ids are 8 letters and digits; the link opens the bot with «d_<id>»", () => {
  for (let i = 0; i < 50; i++) assert.ok(isDalilId(newDalilId()));
  assert.equal(dalilLink("ab12cd34"), "https://t.me/montazh24_bot?start=d_ab12cd34");
  assert.equal(dalilFromStart("/start d_ab12cd34"), "ab12cd34");
  assert.equal(dalilFromStart("/start@montazh24_bot d_ab12cd34"), "ab12cd34");
  for (const bad of ["/start", "/start d_AB12cd34", "/start d_ab12cd3", "/start x_ab12cd34", "/start d_ab12cd34 more", undefined]) assert.equal(dalilFromStart(bad), null);
  assert.ok(!isDalilId("../x/abcd"));
});

test("sources: only known books, names from our list, Arabic only for Arabic books, the same passage once", () => {
  const s = dalilSources([
    { k: "73:1", book: "ar-tafsir-ibn-kathir", text: "О закутавшийся…", ar: "يا أيها المزمل", translated: true, tag: "lang" },
    { k: "73:1", book: "ar-tafsir-ibn-kathir", text: "О закутавшийся…", ar: "يا أيها المزمل", translated: true, tag: "lang" },
    { k: "73:2", book: "tafsir-as-saadi-russian", text: "Простаивай ночь…", ar: "не должно быть" },
    { k: "73:3", book: "made-up-book", text: "x" },
    { k: "bad", book: "ar-tafsir-ibn-kathir", text: "x" },
    { k: "73:4", book: "ar-tafsir-ibn-kathir", text: "   " },
  ]);
  assert.equal(s.length, 2);
  assert.deepEqual(s[0], { k: "73:1", book: "ar-tafsir-ibn-kathir", title: "Ибн Касир", bookName: "Тафсир аль-Куран аль-Азым", author: "Исмаил ибн Касир (ум. 774 г. х.)", tag: "Язык", ru: "О закутавшийся…", ar: "يا أيها المزمل", translated: true });
  assert.equal(s[1]!.ar, "");
  assert.equal(s[1]!.translated, false);
  assert.match(dalilCite(s[0]!), /— Исмаил ибн Касир \(ум\. 774 г\. х\.\), «Тафсир аль-Куран аль-Азым», к аяту 73:1 \(перевод с арабского\)$/);
  assert.ok(dalilCite(s[0]!).includes("يا أيها المزمل\n— إسماعيل بن عمر بن كثير (ت ٧٧٤هـ)، «تفسير القرآن العظيم»\n\n— Исмаил ибн Касир"), "под арабским та же подпись по-арабски");
  assert.ok(!dalilCite(s[1]!).includes("—  "), "у русской книги арабской подписи нет");
  assert.deepEqual(dalilSources("nope"), []);
  const many = Array.from({ length: 200 }, (_, i) => ({ k: "1:1", book: "tafsir-as-saadi-russian", text: `t${i}` }));
  assert.equal(dalilSources(many).length, MAX_DALIL_SOURCES);
});

test("the reel's spec keeps the passport id and refuses anything else", () => {
  const base = { text: "x", language: "ar", voice: { provider: "openai", id: "alloy" },
    quran: { reciter: "ar.alafasy", ranges: [{ surah: 1, from: 1, to: 1 }], ayahs: [{ key: "1:1", n: 1, ar: "x", tr: "" }] } };
  assert.equal(parseTextReelSpec({ ...base, quran: { ...base.quran, dalil: "ab12cd34" } }).quran!.dalil, "ab12cd34");
  assert.throws(() => parseTextReelSpec({ ...base, quran: { ...base.quran, dalil: "../../x" } }));
});

test("the QR code of a reel: sources when there is a page, the bot («Создай свой ролик») when only the capsule is on", () => {
  assert.deepEqual(reelQr({ dalil: "ab12cd34", qr: "bot" }), { text: dalilLink("ab12cd34"), kind: "sources", when: "all", style: QR_STYLE_DEFAULT });
  assert.deepEqual(reelQr({ qr: "bot" }), { text: REELS_QR_LINK, kind: "bot", when: "all", style: QR_STYLE_DEFAULT });
  assert.equal(reelQr({ dalil: "ab12cd34", qr: "off" }), undefined, "страница есть, а код в кадре в виде треда выключен");
  assert.equal(reelQr({}), undefined);
  assert.equal(reelQr(undefined), undefined);
  // The facts of the reel's first ayah (a basmala put before another surah does not count), when and where.
  const r = reelQr({ qr: "bot", ayahs: [{ key: "1:1" }, { key: "94:5" }, { key: "94:6" }], qrWhen: "end", qrX: 0.3 })!;
  assert.deepEqual(r.info, { ar: "سورة الشرح", ru: "АШ-ШАРХ", place: "МЕККАНСКАЯ", surah: 94, juz: 30 });
  assert.equal(r.when, "end");
  assert.equal(r.x, 0.3);
  assert.equal(reelQr({ qr: "bot", qrWhen: "later", qrX: 7 })!.when, "all", "только из списка");
  assert.equal(reelQr({ qr: "bot", qrX: 7 })!.x, undefined);
  // Moved by hand to any place of the frame: its middle down the frame goes along; absent = the look's height.
  assert.equal(reelQr({ qr: "bot", qrX: 0.3, qrY: 0.72 })!.y, 0.72);
  assert.equal(r.y, undefined);
  assert.equal(reelQr({ qr: "bot", qrY: -1 })!.y, undefined);
  // Both links fit a version 4 code with correction Q (46 letters): the plate keeps one size.
  assert.ok(REELS_QR_LINK.length <= 46 && dalilLink("ab12cd34").length <= 46);
  // Медина и джуз: Аль-Бакара мединская, джуз 2 со 142-го аята; Ан-Наср мединская, Аль-Ихлас мекканская.
  assert.equal(qrInfo("2:255")!.place, "МЕДИНСКАЯ");
  assert.equal(qrInfo("2:255")!.juz, 3);
  assert.equal(juzOf(2, 141), 1);
  assert.equal(juzOf(2, 142), 2);
  assert.equal(qrInfo("110:1")!.place, "МЕДИНСКАЯ");
  assert.equal(qrInfo("112:1")!.place, "МЕККАНСКАЯ");
  assert.equal(qrInfo("115:1"), undefined);
  // The last line is the call to action: red for the sources, blue for the bot.
  assert.deepEqual(qrLines(qrInfo("94:5")!, "sources").map((l) => l.text), ["سورة الشرح", "АШ-ШАРХ", "МЕККАНСКАЯ", "СУРА 94 · ДЖУЗ 30", "ИСТОЧНИКИ ТАФСИРА"]);
  // No tafsir, the code leads to the bot: no last line for now (Mi 2026-12-21: «пока ничего не пиши»).
  assert.deepEqual(qrLines(qrInfo("94:5")!, "bot").map((l) => l.text), ["سورة الشرح", "АШ-ШАРХ", "МЕККАНСКАЯ", "СУРА 94 · ДЖУЗ 30"]);
  assert.equal(QR_CTA.bot, undefined);
  // When: the whole reel, its first seconds, its last ones; a short reel shows it for half its length.
  assert.deepEqual(qrSpan("all", 60), { from: 0.3, to: null });
  assert.deepEqual(qrSpan("start", 60), { from: 0.3, to: 0.3 + QR_SHOW_SEC });
  assert.deepEqual(qrSpan("end", 60), { from: 60 - QR_SHOW_SEC, to: null });
  assert.deepEqual(qrSpan("end", 6), { from: 3, to: null });
  const base = { text: "x", language: "ar", voice: { provider: "openai", id: "alloy" },
    quran: { reciter: "ar.alafasy", ranges: [{ surah: 1, from: 1, to: 1 }], ayahs: [{ key: "1:1", n: 1, ar: "x", tr: "" }] } };
  assert.equal(parseTextReelSpec({ ...base, quran: { ...base.quran, qr: "bot" } }).quran!.qr, "bot");
  assert.throws(() => parseTextReelSpec({ ...base, quran: { ...base.quran, qr: "https://evil.example" } }));
});

test("links carry where they were posted, and the admin counts them by the «/start» mark", () => {
  assert.equal(dalilLink("ab12cd34", "yt"), "https://t.me/montazh24_bot?start=d_ab12cd34-yt");
  assert.equal(reelsLink("pin"), "https://t.me/montazh24_bot?start=pin");
  assert.equal(dalilFromStart("/start d_ab12cd34-yt"), "ab12cd34");
  assert.equal(dalilFromStart("/start d_ab12cd34-tg"), "ab12cd34");
  assert.equal(dalilFromStart("/start d_ab12cd34-xx"), null);
  const cases: [string | undefined, string | null][] = [
    ["qr", "qr"], ["d_ab12cd34", "qr_sources"], ["d_ab12cd34-yt", "yt"], ["d_ab12cd34-pin", "pin"], ["d_ab12cd34-xx", "other"],
    ["yt", "yt"], ["pin", "pin"], ["tg", "tg"], ["foo", "other"], ["", null], [undefined, null], ["  ", null],
  ];
  for (const [p, want] of cases) assert.equal(startSource(p), want, String(p));
  for (const [p] of cases) { const s = startSource(p); if (s) assert.ok(START_SOURCES[s]); }
  // Every link we print fits the bot's 64-letter «/start» limit and is read back to its own source.
  assert.equal(startSource(dalilLink("ab12cd34", "pin").split("start=")[1]), "pin");
  assert.equal(startSource(reelsLink("tg").split("start=")[1]), "tg");
});

test("«Настройки → QR-код» (Mi 2026-12-21): размер, строки, подпись, шрифты; неверное поле — по умолчанию", () => {
  // Неверное поле не роняет остальные: шрифт не из списка — Amiri, длинная подпись — пустая.
  const st = qrStyleOf({ size: "l", place: "bl", cta: "own", ctaText: "Сканируй!", ctaColor: "red", arFont: "Comic Sans", look: "code" });
  assert.equal(st.size, "l");
  assert.equal(st.place, "bl");
  assert.equal(st.arFont, "Amiri Bold");
  assert.equal(qrStyleOf({ ctaText: "x".repeat(25) }).ctaText, "");
  assert.equal(qrStyleOf({ ctaText: "<b>" }).ctaText, "", "только буквы, цифры и простые знаки");
  assert.deepEqual(qrStyleOf("мусор"), QR_STYLE_DEFAULT);
  // Модуль 4, 5 и 6 px в кадре 1080.
  assert.deepEqual(["s", "m", "l"].map((k) => qrModuleFor(1080, k as "s" | "m" | "l")), [4, 5, 6]);
  // «Только код»: сведений нет, своя подпись заглавными своим цветом, раскладка — под кодом.
  const info = qrInfo("94:5")!;
  assert.deepEqual(qrLinesFor(info, "bot", st).map((l) => [l.text, l.color]), [["СКАНИРУЙ!", QR_CTA_COLORS.red]]);
  assert.equal(qrLayoutOfStyle(st), "column");
  // Строки выключаются по одной; «Без подписи» убирает и «Источники тафсира».
  const some = qrStyleOf({ ru: false, num: false, cta: "none" });
  assert.deepEqual(qrLinesFor(info, "sources", some).map((l) => l.text), ["سورة الشرح", "МЕККАНСКАЯ"]);
  assert.deepEqual(qrLinesFor(info, "sources", QR_STYLE_DEFAULT), qrLines(info, "sources"));
  // В ролик идут настройки; «Когда» со страницы сильнее, без него — из настроек.
  assert.equal(reelQr({ qr: "bot", qrStyle: { when: "end" } })!.when, "end");
  assert.equal(reelQr({ qr: "bot", qrWhen: "start", qrStyle: { when: "end" } })!.when, "start");
  assert.equal(reelQr({ qr: "bot", qrStyle: { size: "s" } })!.style.size, "s");
  // ui-prefs хранит их полем `qr`.
  assert.equal(parseUiPrefs({ qr: { look: "code" } }).qr!.look, "code");
});

test("арабское имя автора и книги над оригиналом цитаты у каждой книги, хадиса и аята (Mi 2026-12-23)", () => {
  const ar = /^[\u0600-\u06FF\s()،,.]+$/;
  for (const [id, b] of Object.entries(QUOTE_BOOKS)) {
    assert.match(b.arBook, ar, `${id}: название книги по-арабски`);
    assert.match(b.arAuthor, ar, `${id}: автор по-арабски`);
    // A death year in the Russian line is there in the Arabic one too, with the same number.
    const y = /ум\. (?:после )?(\d+) г\. х\./.exec(b.author)?.[1];
    if (y) assert.ok(b.arAuthor.includes(arDigits(y)), `${id}: год ${y}`);
  }
  for (const [id, b] of Object.entries(HADITH_SETS)) assert.match(b.arBook + b.arAuthor, ar, id);
  assert.deepEqual(dalilArSource("tafsir-al-razi"), { author: "فخر الدين الرازي (ت ٦٠٦هـ)", book: "مفاتيح الغيب" });
  assert.deepEqual(dalilArSource("hadith:bukhari:1145"), { author: "محمد بن إسماعيل البخاري (ت ٢٥٦هـ)", book: "صحيح البخاري، رقم ١١٤٥" });
  assert.deepEqual(dalilArSource("quran:39:22"), { author: "القرآن الكريم", book: "سورة الزمر، الآية ٢٢" });
  assert.equal(dalilArSource("made-up-book"), null);
});
