import { test } from "node:test";
import assert from "node:assert/strict";
import {
  splitAyah, splitTranslation, checkedSplit, CHECKED_SPLITS, ayahNumberMark, ayahTextSum,
  AYAH_GAP_SEC, ayahAudioUrl, ayahLabel, ayahRangeLabel, LABEL_WORD_FORMATS, mergeJoinedAyahs, bareArabic, checkRanges, chunkAyah, globalAyah, parseTextReelSpec, quranTimeline, timelineAt, stripBasmala,
  SURAH_AYAHS, SURAH_NAMES, MAX_QURAN_AYAHS, MAX_TAFSIR_CHARS, parseQuranPrefs, partBorders, QuranPartSchema, TAFSIR_LINE_WORDS, tafsirLines, SENTENCE_WORDS, splitUnit,
} from "./index.ts";

test("114 сур, 6236 аятов", () => {
  assert.equal(SURAH_AYAHS.length, 114);
  assert.equal(SURAH_NAMES.length, 114);
  assert.equal(SURAH_AYAHS.reduce((a, b) => a + b, 0), 6236);
});

test("сквозной номер аята", () => {
  assert.equal(globalAyah(1, 1), 1);
  assert.equal(globalAyah(2, 1), 8);
  assert.equal(globalAyah(2, 255), 262); // аят аль-Курси, как в адресе аудио у alquran.cloud
  assert.equal(globalAyah(114, 6), 6236);
});

test("проверка диапазонов", () => {
  assert.deepEqual(checkRanges([{ surah: 2, from: 255, to: 257 }]), { ok: true, ranges: [{ surah: 2, from: 255, to: 257 }], count: 3 });
  assert.equal(checkRanges([{ surah: 1, from: 1, to: 8 }]).ok, false);
  assert.equal(checkRanges([{ surah: 2, from: 5, to: 3 }]).ok, false);
  // Предел теперь длина ролика, а не 30 аятов (Mi 2026-12-20): «Ан-Наба» 1–40 проходит, предел аятов только технический.
  assert.equal(checkRanges([{ surah: 78, from: 1, to: 40 }]).ok, true);
  assert.ok(MAX_QURAN_AYAHS >= 286, "целая самая длинная сура помещается");
  assert.equal(checkRanges([{ surah: 2, from: 1, to: 286 }, { surah: 3, from: 1, to: MAX_QURAN_AYAHS - 285 }]).ok, false);
  assert.equal(checkRanges([]).ok, false);
  assert.equal(checkRanges("1:1").ok, false);
});

test("басмала снимается только с начала первого аята суры (кроме аль-Фатихи)", () => {
  const withB = "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ الٓمٓ";
  assert.equal(stripBasmala(withB, 2, 1), "الٓمٓ");
  assert.equal(stripBasmala("بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ", 1, 1), "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ");
  assert.equal(stripBasmala(withB, 2, 2), withB);
  const other = "ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَٰلَمِينَ";
  assert.equal(stripBasmala(other, 3, 1), other);
  assert.equal(bareArabic("ٱللَّهِ"), "الله");
});

test("длинный аят делится на почти равные части, текст не меняется", () => {
  const ws = Array.from({ length: 16 }, (_, i) => `w${i}`);
  const parts = chunkAyah(ws.join(" "), 7);
  assert.deepEqual(parts.map((p) => p.split(" ").length), [6, 6, 4]);
  assert.equal(parts.join(" "), ws.join(" "));
  assert.deepEqual(chunkAyah("قُلْ هُوَ ٱللَّهُ أَحَدٌ"), ["قُلْ هُوَ ٱللَّهُ أَحَدٌ"]);
  // Знак паузы остаётся при слове перед ним и не считается словом.
  const withMark = "a b c d e f ۚ g h i j k l m";
  const p2 = chunkAyah(withMark, 7);
  assert.equal(p2.join(" "), withMark);
  assert.ok(p2.every((x) => /^\p{L}/u.test(x)));
});

test("тайминг: части аята внутри его звука, перевод на весь аят, между аятами пауза", () => {
  const ayahs = [
    { ar: "a1 a2 a3 a4 a5 a6 a7 a8 a9 a10", tr: "Перевод первого" },
    { ar: "b1 b2", tr: "" },
    { ar: "c1", tr: "Третий" },
  ];
  const { words, phrases } = quranTimeline(ayahs, [6, 2, 1.5], 0.25);
  assert.equal(words.length, 2 + 1 + 1);
  assert.ok(words[0]!.start >= 0.25 && words[1]!.end <= 0.25 + 6);
  assert.ok(words[2]!.start - words[1]!.end > 0.6, "новый аят начинает новую строку субтитров");
  assert.ok(Math.abs(words[2]!.start - (0.25 + 6 + AYAH_GAP_SEC + 0.05)) < 0.01);
  // In parts each part has its own piece of the translation.
  assert.deepEqual(phrases, [{ i0: 0, i1: 0, text: "Перевод" }, { i0: 1, i1: 1, text: "первого" }, { i0: 3, i1: 3, text: "Третий" }]);
});

test("аят целиком: одна строка на аят, без разрывов по времени", () => {
  const ayahs = [{ ar: "a1 a2 a3 a4 a5 a6 a7 a8 a9 a10 a11 a12 a13 a14 a15", tr: "Перевод" }, { ar: "b1", tr: "Второй" }];
  const { words, phrases } = quranTimeline(ayahs, [9, 2], 0.25, AYAH_GAP_SEC, Infinity);
  assert.equal(words.length, 2);
  assert.equal(words[0]!.w, ayahs[0]!.ar);
  assert.ok(Math.abs(words[0]!.start - 0.25) < 0.1 && words[0]!.end <= 0.25 + 9);
  assert.deepEqual(phrases.map((p) => [p.i0, p.i1]), [[0, 0], [1, 1]]);
});

test("адрес аудио только из списка чтецов", () => {
  assert.equal(ayahAudioUrl("ar.alafasy", 262, 128), "https://cdn.islamic.network/quran/audio/128/ar.alafasy/262.mp3");
  assert.throws(() => ayahAudioUrl("../x" as never, 1, 128));
  assert.throws(() => ayahAudioUrl("ar.alafasy", 7000, 128));
  assert.equal(ayahAudioUrl("ea.dussary", 262, 128), "https://everyayah.com/data/Yasser_Ad-Dussary_128kbps/002255.mp3");
  assert.equal(ayahAudioUrl("ea.minshawy", 6236, 64), "https://everyayah.com/data/Minshawy_Murattal_128kbps/114006.mp3");
  assert.equal(ayahAudioUrl("ea.qatami", 1, 64), "https://everyayah.com/data/Nasser_Alqatami_128kbps/001001.mp3");
});

test("спецификация ролика принимает часть «Коран»", () => {
  const spec = parseTextReelSpec({
    text: "x", voice: { provider: "openai", id: "alloy" },
    quran: { reciter: "ar.husary", translation: "ru.kuliev", ranges: [{ surah: 112, from: 1, to: 4 }], ayahs: [{ key: "112:1", n: 6222, ar: "قُلْ هُوَ ٱللَّهُ أَحَدٌ", tr: "Скажи: «Он — Аллах Единый»" }] },
  });
  assert.equal(spec.quran?.reciter, "ar.husary");
  assert.throws(() => parseTextReelSpec({ text: "x", voice: { provider: "openai", id: "alloy" }, quran: { reciter: "evil", ranges: [{ surah: 1, from: 1, to: 1 }], ayahs: [] } }));
});

test("выбранные кадры принимаются только с CDN Pixabay и Pexels", () => {
  const base = { text: "x", voice: { provider: "openai", id: "alloy" } };
  const ok = parseTextReelSpec({ ...base, visuals: { picked: [{ url: "https://cdn.pixabay.com/video/a.mp4", type: "video" }, { url: "https://images.pexels.com/photos/1/a.jpeg", type: "image" }] } });
  assert.equal(ok.visuals.picked.length, 2);
  assert.throws(() => parseTextReelSpec({ ...base, visuals: { picked: [{ url: "https://evil.example/a.mp4", type: "video" }] } }));
  assert.throws(() => parseTextReelSpec({ ...base, visuals: { picked: [{ url: "http://cdn.pixabay.com/a.mp4", type: "video" }] } }));
});

test("настройки страницы Корана: неверное поле отбрасывается, остальное сохраняется", async () => {
  const { parseQuranPrefs } = await import("./index.ts");
  const p = parseQuranPrefs({ reciter: "ar.abdulsamad", translation: "ru.kuliev", rows: [{ surah: 2, from: 255, to: 257 }], format: "4:5", color: "warm", themes: ["nature"], titleText: "не храним", look: "x", tafsirOn: true });
  assert.equal(p.tafsirOn, true);
  assert.equal(p.reciter, "ar.abdulsamad");
  assert.deepEqual(p.rows, [{ surah: 2, from: 255, to: 257 }]);
  assert.equal(p.format, "4:5");
  assert.equal((p as Record<string, unknown>).titleText, undefined);
  const bad = parseQuranPrefs({ reciter: "evil", format: "3:1", shotSec: 99, translation: "ru.kuliev", tafsirOn: "yes" });
  assert.deepEqual(bad, { translation: "ru.kuliev" });
  assert.deepEqual(parseQuranPrefs("x"), {});
  assert.deepEqual(parseQuranPrefs(null), {});
});

test("тафсир на экране: строки по предложениям или до 12 слов, у каждой пустое слово-время", () => {
  const text = "Аллах Един. Он Живой, Поддерживающий жизнь, Его не охватывает ни дремота, ни сон, Ему принадлежит всё на небесах и на земле и всё между ними.";
  const ws = text.split(" ").map((w, i) => ({ w, start: 10 + i * 0.4, end: 10 + i * 0.4 + 0.3 }));
  const r = tafsirLines(ws, 5);
  assert.equal(r.phrases[0]!.text, "Аллах Един.");
  assert.ok(r.phrases.every((p) => p.text.split(" ").length <= TAFSIR_LINE_WORDS));
  assert.equal(r.phrases.map((p) => p.text).join(" "), text, "весь текст, по порядку, без изменений");
  assert.equal(r.words.length, r.phrases.length);
  assert.ok(r.words.every((w) => w.w === ""));
  assert.deepEqual(r.phrases.map((p) => [p.i0, p.i1]), r.words.map((_, i) => [5 + i, 5 + i]));
  assert.equal(r.words[0]!.start, 10);
  assert.equal(r.words[0]!.end, ws[1]!.end);
});

test("тафсир в spec и в сохранённом выборе: границы проверяются", () => {
  const base = { reciter: "ar.alafasy", ranges: [{ surah: 1, from: 1, to: 1 }], ayahs: [{ key: "1:1", n: 1, ar: "x" }] };
  const ok = QuranPartSchema.parse({ ...base, tafsir: { slug: "russian-mokhtasar", text: " Кратко. " } });
  assert.deepEqual(ok.tafsir, { slug: "russian-mokhtasar", text: "Кратко.", voice: "tts", showText: true });
  assert.equal(QuranPartSchema.safeParse({ ...base, tafsir: { slug: "russian-mokhtasar", text: "а".repeat(MAX_TAFSIR_CHARS + 1) } }).success, false);
  assert.equal(QuranPartSchema.safeParse({ ...base, tafsir: { slug: "nope", text: "x" } }).success, false);
  const p = parseQuranPrefs({ tafsirOn: true, tafsirText: "Текст", tafsirFor: "russian-mokhtasar|2:255-255", tafsirMode: "summary", tafsirSec: 60, tafsirVoice: "own", tafsirOwn: "bad", tafsirShow: false });
  assert.deepEqual(p, { tafsirOn: true, tafsirText: "Текст", tafsirFor: "russian-mokhtasar|2:255-255", tafsirMode: "summary", tafsirSec: 60, tafsirVoice: "own", tafsirShow: false });
});

test("частями: аят делится по знакам остановки, перевод на столько же частей, текст не меняется", () => {
  const ar = "ٱللَّهُ لَآ إِلَٰهَ إِلَّا هُوَ ٱلْحَىُّ ٱلْقَيُّومُ ۚ لَا تَأْخُذُهُۥ سِنَةٌ وَلَا نَوْمٌ ۚ لَّهُۥ مَا فِى ٱلسَّمَٰوَٰتِ وَمَا فِى ٱلْأَرْضِ ۗ";
  const tr = "Аллах - нет божества, кроме Него, Живого, Вседержителя. Им не овладевают ни дремота, ни сон. Ему принадлежит то, что на небесах, и то, что на земле.";
  const r = splitAyah(ar, tr, 7);
  assert.equal(r.ar.length, 3);
  assert.ok(r.ar.every((p) => p.endsWith("ۚ") || p.endsWith("ۗ")));
  assert.deepEqual(r.tr, ["Аллах - нет божества, кроме Него, Живого, Вседержителя.", "Им не овладевают ни дремота, ни сон.", "Ему принадлежит то, что на небесах, и то, что на земле."]);
  // Nothing is lost or changed: the parts joined give the texts back.
  assert.equal(r.ar.join(" ").replace(/\s+/g, " "), ar.replace(/\s+/g, " "));
  assert.equal(r.tr.join(" "), tr);
  // A short ayah stays whole.
  assert.deepEqual(splitAyah("قُلْ هُوَ ٱللَّهُ أَحَدٌ", "Скажи: «Он — Аллах Единый».", 7), { ar: ["قُلْ هُوَ ٱللَّهُ أَحَدٌ"], tr: ["Скажи: «Он — Аллах Единый»."] });
  // Fewer translation words than parts: the rest of the parts get no line.
  assert.deepEqual(splitTranslation("Одно", [1, 1]), ["Одно", ""]);
});

test("части аята меняются на паузах чтеца и только во время чтения, не во время озвученного перевода", () => {
  // Three parts of about equal letters; the reciter pauses at 2.6 s and 7.9 s (not at the even thirds 3.3 / 6.6).
  const chunks = ["قُلْ هُوَ ٱللَّهُ", "أَحَدٌ ٱللَّهُ ٱلصَّمَدُ", "لَمْ يَلِدْ وَلَمْ"];
  const even = partBorders(chunks, 10, []);
  assert.equal(even.length, 2);
  const snapped = partBorders(chunks, 10, [0.1, 2.6, 7.9, 9.9]);
  assert.deepEqual(snapped, [2.6, 7.9]);
  // A pause far from every border is not used.
  assert.deepEqual(partBorders(chunks, 30, [29]), partBorders(chunks, 30, []));

  // Ayah read for 4 s, then its translation for 3 s: the parts stay within the 4 s, the last one stays to the end.
  const ar = "ذَٰلِكَ ٱلْكِتَٰبُ لَا رَيْبَ ۛ فِيهِ ۛ هُدًى لِّلْمُتَّقِينَ ٱلَّذِينَ يُؤْمِنُونَ بِٱلْغَيْبِ وَيُقِيمُونَ ٱلصَّلَوٰةَ";
  const { words } = quranTimeline([{ ar, tr: "Это Писание, в котором нет сомнения, верный путь для богобоязненных." }], [7.4], 0.25, AYAH_GAP_SEC, 7, { arDurs: [4], pauses: [[2]] });
  assert.ok(words.length >= 2);
  assert.ok(words.slice(0, -1).every((w) => w.end <= 0.25 + 4.01), JSON.stringify(words));
  assert.ok(Math.abs(words.at(-1)!.end - (0.25 + 7.4 - 0.05)) < 0.01);
});

test("перевод после аята: если перевод уже под аятом, кадр не меняется; без него перевод один, вместо аята", () => {
  const ayahs = [{ ar: "قُلْ هُوَ ٱللَّهُ أَحَدٌ", tr: "Скажи: «Он — Аллах Единый»." }];
  // The reciter reads 3 s, a 0.4 s pause, the narrator reads 2.6 s: the block is 6 s.
  // Mi 2026-12-17: the translation is already under the ayah — the ayah and its translation stay while it is read.
  const r = quranTimeline(ayahs, [6], 0.25, AYAH_GAP_SEC, Infinity, { arDurs: [3], trGap: 0.4 });
  assert.equal(r.words.length, 2);
  assert.ok(r.words[0]!.end <= 0.25 + 3.05, "подсветка не стоит на последнем слове, пока читают перевод");
  assert.equal(r.words[1]!.w, "");
  assert.equal(r.words[1]!.hold, true);
  assert.ok(Math.abs(r.words[1]!.start - r.words[0]!.end) < 0.001, "аят не пропадает между чтецом и переводом");
  assert.ok(Math.abs(r.words[1]!.end - (0.25 + 6 - 0.05)) < 0.01);
  assert.deepEqual(r.phrases, [{ i0: 0, i1: 1, text: "Скажи: «Он — Аллах Единый»." }]);
  assert.deepEqual(r.spans, [{ start: 0.25, end: 6.25 }]);
  assert.deepEqual(timelineAt(r, 5), { main: "قُلْ هُوَ ٱللَّهُ أَحَدٌ", tr: "Скажи: «Он — Аллах Единый».", i: 1 });
  // Без русских субтитров под аятом: аят уходит, когда чтец закончил, и пока читают перевод — только его текст.
  const solo = quranTimeline(ayahs, [6], 0.25, AYAH_GAP_SEC, Infinity, { arDurs: [3], trGap: 0.4, subs: false });
  assert.equal(solo.words.length, 2);
  assert.equal(solo.words[1]!.w, "");
  assert.equal(solo.words[1]!.hold, undefined);
  assert.ok(Math.abs(solo.words[1]!.start - (0.25 + 3.4)) < 0.01);
  assert.deepEqual(solo.phrases, [{ i0: 1, i1: 1, text: "Скажи: «Он — Аллах Единый»." }]);
  // С подсветкой слова: держится вся часть, ни одно слово не горит (hold после последнего слова).
  const hl = quranTimeline(ayahs, [6], 0.25, AYAH_GAP_SEC, Infinity, { arDurs: [3], trGap: 0.4, wordTimes: [[[0, 600], [600, 1200], [1200, 2000], [2000, 2900]]] });
  assert.equal(hl.words.length, 5);
  assert.equal(hl.words[4]!.hold, true);
  assert.deepEqual(hl.phrases, [{ i0: 0, i1: 4, text: "Скажи: «Он — Аллах Единый»." }]);
  // Без русских субтитров под аятом и без текста перевода: строк перевода нет.
  assert.equal(quranTimeline(ayahs, [6], 0.25, AYAH_GAP_SEC, Infinity, { arDurs: [3], trGap: 0.4, subs: false, trText: false }).phrases.length, 0);
  assert.equal(ayahLabel("2:23"), "Аль-Бакара · 23");
  assert.equal(ayahLabel("52:6", "pipe"), "52 | 6");
  assert.equal(ayahLabel("20:46", "colon"), "20:46");
  assert.equal(ayahLabel("19:95", "bars"), "| 19:95 |");
  assert.equal(ayahLabel("2:67", "namepipe"), "Аль-Бакара | 67");
});

test("связанные аяты по предложениям режутся по границе каждого аята, перевод на своём месте (78:37–38)", () => {
  const a37 = { key: "78:37", ar: "رَّبِّ ٱلسَّمَٰوَٰتِ وَٱلْأَرْضِ وَمَا بَيْنَهُمَا ٱلرَّحْمَٰنِ ۖ لَا يَمْلِكُونَ مِنْهُ خِطَابًۭا", tr: "Господа небес и земли и того, что между ними, Милостивого, с Которым они не посмеют даже заговорить." };
  const a38 = { key: "78:38", ar: "يَوْمَ يَقُومُ ٱلرُّوحُ وَٱلْمَلَٰٓئِكَةُ صَفًّۭا ۖ لَّا يَتَكَلَّمُونَ إِلَّا مَنْ أَذِنَ لَهُ ٱلرَّحْمَٰنُ وَقَالَ صَوَابًۭا", tr: "В тот день, когда Дух (Джибрил) и ангелы станут рядами, не будет говорить никто, кроме тех, кому позволит Милостивый, и говорить они будут правду." };
  const m = mergeJoinedAyahs([a37, a38], true);
  const sp = splitUnit(m, SENTENCE_WORDS, "sentences");
  const s37 = splitAyah(a37.ar, a37.tr, SENTENCE_WORDS, a37.key, "sentences"), s38 = splitAyah(a38.ar, a38.tr, SENTENCE_WORDS, a38.key, "sentences");
  assert.deepEqual(sp.tr, [...s37.tr, ...s38.tr]);
  assert.equal(sp.ar.length, sp.tr.length);
  // Номер 37 закрывает свою часть, ни одна часть не держит конец 37 и начало 38.
  assert.ok(sp.ar[s37.ar.length - 1]!.endsWith(ayahNumberMark("78:37")));
  assert.ok(sp.ar.every((x) => !/\u06DD[\u0660-\u0669]+\s+\S/.test(x)));
  assert.equal(sp.ar.join(" "), m.ar);
  // Без номеров — те же части, без знака.
  assert.equal(splitUnit(mergeJoinedAyahs([a37, a38], false), SENTENCE_WORDS, "sentences").ar.join(" "), `${a37.ar} ${a38.ar}`);
  // Одиночный аят режется как раньше.
  assert.deepEqual(splitUnit({ ...a38 }, SENTENCE_WORDS, "sentences"), s38);
});

test("перевод после разбитого аята: части возвращаются под своими кусками перевода, плашки без арабского нет (78:38)", () => {
  // Mi 2026-12-20: Ан-Наба 38 по предложениям, диктор читает перевод после аята — была плашка с одним переводом.
  const ar = "يَوْمَ يَقُومُ ٱلرُّوحُ وَٱلْمَلَٰٓئِكَةُ صَفًّا ۖ لَّا يَتَكَلَّمُونَ إِلَّا مَنْ أَذِنَ لَهُ ٱلرَّحْمَٰنُ وَقَالَ صَوَابًۭا";
  const tr = "В тот день, когда Дух (Джибрил) и ангелы станут рядами, не будет говорить никто, кроме тех, кому позволит Милостивый, и говорить они будут правду.";
  const r = quranTimeline([{ ar, tr, key: "78:38" }], [16], 0.25, AYAH_GAP_SEC, SENTENCE_WORDS, { arDurs: [6], trGap: 0.4, mode: "sentences", num: true });
  const sp = splitAyah(ar, tr, SENTENCE_WORDS, "78:38", "sentences");
  assert.equal(sp.ar.length, 2);
  assert.ok(r.words.every((w) => w.w), "нет пустого слова: арабский не уходит, пока читают перевод");
  const again = r.words.filter((w) => w.again);
  assert.equal(again.length, 2);
  assert.deepEqual(again.map((w) => w.w), r.words.filter((w) => !w.again).map((w) => w.w), "те же части, с номером в конце");
  assert.ok(Math.abs(again[0]!.start - r.words[1]!.end) < 0.001, "без провала между чтецом и переводом");
  assert.ok(Math.abs(again[1]!.end - (0.25 + 16 - 0.05)) < 0.01);
  assert.ok(again[0]!.end > again[0]!.start && Math.abs(again[0]!.end - again[1]!.start) < 0.001);
  // Под каждой частью свой кусок перевода, и в чтении, и пока читает диктор.
  assert.deepEqual(r.phrases.map((p) => p.text), [...sp.tr, ...sp.tr]);
  assert.deepEqual(timelineAt(r, 8).tr, sp.tr[0]);
  assert.deepEqual(timelineAt(r, 14).tr, sp.tr[1]);
  // Без русских субтитров под аятом — как прежде: арабский уходит, перевод один.
  const solo = quranTimeline([{ ar, tr, key: "78:38" }], [16], 0.25, AYAH_GAP_SEC, SENTENCE_WORDS, { arDurs: [6], trGap: 0.4, mode: "sentences", subs: false });
  assert.ok(!solo.words.some((w) => w.again));
  assert.equal(solo.words.at(-1)!.w, "");
});

test("аят без знаков остановки режется там, где начинается новая часть фразы, и перевод совпадает (2:23)", () => {
  const ar = "وَإِن كُنتُمْ فِى رَيْبٍ مِّمَّا نَزَّلْنَا عَلَىٰ عَبْدِنَا فَأْتُوا۟ بِسُورَةٍ مِّن مِّثْلِهِۦ وَٱدْعُوا۟ شُهَدَآءَكُم مِّن دُونِ ٱللَّهِ إِن كُنتُمْ صَـٰدِقِينَ";
  const tr = "Если же вы сомневаетесь в том, что Мы ниспослали Нашему рабу, то сочините одну подобную суру и призовите своих свидетелей, помимо Аллаха, если вы говорите правду.";
  const r = splitAyah(ar, tr, 7);
  assert.deepEqual(r.ar.map((p) => p.split(" ")[0]), ["وَإِن", "فَأْتُوا۟", "وَٱدْعُوا۟", "إِن"]);
  assert.deepEqual(r.tr, ["Если же вы сомневаетесь в том, что Мы ниспослали Нашему рабу,", "то сочините одну подобную суру", "и призовите своих свидетелей, помимо Аллаха,", "если вы говорите правду."]);
  assert.equal(r.ar.join(" "), ar);
  assert.equal(r.tr.join(" "), tr);
});

test("общие слова держат перевод на месте: «Коран» остаётся в той же части, что «ٱلۡقُرۡءَان» (9:111)", () => {
  const ar = "إِنَّ ٱللَّهَ ٱشۡتَرَىٰ مِنَ ٱلۡمُؤۡمِنِينَ أَنفُسَهُمۡ وَأَمۡوَٰلَهُم بِأَنَّ لَهُمُ ٱلۡجَنَّةَۚ يُقَٰتِلُونَ فِي سَبِيلِ ٱللَّهِ فَيَقۡتُلُونَ وَيُقۡتَلُونَۖ وَعۡدًا عَلَيۡهِ حَقًّا فِي ٱلتَّوۡرَىٰةِ وَٱلۡإِنجِيلِ وَٱلۡقُرۡءَانِۚ وَمَنۡ أَوۡفَىٰ بِعَهۡدِهِۦ مِنَ ٱللَّهِۚ فَٱسۡتَبۡشِرُواْ بِبَيۡعِكُمُ ٱلَّذِي بَايَعۡتُم بِهِۦۚ وَذَٰلِكَ هُوَ ٱلۡفَوۡزُ ٱلۡعَظِيمُ";
  const tr = "Воистину, Аллах купил у верующих их души и имущество в обмен на Рай. Они сражаются на пути Аллаха, убивая и погибая. Таково Его обещание и обязательство в Таурате (Торе), Инджиле (Евангелии) и Коране. Кто выполняет свои обещания лучше Аллаха? Возрадуйтесь же сделке, которую вы заключили. Это и есть великое преуспеяние.";
  const r = splitAyah(ar, tr, 7);
  const i = r.ar.findIndex((p) => p.includes("ٱلۡقُرۡءَانِ"));
  assert.ok(r.tr[i]!.endsWith("и Коране."), r.tr[i]);
  assert.ok(r.tr[r.tr.length - 1]!.startsWith("Это"), "«Это» не отрывается от конца фразы");
  assert.equal(r.tr.join(" "), tr);
});

test("проверенная вручную разбивка берётся из базы, только если текст тот же (1:7)", () => {
  const ar = "صِرَٰطَ ٱلَّذِينَ أَنْعَمْتَ عَلَيْهِمْ غَيْرِ ٱلْمَغْضُوبِ عَلَيْهِمْ وَلَا ٱلضَّآلِّينَ";
  const tr = "путем тех, кого Ты облагодетельствовал, не тех, на кого пал гнев, и не заблудших.";
  const p = checkedSplit("1:7", ar, tr, "phrases")!;
  assert.equal(p.ar.length, 3);
  assert.equal(p.ar.join(" "), ar);
  assert.equal(p.tr.join(" "), tr);
  assert.deepEqual(p.tr, ["путем тех, кого Ты облагодетельствовал,", "не тех, на кого пал гнев,", "и не заблудших."]);
  // «В одну строку»: две последние фразы короткие и вместе помещаются в строку.
  assert.deepEqual(splitAyah(ar, tr, undefined, "1:7").tr, ["путем тех, кого Ты облагодетельствовал,", "не тех, на кого пал гнев, и не заблудших."]);
  // Другой перевод или изменённый текст: проверенная разбивка не применяется, режет автоматика.
  assert.deepEqual(checkedSplit("1:7", ar, tr + " "), checkedSplit("1:7", ar, tr));
  assert.equal(checkedSplit("1:7", ar, "Путь тех, кого Ты одарил благами"), null);
  assert.equal(checkedSplit("2:999", ar, tr), null);
});

test("файлы проверенной разбивки совпадают с базой в коде", async () => {
  const { readFileSync, readdirSync } = await import("node:fs");
  const dir = new URL("../../../data/quran-splits/", import.meta.url);
  const { parseSplits } = await import("../../../scripts/quran-splits.ts");
  const keys = new Set<string>();
  for (const f of readdirSync(dir).filter((f) => /^\d{3}\.txt$/.test(f))) {
    for (const l of parseSplits(readFileSync(new URL(f, dir), "utf8"))) {
      keys.add(l.key);
      const c = CHECKED_SPLITS[l.key];
      assert.ok(c, l.key);
      assert.deepEqual([c[1], c[2]], [l.ar, l.tr], l.key);
    }
  }
  assert.equal(keys.size, Object.keys(CHECKED_SPLITS).length);
});

test("номер аята ставится после последней части аята, но не у басмалы перед другой сурой", () => {
  assert.equal(ayahNumberMark("2:286"), "۝٢٨٦");
  const ayahs = [{ key: "1:1", ar: "بسم الله الرحمن الرحيم", tr: "Во имя Аллаха" }, { key: "112:1", ar: "قل هو الله أحد", tr: "Скажи: «Он — Аллах Единый»" }];
  const t = quranTimeline(ayahs, [2, 2], 0, 0.5, Infinity, { num: true });
  assert.equal(t.words[0]!.w, "بسم الله الرحمن الرحيم");
  assert.equal(t.words[1]!.w, "قل هو الله أحد ۝١");
  assert.equal(quranTimeline(ayahs, [2, 2], 0).words[1]!.w, "قل هو الله أحد");
});

test("режимы разбивки собирают проверенные фразы: по предложениям, в одну строку", () => {
  const ar = "إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ";
  // Без настоящего отпечатка база не применяется; режимы проверяем на записи, собранной здесь же.
  const key = "test:1";
  const tr = "Тебе одному мы поклоняемся. И Тебя одного молим о помощи.";
  CHECKED_SPLITS[key] = [ayahTextSum(ar, tr), [1, 1, 1, 1], [2, 2, 3, 3], "+|+"];
  assert.deepEqual(checkedSplit(key, ar, tr, "phrases")!.ar.length, 4);
  assert.deepEqual(checkedSplit(key, ar, tr, "sentences")!.tr, ["Тебе одному мы поклоняемся.", "И Тебя одного молим о помощи."]);
  assert.deepEqual(checkedSplit(key, ar, tr, "lines")!.ar, [ar]);
  delete CHECKED_SPLITS[key];
});

test("подсветка слова: время слов Quran.Foundation ложится на слова аята, части начинаются с brk", async () => {
  const { qfWordTimes, arabicWords } = await import("./quran.ts");
  assert.deepEqual(qfWordTimes([[1, 0, 400], [2, 400, 900]], 2), [[0, 400], [400, 900]]);
  assert.deepEqual(qfWordTimes([[0, 1, 0, 400], [1, 2, 400, 900]], 2), [[0, 400], [400, 900]], "формат из четырёх чисел");
  assert.equal(qfWordTimes([[1, 0, 400]], 2), null, "слов меньше, чем в тексте — без подсветки");
  assert.equal(qfWordTimes("x", 2), null);
  const ar = "ذَٰلِكَ ٱلْكِتَـٰبُ لَا رَيْبَ ۛ فِيهِ ۛ هُدًى لِّلْمُتَّقِينَ";
  const n = arabicWords(ar).length;
  assert.equal(n, 7, "знак остановки остаётся при слове");
  const wt = Array.from({ length: n }, (_, i) => [i * 500, i * 500 + 450] as [number, number]);
  const t = quranTimeline([{ ar, tr: "Это Писание, в котором нет сомнения, является верным руководством для богобоязненных", key: "2:2" }], [4], 0.25, AYAH_GAP_SEC, Infinity, { wordTimes: [wt], num: true });
  assert.equal(t.words.length, 7);
  assert.equal(t.words[0]!.brk, true);
  assert.equal(t.words.filter((w) => w.brk).length, 1, "аят целиком — одна часть");
  assert.equal(t.words[2]!.start, 0.25 + 1);
  assert.match(t.words[6]!.w, /۝٢$/, "номер аята при последнем слове");
  assert.equal(t.words.map((w) => w.w.replace(/ ۝.*/, "")).join(" "), ar, "текст аята не меняется");
  assert.deepEqual([t.phrases[0]!.i0, t.phrases[0]!.i1], [0, 6]);
  // Без времени слов (другое издание текста) аят идёт как раньше, одним куском.
  const old = quranTimeline([{ ar, tr: "x", key: "2:2" }], [4], 0.25, AYAH_GAP_SEC, Infinity, { wordTimes: [null] });
  assert.equal(old.words.length, 1);
});

test("шкала времени редактора: те же части и время, что в ролике", async () => {
  const { previewTimeline, timelineAt, pausesFromWordTimes, arabicWords, quranTimeline: qt } = await import("./index.ts");
  const ayahs = [
    { key: "2:2", ar: "ذَٰلِكَ ٱلْكِتَٰبُ لَا رَيْبَ ۛ فِيهِ ۛ هُدًى لِّلْمُتَّقِينَ", tr: "Это Писание, в котором нет сомнения, верный путь для богобоязненных." },
    { key: "2:3", ar: "ٱلَّذِينَ يُؤْمِنُونَ بِٱلْغَيْبِ وَيُقِيمُونَ ٱلصَّلَوٰةَ وَمِمَّا رَزَقْنَٰهُمْ يُنفِقُونَ", tr: "которые веруют в сокровенное, совершают намаз и расходуют из того, чем Мы их наделили," },
  ];
  // Only the reciter: exactly what the render counts with the same lengths.
  const p = previewTimeline(ayahs, [7, 8], { show: "lines" });
  const r = qt(ayahs, [7, 8], 0.25, AYAH_GAP_SEC, 7, { arDurs: [7, 8], pauses: [[], []], subs: true, trText: true, num: false, mode: "lines" });
  assert.deepEqual(p.words, r.words);
  assert.equal(p.duration, 0.25 + 7 + AYAH_GAP_SEC + 8);
  // What is on screen at a moment: the part being read and its piece of translation; before the start, the first part.
  assert.equal(timelineAt(p, 0).main, p.words[0]!.w);
  const late = timelineAt(p, 14);
  assert.equal(late.main, p.words.at(-1)!.w);
  assert.ok(late.tr.length > 0);
  // «Своя запись» read alone: the reciter's own pause is in the files, no 0.7 s of ours (Mi 2026-12-17).
  const { ayahGapFor } = await import("./index.ts");
  assert.equal(ayahGapFor("own.recab12cd34"), 0);
  assert.equal(ayahGapFor("own.recab12cd34", "both"), AYAH_GAP_SEC);
  assert.equal(ayahGapFor("own.husary"), AYAH_GAP_SEC);
  assert.equal(ayahGapFor("alafasy"), AYAH_GAP_SEC);
  const nat = previewTimeline(ayahs, [7, 8], { show: "lines", gap: 0 });
  assert.equal(nat.duration, 0.25 + 7 + 8);
  assert.equal(nat.spans[1]!.start, 0.25 + 7);
  // The translation read at the end: the ayahs leave, then only the translation's text, and the reel is longer.
  const end = previewTimeline(ayahs, [7, 8], { read: "both", trWhen: "end", trSec: () => 5 });
  assert.equal(end.words.at(-1)!.w, "");
  assert.equal(timelineAt(end, end.duration - 1).tr, ayahs[1]!.tr);
  assert.ok(end.duration > p.duration + 10);
  // After each sentence: every sentence is followed by its translation.
  const part = previewTimeline(ayahs, [7, 8], { read: "both", trWhen: "part", show: "sentences" as never, trSec: () => 2 });
  assert.ok(part.words.some((w) => w.w === ""));
  assert.equal(part.spans.length, 2);
  // «Подсветка слова» in the editor: with the reciter's word times the timeline goes word by word, as the reel does.
  const wt = ayahs.map((a) => arabicWords(a.ar).map((_, k) => [k * 500, k * 500 + 450] as [number, number]));
  const hl = previewTimeline(ayahs, [7, 8], { wordTimes: wt, hl: true });
  const rh = qt(ayahs, [7, 8], 0.25, AYAH_GAP_SEC, Infinity, { arDurs: [7, 8], pauses: wt.map(pausesFromWordTimes), subs: true, trText: true, num: false, mode: "sentences", wordTimes: wt, hl: true, learn: false });
  assert.deepEqual(hl.words, rh.words);
  assert.equal(hl.words.length, wt[0]!.length + wt[1]!.length);
  assert.equal(hl.words.filter((w) => w.brk).length, 2);
  // Not with the translation after each sentence: there the reading is cut, and words are not counted.
  const hlPart = previewTimeline(ayahs, [7, 8], { read: "both", trWhen: "part", wordTimes: wt, hl: true, trSec: () => 2 });
  assert.ok(hlPart.words.every((w) => !w.brk));
  // Exact word timings (ms) turn into the reciter's pauses between words.
  assert.deepEqual(pausesFromWordTimes([[0, 400], [400, 900], [1200, 1800]]), [1.05]);
});

test("обучающий режим: словосочетания с кусочком Кулиева, знаки остаются, подсвечивается словосочетание", async () => {
  const { wordGroups, quranTimeline: qt, ayahTextSum: sum } = await import("./quran.ts");
  const { parseSplits } = await import("../../../scripts/quran-splits.ts");
  const ar = "صِرَٰطَ ٱلَّذِينَ أَنْعَمْتَ عَلَيْهِمْ غَيْرِ ٱلْمَغْضُوبِ عَلَيْهِمْ وَلَا ٱلضَّآلِّينَ";
  const tr = "путем тех, кого Ты облагодетельствовал, не тех, на кого пал гнев, и не заблудших.";
  const key = "test:7";
  CHECKED_SPLITS[key] = [sum(ar, tr), [4, 3, 2], [5, 6, 3], "++", [[2, [[1, 2]]], [2, [[3, 5]]], [3, [[6, 11]]], [2, [[12, 14]]]]];
  try {
    const g = wordGroups(key, ar, tr)!;
    assert.deepEqual(g.tr, ["путем тех,", "кого Ты облагодетельствовал,", "не тех, на кого пал гнев,", "и не заблудших."]);
    assert.equal(g.ar.join(" "), ar, "арабский только режется");
    assert.equal(wordGroups(key, ar, tr + "!"), null, "текст изменился — без словосочетаний");
    // В ролике (аят целиком): четыре куска по словосочетаниям в одной части, под каждым свой перевод.
    const t = qt([{ ar, tr, key }], [8], 0.25, AYAH_GAP_SEC, Infinity, { learn: true, num: true });
    assert.deepEqual(t.words.map((w) => w.w.replace(/ ۝.*/, "")), g.ar);
    assert.equal(t.words.filter((w) => w.brk).length, 1);
    assert.deepEqual(t.phrases.map((p) => p.text), g.tr);
    assert.ok(t.words.every((w, i) => !i || w.start >= t.words[i - 1]!.start));
    // С временем слов чтеца словосочетание начинается со своего первого слова.
    const wt = Array.from({ length: 9 }, (_, i) => [i * 600, i * 600 + 500] as [number, number]);
    const t2 = qt([{ ar, tr, key }], [8], 0.25, AYAH_GAP_SEC, Infinity, { learn: true, wordTimes: [wt], hl: false });
    assert.equal(t2.words[2]!.start, 0.25 + 2.4);
  } finally { delete CHECKED_SPLITS[key]; }
  // Каждое слово перевода ровно в одном словосочетании, словосочетание не пересекает фразу.
  assert.throws(() => parseSplits("1:1  2+2  2+2  1=1 2=2-3 1=4"), /пересекает/);
  assert.throws(() => parseSplits("1:1  2  3  1=1 1=3"), /ровно в одном/);
  assert.equal(parseSplits("1:1  2  3  1=1,3 1=2")[0]!.groups!.length, 2);
});

test("вид кадра карточки запоминается за ней; чужое значение отбрасывается (Mi 2026-12-14)", async () => {
  const { parseQuranPrefs } = await import("./index.ts");
  const f = { bgLook: "night", gradeAmt: 40, vignette: 20, grain: false, motion: "zoomin", transition: "fade" };
  assert.deepEqual(parseQuranPrefs({ pinFrames: { band: f } }).pinFrames, { band: f });
  // Сломанная карточка отбрасывается одна, остальные свои настройки держат (Mi 2026-12-16).
  assert.deepEqual(parseQuranPrefs({ pinFrames: { band: { ...f, gradeAmt: 400 }, air: f } }).pinFrames, { air: f });
  assert.deepEqual(parseQuranPrefs({ pinFrames: { band: { ...f, gradeAmt: 400 } } }).pinFrames, {});
});

test("виды держат свои настройки у человека, а не в проекте (Mi 2026-12-16)", async () => {
  const { withUserPinFrames } = await import("./quranprefs.ts");
  const f = (bgLook: "night" | "bw" | "warm") => ({ bgLook, gradeAmt: 40, vignette: 20, grain: false, motion: "auto" as const, transition: "fade" as const });
  const mine = { pinFrames: { air: f("night"), band: f("bw") } };
  // Проект без своих: берёт всё у человека.
  assert.deepEqual(withUserPinFrames({ pin: "air" }, mine).pinFrames, mine.pinFrames);
  // Выбранная в проекте карточка остаётся как в проекте, остальные — как у человека.
  const p = withUserPinFrames({ pin: "band", pinFrames: { band: f("warm"), glass: f("warm") } }, mine).pinFrames!;
  assert.equal(p.band!.bgLook, "warm");
  assert.equal(p.air!.bgLook, "night");
  assert.equal(p.glass!.bgLook, "warm");
  // «Свой стиль» хранится под ключом own.
  assert.equal(withUserPinFrames({ pin: "", pinFrames: { own: f("bw") } }, { pinFrames: { own: f("night") } }).pinFrames!.own!.bgLook, "bw");
  assert.equal(withUserPinFrames({}, {}).pinFrames, undefined);
});

test("стандарт для новых (Mi 2026-12-15): настройки админа без личного, перевод только текстом", async () => {
  const { newcomerDefaults } = await import("./quranprefs.ts");
  const d = newcomerDefaults({
    rows: [{ surah: 2, from: 1, to: 5 }], reciter: "ar.alafasy", translation: "ru.kuliev", read: "both", trWhen: "part", trVoice: "kuliev",
    tafsirOn: true, tafsir: "ru.kuliev-tafsir" as never, myOn: true, stock: false, query: "горы", byMeaning: true, show: "lines", numOn: true, numMark: "ring",
    pin: "rhomb", pinFrames: { rhomb: { bgLook: "cinema", gradeAmt: 60, vignette: 40, grain: true, motion: "auto" as never, transition: "fade" as never }, glass: { bgLook: "bw", gradeAmt: 100, vignette: 0, grain: false, motion: "auto" as never, transition: "fade" as never } },
    fit: "ayah", vignette: 40,
  });
  assert.equal(d.read, "ar");
  assert.equal(d.trOn, true);
  assert.equal(d.subsOn, true);
  assert.equal(d.stock, true);
  assert.equal(d.myOn, false);
  for (const k of ["rows", "tafsirOn", "tafsir", "query", "byMeaning", "trVoice", "trWhen"] as const) assert.equal(d[k], undefined, k);
  assert.deepEqual(Object.keys(d.pinFrames ?? {}), ["rhomb"]);
  assert.equal(d.show, "lines");
  assert.equal(d.numMark, "ring");
  assert.equal(d.reciter, "ar.alafasy");
  assert.equal(newcomerDefaults({ translation: "none" }).translation, "ru.kuliev");
});

test("связанные аяты под одной подписью: «Аль-Фатиха · 3–4», «1:3–4», «| 1:3–4 |»", () => {
  assert.equal(ayahRangeLabel("1:3", "1:4"), "Аль-Фатиха · 3–4");
  assert.equal(ayahRangeLabel("1:3", "1:4", "colon"), "1:3–4");
  assert.equal(ayahRangeLabel("1:3", "1:4", "pipe"), "1 | 3–4");
  assert.equal(ayahRangeLabel("1:3", "1:4", "bars"), "| 1:3–4 |");
  assert.equal(ayahRangeLabel("2:1", "2:3", "namepipe"), "Аль-Бакара | 1–3");
  assert.equal(ayahLabel("2:153", "aya"), "Аль-Бакара, аят 153");
  assert.equal(ayahRangeLabel("2:12", "2:20", "aya"), "Аль-Бакара, аяты 12–20");
  assert.equal(ayahRangeLabel("1:7", "2:1", "colon"), "1:7", "разные суры: подпись первого аята");
});

test("у каждого вида Корана свой русский шрифт и своя нумерация аятов (Mi 2026-12-16)", async () => {
  const { QURAN_PIN_LOOKS } = await import("./quran-looks.ts");
  const { fontInfo, fontForWord, LABEL_SYMBOLS } = await import("./fonts.ts");
  const tr = QURAN_PIN_LOOKS.map((l) => l.style.translation.font);
  const lab = QURAN_PIN_LOOKS.map((l) => l.page.label);
  assert.equal(new Set(tr).size, QURAN_PIN_LOOKS.length, `шрифты перевода повторяются: ${tr.join(", ")}`);
  assert.equal(new Set(lab).size, QURAN_PIN_LOOKS.length, `нумерация повторяется: ${lab.join(", ")}`);
  assert.ok(lab.every(Boolean), "у каждого вида есть номер");
  for (const l of QURAN_PIN_LOOKS) {
    // Every font is a real catalog font (fontInfo falls back to Montserrat for an unknown id).
    for (const id of [l.style.translation.font, l.style.label.font]) assert.equal(fontInfo(id).id, id, `${l.id}: ${id}`);
    // A label with the surah's name needs Russian letters in its font.
    if (l.page.label && LABEL_WORD_FORMATS.includes(l.page.label)) assert.ok(fontInfo(l.style.label.font).scripts.includes("cyr"), l.id);
  }
  assert.equal(ayahLabel("94:5", "namecolon"), "Аш-Шарх 94:5");
  assert.equal(ayahLabel("94:5", "slash"), "94 / 5");
  assert.equal(ayahLabel("94:5", "ayahname"), "Аят 5 · Аш-Шарх");
  assert.equal(ayahLabel("94:5", "surahnum"), "Сура 94 · аят 5");
  assert.equal(ayahRangeLabel("94:5", "94:6", "namecolon"), "Аш-Шарх 94:5–6");
  assert.equal(ayahRangeLabel("94:5", "94:6", "slash"), "94 / 5–6");
  assert.equal(ayahRangeLabel("94:5", "94:6", "ayahname"), "Аяты 5–6 · Аш-Шарх");
  assert.equal(ayahRangeLabel("94:5", "94:6", "surahnum"), "Сура 94 · аяты 5–6");
  assert.equal(ayahLabel("2:255", "dash"), "2 — 255");
  assert.equal(ayahLabel("2:255", "dot"), "2 · 255");
  assert.equal(ayahLabel("2:255", "diamond"), "2 ◆ 255");
  assert.equal(ayahLabel("2:255", "arabic"), "٢:٢٥٥");
  // A range in Eastern digits keeps its order: left-to-right marks around the dash.
  assert.equal(ayahRangeLabel("1:3", "1:4", "arabic"), "١:٣‎–‎٤");
  assert.equal(ayahRangeLabel("1:3", "1:4", "diamond"), "1 ◆ 3–4");
  // The diamond is always drawn by DejaVu Sans (most fonts lack it or draw a dot).
  assert.equal(fontForWord("◆", "Cinzel SemiBold", "Amiri Bold").id, LABEL_SYMBOLS.font);
});

test("связанные аяты одним блоком: текст с внутренним номером, один перевод (ролик и предпросмотр)", () => {
  const m = [{ key: "1:3", ar: "ٱلرَّحْمَٰنِ ٱلرَّحِيمِ", tr: "Милостивому, Милосердному, " }, { key: "1:4", ar: "مَٰلِكِ يَوْمِ ٱلدِّينِ", tr: "Властелину Дня воздаяния!" }];
  const a = mergeJoinedAyahs(m, true);
  assert.equal(a.key, "1:4");
  assert.equal(a.ar, "ٱلرَّحْمَٰنِ ٱلرَّحِيمِ ۝٣ مَٰلِكِ يَوْمِ ٱلدِّينِ");
  assert.equal(a.tr, "Милостивому, Милосердному, Властелину Дня воздаяния!");
  assert.equal(mergeJoinedAyahs(m, false).ar, "ٱلرَّحْمَٰنِ ٱلرَّحِيمِ مَٰلِكِ يَوْمِ ٱلدِّينِ");
  // Внутренний номер держится за словом перед ним: части режутся по словам, номер не уходит в начало строки.
  const sp = splitAyah(a.ar, a.tr, 3, a.key, "lines");
  assert.ok(sp.ar.every((p) => !p.startsWith("۝")));
});

test("шкала времени: связанные аяты чтеца — один кадр, без паузы, перевод после блока (как в ролике)", async () => {
  const { previewTimeline, timelineAt, mergeJoinedAyahs, joinedRuns, quranTimeline: qt, AYAH_TR_GAP_SEC } = await import("./index.ts");
  const ayahs = [
    { key: "1:3", ar: "ٱلرَّحْمَٰنِ ٱلرَّحِيمِ", tr: "Милостивому, Милосердному," },
    { key: "1:4", ar: "مَٰلِكِ يَوْمِ ٱلدِّينِ", tr: "Властелину Дня воздаяния!" },
    { key: "1:5", ar: "إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ", tr: "Тебе одному мы поклоняемся и Тебя одного молим о помощи." },
  ];
  assert.deepEqual(joinedRuns(3, [true, false]), [[0, 1], [2]]);
  const joins = [true, false, false];
  // Только чтец: блок 1:3–4 читается встык, 1:5 после обычной паузы; на экране один текст с внутренним номером.
  const p = previewTimeline(ayahs, [3, 4, 5], { joins, num: true });
  assert.deepEqual(p.groups, [[0, 1], [2]]);
  const block = mergeJoinedAyahs(ayahs.slice(0, 2), true);
  const r = qt([block, ayahs[2]!], [7, 5], 0.25, AYAH_GAP_SEC, Infinity, { arDurs: [7, 5], pauses: [[3], []], subs: true, trText: true, num: true, mode: "sentences" });
  assert.deepEqual(p.words, r.words, "те же слова и время, что у ролика со склеенным блоком");
  assert.match(timelineAt(p, 1).main, /ٱلرَّحِيمِ ۝٣ مَٰلِكِ/);
  assert.equal(timelineAt(p, 1).tr, "Милостивому, Милосердному, Властелину Дня воздаяния!");
  assert.equal(p.duration, 0.25 + 3 + 4 + AYAH_GAP_SEC + 5);
  assert.deepEqual(p.spans[0], p.spans[1]);
  // Голос: файлы аятов блока встык, каждый своим куском.
  assert.deepEqual(p.voice.map((v) => [v.kind, v.i, v.at, v.dur]), [["ar", 0, 0.25, 3], ["ar", 1, 3.25, 4], ["ar", 2, 7.95, 5]]);
  // Чтец и перевод после аята: перевод каждого аята блока — после обоих, с обычным коротким промежутком.
  const both = previewTimeline(ayahs, [3, 4, 5], { joins, read: "both", trSec: () => 2 });
  const v = both.voice.map((x) => [x.kind, x.i, x.at]);
  assert.deepEqual(v.slice(0, 4), [["ar", 0, 0.25], ["ar", 1, 3.25], ["tr", 0, 0.25 + 7 + AYAH_TR_GAP_SEC], ["tr", 1, 0.25 + 7 + AYAH_TR_GAP_SEC * 2 + 2]]);
  assert.equal(both.spans[2]!.start, 0.25 + 7 + AYAH_TR_GAP_SEC + 2 * 2 + AYAH_TR_GAP_SEC + AYAH_GAP_SEC);
  // Перевод в конце: блок тоже вместе, перевод блока одной строкой.
  const end = previewTimeline(ayahs, [3, 4, 5], { joins, read: "both", trWhen: "end", trSec: () => 2 });
  assert.deepEqual(end.groups, [[0, 1], [2]]);
  assert.equal(end.voice.filter((x) => x.kind === "tr").length, 3);
  // Как ролик: не связывает после каждого предложения и когда звучит только перевод.
  assert.equal(previewTimeline(ayahs, [3, 4, 5], { joins, read: "both", trWhen: "part", trSec: () => 2 }).groups, undefined);
  assert.equal(previewTimeline(ayahs, [3, 4, 5], { joins, read: "tr", trSec: () => 2 }).groups, undefined);
  assert.equal(previewTimeline(ayahs, [3, 4, 5], { joins: [false, false, false] }).groups, undefined);
});

test("«Затихание на стыках»: схема, настройки страницы и формула громкости (Mi 2026-12-20)", async () => {
  const { AyahFadeSchema, ayahFadeGain, ayahFadeLen, ayahFadeInLen, AYAH_FADE_SEC, AYAH_FADE_IN_SEC, parseQuranPrefs, newcomerDefaults } = await import("./index.ts");
  // По умолчанию (Mi 2026-12-20 вечером): в начале 0,1 с, в конце 0,3 с.
  assert.equal(AYAH_FADE_IN_SEC.def, 0.1);
  assert.equal(AYAH_FADE_SEC.def, 0.3);
  assert.equal(AyahFadeSchema.safeParse({ db: 30, sec: 0.3, inSec: 0 }).success, true);
  assert.equal(AyahFadeSchema.safeParse({ db: 30, sec: 0.3, inSec: 3 }).success, false);
  assert.equal(ayahFadeInLen(0.1, { db: 30, sec: 0.3, inSec: 1 }), 0.05);
  assert.equal(ayahFadeInLen(4, { db: 30, sec: 0.3 }), 0);
  assert.equal(AyahFadeSchema.safeParse({ db: 30, sec: 0.5 }).success, true);
  assert.equal(AyahFadeSchema.safeParse({ db: 90, sec: 0.5 }).success, false);
  assert.equal(AyahFadeSchema.safeParse({ db: 30, sec: 5 }).success, false);
  assert.equal(AyahFadeSchema.safeParse({ db: "30); drop", sec: 0.5 }).success, false);
  const base = { reciter: "ar.alafasy", ranges: [{ surah: 1, from: 1, to: 2 }], ayahs: [{ key: "1:1", n: 1, ar: "بِسْمِ", tr: "" }] };
  assert.deepEqual(QuranPartSchema.parse({ ...base, stopFade: { db: 24, sec: 1 } }).stopFade, { db: 24, sec: 1 });
  assert.equal(QuranPartSchema.parse(base).stopFade, undefined);
  // Настройка владельца сохраняется у него, но новичкам по умолчанию не достаётся.
  assert.deepEqual(parseQuranPrefs({ stopFade: { on: true, db: 30, sec: 0.5 } }).stopFade, { on: true, db: 30, sec: 0.5 });
  assert.equal(parseQuranPrefs({ stopFade: { on: true, db: 300, sec: 0.5 } }).stopFade, undefined);
  assert.equal(newcomerDefaults({ stopFade: { on: true, db: 30, sec: 0.5 } }).stopFade, undefined);
  // Громкость падает ровно по децибелам: середина −15 дБ, конец −30 дБ; не дольше половины аята.
  assert.ok(Math.abs(20 * Math.log10(ayahFadeGain(0.5, 30)) + 15) < 1e-9);
  assert.ok(Math.abs(20 * Math.log10(ayahFadeGain(1, 30)) + 30) < 1e-9);
  assert.equal(ayahFadeGain(0, 30), 1);
  assert.equal(ayahFadeLen(0.8, { db: 30, sec: 2 }), 0.4);
});

test("перевод карточки, настроенный человеком (Mi 2026-12-24): заглавные, размер и своё место; лишнее ничего не меняет", async () => {
  const { QURAN_PIN_LOOKS, QURAN_TR_PX, quranLookTr } = await import("./quran-looks.ts");
  const { parseQuranPrefs } = await import("./index.ts");
  const glass = QURAN_PIN_LOOKS.find((l) => l.id === "glass")!.style, subs = QURAN_PIN_LOOKS.find((l) => l.id === "subs")!.style;
  assert.equal(quranLookTr(glass, {}), glass, "ничего не настроено — тот же стиль");
  assert.equal(quranLookTr(glass, { trCaps: "yes", trPx: "99", trGap: NaN, trY: 0.5 }), glass, "неверное и чужое (своё место у перевода под аятом) не берём");
  const big = quranLookTr(glass, { trCaps: true, trPx: 500 }).translation;
  assert.deepEqual([big.uppercase, big.sizePx, big.place], [true, QURAN_TR_PX.max, glass.translation.place]);
  assert.equal(quranLookTr(glass, { trPx: 1 }).translation.sizePx, QURAN_TR_PX.min);
  const up = quranLookTr(glass, { trUp: true, trGap: 0.1 }).translation;
  assert.deepEqual([up.place, up.gap], ["above", 0.1]);
  assert.equal(quranLookTr(glass, { trUp: true }).font, glass.font, "аят не меняется");
  // Вид, где у перевода своё место («Квадрат и титры»): двигается его высота.
  assert.notEqual(subs.translation.place, "below");
  const low = quranLookTr(subs, { trY: 0.7, trUp: true, trGap: 0.3 }).translation;
  assert.deepEqual([low.place, low.positionY], ["free", 0.7]);
  // Помнятся у своей карточки (`pinFrames`), сломанное поле отбрасывается одно.
  const frame = { bgLook: "clean", gradeAmt: 100, vignette: 0, grain: false, motion: "pan", transition: "fade" }, kept = (x: object) => parseQuranPrefs({ pinFrames: { glass: { ...frame, ...x } } }).pinFrames?.glass;
  const moved = { trCaps: true, trPx: 72, trUp: true, trGap: 0.1, trY: 0.7 };
  assert.deepEqual(kept(moved), { ...frame, ...moved });
  assert.deepEqual(JSON.parse(JSON.stringify(kept({ trCaps: 1, trPx: 500, trUp: false }))), { ...frame, trUp: false });
});

test("аят и перевод, поставленные на карточке порознь (Mi 2026-12-26): каждый на своём месте, лишнее не берём", async () => {
  const { QURAN_PIN_LOOKS, quranLookTr } = await import("./quran-looks.ts");
  const { parseQuranPrefs, ayahFirstStyle, TextStyleSchema } = await import("./index.ts");
  const glass = QURAN_PIN_LOOKS.find((l) => l.id === "glass")!.style;
  for (const put of [null, 5, {}, { ar: 0.5 }, { ar: "0.5", tr: 0.6 }, { ar: NaN, tr: 0.6 }]) assert.equal(quranLookTr(glass, { put }), glass, JSON.stringify(put));
  const out = quranLookTr(glass, { trPx: 60, trUp: true, trGap: 0.2, trY: 0.9, put: { ar: 0.5, tr: 0.56, near: 0.004, pair: "нет" } }), t = out.translation;
  assert.deepEqual([out.positionY, t.place, t.positionX, t.positionY, t.near, t.pair, t.gap, t.sizePx], [0.5, "free", glass.positionX ?? 0.5, 0.56, 0.004, undefined, undefined, 60]);
  const pair = quranLookTr(glass, { put: { ar: 0.99, tr: 0.02, pair: "above" } });
  assert.deepEqual([pair.positionY, pair.translation.positionY, pair.translation.pair, pair.translation.near], [0.95, 0.1, "above", undefined]);
  // У стиля, где главный слой — перевод, пара переворачивается вместе со слоями.
  const ru = ayahFirstStyle(TextStyleSchema.parse({ font: "Montserrat ExtraBold", mainLang: "ru", positionY: 0.7, translation: { font: "Amiri Bold", place: "free", positionY: 0.3, near: 0.02, pair: "above" } }));
  assert.deepEqual([ru.positionY, ru.translation.positionY, ru.translation.near, ru.translation.pair], [0.3, 0.7, 0.02, "below"]);
  // Помнятся у карточки, у своих стилей под их номером; сломанное место отбрасывается одно.
  const frame = { bgLook: "clean", gradeAmt: 100, vignette: 0, grain: false, motion: "pan", transition: "fade" }, kept = (put: unknown) => JSON.parse(JSON.stringify(parseQuranPrefs({ pinFrames: { own: { ...frame, put } } }).pinFrames?.own ?? null));
  const good = { "own~a": { ar: 0.5, tr: 0.6, near: -0.01 }, "own~b": { ar: 0.4, tr: 0.3, pair: "above" } };
  assert.deepEqual(kept({ ...good, "own~c": { ar: 5, tr: 0.6 }, "own~d": 1 }), { ...frame, put: good });
  assert.deepEqual(kept("x"), frame);
});

test("подпись «Сура · аят» с резным узором: девять оформлений, текст для одного аята и для нескольких", async () => {
  // Mi 2026-12-24: «не как можно больше комбинаций… разными шрифтами… разделитель… резной какой-то».
  const { LABEL_DECOR_FORMATS, LABEL_FORMATS, labelDecorLook, labelDecorStyle, LabelStyleSchema, LABEL_ORNAMENTS, ornamentColor } = await import("./index.ts");
  assert.deepEqual([...LABEL_DECOR_FORMATS], ["leaf", "curls", "flower", "rhomb", "star", "chalk", "twig", "thin", "vines"]);
  for (const id of LABEL_DECOR_FORMATS) assert.ok((LABEL_FORMATS as readonly string[]).includes(id));
  assert.equal(ayahLabel("78:1", "leaf"), "Ан-Наба \u{1F65E} 1");
  assert.equal(ayahLabel("78:1", "curls"), "\u{1F666} Ан-Наба · 1 \u{1F665}");
  assert.equal(ayahLabel("78:1", "rhomb"), "Сура 78 \u2756 аят 1");
  assert.equal(ayahLabel("78:1", "star"), "78 \u{1F7D4} 1");
  assert.equal(ayahLabel("78:1", "vines"), "\u{1F65C} Ан-Наба, аят 1 \u{1F65F}");
  assert.equal(ayahRangeLabel("78:1", "78:5", "flower"), "Ан-Наба \u2766 1–5");
  assert.equal(ayahRangeLabel("78:1", "78:5", "rhomb"), "Сура 78 \u2756 аяты 1–5");
  assert.equal(ayahRangeLabel("78:1", "78:5", "chalk"), "78 \u25C8 1–5");
  assert.equal(ayahRangeLabel("78:1", "78:5", "thin"), "\u{1F658} Ан-Наба · 1–5 \u{1F659}");
  assert.equal(ayahRangeLabel("78:1", "78:5", "vines"), "\u{1F65C} Ан-Наба, аяты 1–5 \u{1F65F}");
  // Оформление приносит шрифт, размер, разрядку и регистр; место и цвет подписи остаются от вида.
  const own = LabelStyleSchema.parse({ place: "top", positionY: 0.07, font: "Forum", sizePx: 42, color: "#D9D9D9", uppercase: true, spacing: 12 });
  assert.deepEqual(labelDecorStyle(own, "name"), own);
  assert.deepEqual(labelDecorStyle(own, "leaf"), { ...own, font: "Philosopher Bold", sizePx: 50, spacing: 1.4, uppercase: false });
  assert.deepEqual(labelDecorLook("thin"), { font: "Tenor Sans", sizePx: 44, spacing: 6.7, uppercase: true });
  assert.equal(labelDecorLook("нет такого"), undefined);
  assert.doesNotThrow(() => LabelStyleSchema.parse(labelDecorStyle(own, "chalk")));
  // Узор золотой на светлой подписи, на тёмной берёт её цвет.
  assert.equal(ornamentColor("#D9D9D9"), LABEL_ORNAMENTS.gold);
  assert.equal(ornamentColor("#E8C36A"), LABEL_ORNAMENTS.gold);
  assert.equal(ornamentColor("#2A2118"), "#2A2118");
});
