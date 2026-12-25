import Anthropic from "@anthropic-ai/sdk";
import {
  ayahPlaces, basmalaScene, STOCK_BANNED, dictQuery, frameId, parseMeaningReply, quranEstimateSec, resolveStockSource, shotPlace, shotsForPiece, stockHost, stockSearchOf, tafsirSentences,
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

/** A Pixabay photo kept before the frames got their numbers: such a result is searched for again. */
const unnumbered = (f: Found) => f.photos.some((m) => !m.id && stockHost(m.url) === "pixabay");
/** One service's shots for a query, kept in the shared base for 12 hours (the same words come up again and again). */
async function findOn(env: Env, svc: "pixabay" | "pexels", q: string, vertical: boolean, noPeople: boolean, page = 1): Promise<Found> {
  const key = `quran-cache/stock-find/${vertical ? "v" : "h"}-${svc}${noPeople ? "" : "-p"}-${q.replace(/[^a-z]+/g, "_").slice(0, 50)}${page > 1 ? `-${page}` : ""}.json`;
  const hit = await env.BUCKET.get(key).then((o) => o?.json<{ at: number; f: Found }>()).catch(() => null);
  if (hit && Date.now() - hit.at < FIND_TTL && hit.f && !unnumbered(hit.f)) return hit.f;
  const f = svc === "pixabay"
    ? await pixabayShots(env, { q, category: "" }, 10, vertical, noPeople, STOCK_BANNED, page)
    : await pexelsShots(env, { q }, 10, vertical, noPeople, STOCK_BANNED, page);
  await env.BUCKET.put(key, JSON.stringify({ at: Date.now(), f }), { httpMetadata: { contentType: "application/json" } }).catch(() => {});
  return f;
}
const NONE: Found = { photos: [], clips: [] };
/** How far «Обновить» goes for the same words when their frames are used up. */
const MORE_PAGES = 3;

export interface MeaningInput {
  ayahs: Pick<QuranAyah, "key" | "ar" | "tr">[];
  read: "ar" | "tr" | "both";
  speed: number;
  tafsirText?: string;
  source: StockSource;
  noPeople: boolean;
  /** Words for a piece with nothing found (the look's theme or the user's own words). */
  fallback: string;
  /** The frames that stand at their places already (`placedMedia`): the search only fills the others. */
  placed?: ReadonlyMap<string, TextReelMedia>;
  /** Stock frames the person turned down, by their numbers: they never come back. */
  refused?: readonly string[];
  /** Frames of the thread's other reels (`threadTaken`): one of them is taken only when nothing else is left. */
  taken?: readonly string[];
  /** «Обновить»: how many frames in a row the person has turned down at a place. */
  turns?: Readonly<Record<string, number>>;
}

/** The reels of a thread whose frames are not repeated: the last ones, that is two months of a thread with one reel a day. */
const THREAD_REELS = 60;
/**
 * The stock frames the other reels of the thread have, by their numbers: two reels of one channel do not show the same
 * picture (Mi 2026-12-25). The reel about these very ayahs does not count: built again, it may keep its frames.
 */
export async function threadTaken(env: Pick<Env, "DB">, userId: number, thread: string | undefined, ayahs: readonly { key: string }[]): Promise<string[]> {
  if (!thread) return [];
  // The basmala (1:1) stands before the reel's ayahs: the last one tells the surah.
  const [surah, to] = (ayahs.at(-1)?.key ?? "0:0").split(":").map(Number), from = Math.min(...ayahs.flatMap((a) => (a.key.startsWith(`${surah}:`) ? [Number(a.key.split(":")[1])] : [])));
  const rows = (await env.DB.prepare(
    `SELECT json_extract(j.text_spec, '$.visuals.shots') AS shots FROM publish_queue q JOIN factory_posts p ON p.id = q.post_id JOIN jobs j ON j.id = q.job_id
     WHERE q.user_id = ? AND q.lane = ? AND q.status != 'removed' AND NOT (p.surah = ? AND p.ayah_from <= ? AND p.ayah_to >= ?) ORDER BY q.ord DESC LIMIT ${THREAD_REELS}`,
  ).bind(userId, thread, surah!, to!, from).all<{ shots: string | null }>()).results;
  return [...new Set(rows.flatMap((r) => (r.shots ? JSON.parse(r.shots) as string[] : [])))];
}
/** The reel's own frames, kept with its job for the next reels of the thread. */
export async function keepShots(env: Pick<Env, "DB">, jobId: string, media: readonly TextReelMedia[]): Promise<void> {
  const ids = media.flatMap((m) => (m.photo ? [] : [frameId(m)]));
  await env.DB.prepare(`UPDATE jobs SET text_spec = json_set(text_spec, '$.visuals.shots', json(?)) WHERE id = ?`).bind(JSON.stringify(ids), jobId).run();
}

/**
 * The shots of the reel by meaning, in the order of the reading: each carries `beat` (ayah i, tafsir sentence
 * `ayahs.length + k`), its place and its words. A long ayah gets one shot per 12 s; clips and photos take turns; no shot twice.
 */
export async function meaningMedia(env: Env, inp: MeaningInput, vertical: boolean): Promise<TextReelMedia[]> {
  const source = resolveStockSource(inp.source, { pixabay: Boolean(env.PIXABAY_API_KEY), pexels: Boolean(env.PEXELS_API_KEY) });
  const placed = inp.placed ?? new Map<string, TextReelMedia>(), places = ayahPlaces(inp.ayahs);
  if (!source && !placed.size) return [];
  const spare = stockSearchOf(inp.fallback), fallback = (spare.lang === "en" ? spare.q : spare.backup) || "nature landscape";
  const pieces: { beat: number; at?: string; qs: string[]; n: number }[] = [];
  const aq = await ayahQueries(env, inp.ayahs);
  inp.ayahs.forEach((a, i) => {
    const scene = basmalaScene(places[i]!);
    pieces.push({ beat: i, at: places[i]!, qs: scene ? [scene, ...aq[i]!] : aq[i]!, n: shotsForPiece(quranEstimateSec([a], inp.read, inp.speed)) });
  });
  if (inp.tafsirText?.trim()) {
    const tq = await tafsirQueries(env, inp.tafsirText);
    tq.forEach((qs, k) => pieces.push({ beat: inp.ayahs.length + k, qs, n: 1 }));
  }
  // At most 30 shots: first one per piece, then the extra shots of long ayahs.
  if (pieces.reduce((s, p) => s + p.n, 0) > MAX_SHOTS) pieces.forEach((p) => { p.n = 1; });
  const use = pieces.slice(0, MAX_SHOTS);
  /** The frame that stands at this place already. */
  const standing = (p: (typeof use)[number], k: number) => (p.at ? placed.get(shotPlace(p.at, k)) : undefined);

  // Both services take turns by query; the other one is asked when the first finds nothing.
  const order = [...new Set(use.flatMap((p) => p.qs))];
  const svcsOf = (q: string): ("pixabay" | "pexels")[] => (source === "both" ? (order.indexOf(q) % 2 ? ["pexels", "pixabay"] : ["pixabay", "pexels"]) : source ? [source] : []);
  const ask = (s: "pixabay" | "pexels", q: string, page?: number) => findOn(env, s, q, vertical, inp.noPeople, page).catch(() => NONE);
  const memo = new Map<string, Promise<Found>>();
  const find = (q: string) => {
    let m = memo.get(q);
    if (!m) {
      m = (async () => {
        for (const s of svcsOf(q)) {
          const f = await ask(s, q);
          if (f.photos.length || f.clips.length) return f;
        }
        return NONE;
      })();
      memo.set(q, m);
    }
    return m;
  };
  // The first words of every piece are searched together, four at a time.
  const first = [...new Set(use.filter((p) => !standing(p, 0)).map((p) => p.qs[0]).filter((x): x is string => !!x))];
  for (let i = 0; i < first.length; i += 4) await Promise.all(first.slice(i, i + 4).map(find));

  const refused = new Set(inp.refused), taken = new Set(inp.taken), used = new Set([...placed.values()].map(frameId));
  const free = (f: Found, clip: boolean, again: boolean) => (clip ? [...f.clips, ...f.photos] : [...f.photos, ...f.clips])
    .find((m) => { const id = frameId(m); return !used.has(id) && !refused.has(id) && (again || !taken.has(id)); });
  /**
   * A frame by these words. The person turned some down or the thread's other reels have them: when the first ones are used
   * up, the other service and the next pages follow. `again`: a frame of another reel will do.
   */
  const pick = async (q: string, clip: boolean, again: boolean): Promise<TextReelMedia | undefined> => {
    const got = free(await find(q), clip, again);
    if (got || !(refused.size || taken.size)) return got;
    for (let page = 1; page <= MORE_PAGES; page++) {
      for (const s of svcsOf(q)) { const more = free(await ask(s, q, page), clip, again); if (more) return more; }
    }
    return undefined;
  };
  /** «Обновить» shows something else, not one kind of picture for ever: every third frame of a place is by the ayah's second words. */
  const words = (qs: string[], at?: string) => (at && qs.length > 1 && (inp.turns?.[at] ?? 0) % 3 === 2 ? [qs[1]!, qs[0]!] : qs);
  const out: TextReelMedia[] = [];
  for (const p of use) {
    for (let k = 0; k < p.n; k++) {
      const at = p.at && shotPlace(p.at, k), here = standing(p, k);
      if (here) { out.push({ ...here, beat: p.beat, at, q: here.q ?? p.qs[0] }); continue; }
      const clip = out.length % 2 === 0;
      let got: TextReelMedia | undefined;
      for (const again of taken.size ? [false, true] : [false]) {
        for (const q of [...words(p.qs, at), fallback]) {
          got = await pick(q, clip, again);
          if (got) { got = { ...got, beat: p.beat, q, ...(at ? { at } : {}) }; break; }
        }
        if (got) break;
      }
      if (!got) continue;
      used.add(frameId(got));
      out.push(got);
    }
  }
  return out;
}
