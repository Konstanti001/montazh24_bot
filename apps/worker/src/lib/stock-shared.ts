import { STOCK_UNFIT, stockSearchOf, takeFrames, type TextReelMedia, type TextReelSpec } from "@montazher/shared";
import type { Env } from "../env.ts";
import { sha16 } from "./quran.ts";
import { stockMedia } from "./textreels.ts";

/** How long a found selection is kept in the shared base: a Pixabay link lives about a day. */
const SHOTS_TTL = 12 * 3600_000;

/**
 * A selection of stock frames shared by everyone: searched once, then kept for half a day. An empty one is kept for
 * `emptyTtl` (0: not at all, the next request searches again).
 */
export async function sharedShots(env: Pick<Env, "BUCKET">, key: string, emptyTtl: number, find: () => Promise<TextReelMedia[]>): Promise<TextReelMedia[]> {
  const hit = await env.BUCKET.get(key).then((o) => o?.json<{ at: number; shots: TextReelMedia[] }>()).catch(() => null);
  if (hit && Array.isArray(hit.shots) && Date.now() - hit.at < (hit.shots.length ? SHOTS_TTL : emptyTtl)) return hit.shots;
  const shots = await find();
  if (shots.length || emptyTtl) await env.BUCKET.put(key, JSON.stringify({ at: Date.now(), shots }), { httpMetadata: { contentType: "application/json" } }).catch(() => {});
  return shots;
}

/**
 * Stock frames of a Quran reel by its words: a topic of «Что в кадре» (горы, мечети…), the person's own words, or the
 * theme of the look. One search serves the row in «Фон», the phone and the reel, so all three have the same frames in
 * the same order, and the phone's picture costs no search at every opening of the page. A reel of a thread goes on from
 * where the reel before it ended (`visuals.skip`): a hundred reels about mountains do not all open with the same one.
 */
export async function quranStock(env: Env, spec: TextReelSpec, need: number, vertical: boolean): Promise<TextReelMedia[]> {
  const v = spec.visuals, words = stockSearchOf(v.query), count = need <= 24 && !v.skip ? 24 : 60;
  if (v.themes.length || !words.q || !v.noPeople) return takeFrames(await stockMedia(env, spec, v.skip ? count : need, vertical, STOCK_UNFIT), v.skip, need);
  // «stock-topic2»: у прежних подборок не было номеров фото Pixabay (`frameId`), а по номеру кадр узнают, когда его заменили.
  const key = `quran-cache/stock-topic2/${vertical ? "v" : "h"}-${v.source}-${count}-${await sha16(`${words.lang}|${words.q.toLowerCase()}`)}.json`;
  return takeFrames(await sharedShots(env, key, 0, () => stockMedia(env, spec, count, vertical, STOCK_UNFIT)), v.skip, need);
}
