import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeTrends, ayahRefIn, quranSignal, spamReason, titleKey, isoSeconds, reciterIn, shortNumber, tagsIn, trendMessages, type TrendVideo } from "./index.ts";

test("YouTube lengths: PT1M5S is 65 seconds, junk is 0", () => {
  assert.equal(isoSeconds("PT1M5S"), 65);
  assert.equal(isoSeconds("PT45S"), 45);
  assert.equal(isoSeconds("PT1H"), 3600);
  assert.equal(isoSeconds("P0D"), 0);
  assert.equal(isoSeconds("nope"), 0);
});

test("a place in the Quran from a title, only one that exists", () => {
  assert.deepEqual(ayahRefIn("За тягостью облегчение | Коран 94:5–6"), { surah: 94, from: 5, to: 6 });
  assert.deepEqual(ayahRefIn("Ayatul Kursi (2:255) Alafasy"), { surah: 2, from: 255, to: 255 });
  assert.deepEqual(ayahRefIn("سورة الكهف ١٨:١٠"), { surah: 18, from: 10, to: 10 });
  assert.equal(ayahRefIn("94:9"), null, "Аш-Шарх has 8 ayahs");
  assert.equal(ayahRefIn("0:30 time"), null);
  assert.equal(ayahRefIn("12:30:15 stream"), null, "a clock is not an ayah");
});

test("reciters and themes in titles, in three scripts", () => {
  assert.equal(reciterIn("Surah Ar-Rahman | Yasser Al-Dosari"), "Ясир ад-Даусари");
  assert.equal(reciterIn("تلاوة خاشعة للشيخ إسلام صبحي"), "Ислам Субхи");
  assert.equal(reciterIn("Мишари Афаси — сура Ясин"), "Мишари аль-Афаси");
  assert.equal(reciterIn("beautiful voice"), null);
  assert.deepEqual(tagsIn("Коран для сна, успокоение души"), ["успокоение, сон"]);
  assert.ok(tagsIn("Very emotional recitation 😭").includes("эмоционально, плач"));
  assert.deepEqual(tagsIn("Персона будет рада"), [], "parts of other words don't count");
});

test("numbers read short", () => {
  assert.equal(shortNumber(1_234_567), "1,2 млн");
  assert.equal(shortNumber(45_300), "45 тыс.");
  assert.equal(shortNumber(980), "980");
});

const now = new Date("2026-12-21T06:00:00Z");
const v = (id: string, title: string, views: number, daysAgo: number, seconds = 30, ru = false): TrendVideo =>
  ({ id, title, channel: "ch", published: new Date(now.getTime() - daysAgo * 86_400_000).toISOString(), views, likes: 0, seconds, ru });

test("the report: fresh hits first, each video once, long videos left out, surahs and reciters counted", () => {
  const rep = analyzeTrends([
    v("a", "Surah Yasin 36:58 Sudais", 700_000, 7),
    v("b", "Сура Аш-Шарх 94:5-6 Даусари", 300_000, 1, 15, true),
    v("b", "Сура Аш-Шарх 94:5-6 Даусари", 300_000, 1, 15, true),
    v("c", "Full surah Al-Baqarah", 5_000_000, 3, 3600),
    v("d", "سورة الملك المعيقلي", 50_000, 2, 59),
  ], now);
  assert.deepEqual(rep.rows.map((r) => r.id), ["b", "a", "d"]);
  assert.equal(rep.rows[0]!.perDay, 300_000);
  assert.deepEqual(rep.surahs.map((s) => s.surah), [36, 94, 67]);
  assert.deepEqual(rep.reciters.map((r) => r.name), ["Абдуррахман ас-Судейс", "Ясир ад-Даусари", "Махер аль-Муайкли"]);
  assert.deepEqual(rep.lengths.map((l) => l.videos), [1, 1, 1, 0]);
  const msgs = trendMessages(rep);
  assert.equal(msgs.length, 3);
  assert.match(msgs[0]!, /youtube\.com\/shorts\/b/);
  assert.match(msgs[1]!, /По-русски/);
  assert.match(msgs[2]!, /Я Син \(36\)/);
  for (const m of msgs) assert.ok(m.length < 4096);
});

test("titles can't break the message markup", () => {
  const msgs = trendMessages(analyzeTrends([v("x", "<b>Quran</b> & \"more\"", 10, 1)], now));
  assert.match(msgs[0]!, /&lt;b&gt;Quran&lt;\/b&gt; &amp; &quot;more&quot;/);
});

test("an empty week says so", () => {
  assert.match(trendMessages(analyzeTrends([], now))[0]!, /не нашёл/);
});

test("spam under Quran hashtags is left out (Mi 2026-12-20: AI cartoons with footballers)", () => {
  const ai = { ...v("s1", "Surah Al-Fatiha ✨💞 Prayer for Guidance #quranshorts #surahalfatiha", 34_000_000, 3, 22),
    description: "This video is fully animated and created using AI tools, inspired by Studio Ghibli style." };
  assert.match(spamReason(ai)!, /^word:(ai tools|fully animated)/);
  assert.equal(spamReason({ title: "goal", category: "17" }), "category");
  assert.match(spamReason({ title: "#quranshorts #surahalfatiha #quran #shorts cr:@RovsSi" })!, /cr:@/);
  assert.equal(spamReason({ title: "Surah Ar-Rahman | Yasser Al-Dosari", description: "Beautiful recitation", category: "27" }), null);
  assert.equal(titleKey("Surah Al-Fatiha ✨💞 Prayer for Guidance #quranshorts"), "surah al fatiha prayer for guidance");
  const farm = (id: string, ch: string) => ({ ...v(id, "Surah Al-Fatiha ✨ Prayer for Guidance #shorts", 5_000_000, 1, 14), channel: ch });
  const rep = analyzeTrends([ai, farm("f1", "a"), farm("f2", "b"), farm("f3", "c"),
    { ...v("ok1", "Surah Yasin recitation", 10_000, 1), channel: "x" }, { ...v("ok2", "Surah Yasin recitation", 9_000, 1), channel: "y" }, { ...v("ok3", "Surah Yasin recitation", 8_000, 1), channel: "z" }], now);
  assert.deepEqual(rep.rows.map((r) => r.id), ["ok1", "ok2", "ok3"], "a short shared title is not a farm");
  assert.equal(rep.spam, 4);
  assert.match(trendMessages(rep)[0]!, /ещё 4 отсеяно: спам и ролики не про Коран/);
});

test("only videos with a sign of the Quran stay (Mi 2026-12-20, second wave: footballers, cartoons)", () => {
  assert.equal(quranSignal({ title: "Surah Al-Fatiha 💕✨ Prayer for GuidancePrayer #quranshorts #surahalfatiha", channel: "Maluwaofficial", description: "#quran #shorts" }), false);
  assert.equal(quranSignal({ title: "Muslim Choices... ☝️🌸☪️ #shorts #islam #muslim #allah #foryou", channel: "c" }), false);
  assert.equal(quranSignal({ title: "When The Storm Came, His Salah Protected Him 🤲 | Day 1 vs Day 490", channel: "c" }), false);
  assert.equal(quranSignal({ title: "Lanjutin Ayat Juz 15, Jawaban & Hafalannya Bikin Merinding #Shorts", channel: "c" }), true);
  assert.equal(quranSignal({ title: "The most beautiful voice in the world?#quran", channel: "c" }), true);
  assert.equal(quranSignal({ title: "Сура Ясин | Мишари Афаси", channel: "c" }), true);
  assert.equal(quranSignal({ title: "سورة الملك", channel: "c", description: "تَبَٰرَكَ ٱلَّذِى بِيَدِهِ ٱلْمُلْكُ" }), true);
  assert.equal(quranSignal({ title: "Коран для сна", channel: "c" }), true);
  // A spam channel loses all its videos, even one that looks like a recitation.
  const rep = analyzeTrends([
    { ...v("a", "Surah Al-Fatiha recitation", 100, 1), channel: "farm", description: "fully animated with AI tools" },
    { ...v("b", "Quran recitation Surah Yasin", 90, 1), channel: "farm" },
    { ...v("c", "Quran recitation Surah Yasin", 80, 1), channel: "honest" },
  ], now);
  assert.deepEqual(rep.rows.map((r) => r.id), ["c"]);
});
