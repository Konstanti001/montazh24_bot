// Manual check: Arabic words and ligatures inside Russian subtitle text. Usage: node test/arabic-in-text.ts [outdir]
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PRESETS } from "@montazher/shared";
import { buildAss } from "../src/ass.ts";
import { runOk } from "../src/ffmpeg.ts";

const out = process.argv[2] ?? "/tmp/rt";
const fonts = new URL("../fonts", import.meta.url).pathname;
const b = PRESETS[0]!.brandbook;
const lines = [
  "Ибн Аббас сказал: شُهَدَآءَكُمُ своих свидетелей – ваших помощников.",
  "Пророк ﷺ сказал, а Абу Бакр ﵁ и Аиша ﵂ передали",
  "Мухаммад ﷺ и сподвижники (رضي الله عنهم) ﵃ ﵄ ﷽",
];
const words = [{ w: "тест", start: 0, end: 1 }, { w: "тест", start: 1, end: 2 }, { w: "тест", start: 2, end: 3 }];
const ass = buildAss(words, b, { to: "ru", lines: lines.map((text, i) => ({ start: i, end: i + 0.9, text })) });
await writeFile(join(out, "t.ass"), ass);
for (let i = 0; i < lines.length; i++) {
  await runOk("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=0x406080:s=1080x1920:d=3", "-ss", String(i + 0.5),
    "-vf", `ass=${join(out, "t.ass")}:fontsdir=${fonts}`, "-frames:v", "1", join(out, `line${i}.png`)], "frame");
}
console.log("ok", out);
