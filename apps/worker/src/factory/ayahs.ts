import Anthropic from "@anthropic-ai/sdk";
import { cleanHadithPick, HADITH_PICK_SYSTEM, themeLines, type AiUsage, type FactoryQuote, type FactoryTheme } from "@montazher/shared";
import { fetchAyahs, namedHadiths, QuranError, sahihHadiths, type Env } from "./bridge.ts";
import type { Post } from "./db.ts";

/** What every step of «Контент-завод» that asks the AI needs: the ayahs of a post, the authentic hadiths to them, the AI itself. */
export const ai = (env: Env) => new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
export const aiModel = (env: Env) => env.CLAUDE_MODEL || "claude-opus-5-5";
/** The AI is busy (too many requests at once): the step waits this long and goes on, it is not a failure. */
export const BUSY_WAIT = 45;
export const busy = (e: unknown) => [429, 503, 529].includes(Number((e as { status?: unknown })?.status));
export const say = (e: unknown) => (e instanceof QuranError ? e.message : String((e as Error)?.message ?? e)).slice(0, 300);

/** The ayahs of the post: number, Arabic text and the translation of Kuliev. */
export async function postAyahs(env: Env, post: Pick<Post, "surah" | "from" | "to">): Promise<{ n: number; ar: string; tr: string }[]> {
  const list = await fetchAyahs([{ surah: post.surah, from: post.from, to: post.to }], "ru.kuliev", false, fetch, env.BUCKET);
  return list.map((a) => ({ n: Number(a.key.split(":")[1]), ar: a.ar, tr: a.tr ?? "" }));
}

/** Hadiths a post can hold in its set, and their letters together (a hadith of al-Bukhari may run to a page). */
const HADITHS_MAX = 12, HADITH_CHARS = 12_000;
/** Hadiths the AI looks through at once, and how much of each it reads. */
const HADITH_LOOK_MAX = 60, HADITH_LOOK_CHARS = 700;
/**
 * Of the linked hadiths the ones a commentary can stand on, and up to three more of al-Bukhari and Muslim the AI knows by
 * number (Mi 2026-12-22); the AI does not answer — the first ones stay.
 */
async function bestHadiths(env: Env, post: Pick<Post, "surah" | "from" | "to">, list: FactoryQuote[], theme?: FactoryTheme, spent?: (u: AiUsage) => void): Promise<FactoryQuote[]> {
  if (!env.ANTHROPIC_API_KEY) return list;
  const look = list.slice(0, HADITH_LOOK_MAX);
  try {
    const ayahs = await postAyahs(env, post);
    const res = await ai(env).messages.create({
      model: aiModel(env),
      max_tokens: 4000,
      output_config: { effort: "low" },
      system: [HADITH_PICK_SYSTEM, ...themeLines(theme)].join("\n"),
      messages: [{ role: "user", content: [`Сура ${post.surah}. Аяты:`, ...ayahs.map((a) => `${a.n}: ${a.tr}`), "", "Хадисы:", ...look.map((q, i) => `[${i + 1}] ${q.ru.slice(0, HADITH_LOOK_CHARS)}`)].join("\n") }],
    });
    spent?.(res.usage);
    const pick = cleanHadithPick(res.content.map((c) => (c.type === "text" ? c.text : "")).join(""), look.length);
    if (!pick) return list;
    const have = new Set(look.map((q) => q.id));
    const more = await namedHadiths(pick.more.filter((x) => !have.has(x.id)), fetch, env.BUCKET);
    return [...more.map((h) => ({ id: h.id, src: h.id, surah: post.surah, ayah: post.from, tag: "hadith" as const, ru: h.ru, translated: false })), ...pick.take.map((i) => look[i]!)];
  } catch (e) { console.error("factory hadith pick", `${post.surah}:${post.from}`, say(e)); return list; }
}
/** The authentic hadiths to the ayahs of the post; without access to them the post is made from the books alone. `spent`: what the AI that chose them used. */
export async function postHadiths(env: Env, post: Pick<Post, "surah" | "from" | "to">, theme?: FactoryTheme, spent?: (u: AiUsage) => void): Promise<FactoryQuote[]> {
  const ayahs = Array.from({ length: post.to - post.from + 1 }, (_, i) => post.from + i);
  const byAyah = new Map<number, FactoryQuote[]>();
  let next = 0, off = false;
  const worker = async () => {
    for (let i = next++; i < ayahs.length && !off; i = next++) {
      const a = ayahs[i]!;
      try { byAyah.set(a, (await sahihHadiths(env, post.surah, a, fetch, env.BUCKET)).map((h) => ({ id: h.id, src: h.id, surah: post.surah, ayah: a, tag: "hadith" as const, ru: h.ru, translated: false }))); }
      // Нет ключа или права: другие аяты спрашивать незачем. Сбой одного запроса остальным не мешает.
      catch (e) { if (e instanceof QuranError && /^qf_/.test(e.message)) off = true; console.error("factory hadith", `${post.surah}:${a}`, say(e)); }
    }
  };
  await Promise.all(Array.from({ length: 3 }, worker));
  // Один хадис бывает у нескольких аятов: остаётся у первого.
  const seen = new Set<string>();
  let chars = 0;
  const all = ayahs.flatMap((a) => byAyah.get(a) ?? []).filter((q) => !seen.has(q.id) && seen.add(q.id));
  return (await bestHadiths(env, post, all, theme, spent)).filter((q) => (chars += q.ru.length) <= HADITH_CHARS).slice(0, HADITHS_MAX);
}
