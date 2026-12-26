import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCycleSettings, SURAH_AYAHS, spokenTafsir, tafsirForVoice, TOPIC_VOICE, topicsAhead, trCharsAbout, voiceUsd } from "./index.ts";
import { TOPIC_TEXTS } from "./topic-tafsir/index.ts";

const V = { speed: 1, pauseSec: 0.3 };

test("слои голоса (Mi 2026-12-25): у прежних тредов их нет, у нового перевод читает диктор в конце, тафсир выключен", () => {
  assert.equal(parseCycleSettings({}).voice, null);
  assert.deepEqual(TOPIC_VOICE, { tr: true, when: "end", by: "tts", tafsir: false, who: null });
  assert.equal(parseCycleSettings({ voice: { tafsir: true } }).voice?.tr, true);
});

test("тафсир вслух: без номеров в скобках, благословение Пророку ﷺ словами, остальное слово в слово", () => {
  assert.equal(spokenTafsir("«Великая весть» (38:67–68). Пророк ﷺ сказал (Муслим, 2822): «Так»."), "«Великая весть». Пророк, да благословит его Аллах и приветствует, сказал: «Так».");
  assert.equal(spokenTafsir("Слова Пророка ﷺ. Их передал (как думают) Катада, от Пророка ﷺ"), "Слова Пророка, да благословит его Аллах и приветствует. Их передал (как думают) Катада, от Пророка, да благословит его Аллах и приветствует");
  for (const t of Object.values(TOPIC_TEXTS)) assert.doesNotMatch(spokenTafsir(t.text), /\([^)]*\d|ﷺ|,,|, ?[.,:;]| {2}|\s[.,:;!?]/, `${t.surah}:${t.from}`);
});

test("тафсир не помещается в три минуты: целые абзацы с начала, затем первые предложения, затем ничего", () => {
  const text = `${"Первая мысль. ".repeat(6).trim()}\n\n${"Вторая мысль длиннее. ".repeat(6).trim()}`;
  assert.equal(tafsirForVoice(text, 60, V), text);
  assert.equal(tafsirForVoice(text, 10, V), text.split("\n\n")[0]);
  assert.equal(tafsirForVoice(text, 4, V), "Первая мысль. Первая мысль. Первая мысль.");
  assert.equal(tafsirForVoice(text, 0.5, V), "");
  assert.equal(tafsirForVoice(text, -20, V), "");
  assert.equal(tafsirForVoice(text, 10, { speed: 3, pauseSec: 0 }), text, "быстрый диктор успевает больше");
});

test("расход: знаки перевода по сурам, цена по модели; у голоса другого сервиса цена неизвестна", () => {
  const all = SURAH_AYAHS.map((to, i) => ({ surah: i + 1, from: 1, to }));
  assert.equal(trCharsAbout(all), 781_675);
  assert.equal(trCharsAbout(topicsAhead({ surah: 78, ayah: 1 }, { end: null }, Infinity).first), 26_568, "суры 78–114");
  assert.equal(trCharsAbout([{ surah: 78, from: 1, to: 20 }]), Math.round(1743 / 2));
  const v = (provider: "elevenlabs" | "own" | "google", elevenModel: "eleven_v4" | "eleven_v4_turbo") => ({ voice: { provider, id: "x" }, elevenModel });
  assert.equal(voiceUsd(1000, v("elevenlabs", "eleven_v4")), 0.08);
  assert.equal(voiceUsd(500, v("own", "eleven_v4_turbo")), 0.02);
  assert.equal(voiceUsd(1000, v("google", "eleven_v4")), null);
});
