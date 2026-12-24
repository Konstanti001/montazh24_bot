import Anthropic from "@anthropic-ai/sdk";
import {
  STOCK_BANNED, dictQuery, parseMeaningReply, quranEstimateSec, resolveStockSource, shotsForPiece, stockSearchOf, tafsirSentences,
  type QuranAyah, type StockSource, type TextReelMedia,
} from "@montazher/shared";
import type { Env } from "../env.ts";
import { pexelsShots, pixabayShots, type Found } from "./textreels.ts";

/**
 * «По смыслу аятов» (Mi 2026-12-20): «если про горы, то горы надо ставить; про пчёл — пчелу; про облака — облака».
 * Each ayah (and each sentence of the tafsir) gets English search words from the model, kept in the shared base for
 * good (one ask per ayah for everyone); the stock shots found go under that very piece of the reel.
 */

/** Most tafsir sentences that get their own shot (a reel takes at most 30 stock shots). */
const MAX_TAFSIR_PIECES = 20;
const MAX_SHOTS = 30;
/** Ayahs in one request to the model: a long post goes in several parallel requests. */
export const AYAH_BATCH = 10;
/** Search results are kept 12 hours: a Pixabay link lives about a day. */
const FIND_TTL = 12 * 3600_000;

const qKey = (key: string) => `quran-cache/stock-q/${key.replace(":", "-")}.json`;
const tKey = (hash: string) => `quran-cache/stock-q/tafsir-${hash}.json`;

const SYSTEM =
  "You choose stock footage (Pexels, Pixabay) for a short vertical video of Quran recitation. For each numbered piece " +
  "(an ayah in Arabic with its Russian meaning, or a sentence of tafsir in Russian) give 2 English search queries of 1 to 3 " +
  "words. The first shows what the piece speaks of: the concrete things it names (mountains, bees, clouds, rain, sea, ships, " +
  "stars, moon, sun, night, camels, gardens, rivers, palm trees, fruit, earth, desert, fire, light). The second is a broader " +
  "nature scene in the same mood, in case the first finds nothing. When the piece is abstract (faith, a warning, a law, a " +
  "story), pick a calm nature scene that fits its meaning: a warning → dark storm clouds; mercy → gentle rain on green " +
  "leaves; the hereafter → sunrise over the horizon; guidance → sun rays through clouds; patience → a lone desert road; " +
  "the Kaaba or Masjid al-Haram → mecca kaaba. Never ask for people, faces, hands, crowds, prophets, angels, idols, " +
  "statues, crosses, churches, temples, alcohol, pigs, music or written text, and never the words Allah, God or Quran. " +
  'Return ONLY one JSON object: {"<id>": ["first query", "second query"], ...} with every id.';

/** Ask the model once for all the pieces; nothing on any failure (the dictionary then helps). */
async function askModel(env: Env, items: { id: string; text: string }[]): Promise<Record<string, string[]>> {
  if (!env.ANTHROPIC_API_KEY || !items.length) return {};
  try {
    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
    const res = await client.messages.create({
      model: env.CLAUDE_MODEL || "claude-opus-5-5",
      max_tokens: 6000,
      output_config: { effort: "low" },
      system: SYSTEM,
      messages: [{ role: "user", content: items.map((i) => `${i.id}: ${i.text}`).join("\n\n") }],
    }, { timeout: 90_000 });
    if (res.stop_reason === "refusal") return {};
    const reply = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    return parseMeaningReply(reply, items.map((i) => i.id));
  } catch (e) {
    console.error("stock meaning: model failed", e);
    return {};
  }
}

/** Search words for each ayah: the shared base, else the model (then kept), else the dictionary (not kept). */
export async function ayahQueries(env: Env, ayahs: Pick<QuranAyah, "key" | "ar" | "tr">[]): Promise<string[][]> {
  const keys = [...new Set(ayahs.map((a) => a.key))];
  const known = new Map<string, string[]>();
  await Promise.all(keys.map(async (k) => {
    const o = await env.BUCKET.get(qKey(k)).then((x) => x?.json<{ q?: unknown }>()).catch(() => null);
    if (o && Array.isArray(o.q) && o.q.length) known.set(k, o.q.filter((x): x is string => typeof x === "string"));
  }));
  const missing = keys.filter((k) => !known.has(k));
  if (missing.length) {
    const byKey = new Map(ayahs.map((a) => [a.key, a]));
    // По 10 аятов за раз и параллельно: на длинных постах завода (17–30 аятов) один большой запрос не успевал,
    // и слова не сохранялись (2026-12-20: в общей базе были только посты до 12 аятов).
    const parts: string[][] = [];
    for (let i = 0; i < missing.length; i += AYAH_BATCH) parts.push(missing.slice(i, i + AYAH_BATCH));
    const got = Object.assign({}, ...await Promise.all(parts.map((part) => askModel(env, part.map((k) => {
      const a = byKey.get(k)!;
      return { id: k, text: `${a.ar.slice(0, 700)}\n${a.tr.slice(0, 900)}` };
    }))))) as Record<string, string[]>;
    await Promise.all(Object.entries(got).map(async ([k, q]) => {
      known.set(k, q);
      await env.BUCKET.put(qKey(k), JSON.stringify({ q, at: Date.now() }), { httpMetadata: { contentType: "application/json" } }).catch(() => {});
    }));
  }
  return ayahs.map((a) => known.get(a.key) ?? (dictQuery(a.tr) ? [dictQuery(a.tr)!] : []));
}

async function sha(text: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].slice(0, 10).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Search words for each sentence of the tafsir (as the container begins a new shot), kept by the text's hash. */
export async function tafsirQueries(env: Env, text: string): Promise<string[][]> {
  const sentences = tafsirSentences(text).slice(0, MAX_TAFSIR_PIECES);
  if (!sentences.length) return [];
  const key = tKey(await sha(text));
  const hit = await env.BUCKET.get(key).then((x) => x?.json<{ q?: unknown }>()).catch(() => null);
  if (hit && Array.isArray(hit.q) && hit.q.length === sentences.length) return hit.q as string[][];
  const ids = sentences.map((_, k) => `t${k + 1}`);
  const got = await askModel(env, sentences.map((s, k) => ({ id: ids[k]!, text: s.slice(0, 500) })));
  const q = sentences.map((s, k) => got[ids[k]!] ?? (dictQuery(s) ? [dictQuery(s)!] : []));
  if (Object.keys(got).length) await env.BUCKET.put(key, JSON.stringify({ q, at: Date.now() }), { httpMetadata: { contentType: "application/json" } }).catch(() => {});
  return q;
}

/** One service's shots for a query, kept in the shared base for 12 hours (the same words come up again and again). */
async function findOn(env: Env, svc: "pixabay" | "pexels", q: string, vertical: boolean, noPeople: boolean): Promise<Found> {
  const key = `quran-cache/stock-find/${vertical ? "v" : "h"}-${svc}${noPeople ? "" : "-p"}-${q.replace(/[^a-z]+/g, "_").slice(0, 50)}.json`;
  const hit = await env.BUCKET.get(key).then((o) => o?.json<{ at: number; f: Found }>()).catch(() => null);
  if (hit && Date.now() - hit.at < FIND_TTL && hit.f) return hit.f;
  const f = svc === "pixabay"
    ? await pixabayShots(env, { q, category: "" }, 10, vertical, noPeople, STOCK_BANNED)
    : await pexelsShots(env, { q }, 10, vertical, noPeople, STOCK_BANNED);
  await env.BUCKET.put(key, JSON.stringify({ at: Date.now(), f }), { httpMetadata: { contentType: "application/json" } }).catch(() => {});
  return f;
}

export interface MeaningInput {
  ayahs: Pick<QuranAyah, "key" | "ar" | "tr">[];
  read: "ar" | "tr" | "both";
  speed: number;
  tafsirText?: string;
  source: StockSource;
  noPeople: boolean;
  /** Words for a piece with nothing found (the look's theme or the user's own words). */
  fallback: string;
}

/**
 * The shots of the reel by meaning, in the order of the reading: each carries `beat` (ayah i, tafsir sentence
 * `ayahs.length + k`) and its words. A long ayah gets one shot per 12 s; clips and photos take turns; no shot twice.
 */
export async function meaningMedia(env: Env, inp: MeaningInput, vertical: boolean): Promise<TextReelMedia[]> {
  const source = resolveStockSource(inp.source, { pixabay: Boolean(env.PIXABAY_API_KEY), pexels: Boolean(env.PEXELS_API_KEY) });
  if (!source) return [];
  const spare = stockSearchOf(inp.fallback), fallback = (spare.lang === "en" ? spare.q : spare.backup) || "nature landscape";
  const pieces: { beat: number; qs: string[]; n: number }[] = [];
  const aq = await ayahQueries(env, inp.ayahs);
  inp.ayahs.forEach((a, i) => pieces.push({ beat: i, qs: aq[i]!, n: shotsForPiece(quranEstimateSec([a], inp.read, inp.speed)) }));
  if (inp.tafsirText?.trim()) {
    const tq = await tafsirQueries(env, inp.tafsirText);
    tq.forEach((qs, k) => pieces.push({ beat: inp.ayahs.length + k, qs, n: 1 }));
  }
  // At most 30 shots: first one per piece, then the extra shots of long ayahs.
  if (pieces.reduce((s, p) => s + p.n, 0) > MAX_SHOTS) pieces.forEach((p) => { p.n = 1; });
  const use = pieces.slice(0, MAX_SHOTS);

  // Both services take turns by query; the other one is asked when the first finds nothing.
  const order = [...new Set(use.flatMap((p) => p.qs))];
  const memo = new Map<string, Promise<Found>>();
  const find = (q: string) => {
    let m = memo.get(q);
    if (!m) {
      const k = order.indexOf(q);
      const svcs: ("pixabay" | "pexels")[] = source === "both" ? (k % 2 ? ["pexels", "pixabay"] : ["pixabay", "pexels"]) : [source];
      m = (async () => {
        for (const s of svcs) {
          const f = await findOn(env, s, q, vertical, inp.noPeople).catch(() => ({ photos: [], clips: [] }) as Found);
          if (f.photos.length || f.clips.length) return f;
        }
        return { photos: [], clips: [] } as Found;
      })();
      memo.set(q, m);
    }
    return m;
  };
  // The first words of every piece are searched together, four at a time.
  const first = [...new Set(use.map((p) => p.qs[0]).filter((x): x is string => !!x))];
  for (let i = 0; i < first.length; i += 4) await Promise.all(first.slice(i, i + 4).map(find));

  const used = new Set<string>();
  const out: TextReelMedia[] = [];
  for (const p of use) {
    for (let s = 0; s < p.n; s++) {
      const clip = out.length % 2 === 0;
      let got: TextReelMedia | undefined;
      for (const q of [...p.qs, fallback]) {
        const f = await find(q);
        const list = clip ? [...f.clips, ...f.photos] : [...f.photos, ...f.clips];
        got = list.find((m) => !used.has(m.url));
        if (got) { got = { ...got, beat: p.beat, q }; break; }
      }
      if (!got) break;
      used.add(got.url);
      out.push(got);
    }
  }
  return out;
}
