/**
 * Готовые тексты «Тафсира» в описании роликов «Коран по темам» (Mi 2026-12-25): читает книги и пишет человек или ассистент,
 * а этот помощник сам вырезает арабские места, слово в слово, и сам берёт хадисы и аяты из источника.
 *
 *   node scripts/topic-tafsir.ts build [сура]…    data/topic-tafsir/*.txt → packages/shared/src/topic-tafsir/
 * Книги и хадисы берутся из сети один раз (~/.cache/tafsir-read); в облачной сессии нужен NODE_USE_ENV_PROXY=1.
 *
 * Тема в data/topic-tafsir/<сура>.txt: аяты и ступень лесенки, абзацы текста, под ними места, на которых он стоит. «78:2» —
 * к какому аяту место, «@1» — аят, под которым оно лежит в книге; строки < и > — первые и последние слова места (несколько
 * пар соединяются многоточием), ниже его перевод. Хадис и другой аят берутся целиком, без перевода (свой перевод хадиса ниже
 * нужен, только если в открытом сборнике русского текста нет, как у Абу Дауда, 5055, или он обрывается, как у Муслима, 12):
 *   === 78:1-5 quran
 *   Первый абзац.
 *
 *   Второй абзац.
 *   == quran:38:67-68 78:2
 *   == hadith:bukhari:103 78:2
 *   == ar-tafsir-al-tabari 78:2 @1
 *   < قال ابن زيد
 *   > لا يؤمنون به
 *   Перевод места.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { isQuoteBook, isTafsirStep, joinAyahs, proofInfo, topicKey, topicProblems, type TopicSource, type TopicText } from "../packages/shared/src/index.ts";
import { ruHadithRef } from "../apps/worker/src/lib/hadith.ts";
import { cached, oneLine, positionOf, textOf } from "./tafsir-source.ts";

const DATA = new URL("../data/topic-tafsir/", import.meta.url);
const OUT = new URL("../packages/shared/src/topic-tafsir/", import.meta.url);
const HADITHS = "https://raw.githubusercontent.com/fawazahmed0/hadith-api/1/editions";
const flat = (t: string) => t.replace(/<br\s*\/?>|\\n|\s+/gi, " ").replace(/ {2,}/g, " ").trim();

/** Another ayah (or several in a row) as the source gives it: the Uthmani text and the translation of meanings. */
async function ayahs(id: string): Promise<{ ru: string; ar: string }> {
  const [, s, a, b = a] = /^quran:(\d+):(\d+)(?:-(\d+))?$/.exec(id)!, list: { n: number; ar: string; tr: string }[] = [];
  for (let n = +a!; n <= +b!; n++) {
    const j = JSON.parse(await cached(`ayah__${s}_${n}.json`, [`https://api.alquran.cloud/v1/ayah/${s}:${n}/editions/quran-uthmani,ru.kuliev`])) as { data: { text: string }[] };
    list.push({ n, ar: flat(j.data[0]!.text), tr: flat(j.data[1]!.text) });
  }
  const { ar, tr } = joinAyahs(list);
  return { ru: tr, ar };
}
/** A hadith by its number in the collection, word for word (`ru` is empty where the open edition has no Russian text). The open editions of Muslim have their own numbers (`ruHadithRef`). */
async function hadith(id: string): Promise<{ ru: string; ar: string }> {
  const [, set = "", n = ""] = id.split(":"), ref = ruHadithRef(set, n);
  if (!ref) throw new Error(`нет хадиса ${id}`);
  const of = async (lang: string) => {
    const edition = ref.edition.replace(/^rus/, lang), j = JSON.parse(await cached(`${edition}__${ref.n}.json`, [`${HADITHS}/${edition}/${ref.n}.json`])) as { hadiths: { text: string }[] };
    if (!j.hadiths[0]?.text && lang !== "rus") throw new Error(`нет хадиса ${edition} ${ref.n}`);
    return flat(j.hadiths[0]?.text ?? "");
  };
  return { ru: await of("rus"), ar: (await of("ara")).replace(/\u200F/g, "") };
}

async function source(surah: number, block: string): Promise<TopicSource> {
  const [head = "", ...lines] = block.trim().split("\n");
  const m = /^(\S+) (\d+:\d+)(?: @(\d+))?$/.exec(head.trim());
  if (!m) throw new Error(`не разобрано «${head}»`);
  const [, book, k, file] = m as unknown as [string, string, string, string | undefined], proof = proofInfo(book);
  if (proof?.kind === "quran") return { k, book, ...(await ayahs(book)) };
  if (proof) { const h = await hadith(book); return { k, book, ru: lines.join(" ").trim() || h.ru, ar: h.ar }; }
  if (!isQuoteBook(book)) throw new Error(`нет книги ${book}`);
  const text = await textOf(book, surah, Number(file ?? k.split(":")[1])), pairs: [string, string][] = [], ru: string[] = [];
  for (const l of lines) {
    if (l.startsWith("< ")) pairs.push([l.slice(2).trim(), ""]);
    else if (l.startsWith("> ") && pairs.length) pairs[pairs.length - 1]![1] = l.slice(2).trim();
    else ru.push(l.trim());
  }
  let from = 0;
  const ar = pairs.map(([a, b]) => {
    const start = from + positionOf(text.slice(from), a), end = start + (b ? positionOf(text.slice(start), b, true, 0) : 0);
    if (end <= start) throw new Error(`${book} ${k}: нет конца места «${a}»`);
    from = end;
    return oneLine(text.slice(start, end));
  });
  return { k, book, ru: ru.join(" ").trim(), ar: ar.join(" … ") };
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd !== "build") console.log("build: см. начало файла");
else {
  const all = readdirSync(DATA).map((f) => /^(\d+)\.txt$/.exec(f)?.[1]).filter((x) => x !== undefined).map(Number).sort((a, b) => a - b);
  let bad = 0;
  for (const surah of args.length ? args.map(Number) : all) {
    const texts: TopicText[] = [];
    for (const block of readFileSync(new URL(`${surah}.txt`, DATA), "utf8").split(/^=== /m).slice(1)) {
      const [head = "", ...rest] = block.split("\n"), m = /^(\d+):(\d+)(?:-(\d+))? (\w+)$/.exec(head.trim());
      const [text = "", ...places] = rest.join("\n").split(/^== /m);
      try {
        if (!m || +m[1]! !== surah || !isTafsirStep(m[4])) throw new Error("не разобран заголовок");
        const t: TopicText = { surah, from: +m[2]!, to: +(m[3] ?? m[2]!), step: m[4], text: text.trim().replace(/\n{3,}/g, "\n\n"), sources: [] };
        for (const p of places) t.sources.push(await source(surah, p));
        for (const x of topicProblems(t)) { bad++; console.log(`${head}: ${x}`); }
        texts.push(t);
      } catch (e) { bad++; console.log(`${head}: ${(e as Error).message}`); }
    }
    texts.sort((a, b) => a.from - b.from);
    writeFileSync(new URL(`${surah}.ts`, OUT), `// Собрано из data/topic-tafsir/${surah}.txt: правьте там, потом node scripts/topic-tafsir.ts build ${surah}\nimport type { TopicText } from "../topic-tafsir.ts";\n\nexport const TEXTS: TopicText[] = ${JSON.stringify(texts, null, 1)};\n`);
    console.log(`сура ${surah}: ${texts.map((t) => `${topicKey(t)} ${t.step}, ${t.text.length} знаков`).join("; ")}`);
  }
  // Only what is already built: the list is imported by this very script.
  const built = all.filter((s) => existsSync(new URL(`${s}.ts`, OUT)));
  writeFileSync(new URL("index.ts", OUT), `// Собрано scripts/topic-tafsir.ts\nimport type { TopicText } from "../topic-tafsir.ts";\n${built.map((s) => `import { TEXTS as S${s} } from "./${s}.ts";\n`).join("")}\nexport const TOPIC_TEXTS: Record<string, TopicText> = Object.fromEntries([${built.map((s) => `...S${s}`).join(", ")}].map((t) => [\`\${t.surah}:\${t.from}-\${t.to}\`, t]));\n`);
  process.exitCode = bad ? 1 : 0;
}
