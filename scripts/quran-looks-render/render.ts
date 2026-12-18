// Кадр вида Корана настоящим libass, как в ролике: аят (первый кусок «в одну строку»), перевод, подпись суры и аята,
// имя чтеца, «Тема», вид кадра (цвет, виньетка, зерно, затемнение) — для проверки типографики до выпуска.
//   NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt \
//   node scripts/quran-looks-render/render.ts <папка с фоном id.jpg> <куда> <ключ аята, 2:153> [id вида ...] [--title "Заголовок"] [--topic] [--format 4:5]
// --topic: «Тема» во всех видах (как при включённом тумблере «Тема»), не только в видах с темой.
// Фон вида — файл <id>.jpg в папке (иначе серый). Нужен ffmpeg с libass.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { ayahLabel, frameSize, mushafText, parseBrandbook, patchBrandbook, QURAN_PIN_LOOKS, RUKU_NAMES_RU, rukuOf, splitAyah, stripBasmala } from "../../packages/shared/src/index.ts";
import { buildAss } from "../../media-engine/src/ass.ts";
import { gradeFilter, lookChain } from "../../media-engine/src/textreel.ts";

const args = process.argv.slice(2);
const ti = args.indexOf("--title");
const heading = ti >= 0 ? args.splice(ti, 2)[1]! : "";
const tp = args.indexOf("--topic");
const allTopics = tp >= 0 && !!args.splice(tp, 1).length;
const fi = args.indexOf("--format");
const format = fi >= 0 ? args.splice(fi, 2)[1]! : "9:16";
const [bgDir = "", out = "/tmp/looks", key = "2:153", ...ids] = args;
mkdirSync(out, { recursive: true });
const root = path.join(path.dirname(new URL(import.meta.url).pathname), "../..");
const fonts = path.join(root, "media-engine/fonts");
// Те же виды кадра, что у страницы (BG_LOOKS в quran.js): цвет и его сила, виньетка, зерно.
const BG = { cinema: ["cinema", 60, 40, true], clean: ["none", 0, 15, false], warm: ["warm", 70, 35, true], night: ["night", 65, 60, true], bw: ["bw", 100, 50, true] } as const;

const [s, a] = key.split(":").map(Number) as [number, number];
const get = async (ed: string) => (await (await fetch(`https://api.alquran.cloud/v1/ayah/${key}/${ed}`)).json()).data.text as string;
const [ar, tr] = await Promise.all([get("quran-uthmani"), get("ru.kuliev")]);
const sp = splitAyah(stripBasmala(ar, s, a), tr, undefined, key, "lines");
const last = sp.ar.length === 1;
const arText = sp.ar[0]!.split(/\s+/).map(mushafText).join(" ") + (last ? ` ۝${String(a).replace(/\d/g, (d) => String.fromCharCode(0x0660 + Number(d)))}` : "");
const trText = sp.tr[0] ?? tr;
const topic = RUKU_NAMES_RU[rukuOf(s, a) - 1] ?? "";
const end = 4;

for (const l of QURAN_PIN_LOOKS.filter((x) => !ids.length || ids.includes(x.id))) {
  const b = patchBrandbook(parseBrandbook({ format }), { subtitles: { ...l.style, wordsOnScreen: 1, ...(l.page.numMark ? { numMark: l.page.numMark } : {}) } as never });
  const labels = [
    ...(l.page.label ? [{ text: ayahLabel(key, l.page.label), start: 0, end }] : []),
    ...(l.page.reciter ? [{ text: l.style.reciter.lang === "ru" ? "Мишари Рашид аль-Афаси" : "مشاري العفاسي", start: 0, end, kind: "reciter" as const }] : []),
    ...(heading ? [{ text: heading, start: 0, end, big: true }] : []),
    ...(l.page.topic || allTopics ? [{ text: topic, start: 0, end, kind: "topic" as const }] : []),
  ];
  const ass = buildAss([{ w: arText, start: 0.1, end: end - 0.1 }], b, { to: "ru", lines: [{ text: trText, start: 0.1, end: end - 0.1 }] }, { fit: true, labels });
  const { w: fw, h: fh } = frameSize(b);
  const assPath = path.join(out, `${l.id}.ass`);
  writeFileSync(assPath, ass);
  const [grade, amt, vig, grain] = BG[l.page.bgLook];
  const bg = path.join(bgDir, `${l.id}.jpg`);
  const chain = [
    `scale=${fw}:${fh}:force_original_aspect_ratio=increase,crop=${fw}:${fh}`,
    gradeFilter(grade, amt),
    lookChain({ vignette: vig, grain, dim: l.page.dim }, "x", "y")?.replace(/^\[x\]|\[y\]$/g, ""),
    `ass=${assPath}:fontsdir=${fonts}`,
  ].filter(Boolean).join(",");
  const input = existsSync(bg) ? ["-loop", "1", "-i", bg] : ["-f", "lavfi", "-i", `color=c=0x555555:s=${fw}x${fh}`];
  // The frame at 2 s, when every fade-in is over.
  execFileSync("ffmpeg", ["-v", "error", "-y", ...input, "-vf", chain, "-ss", "2", "-frames:v", "1", path.join(out, `${l.id}${heading ? "-title" : ""}${allTopics ? "-topic" : ""}${format !== "9:16" ? `-${format.replace(":", "x")}` : ""}.png`)], { stdio: "inherit" });
  console.log(l.id, "→", path.join(out, `${l.id}.png`), "| тема:", topic);
}
