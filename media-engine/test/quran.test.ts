import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { AYAH_GAP_SEC, ISTIADHA_AR, ISTIADHA_RU, parseBrandbook, type QuranPart } from "@montazher/shared";
import { buildAss, cameraFx, signStretch } from "../src/ass.ts";
import { probe } from "../src/ffmpeg.ts";
import { render } from "../src/pipeline.ts";
import { edgeTrimFilter, reciteAyahs, silenceMiddles, trimmedWav } from "../src/quran.ts";

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
const ff = (...a: string[]) => { const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...a]); if (r.status !== 0) throw new Error(String(r.stderr)); };
const FONTS = new URL("../fonts", import.meta.url).pathname;

const Q: QuranPart = {
  reciter: "ar.alafasy", translation: "ru.kuliev", basmala: false, istiadha: false, show: "ayah", read: "ar", trWhen: "ayah", trVoice: "tts", subs: true, trText: true, num: false, hl: false, learn: false, label: false, labelFmt: "name", reciterName: false, heading: "", ranges: [{ surah: 112, from: 1, to: 2 }],
  ayahs: [
    { key: "112:1", n: 6222, ar: "قُلْ هُوَ ٱللَّهُ أَحَدٌ", tr: "Скажи: «Он — Аллах Единый»." },
    { key: "112:2", n: 6223, ar: "ٱللَّهُ ٱلصَّمَدُ", tr: "Аллах Самодостаточный." },
  ],
};

test("чтение аятов: файлы склеиваются с паузами, у каждого аята своя строка и перевод", { skip: !hasFfmpeg, timeout: 120_000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "quran-test-"));
  const realFetch = globalThis.fetch;
  const asked: string[] = [];
  try {
    // A reciter file: silence, 1.5 s of sound, silence (as real files start and end quietly).
    ff("-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono:d=0.4", "-f", "lavfi", "-i", "sine=f=220:d=1.5", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono:d=0.5",
      "-filter_complex", "[0][1][2]concat=n=3:v=0:a=1", "-c:a", "libmp3lame", join(dir, "ayah.mp3"));
    const mp3 = await readFile(join(dir, "ayah.mp3"));
    globalThis.fetch = (async (u: string | URL) => {
      asked.push(String(u));
      // This reciter has no 128 kbps files: the next bitrate is used.
      return String(u).includes("/128/") ? new Response("no", { status: 404 }) : new Response(mp3);
    }) as typeof fetch;
    const r = await reciteAyahs(dir, Q, 0.25);
    assert.ok(asked.every((u) => u.startsWith("https://cdn.islamic.network/quran/audio/")));
    assert.ok(asked.some((u) => u.endsWith("/ar.alafasy/6223.mp3")));
    assert.equal(asked.filter((u) => u.includes("/128/")).length, 1, "после первого аята битрейт уже известен");
    assert.ok(r.duration > 0.25 + 1.4 * 2 + 0.6 && r.duration < 0.25 + 1.7 * 2 + 0.8, `длина ${r.duration}`);
    assert.deepEqual(r.words.map((w) => w.w), Q.ayahs.map((a) => a.ar));
    assert.deepEqual(r.phrases.map((p) => p.text), Q.ayahs.map((a) => a.tr));

    // Subtitles: the Arabic part and the translation, text exactly as given.
    const b = parseBrandbook({ subtitles: { wordsOnScreen: 1, popActiveWord: false }, cuts: { removePauses: false, zoom: { mode: "none" } } });
    const ass = buildAss(r.words, b, { to: "ru", lines: r.phrases.map((p) => ({ start: r.words[p.i0]!.start, end: r.words[p.i1]!.end, text: p.text })) });
    assert.match(ass, /قُلْ هُوَ ٱللَّهُ أَحَدٌ/);
    assert.match(ass, /,Tr,.*Аллах Самодостаточный\./);

    // A real render with the recitation under a plain background.
    const src = join(dir, "src.mp4");
    ff("-f", "lavfi", "-i", `color=c=0x203040:s=540x960:r=30:d=${r.duration.toFixed(2)}`, "-i", r.path, "-shortest", "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", src);
    const out = join(dir, "out.mp4");
    await render({ workDir: dir, sourcePath: src, words: r.words, brandbook: b, translation: { to: "ru", phrases: r.phrases }, fontsDir: FONTS, outputPath: out });
    const info = await probe(out);
    assert.ok(info.hasVideo && info.hasAudio && Math.abs(info.duration - r.duration) < 0.5);
  } finally {
    globalThis.fetch = realFetch;
    await rm(dir, { recursive: true, force: true });
  }
});

test("«Начать с аузу»: файл аузу чтеца звучит первым, его строка и перевод идут первым блоком, аяты сдвигаются", { skip: !hasFfmpeg, timeout: 120_000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "quran-istiadha-"));
  const realFetch = globalThis.fetch;
  try {
    ff("-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono:d=0.3", "-f", "lavfi", "-i", "sine=f=220:d=1.5", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono:d=0.3",
      "-filter_complex", "[0][1][2]concat=n=3:v=0:a=1", "-c:a", "libmp3lame", join(dir, "ayah.mp3"));
    ff("-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono:d=0.3", "-f", "lavfi", "-i", "sine=f=330:d=2", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono:d=0.3",
      "-filter_complex", "[0][1][2]concat=n=3:v=0:a=1", "-c:a", "libmp3lame", join(dir, "isti.mp3"));
    const ayah = await readFile(join(dir, "ayah.mp3")), isti = await readFile(join(dir, "isti.mp3"));
    const asked: string[] = [];
    globalThis.fetch = (async (u: string | URL) => { asked.push(String(u)); return new Response(String(u).includes("istiadha") ? isti : ayah); }) as typeof fetch;
    const plain = await reciteAyahs(dir, Q, 0.25);
    const r = await reciteAyahs(dir, { ...Q, istiadha: true }, 0.25, undefined, undefined, undefined, undefined, "https://r2.example/istiadha.mp3");
    assert.ok(asked.includes("https://r2.example/istiadha.mp3"));
    assert.equal(r.words[0]!.w, ISTIADHA_AR);
    assert.equal(r.phrases[0]!.text, ISTIADHA_RU);
    assert.deepEqual(r.words.slice(1).map((w) => w.w), Q.ayahs.map((a) => a.ar));
    assert.deepEqual(r.phrases.slice(1).map((p) => [p.i0, p.text]), Q.ayahs.map((a, i) => [i + 1, a.tr]));
    // The ayahs start after the isti'adha (≈2 s) and the pause between ayahs.
    const shift = r.words[1]!.start - plain.words[0]!.start;
    assert.ok(shift > 1.9 + AYAH_GAP_SEC && shift < 2.2 + AYAH_GAP_SEC, `сдвиг ${shift}`);
    assert.ok(Math.abs(r.duration - plain.duration - shift) < 0.1, `длина ${r.duration} против ${plain.duration}`);
    assert.ok(r.words[0]!.end < r.words[1]!.start);
    // Without its file (a reciter who has none) the reel is as before; the translation alone has no isti'adha.
    const none = await reciteAyahs(dir, { ...Q, istiadha: true }, 0.25);
    assert.equal(none.words.length, plain.words.length);
  } finally {
    globalThis.fetch = realFetch;
    await rm(dir, { recursive: true, force: true });
  }
});

test("подсветка слова: файл и время слов Quran.Foundation, аят идёт по словам, активное слово другим цветом", { skip: !hasFfmpeg, timeout: 120_000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "quran-hl-"));
  const realFetch = globalThis.fetch;
  const asked: string[] = [];
  try {
    // QF file: 0.6 s of silence, then the words.
    ff("-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono:d=0.6", "-f", "lavfi", "-i", "sine=f=220:d=2", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono:d=0.3",
      "-filter_complex", "[0][1][2]concat=n=3:v=0:a=1", "-c:a", "libmp3lame", join(dir, "qf.mp3"));
    const mp3 = await readFile(join(dir, "qf.mp3"));
    globalThis.fetch = (async (u: string | URL) => { asked.push(String(u)); return new Response(mp3); }) as typeof fetch;
    const q = { ...Q, hl: true, num: true };
    const segs1 = [[1, 600, 1000], [2, 1000, 1500], [3, 1500, 2100], [4, 2100, 2600]];
    const r = await reciteAyahs(dir, q, 0.25, undefined, [null, null], [{ audio: "https://qf.test/1.mp3", segs: segs1 }, null]);
    assert.ok(asked.includes("https://qf.test/1.mp3"), "аят с таймингом берётся из файла Quran.Foundation");
    assert.ok(asked.some((u) => u.includes("islamic.network")), "аят без тайминга — как раньше");
    // Ayah 1: four words, the first starts the part; ayah 2: one whole part.
    assert.deepEqual(r.words.slice(0, 4).map((w) => w.w), ["قُلْ", "هُوَ", "ٱللَّهُ", "أَحَدٌ ۝١"]);
    assert.equal(r.words[0]!.brk, true);
    assert.equal(r.words[1]!.brk, undefined);
    // The file plays whole, from its first second (Mi 2026-12-12): the second word starts where QF puts it, 1.0 s in.
    assert.ok(Math.abs(r.words[1]!.start - (0.25 + 1.0)) < 0.02, `слово 2: ${r.words[1]!.start}`);
    assert.equal(r.phrases[0]!.i0, 0);
    assert.equal(r.phrases[0]!.i1, 3);
    assert.equal(r.words[4]!.brk, true);
    const b = parseBrandbook({ subtitles: { wordsOnScreen: 1, popActiveWord: true, color: "#FFFFFF", activeWordColor: "#FFD400" } });
    const ass = buildAss(r.words, b);
    const subs = ass.split("\n").filter((l) => l.includes(",Sub,"));
    // One event per word of ayah 1, each with the whole part and its own word coloured, then ayah 2.
    assert.equal(subs.length, 5);
    assert.match(subs[1]!, /\\c&H0000D4FF&[^}]*}هُوَ/);
    assert.ok(subs.slice(0, 4).every((l) => l.includes("قُلْ") && l.includes("أَحَدٌ")));
  } finally {
    globalThis.fetch = realFetch;
    await rm(dir, { recursive: true, force: true });
  }
});

test("аят целиком: длинный арабский и перевод уменьшаются и помещаются в кадр, не налезая друг на друга", () => {
  const ar = Array.from({ length: 50 }, (_, i) => (i % 2 ? "ٱللَّهُ" : "لَآ إِلَٰهَ")).join(" ");
  const tr = "Аллах — нет божества, кроме Него, Живого, Поддерживающего жизнь. ".repeat(5).trim();
  const b = parseBrandbook({ subtitles: { wordsOnScreen: 1, popActiveWord: false, positionY: 0.86, translation: { on: true, place: "top" } } });
  const words = [{ w: ar, start: 0.2, end: 20 }];
  const lines = [{ start: 0.2, end: 20, text: tr }];
  const sizeOf = (ass: string, style: string) => Number(new RegExp(`^Style: ${style},[^,]*,(\\d+),`, "m").exec(ass)![1]);
  const marginOf = (ass: string, style: string) => Number(new RegExp(`^Style: ${style},.*,(\\d+),-?\\d+$`, "m").exec(ass)![1]);
  const plain = buildAss(words, b, { to: "ru", lines });
  const fit = buildAss(words, b, { to: "ru", lines }, { fit: true });
  assert.ok(sizeOf(fit, "Sub") < sizeOf(plain, "Sub"), "шрифт аята стал меньше");
  // The translation moved right next to the ayah (above it, as "top" is above the ayah), and the whole block is inside the frame.
  const H = 1920;
  const sub = marginOf(fit, "Sub"), trm = marginOf(fit, "Tr");
  assert.ok(trm > sub, "перевод над аятом");
  assert.ok(sub >= H * 0.05 - 1);
  assert.ok(trm <= H * 0.95, `перевод внутри кадра (${trm})`);
});

test("что читать: перевод голосом диктора, или аят и потом его перевод", { skip: !hasFfmpeg, timeout: 120_000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "quran-read-"));
  const realFetch = globalThis.fetch;
  try {
    const tone = (name: string, d: number) => { const p = join(dir, name); ff("-f", "lavfi", "-i", `sine=f=300:d=${d}`, "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", p); return p; };
    ff("-f", "lavfi", "-i", "sine=f=220:d=1.5", "-c:a", "libmp3lame", join(dir, "ayah.mp3"));
    const mp3 = await readFile(join(dir, "ayah.mp3"));
    globalThis.fetch = (async () => new Response(mp3)) as typeof fetch;
    const asked: string[][] = [];
    const voiceTr = async (texts: string[]) => { asked.push(texts); return texts.map((_, i) => ({ path: tone(`tr-${asked.length}-${i}.wav`, 2), duration: 2 })); };

    // Only the translation: no reciter files, each ayah lasts as long as its reading.
    const onlyTr = await reciteAyahs(dir, { ...Q, read: "tr" }, 0.25, voiceTr);
    assert.deepEqual(asked[0], Q.ayahs.map((a) => a.tr), "перевод читается ровно как в источнике");
    assert.ok(Math.abs(onlyTr.duration - (0.25 + 2 * 2 + 0.7)) < 0.15, `длина ${onlyTr.duration}`);

    // Both: the ayah, a short pause, its translation. The ayah leaves the screen while the translation is read:
    // then an empty first-line word carries the translation's text (Mi 2026-12-11).
    const both = await reciteAyahs(dir, { ...Q, read: "both", label: true }, 0.25, voiceTr);
    assert.ok(both.duration > 0.25 + 2 * (1.4 + 0.4 + 2) + 0.6, `длина ${both.duration}`);
    const arWords = both.words.filter((w) => w.w);
    assert.equal(arWords.length, 2);
    // A file loud to its very edges gets the bit of silence the trim keeps (0.05 s + 0.1 s), see edgeTrimFilter.
    assert.ok(arWords[0]!.end < 0.25 + 1.75, "аят не держится, пока читают перевод");
    assert.ok(arWords[1]!.start > 0.25 + 1.4 + 0.4 + 2, "второй аят начинается после перевода первого");
    assert.equal(both.words[1]!.w, "", "во время перевода первая строка пустая");
    assert.deepEqual(both.labels.map((l) => l.text), ["Аль-Ихлас · 1", "Аль-Ихлас · 2"]);
    assert.equal(both.labels[0]!.start, 0);

    // At the end: both ayahs as the reciter reads them, then both translations; no ayah on screen while they are read.
    const end = await reciteAyahs(dir, { ...Q, read: "both", trWhen: "end" }, 0.25, voiceTr);
    const endAr = end.words.filter((w) => w.w);
    assert.equal(endAr.length, 2);
    assert.ok(endAr[1]!.end < 0.25 + 1.6 * 2 + 0.8, "оба аята идут подряд, перевод после них");
    const endTr = end.words.filter((w) => !w.w);
    assert.equal(endTr.length, 2);
    assert.ok(endTr[0]!.start > endAr[1]!.end, "переводы в конце");
    assert.deepEqual(end.phrases.slice(-2).map((p) => p.text), Q.ayahs.map((a) => a.tr));
    assert.ok(end.duration > 0.25 + 1.4 * 2 + 2 * 2 + 0.8, `длина ${end.duration}`);

    // After each sentence: the ayah is cut at its pause signs, each piece of the translation is read after its part.
    const long = { key: "112:1", n: 6222, ar: "قُلْ هُوَ ٱللَّهُ أَحَدٌ ۚ ٱللَّهُ ٱلصَّمَدُ ۚ لَمْ يَلِدْ وَلَمْ يُولَدْ", tr: "Скажи: «Он — Аллах Единый, Аллах Самодостаточный. Он не родил и не был рождён»." };
    const n0 = asked.length;
    const part = await reciteAyahs(dir, { ...Q, read: "both", trWhen: "part", ayahs: [long] }, 0.25, voiceTr);
    const pieces = asked[n0]!;
    assert.ok(pieces.length >= 2, `перевод читается частями (${pieces.length})`);
    assert.equal(pieces.join(" ").replace(/\s+/g, " "), long.tr, "куски перевода — это ровно текст источника");
    const partAr = part.words.filter((w) => w.w);
    assert.equal(partAr.length, pieces.length, "у каждой части аята своё время");
    assert.ok(partAr[1]!.start > partAr[0]!.end + 2, "вторая часть после перевода первой");

    await assert.rejects(reciteAyahs(dir, { ...Q, read: "tr" }, 0.25), /голоса/);
    await assert.rejects(reciteAyahs(dir, { ...Q, read: "tr", ayahs: Q.ayahs.map((a) => ({ ...a, tr: "" })) }, 0.25, voiceTr), /перевод/);
  } finally {
    globalThis.fetch = realFetch;
    await rm(dir, { recursive: true, force: true });
  }
});

test("паузы чтеца берутся из silencedetect: середина каждой тишины", () => {
  const log = "[silencedetect @ 0x1] silence_start: 1.2\n[silencedetect @ 0x1] silence_end: 1.6 | silence_duration: 0.4\nx silence_start: 3\nx silence_end: 3.5 | silence_duration: 0.5\nx silence_start: 5.1";
  assert.deepEqual(silenceMiddles(log), [1.4, 3.25]);
});

test("номер аята «۝٤» со знаком «кольцо» рисуется своим куском шрифтом Noto Naskh (круглая рамка с цифрами внутри)", () => {
  const b = parseBrandbook({ subtitles: { wordsOnScreen: 1, popActiveWord: false, font: "Amiri Quran Regular", arabicFont: "Amiri Quran Regular", numMark: "ring" } });
  const ass = buildAss([{ w: "وَبِٱلْءَاخِرَةِ هُمْ يُوقِنُونَ ۝٤", start: 0, end: 2 }], b);
  assert.match(ass, /يُوقِنُونَ(\{\\r\})? \{\\fnFirdaws Ayah Number Bold\\fs\d+\\fsp0[^}]*\}۝٤\{\\r/);
});

test("номер аята со знаком «узор» рисуется нашим шрифтом узора: «۝» с цифрами одним куском, ровно и цветом строки (Mi 2026-12-16)", () => {
  for (const font of ["Scheherazade New Bold", "KFGQPC Uthmanic Script HAFS"]) {
    const b = parseBrandbook({ subtitles: { wordsOnScreen: 1, popActiveWord: false, font, arabicFont: font, numMark: "rosette", fx: { scaleY: 110 } } });
    const ass = buildAss([{ w: "مَٰلِكِ يَوْمِ ٱلدِّينِ ۝٤", start: 0, end: 2 }], b);
    // Even the mushaf's font, which frames the digits itself, gives way to the chosen sign.
    assert.match(ass, /\{\\fnFirdaws Ayah Rosette Bold\\fs\d+\\fsp0\\fscx110\\fscy110\\fax0\}۝٤\{\\r/, font);
  }
});

test("шрифт узора: цифры номера ложатся внутрь узора в libass, у одно-, двух- и трёхзначных (Mi 2026-12-16)", { skip: spawnSync("ffmpeg", ["-version"]).status !== 0 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "rosette-"));
  try {
    // Ink box of one sign drawn alone in the middle of a black frame (white pixels).
    const ink = async (text: string) => {
      const ass = join(dir, "s.ass"), png = join(dir, "s.raw");
      await writeFile(ass, "[Script Info]\nScriptType: v4.00+\nPlayResX: 600\nPlayResY: 400\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n"
        + "Style: A,Firdaws Ayah Rosette Bold,200,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,5,0,0,0,-1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"
        + `Dialogue: 0,0:00:00.00,0:00:01.00,A,,0,0,0,,${text}\n`);
      const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=black:s=600x400:d=1", "-vf", `ass=${ass}:fontsdir=${FONTS}`, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", png]);
      assert.equal(r.status, 0, String(r.stderr));
      const px = await readFile(png);
      let x0 = 600, x1 = -1, n = 0;
      for (let i = 0; i < px.length; i++) if (px[i]! > 128) { const x = i % 600; x0 = Math.min(x0, x); x1 = Math.max(x1, x); n++; }
      return { w: x1 - x0 + 1, n };
    };
    const bare = await ink("۝");
    assert.ok(bare.w > 60, `the ornament is drawn: ${bare.w}`);
    for (const num of ["۝٤", "۝٧٧", "۝٢٨٦"]) {
      const s = await ink(num);
      // Digits beside the ornament would make the sign wider; inside it, only its ink grows.
      assert.ok(Math.abs(s.w - bare.w) <= 2, `${num}: ${s.w} px wide, the ornament ${bare.w}`);
      assert.ok(s.n > bare.n * 1.05, `${num}: the digits are drawn`);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("«Эльмир Кулиев (запись)»: файл аята целиком, а после предложений режется на паузе чтеца (Mi 2026-12-14)", { skip: spawnSync("ffmpeg", ["-version"]).status !== 0 }, async () => {
  const { kulievVoicer } = await import("../src/quran.ts");
  const dir = await mkdtemp(join(tmpdir(), "kuliev-"));
  const real = globalThis.fetch;
  try {
    // 1,2 s голоса, 0,6 с тишины, 1,2 с голоса: запись одного аята из двух предложений.
    const mp3 = join(dir, "src.mp3");
    ff("-f", "lavfi", "-i", "sine=f=300:d=1.2", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-f", "lavfi", "-i", "sine=f=300:d=1.2",
      "-filter_complex", "[1]atrim=0:0.6[s];[0][s][2]concat=n=3:v=0:a=1", "-ac", "1", mp3);
    const buf = await readFile(mp3);
    const asked: string[] = [];
    globalThis.fetch = (async (u: string) => { asked.push(String(u)); return new Response(buf); }) as typeof fetch;
    const voice = kulievVoicer(dir, Q.ayahs);
    const two = await voice(["Скажи:", "«Он — Аллах Единый»."], [0, 0]);
    assert.equal(two.length, 2);
    assert.ok(Math.abs(two[0]!.duration - 1.5) < 0.25 && Math.abs(two[1]!.duration - 1.5) < 0.25, JSON.stringify(two.map((x) => x.duration)));
    const one = await voice([Q.ayahs[1]!.tr], [1]);
    assert.ok(Math.abs(one[0]!.duration - 3) < 0.2);
    assert.match(asked[0]!, /\/quran\/audio\/320\/ru\.kuliev-audio-2\/6222\.mp3$/);
  } finally {
    globalThis.fetch = real;
    await rm(dir, { recursive: true, force: true });
  }
});

test("«после предложения»: a piece cut inside the ayah dies away, the next starts with a tiny fade", async () => {
  const { partFades } = await import("../src/quran.ts");
  assert.equal(partFades(3, false, false), null);
  assert.equal(partFades(3, false, true), "afade=t=out:st=2.700:d=0.300:curve=qsin");
  assert.equal(partFades(3, true, true), "afade=t=in:st=0:d=0.040,afade=t=out:st=2.700:d=0.300:curve=qsin");
  assert.equal(partFades(0.6, false, true), "afade=t=out:st=0.400:d=0.200:curve=qsin"); // a third of a short piece
});

test("обрезка тишины: аят, который кончается прямо на звуке, не пропадает (Фатиха 3, Mi 2026-12-16)", { skip: !hasFfmpeg, timeout: 60_000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "quran-trim-"));
  try {
    // Чтец связал аят со следующим: файл начинается с короткой тишины и обрывается на звуке.
    ff("-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo:d=0.19", "-f", "lavfi", "-i", "sine=f=220:d=2.1:sample_rate=44100", "-filter_complex", "[1]aformat=channel_layouts=stereo[s];[0][s]concat=n=2:v=0:a=1", "-c:a", "libmp3lame", "-b:a", "128k", join(dir, "a3.mp3"));
    const d = await trimmedWav(join(dir, "a3.mp3"), join(dir, "a3.wav"), "test");
    assert.ok(d > 2 && d < 2.4, `длина ${d}`);
    assert.match(edgeTrimFilter(), /^adelay=100:all=1,silenceremove=.*,areverse,adelay=100:all=1,silenceremove=.*,areverse$/);
    // Обычный аят с тишиной по краям по-прежнему обрезается.
    ff("-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono:d=0.6", "-f", "lavfi", "-i", "sine=f=220:d=1.5", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono:d=0.8",
      "-filter_complex", "[0][1][2]concat=n=3:v=0:a=1", "-c:a", "libmp3lame", join(dir, "a4.mp3"));
    const d4 = await trimmedWav(join(dir, "a4.mp3"), join(dir, "a4.wav"), "test");
    assert.ok(d4 > 1.5 && d4 < 1.8, `длина ${d4}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("связанные аяты своего чтеца: один блок и кадр, без паузы, перевод после обоих (Mi 2026-12-16)", { skip: !hasFfmpeg, timeout: 120_000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "quran-join-"));
  const realFetch = globalThis.fetch;
  try {
    // Файл аята: 0,4 с тишины, 1,5 с звука, 0,5 с тишины.
    ff("-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono:d=0.4", "-f", "lavfi", "-i", "sine=f=220:d=1.5", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono:d=0.5",
      "-filter_complex", "[0][1][2]concat=n=3:v=0:a=1", "-c:a", "libmp3lame", join(dir, "ayah.mp3"));
    const mp3 = await readFile(join(dir, "ayah.mp3"));
    globalThis.fetch = (async () => new Response(mp3)) as typeof fetch;
    const tone = (name: string, d: number) => { const p = join(dir, name); ff("-f", "lavfi", "-i", `sine=f=300:d=${d}`, "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", p); return p; };
    const asked: { texts: string[]; of: number[] }[] = [];
    const voiceTr = async (texts: string[], of: number[]) => { asked.push({ texts, of }); return texts.map((_, i) => ({ path: tone(`tr-${asked.length}-${i}.wav`, 2), duration: 2 })); };
    const q: QuranPart = { ...Q, reciter: "own.test", read: "both", trWhen: "ayah", num: true, label: true, labelFmt: "colon" };
    const urls = ["https://r2.example/1.mp3", "https://r2.example/2.mp3"];

    const r = await reciteAyahs(dir, q, 0.25, voiceTr, urls, undefined, [true]);
    assert.equal(r.spans.length, 1, "один блок, один кадр");
    assert.deepEqual(r.labels.map((l) => l.text), ["112:1–2"]);
    const ar = r.words.filter((w) => w.w);
    assert.equal(ar.length, 1);
    assert.equal(ar[0]!.w, `${Q.ayahs[0]!.ar} ۝١ ${Q.ayahs[1]!.ar} ۝٢`, "оба аята вместе, номер первого между ними");
    // Перевод читается по аятам (у записи свой файл на аят), один за другим, после обоих аятов.
    assert.deepEqual(asked[0]!.texts, Q.ayahs.map((a) => a.tr));
    assert.deepEqual(asked[0]!.of, [0, 1]);
    assert.ok(r.phrases.length && r.phrases.every((p) => p.text === Q.ayahs.map((a) => a.tr).join(" ")), "перевод обоих аятов одной строкой");
    // Чтение: края блока обрезаны, а стык нет (файлы резались в одном месте и идут друг в друга): 0,05+1,5+0,5 + 0,4+1,5+0,1.
    const recEnd = ar[0]!.end - 0.25;
    assert.ok(recEnd > 3.8 && recEnd < 4.3, `чтение ${recEnd}`);
    assert.ok(r.duration > 0.25 + 3.9 + 0.4 + 2 + 0.4 + 2 - 0.2 && r.duration < 0.25 + 4.3 + 0.4 + 2 + 0.4 + 2 + 0.3, `длина ${r.duration}`);

    // Без связки всё как раньше: два блока, две подписи.
    const apart = await reciteAyahs(dir, q, 0.25, voiceTr, urls, undefined, [false]);
    assert.equal(apart.spans.length, 2);
    assert.deepEqual(apart.labels.map((l) => l.text), ["112:1", "112:2"]);
    // «После предложения» режет аят и так: связка не применяется.
    const part = await reciteAyahs(dir, { ...q, trWhen: "part" }, 0.25, voiceTr, urls, undefined, [true]);
    assert.equal(part.spans.length, 2);
  } finally {
    globalThis.fetch = realFetch;
    await rm(dir, { recursive: true, force: true });
  }
});

test("связанные аяты в одной строке: номер между ними того же вида, что и в конце (Mi 2026-12-16)", () => {
  const b = parseBrandbook({ subtitles: { wordsOnScreen: 1, popActiveWord: false, font: "Amiri Quran Regular", arabicFont: "Amiri Quran Regular", numMark: "ring" } });
  const ass = buildAss([{ w: "ٱلرَّحْمَٰنِ ٱلرَّحِيمِ ۝٣ مَٰلِكِ يَوْمِ ٱلدِّينِ ۝٤", start: 0, end: 2 }], b);
  const marks = [...ass.matchAll(/\{\\fnFirdaws Ayah Number Bold[^}]*\}(۝[٠-٩]+)\{\\r/g)].map((m) => m[1]);
  assert.deepEqual(marks, ["۝٣", "۝٤"]);
  // В мусхафном виде цифры обоих номеров в своём орнаменте.
  const m = buildAss([{ w: "ٱلرَّحْمَٰنِ ٱلرَّحِيمِ ۝٣ مَٰلِكِ يَوْمِ ٱلدِّينِ ۝٤", start: 0, end: 2 }], parseBrandbook({ subtitles: { wordsOnScreen: 1, popActiveWord: false, font: "Amiri Quran Regular", arabicFont: "Amiri Quran Regular", numMark: "mushaf" } }));
  assert.equal([...m.matchAll(/\\fnKFGQPC Uthmanic Script HAFS[^}]*\}[٠-٩]+\{\\r/g)].length, 2);
  assert.equal(m.includes("۝٣"), false, "знак «۝» не рисуется шрифтом строки");
});

test("перевод после аята в карточке: под аятом — всё стоит; без него — та же карточка, арабский уходит, русский приходит", async () => {
  const { quranTimeline } = await import("@montazher/shared");
  const ayahs = [{ ar: "قُلْ هُوَ ٱللَّهُ أَحَدٌ", tr: "Скажи: «Он — Аллах Единый»." }];
  const b = parseBrandbook({ subtitles: { wordsOnScreen: 1, popActiveWord: true, activeWordColor: "#F5C542", translation: { on: true }, deco: { line: "between", plate: 42, plateColor: "#0E1520", center: true } }, cuts: { removePauses: false, zoom: { mode: "none" } } });
  const ass = (subs: boolean) => {
    const r = quranTimeline(ayahs, [6], 0.25, AYAH_GAP_SEC, Infinity, { arDurs: [3], trGap: 0.4, subs, wordTimes: [[[0, 600], [600, 1200], [1200, 2000], [2000, 2900]]] });
    return buildAss(r.words, b, { to: "ru", lines: r.phrases.map((p) => ({ start: r.words[p.i0]!.start, end: r.words[p.i1]!.end, text: p.text })) }, { fit: true }).split("\n");
  };
  const plates = (l: string[]) => l.filter((x) => x.includes(",Deco,") && x.includes("\\3c&HFFFFFF&"));
  // Перевод под аятом: одна карточка и аят до конца озвучки перевода, последнее слово уже не горит.
  const held = ass(true);
  assert.equal(plates(held).length, 1);
  const subs = held.filter((x) => x.includes(",Sub,"));
  assert.match(subs.at(-1)!, /,0:00:06\.\d\d,Sub,/, "аят остаётся, пока читают перевод");
  assert.ok(!subs.at(-1)!.includes("\\c&H0042C5F5&"), "во время перевода ни одно слово не подсвечено");
  // Без русских субтитров: та же одна карточка, арабский тает, перевод появляется, места под арабский нет.
  const solo = ass(false);
  assert.equal(plates(solo).length, 1);
  assert.match(solo.filter((x) => x.includes(",Sub,")).at(-1)!, /\\fade\(/);
  const tr = solo.filter((x) => x.includes(",Tr,"));
  assert.equal(tr.length, 1);
  assert.match(tr[0]!, /\\fad\(250,0\)/);
});

test("перевод после разбитого аята: части снова на экране под своими кусками, без подсветки (Mi 2026-12-20, 78:38)", async () => {
  const { quranTimeline, SENTENCE_WORDS } = await import("@montazher/shared");
  const ar = "يَوْمَ يَقُومُ ٱلرُّوحُ وَٱلْمَلَٰٓئِكَةُ صَفًّا ۖ لَّا يَتَكَلَّمُونَ إِلَّا مَنْ أَذِنَ لَهُ ٱلرَّحْمَٰنُ وَقَالَ صَوَابًۭا";
  const tr = "В тот день, когда Дух (Джибрил) и ангелы станут рядами, не будет говорить никто, кроме тех, кому позволит Милостивый, и говорить они будут правду.";
  const b = parseBrandbook({ subtitles: { wordsOnScreen: 1, popActiveWord: true, activeWordColor: "#F5C542", translation: { on: true }, deco: { line: "between", plate: 42, plateColor: "#0E1520", center: true } }, cuts: { removePauses: false, zoom: { mode: "none" } } });
  const r = quranTimeline([{ ar, tr, key: "78:38" }], [16], 0.25, AYAH_GAP_SEC, SENTENCE_WORDS, { arDurs: [6], trGap: 0.4, mode: "sentences", num: true });
  const l = buildAss(r.words, b, { to: "ru", lines: r.phrases.map((p) => ({ start: r.words[p.i0]!.start, end: r.words[p.i1]!.end, text: p.text })) }, { fit: true }).split("\n");
  const subs = l.filter((x) => x.includes(",Sub,"));
  assert.equal(subs.length, 4, "две части при чтении и те же две, пока читают перевод");
  assert.match(subs.at(-1)!, /,0:00:16\.\d\d,Sub,/, "арабский стоит до конца перевода");
  assert.ok(subs.slice(2).every((x) => !x.includes("\\c&H0042C5F5&")), "во время перевода ни одно слово не горит");
  assert.equal(l.filter((x) => x.includes(",Tr,")).length, 4);
  assert.ok(!l.some((x) => x.includes(",Tr,") && x.includes("\\fad(250,0)")), "перевод не появляется один вместо аята");
});

test("«Затихание на стыках»: фильтр только из чисел, не дольше половины аята (Mi 2026-12-20)", async () => {
  const { stopFadeFilter } = await import("../src/quran.ts");
  const f = stopFadeFilter(4, { db: 30, sec: 0.5 })!;
  assert.match(f, /^asetnsamples=n=64:p=0,volume=eval=frame:volume='if\(lt\(t,3\.5000\),1,pow\(10,-30\.00\*min\(1,\(t-3\.5000\)\/0\.5000\)\/20\)\)'$/);
  // Короткий аят: затихание не больше половины.
  assert.match(stopFadeFilter(0.6, { db: 30, sec: 2 })!, /lt\(t,0\.3000\)/);
  assert.equal(stopFadeFilter(0.01, { db: 30, sec: 1 }), null);
  // Затухание в начале (Mi 2026-12-20 вечером): первые 0,1 с входят от −30 дБ, конец как был.
  assert.match(stopFadeFilter(4, { db: 30, sec: 0.3, inSec: 0.1 }, { start: true, end: true })!,
    /volume='if\(lt\(t,0\.1000\),pow\(10,-30\.00\*\(1-t\/0\.1000\)\/20\),if\(lt\(t,3\.7000\),1,/);
  // Связан со следующим: только начало; связан с прежним: только конец.
  assert.match(stopFadeFilter(4, { db: 30, sec: 0.3, inSec: 0.1 }, { start: true, end: false })!, /\(1-t\/0\.1000\)\/20\),1\)'$/);
  assert.doesNotMatch(stopFadeFilter(4, { db: 30, sec: 0.3, inSec: 0.1 }, { start: false, end: true })!, /1-t/);
  assert.equal(stopFadeFilter(4, { db: 30, sec: 0.3, inSec: 0.1 }, { start: false, end: false }), null);
});

test("«Затихание на стыках»: конец аята затихает до заданной силы, начало и длина те же, связанный конец не трогается", { skip: !hasFfmpeg, timeout: 120_000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "quran-fade-"));
  const realFetch = globalThis.fetch;
  // Файл чтеца обрывается на звуке (эхо записи не успело стихнуть): тишина, 2 с звука, конец файла.
  ff("-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono:d=0.3", "-f", "lavfi", "-i", "sine=f=330:d=2", "-filter_complex", "[0][1]concat=n=2:v=0:a=1", "-c:a", "libmp3lame", join(dir, "ayah.mp3"));
  try {
    const mp3 = await readFile(join(dir, "ayah.mp3"));
    globalThis.fetch = (async () => new Response(mp3)) as typeof fetch;
    const level = (wav: string, from: number, len: number) => {
      const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-ss", String(from), "-t", String(len), "-i", wav, "-af", "volumedetect", "-f", "null", "-"]);
      return Number(/max_volume: (-?[\d.]+) dB/.exec(String(r.stderr))?.[1] ?? NaN);
    };
    const { mkdir } = await import("node:fs/promises");
    await mkdir(join(dir, "a")); await mkdir(join(dir, "b"));
    const plain = await reciteAyahs(join(dir, "a"), Q, 0.25);
    const faded = await reciteAyahs(join(dir, "b"), { ...Q, stopFade: { db: 30, sec: 0.5 } }, 0.25);
    assert.ok(Math.abs(plain.duration - faded.duration) < 0.01, `длина та же: ${plain.duration} / ${faded.duration}`);
    // Конец первого аята (звук обрывается за 0,1 с до края: столько тишины оставляет обрезка): без затихания громко
    // до самого обрыва, с затиханием перед обрывом тише на ~20 дБ (сила 30 дБ на краю файла).
    const end1 = faded.spans[0]!.end;
    const loud = level(plain.path, end1 - 0.17, 0.04), soft = level(faded.path, end1 - 0.17, 0.04);
    assert.ok(loud > -25 && loud - soft > 15, `край аята: ${loud} → ${soft} дБ`);
    // Середина аята не тронута.
    assert.ok(Math.abs(level(plain.path, end1 - 1.2, 0.2) - level(faded.path, end1 - 1.2, 0.2)) < 0.5);
    // Связанные аяты (чтец не остановился): на стыке ничего не затихает.
    await mkdir(join(dir, "c")); await mkdir(join(dir, "d"));
    const j0 = await reciteAyahs(join(dir, "c"), Q, 0.25, undefined, undefined, undefined, [true, false]);
    const j1 = await reciteAyahs(join(dir, "d"), { ...Q, stopFade: { db: 30, sec: 0.5 } }, 0.25, undefined, undefined, undefined, [true, false]);
    // Связанные аяты — один блок: затихает только его конец, а всё до последних 0,6 с (и стык внутри) как было.
    for (let t = 0.3; t < j1.duration - 0.7; t += 0.1) {
      assert.ok(Math.abs(level(j0.path, t, 0.05) - level(j1.path, t, 0.05)) < 0.5, `связанный стык не затихает (${t.toFixed(1)} с)`);
    }
    assert.ok(level(j1.path, j1.duration - 0.2, 0.04) < level(j0.path, j1.duration - 0.2, 0.04) - 10, "конец блока затихает");
  } finally {
    globalThis.fetch = realFetch;
    await rm(dir, { recursive: true, force: true });
  }
});

test("every number sign keeps its shape under any slant and stretch, in every ayah font (Mi 2026-12-25)", () => {
  const line = [{ w: "كَانَ مِيقَٰتًا ۝١٧", start: 0, end: 2 }];
  const ass = (font: string, numMark: string, fx = {}, more = {}) => buildAss(line, parseBrandbook({ subtitles: { wordsOnScreen: 1, popActiveWord: false, font, arabicFont: font, numMark, fx, ...more } }), undefined, { fit: false })
    .split("\n").filter((l) => l.startsWith("Dialogue")).at(-1)!;
  const HAFS = "KFGQPC Uthmanic Script HAFS";
  for (const font of [HAFS, "Amiri Quran Regular", "Scheherazade New Bold", "Noto Kufi Arabic ExtraBold"]) for (const mark of ["mushaf", "ring", "rosette"]) {
    // Squeezed to 85 %, 130 % tall and slanted by −10°: the sign is 130 × 130 and level.
    const text = ass(font, mark, { scaleX: 85, scaleY: 130, slant: -10 });
    const sign = /\{([^{}]*)\}[^{}]+\{\\r[^{}]*\}$/.exec(text);
    assert.ok(sign, `${font}, ${mark}: ${text}`);
    assert.match(sign[1]!, /\\fsp0\\fscx130\\fscy130\\fax0/);
    // The letters move aside with the slant and the sign does not: the space before it takes the difference.
    assert.match(text, /\{\\fsp-?[\d.]+\} \{\\fsp0\}\{/);
  }
  // A line with no effects: the mushaf font frames the digits itself, as before, with no tags of its own.
  assert.match(ass(HAFS, "mushaf"), / ١٧$/);
  // The digits grow with the letters when they come in, evenly.
  assert.match(ass(HAFS, "mushaf", { scaleX: 80, scaleY: 120 }, { anim: "zoom" }), /\\fscx72\\fscy72\\t\([^()]*\\fscx120\\fscy120\)\\fax0\}١٧/);
  // What a turn in 3D would squeeze is given back.
  const turned = { ...parseBrandbook({}).subtitles.fx, turn: 60 };
  assert.ok(Math.abs(signStretch(turned).x * Math.cos((cameraFx(turned).turn * Math.PI) / 180) - 100) < 1);
});
