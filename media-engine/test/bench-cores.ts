// Benchmark: a Quran-like reel (3 stock clips 1080p, «Ночь», 60 s, Arabic ayahs + translation). Prints phase times.
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { parseBrandbook, parseTextReelSpec } from "@montazher/shared";
import { runOk } from "../src/ffmpeg.ts";
import { buildSource } from "../src/textreel.ts";
import { render } from "../src/pipeline.ts";

const dir = process.argv[2] ?? "/tmp/bench/run";
await rm(dir, { recursive: true, force: true });
await mkdir(dir, { recursive: true });
const clips = [];
for (let i = 0; i < 3; i++) {
  const p = join(dir, `c${i}.mp4`);
  await runOk("ffmpeg", ["-y", "-hide_banner", "-f", "lavfi", "-i", `testsrc2=s=1920x1080:r=30:d=12,noise=alls=25:allf=t,hue=h=${i * 40}`,
    "-c:v", "libx264", "-preset", "medium", "-crf", "20", p], "clip");
  clips.push({ path: p, type: "video" as const, duration: 12, fps: 30 });
}
const total = Number(process.env.BENCH_SEC ?? 30);
const voice = join(dir, "voice.wav");
await runOk("ffmpeg", ["-y", "-hide_banner", "-f", "lavfi", "-i", `aevalsrc='0.3*sin(220*2*PI*t)':s=48000:d=${total}`, voice], "voice");
const b = parseBrandbook({ format: "9:16" });
const spec = parseTextReelSpec({ text: "x", voice: { provider: "openai", id: "alloy" }, visuals: { transition: "fade", grade: "night", gradeAmt: 60, vignette: 30, grain: true, shotSec: 10 } });
const t0 = Date.now();
const src = await buildSource(dir, clips, voice, total, spec, b);
const t1 = Date.now();
const ar = "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَٰلَمِينَ".split(" ");
const words = [];
for (let i = 0; i < total * 2; i++) words.push({ w: ar[i % ar.length]!, start: i * 0.5, end: i * 0.5 + 0.45 });
const phrases = [];
for (let i = 0; i < total * 2; i += 8) phrases.push({ from: i, to: Math.min(i + 7, total * 2 - 1), text: "Во имя Аллаха, Милостивого, Милосердного! Хвала Аллаху, Господу миров" });
await render({ workDir: dir, sourcePath: src, words, brandbook: b, translation: { to: "ru", phrases: phrases as never }, fitText: true,
  fontsDir: new URL("../fonts", import.meta.url).pathname, outputPath: join(dir, "result.mp4") });
const t2 = Date.now();
console.log(JSON.stringify({ sourceSec: (t1 - t0) / 1000, renderSec: (t2 - t1) / 1000, totalSec: (t2 - t0) / 1000 }));
