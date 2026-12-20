import Anthropic from "@anthropic-ai/sdk";
import {
  analysisBookInfo, analysisMessage, analysisRefs, cleanAnalysis, cleanBookText, expandAnalysisRefs, SURAH_AYAHS, SURAH_NAMES,
  type AnalysisBookId, type AnalysisSource,
} from "@montazher/shared";
import type { Env } from "../env.ts";
import { fetchAyahs, fetchTafsir, QuranError, sha16, type Store } from "./quran.ts";

/**
 * «Языковой разбор аята» (Mi 2026-12-20). One ayah at a time: the texts of the chosen books for the ayah go to the AI
 * with the prompt (Mi's own, or the starting one); the answer is kept in the shared base by prompt, books and ayah,
 * so the same request is made once for everyone. «Сделать заново» (`force`) asks again and replaces it.
 * «Далее» (Mi 2026-12-20, как в чате GPT): the analysis of the ayah before, if the shared base has it for the same prompt
 * and books, goes to the AI so it goes on from it. It is looked up by the server, never sent by the page.
 * Other ayahs the AI names as {{s:a}} are filled in from the source (the AI never types the Quran).
 */

/** Bumped when what the AI is given changes (the message, the cut of the books): the shared base then makes it again. */
const ANALYSIS_V = "a2";
/** Ayahs on each side the AI sees for the link (not analysed). */
const AROUND = 3;

/** Mi's own prompt, kept in his folder. */
export const analysisPromptKey = (uid: number) => `users/${uid}/quran/analysis-prompt.txt`;

export interface AnalysisResult {
  key: string; surah: number; ayah: number; surahName: string;
  /** The ayah and its translation as the source gives them (shown above the analysis). */
  ar: string; tr: string;
  text: string;
  /** The books that had a text for this ayah. */
  books: { id: AnalysisBookId; title: string }[];
  cached?: boolean;
}

export async function makeAnalysis(
  env: Env, a: { surah: number; ayah: number; books: AnalysisBookId[]; prompt: string; force?: boolean },
  f: typeof fetch = fetch, store?: Store,
): Promise<AnalysisResult> {
  const { surah, ayah, books, prompt } = a;
  const model = env.CLAUDE_MODEL || "claude-opus-5-5";
  const max = SURAH_AYAHS[surah - 1] ?? ayah;
  const list = await fetchAyahs([{ surah, from: Math.max(1, ayah - AROUND), to: Math.min(max, ayah + AROUND) }], "ru.kuliev", false, f, store);
  const all = list.map((x) => ({ n: Number(x.key.split(":")[1]), ar: x.ar, tr: x.tr }));
  const me = all.find((x) => x.n === ayah);
  if (!me?.ar) throw new QuranError("source_failed", 502, `${surah}:${ayah}`);
  const surahName = SURAH_NAMES[surah - 1] ?? String(surah);
  const base = { key: `${surah}:${ayah}`, surah, ayah, surahName, ar: me.ar, tr: me.tr };

  const keyOf = async (n: number) => `quran-cache/analysis/${ANALYSIS_V}/${await sha16(`${ANALYSIS_V}|${model}|${surah}:${n}|${books.join(",")}|${prompt}`)}.json`;
  const cacheKey = await keyOf(ayah);
  if (store && !a.force) {
    const hit = await store.get(cacheKey).then((o) => o?.json<Pick<AnalysisResult, "text" | "books">>()).catch(() => null);
    if (hit?.text) return { ...base, text: hit.text, books: hit.books ?? [], cached: true };
  }
  if (!env.ANTHROPIC_API_KEY) throw new QuranError("no_ai", 409);

  // Every book at once; a book the source has no text for (or that fails) is left out.
  const texts = await Promise.all(books.map(async (book) => {
    const raw = await fetchTafsir(book, surah, ayah, f, store, env).catch(() => "");
    return { book, text: cleanBookText(raw, analysisBookInfo(book).lang) };
  }));
  const sources: AnalysisSource[] = texts.filter((t) => t.text);
  if (!sources.length) throw new QuranError("analysis_no_books", 404, "В выбранных книгах нет текста к этому аяту.");

  // The analysis of the ayah before (same prompt and books), so this one goes on from it.
  const prev = store && ayah > 1
    ? await store.get(await keyOf(ayah - 1)).then((o) => o?.json<{ raw?: string; text?: string }>()).catch(() => null)
    : null;
  const prevText = prev?.raw || prev?.text || "";

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const res = await client.messages.create({
    model,
    max_tokens: 20000,
    output_config: { effort: "high" },
    system: prompt,
    messages: [{ role: "user", content: analysisMessage({ surah, surahName, ayah, ar: me.ar, tr: me.tr, around: all.filter((x) => x.n !== ayah), sources, ...(prevText ? { prev: { ayah: ayah - 1, text: prevText } } : {}) }) }],
  });
  if (res.stop_reason === "refusal") throw new QuranError("refused", 400);
  const raw = cleanAnalysis(res.content.map((c) => (c.type === "text" ? c.text : "")).join(""));
  if (!raw) throw new QuranError("analysis_failed", 502, "Разбор не получился. Попробуйте ещё раз.");
  // Other ayahs: their text and Kuliev's translation from the source, in place of the AI's references.
  const refs = analysisRefs(raw);
  const ayahMap = new Map<string, { ar: string; tr: string }>();
  if (refs.length) {
    const got = await fetchAyahs(refs, "ru.kuliev", false, f, store).catch(() => []);
    for (const x of got) ayahMap.set(x.key, { ar: x.ar, tr: x.tr });
  }
  const text = expandAnalysisRefs(raw, ayahMap);
  const used = sources.map((s) => ({ id: s.book, title: analysisBookInfo(s.book).title }));
  if (store) await store.put(cacheKey, JSON.stringify({ text, raw, books: used, prev: Boolean(prevText) }), { httpMetadata: { contentType: "application/json" } }).catch((e) => console.error("analysis keep failed", e));
  return { ...base, text, books: used };
}
