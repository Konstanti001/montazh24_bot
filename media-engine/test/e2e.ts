// End-to-end check of the render pipeline on a generated clip (no network, no STT).
// Usage: node test/e2e.ts
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { lookStyle, PRESETS, patchBrandbook, reelQr } from "@montazher/shared";
import { runOk, probe } from "../src/ffmpeg.ts";
import { drawQr, render } from "../src/pipeline.ts";

const out = new URL("./out", import.meta.url).pathname;
await mkdir(out, { recursive: true });
const src = join(out, "source.mp4");
const music = join(out, "music.m4a");
const logo = join(out, "logo.png");

// 12 s landscape clip: 2 s of "speech" (tone), then 1 s silence, repeated.
await runOk("ffmpeg", ["-y", "-hide_banner", "-f", "lavfi", "-i", "testsrc2=s=1280x720:r=25:d=12",
  "-f", "lavfi", "-i", "aevalsrc='0.4*sin(300*2*PI*t)*lt(mod(t,3),2)':s=48000:d=12",
  "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", "-shortest", src], "make source");
await runOk("ffmpeg", ["-y", "-hide_banner", "-f", "lavfi", "-i", "sine=f=220:d=5", "-c:a", "aac", music], "make music");
await runOk("ffmpeg", ["-y", "-hide_banner", "-f", "lavfi", "-i", "color=c=red:s=300x120", "-frames:v", "1", logo], "make logo");

// Fake transcript: three words in every 2-second spoken block.
const words = [];
const say = ["привет", "это", "тест", "монтажа", "через", "ffmpeg", "субтитры", "работают", "отлично", "пауз", "больше", "нет."];
for (let blk = 0; blk < 4; blk++) for (let i = 0; i < 3; i++) {
  const start = blk * 3 + i * 0.66;
  words.push({ w: say[blk * 3 + i]!, start, end: start + 0.6 });
}

const brandbook = patchBrandbook(PRESETS[0]!.brandbook, {
  overlay: { logo: { enabled: true }, titleCard: { text: "Тестовый ролик" } },
});
const t0 = Date.now();
const r = await render({ workDir: out, sourcePath: src, words, brandbook, musicPath: music, logoPath: logo,
  fontsDir: new URL("../fonts", import.meta.url).pathname, outputPath: join(out, "result.mp4") });
const p = await probe(join(out, "result.mp4"));
console.log(JSON.stringify({ renderMs: Date.now() - t0, durationSec: r.durationSec, keep: r.keep, probe: p }, null, 1));
if (p.width !== 1080 || p.height !== 1920) throw new Error("wrong size");
if (!(p.duration < 11 && p.duration > 8)) throw new Error(`pauses were not cut: ${p.duration}`);
for (const s of [0.5, 3, 6]) {
  await runOk("ffmpeg", ["-y", "-hide_banner", "-ss", String(s), "-i", join(out, "result.mp4"), "-frames:v", "1", "-vf", "scale=360:-1", join(out, `frame-${s}.png`)], "frame");
}

// QR-код «Стекло»: the column in the top left (the logo stands in the top right, and small in the code's middle); a full
// frame is kept to read the code back (zxing-cpp: OpenCV can't read round modules).
const fontsDir = new URL("../fonts", import.meta.url).pathname;
const qr = await drawQr(out, reelQr({ dalil: "ab12cd34", ayahs: [{ key: "94:5" }] })!, 1080, fontsDir, "column", logo);
await render({ workDir: out, sourcePath: src, words, brandbook, logoPath: logo, qr,
  fontsDir: new URL("../fonts", import.meta.url).pathname, outputPath: join(out, "result-qr.mp4") });
await runOk("ffmpeg", ["-y", "-hide_banner", "-ss", "2", "-i", join(out, "result-qr.mp4"), "-frames:v", "1", join(out, "frame-qr.png")], "frame");

// Own track: only seconds 1–4 of it, voice cleanup on.
const b2 = patchBrandbook(brandbook, {
  audio: { cleanVoice: true, music: { trackId: "mine", startSec: 1, endSec: 4 } },
  look: { color: "cinema", autoLight: true, transitions: "flash" },
});
const r2 = await render({ workDir: out, sourcePath: src, words, brandbook: b2, musicPath: music,
  fontsDir: new URL("../fonts", import.meta.url).pathname, outputPath: join(out, "result-mine.mp4") });
const p2 = await probe(join(out, "result-mine.mp4"));
if (Math.abs(p2.duration - r2.durationSec) > 0.3) throw new Error(`segment render has wrong length: ${p2.duration}`);
// Zoom transitions on top of the punch zoom.
// A ready-made look with fine settings (glow, rotation, 3D, plate on the translation) renders too.
const neon = lookStyle("neon")!;
const b5 = patchBrandbook(brandbook, { subtitles: { ...neon, fx: { ...neon.fx, rotate: -4, tilt: 15 }, translation: { ...neon.translation, fx: { ...neon.translation.fx, box: true } } } });
await render({ workDir: out, sourcePath: src, words, brandbook: b5, translation: { to: "ar", phrases: [{ i0: 0, i1: 2, text: "هذا يعمل حقا" }] },
  fontsDir: new URL("../fonts", import.meta.url).pathname, outputPath: join(out, "result-look.mp4") });
await runOk("ffmpeg", ["-y", "-hide_banner", "-ss", "0.5", "-i", join(out, "result-look.mp4"), "-frames:v", "1", join(out, "look.png")], "look frame");

const b3 = patchBrandbook(brandbook, { look: { color: "warm", transitions: "zoom" } });
await render({ workDir: out, sourcePath: src, words, brandbook: b3, fontsDir: new URL("../fonts", import.meta.url).pathname, outputPath: join(out, "result-zoom.mp4") });
for (const [f, s] of [["result-mine.mp4", 2.05], ["result-zoom.mp4", 2.1]] as const) {
  await runOk("ffmpeg", ["-y", "-hide_banner", "-ss", String(s), "-i", join(out, f), "-frames:v", "1", "-vf", "scale=360:-1", join(out, `${f}-${s}.png`)], "frame");
}
// Background and face effects (needs the segmenter: SEG_PYTHON and SEG_MODEL, or the model in seg/).
if (process.env.SEG_PYTHON) {
  const { segment } = await import("../src/pipeline.ts");
  const person = process.env.PERSON_CLIP ?? src;
  const mask = join(out, "mask.mkv");
  const s0 = Date.now();
  await segment(person, mask);
  console.log("segment ms", Date.now() - s0);
  for (const bg of ["blur", "color"] as const) {
    const b4 = patchBrandbook(PRESETS[2]!.brandbook, { look: { background: bg, backgroundColor: "#2B5CFF", face: true } });
    const t4 = Date.now();
    await render({ workDir: out, sourcePath: person, words: [], brandbook: b4, maskPath: mask,
      fontsDir: new URL("../fonts", import.meta.url).pathname, outputPath: join(out, `result-${bg}.mp4`) });
    console.log(bg, "render ms", Date.now() - t4);
    await runOk("ffmpeg", ["-y", "-hide_banner", "-ss", "2", "-i", join(out, `result-${bg}.mp4`), "-frames:v", "1", "-vf", "scale=360:-1", join(out, `bg-${bg}.png`)], "frame");
  }
}
// Emoji and sound effects (emoji need Pillow and the emoji font next to SEG_PYTHON).
if (process.env.SEG_PYTHON) {
  const { drawEmoji } = await import("../src/pipeline.ts");
  const paths = await drawEmoji(out, ["fire", "idea"]);
  const b5 = patchBrandbook(brandbook, { extras: { emoji: true, sfx: true }, look: { transitions: "zoom" } });
  await render({ workDir: out, sourcePath: src, words, brandbook: b5, musicPath: music,
    emoji: [{ key: "fire", start: 0.5, path: paths.fire! }, { key: "idea", start: 6.2, path: paths.idea! }],
    fontsDir: new URL("../fonts", import.meta.url).pathname, outputPath: join(out, "result-emoji.mp4") });
  await runOk("ffmpeg", ["-y", "-hide_banner", "-ss", "0.9", "-i", join(out, "result-emoji.mp4"), "-frames:v", "1", "-vf", "scale=360:-1", join(out, "emoji.png")], "frame");
}
// Stock insert: a landscape clip shown full-frame for 1.6 s.
const clip = join(out, "broll.mp4");
await runOk("ffmpeg", ["-y", "-hide_banner", "-f", "lavfi", "-i", "mandelbrot=s=640x360:r=25", "-t", "4", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", clip], "make broll");
const b6 = patchBrandbook(brandbook, { extras: { broll: true } });
const r6 = await render({ workDir: out, sourcePath: src, words, brandbook: b6, broll: [{ start: 3.2, path: clip }],
  fontsDir: new URL("../fonts", import.meta.url).pathname, outputPath: join(out, "result-broll.mp4") });
const p6 = await probe(join(out, "result-broll.mp4"));
if (Math.abs(p6.duration - r6.durationSec) > 0.3) throw new Error(`broll render has wrong length: ${p6.duration}`);
for (const s of [1, 2.6]) await runOk("ffmpeg", ["-y", "-hide_banner", "-ss", String(s), "-i", join(out, "result-broll.mp4"), "-frames:v", "1", "-vf", "scale=360:-1", join(out, `broll-${s}.png`)], "frame");
// Translation line in Arabic under Russian subtitles.
const b7 = patchBrandbook(PRESETS.find((p) => p.id === "subtitles")!.brandbook, {});
const phrases = [{ i0: 0, i1: 2, text: "مرحبا، هذا اختبار" }, { i0: 3, i1: 5, text: "مونتاج عبر ffmpeg" }];
await render({ workDir: out, sourcePath: src, words, brandbook: b7, translation: { to: "ar", phrases },
  fontsDir: new URL("../fonts", import.meta.url).pathname, outputPath: join(out, "result-tr.mp4") });
await runOk("ffmpeg", ["-y", "-hide_banner", "-ss", "1", "-i", join(out, "result-tr.mp4"), "-frames:v", "1", "-vf", "scale=360:-1", join(out, "tr.png")], "frame");
// Voice-over: one line is a long "voice" (sped up), the other is missing; the speaker stays quiet underneath.
const dub0 = join(out, "dub0.mp3");
await runOk("ffmpeg", ["-y", "-hide_banner", "-f", "lavfi", "-i", "sine=f=880:d=4", "-c:a", "libmp3lame", dub0], "make dub");
const r8 = await render({ workDir: out, sourcePath: src, words, brandbook: patchBrandbook(b7, { speech: { voice: "nova" } }), translation: { to: "ar", phrases },
  dubPaths: [dub0, undefined], fontsDir: new URL("../fonts", import.meta.url).pathname, outputPath: join(out, "result-dub.mp4") });
const p8 = await probe(join(out, "result-dub.mp4"));
if (!p8.hasAudio || Math.abs(p8.duration - r8.durationSec) > 0.3) throw new Error(`dub render is wrong: ${p8.duration}`);
// iPhone-like HDR (HLG, 10-bit HEVC-style tags) in a square frame that loops; and a landscape 16:9 one.
const hdr = join(out, "hdr.mp4");
await runOk("ffmpeg", ["-y", "-hide_banner", "-f", "lavfi", "-i", "testsrc2=s=1280x720:r=60:d=6", "-f", "lavfi", "-i", "sine=f=300:d=6",
  "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p10le", "-color_trc", "arib-std-b67", "-color_primaries", "bt2020", "-colorspace", "bt2020nc",
  "-c:a", "aac", "-shortest", hdr], "make hdr source");
for (const [format, w, h] of [["1:1", 1080, 1080], ["16:9", 1920, 1080], ["4:5", 1080, 1350]] as const) {
  const bf = patchBrandbook(brandbook, { format, loop: format === "1:1" });
  const o = join(out, `result-${format.replace(":", "x")}.mp4`);
  const rf = await render({ workDir: out, sourcePath: hdr, words, brandbook: bf, fontsDir: new URL("../fonts", import.meta.url).pathname, outputPath: o });
  const pf = await probe(o);
  if (pf.width !== w || pf.height !== h) throw new Error(`${format}: got ${pf.width}x${pf.height}`);
  if (Math.abs(pf.duration - rf.durationSec) > 0.3) throw new Error(`${format}: wrong length ${pf.duration} vs ${rf.durationSec}`);
  if (pf.transfer !== "bt709") throw new Error(`${format}: not SDR (${pf.transfer})`);
  await runOk("ffmpeg", ["-y", "-hide_banner", "-sseof", "-0.05", "-i", o, "-frames:v", "1", "-vf", "scale=360:-1", join(out, `end-${format.replace(":", "x")}.png`)], "frame");
}
console.log("E2E OK");
// Working copy: a big or HDR upload becomes a smaller 30 fps SDR file of the same length; a small SDR one is kept.
const { makeWorkingCopy } = await import("../src/pipeline.ts");
const wc = await makeWorkingCopy(hdr, join(out, "working.mp4"), 1000);
if (!wc) throw new Error("HDR source must get a working copy");
const pw = await probe(wc);
const ph = await probe(hdr);
if (pw.transfer !== "bt709" || Math.abs(pw.duration - ph.duration) > 0.1 || !pw.hasAudio) throw new Error(`bad working copy ${JSON.stringify(pw)}`);
if (await makeWorkingCopy(src, join(out, "working2.mp4"), 1000)) throw new Error("small SDR source must be kept as is");
console.log("E2E working copy OK");
