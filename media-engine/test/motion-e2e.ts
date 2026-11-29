// End-to-end check of motion graphics: draws all five templates with Remotion and lays them over a test clip.
// Needs Chromium: in the container image it is already there; locally set MOTION_BROWSER to a chrome-headless-shell binary.
// Usage: MOTION_BUNDLE=… node test/motion-e2e.ts [9:16|16:9]
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { cleanTimeline, patchBrandbook, PRESETS } from "@montazher/shared";
import { probe, runOk } from "../src/ffmpeg.ts";
import { computeKeep, render } from "../src/pipeline.ts";
import { placeScenes, renderMotion } from "../src/motion.ts";
import { totalLength } from "../src/cuts.ts";

const format = (process.argv[2] ?? "9:16") as "9:16" | "16:9";
const out = new URL(`./out-motion-${format.replace(":", "x")}`, import.meta.url).pathname;
await mkdir(out, { recursive: true });
const src = join(out, "source.mp4");
await runOk("ffmpeg", ["-y", "-hide_banner", "-f", "lavfi", "-i", "testsrc2=s=1280x720:r=30:d=32",
  "-f", "lavfi", "-i", "aevalsrc='0.4*sin(300*2*PI*t)':s=48000:d=32", "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", "-shortest", src], "make source");

const words = Array.from({ length: 60 }, (_, i) => ({ w: `слово${i}`, start: i * 0.5, end: i * 0.5 + 0.4 }));
const timeline = cleanTimeline({
  density: "max",
  scenes: [
    { id: "s1", template: "kineticTitle", start: 1.5, end: 4.5, text: "Главная ошибка новичков", highlight: ["ошибка"], shape: "bar", enter: "pop" },
    { id: "s2", template: "statCounter", start: 5, end: 9, value: 150, suffix: "%", label: "рост продаж за год", chart: "progress", layout: "overlay" },
    { id: "s3", template: "lowerThird", start: 9.5, end: 12.5, title: "Анна Петрова", subtitle: "маркетолог, 10 лет опыта", icon: "briefcase", enter: "slide" },
    { id: "s4", template: "listReveal", start: 13, end: 18.5, title: "3 шага", layout: "fullscreen", items: [{ text: "Найдите боль клиента", at: 13.5 }, { text: "Покажите решение", at: 15 }, { text: "Дайте простой шаг", at: 16.5 }] },
    { id: "s5", template: "comparisonSplit", start: 19, end: 23, kind: "mistakeFix", left: { label: "Ошибка", text: "Говорить обо всём сразу" }, right: { label: "Решение", text: "Одна мысль в ролике" }, layout: "fullscreen", enter: "slide" },
    { id: "s6", template: "statCounter", start: 23.5, end: 27.5, value: 1200000, prefix: "", suffix: " ₽", label: "выручка по месяцам", chart: "bars", series: [300, 450, 700, 1200], seriesLabels: ["янв", "фев", "мар", "апр"], layout: "fullscreen" },
    { id: "s7", template: "lowerThird", start: 28, end: 31, title: "Подпишитесь", subtitle: "", icon: "heart", style: "badge" },
  ],
});
if (timeline.scenes.length !== 7) throw new Error(`timeline lost scenes: ${timeline.scenes.length}`);
const brandbook = patchBrandbook(PRESETS[0]!.brandbook, { format, motion: { enabled: true }, cuts: { removePauses: false }, look: { face: false } });
const keep = await computeKeep(src, brandbook);
const placed = placeScenes(timeline, keep, totalLength(keep));
let t0 = Date.now();
const motion = await renderMotion(out, placed, brandbook);
const motionMs = Date.now() - t0;
t0 = Date.now();
await render({ workDir: out, sourcePath: src, words, brandbook, keep, motion, fontsDir: new URL("../fonts", import.meta.url).pathname, outputPath: join(out, "result.mp4") });
const p = await probe(join(out, "result.mp4"));
console.log(JSON.stringify({ scenes: motion.length, motionMs, renderMs: Date.now() - t0, width: p.width, height: p.height, duration: p.duration }));
if (motion.length !== 7) throw new Error("not every scene was drawn");
// Contact sheet: one frame from the middle of each scene.
const sel = motion.map((m) => `between(t,${(m.t + m.dur * 0.7).toFixed(2)},${(m.t + m.dur * 0.7 + 0.034).toFixed(2)})`).join("+");
await runOk("ffmpeg", ["-y", "-hide_banner", "-i", join(out, "result.mp4"), "-vf", `select='${sel}',scale=-2:${format === "9:16" ? 640 : 360},tile=${format === "9:16" ? "7x1" : "4x2"}`, "-frames:v", "1", join(out, "sheet.png")], "sheet");
console.log(`sheet: ${join(out, "sheet.png")}`);
