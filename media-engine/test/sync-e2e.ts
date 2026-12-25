// Проверка «звук не уходит от картинки» после вырезки пауз, на настоящем монтаже (без сети и распознавания).
// Исходник: каждую секунду белая вспышка на один кадр и щелчок в ту же секунду. Режем его на сотню кусков с краями
// не по кадрам, как режет паузы настоящая речь, собираем ролик и меряем в нём, где вспышки и где щелчки.
// Раньше картинка резалась по кадрам, звук по своим отрезкам, и к концу ролика щелчок уходил от вспышки на 0,1 с.
//   node test/sync-e2e.ts
import { mkdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { parseBrandbook } from "@montazher/shared";
import { runOk } from "../src/ffmpeg.ts";
import { render } from "../src/pipeline.ts";

const out = new URL("./out-sync", import.meta.url).pathname;
await mkdir(out, { recursive: true });
const src = join(out, "source.mp4"), result = join(out, "result.mp4");
const D = 100;
await runOk("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", `color=c=black:s=180x320:r=30:d=${D}`,
  "-f", "lavfi", "-i", `aevalsrc='0.8*sin(1000*2*PI*t)*lt(mod(t,1),0.02)':s=48000:d=${D}`,
  "-vf", "drawbox=c=white:t=fill:enable='lt(mod(t,1),0.03)'", "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", "-b:a", "128k", src], "исходник");

// Кусок вокруг каждой секунды: начало и конец в случайных долях секунды, не на сетке кадров.
let seed = 7;
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const keep = [];
for (let k = 1; k < D - 1; k++) keep.push({ start: k - 0.3 + rnd() * 0.12, end: k + 0.2 + rnd() * 0.12 });

const brandbook = parseBrandbook({
  cuts: { removePauses: true, zoom: { mode: "none" } }, subtitles: { enabled: false }, audio: { cleanVoice: false },
  look: { color: "none", autoLight: false, face: false, transitions: "none" }, motion: { enabled: false }, extras: { emoji: false, sfx: false, broll: false },
});
const t0 = Date.now();
await render({ workDir: out, sourcePath: src, words: [], keep, brandbook, fontsDir: new URL("../fonts", import.meta.url).pathname, outputPath: result });

// Вспышки: средняя яркость каждого кадра (кадр ужат до одной точки). Щелчки: первый громкий отсчёт после тишины.
const gray = execFileSync("ffmpeg", ["-v", "error", "-i", result, "-vf", "scale=1:1,format=gray", "-f", "rawvideo", "-"], { maxBuffer: 1 << 26 });
const flashes: number[] = [];
for (let i = 0; i < gray.length; i++) if (gray[i]! > 100 && !(i > 0 && gray[i - 1]! > 100)) flashes.push(i / 30);
const pcm = execFileSync("ffmpeg", ["-v", "error", "-i", result, "-ac", "1", "-ar", "48000", "-f", "s16le", "-"], { maxBuffer: 1 << 28 });
let peak = 0;
for (let i = 0; i + 1 < pcm.length; i += 2) peak = Math.max(peak, Math.abs(pcm.readInt16LE(i)));
const clicks: number[] = [];
for (let i = 0, quietTill = -1; i + 1 < pcm.length; i += 2) {
  if (Math.abs(pcm.readInt16LE(i)) < peak * 0.3) continue;
  const n = i / 2;
  if (n > quietTill) clicks.push(n / 48000);
  quietTill = n + 48000 * 0.2;
}
if (flashes.length !== keep.length || clicks.length !== keep.length) throw new Error(`в ролике ${flashes.length} вспышек и ${clicks.length} щелчков, а кусков ${keep.length}`);
const off = flashes.map((f, i) => clicks[i]! - f);
const min = Math.min(...off), max = Math.max(...off);
console.log(JSON.stringify({ renderMs: Date.now() - t0, cuts: keep.length - 1, firstMs: Math.round(off[0]! * 1000), lastMs: Math.round(off[off.length - 1]! * 1000), minMs: Math.round(min * 1000), maxMs: Math.round(max * 1000) }));
// Допуск: полкадра в любую сторону и не больше 10 мс разброса за весь ролик (раньше разброс был больше 100 мс).
if (Math.abs(min) > 0.017 || Math.abs(max) > 0.017 || max - min > 0.01) throw new Error(`звук уходит от картинки: от ${Math.round(min * 1000)} до ${Math.round(max * 1000)} мс`);
console.log("SYNC OK");
