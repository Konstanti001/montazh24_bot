import type Anthropic from "@anthropic-ai/sdk";
import {
  aiCost, bookAyahRefs, booksOn, CHECKER_SCHEMA, CHECKER_SYSTEM, checkerUser, cleanBookText, joinAyahs, readChecker, readWriter, stepsOn, SURAH_AYAHS, topicProblems, WRITER_SCHEMA, writerMaterial, writerPieces, writerRepair,
  writerSystem, writerTask, type AiUsage, type BookText, type PassedStep, type TafsirSettings, type TafsirStep, type TopicPlace, type TopicText, type WriterAyah, type WriterMaterial,
} from "@montazher/shared";
import { ai, aiModel, busy, postHadiths, say } from "./ayahs.ts";
import { arHadith, fetchAyahs, fetchTafsir, QuranError, type Env } from "./bridge.ts";

/**
 * «ИИ пишет тафсир темы» (Mi 2026-12-25): the asking itself; what is asked and how the answer is read is in
 * `topic-write.ts` of the shared package. The writer reads the Arabic books once, its answer is checked by the program
 * (every place is cut from the book, every ayah is word for word) and read by a second reader beside the places. What they
 * find goes back to the writer; a text that is still doubtful after that is not given to anyone.
 */

/** Books are read this many at once; no more texts than this for one topic (a Worker has a limit of requests per run). */
const READERS = 8, TEXTS_MAX = 260;
/** Other ayahs shown to the writer: how many, and how long one may be. */
const OTHERS_MAX = 20, OTHER_CHARS = 420;
const HADITHS_SHOWN = 8;
/** The writer's first answer and at most two corrections. */
const ROUNDS = 3;

async function readBooks(env: Env, at: TopicPlace, s: TafsirSettings): Promise<BookText[]> {
  const asks = booksOn(s).flatMap((book) => Array.from({ length: at.to - at.from + 1 }, (_, i) => ({ book, ayah: at.from + i }))).slice(0, TEXTS_MAX);
  const texts = new Array<string>(asks.length).fill("");
  let next = 0, failed = 0, why: unknown;
  await Promise.all(Array.from({ length: READERS }, async () => {
    for (let i = next++; i < asks.length; i = next++) {
      const { book, ayah } = asks[i]!;
      try { texts[i] = cleanBookText(await fetchTafsir(book, at.surah, ayah, fetch, env.BUCKET), "ar"); }
      // A book that says nothing of this ayah apart is not a failure.
      catch (e) { if (!(e instanceof QuranError && e.code === "no_tafsir")) { failed++; why = e; } }
    }
  }));
  if (failed > asks.length / 3) throw new Error(`книги не ответили: ${say(why)}`);
  return asks.flatMap((x, i) => (texts[i] ? [{ ...x, text: texts[i]! }] : []));
}

/** Other ayahs by their keys («38:67-68»), as the source gives them; those too long for a short text are left out. */
async function otherAyahs(env: Env, keys: readonly string[]): Promise<WriterAyah[]> {
  const at = keys.map((k) => { const [s, a] = k.split(":"), [from, to = from] = a!.split("-").map(Number); return { key: k, surah: Number(s), from: from!, to: to! }; });
  if (!at.length) return [];
  const list = await fetchAyahs(at.map(({ surah, from, to }) => ({ surah, from, to })), "ru.kuliev", false, fetch, env.BUCKET);
  let i = 0;
  return at.flatMap(({ key, from, to }) => {
    const x = joinAyahs(list.slice(i, i += to - from + 1).map((a, k) => ({ n: from + k, ar: a.ar, tr: a.tr ?? "" })));
    return x.tr && x.tr.length <= OTHER_CHARS ? [{ key, ...x }] : [];
  });
}

/** Everything the writer reads about the topic. */
export async function topicMaterial(env: Env, at: TopicPlace, name: string, s: TafsirSettings, step: TafsirStep | null, spent: (u: AiUsage) => void): Promise<WriterMaterial> {
  // The neighbours of the topic tell which lines of a book are about it and which are not.
  const from = Math.max(1, at.from - 10), to = Math.min(SURAH_AYAHS[at.surah - 1]!, at.to + 20);
  const [near, texts, hadiths] = await Promise.all([
    fetchAyahs([{ surah: at.surah, from, to }], "ru.kuliev", false, fetch, env.BUCKET).then((l) => l.map((a, i) => ({ n: from + i, ar: a.ar, tr: a.tr ?? "" }))),
    readBooks(env, at, s),
    // Choosing hadiths asks the AI too: only when the ladder has their step.
    (step ? step === "sunna" : stepsOn(s).includes("sunna")) ? postHadiths(env, at, { from: at.from, to: at.to, title: name, focus: "", wide: false }, spent) : [],
  ]);
  if (!texts.length) throw new Error("в выбранных книгах к этим аятам ничего нет");
  const pieces = writerPieces(texts, at, near);
  const keys = [...new Set(pieces.flatMap((p) => bookAyahRefs(p.seen.map((i) => p.lines[i]!.show).join("\n"), at)))].slice(0, OTHERS_MAX);
  const [others, ar] = await Promise.all([
    otherAyahs(env, keys).catch((e) => { console.error("tafsir ayahs", `${at.surah}:${at.from}`, say(e)); return []; }),
    Promise.all(hadiths.slice(0, HADITHS_SHOWN).map((h) => arHadith(h.id, fetch, env.BUCKET))),
  ]);
  // A hadith without its Arabic can't be shown to someone who asks where it is taken from.
  return { at, name, ayahs: near.filter((a) => a.n >= at.from && a.n <= at.to), pieces, others, hadiths: hadiths.slice(0, HADITHS_SHOWN).flatMap((h, i) => (ar[i] ? [{ id: h.id, ru: h.ru, ar: ar[i]! }] : [])) };
}

export interface Written {
  /** Null: the books hold nothing for the steps asked for. */
  t: TopicText | null;
  passed: PassedStep[];
  /** In dollars; null: the price of the model is not known. */
  cost: number | null;
}
/** The text could not be made; `cost` was spent all the same. */
export class NotWritten extends Error {
  cost: number | null;
  constructor(message: string, cost: number | null) { super(message); this.cost = cost; }
}

/** `stage`: for the page that waits. Throws `NotWritten`, or the AI's own «too many requests» (the caller asks again in a minute). */
export async function writeTopic(env: Env, at: TopicPlace, name: string, s: TafsirSettings, step: TafsirStep | null = null, stage: (x: "writing" | "checking") => Promise<void> = async () => undefined): Promise<Written> {
  const model = aiModel(env);
  let cost: number | null = 0;
  const spent = (u: AiUsage) => { const c = aiCost(model, u); cost = c === null || cost === null ? null : cost + c; };
  const ask = async (system: string, schema: Record<string, unknown>, messages: Anthropic.MessageParam[]) => {
    const res = await ai(env).messages.create({ model, max_tokens: 16000, output_config: { effort: "medium", format: { type: "json_schema", schema } }, system, messages });
    spent(res.usage);
    if (res.stop_reason === "refusal") throw new Error("ИИ отказался отвечать");
    if (res.stop_reason === "max_tokens") throw new Error("ответ ИИ не уместился");
    return { content: res.content, text: res.content.map((c) => (c.type === "text" ? c.text : "")).join("") };
  };
  try {
    const m = await topicMaterial(env, at, name, s, step, spent);
    // The books are the big part and the same for every step and style: the corrections, and another step asked for in the
    // next minutes, read them from the cache.
    const messages: Anthropic.MessageParam[] = [{ role: "user", content: [
      { type: "text", text: writerMaterial(m), cache_control: { type: "ephemeral" } },
      { type: "text", text: writerTask(s, step) },
    ] }];
    let problems: string[] = [];
    for (let round = 0; round < ROUNDS; round++) {
      await stage("writing");
      const a = await ask(writerSystem(), WRITER_SCHEMA, messages), r = readWriter(a.text, m);
      if (r.none) return { t: null, passed: r.passed, cost };
      if (r.t && step && r.t.step !== step) r.t.step = step;
      problems = [...r.problems, ...(r.t ? topicProblems(r.t) : [])];
      if (r.t && !problems.length) await stage("checking");
      if (r.t && !problems.length) problems = readChecker((await ask(CHECKER_SYSTEM, CHECKER_SCHEMA, [{ role: "user", content: checkerUser(r.t, m.ayahs) }])).text);
      if (r.t && !problems.length) return { t: r.t, passed: r.passed, cost };
      messages.push({ role: "assistant", content: a.content }, { role: "user", content: writerRepair(problems) });
    }
    throw new Error(`текст не прошёл сверку с книгами: ${problems[0] ?? ""}`);
  } catch (e) {
    if (busy(e)) throw e;
    throw new NotWritten(say(e), cost);
  }
}
