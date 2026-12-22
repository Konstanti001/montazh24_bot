import { test } from "node:test";
import assert from "node:assert/strict";
import { elevenSettings, estimateSeconds, ownSpeed, restSpeed, findAudioData, GOOGLE_VOICES, googleVoiceName, parseTextReelSpec, parseVoicePrefs, splitSentences, spreadWords, textPieces, ttsErrorText, ttsPiece, wordsFromAlignment } from "./textreel.ts";

test("sentences are split and long ones cut at commas", () => {
  assert.deepEqual(splitSentences("Первое. Второе! Третье?\nЧетвёртое"), ["Первое.", "Второе!", "Третье?", "Четвёртое"]);
  const long = Array.from({ length: 30 }, (_, i) => `слово${i},`).join(" ");
  const parts = splitSentences(long, 60);
  assert.ok(parts.length > 3 && parts.every((p) => p.length <= 61));
  assert.equal(parts.join(" "), long);
});

test("Arabic inside a Russian sentence becomes its own piece, in order", () => {
  const p = textPieces("Пророк ﷺ сказал: «خيركم من تعلم القرآن وعلمه» — лучший из вас.", { arabicApart: true, pauseSec: 0.4, language: "ru" });
  assert.deepEqual(p.map((x) => x.arabic), [false, true, false, true, false]);
  assert.equal(p[1]!.text, "صلى الله عليه وسلم");
  assert.equal(p[3]!.text, "«خيركم من تعلم القرآن وعلمه» —");
  assert.equal(p[4]!.pause, 0.4);
  assert.equal(p[0]!.pause, 0.15);
  // Switched off: one piece per sentence.
  assert.equal(textPieces("Пророк сказал: خيركم — лучший.", { arabicApart: false, pauseSec: 0.4, language: "ru" }).length, 1);
  // An Arabic text is all Arabic.
  assert.ok(textPieces("قال رسول الله. خيركم من تعلم القرآن.", { arabicApart: true, pauseSec: 0.3, language: "ar" }).every((x) => x.arabic));
});

test("reading time is estimated", () => {
  const s = estimateSeconds("а".repeat(140) + ".");
  assert.ok(s > 9 && s < 11, String(s));
  assert.ok(estimateSeconds("а".repeat(140) + ".", 1.25) < s);
});

test("words get times from length or from ElevenLabs characters", () => {
  const w = spreadWords("раз два три", 1, 3);
  assert.equal(w.length, 3);
  assert.equal(w[0]!.start, 1);
  assert.ok(w[2]!.end <= 4 && w[1]!.start > w[0]!.end - 0.001);
  const a = wordsFromAlignment({ characters: [..."ab cd"], character_start_times_seconds: [0, 0.1, 0.2, 0.3, 0.4], character_end_times_seconds: [0.1, 0.2, 0.3, 0.4, 0.5] }, 2);
  assert.deepEqual(a, [{ w: "ab", start: 2, end: 2.2 }, { w: "cd", start: 2.3, end: 2.5 }]);
});

test("spec is validated and filled with defaults", () => {
  const s = parseTextReelSpec({ text: "Привет", voice: { provider: "openai", id: "marin" } });
  assert.equal(s.output, "reel");
  assert.equal(s.visuals.transition, "mix");
  assert.throws(() => parseTextReelSpec({ text: "x", voice: { provider: "openai", id: "../etc" } }));
  assert.throws(() => parseTextReelSpec({ text: "x", voice: { provider: "openai", id: "marin" }, visuals: { transition: "x;rm" } }));
});

test("audio is found anywhere in a Gemini reply", () => {
  const data = "A".repeat(200);
  assert.equal(findAudioData({ steps: [{ content: [{ type: "text", text: "hi" }, { mime_type: "audio/wav", data }] }] }), data);
  assert.equal(findAudioData({ outputs: [{ text: "x".repeat(300) }] }), null);
});

test("Gemini: when the first way fails, the second way is used and raw PCM becomes WAV", async () => {
  const real = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = (async (url: string) => {
    calls.push(String(url));
    if (String(url).includes("/interactions")) return new Response("busy", { status: 503 });
    const pcm = btoa(String.fromCharCode(...new Uint8Array(400)));
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/L16;codec=pcm;rate=24000", data: pcm } }] } }] }));
  }) as typeof fetch;
  try {
    const out = await ttsPiece("gemini", "Kore", "Привет", { style: "calm", speed: 1, elevenModel: "eleven_multilingual_v2", arabic: false, keys: { gemini: "k" } });
    assert.equal(calls.length, 2);
    assert.match(calls[1]!, /:generateContent$/);
    assert.equal(out.format, "wav");
    assert.equal(new TextDecoder().decode(out.audio.slice(0, 4)), "RIFF");
    assert.equal(out.audio.length, 444);
  } finally { globalThis.fetch = real; }
});

test("Google Chirp 3 HD: language from the text, speed passed on, MP3 decoded", async () => {
  assert.deepEqual(googleVoiceName("Charon", "Во имя Аллаха", false), { languageCode: "ru-RU", name: "ru-RU-Chirp3-HD-Charon" });
  assert.equal(googleVoiceName("Charon", "بسم الله", false).languageCode, "ar-XA");
  assert.equal(googleVoiceName("Kore", "In the name", false).languageCode, "en-US");
  assert.equal(GOOGLE_VOICES.length, 30);
  assert.ok(GOOGLE_VOICES.every((v) => v.provider === "google" && !v.paid));
  const real = globalThis.fetch;
  let sent: { url: string; key: string | null; body: { voice: { name: string }; audioConfig: { speakingRate: number } } } | undefined;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    sent = { url: String(url), key: new Headers(init.headers).get("x-goog-api-key"), body: JSON.parse(String(init.body)) };
    return new Response(JSON.stringify({ audioContent: btoa("ID3abc") }));
  }) as typeof fetch;
  try {
    const out = await ttsPiece("google", "Charon", "Привет", { style: "calm", speed: 1.3, elevenModel: "eleven_multilingual_v2", arabic: false, keys: { google: "g" } });
    assert.equal(sent!.url, "https://texttospeech.googleapis.com/v1/text:synthesize");
    assert.equal(sent!.key, "g");
    assert.equal(sent!.body.voice.name, "ru-RU-Chirp3-HD-Charon");
    assert.equal(sent!.body.audioConfig.speakingRate, 1.3);
    assert.equal(out.format, "mp3");
    assert.equal(new TextDecoder().decode(out.audio), "ID3abc");
  } finally { globalThis.fetch = real; }
  await assert.rejects(ttsPiece("google", "Charon", "x", { style: "calm", speed: 1, elevenModel: "eleven_multilingual_v2", arabic: false, keys: {} }), /GOOGLE_TTS_API_KEY/);
});

test("a timeout is explained in Russian with the service name", () => {
  const e = new DOMException("The operation was aborted due to timeout", "TimeoutError");
  assert.match(ttsErrorText("gemini", e), /Gemini не ответил вовремя/);
  assert.equal(ttsErrorText("openai", new Error("OpenAI TTS 401: bad key")), "OpenAI TTS 401: bad key");
  assert.match(ttsErrorText("gemini", new Error('Gemini TTS 429: {"status":"RESOURCE_EXHAUSTED","quotaId":"GenerateRequestsPerMinutePerProjectPerModel-FreeTier"}')), /Лимит Gemini: .*Подождите минуту/);
  assert.match(ttsErrorText("gemini", new Error('Gemini TTS 429: {"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}')), /дневной лимит Gemini/);
});

test("saved voice settings always fit a text reel; broken ones fall back to the defaults", () => {
  const d = parseVoicePrefs(null);
  assert.deepEqual(d, { voice: null, arabicVoice: null, style: "calm", speed: 1, pauseSec: 0.35, elevenModel: "eleven_v4", previewText: "" });
  assert.deepEqual(parseVoicePrefs({ speed: 9 }), d);
  assert.throws(() => parseVoicePrefs({ speed: 9 }, true));
  assert.throws(() => parseVoicePrefs({ previewText: "x".repeat(300) }, true));
  const p = parseVoicePrefs({ voice: { provider: "gemini", id: "Kore" }, style: "story", speed: 1.2, pauseSec: 0 });
  const spec = parseTextReelSpec({ text: "Тест.", voice: p.voice, arabicVoice: p.arabicVoice, style: p.style, speed: p.speed, pauseSec: p.pauseSec, elevenModel: p.elevenModel });
  assert.equal(spec.style, "story");
});

test("ElevenLabs: each model gets only the settings it knows, the rest of the speed is ours", () => {
  assert.deepEqual(elevenSettings("eleven_v4", "calm", 1.3), { stability: 0.7, similarity_boost: 0.8 });
  assert.deepEqual(elevenSettings("eleven_v3", "calm", 1.3), { stability: 0.5 }); // only 0, 0.5 or 1
  assert.deepEqual(elevenSettings("eleven_multilingual_v2", "calm", 1.3), { stability: 0.7, similarity_boost: 0.8, style: 0, use_speaker_boost: true, speed: 1.2 });
  assert.equal(restSpeed("elevenlabs", "eleven_v4", 1.3), 1.3);
  assert.equal(restSpeed("elevenlabs", "eleven_multilingual_v2", 1.1), 1);
  assert.equal(restSpeed("elevenlabs", "eleven_multilingual_v2", 1.3), 1.083); // 1.2 there, the rest here
  assert.equal(restSpeed("google", "eleven_v4", 1.3), 1); // Google reads at the chosen speed: never sped up twice
  assert.equal(restSpeed("gemini", "eleven_v4", 1.3), 1.3);
  assert.equal(ownSpeed("openai", "eleven_v4", 1.3), 1);
});

test("ElevenLabs: a busy service is asked again, refused settings are left out, other errors are not repeated", async () => {
  const real = globalThis.fetch;
  const o = { style: "calm" as const, speed: 1, elevenModel: "eleven_v4" as const, arabic: true, keys: { elevenlabs: "k" } };
  const sent: Record<string, unknown>[] = [];
  const answers: Response[] = [];
  globalThis.fetch = (async (_u: string, init: RequestInit) => { sent.push(JSON.parse(String(init.body))); return answers.shift()!; }) as typeof fetch;
  const ok = () => Response.json({ audio_base64: btoa("ID3abc"), alignment: null });
  try {
    answers.push(new Response('{"detail":{"code":"concurrent_limit_exceeded"}}', { status: 429 }), ok());
    assert.equal((await ttsPiece("elevenlabs", "v1", "بسم الله", o)).format, "mp3");
    assert.equal(sent.length, 2);
    assert.equal(sent[0]!.model_id, "eleven_v4");
    assert.equal(sent[0]!.language_code, "ar");
    sent.length = 0;
    answers.push(new Response('{"detail":{"code":"invalid_voice_settings"}}', { status: 400 }), ok());
    await ttsPiece("elevenlabs", "v1", "Привет", { ...o, arabic: false });
    assert.ok(sent[0]!.voice_settings && !sent[1]!.voice_settings);
    assert.equal(sent[1]!.language_code, undefined);
    sent.length = 0;
    answers.push(new Response('{"detail":{"code":"insufficient_credits"}}', { status: 402 }));
    await assert.rejects(ttsPiece("elevenlabs", "v1", "Привет", o), /402/);
    assert.equal(sent.length, 1);
  } finally { globalThis.fetch = real; }
});

test("ElevenLabs refusals are explained in plain words", () => {
  const t = (m: string) => ttsErrorText("elevenlabs", new Error(m));
  assert.match(t('ElevenLabs 401: {"detail":{"status":"invalid_api_key"}}'), /Ключ ElevenLabs не подошёл/);
  assert.match(t('ElevenLabs voices 401: {"detail":{"status":"missing_permissions"}}'), /не хватает разрешений/);
  assert.match(t('ElevenLabs 403: {"detail":{"code":"insufficient_permissions"}}'), /не хватает разрешений/);
  assert.match(t('ElevenLabs 401: {"detail":{"status":"quota_exceeded"}}'), /Знаки ElevenLabs/);
  assert.match(t('ElevenLabs 402: {"detail":{"code":"paid_plan_required","message":"Free users cannot use library voices via the API"}}'), /платном тарифе/);
  assert.match(t('ElevenLabs 403: {"detail":{"code":"subscription_required"}}'), /платном тарифе/);
  assert.match(t('ElevenLabs 429: {"detail":{"code":"concurrent_limit_exceeded"}}'), /Подождите минуту/);
});
