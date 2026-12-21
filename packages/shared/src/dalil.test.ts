import { test } from "node:test";
import assert from "node:assert/strict";
import { dalilCite, dalilFromStart, dalilLink, dalilSources, isDalilId, MAX_DALIL_SOURCES, newDalilId, parseTextReelSpec, QR_CAPTIONS, reelQr, REELS_QR_LINK } from "./index.ts";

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

test("the QR code of a reel: sources when there is a page, the bot («Создать Reels») when only the capsule is on", () => {
  assert.deepEqual(reelQr({ dalil: "ab12cd34", qr: "bot" }), { text: dalilLink("ab12cd34"), caption: "Источники" });
  assert.deepEqual(reelQr({ qr: "bot" }), { text: REELS_QR_LINK, caption: "Создать Reels" });
  assert.equal(reelQr({}), undefined);
  assert.equal(reelQr(undefined), undefined);
  // The bot's link is longer than 32 letters, so its code is version 3 like the passport's: the plate keeps its size.
  assert.ok(REELS_QR_LINK.length > 32 && REELS_QR_LINK.length <= 53);
  assert.ok(QR_CAPTIONS.includes(reelQr({ qr: "bot" })!.caption));
  const base = { text: "x", language: "ar", voice: { provider: "openai", id: "alloy" },
    quran: { reciter: "ar.alafasy", ranges: [{ surah: 1, from: 1, to: 1 }], ayahs: [{ key: "1:1", n: 1, ar: "x", tr: "" }] } };
  assert.equal(parseTextReelSpec({ ...base, quran: { ...base.quran, qr: "bot" } }).quran!.qr, "bot");
  assert.throws(() => parseTextReelSpec({ ...base, quran: { ...base.quran, qr: "https://evil.example" } }));
});
