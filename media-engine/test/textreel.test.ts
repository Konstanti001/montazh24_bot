import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { parseBrandbook, parseTextReelSpec, TAFSIR_GAP_SEC } from "@montazher/shared";
import { parseRate, probe } from "../src/ffmpeg.ts";
import { LEAD_SEC, autoMotion, autoShotSec, glowFilter, gradeFilter, lookChain, overlapFor, beatDurations, buildMp3, buildSource, joinTafsir, lastDurations, naturalDurations, tafsirSentenceStarts, photoFilter, pingpongParts, shotPlan, slowFilter, stretchPlan, voiceTafsir, voiceText, xfadeOffsets } from "../src/textreel.ts";

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
const ff = (...a: string[]) => { const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...a]); if (r.status !== 0) throw new Error(String(r.stderr)); };

test("shot plan fills the voice exactly, transitions included", () => {
  const { n, d } = shotPlan(20, 4, 0.6);
  assert.equal(n, 6);
  assert.ok(Math.abs(n * d - (n - 1) * 0.6 - 20) < 1e-9);
  assert.deepEqual(xfadeOffsets([4, 4, 4], 0.5), [3.5, 7]);
  assert.equal(shotPlan(2, 4, 0.6).n, 1);
});

test("photo filters only hold numbers and fixed names", () => {
  for (const m of ["zoomin", "zoomout", "pan", "panwide", "flyin", "fall", "none"]) assert.match(photoFilter(m, 1080, 1920, 4, 3), /\[v\]$/);
  // Smooth camera: the picture is enlarged once (3×), not scaled again for every frame.
  assert.match(photoFilter("zoomin", 1080, 1920, 4, 0), /trim=end_frame=1,scale=3240:5760.*loop=loop=-1/);
  assert.match(photoFilter("panwide", 1080, 1920, 4, 0), /crop=w=3240:h=5760:x='\(iw-ow\)\*min\(t\/4\.000,1\)'/);
});

test("«Авто»: wide photos pan, the others zoom in and out in turn", () => {
  assert.equal(autoMotion(1920, 1080, 1080, 1920, 0), "panwide");
  assert.equal(autoMotion(1080, 1350, 1080, 1920, 0), "zoomin");
  assert.equal(autoMotion(1080, 1350, 1080, 1920, 1), "zoomout");
  assert.equal(autoMotion(0, 0, 1080, 1920, 2), "zoomin");
  // A square frame: a 16:9 photo is only 1.78 times wider, still a pan; a 4:3 one is not.
  assert.equal(autoMotion(1600, 900, 1080, 1080, 0), "panwide");
  assert.equal(autoMotion(1200, 900, 1080, 1080, 0), "zoomin");
});

test("«Вид кадра»: grade by strength, vignette, grain; nothing when all off", () => {
  assert.equal(lookChain({ vignette: 0, grain: false }, "a", "b"), null);
  // «Затемнить фон»: the picture under a black film
  assert.match(lookChain({ dim: 40 }, "a", "b")!, /^\[a\]colorchannelmixer=rr=0\.60:gg=0\.60:bb=0\.60,format=yuv420p\[b\]$/);
  const edges = lookChain({ vignette: 40, grain: true }, "vraw", "vout")!;
  assert.match(edges, /^\[vraw\]vignette=angle=0\.450,noise=c0s=5:c0f=t\+u,format=yuv420p\[vout\]$/);
  assert.equal(gradeFilter("none", 60), null);
  assert.equal(gradeFilter("cinema", 0), null);
  assert.match(gradeFilter("cinema", 50)!, /^eq=contrast=1\.06:saturation=0\.925,colorbalance=rs=-0\.04:/);
  assert.equal(gradeFilter("bw", 100), "hue=s=0,eq=contrast=1.15");
  // A photo is graded once, before it is enlarged and starts moving.
  assert.match(photoFilter("zoomin", 1080, 1920, 4, 0, "hue=s=0"), /^\[0:v\]trim=end_frame=1,hue=s=0,scale=/);
  assert.equal(overlapFor("cut"), 0);
  assert.equal(overlapFor("fade"), 0.8);
  assert.equal(overlapFor("fadeblack"), 1);
  assert.equal(glowFilter("fade", [1], 0.8), null);
  assert.match(glowFilter("flash", [2.5, 7], 0.6)!, /^eq=eval=frame:brightness='0\.42\*\(max\(0,1-abs\(t-2\.500\)/);
});

test("text is voiced piece by piece and turned into a video and an MP3", { skip: !hasFfmpeg, timeout: 300_000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "tr-test-"));
  const realFetch = globalThis.fetch;
  try {
    ff("-f", "lavfi", "-i", "sine=f=300:d=1.2", "-c:a", "libmp3lame", join(dir, "tone.mp3"));
    const tone = await readFile(join(dir, "tone.mp3"));
    const calls: string[] = [];
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
      const u = String(url);
      const body = JSON.parse(String(init?.body ?? "{}"));
      if (u.includes("api.openai.com")) { calls.push(`openai:${body.voice}:${body.input}`); return new Response(tone); }
      if (u.includes("api.elevenlabs.io")) {
        calls.push(`eleven:${body.text}`);
        const chars = [...body.text as string];
        return Response.json({ audio_base64: tone.toString("base64"), alignment: { characters: chars, character_start_times_seconds: chars.map((_, i) => i * 0.03), character_end_times_seconds: chars.map((_, i) => i * 0.03 + 0.03) } });
      }
      return realFetch(url, init);
    }) as typeof fetch;
    const spec = parseTextReelSpec({
      text: "Пророк сказал: خيركم من تعلم القرآن وعلمه. Это хадис.", voice: { provider: "openai", id: "marin" }, arabicVoice: { provider: "elevenlabs", id: "abc123" },
      visuals: { shotSec: 2, transition: "mix", motion: "mix" },
    });
    const v = await voiceText(dir, spec, {}, { openai: "k", elevenlabs: "k" });
    assert.deepEqual(calls.map((c) => c.split(":")[0]), ["openai", "eleven", "openai"]);
    assert.ok(v.words.length >= 9, String(v.words.length));
    for (let i = 1; i < v.words.length; i++) assert.ok(v.words[i]!.start >= v.words[i - 1]!.start, "words in order");
    assert.ok(v.duration > 3.5 && v.duration < 5, String(v.duration));

    // ElevenLabs v4 reads at its own pace: the reel speeds the voice up itself, and the words go with it.
    const one = { ...spec, text: "Это хадис", voice: { provider: "elevenlabs" as const, id: "abc123" }, arabicVoice: null, elevenModel: "eleven_v4" as const };
    const slow = await voiceText(dir, { ...one, speed: 1 }, {}, { elevenlabs: "k" });
    const fast = await voiceText(dir, { ...one, speed: 1.25 }, {}, { elevenlabs: "k" });
    assert.ok(Math.abs((fast.duration - LEAD_SEC) * 1.25 - (slow.duration - LEAD_SEC)) < 0.08, `${fast.duration} vs ${slow.duration}`);
    assert.ok(Math.abs((fast.words[1]!.start - LEAD_SEC) * 1.25 - (slow.words[1]!.start - LEAD_SEC)) < 0.01);

    ff("-f", "lavfi", "-i", "testsrc2=s=800x600:d=1", "-frames:v", "1", join(dir, "a.png"));
    ff("-f", "lavfi", "-i", "smptebars=s=600x900:d=1", "-frames:v", "1", join(dir, "b.jpg"));
    ff("-f", "lavfi", "-i", "testsrc=s=640x360:d=3:r=25", "-pix_fmt", "yuv420p", join(dir, "c.mp4"));
    const b = parseBrandbook({ format: "1:1" });
    const total = v.duration + 0.8;
    const out = await buildSource(dir, [{ path: join(dir, "a.png"), type: "image" }, { path: join(dir, "b.jpg"), type: "image" }, { path: join(dir, "c.mp4"), type: "video", duration: 3 }], v.path, total, spec, b);
    const info = await probe(out);
    assert.ok(info.hasAudio && info.hasVideo);
    assert.equal(info.width, 1080);
    assert.ok(Math.abs(info.duration - total) < 0.15, `${info.duration} vs ${total}`);

    // No pictures at all: a plain background, still the right length.
    const bare = await buildSource(dir, [], v.path, total, parseTextReelSpec({ ...spec, visuals: { transition: "cut" } }), b);
    assert.ok(Math.abs((await probe(bare)).duration - total) < 0.15);

    ff("-f", "lavfi", "-i", "sine=f=500:d=10", "-c:a", "libmp3lame", join(dir, "music.mp3"));
    const mp3 = join(dir, "out.mp3");
    await buildMp3(v.path, v.words, total, parseBrandbook({ audio: { music: { trackId: "mine" } } }), join(dir, "music.mp3"), "Хадис", mp3);
    const mi = await probe(mp3);
    assert.ok(mi.hasAudio && !mi.hasVideo && Math.abs(mi.duration - total) < 0.2, String(mi.duration));
  } finally {
    globalThis.fetch = realFetch;
    await rm(dir, { recursive: true, force: true });
  }
});

test("авто-смена кадра: каждый выбранный кадр виден один раз, от 1,5 до 10 с", () => {
  assert.equal(shotPlan(30, autoShotSec(30, 6, 0.6), 0.6).n, 6);
  assert.equal(shotPlan(47.3, autoShotSec(47.3, 11, 0.6), 0.6).n, 11);
  assert.equal(autoShotSec(100, 2, 0.6), 10, "мало кадров: не дольше 10 с, кадры повторятся");
  assert.equal(autoShotSec(10, 40, 0.6), 1.5);
  assert.equal(autoShotSec(10, 0, 0.6), 4);
});

test("тафсир после аята: прослушанные куски не озвучиваются заново, своя запись тоже идёт, пауза перед тафсиром", { skip: !hasFfmpeg, timeout: 120_000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "tafsir-test-"));
  const realFetch = globalThis.fetch;
  try {
    ff("-f", "lavfi", "-i", "sine=f=300:d=1.0", "-c:a", "libmp3lame", join(dir, "tone.mp3"));
    ff("-f", "lavfi", "-i", "sine=f=200:d=2", "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", join(dir, "recitation.wav"));
    ff("-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-f", "lavfi", "-i", "sine=f=400:d=2", "-filter_complex", "[0]atrim=0:0.5[s];[s][1]concat=n=2:v=0:a=1", "-c:a", "aac", join(dir, "own.m4a"));
    const tone = await readFile(join(dir, "tone.mp3"));
    const own = await readFile(join(dir, "own.m4a"));
    const asked: string[] = [];
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
      const u = String(url);
      asked.push(u.split("?")[0]!);
      if (u.startsWith("https://r2/cached-0")) return new Response(tone);
      if (u.startsWith("https://r2/own")) return new Response(own);
      if (u.includes("api.openai.com")) return new Response(tone);
      return realFetch(url, init);
    }) as typeof fetch;
    const tafsir = { slug: "tafsir-as-saadi-russian", text: "Первое предложение толкования. Второе, последнее.", voice: "tts" };
    const spec = parseTextReelSpec({ text: "x", voice: { provider: "openai", id: "onyx" }, quran: { reciter: "ar.alafasy", ranges: [{ surah: 1, from: 1, to: 1 }], ayahs: [{ key: "1:1", n: 1, ar: "x" }], tafsir } });
    const t = await voiceTafsir(dir, spec, { tafsirCache: [{ audio: "https://r2/cached-0" }, null] }, { openai: "k" });
    assert.deepEqual(asked.filter((u) => u.includes("openai")).length, 1, "только второй кусок озвучен заново");
    assert.ok(asked.includes("https://r2/cached-0"));
    assert.equal(t.words.map((w) => w.w).join(" "), tafsir.text);
    assert.ok(t.duration > 2, String(t.duration));

    const joined = await joinTafsir(dir, join(dir, "recitation.wav"), 2, t.path);
    assert.ok(Math.abs(joined.offset - 2 - TAFSIR_GAP_SEC) < 1e-9);
    assert.ok(Math.abs(joined.duration - (2 + TAFSIR_GAP_SEC + t.duration)) < 0.1, String(joined.duration));

    const mine = await voiceTafsir(dir, parseTextReelSpec({ ...spec, quran: { ...spec.quran, tafsir: { ...tafsir, voice: "own", ownId: "00000000-0000-4000-8000-000000000000" } } }), { tafsirAudioUrl: "https://r2/own" });
    // Silence at the start is cut off, the text is spread over the speech.
    assert.ok(mine.duration > 1.9 && mine.duration < 2.6, String(mine.duration));
    assert.equal(mine.words.map((w) => w.w).join(" "), tafsir.text);

    // «Текст для диктора» (Mi 2026-12-23): читается подготовленный текст, в кадре те же слова без знаков и пометок.
    const said = await voiceTafsir(dir, parseTextReelSpec({ ...spec, quran: { ...spec.quran, tafsir: { ...tafsir, text: `Третье: ${tafsir.text}`, say: "[строго] Пе́рвое предложе́ние толкова́ния. [пауза] Второ́е, после́днее." } } }), {}, { openai: "k" });
    assert.equal(said.words.map((w) => w.w).join(" "), tafsir.text);
    assert.ok(said.duration > t.duration + 0.6, `пауза слышна: ${said.duration} и ${t.duration}`);
  } finally {
    globalThis.fetch = realFetch;
    await rm(dir, { recursive: true, force: true });
  }
});

test("короткое видео растягивается: 60 к/с вдвое своими кадрами, дальше смешивание или дорисовка, потом вперёд-назад", () => {
  assert.equal(stretchPlan(12, 30, 10, "blend"), null, "клип длиннее кадра не трогаем");
  assert.equal(stretchPlan(5, 30, 10, "off"), null);
  assert.deepEqual(stretchPlan(5, 60, 10, "blend"), { speed: 2, frames: "own", forward: 10, pingpong: false });
  assert.deepEqual(stretchPlan(5, 30, 10, "blend"), { speed: 2, frames: "blend", forward: 10, pingpong: false });
  assert.equal(stretchPlan(5, 30, 10, "flow")!.frames, "flow");
  assert.equal(stretchPlan(5, 0, 6, "blend")!.frames, "blend", "неизвестная частота считается 30");
  // Пример Mi: 10 секунд на минуту ролика — втрое медленнее (30 с), остальное обратным ходом.
  const mi = stretchPlan(10, 30, 60, "blend")!;
  assert.deepEqual(mi, { speed: 3, frames: "blend", forward: 30, pingpong: true });
  assert.deepEqual(pingpongParts(mi.forward, 60), ["fwd", "rev"]);
  assert.deepEqual(pingpongParts(4, 9), ["fwd", "rev", "fwd"]);
  for (const s of [stretchPlan(5, 60, 10, "blend")!, mi, stretchPlan(5, 30, 10, "flow")!]) assert.match(slowFilter(s, 1080, 1920), /^[a-zA-Z0-9=:,.*_]+$/);
  assert.equal(parseRate("60000/1001").toFixed(2), "59.94");
  assert.equal(parseRate("0/0"), 0);
});

test("авто-смена кадра: если выбраны только видео, кадр не ограничен 10 с", () => {
  assert.equal(autoShotSec(60, 1, 0.6, true), 60);
  assert.equal(autoShotSec(60, 1, 0.6, false), 10);
});

test("клип 2 с растягивается на 7 с и склеивается вперёд-назад", { skip: !hasFfmpeg, timeout: 300_000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "slow-test-"));
  try {
    ff("-f", "lavfi", "-i", "testsrc=s=640x360:d=2:r=25", "-pix_fmt", "yuv420p", join(dir, "c.mp4"));
    ff("-f", "lavfi", "-i", "sine=f=300:d=7", join(dir, "v.wav"));
    const b = parseBrandbook({ format: "1:1" });
    for (const slowmo of ["blend", "off"] as const) {
      const spec = parseTextReelSpec({ text: "x", voice: { provider: "openai", id: "alloy" }, visuals: { transition: "cut", autoShot: true, slowmo } });
      const out = await buildSource(dir, [{ path: join(dir, "c.mp4"), type: "video", duration: 2, fps: 25 }], join(dir, "v.wav"), 7, spec, b);
      const info = await probe(out);
      assert.ok(Math.abs(info.duration - 7) < 0.15, `${slowmo}: ${info.duration}`);
      assert.equal(info.fps, 30);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("«По длине видео»: клипы идут своей длиной, лишнее срезается с самых длинных, нехватка растягивается", () => {
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  // Пример Mi: 33 с ролика, клипы 59, 13, 11, 40, 19 с, без переходов.
  const d = naturalDurations([59, 13, 11, 40, 19], 33, 0);
  assert.ok(Math.abs(sum(d) - 33) < 1e-6);
  assert.equal(d[1], d[0], "длинные режутся до общей длины");
  assert.ok(d[2]! <= 11, "короткий остаётся целым, если влезает");
  // Хватает с запасом короткими: 3 + 4 + 20 на 15 с → короткие целиком, длинный срезан.
  assert.deepEqual(naturalDurations([3, 4, 20], 15, 0), [3, 4, 8]);
  // С переходами 0,6 с общая длина больше на перекрытия.
  assert.ok(Math.abs(sum(naturalDurations([10, 10], 12, 0.6)) - 12.6) < 1e-6);
  // Видео меньше ролика: все растягиваются одинаково.
  assert.deepEqual(naturalDurations([5, 10], 30, 0), [10, 20]);
  // Очень много кадров на короткий ролик: лишние в конце не берутся, кадр не короче 1,5 с.
  const many = naturalDurations(Array(20).fill(10), 6, 0);
  assert.equal(many.length, 4);
  assert.ok(many.every((x) => x >= 1.5));
});

test("«Каждые N секунд» с кадрами по смыслу: в готовом видео кадр меняется по времени, а стоит кадр звучащего аята (Mi 2026-12-26)", { skip: !hasFfmpeg, timeout: 300_000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "every-test-"));
  try {
    const colours = ["red", "lime", "blue", "white"];
    for (const c of colours) ff("-f", "lavfi", "-i", `color=c=${c}:s=320x320`, "-frames:v", "1", join(dir, `${c}.png`));
    ff("-f", "lavfi", "-i", "sine=f=300:d=9", join(dir, "v.wav"));
    // Четыре аята: 0–1, 1–4, 4–5 и 5–9 с, кадр держится 4 с. В первые 4 с дольше звучит второй аят, потом четвёртый.
    const spec = parseTextReelSpec({ text: "x", voice: { provider: "openai", id: "alloy" }, visuals: { transition: "cut", motion: "none", fit: "every", shotSec: 4 } });
    const out = await buildSource(dir, colours.map((c, i) => ({ path: join(dir, `${c}.png`), type: "image" as const, beat: i })), join(dir, "v.wav"), 9, spec, parseBrandbook({ format: "1:1" }),
      { beats: [0, 1, 4, 5], words: [], ids: [[0], [1], [2], [3]] });
    assert.ok(Math.abs((await probe(out)).duration - 9) < 0.15);
    const at = (t: number) => { const [r, g, b] = [...execFileSync("ffmpeg", ["-v", "error", "-ss", String(t), "-i", out, "-frames:v", "1", "-vf", "scale=1:1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"])].map((x) => x > 128); return r && g && b ? "white" : r ? "red" : g ? "lime" : b ? "blue" : "?"; };
    assert.deepEqual([0.5, 2, 3.8, 4.2, 6, 8.7].map(at), ["lime", "lime", "lime", "white", "white", "white"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("клипы «по длине видео» склеиваются в ролик точной длины", { skip: !hasFfmpeg, timeout: 300_000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "fit-test-"));
  try {
    ff("-f", "lavfi", "-i", "testsrc=s=640x360:d=4:r=25", "-pix_fmt", "yuv420p", join(dir, "a.mp4"));
    ff("-f", "lavfi", "-i", "testsrc=s=640x360:d=9:r=25", "-pix_fmt", "yuv420p", join(dir, "b.mp4"));
    ff("-f", "lavfi", "-i", "sine=f=300:d=8", join(dir, "v.wav"));
    const spec = parseTextReelSpec({ text: "x", voice: { provider: "openai", id: "alloy" }, visuals: { transition: "fade", fit: "length" } });
    const out = await buildSource(dir, [{ path: join(dir, "a.mp4"), type: "video", duration: 4, fps: 25 }, { path: join(dir, "b.mp4"), type: "video", duration: 9, fps: 25 }], join(dir, "v.wav"), 8, spec, parseBrandbook({ format: "1:1" }));
    assert.ok(Math.abs((await probe(out)).duration - 8) < 0.15);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("«Обрезать последний»: клипы своей длиной, у последнего срезается хвост, дальше не берутся", () => {
  const sum = (a: number[], ov: number) => a.reduce((x, y) => x + y, 0) - (a.length - 1) * ov;
  assert.deepEqual(lastDurations([20, 13, 11], 33, 0), [20, 13]);
  assert.deepEqual(lastDurations([20, 4, 30], 33, 0), [20, 4, 9]);
  assert.deepEqual(lastDurations([10], 10, 0), [10]);
  // Видео 20 с и фото (4 с) на 10 с ролика: видео обрезается, фото не попадает.
  assert.deepEqual(lastDurations([20, 4], 10, 0), [10]);
  // Остаток меньше 1,5 с не делается отдельным кадром: добавляется к предыдущему.
  assert.deepEqual(lastDurations([10, 10], 11, 0), [11]);
  const d = lastDurations([5, 5, 30], 12, 0.6);
  assert.ok(Math.abs(sum(d, 0.6) - 12) < 1e-6, String(d));
  assert.deepEqual(lastDurations([3, 3], 12, 0), [6, 6], "не хватает: растягиваются");
});

test("«По аятам»: кадр меняется на начале аята, длинный аят делится по словам, короткие куски склеиваются", () => {
  // Аяты с 0, 5, 6 (слишком близко — склеивается), 20; ролик 30 с, без переходов.
  const d = beatDurations([0, 5, 6, 20], 30, 0, [], 12);
  assert.deepEqual(d, [5, 7.5, 7.5, 10]);
  assert.equal(d.reduce((a, b) => a + b, 0), 30);
  assert.equal(d[0], 5);
  // Длинный кусок 5–20 (15 с) делится на 2 у начала слова рядом с серединой.
  assert.deepEqual(beatDurations([0, 5, 20], 30, 0, [12.1, 13], 12), [5, 7.1, 7.9, 10]);
  // Пока читают перевод, который уже под аятом, кадр не меняется (Mi 2026-12-17): ни у начала перевода, ни внутри.
  assert.deepEqual(beatDurations([0, 5, 20], 30, 0, [12.1, 13], 12, [[10.6, 19]]), [5, 15, 10]);
  // С переходом каждый кадр, кроме последнего, длиннее на переход: итог совпадает с роликом.
  const ov = beatDurations([0, 8, 16], 24, 0.6);
  assert.ok(Math.abs(ov.reduce((a, b) => a + b, 0) - (ov.length - 1) * 0.6 - 24) < 1e-6);
  assert.deepEqual(tafsirSentenceStarts([{ w: "Аллах", start: 30, end: 30.5 }, { w: "велик.", start: 30.5, end: 31 }, { w: "Он", start: 31.2, end: 31.4 }], 29.8), [29.8, 31.2]);
});

test("ролик «по аятам» собирается точной длины", { skip: !hasFfmpeg, timeout: 300_000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "beat-test-"));
  try {
    ff("-f", "lavfi", "-i", "testsrc=s=640x360:d=4:r=25", "-pix_fmt", "yuv420p", join(dir, "a.mp4"));
    ff("-f", "lavfi", "-i", "sine=f=300:d=9", join(dir, "v.wav"));
    const spec = parseTextReelSpec({ text: "x", voice: { provider: "openai", id: "alloy" }, visuals: { transition: "fade", fit: "ayah" } });
    const out = await buildSource(dir, [{ path: join(dir, "a.mp4"), type: "video", duration: 4, fps: 25 }], join(dir, "v.wav"), 9, spec, parseBrandbook({ format: "1:1" }), { beats: [0, 3, 6.5], words: [] });
    assert.ok(Math.abs((await probe(out)).duration - 9) < 0.15);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
