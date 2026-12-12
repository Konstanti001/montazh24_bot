// Проверенная вручную разбивка аятов (data/quran-splits/NNN.txt) → packages/shared/src/quran-checked.ts.
// Текст Корана и перевод сюда не переписываются: в файле только число слов в каждой части, а сами слова берутся из
// источника (alquran.cloud: quran-uthmani + ru.kuliev), как в приложении. Так текст нельзя случайно исказить.
//   node scripts/quran-splits.ts            — сверить с источником и записать quran-checked.ts
//   node scripts/quran-splits.ts --show 2   — показать суру по частям (проверенные и черновик для остальных)
// Сети нужен прокси: NODE_USE_ENV_PROXY=1 в облачной сессии.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { arabicWords, ayahTextSum, checkedSplit, splitAyah, stripBasmala } from "../packages/shared/src/quran.ts";

const dir = new URL("../data/quran-splits/", import.meta.url);
const norm = (s: string) => s.trim().split(/\s+/).join(" ");
/** `kinds[k]`: between phrase k and k+1 — "|" the sentence ends there, "+" a phrase inside the sentence. */
type Line = { key: string; ar: number[]; tr: number[]; kinds: string; note: string };

export function parseSplits(text: string): Line[] {
  return text.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")).map((l) => {
    const [body, ...note] = l.split("#");
    const m = /^(\d+:\d+)\s+([\d+|]+)\s+([\d+|]+)$/.exec(body!.trim());
    if (!m) throw new Error(`плохая строка: ${l}`);
    const nums = (s: string) => s.split(/[+|]/).map(Number);
    const kinds = (s: string) => s.replace(/\d/g, "");
    const r = { key: m[1]!, ar: nums(m[2]!), tr: nums(m[3]!), kinds: kinds(m[2]!), note: note.join("#").trim() };
    if (r.ar.length !== r.tr.length || [...r.ar, ...r.tr].some((n) => !(n > 0))) throw new Error(`${r.key}: части не совпадают`);
    if (kinds(m[3]!) !== r.kinds) throw new Error(`${r.key}: «|» и «+» в арабском и переводе стоят по-разному`);
    return r;
  });
}

async function source(ed: string, surah: number): Promise<string[]> {
  const r = await fetch(`https://api.alquran.cloud/v1/surah/${surah}/${ed}`);
  if (!r.ok) throw new Error(`${ed} ${surah}: ${r.status}`);
  return ((await r.json()) as { data: { ayahs: { text: string }[] } }).data.ayahs.map((a) => a.text.trim());
}

async function surahText(surah: number) {
  const [ar, tr] = await Promise.all([source("quran-uthmani", surah), source("ru.kuliev", surah)]);
  return ar.map((a, i) => ({ key: `${surah}:${i + 1}`, ar: norm(stripBasmala(a, surah, i + 1)), tr: norm(tr[i]!) }));
}

const fileOf = (surah: number) => new URL(`${String(surah).padStart(3, "0")}.txt`, dir);
const read = (surah: number) => { try { return parseSplits(readFileSync(fileOf(surah), "utf8")); } catch (e) { if ((e as { code?: string }).code === "ENOENT") return []; throw e; } };

if (import.meta.main) {
  const show = process.argv.indexOf("--show");
  if (show > 0) {
    const surah = Number(process.argv[show + 1]);
    const lines = new Map(read(surah).map((l) => [l.key, l]));
    for (const a of await surahText(surah)) {
      const l = lines.get(a.key);
      const p = l ? checkedSplit(a.key, a.ar, a.tr, "phrases")! : splitAyah(a.ar, a.tr);
      const counts = l ? `${l.ar.join("+")}  ${l.tr.join("+")}  ${l.kinds}` : `${p.ar.map((x) => arabicWords(x).length).join("+")}  ${p.tr.map((x) => x.split(" ").length).join("+")}`;
      console.log(`=== ${a.key}  ${counts}  ${l ? "проверено" : "черновик"}${l?.note ? `  # ${l.note}` : ""}`);
      p.ar.forEach((x, i) => console.log(`${i + 1}. ${x}\n   ${p.tr[i]}`));
    }
  } else {
    const out: string[] = [];
    for (const f of readdirSync(dir).filter((f) => /^\d{3}\.txt$/.test(f)).sort()) {
      const surah = Number(f.slice(0, 3));
      const text = new Map((await surahText(surah)).map((a) => [a.key, a]));
      for (const l of read(surah)) {
        const a = text.get(l.key);
        if (!a) throw new Error(`${l.key}: нет такого аята в ${f}`);
        const aw = arabicWords(a.ar).length, rw = a.tr.split(" ").length;
        const sum = (xs: number[]) => xs.reduce((x, y) => x + y, 0);
        if (sum(l.ar) !== aw) throw new Error(`${l.key}: в арабском ${aw} слов, а в строке ${sum(l.ar)}`);
        if (sum(l.tr) !== rw) throw new Error(`${l.key}: в переводе ${rw} слов, а в строке ${sum(l.tr)}`);
        out.push(`  "${l.key}": ${JSON.stringify([ayahTextSum(a.ar, a.tr), l.ar, l.tr, l.kinds])},`);
      }
    }
    writeFileSync(new URL("../packages/shared/src/quran-checked.ts", import.meta.url), `// Создано scripts/quran-splits.ts из data/quran-splits/*.txt, руками не править.
/**
 * Разбивка аятов, проверенная вручную: «сура:аят» → [отпечаток текста, слов во фразах арабского, слов во фразах
 * перевода, между фразами: «|» конец предложения, «+» фраза внутри предложения].
 */
export const CHECKED_SPLITS: Record<string, [string, number[], number[], string]> = {
${out.join("\n")}
};
`);
    console.log(`записано аятов: ${out.length}`);
  }
}
