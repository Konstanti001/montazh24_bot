import { test } from "node:test";
import assert from "node:assert/strict";
import { fontForWord, parseBrandbook } from "@montazher/shared";
import { assColor, assText, assTime, buildAss, cameraFx, groupWords, shearFx, slantShift } from "../src/ass.ts";
import { keepSegments, parseSilences, remapWords, selectExpr, snapSpans, totalLength, wordGaps } from "../src/cuts.ts";
import { needsWords, logoPos, logoWidth, dubFilter, DUB_MAX_TEMPO, phraseTimes, emojiTimes, sfxFilters, backgroundFilter, COLOR_FILTERS, cutTimes, lookFilters, musicFades, musicInputArgs, musicDuckVolume, zoomExpr } from "../src/pipeline.ts";
import { spawnSync } from "node:child_process";

test("ass helpers", () => {
  assert.equal(assColor("#FFE600"), "&H0000E6FF");
  assert.equal(assTime(3723.456), "1:02:03.46");
  assert.equal(assText("a{\\pos(1,1)}b\\N"), "apos(1,1)bN");
});

test("words are grouped by count, pauses and sentence ends", () => {
  const w = (s: string, a: number, b: number) => ({ w: s, start: a, end: b });
  const g = groupWords([w("раз", 0, 0.3), w("два.", 0.3, 0.6), w("три", 0.7, 1), w("четыре", 2.5, 3)], 3);
  assert.deepEqual(g.map((x) => x.map((y) => y.w)), [["раз", "два."], ["три"], ["четыре"]]);
});

test("ass file highlights the active word and escapes markup", () => {
  const b = parseBrandbook({ subtitles: { wordsOnScreen: 2, uppercase: true }, overlay: { titleCard: { text: "Заголовок {\\b1}" } } });
  const ass = buildAss([{ w: "привет", start: 0, end: 0.4 }, { w: "мир}", start: 0.45, end: 0.9 }], b);
  assert.match(ass, /Style: Sub,Montserrat ExtraBold,76/);
  assert.match(ass, /\{\\c&H0000E6FF&\\fscx112\\fscy112\}ПРИВЕТ\{\\r\} МИР/);
  assert.match(ass, /ЗАГОЛОВОК B1/);
  assert.doesNotMatch(ass, /МИР\}/);
});

test("silences become keep segments with padding", () => {
  const stderr = "[silencedetect] silence_start: 2\n[silencedetect] silence_end: 3 | silence_duration: 1\n[silencedetect] silence_start: 8.5\n";
  const s = parseSilences(stderr, 10);
  assert.deepEqual(s, [{ start: 2, end: 3 }, { start: 8.5, end: 10 }]);
  const keep = keepSegments(s, 10, 0.1);
  assert.deepEqual(keep, [{ start: 0, end: 2.1 }, { start: 2.9, end: 8.6 }]);
  // Кадры 0…62 и 87…257: граница сдвинута на полкадра назад, чтобы кадр со временем n/30 попадал в свой кусок наверняка.
  assert.equal(selectExpr(keep), "between(t,-0.0167,2.0833)+between(t,2.8833,8.5833)");
  const words = remapWords([{ w: "a", start: 1, end: 1.5 }, { w: "cut", start: 2.3, end: 2.6 }, { w: "b", start: 3, end: 3.4 }], keep);
  assert.deepEqual(words, [{ w: "a", start: 1, end: 1.5 }, { w: "b", start: 2.2, end: 2.6 }]);
  // The start of a Quran part (`brk`) survives the cut timeline: without it the reel showed one word at a time.
  assert.deepEqual(remapWords([{ w: "a", start: 1, end: 1.5, brk: true }], keep), [{ w: "a", start: 1, end: 1.5, brk: true }]);
});

test("края кусков встают на сетку кадров: звук режется на ту же длину, что картинка", () => {
  // Края не по кадрам, как у настоящей речи. После сетки у каждого куска целое число кадров.
  const keep = snapSpans([{ start: 0.313, end: 1.207 }, { start: 2.049, end: 2.951 }, { start: 5, end: 5.01 }, { start: 7.0001, end: 9.9999 }]);
  assert.deepEqual(keep.map((k) => [Math.round(k.start * 30), Math.round(k.end * 30)]), [[9, 36], [61, 89], [210, 300]]); // кусок короче кадра пропал
  for (const k of keep) assert.ok(Math.abs(k.start * 30 - Math.round(k.start * 30)) < 1e-9 && Math.abs(k.end * 30 - Math.round(k.end * 30)) < 1e-9);
  assert.ok(Math.abs(totalLength(keep) - (27 + 28 + 90) / 30) < 1e-9);
  // Куски, которые после сетки сошлись краями, склеиваются в один: лишнего стыка нет.
  assert.deepEqual(snapSpans([{ start: 0, end: 1.005 }, { start: 1.012, end: 2 }]), [{ start: 0, end: 2 }]);
  // Повторная постановка ничего не меняет (монтаж ставит на сетку и сам, и то, что ему передали).
  assert.deepEqual(snapSpans(keep), keep);
  assert.deepEqual(snapSpans([{ start: 0, end: 12.5 }]), [{ start: 0, end: 12.5 }]);
});

test("pauses between words are cut even when the background is noisy", () => {
  const w = (a: number, b: number) => ({ w: "x", start: a, end: b });
  // 52 s street video with three short phrases: everything without speech goes.
  const words = [w(3, 3.4), w(3.5, 4), w(20, 20.5), w(20.6, 21.2), w(40, 40.8)];
  const gaps = wordGaps(words, 52, 0.5);
  assert.deepEqual(gaps, [{ start: 0, end: 3 }, { start: 4, end: 20 }, { start: 21.2, end: 40 }, { start: 40.8, end: 52 }]);
  const keep = keepSegments(gaps, 52, 0.1);
  const r2 = (n: number) => Math.round(n * 100) / 100;
  assert.deepEqual(keep.map((k) => [r2(k.start), r2(k.end)]), [[2.9, 4.1], [19.9, 21.3], [39.9, 40.9]]);
  // Short gaps inside a phrase stay; no words means nothing to cut by words.
  assert.deepEqual(wordGaps([w(0, 1), w(1.3, 2)], 2, 0.5), []);
  assert.deepEqual(wordGaps([], 10, 0.5), []);
});

test("speech is recognised when anything needs the words", () => {
  const off = { subtitles: { enabled: false }, cuts: { removePauses: false } };
  assert.equal(needsWords(parseBrandbook(off)), false);
  assert.equal(needsWords(parseBrandbook({ ...off, motion: { enabled: true } })), true);
  assert.equal(needsWords(parseBrandbook({ subtitles: { enabled: false } })), true); // cutting by words is on by default
  assert.equal(needsWords(parseBrandbook({ ...off, cuts: { removePauses: true, method: "volume" } })), false);
});

test("zoom expressions contain numbers only", () => {
  assert.equal(zoomExpr(parseBrandbook({ cuts: { zoom: { mode: "none" } } })), null);
  assert.equal(zoomExpr(parseBrandbook({ cuts: { zoom: { mode: "punch", to: 1.1, everySec: 3 } } })), "1+0.1000*mod(floor(in/90),2)");
  assert.match(zoomExpr(parseBrandbook({ cuts: { zoom: { mode: "push", to: 1.05, everySec: 8 } } }))!, /^1\+0\.0500\*mod\(in,240\)\/240$/);
});

test("music: whole track loops, a chosen part plays once and fades out", () => {
  const m = (x: object) => parseBrandbook({ audio: { music: { trackId: "mine", ...x } } }).audio.music;
  assert.deepEqual(musicInputArgs(m({})), ["-stream_loop", "-1"]);
  assert.deepEqual(musicInputArgs(m({ startSec: 12 })), ["-stream_loop", "-1", "-ss", "12.000"]);
  assert.deepEqual(musicInputArgs(m({ startSec: 12, endSec: 42 })), ["-ss", "12.000", "-t", "30.000"]);
  assert.equal(musicFades(m({ startSec: 12, endSec: 42 }), 60), "afade=t=in:d=0.3,afade=t=out:st=28.500:d=1.500");
  assert.equal(musicFades(m({}), 20), "afade=t=in:d=0.3,afade=t=out:st=18.500:d=1.500");
  assert.throws(() => m({ startSec: 10, endSec: 10.5 }));
});

test("cut times are spaced out, and transitions use them", () => {
  const keep = [{ start: 0, end: 2 }, { start: 3, end: 3.5 }, { start: 4, end: 6 }, { start: 7, end: 9 }];
  assert.deepEqual(cutTimes(keep), [2, 4.5]); // the cut at 2.5 s is too close to the one at 2 s
  const b = parseBrandbook({ cuts: { zoom: { mode: "none" } }, look: { transitions: "zoom" } });
  assert.equal(zoomExpr(b, [2]), "1+0.10*(between(in,60,68)*(69-in)/9)");
  const f = lookFilters(parseBrandbook({ look: { transitions: "flash", color: "warm", autoLight: true } }), [2]);
  assert.equal(f.length, 3);
  assert.match(f[2]!, /enable='between\(t,2\.000,2\.100\)'/);
  assert.deepEqual(lookFilters(parseBrandbook({}), []), []);
});

test("every colour grade is a valid FFmpeg filter", { skip: spawnSync("ffmpeg", ["-version"]).status !== 0 }, () => {
  for (const [name, f] of Object.entries(COLOR_FILTERS)) {
    if (!f) continue;
    const r = spawnSync("ffmpeg", ["-hide_banner", "-f", "lavfi", "-i", "testsrc2=s=64x64:d=0.2", "-vf", f, "-f", "null", "-"]);
    assert.equal(r.status, 0, `${name}: ${r.stderr}`);
  }
});

test("цвет «Тёплый», «Холодный», «Кино» считается без перевода кадра в RGB (иначе сборка вдвое дольше)", () => {
  for (const name of ["warm", "cool", "cinema", "vivid", "bw"] as const) assert.doesNotMatch(COLOR_FILTERS[name]!, /colorbalance|lut3d|curves|normalize/, name);
});

test("background: blur or a solid colour from the brandbook", () => {
  assert.equal(backgroundFilter(parseBrandbook({})), null);
  assert.match(backgroundFilter(parseBrandbook({ look: { background: "blur" } }))!, /^scale=270:480,boxblur/);
  assert.equal(backgroundFilter(parseBrandbook({ look: { background: "color", backgroundColor: "#2B5CFF" } })), "lutrgb=r=43:g=92:b=255");
  assert.throws(() => parseBrandbook({ look: { backgroundColor: "red;drawtext" } }));
});

test("emoji move with the cuts and never overlap", () => {
  const keep = [{ start: 0, end: 2 }, { start: 3, end: 10 }];
  const picks = [{ key: "fire", start: 1 }, { key: "idea", start: 2.5 }, { key: "money", start: 3.4 }, { key: "check", start: 5 }];
  // 2.5 s is inside the removed pause; 3.4 s becomes 2.4 s, too close to the first one; 5 s becomes 4 s.
  assert.deepEqual(emojiTimes(picks, keep, 9).map((e) => [e.key, e.t]), [["fire", 1], ["check", 4]]);
});

test("sound effects: a whoosh just before a cut, a pop on an emoji", () => {
  assert.deepEqual(sfxFilters([]), []);
  const g = sfxFilters([{ t: 2, kind: "whoosh" }, { t: 4, kind: "pop" }]);
  assert.match(g[0]!, /^anoisesrc.*adelay=delays=1800:all=1\[fx0\]$/);
  assert.match(g[1]!, /^sine.*adelay=delays=4000:all=1\[fx1\]$/);
  assert.equal(g[2], "[fx0][fx1]amix=inputs=2:duration=longest:normalize=0[sfx]");
});

test("translation: phrases follow the cuts and sit under the main line", () => {
  const words = [{ w: "a", start: 0, end: 0.5 }, { w: "b.", start: 0.6, end: 1 }, { w: "c", start: 3, end: 3.5 }, { w: "d", start: 3.6, end: 4 }];
  const keep = [{ start: 0, end: 1.1 }, { start: 2.9, end: 4.1 }];
  const lines = phraseTimes(words, [{ i0: 0, i1: 1, text: "один" }, { i0: 2, i1: 3, text: "два" }, { i0: 5, i1: 9, text: "bad" }], keep);
  assert.deepEqual(lines, [{ start: 0, end: 1, text: "один", k: 0 }, { start: 1.2, end: 2.2, text: "два", k: 1 }]);
  const ass = buildAss(words, parseBrandbook({}), { to: "ar", lines: [{ start: 0, end: 1, text: "مرحبا {\\b1}" }] });
  assert.match(ass, /^Style: Tr,Amiri Bold,102,/m);
  assert.match(ass, /Dialogue: 2,0:00:00\.00,0:00:01\.30,Tr,,0,0,0,,مرحبا b1$/m);
});

test("ass: every style lets libass pick the text direction, so Arabic words keep their order when one is highlighted", () => {
  const ass = buildAss([{ w: "هذا", start: 0, end: 0.4 }, { w: "سيغير", start: 0.45, end: 0.9 }], parseBrandbook({}), { to: "ar", lines: [{ start: 0, end: 1, text: "x" }] });
  const styles = ass.split("\n").filter((l) => l.startsWith("Style: "));
  assert.equal(styles.length, 8);
  for (const s of styles) assert.match(s, /,-1$/);
});

test("voice-over: a line that fits plays as is, a long one is sped up and cut at the next line", () => {
  const fits = dubFilter(1.5, 2, 3.25);
  assert.doesNotMatch(fits, /atempo/);
  assert.match(fits, /atrim=0:2\.000,afade=t=out:st=1\.420:d=0\.08,adelay=delays=3250:all=1$/);
  assert.match(dubFilter(2.4, 2, 0), /atempo=1\.200,/);
  assert.match(dubFilter(10, 2, 0), new RegExp(`atempo=${DUB_MAX_TEMPO.toFixed(3)},atrim=0:2\\.000,afade=t=out:st=1\\.920`));
});

test("formats: frame size follows the chosen shape, HDR goes to SDR, loop blends into the first frame", async () => {
  const { frameSize } = await import("@montazher/shared");
  const { toSdr, loopFilters } = await import("../src/pipeline.ts");
  assert.deepEqual(frameSize(parseBrandbook({})), { w: 1080, h: 1920 });
  assert.deepEqual(frameSize(parseBrandbook({ format: "16:9" })), { w: 1920, h: 1080 });
  assert.match(buildAss([], parseBrandbook({ format: "1:1" })), /PlayResY: 1080/);
  assert.equal(toSdr("bt709"), "");
  assert.match(toSdr("arib-std-b67"), /^zscale=tin=arib-std-b67:.*tonemap=tonemap=hable/);
  assert.match(loopFilters("a", "b", 10).join(";"), /xfade=transition=fade:duration=0\.4:offset=9\.600/);
  assert.throws(() => parseBrandbook({ format: "2:1" }));
});

test("voice-over: lines already voiced for this source are taken from the cache, without calling OpenAI", async () => {
  const { synthesizeLines } = await import("../src/tts.ts");
  const { mkdtemp, readFile } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const dir = await mkdtemp(`${tmpdir()}/tts-`);
  const cache = new Map([["مرحبا", Buffer.from("mp3-a")], ["شكرا", Buffer.from("mp3-b")]]);
  const paths = await synthesizeLines(dir, ["مرحبا", " شكرا ", ""], "nova", "", cache);
  assert.equal(paths.length, 3);
  assert.equal(String(await readFile(paths[0]!)), "mp3-a");
  assert.equal(String(await readFile(paths[1]!)), "mp3-b");
  assert.equal(paths[2], undefined);
});

test("motion scenes are placed on the cut video", async () => {
  const { cleanTimeline } = await import("@montazher/shared");
  const { placeScenes, toOutTime } = await import("../src/motion.ts");
  const keep = [{ start: 0, end: 5 }, { start: 8, end: 20 }];
  assert.equal(toOutTime(3, keep), 3);
  assert.equal(toOutTime(6, keep), 5); // inside a removed pause: where the video goes on
  assert.equal(toOutTime(10, keep), 7);
  const t = cleanTimeline({ scenes: [
    { id: "a", template: "kineticTitle", start: 2, end: 4, text: "Раз" },
    { id: "b", template: "listReveal", start: 9, end: 14, items: [{ text: "один", at: 10 }, { text: "два" }] },
    { id: "c", template: "kineticTitle", start: 19.5, end: 22, text: "В конце" }, // past the end of the video
  ] });
  const p = placeScenes(t, keep, 17);
  assert.deepEqual(p.map((s) => [s.scene.id, s.t, s.dur]), [["a", 2, 2], ["b", 6, 5]]);
  assert.deepEqual(p[1]!.itemTimes, [1, -1]);
});

test("music dips only while words are spoken", () => {
  assert.equal(musicDuckVolume([], 30), null);
  const v = musicDuckVolume([{ w: "а", start: 5, end: 5.5 }, { w: "б", start: 5.8, end: 8 }, { w: "в", start: 20, end: 23 }], 30)!;
  assert.match(v, /^volume='1-0\.60\*min\(1,/);
  assert.equal((v.match(/clip\(\(t-/g) ?? []).length, 2, "close words join into one span");
  const many = Array.from({ length: 2000 }, (_, i) => ({ w: "x", start: i * 2, end: i * 2 + 0.3 }));
  assert.ok((musicDuckVolume(many, 4000)!.match(/clip\(\(t-/g) ?? []).length <= 300);
});

test("ass: fonts get their size factor, Arabic words in a Latin font fall back to the Arabic font", () => {
  const b = parseBrandbook({ subtitles: { font: "Manrope Bold", sizePx: 80, uppercase: false, arabicFont: "Cairo ExtraBold", wordsOnScreen: 3 } });
  const ass = buildAss([{ w: "сказал", start: 0, end: 0.4 }, { w: "الله", start: 0.45, end: 0.9 }], b);
  assert.match(ass, /^Style: Sub,Manrope Bold,68,/m);
  // Inside Russian text an Arabic word is drawn 15% larger.
  assert.match(ass, /\{\\fnCairo ExtraBold\\fs101\}الله\{\\r\}/);
  // Old saved name of the Arabic font still works.
  assert.equal(parseBrandbook({ subtitles: { arabicFont: "Amiri" } }).subtitles.arabicFont, "Amiri Bold");
});

test("ass: Arabic signs a font lacks (﵁, Quran words in a tafsir) never show as squares", () => {
  const b = parseBrandbook({ subtitles: { font: "Amiri Quran Regular", sizePx: 60, uppercase: false, wordsOnScreen: 3 } });
  // The ayah layer keeps its own font for ordinary words; a blessing ligature it lacks takes Noto Naskh.
  const ass = buildAss([{ w: "ٱللَّهِ", start: 0, end: 0.4 }, { w: "﵁", start: 0.45, end: 0.9 }], b);
  assert.match(ass, /\{\\fnNoto Naskh Arabic Bold\\fs74\}﵁\{\\r\}/);
  assert.doesNotMatch(ass, /\\fn[^\\}]*\}?ٱللَّهِ/);
  // Tafsir under the ayah: Arabic inside Russian text in bold Noto Naskh (not the thin Amiri), neighbours in one run.
  const tr = buildAss([], parseBrandbook({ subtitles: { uppercase: false } }), { to: "ru", lines: [{ start: 0, end: 1, text: "Ибн Аббас сказал: شُهَدَآءَكُمُ своих, (رضي الله عنهم) ﷺ" }] });
  assert.match(tr, /сказал: \{\\fnNoto Naskh Arabic Bold\\fs\d+\}شُهَدَآءَكُمُ\{\\r[^}]*\} своих, \{\\fnNoto Naskh Arabic Bold\\fs\d+\}\(رضي الله عنهم\) ﷺ\{/);
  // A blocky Arabic font falls back to the blocky Noto Kufi.
  assert.equal(fontForWord("﵁", "Montserrat ExtraBold", "Cairo ExtraBold").id, "Noto Kufi Arabic ExtraBold");
  assert.equal(fontForWord("الله", "Montserrat ExtraBold", "Cairo ExtraBold").id, "Cairo ExtraBold");
});

test("ass: effects of the fine settings become tags, glow is drawn under the text", () => {
  const b = parseBrandbook({ subtitles: { outlinePx: 2, wordsOnScreen: 1, popActiveWord: false, fx: { shadowX: 4, shadowY: 5, slant: 10, rotate: 5, tilt: 20, glow: 6, spacing: 3, scaleX: 90 } } });
  const ass = buildAss([{ w: "раз", start: 0, end: 0.4 }], b);
  assert.match(ass, /^Style: Sub,Montserrat ExtraBold,76,[^,]+,[^,]+,[^,]+,[^,]+,0,0,0,0,90,95\.6,3,0,1,2,0,2,/m); // tilt 20° is drawn as 10.7° with lower letters, see cameraFx
  assert.match(ass, /^Dialogue: 0,[^,]+,[^,]+,Sub,,0,0,0,,\{\\xshad4\\yshad5\\fax-0\.187\\org\(540,\d+\)\\frz-5\\frx10\.7\\bord11\.6\\blur12\\3c&H00000000&\\1a&HFF&/m);
  assert.match(ass, /^Dialogue: 1,[^,]+,[^,]+,Sub,,0,0,0,,\{\\xshad4\\yshad5\\fax-0\.187\\org\(540,\d+\)\\frz-5\\frx10\.7\}\{\\c&H0000E6FF&\}РАЗ/m);
});

test("ass: a plate is a box outline, a soft shadow without outline does not blur the letters", () => {
  const b = parseBrandbook({ subtitles: { outlinePx: 0, sizePx: 60, fx: { box: true, boxColor: "#FFFFFF" }, translation: { font: "Playfair Display Bold", sizePx: 40, outlinePx: 0, fx: { shadowBlur: 3, shadowY: 2 } } } });
  const ass = buildAss([{ w: "раз", start: 0, end: 0.4 }], b, { to: "ru", lines: [{ start: 0, end: 1, text: "один два" }] });
  assert.match(ass, /^Style: Sub,Montserrat ExtraBold,60,[^,]+,[^,]+,&HFF000000,&H00FFFFFF(,[^,]+){8},4,13,0,/m);
  assert.match(ass, /^Style: Tr,Playfair Display Bold,36,/m);
  assert.match(ass, /Tr,,0,0,0,,\{\\xshad0\\yshad2\\bord1\\3a&HFF&\\blur3\}один два$/m);
});

test("ass: translation place and a see-through plate", () => {
  const words = [{ w: "раз", start: 0, end: 0.4 }];
  const tl = { to: "ru", lines: [{ start: 0, end: 1, text: "один" }] };
  const at = (place: string) => buildAss(words, parseBrandbook({ subtitles: { positionY: 0.72, sizePx: 76, translation: { place, sizePx: 40 } } }), tl);
  const mv = (ass: string, st: string) => Number(new RegExp(`^Style: ${st},.*,(\\d+),-1$`, "m").exec(ass)![1]);
  assert.equal(mv(at("below"), "Sub"), 538 + 60);
  assert.equal(mv(at("below"), "Tr"), 538);
  assert.equal(mv(at("above"), "Sub"), 538);
  assert.equal(mv(at("above"), "Tr"), 538 + 99);
  assert.equal(mv(at("top"), "Tr"), Math.round(0.78 * 1920));
  const box = buildAss(words, parseBrandbook({ subtitles: { fx: { box: true, boxColor: "#102030", boxOpacity: 0.5 } } }));
  assert.match(box, /^Style: Sub,[^,]+,\d+,[^,]+,[^,]+,&HFF000000,&H80302010,(?:[^,]+,){8}4,17,0,/m);
});

test("ass: a free translation is a layer of its own (own place across and down the frame, own turning point)", () => {
  const words = [{ w: "раз", start: 0, end: 0.4 }];
  const tl = { to: "ru", lines: [{ start: 0, end: 1, text: "один" }] };
  const b = parseBrandbook({ subtitles: { positionX: 0.5, positionY: 0.72, translation: { place: "free", positionX: 0.3, positionY: 0.25, sizePx: 40, fx: { rotate: 170 } } } });
  const ass = buildAss(words, b, tl);
  // the main line keeps its place and does not move up to make room
  assert.match(ass, /^Style: Sub,.*,2,80,80,538,-1$/m);
  // the translation: centre at 324 px, baseline a quarter down the frame
  assert.match(ass, /^Style: Tr,.*,2,80,512,1440,-1$/m);
  assert.match(ass, /^Dialogue: 2,.*,Tr,.*\\org\(324,460\)\\frz-170/m);
  // the same style in a square frame: the places are parts of the frame
  const sq = buildAss(words, parseBrandbook({ ...b, format: "1:1" }), tl);
  assert.match(sq, /^Style: Tr,.*,2,80,512,810,-1$/m);
});

test("ass: a layer switched off in the style is not drawn and leaves no room for itself", () => {
  const words = [{ w: "раз", start: 0, end: 0.4 }];
  const tl = { to: "ru", lines: [{ start: 0, end: 1, text: "один" }] };
  const count = (ass: string, st: string) => ass.split("\n").filter((l) => l.startsWith("Dialogue:") && l.includes(`,${st},`)).length;
  const mv = (ass: string, st: string) => Number(new RegExp(`^Style: ${st},.*,(\\d+),-1$`, "m").exec(ass)![1]);
  const both = buildAss(words, parseBrandbook({}), tl);
  assert.deepEqual([count(both, "Sub"), count(both, "Tr")], [1, 1]);
  // only the main line: no translation, and the main line stays at its own height
  const onlyMain = buildAss(words, parseBrandbook({ subtitles: { translation: { on: false } } }), tl);
  assert.deepEqual([count(onlyMain, "Sub"), count(onlyMain, "Tr")], [1, 0]);
  assert.equal(mv(onlyMain, "Sub"), 538);
  assert.ok(mv(both, "Sub") > 538);
  // only the translation
  const onlyTr = buildAss(words, parseBrandbook({ subtitles: { mainOn: false, translation: { place: "above" } } }), tl);
  assert.deepEqual([count(onlyTr, "Sub"), count(onlyTr, "Tr")], [0, 1]);
  assert.equal(mv(onlyTr, "Tr"), 538);
});

test("ass: text moved across the frame, height, vertical slant and 3D turn", () => {
  const b = parseBrandbook({ subtitles: { positionX: 0.3, wordsOnScreen: 1, popActiveWord: true, fx: { scaleX: 90, scaleY: 120, skewY: 10, turn: -30 } } });
  const ass = buildAss([{ w: "раз", start: 0, end: 0.4 }], b);
  // centre at 324 px: equal room on both sides of it (324 - 80 = 244), the rest is the right margin; the vertical
  // slant is a turn + slant + stretch (shearFx), and the slanted line is moved back by 8 px (slantShift)
  assert.match(ass, /^Style: Sub,Montserrat ExtraBold,76,(?:[^,]+,){8}82\.7,118\.2,0,0,1,6,3,2,72,520,\d+,-1$/m);
  assert.match(ass, /\\fax0\.252\\org\(324,\d+\)\\frz-10\\fry-16\.7/);
  assert.doesNotMatch(ass, /\\fay/);
  // the active word grows from its own width and height
  assert.match(ass, /\\fscx93\\fscy132/);
  // the middle stays as before
  assert.match(buildAss([{ w: "раз", start: 0, end: 0.4 }], parseBrandbook({})), /^Style: Sub,(?:[^,]+,){18}80,80,/m);
});

test("ass: entrance of a word group plays on its first line only", () => {
  const words = [{ w: "раз", start: 0, end: 0.4 }, { w: "два", start: 0.4, end: 0.8 }];
  const zoom = buildAss(words, parseBrandbook({ subtitles: { anim: "zoom", wordsOnScreen: 2 } }));
  const subs = zoom.split("\n").filter((l) => l.includes(",Sub,"));
  assert.equal(subs.length, 2);
  assert.match(subs[0]!, /\\fscx60\\fscy60\\t\(0,180,\\fscx100\\fscy100\)/);
  // a growing entrance replaces the pop of the first word, and words after the reset keep moving
  assert.doesNotMatch(subs[0]!, /\\fscx112/);
  assert.match(subs[0]!, /\{\\r\\fscx60\\fscy60\\t\(0,180,\\fscx100\\fscy100\)\}/);
  assert.doesNotMatch(subs[1]!, /\\t\(/);
  const fade = buildAss(words, parseBrandbook({ subtitles: { anim: "fade" } }));
  assert.match(fade, /,Sub,,0,0,0,,\{\\fad\(160,0\)\}/);
  assert.doesNotMatch(buildAss(words, parseBrandbook({})), /\\fad|\\t\(/);
});

test("ass: a longer entrance goes on over the next lines of the group, a fade-out takes its end", () => {
  const words = [{ w: "раз", start: 0, end: 0.4 }, { w: "два", start: 0.4, end: 0.8 }];
  const sub = (o: object) => buildAss(words, parseBrandbook({ subtitles: { wordsOnScreen: 2, ...o } })).split("\n").filter((l) => l.includes(",Sub,"));
  // the slider: 600 ms instead of the zoom's own 180; the second line starts 400 ms into it
  const zoom = sub({ anim: "zoom", animMs: 600 });
  assert.match(zoom[0]!, /\\fscx60\\fscy60\\t\(0,600,\\fscx100\\fscy100\)/);
  assert.match(zoom[1]!, /\\fscx60\\fscy60\\t\(-400,200,\\fscx100\\fscy100\)/);
  assert.doesNotMatch(zoom[1]!, /\\fscx112/); // no pop of the active word while the group still grows
  const fade = sub({ anim: "fade", animMs: 600 });
  assert.match(fade[0]!, /\\fad\(600,0\)/);
  assert.match(fade[1]!, /\\fade\(255,0,0,-400,200,90000000,90000000\)/);
  // fade-out: the group ends at 1.05 s, so 300 ms of it start at 0.75 s, on the second line (350 ms after its start)
  const out = sub({ anim: "fade", animOutMs: 300 });
  assert.match(out[0]!, /\\fad\(160,0\)/);
  assert.match(out[1]!, /\\fade\(0,0,255,-400,-400,350,650\)/);
  assert.match(sub({ animOutMs: 300 })[1]!, /\\fade\(0,0,255,/); // works without an entrance too
  // «Кино»: slow, from a little larger and soft
  assert.match(sub({ anim: "cinema" })[0]!, /\\fscx112\\fscy112\\t\(0,700,\\fscx100\\fscy100\)\\blur4\\t\(0,700,\\blur0\)\\fad\(420,0\)/);
  // «Шихаб»: falls from the sky, lands, bounces, lands again
  assert.match(sub({ anim: "shihab" })[0]!, /\\fscx400\\fscy400\\t\(0,198,\\fscx95\\fscy95\)\\t\(198,333,\\fscx105\\fscy105\)\\t\(333,520,\\fscx100\\fscy100\)/);
  // «Вдаль»: from close to the viewer to its place, slowing down; it goes on over the second line (400 ms later)
  const away = sub({ anim: "away" });
  assert.match(away[0]!, /\\fscx190\\fscy190\\t\(0,900,0\.55,\\fscx100\\fscy100\)\\fad\(180,0\)/);
  assert.match(away[1]!, /\\fscx190\\fscy190\\t\(-400,500,0\.55,\\fscx100\\fscy100\)/);
  // out of range is refused
  assert.throws(() => parseBrandbook({ subtitles: { animMs: 5000 } }));
});

test("ass: every layer has its own entrance: main text, translation, title", () => {
  const words = [{ w: "раз", start: 0, end: 0.4 }];
  const tr = { lang: "ar", lines: [{ text: "واحد", start: 0, end: 1 }] } as never;
  const lines = (o: object, kind: string) => buildAss(words, parseBrandbook({ subtitles: o, overlay: { titleCard: { text: "Привет" } } }), tr).split("\n").filter((l) => l.includes(`,${kind},`) && l.startsWith("Dialogue"));
  // a style saved before layers had their own: the translation follows the main text
  assert.match(lines({ anim: "zoom" }, "Tr")[0]!, /\\t\(0,180,/);
  // its own: the main text zooms, the translation only fades, and the other way round
  const own = { anim: "zoom", translation: { anim: "fade", animMs: 400 } };
  assert.match(lines(own, "Sub")[0]!, /\\fscx60/);
  assert.match(lines(own, "Tr")[0]!, /\\fad\(400,0\)/);
  assert.doesNotMatch(lines(own, "Tr")[0]!, /\\t\(/);
  assert.doesNotMatch(lines({ anim: "zoom", translation: { anim: "none" } }, "Tr")[0]!, /\\t\(|\\fad/);
  assert.doesNotMatch(lines({ translation: { anim: "zoom" } }, "Sub")[0]!, /\\t\(/);
  // the title: the usual soft fade, or its own entrance and fade-out
  assert.match(lines({}, "Title")[0]!, /\{\\fad\(150,200\)/);
  const ti = lines({ title: { anim: "cinema", animOutMs: 500 } }, "Title")[0]!;
  assert.doesNotMatch(ti, /\\fad\(150,200\)/);
  assert.match(ti, /\\fscx\d+\\fscy\d+\\t\(0,700,.*\\fade\(255,0,255,0,420,1500,2000\)/);
  assert.doesNotMatch(lines({ title: { anim: "none" } }, "Title")[0]!, /\\fad|\\t\(/);
  // the simple shadow is each layer's own too (the Shadow column of the style line)
  const shadowOf = (o: object, name: string) => buildAss(words, parseBrandbook({ subtitles: o }), tr).split("\n").find((l) => l.startsWith(`Style: ${name},`))!.split(",")[17];
  assert.equal(shadowOf({ shadow: true }, "Tr"), "3");
  assert.equal(shadowOf({ shadow: true, translation: { shadow: false } }, "Tr"), "0");
  assert.equal(shadowOf({ shadow: false, translation: { shadow: true } }, "Sub"), "0");
  assert.equal(shadowOf({ shadow: false, title: { shadow: true } }, "Title"), "3");
});

test("ass: название над роликом — маленькое вверху, заголовок — во весь ролик стилем заголовка", () => {
  const ass = buildAss([{ w: "قُلْ", start: 0, end: 1 }], parseBrandbook({}), undefined, { labels: [{ text: "Аль-Ихлас · 1", start: 0, end: 9 }, { text: "Аль-Ихлас 1–4", start: 0, end: 9, big: true }] });
  assert.match(ass, /Dialogue: 10,0:00:00\.00,0:00:09\.00,Label,.*Аль-Ихлас · 1/);
  assert.match(ass, /Dialogue: 6,0:00:00\.00,0:00:09\.00,Title,.*Аль-Ихлас/i);
});

test("ass: подпись «сура | аят» своим шрифтом над текстом или под ним, имя чтеца своим слоем (образцы Pinterest)", () => {
  const words = [{ w: "قُلْ", start: 0, end: 1 }];
  const tr = { to: "ru", lines: [{ start: 0, end: 1, text: "Скажи" }] };
  const labels = [{ text: "112 | 1", start: 0, end: 1 }, { text: "مشاري العفاسي", start: 0, end: 1, kind: "reciter" as const }];
  const top = buildAss(words, parseBrandbook({}), tr, { fit: true, labels });
  assert.match(top, /Label,,0,0,96,,\{\\an8/);
  const above = buildAss(words, parseBrandbook({ subtitles: { label: { place: "above", font: "Forum", spacing: 10 } } }), tr, { fit: true, labels });
  assert.match(above, /Style: Label,Forum,/);
  assert.match(above, /Label,,0,0,\d+,,\{\\an2/);
  const below = buildAss(words, parseBrandbook({ subtitles: { label: { place: "below" } } }), tr, { fit: true, labels });
  const mv = (a: string) => Number(/Label,,0,0,(\d+),/.exec(a)![1]);
  // under the translation: lower in the frame than the label over the ayah
  assert.ok(mv(below) > 1920 - mv(above), `${mv(below)} vs ${1920 - mv(above)}`);
  assert.match(top, /Style: Reciter,Aref Ruqaa Bold,/);
  assert.match(top, /Dialogue: 9,.*Reciter,.*مشاري/);
});

test("ass: 3D is drawn as the editor shows it (a smaller angle and narrower letters for libass's closer camera)", () => {
  const fx = parseBrandbook({ subtitles: { fx: { turn: 40 } } }).subtitles.fx;
  const c = cameraFx(fx);
  // tan(turn') = 312.5/600 · tan(40°); width = hypot(cos 40°, 312.5/600 · sin 40°)
  assert.ok(Math.abs(c.turn - 23.6) < 0.1, String(c.turn));
  assert.ok(Math.abs(c.scaleX - 83.6) < 0.2, String(c.scaleX));
  assert.equal(c.scaleY, 100);
  assert.equal(cameraFx({ ...fx, turn: 0 }).scaleX, 100);
  const ass = buildAss([{ w: "раз", start: 0, end: 1 }], parseBrandbook({ subtitles: { fx: { turn: 40 } } }));
  assert.match(ass, /\\fry23\.6/);
});

test("ass: a whole ayah and the translation at its own place stand exactly where the user put them (Mi 2026-12-26)", () => {
  const words = [{ w: "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ", start: 0, end: 4 }];
  const tr = { to: "ru", lines: [{ text: "Во имя Аллаха, Милостивого, Милосердного!", start: 0, end: 4 }] };
  // The place of a line is on its event: every moment is laid out on its own text. Bottoms, px from the top of the frame.
  const low = (ass: string, name: string) => 1350 - Number(ass.split("\n").find((l) => l.startsWith("Dialogue:") && l.includes(`,${name},,`))!.split(",")[7]);
  const size = (ass: string, name: string) => Number(ass.split("\n").find((l) => l.startsWith(`Style: ${name},`))!.split(",")[2]);
  const at = (y: number) => Math.round(y * 1350);
  const sub = (o: object) => parseBrandbook({ format: "4:5", subtitles: { wordsOnScreen: 1, positionY: 0.3, positionX: 0.4, translation: { place: "free", positionX: 0.6, ...o } } });
  const apart = buildAss(words, sub({ positionY: 0.82 }), tr, { fit: true });
  assert.equal(low(apart, "Sub"), at(0.3));
  assert.equal(low(apart, "Tr"), at(0.82));
  // Its own middle across the frame is kept too.
  assert.match(apart.split("\n").find((l) => l.startsWith("Style: Tr,"))!, /,296,80,\d+,-1$/);
  // An older style with the two almost at one height: the ayah stays, the translation steps under it, in its own room.
  const close = buildAss(words, sub({ positionY: 0.32 }), tr, { fit: true });
  assert.equal(low(close, "Sub"), at(0.3));
  assert.ok(low(close, "Tr") - size(close, "Tr") >= at(0.3), "перевод под аятом");
  assert.match(close.split("\n").find((l) => l.startsWith("Style: Tr,"))!, /,296,80,\d+,-1$/);
  // Put close by hand (`near`): it stays that close, nothing jumps to the other side.
  const near = buildAss(words, sub({ positionY: 0.4, near: 0.002 }), tr, { fit: true });
  assert.equal(low(near, "Sub"), at(0.3)); assert.equal(low(near, "Tr"), at(0.4));
  // Held by the magnet (`pair`): it follows the ayah wherever that goes, under it or over it, whatever its own height says.
  for (const pair of ["below", "above"]) {
    const y = (positionY: number) => { const a = buildAss(words, parseBrandbook({ format: "4:5", subtitles: { wordsOnScreen: 1, positionY, translation: { place: "free", positionY: 0.9, pair } } }), tr, { fit: true }); return [low(a, "Sub"), low(a, "Tr")]; };
    const [a1, t1] = y(0.4), [a2, t2] = y(0.6);
    assert.equal(a2! - a1!, at(0.6) - at(0.4));
    assert.ok(Math.abs(t2! - t1! - (a2! - a1!)) <= 1, `${pair}: едет за аятом`);
    assert.equal(t1! > a1!, pair === "below");
  }
});

test("ass: a longer ayah pushes a translation put close to it, a shorter one leaves it where it was put", () => {
  const long = "إِنَّ جَهَنَّمَ كَانَتْ مِرْصَادًا لِّلطَّٰغِينَ مَـَٔابًا لَّٰبِثِينَ فِيهَآ أَحْقَابًا لَّا يَذُوقُونَ فِيهَا بَرْدًا وَلَا شَرَابًا إِلَّا حَمِيمًا وَغَسَّاقًا";
  const words = [{ w: "ٱللَّهُ ٱلصَّمَدُ", start: 0, end: 4 }, { w: long, start: 4, end: 9 }];
  const tr = { to: "ru", lines: [{ text: "Аллах Самодостаточный", start: 0, end: 4 }, { text: "Воистину, Геенна является засадой", start: 4, end: 9 }] };
  const book = parseBrandbook({ subtitles: { wordsOnScreen: 1, positionY: 0.5, sizePx: 90, translation: { place: "free", positionY: 0.42, sizePx: 40, near: 0.01 } } });
  const ys = (name: string) => buildAss(words, book, tr, { fit: true }).split("\n").filter((l) => l.startsWith("Dialogue:") && l.includes(`,${name},,`)).map((l) => 1920 - Number(l.split(",")[7]));
  const ar = ys("Sub"), t = ys("Tr");
  assert.deepEqual([ar[0], ar.at(-1)], [960, 960], "аят стоит");
  assert.equal(t[0], Math.round(0.42 * 1920), "у короткого аята перевод там, где поставили");
  assert.ok(t.at(-1)! < t[0]! - 60, `длинный аят отодвинул перевод вверх: ${t}`);
});

test("ass: the title can take the second layer's look (Quran reel from a non-Arabic style)", () => {
  const b = (headLook: string) => parseBrandbook({ overlay: { titleCard: { text: "Заголовок" } }, subtitles: { headLook, font: "Amiri Bold", color: "#FFD700", translation: { font: "Montserrat ExtraBold", color: "#00FF00", sizePx: 60 } } });
  const line = (ass: string) => ass.split("\n").find((l) => l.startsWith("Style: Title,"))!;
  assert.match(line(buildAss([], b("main"))), /^Style: Title,Amiri Bold,/);
  assert.match(line(buildAss([], b("translation"))), /^Style: Title,Montserrat ExtraBold,\d+,&H0000FF00,/);
});

test("ass: the title is a layer of its own: place, look, on/off; left alone it follows the main line", () => {
  const style = (ass: string) => ass.split("\n").find((l) => l.startsWith("Style: Title,"))!;
  const heading = { labels: [{ text: "Заголовок", start: 0, end: 5, big: true }] };
  // Left alone: the main line's font and colour, 90% of its size, baseline at 0.18 of the frame, in the middle.
  const auto = buildAss([], parseBrandbook({ subtitles: { font: "Amiri Bold", color: "#FFD700", sizePx: 80, uppercase: false, fx: { rotate: 10 } } }), undefined, heading);
  assert.match(style(auto), /^Style: Title,Amiri Bold,\d+,&H0000D7FF,.*,2,80,80,1574,-1$/);
  assert.doesNotMatch(auto.split("\n").find((l) => l.includes(",Title,,"))!, /\\frz/);
  // Its own look and place.
  const own = buildAss([], parseBrandbook({ format: "4:5", overlay: { titleCard: { text: "в начале" } }, subtitles: { title: { font: "Bebas Neue Regular", sizePx: 70, color: "#00FF00", uppercase: true, positionX: 0.35, positionY: 0.25, fx: { rotate: -8 } } } }), undefined, heading);
  assert.match(style(own), /^Style: Title,Bebas Neue Regular,\d+,&H0000FF00,.*,2,80,404,1013,-1$/);
  const lines = own.split("\n").filter((l) => l.includes(",Title,,"));
  assert.equal(lines.length, 2, "the short title at the start and the heading over the whole reel");
  assert.match(lines[0]!, /\\org\(378,\d+\)\\frz8\}.*В НАЧАЛЕ/);
  assert.match(lines[1]!, /ЗАГОЛОВОК/);
  // Switched off in the style: no title at all.
  const off = buildAss([], parseBrandbook({ overlay: { titleCard: { text: "в начале" } }, subtitles: { title: { on: false } } }), undefined, heading);
  assert.equal(off.split("\n").filter((l) => l.includes(",Title,,")).length, 0);
});

test("ass: «Тема» in the title's look: under the title, or in its place alone; it changes with the ayahs", () => {
  const style = (ass: string) => ass.split("\n").find((l) => l.startsWith("Style: Topic,"))!;
  const events = (ass: string) => ass.split("\n").filter((l) => l.includes(",Topic,,"));
  const b = parseBrandbook({ subtitles: { font: "Montserrat ExtraBold", sizePx: 80, uppercase: false, title: { sizePx: 100 } } });
  const topics = [{ text: "Лицемеры", start: 0, end: 6, kind: "topic" as const }, { text: "Сотворение Адама", start: 6, end: 12, kind: "topic" as const }];
  // With the title: 0.6 of its size, top edge 0.2 of its height under the title's line.
  const both = buildAss([], b, undefined, { labels: [{ text: "Аль-Бакара 8–30", start: 0, end: 12, big: true }, ...topics] });
  const fsTitle = Number(both.split("\n").find((l) => l.startsWith("Style: Title,"))!.split(",")[2]);
  const [, , fs, , , , , , , , , , , , , , , , align, , , mv] = style(both).split(",");
  assert.equal(Number(fs), Math.round(fsTitle * 0.6), "0.6 размера заголовка");
  assert.equal(align, "8", "сверху вниз от строки заголовка");
  assert.equal(Number(mv), 1920 - 1574 + Math.round(60 * 0.2));
  const ev = events(both);
  assert.equal(ev.length, 2);
  assert.match(ev[0]!, /^Dialogue: 11,0:00:00\.00,0:00:06\.00,Topic,.*\\fad\(150,90\).*Лицемеры/, "первая приходит с роликом, гаснет перед сменой");
  assert.match(ev[1]!, /0:00:06\.00,0:00:12\.00,Topic,.*\\fad\(210,0\).*Сотворение Адама/, "новая проявляется, последняя держится до конца");
  // Alone: the title's place and size.
  const alone = buildAss([], b, undefined, { labels: topics });
  const sTitle = both.split("\n").find((l) => l.startsWith("Style: Title,"))!.split(",");
  const sTopic = style(alone).split(",");
  assert.deepEqual([sTopic[2], sTopic[18], sTopic[21]], [sTitle[2], sTitle[18], sTitle[21]], "на месте заголовка его размером");
  // The title layer off in the style: the theme still shows, in the title's place.
  const off = buildAss([], parseBrandbook({ subtitles: { title: { on: false } } }), undefined, { labels: [{ text: "Заголовок", start: 0, end: 5, big: true }, ...topics] });
  assert.equal(events(off).length, 2);
  assert.equal(style(off).split(",")[18], "2");
});

test("logo: its corner, or the place set by hand in the style editor", () => {
  const logo = (o: object) => parseBrandbook({ overlay: { logo: { enabled: true, ...o } } }).overlay.logo;
  assert.equal(logoPos(logo({ corner: "bottomLeft" })), "x=48:y=H-h-160");
  assert.equal(logoPos(logo({ x: 0.5, y: 0.25 })), "x='max(0,min(W-w,W*0.5000-w/2))':y='max(0,min(H-h,H*0.2500-h/2))'");
  // one of the two alone is not a place
  assert.equal(logoPos(logo({ x: 0.5 })), "x=W-w-48:y=120");
  // a shadow needs room around the logo: the picture is wider, the logo itself stays where it was
  assert.equal(logoWidth(logo({ widthPx: 200 })), 200);
  assert.equal(logoWidth(logo({ widthPx: 200, shadow: true })), 248);
  assert.equal(logoPos(logo({ widthPx: 200, shadow: true, corner: "bottomRight" })), "x=W-w-24:y=H-h-136");
  assert.equal(logoPos(logo({ widthPx: 400, shadow: true, corner: "topLeft" })), "x=0:y=72");
});

test("ass: side margins and alignment of each layer (lineW, align)", () => {
  const words = [{ w: "раз", start: 0, end: 0.4 }];
  // the room is 40% of 1080 = 432 px around 0.6 (648): margins 432 and 216; the lines stand at its left side
  const ass = buildAss(words, parseBrandbook({ subtitles: { positionX: 0.6, lineW: 0.4, align: "left", translation: { place: "free", positionX: 0.5, lineW: 1, align: "right" }, title: { lineW: 0.5 } } }),
    { to: "en", lines: [{ start: 0, end: 1, text: "one" }] });
  assert.match(ass, /^Style: Sub,.*,1,432,216,\d+,-1$/m);
  assert.match(ass, /^Style: Tr,.*,3,0,0,\d+,-1$/m);
  assert.match(ass, /^Style: Title,.*,2,270,270,\d+,-1$/m);
  // near a side of the frame the room cannot go out of it: it gets narrower around the same middle
  assert.match(buildAss(words, parseBrandbook({ subtitles: { positionX: 0.2, lineW: 0.8 } })), /^Style: Sub,.*,2,0,648,\d+,-1$/m);
  // styles saved before keep the old rule: 80 px from the nearer side
  assert.match(buildAss(words, parseBrandbook({})), /^Style: Sub,.*,2,80,80,\d+,-1$/m);
  assert.throws(() => parseBrandbook({ subtitles: { lineW: 0.05 } }));
});

test("ass: no letter spacing inside Arabic words, as in the editor, so a spaced ayah keeps its one line", () => {
  const b = parseBrandbook({ subtitles: { font: "Amiri Quran Regular", arabicFont: "Amiri Quran Regular", mainLang: "ar", fx: { spacing: 8 } } });
  const ass = buildAss([{ w: "بِسْمِ", start: 0, end: 0.4 }, { w: "ٱللَّهِ", start: 0.45, end: 0.9 }], b, { to: "ru", lines: [{ start: 0, end: 1, text: "Во имя Аллаха" }] });
  const sub = ass.split("\n").filter((l) => /,Sub,/.test(l));
  assert.ok(sub.length > 0);
  for (const l of sub) assert.match(l, /\\fsp0/);
  // Cyrillic keeps its spacing: no \fsp0 on the translation line
  assert.doesNotMatch(ass.split("\n").find((l) => /,Tr,/.test(l))!, /\\fsp0/);
});

test("vertical slant: drawn as a turn, a slant and a stretch (no \\fay that breaks Arabic words), same picture", () => {
  const fx = parseBrandbook({ subtitles: { fx: { slant: -12, skewY: 9, rotate: 4, scaleX: 100, scaleY: 140 } } }).subtitles.fx;
  const o = shearFx(fx);
  assert.equal(o.skewY, 0);
  // the 2×2 picture of the line: R(rotate) · [[1, fax], [fay, 1]] · scale must stay the same
  const rad = (d: number) => (d * Math.PI) / 180;
  const pic = (f: typeof fx) => {
    const a = -Math.tan(rad(f.slant)), k = Math.tan(rad(f.skewY)), c = Math.cos(rad(f.rotate)), s = Math.sin(rad(f.rotate));
    const sh = [[f.scaleX, a * f.scaleY], [k * f.scaleX, f.scaleY]];
    return [[c * sh[0]![0]! - s * sh[1]![0]!, c * sh[0]![1]! - s * sh[1]![1]!], [s * sh[0]![0]! + c * sh[1]![0]!, s * sh[0]![1]! + c * sh[1]![1]!]];
  };
  const p0 = pic(fx), p1 = pic(o);
  for (const i of [0, 1]) for (const j of [0, 1]) assert.ok(Math.abs(p0[i]![j]! - p1[i]![j]!) < 0.2, `${i}${j}: ${p0[i]![j]} vs ${p1[i]![j]}`);
  const b = parseBrandbook({ subtitles: { fx: { skewY: 10 } } });
  const ass = buildAss([{ w: "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ", start: 0, end: 2 }], b);
  assert.doesNotMatch(ass, /\\fay/);
  assert.match(ass, /\\frz-10/);
});

test("slanted line is moved back to the middle (libass slants around the top of the line box)", () => {
  assert.equal(slantShift({ font: "Manrope Bold", sizePx: 100, fx: { ...parseBrandbook({}).subtitles.fx, slant: 0 } }), 0);
  const fx = { ...parseBrandbook({}).subtitles.fx, slant: 20 };
  const one = slantShift({ font: "Manrope Bold", sizePx: 100, fx });
  assert.ok(one > 0, "a right lean moves the line right to make up for libass moving it left");
  assert.ok(slantShift({ font: "Manrope Bold", sizePx: 100, fx }, 3) > one * 2);
});

test("slant with stretched letters: libass slants before it stretches, so \\fax carries scaleY / scaleX (Mi 2026-12-12)", () => {
  const b = parseBrandbook({ subtitles: { fx: { slant: 10, scaleX: 125, scaleY: 150 } } });
  const ass = buildAss([{ w: "тест", start: 0, end: 1 }], b);
  // tan(10°) = 0.176 on screen → 0.176 · 150 / 125 = 0.212 before the stretch
  assert.match(ass, /\\fax-0\.212/);
});

test("Quran looks: cinema bars, a line between the ayah and the translation, a card, the mushaf's number sign", async () => {
  const { patchBrandbook, QURAN_PIN_LOOKS } = await import("@montazher/shared");
  const words = [{ w: "فَإِنَّ مَعَ ٱلْعُسْرِ يُسْرًا ۝٥", start: 0.1, end: 3.5 }];
  const tr = { to: "ru", lines: [{ text: "Воистину, за каждой тягостью наступает облегчение.", start: 0.1, end: 3.5 }] };
  const look = (id: string) => patchBrandbook(parseBrandbook({}), { subtitles: { ...QURAN_PIN_LOOKS.find((l) => l.id === id)!.style, wordsOnScreen: 1 } as never });
  // Mi's seven looks (2026-12-13), in his order.
  assert.deepEqual(QURAN_PIN_LOOKS.map((l) => l.id), ["night", "notebook", "letterbox", "diamond", "air", "glass", "band", "chapter", "mono", "caption", "window", "kino", "subs", "topbar"]);
  const bars = buildAss(words, look("letterbox"), tr, { fit: true });
  assert.match(bars, /Style: Deco,/);
  assert.match(bars, /Dialogue: 0,0:00:00\.00,[^,]+,Deco,.*\\p1\}m 0 0 l 1080 0 1080 230 0 230 m 0 1690/);
  const line = buildAss(words, look("diamond"), tr, { fit: true });
  const ys = [...line.matchAll(/Dialogue: 3,[^\n]*Deco,[^\n]*\\p1\}m \d+ (\d+)/g)].map((m) => Number(m[1]));
  assert.ok(ys.length >= 5, "four pieces of the line and the diamond");
  // The block stands in the middle of the frame (Mi 2026-12-13): each line carries its own MarginV.
  const mainBottom = 1920 - Number(/Sub,,0,0,(\d+),/.exec(line)![1]);
  const trBottom = 1920 - Number(/Tr,,0,0,(\d+),/.exec(line)![1]);
  assert.ok(ys[0]! > mainBottom - 60 && ys[0]! < trBottom, `line ${ys[0]} between ${mainBottom} and ${trBottom}`);
  const card = buildAss(words, look("glass"), tr, { fit: true });
  assert.match(card, /Dialogue: 0,[^\n]*Deco,[^\n]*\\bord2[^\n]*\\p1\}m \d+ \d+ l \d+ \d+ b /);
  // The mushaf's ornament: the digits alone in KFGQPC HAFS when the ayah font is another one; our ring when asked.
  const amiri = patchBrandbook(parseBrandbook({}), { subtitles: { font: "Amiri Quran Regular", arabicFont: "Amiri Quran Regular", wordsOnScreen: 1 } });
  assert.match(buildAss(words, patchBrandbook(amiri, { subtitles: { numMark: "mushaf" } })), /\\fnKFGQPC Uthmanic Script HAFS[^}]*\}٥/);
  assert.match(buildAss(words, patchBrandbook(amiri, { subtitles: { numMark: "ring" } })), /\\fnFirdaws Ayah Number Bold[^}]*\}۝٥/);
  // The reciter's name in Russian capitals with spaced letters («Кинотитры»).
  const rec = buildAss(words, look("letterbox"), tr, { fit: true, labels: [{ text: "Мишари Рашид аль-Афаси", start: 0, end: 3.5, kind: "reciter" }] });
  assert.match(rec, /Reciter,,0,0,0,,.*МИШАРИ РАШИД АЛЬ-АФАСИ/);
});

test("Quran looks with a window between black bars (Mi 2026-12-21): bars of their own in 9:16 only, edge, shade, the block in the window", async () => {
  const { patchBrandbook, QURAN_PIN_LOOKS } = await import("@montazher/shared");
  const words = [{ w: "فَإِنَّ مَعَ ٱلْعُسْرِ يُسْرًا ۝٥", start: 0.1, end: 3.5 }];
  const tr = { to: "ru", lines: [{ text: "Воистину, за каждой тягостью наступает облегчение.", start: 0.1, end: 3.5 }] };
  const look = (id: string, format = "9:16") => patchBrandbook(parseBrandbook({ format }), { subtitles: { ...QURAN_PIN_LOOKS.find((l) => l.id === id)!.style, wordsOnScreen: 1 } as never });
  const decos = (ass: string) => ass.split("\n").filter((l) => /^Dialogue: 0,[^\n]*,Deco,/.test(l));
  // «Окно Shorts»: 220 px on top and 350 at the bottom of 1920, one shape for both bars.
  const win = buildAss(words, look("window"), tr, { fit: true });
  assert.match(win, /\\p1\}m 0 0 l 1080 0 1080 220 0 220 m 0 1570 l 1080 1570 1080 1920 0 1920\{/);
  // The block stands in the window's middle (895 px): the ayah's top and the translation's bottom around it.
  const subMv = Number(/Sub,,0,0,(\d+),/.exec(win)![1]), trMv = Number(/Tr,,0,0,(\d+),/.exec(win)![1]);
  const mid = (1920 - subMv - Number(/Style: Sub,[^,]+,(\d+),/.exec(win)![1]) * 1.65 + (1920 - trMv)) / 2;
  assert.ok(Math.abs(mid - 895) < 40, `block middle ${mid}`);
  // In 4:5 and 1:1 the look has no bars: the whole frame is the picture.
  for (const f of ["4:5", "1:1"]) assert.equal(decos(buildAss(words, look("window", f), tr, { fit: true })).length, 0, f);
  // «Кино 4:5»: the gold thread at both edges, cut around a QR plate on the top edge.
  const kino = buildAss(words, look("kino"), tr, { fit: true, qr: { w: 396 } });
  const gold = decos(kino).filter((l) => l.includes("\\c&H006AC3E8&"));
  assert.ok(gold.length >= 10, "thread pieces");
  const topRuns = gold.map((l) => /\}m (\d+) (\d+) l (\d+)/.exec(l)!).filter((m) => Math.abs(Number(m[2]) - 284) <= 2);
  assert.ok(topRuns.every((m) => Number(m[3]) <= 540 - 198 - 23 || Number(m[1]) >= 540 + 198 + 23), "no thread under the QR code");
  // Moved across by hand (its middle at 300 px) and shown in the first seconds only: the thread breaks around the code
  // while it shows, and is whole again after it leaves.
  const moved = buildAss(words, look("kino"), tr, { fit: true, qr: { w: 396, x: 300, from: 0.3, to: 2 } });
  const runs = decos(moved).filter((l) => l.includes("\\c&H006AC3E8&")).map((l) => ({ t: /^Dialogue: 0,([^,]+),([^,]+),/.exec(l)!, m: /\}m (\d+) (\d+) l (\d+)/.exec(l)! }))
    .filter((r) => Math.abs(Number(r.m[2]) - 284) <= 2);
  const during = runs.filter((r) => r.t[1] === "0:00:00.30");
  assert.ok(during.length > 0 && during.every((r) => Number(r.m[3]) <= 300 - 198 - 23 || Number(r.m[1]) >= 300 + 198 + 23), "cut around the moved code");
  assert.ok(runs.some((r) => r.t[1] === "0:00:02.00" && Number(r.m[1]) < 300 && Number(r.m[3]) > 300), "whole thread after the code leaves");
  // Where the code stands: in the middle of the window's top edge, or moved, never closer than 4.5 % to the sides.
  const { qrSpot, qrLayoutFor } = await import("../src/pipeline.ts");
  const wb = look("window");
  assert.equal(qrLayoutFor(wb, 1080, 1920), "row");
  assert.equal(qrLayoutFor(look("window", "4:5"), 1080, 1350), "row");
  assert.equal(qrLayoutFor(look("night"), 1080, 1920), "row");
  assert.deepEqual(qrSpot(wb, 1080, 1920, 440, 218), { x: 320, y: 112 });
  assert.deepEqual(qrSpot(wb, 1080, 1920, 440, 218, undefined, 0), { x: 50, y: 112 });
  assert.deepEqual(qrSpot(wb, 1080, 1920, 440, 218, undefined, 1), { x: 592, y: 112 });
  // «Настройки → QR-код» (Mi 2026-12-21): a side and the top or the bottom; a window keeps its edge, only the side moves.
  assert.deepEqual(qrSpot(look("night"), 1080, 1920, 446, 218, undefined, undefined, "bl"), { x: 50, y: 1434 });
  assert.deepEqual(qrSpot(look("night"), 1080, 1920, 446, 218, undefined, undefined, "tr"), { x: 586, y: 144 });
  assert.deepEqual(qrSpot(look("night"), 1080, 1920, 446, 218, undefined, 0.5, "bc"), { x: 318, y: 1434 });
  assert.deepEqual(qrSpot(wb, 1080, 1920, 440, 218, undefined, undefined, "bl"), { x: 50, y: 112 });
  // Moved by hand to any place (Mi 2026-12-24: «перетаскивать пальцем… в любое место»): `y` is its middle down the frame.
  // It leaves the window's edge and the corner, at even pixels, never closer than 4.5 % of the width to the top and bottom.
  assert.deepEqual(qrSpot(wb, 1080, 1920, 440, 218, undefined, 0.5, "auto", 0.5), { x: 320, y: 852 });
  assert.deepEqual(qrSpot(look("night"), 1080, 1920, 446, 218, undefined, 0, "bl", 0), { x: 50, y: 50 });
  assert.deepEqual(qrSpot(look("night"), 1080, 1920, 446, 218, undefined, 1, "auto", 1), { x: 586, y: 1654 });
  // Off the window's edge the gold thread is whole, and the code is a unit the captions keep away from.
  const freeQr = buildAss(words, look("kino"), tr, { fit: true, qr: { w: 396, h: 218, x: 300, y: 852, free: true } });
  const freeRuns = decos(freeQr).filter((l) => l.includes("\\c&H006AC3E8&")).map((l) => /\}m (\d+) (\d+) l (\d+)/.exec(l)!).filter((m) => Math.abs(Number(m[2]) - 284) <= 2);
  assert.ok(freeRuns.some((m) => Number(m[1]) < 300 && Number(m[3]) > 300), "whole thread: the code is not on the edge");
  assert.equal(qrLayoutFor(wb, 1080, 1920, { look: "code", layout: "row" }), "column");
  assert.equal(qrLayoutFor(wb, 1080, 1920, { look: "info", layout: "column" }), "column");
  assert.deepEqual(qrSpot(look("night"), 1080, 1920, 218, 400), { x: 50, y: 144 });
  // «Полоса сверху»: the bar on top only, a soft edge into the picture and the shade at the bottom.
  const top = buildAss(words, look("topbar"), tr, { fit: true });
  assert.match(top, /\\p1\}m 0 0 l 1080 0 1080 260 0 260\{/);
  assert.ok(decos(top).length > 100, "soft edge and shade strips");
  // «Квадрат и титры»: the translation is a layer of its own on the black under the window.
  const subs = buildAss(words, look("subs"), tr, { fit: true });
  assert.ok(1920 - Number(/Tr,,0,0,(\d+),/.exec(subs)![1]) > 1340, "translation under the window");
});

test("Quran looks with the theme (Mi 2026-12-17): the theme in the look's title layer, clear of the ayah block", async () => {
  const { patchBrandbook, QURAN_PIN_LOOKS, fontInfo } = await import("@montazher/shared");
  const words = [{ w: "يَٰٓأَيُّهَا ٱلَّذِينَ ءَامَنُوا۟ ٱسْتَعِينُوا۟ بِٱلصَّبْرِ وَٱلصَّلَوٰةِ", start: 0.1, end: 3.5 }];
  const tr = { to: "ru", lines: [{ text: "О те, которые уверовали! Обратитесь за помощью к терпению и намазу.", start: 0.1, end: 3.5 }] };
  const withTopic = QURAN_PIN_LOOKS.filter((l) => l.page.topic);
  assert.deepEqual(withTopic.map((l) => l.id), ["chapter", "mono", "caption"]);
  for (const l of withTopic) {
    const b = patchBrandbook(parseBrandbook({}), { subtitles: { ...l.style, wordsOnScreen: 1, ...(l.page.numMark ? { numMark: l.page.numMark } : {}) } as never });
    const ass = buildAss(words, b, tr, { fit: true, labels: [{ text: "Терпение и намаз в испытаниях", start: 0, end: 3.5, kind: "topic" }] });
    const st = new RegExp(`Style: Topic,${fontInfo(l.style.title.font).id},(\\d+),`).exec(ass);
    assert.ok(st, `${l.id}: the theme is drawn in the look's own title font`);
    assert.equal(Number(st![1]), Math.round(l.style.title.sizePx * fontInfo(l.style.title.font).k), `${l.id}: at the title's size`);
    assert.match(ass, /Dialogue: 1[12],[^\n]*Topic,/, `${l.id}: the theme line`);
    assert.ok(fontInfo(l.style.title.font).scripts.includes("cyr"), `${l.id}: Russian letters for the theme`);
    // The theme stands above the block (from 0.62 of the frame's height down to 0.38 is the ayah room of a long ayah)
    // or under it at the bottom («Подпись внизу»: two lines of a long theme still end under the gold line at 0.835).
    const y = l.style.title.positionY;
    assert.ok(y <= 0.27 || y >= 0.85, `${l.id}: theme at ${y}`);
  }
});

test("Quran looks: «Тема» never runs into the surah label at the top, in 9:16 and in a lower frame (Mi 2026-12-17)", async () => {
  const { patchBrandbook, QURAN_PIN_LOOKS, fontInfo, LABEL_HEAD_GAP_EM } = await import("@montazher/shared");
  const words = [{ w: "وَمِنَ ٱلنَّاسِ مَن يَعْبُدُ ٱللَّهَ عَلَىٰ حَرْفٍ", start: 0.1, end: 3.5 }];
  const tr = { to: "ru", lines: [{ text: "Среди людей есть и такой, который поклоняется Аллаху, находясь на грани между верой и неверием.", start: 0.1, end: 3.5 }] };
  const topic = { text: "Поклоняющийся на грани", start: 0, end: 3.5, kind: "topic" as const };
  const label = { text: "Аль-Хадж | 11", start: 0, end: 3.5 };
  const field = (ass: string, name: string) => ass.split("\n").find((l) => l.startsWith(`Style: ${name},`))!.split(",");
  // Each look has a theme font of its own, with Russian letters, named in its «i» sheet.
  const fonts = QURAN_PIN_LOOKS.map((l) => l.style.title.font);
  assert.equal(new Set(fonts).size, fonts.length, `свой шрифт темы у каждого вида: ${fonts.join(", ")}`);
  for (const l of QURAN_PIN_LOOKS) {
    const f = fontInfo(l.style.title.font);
    assert.equal(f.id, l.style.title.font, `${l.id}: шрифт из каталога`);
    assert.ok(f.scripts.includes("cyr"), `${l.id}: русские буквы`);
    assert.ok(l.fonts.some((x) => x.name === f.label && (x.layer === "title" || /тема/i.test(x.use))), `${l.id}: шрифт темы в окошке «i»`);
    if (!l.style.title.uppercase) assert.ok((l.style.title.fx?.spacing ?? 0) <= 1, `${l.id}: строчные без разрядки`);
  }
  for (const format of ["9:16", "4:5", "1:1"] as const) {
    for (const l of QURAN_PIN_LOOKS.filter((x) => x.style.label.place === "top")) {
      const b = patchBrandbook(parseBrandbook({ format }), { subtitles: { ...l.style, wordsOnScreen: 1 } as never });
      const H = { "9:16": 1920, "4:5": 1350, "1:1": 1080 }[format];
      const ass = buildAss(words, b, tr, { fit: true, labels: [label, topic] });
      const t = field(ass, "Topic"), lb = field(ass, "Label");
      const tFs = Number(t[2]), tMv = Number(t[21]), lFs = Number(lb[2]), lMv = Number(lb[21]);
      assert.equal(t[18], "2", `${l.id} ${format}: тема от своей строки вверх`);
      const top = H - tMv - tFs, bottom = H - tMv, labTop = lMv, labBottom = lMv + lFs;
      const gap = Math.round(l.style.label.sizePx * LABEL_HEAD_GAP_EM);
      assert.ok(bottom <= labTop - gap || top >= labBottom + gap, `${l.id} ${format}: тема ${top}–${bottom}, подпись ${labTop}–${labBottom}`);
      // 9:16 is what the card and the editor show: there the theme keeps the look's own place.
      if (format === "9:16") assert.equal(tMv, Math.round((1 - l.style.title.positionY) * H), `${l.id}: место вида в 9:16`);
      // Where the label stands at the top, the theme goes under it (Mi: «тему вниз поставить»).
      if (l.style.label.positionY < 0.5) assert.ok(top >= labBottom, `${l.id} ${format}: тема под подписью`);
    }
  }
  // With the title on as well: the title and its theme under the label together, the theme right under the title.
  const glass = QURAN_PIN_LOOKS.find((l) => l.id === "glass")!;
  const b = patchBrandbook(parseBrandbook({ format: "4:5" }), { subtitles: { ...glass.style, wordsOnScreen: 1 } as never });
  const ass = buildAss(words, b, tr, { fit: true, labels: [label, { text: "Коран 22:11", start: 0, end: 3.5, big: true }, topic] });
  const ti = field(ass, "Title"), lb = field(ass, "Label");
  assert.ok(1350 - Number(ti[21]) - Number(ti[2]) >= Number(lb[21]) + Number(lb[2]), "заголовок под подписью");
});

test("Quran single screen (Mi 2026-12-18): the reel lays the captions out like the card, moved captions, the text moved with a finger", async () => {
  const { patchBrandbook, QURAN_PIN_LOOKS, FACTORY_QURAN_STYLE, quranStdCardStyle, logoDesignY } = await import("@montazher/shared");
  const words = [{ w: "وَمِنَ ٱلنَّاسِ مَن يَعْبُدُ ٱللَّهَ عَلَىٰ حَرْفٍ", start: 0.1, end: 3.5 }];
  const tr = { to: "ru", lines: [{ text: "Среди людей есть и такой, который поклоняется Аллаху, находясь на грани.", start: 0.1, end: 3.5 }] };
  const label = { text: "Аль-Хадж | 11", start: 0, end: 3.5 };
  const head = { text: "Аль-Хадж 11", start: 0, end: 3.5, big: true };
  const topic = { text: "Поклоняющийся на грани", start: 0, end: 3.5, kind: "topic" as const };
  const rec = { text: "Мишари Рашид аль-Афаси", start: 0, end: 3.5, kind: "reciter" as const };
  const H = 1920;
  const look = (id: string, sub: Record<string, unknown> = {}, format = "9:16") =>
    patchBrandbook(parseBrandbook({ format }), { subtitles: { ...QURAN_PIN_LOOKS.find((l) => l.id === id)!.style, wordsOnScreen: 1, ...sub } as never });
  const field = (ass: string, name: string) => ass.split("\n").find((l) => l.startsWith(`Style: ${name},`))!.split(",");
  const event = (ass: string, style: string) => ass.split("\n").find((l) => l.includes(`,${style},,0,0,`))!.split(",");
  /** Top and bottom of a style's one line (px): bottom-aligned styles stand on their MarginV, top-aligned hang from it. */
  const box = (ass: string, style: string, mv = Number(field(ass, style)[21])) => {
    const f = field(ass, style), size = Number(f[2]) * (Number(f[12]) / 100), an = Number(f[18]);
    return an >= 7 ? [mv, mv + size] : [H - mv - size, H - mv];
  };
  const apart = (a: number[], b: number[]) => a[1]! <= b[0]! || b[1]! <= a[0]!;

  // The seven looks Mi approved keep their places in 9:16: with nothing moved the card's pass changes nothing there.
  for (const id of ["night", "notebook", "letterbox", "diamond", "air", "glass", "band"]) {
    for (const labels of [[label, rec], [label, rec, head], [label, rec, topic], [label, rec, head, topic]]) {
      assert.equal(buildAss(words, look(id, { zones: {} }), tr, { fit: true, labels }), buildAss(words, look(id), tr, { fit: true, labels }), `${id}: 9:16 как было`);
    }
  }

  // The surah label moved under the ayah: its bottom edge where it was put.
  const lab = buildAss(words, look("glass", { zones: { label: { z: "bottom", y: 0.8 } } }), tr, { fit: true, labels: [label] });
  assert.equal(Number(event(lab, "Label")[7]), Math.round(0.8 * H - Number(field(lab, "Label")[2])));

  // The title moved down to the reciter: one column from the bottom up, never on each other.
  const low = buildAss(words, look("glass", { zones: { head: { z: "bottom", y: 0.9 } } }), tr, { fit: true, labels: [label, rec, head] });
  assert.ok(apart(box(low, "Title"), box(low, "Reciter")), `заголовок ${box(low, "Title")}, чтец ${box(low, "Reciter")}`);
  assert.ok(box(low, "Title")[0]! > H / 2 && box(low, "Reciter")[0]! > H / 2, "оба под аятом");

  // Put up by the menu (no height): the reciter joins the column over the ayah, under the label.
  const up = buildAss(words, look("glass", { zones: { rec: { z: "top", y: null } } }), tr, { fit: true, labels: [label, rec] });
  const lb = [Number(event(up, "Label")[7]), Number(event(up, "Label")[7]) + Number(field(up, "Label")[2])];
  assert.ok(box(up, "Reciter")[0]! >= lb[1]!, `чтец ${box(up, "Reciter")} под подписью ${lb}`);
  assert.ok(box(up, "Reciter")[1]! < H / 2, "чтец над аятом");

  // The theme moved apart from its title stands where it was put, the title keeps its place.
  const sep = buildAss(words, look("glass", { zones: { topic: { z: "bottom", y: 0.85 } } }), tr, { fit: true, labels: [label, rec, head, topic] });
  assert.equal(field(sep, "Topic")[18], "8", "тема висит от своей строки");
  assert.ok(Math.abs(box(sep, "Topic")[1]! - 0.85 * H) < 2, `тема ${box(sep, "Topic")}`);
  assert.ok(apart(box(sep, "Topic"), box(sep, "Reciter")), "тема и чтец не наезжают");
  assert.equal(field(sep, "Title")[21], field(buildAss(words, look("glass", { zones: {} }), tr, { fit: true, labels: [label, rec, head, topic] }), "Title")[21], "заголовок на своём месте");
  // Mi 2026-12-20: «ставлю заголовок — тема уменьшается». Moved apart, the theme is no subheading: the title leaves its
  // size alone; hanging right under the title it stays the smaller line.
  const sepAlone = buildAss(words, look("glass", { zones: { topic: { z: "bottom", y: 0.85 } } }), tr, { fit: true, labels: [label, rec, topic] });
  assert.equal(field(sep, "Topic")[2], field(sepAlone, "Topic")[2], "заголовок не меняет размер перенесённой темы");
  const hung = buildAss(words, look("glass", { zones: {} }), tr, { fit: true, labels: [label, rec, head, topic] });
  assert.ok(Number(field(hung, "Topic")[2]) < Number(field(sepAlone, "Topic")[2]), "под заголовком тема — строка поменьше");

  // «Источник» (Mi 2026-12-22): the footnote stands at the bottom left with its thin line, each row by itself, only in
  // its own time; nothing of the user's text reaches the ASS as a command.
  const src = { text: "x", kind: "source" as const, start: 2, end: 9, rows: [{ em: 40, runs: [{ t: "ар-Рази", b: true }, { t: ", «Мафатих{\\b1} аль-гайб»" }] }, { em: 34, runs: [{ t: "слова: Ибн Аббас, Ата" }] }] };
  const foot = buildAss(words, look("night", { zones: {} }), tr, { fit: true, labels: [label, rec, src] });
  const rows = foot.split("\n").filter((l) => /^Dialogue: 9,.*,Source,/.test(l));
  assert.equal(rows.length, 2); assert.ok(rows.every((l) => l.includes(",0:00:02.00,0:00:09.00,")));
  const ys = rows.map((l) => Number(/\\pos\([\d.]+,([\d.]+)\)/.exec(l)![1]));
  assert.ok(ys[0]! < ys[1]! && ys[1]! <= 0.86 * 1920, `строки ${ys}`);
  assert.ok(!/\{\\b1\}/.test(rows[0]!), "разметка из текста не проходит");
  assert.equal(foot.split("\n").filter((l) => !/Source|\\p1/.test(l)).join("\n"), buildAss(words, look("night", { zones: {} }), tr, { fit: true, labels: [label, rec] }).split("\n").filter((l) => !/Source|\\p1/.test(l)).join("\n"), "остальное стоит как без сноски");

  // A QR code in the top corner (Mi 2026-12-21: a row, 446×218 under the player's bar): it stays put and the label and
  // the title with its theme go under it; on a window's edge it leaves the captions alone.
  const qr = { w: 446, h: 218, y: 144 };
  const withQr = buildAss(words, look("glass", { zones: {} }), tr, { fit: true, labels: [label, rec, head, topic], qr });
  const lbTop = Number(event(withQr, "Label")[7]);
  assert.ok(lbTop >= 144 + 218, `подпись ${lbTop} под кодом`);
  assert.ok(box(withQr, "Title")[0]! > lbTop, "заголовок под подписью");
  assert.equal(buildAss(words, look("window", { zones: {} }), tr, { fit: true, labels: [label, rec], qr }), buildAss(words, look("window", { zones: {} }), tr, { fit: true, labels: [label, rec], qr: { w: 446, h: 218 } }), "у окна подписи на месте");

  // The text moved down with a finger: the centred block and its card go down by the same share of the frame.
  const mvOf = (ass: string) => Number(event(ass, "Sub")[7]);
  const still = buildAss(words, look("glass", { zones: {} }), tr, { fit: true, labels: [] });
  const down = buildAss(words, look("glass", { zones: {}, blockDy: 0.1 }), tr, { fit: true, labels: [] });
  assert.equal(mvOf(still) - mvOf(down), 192);
  const plateY = (ass: string) => Number(/Deco,,0,0,0,,\{[^}]*\}m \d+ (\d+)/.exec(ass.split("\n").filter((l) => l.includes("Deco,,")).at(-1)!)![1]);
  assert.equal(plateY(down) - plateY(still), 192, "карточка за текстом едет вместе с ним");
  // Far down it stops inside the frame; without the card look nothing moves.
  assert.ok(mvOf(buildAss(words, look("glass", { zones: {}, blockDy: 0.5 }), tr, { fit: true, labels: [] })) >= H * 0.02 - 1);
  assert.equal(buildAss(words, look("glass", { blockDy: 0.1 }), tr, { fit: true, labels: [] }), buildAss(words, look("glass"), tr, { fit: true, labels: [] }));
  // A block at its own place (not centred) moves its lines the same way.
  const ownMv = (ass: string) => Number(field(ass, "Sub")[21]);
  const own = (dy: number) => buildAss(words, look("glass", { zones: {}, blockDy: dy, deco: { center: false } }), tr, { fit: true, labels: [] });
  assert.equal(ownMv(own(0)) - ownMv(own(-0.05)), -96);

  // A translation at a place of its own stays where the user put it while the ayah is moved (Mi 2026-12-24).
  const trMv = (ass: string) => Number(event(ass, "Tr")[7]);
  const freeTr = (dy: number) => buildAss(words, look("night", { zones: {}, blockDy: dy, translation: { place: "free", positionY: 0.8 } }), tr, { fit: true, labels: [] });
  assert.equal(mvOf(freeTr(0)) - mvOf(freeTr(-0.05)), -96, "аят поднялся");
  assert.equal(trMv(freeTr(0)), trMv(freeTr(-0.05)), "перевод остался на своём месте");

  // The translation tied to the ayah, moved away from it with a finger (`gap`) and over it (`above`), in a centred look
  // and in one with a place of its own; the room is limited, so nothing leaves the frame.
  const trBox = (ass: string) => { const e = event(ass, "Tr"); const h = Number(field(ass, "Tr")[2]); const b = H - Number(e[7]); return [b - h, b]; };
  const subBox = (ass: string) => { const e = event(ass, "Sub"); const h = Number(field(ass, "Sub")[2]); const b = H - Number(e[7]); return [b - h, b]; };
  for (const id of ["glass", "night"]) {
    const at = (t: Record<string, unknown>) => buildAss(words, look(id, { zones: {}, translation: t }), tr, { fit: true, labels: [] });
    const near = at({ place: "below", gap: 0 }), far = at({ place: "below", gap: 0.1 }), over = at({ place: "above", gap: 0 }), out = at({ place: "below", gap: 0.8 });
    const gapOf = (a: string) => trBox(a)[0]! - subBox(a)[1]!;
    assert.ok(Math.abs(gapOf(far) - gapOf(near) - 192) <= 2, `${id}: просвет ${gapOf(near)} → ${gapOf(far)}`);
    assert.ok(trBox(over)[1]! <= subBox(over)[0]! + 60, `${id}: перевод над аятом ${trBox(over)} / ${subBox(over)}`);
    assert.ok(trBox(out)[1]! <= H * 0.98 + 1 && subBox(out)[0]! >= 0, `${id}: остался в кадре ${subBox(out)} / ${trBox(out)}`);
  }

  // The logo at its standard middle place stands in the column, under a label at the very top; elsewhere it is left alone.
  const withLogo = patchBrandbook(look("glass", { zones: {} }), { overlay: { logo: { enabled: true, x: 0.5, y: 0.11, widthPx: 120 } } });
  const out: { logoY?: number } = {};
  const lg = buildAss(words, withLogo, tr, { fit: true, labels: [label], logo: { h: 120 }, out });
  assert.ok(out.logoY !== undefined, "логотип в столбике");
  const gl = QURAN_PIN_LOOKS.find((l) => l.id === "glass")!.style;
  assert.ok(Math.abs(out.logoY! - logoDesignY(0.11, gl.label.positionY, gl.deco.bars)) < 0.03, `логотип ${out.logoY}`);
  const lbl = [Number(event(lg, "Label")[7]), Number(event(lg, "Label")[7]) + Number(field(lg, "Label")[2])];
  assert.ok(apart([out.logoY! * H - 60, out.logoY! * H + 60], lbl), `логотип ${out.logoY! * H} и подпись ${lbl}`);
  const corner: { logoY?: number } = {};
  buildAss(words, patchBrandbook(withLogo, { overlay: { logo: { x: 0.85 } } }), tr, { fit: true, labels: [label], logo: { h: 120 }, out: corner });
  assert.equal(corner.logoY, undefined, "логотип на своём месте не в столбике");

  // «Стандартный» stretches its ayah, the card draws the surah label straight, and so does the reel.
  const std = patchBrandbook(parseBrandbook({}), { subtitles: { ...quranStdCardStyle(FACTORY_QURAN_STYLE), wordsOnScreen: 1, zones: {} } as never });
  const sl = field(buildAss(words, std, tr, { fit: true, labels: [label] }), "Label");
  assert.deepEqual([sl[11], sl[12]], ["100", "100"]);
});

test("Quran looks: the ayah size fits a typical «в одну строку» piece in one line of the 1000 px row (Mi 2026-12-13)", async () => {
  const { patchBrandbook, QURAN_PIN_LOOKS, QURAN_AYAH_PX, QURAN_ROOM_PX, QURAN_ROW_PX, LINE_LETTERS, lineBox, fontInfo } = await import("@montazher/shared");
  // 2:4, 29 letters (LINE_LETTERS is 30): measured 904 px at 112 by libass, the room is 920.
  const words = [{ w: "وَمَآ أُنزِلَ مِن قَبْلِكَ وَبِٱلْءَاخِرَةِ هُمْ يُوقِنُونَ ۝٤", start: 0.1, end: 3.5 }];
  const tr = { to: "ru", lines: [{ text: "и в то, что ниспослано до тебя, и они убеждены в Последней жизни.", start: 0.1, end: 3.5 }] };
  assert.equal(LINE_LETTERS, 30);
  assert.equal(QURAN_ROW_PX - QURAN_ROOM_PX, 80, "the tolerance: 40 px of the row at each side");
  for (const l of QURAN_PIN_LOOKS) {
    // 112 is the mushaf font's size; each look's own Arabic font (2026-12-13) is sized to the same median line width,
    // so a font with narrower letters may be a little larger (up to 6%), a wider one smaller.
    const hafs = fontInfo("KFGQPC Uthmanic Script HAFS"), f = fontInfo(l.style.font);
    if (f.id === hafs.id) assert.ok(l.style.sizePx <= QURAN_AYAH_PX, `${l.id}: ayah ${l.style.sizePx} > ${QURAN_AYAH_PX}`);
    else assert.ok(l.style.sizePx <= QURAN_AYAH_PX * 1.06 && l.style.sizePx >= QURAN_AYAH_PX * 0.7, `${l.id}: ayah ${l.style.sizePx}`);
    const { ml, mr } = lineBox(l.style.positionX, l.style.lineW, 1080);
    assert.ok(1080 - ml - mr <= QURAN_ROOM_PX, `${l.id}: room ${1080 - ml - mr}`);
    const b = patchBrandbook(parseBrandbook({}), { subtitles: { ...l.style, wordsOnScreen: 1 } as never });
    assert.match(buildAss(words, b, tr, { fit: true }), /Sub,,0,0,\d+,,\{\\q2/, `${l.id}: the piece is one line`);
  }
});

test("Quran looks: the block in the middle of the frame, the read Arabic word glows instead of growing, no dotted circles", async () => {
  const { patchBrandbook, QURAN_PIN_LOOKS, mushafText, fontForWord, fontInfo } = await import("@montazher/shared");
  const words = "أُو۟لَٰٓئِكَ عَلَىٰ هُدًۭى مِّن رَّبِّهِمْ".split(" ").map((w, i) => ({ w, start: i * 0.5, end: i * 0.5 + 0.5, ...(i ? {} : { brk: true }) }));
  const tr = { to: "ru", lines: [{ text: "Они следуют верному руководству от их Господа,", start: 0, end: 2.5 }] };
  const b = patchBrandbook(parseBrandbook({}), { subtitles: { ...QURAN_PIN_LOOKS.find((l) => l.id === "glass")!.style, popActiveWord: true, activeWordColor: "#F5C451" } as never });
  const ass = buildAss(words, b, tr, { fit: true });
  const sub = Number(/Sub,,0,0,(\d+),/.exec(ass)![1]), trMv = Number(/Tr,,0,0,(\d+),/.exec(ass)![1]);
  // The ayah's top and the translation's bottom are as far from the frame's middle (a line is the font's size × k:
  // HAFS 112 = 119 px).
  const gs = QURAN_PIN_LOOKS.find((l) => l.id === "glass")!.style;
  const lineH = Math.round(gs.sizePx * fontInfo(gs.font).k);
  const top = 1920 - sub - lineH, bottom = 1920 - trMv;
  assert.ok(Math.abs((top + bottom) / 2 - 960) < 4, `middle ${(top + bottom) / 2}`);
  // One measured line stays one line; the read word keeps its size.
  assert.match(ass, /Sub,,0,0,\d+,,\{\\q2/);
  assert.doesNotMatch(ass, /\\fscx1(1|2)\d/);
  assert.match(ass, /\\c&H0051C4F5&\\3c&H0051C4F5&\\3a&H90&\\bord/);
  // The mushaf font's dotted circles: U+06DF drawn as its own zero U+06E0, U+06ED left out; U+06E3 goes to another font.
  assert.equal(mushafText("أُو۟لَٰٓئِكَ"), "أُو۠لَٰٓئِكَ");
  assert.equal(mushafText("هُدًۭى"), "هُدًى");
  const hafs = "KFGQPC Uthmanic Script HAFS";
  assert.doesNotMatch(buildAss(words, patchBrandbook(b, { subtitles: { font: hafs, arabicFont: hafs, sizePx: 112 } as never }), tr, { fit: true }), /[\u06DF\u06ED]/);
  assert.notEqual(fontForWord("يَبْصُۣطُ", "KFGQPC Uthmanic Script HAFS", "KFGQPC Uthmanic Script HAFS").id, "KFGQPC Uthmanic Script HAFS");
});

test("Quran looks: a large translation in capitals stands clear of the ayah, a sign of stopping never leaves its word (Mi 2026-12-24)", async () => {
  const { patchBrandbook, QURAN_PIN_LOOKS, quranLookFonts, quranLookTr } = await import("@montazher/shared");
  const words = [{ w: "وَسِعَ كُرْسِيُّهُ ٱلسَّمَٰوَٰتِ وَٱلْأَرْضَ ۖ وَلَا يَـُٔودُهُۥ حِفْظُهُمَا ۚ ۝٢٥٥", start: 0.1, end: 3.5 }];
  const tr = { to: "ru", lines: [{ text: "Во имя Аллаха, Милостивого, Милосердного!", start: 0.1, end: 3.5 }] };
  const night = QURAN_PIN_LOOKS.find((l) => l.id === "night")!.style;
  const at = (trPx: number, trCaps: boolean) => {
    const st = quranLookTr(quranLookFonts(night, { trFont: "Montserrat ExtraBold" }), { trPx, trCaps });
    const ass = buildAss(words, patchBrandbook(parseBrandbook({}), { subtitles: { ...st, wordsOnScreen: 1 } as never }), tr, { fit: true });
    const rows = ass.split("\n").filter((x) => x.startsWith("Dialogue")), row = (t: string) => rows.find((x) => x.includes(t))!, mv = (x: string) => Number(x.split(",")[7]);
    return { ayah: row("كُرْسِيُّهُ"), up: mv(row("كُرْسِيُّهُ")) - mv(row("Милосердного") ?? row("МИЛОСЕРДНОГО")) };
  };
  const small = at(36, false), big = at(84, true);
  // libass breaks this translation onto three lines at 84 in capitals: the ayah stands over all three.
  assert.ok(big.up >= small.up * 2.5, `ayah over the translation by ${big.up} px, one small line ${small.up} px`);
  assert.match(small.ayah, /وَٱلْأَرْضَ\u00A0\u06D6 وَلَا/, "held with a space that never breaks");
  assert.ok(!/ [\u06D6-\u06DC]/.test(small.ayah));
});

test("ass: подпись с резным узором — шрифт и размер оформления, узор своим шрифтом в 1 em подписи, золотом", async () => {
  const { ayahLabel, labelDecorStyle } = await import("@montazher/shared");
  const b0 = parseBrandbook({ subtitles: { label: { color: "#D9D9D9", font: "Forum", sizePx: 42, spacing: 12, uppercase: true } } });
  const b = { ...b0, subtitles: { ...b0.subtitles, label: labelDecorStyle(b0.subtitles.label, "thin") } };
  const ass = buildAss([{ w: "قُلْ", start: 0, end: 1 }], b, undefined, { labels: [{ text: ayahLabel("78:1", "thin"), start: 0, end: 9 }] });
  // Tenor Sans: 44 × 0,75 = 33 единицы libass, em = 33 × 0,855 = 28 px; разрядка 6,7 px.
  assert.match(ass, /Style: Label,Tenor Sans,33,&H00D9D9D9,.*,100,100,6\.7,/);
  const line = ass.split("\n").find((l) => /,Label,/.test(l) && l.startsWith("Dialogue"))!;
  const orn = "{\\fnFirdaws Ornaments\\fs28\\fsp0\\c&H006AC3E8&}";
  assert.ok(line.includes(`${orn}\u{1F658}{\\r`), line);
  assert.ok(line.includes(`} АН-НАБА · 1 ${orn}\u{1F659}{\\r`), line);
  // На тёмной подписи узор её же цвета.
  const dark = { ...b, subtitles: { ...b.subtitles, label: { ...b.subtitles.label, color: "#2A2118" } } };
  assert.match(buildAss([{ w: "قُلْ", start: 0, end: 1 }], dark, undefined, { labels: [{ text: ayahLabel("78:1", "leaf"), start: 0, end: 9 }] }), /\\fnFirdaws Ornaments\\fs\d+\\fsp0\\c&H0018212A&/);
});

test("captions of a Quran reel with a look of their own (Mi 2026-12-26: «все слои можно было настраивать»): colour, outline, shadow, size, font; without one nothing changes", async () => {
  const { QURAN_PIN_LOOKS, patchBrandbook } = await import("@montazher/shared");
  const look = QURAN_PIN_LOOKS.find((l) => l.id === "window")!;
  const base = patchBrandbook(parseBrandbook({}), { subtitles: { ...look.style, wordsOnScreen: 1, zones: {} } as never });
  const words = [{ w: "قُلْ هُوَ ٱللَّهُ أَحَدٌ \u06DD\u0661", start: 0, end: 2 }], tr = { to: "ru", lines: [{ start: 0, end: 2, text: "Скажи: «Он — Аллах Единый»" }] };
  const labels = [{ text: "Аль-Ихлас · 1", start: 0, end: 2 }, { text: "Единобожие", start: 0, end: 2, kind: "topic" as const }, { text: "Мишари Рашид аль-Афаси", start: 0, end: 2, kind: "reciter" as const }];
  const make = (sub: object) => buildAss(words, patchBrandbook(base, { subtitles: sub as never }), tr, { fit: true, labels });
  const line = (ass: string, k: string) => ass.split("\n").filter((x) => x.startsWith("Dialogue") && x.includes(`,${k},`)).at(-1)!;
  const style = (ass: string, k: string) => ass.split("\n").find((x) => x.startsWith(`Style: ${k},`))!.split(",");
  const fx = (x: object) => ({ ...base.subtitles.fx, shadowX: 0, shadowY: 0, shadowBlur: 0, glow: 0, box: false, ...x });
  const plain = make({});
  // One layer is changed, the lines of the others stay letter for letter.
  const one = make({ topic: { font: "Lora Bold", sizePx: 64, color: "#FFE600", outlineColor: "#003355", outlinePx: 3, fx: fx({ shadowX: 5, shadowY: 6, shadowBlur: 2 }) } });
  assert.deepEqual([style(one, "Topic")[1], style(one, "Topic")[3], style(one, "Topic")[5], style(one, "Topic")[16]], ["Lora Bold", "&H0000E6FF", "&H00553300", "3"]);
  assert.match(line(one, "Topic"), /\\xshad5\\yshad6\\blur2/);
  for (const k of ["Sub", "Tr"]) assert.equal(style(one, k).slice(0, 20).join(), style(plain, k).slice(0, 20).join());
  // The number's sign: its own outline is seen on a line whose own outline is see-through (it carries the soft shadow).
  const sign = make({ sign: { color: "#C5A059", scale: 125, outlineColor: "#000000", outlinePx: 4 } });
  assert.match(line(sign, "Sub"), /\\c&H0059A0C5&\\bord4\\3c&H00000000&\\3a&H00&/);
  // The plate of a turned caption is a shape turned with it: libass keeps its own plate level.
  const flat = make({ label: { ...base.subtitles.label, fx: fx({ box: true }) } }), turned = make({ label: { ...base.subtitles.label, fx: fx({ box: true, rotate: 30 }) } });
  assert.equal(style(flat, "Label")[15], "4"); assert.equal(style(turned, "Label")[15], "1");
  assert.ok(!flat.includes("\\an5")); assert.match(turned, /Deco,,0,0,0,,\{\\an5\\pos\(\d+,\d+\)\\org\(\d+,\d+\)\\frz-30/);
  assert.match(line(turned, "Label"), /\\frz-30/);
  // A caption of one line stays one line inside the frame however large it is made.
  const big = make({ reciter: { ...base.subtitles.reciter, sizePx: 120, spacing: 6 } });
  assert.ok(Number(style(big, "Reciter")[2]) < 120); assert.match(line(big, "Reciter"), /\\q2/); assert.doesNotMatch(line(plain, "Reciter"), /\\q2/);
});
