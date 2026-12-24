// Manual check: the decorated ways to write the surah and ayah label («Нумерация») as libass draws them in a reel.
// Usage: node test/label-decor.ts [outdir] [look] [surah:ayah]   → <outdir>/<format>.png (the top of the frame with the label)
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ayahLabel, ayahRangeLabel, labelDecorStyle, LABEL_DECOR_FORMATS, parseBrandbook, patchBrandbook, QURAN_PIN_LOOKS } from "@montazher/shared";
import { buildAss } from "../src/ass.ts";
import { runOk } from "../src/ffmpeg.ts";

const out = process.argv[2] ?? "/tmp/label-decor", lookId = process.argv[3] ?? "kino", key = process.argv[4] ?? "78:1";
const fonts = new URL("../fonts", import.meta.url).pathname;
await mkdir(out, { recursive: true });
const look = QURAN_PIN_LOOKS.find((l) => l.id === lookId)!;
const base = patchBrandbook(parseBrandbook({}), { subtitles: { ...look.style, wordsOnScreen: 1 } as never });
const words = [{ w: "عَمَّ", start: 0, end: 1 }, { w: "يَتَسَآءَلُونَ", start: 1, end: 2 }];
for (const fmt of ["name", ...LABEL_DECOR_FORMATS] as const) {
  const b = { ...base, subtitles: { ...base.subtitles, label: labelDecorStyle(base.subtitles.label, fmt) } };
  const ass = buildAss(words, b, undefined, { fit: true, labels: [{ text: ayahLabel(key, fmt), start: 0, end: 1 }, { text: ayahRangeLabel(key, key.replace(/\d+$/, (a) => String(Number(a) + 4)), fmt), start: 1, end: 2 }] });
  await writeFile(join(out, `${fmt}.ass`), ass);
  for (const [at, name] of [[0.5, fmt], [1.5, `${fmt}-range`]] as const) {
    await runOk("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=0x2f3b30:s=1080x1920:d=2", "-ss", String(at),
      "-vf", `ass=${join(out, `${fmt}.ass`)}:fontsdir=${fonts}`, "-frames:v", "1", join(out, `${name}.png`)], "frame");
  }
}
console.log("ok", out);
