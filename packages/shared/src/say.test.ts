import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanSay, hasMarks, keepArabic, plainSay, SAY_PAUSES, SAY_TAGS, sayBlocks, sayDiff, serviceText, splitPauses, STRESS } from "./say.ts";
import { pieceWords, tafsirPieces, ttsPiece } from "./textreel.ts";
import { tafsirSaid, tafsirShown } from "./quran.ts";

const src = "Третье: он сидел, и Усман принес ему гроздь фиников. Тогда он (мир ему) сказал: «Как ты смеешь!» И ушел.";
const say = "Он сиде́л, и Усма́н принёс ему гроздь фи́ников. Тогда он, мир ему, сказал: [возмущённо] «Как ты сме́ешь!» [спокойно] И ушёл.";

test("в кадре и в длине — обычные слова, без ударений и пометок", () => {
  assert.equal(plainSay(say), "Он сидел, и Усман принёс ему гроздь фиников. Тогда он, мир ему, сказал: «Как ты смеешь!» И ушёл.");
  assert.equal(plainSay("Он ушёл. [пауза]\n[гневно] Стой!"), "Он ушёл.\nСтой!");
  // Nothing of ours in the text: it comes back letter for letter, the translator's brackets too.
  for (const t of [src, "Скажи [о Мухаммад]: Он — Аллах.", "قُلْ هُوَ ٱللَّهُ أَحَدٌ"]) assert.equal(plainSay(t), t);
  assert.ok(!hasMarks("Скажи [о Мухаммад]: Он — Аллах.") && hasMarks("[Возмущенно] Как!") && hasMarks("Как! [angry] Уйди."));
  // In an English text the brackets are the author's words.
  assert.equal(plainSay("Say [O Muhammad] this"), "Say [O Muhammad] this");
});

test("пометки и ударения приводятся к одному виду", () => {
  assert.equal(cleanSay("Он сказал: «[Возмущенно] Как ты смеешь [пауза]!»"), "Он сказал: [возмущённо] «Как ты смеешь!» [пауза]");
  assert.equal(cleanSay(`Усма´н, ел${STRESS}ка, дом${STRESS}, до${STRESS}м, прине${STRESS}с, ё${STRESS}лка`), `Усма${STRESS}н, елка, дом, дом, прине${STRESS}с, ёлка`);
  assert.equal(cleanSay("Усмáн"), `Усма${STRESS}н`);
  assert.equal(cleanSay(`бла${STRESS}гослови${STRESS}т`), `бла${STRESS}гословит`);
  const again = cleanSay(say);
  assert.equal(cleanSay(again), again);
  assert.equal(again, say);
  assert.equal(cleanSay("قُلْ هُوَ ٱللَّهُ أَحَدٌ"), "قُلْ هُوَ ٱللَّهُ أَحَدٌ");
});

test("ElevenLabs v3 и v4 получают английскую пометку, остальные голоса — чистый текст", () => {
  assert.equal(serviceText("[возмущённо] «Как ты сме́ешь!»", true), "[indignant] «Как ты сме́ешь!»");
  assert.equal(serviceText("[возмущённо] «Как ты сме́ешь!»", false), "«Как ты сме́ешь!»");
  // The translator's insertion is read, not taken for a tone.
  assert.equal(serviceText("Скажи [о Мухаммад]: Он — Аллах", true), "Скажи о Мухаммад: Он — Аллах");
  for (const t of SAY_TAGS) assert.match(t.label, /^[а-яё]+$/, "пометка — одно слово");
  assert.equal(new Set([...SAY_TAGS, ...SAY_PAUSES].map((t) => t.label)).size, SAY_TAGS.length + SAY_PAUSES.length);
});

test("куски для диктора: пометка повторяется в каждом куске своего предложения и кончается вместе с ним", () => {
  const p = tafsirPieces("[возмущённо] Как ты смеешь запрещать мне то, что велел مُحَمَّدٌ своим людям! Он ушёл.", "ru", 0.25);
  assert.deepEqual(p.map((x) => x.text), ["[возмущённо] Как ты смеешь запрещать мне то, что велел", "مُحَمَّدٌ", "[возмущённо] своим людям!", "Он ушёл."]);
  assert.deepEqual(p.map((x) => x.arabic), [false, true, false, false]);
  // A long sentence is cut into requests: each keeps the tone.
  const long = tafsirPieces(`[печально] ${Array.from({ length: 60 }, (_, i) => `слово${i},`).join(" ")} конец. Дальше.`, "ru", 0.25);
  assert.ok(long.length > 2 && long.slice(0, -1).every((x) => x.text.startsWith("[печально] ")) && long.at(-1)!.text === "Дальше.");
  // Without marks nothing changes: the recordings made before stay valid.
  assert.deepEqual(tafsirPieces("Первое. Скажи [о Мухаммад]: да.", "ru", 0.25).map((x) => x.text), ["Первое.", "Скажи [о Мухаммад]: да."]);
});

test("пауза — тишина после куска, голосу она не отправляется", () => {
  assert.deepEqual(splitPauses("Он замолчал. [пауза] И заплакал."), [{ text: "Он замолчал.", pause: 0.7 }, { text: "И заплакал.", pause: 0 }]);
  const p = tafsirPieces("Он замолчал. [пауза] [печально] И заплакал.", "ru", 0.25);
  assert.deepEqual(p.map((x) => x.text), ["Он замолчал.", "[печально] И заплакал."]);
  assert.ok(Math.abs(p[0]!.pause - 0.95) < 1e-9 && p[1]!.pause === 0.25);
});

test("слова с временами: без пометок, считает ElevenLabs их знаки или нет", () => {
  const align = (t: string) => { const c = [...t]; return { characters: c, character_start_times_seconds: c.map((_, i) => i / 10), character_end_times_seconds: c.map((_, i) => (i + 1) / 10) }; };
  const piece = "[возмущённо] Как ты сме́ешь!";
  const withTag = pieceWords(piece, align("[indignant] Как ты сме́ешь!"), 0, 3), without = pieceWords(piece, align("Как ты сме́ешь!"), 0, 3);
  assert.deepEqual(withTag.map((w) => w.w), ["Как", "ты", "смеешь!"]);
  assert.deepEqual(without.map((w) => w.w), ["Как", "ты", "смеешь!"]);
  assert.equal(withTag[0]!.start, 1.2);
  assert.equal(without[0]!.start, 0);
  assert.deepEqual(pieceWords(piece, undefined, 0, 3).map((w) => w.w), ["Как", "ты", "смеешь!"]);
  // The translator's brackets stay on screen though the voice got the words without them.
  assert.deepEqual(pieceWords("Скажи [о Мухаммад]: да", align("Скажи о Мухаммад: да"), 0, 3).map((w) => w.w), ["Скажи", "[о", "Мухаммад]:", "да"]);
});

test("в запрос ElevenLabs уходит английская пометка, а голос для неё живее", async () => {
  const real = globalThis.fetch;
  const sent: { text: string; voice_settings: { stability: number } }[] = [];
  globalThis.fetch = (async (_u: string, o: { body: string }) => { sent.push(JSON.parse(o.body)); return Response.json({ audio_base64: "AAAA" }); }) as typeof fetch;
  try {
    const o = { style: "calm" as const, speed: 1, arabic: false, keys: { elevenlabs: "k" } };
    await ttsPiece("elevenlabs", "v", "[гневно] Уйди!", { ...o, elevenModel: "eleven_v4" });
    await ttsPiece("elevenlabs", "v", "Он ушёл.", { ...o, elevenModel: "eleven_v4" });
    await ttsPiece("elevenlabs", "v", "[гневно] Уйди!", { ...o, elevenModel: "eleven_multilingual_v2" });
  } finally { globalThis.fetch = real; }
  assert.deepEqual(sent.map((s) => s.text), ["[angry] Уйди!", "Он ушёл.", "Уйди!"]);
  assert.deepEqual(sent.map((s) => s.voice_settings.stability), [0.5, 0.7, 0.7]);
});

test("что изменила подготовка: номер списка убран, ударения и пометки посчитаны", () => {
  const d = sayDiff(src, say);
  assert.deepEqual(d.removed, ["Третье:"]);
  assert.deepEqual(d.added, []);
  assert.equal(d.stresses, 4);
  assert.equal(d.tones, 2);
  const n = sayDiff("Передают в 3 хадисах (мир ему).", "Передают в трёх хади́сах, мир ему.");
  assert.deepEqual([n.removed, n.added], [["3"], ["трёх"]]);
});

test("арабский: буквы источника остаются, аят и слова с огласовками слово в слово", () => {
  assert.equal(keepArabic("Сказал: قال رسول и ﴿قل هو الله﴾", "Сказал: قَالَ رَسُولُ и ﴿قُلْ هُوَ اللهُ﴾"), "Сказал: قَالَ رَسُولُ и ﴿قل هو الله﴾");
  assert.equal(keepArabic("Слово كِتَابٌ здесь", "Слово كِتَابَ здесь"), "Слово كِتَابٌ здесь");
  assert.equal(keepArabic("Слово كتاب здесь", "Слово كاتب здесь"), null);
  assert.equal(keepArabic("Пророк ﷺ сказал", "Пророк сказал"), null);
  assert.equal(sayDiff("Сказал: قال", "Сказал: قَالَ").arabic, 1);
});

test("куски текста — абзацы; своя запись звучит по обычному тексту", () => {
  assert.deepEqual(sayBlocks("Один.\nстрока\n\n Два. \n \nТри."), ["Один.\nстрока", "Два.", "Три."]);
  assert.equal(tafsirSaid({ text: "а", say: "б", voice: "own" }), "а");
  assert.equal(tafsirSaid({ text: "а", say: "б", voice: "tts" }), "б");
  assert.equal(tafsirShown({ text: "а", say: "[гневно] Усма́н", voice: "tts" }), "Усман");
});
