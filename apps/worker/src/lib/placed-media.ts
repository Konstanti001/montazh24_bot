import { frameId, type PlacedFrame, type TextReelMedia } from "@montazher/shared";
import type { Env } from "../env.ts";
import { stockLinkExpires } from "./photos.ts";
import { sharedShots } from "./stock-shared.ts";
import { pixabayPhoto } from "./textreels.ts";

/** Links to the user's own photos with these ids: to show them on the page (`photoViews`) or to build with (`photoMedia`). */
type Links = (ids: string[]) => Promise<Map<string, { url: string; type: "image" | "video"; thumb?: string | null }>>;

/**
 * The frames the person has put at their places, with links that work now. A link to a Pixabay photo lives about a day and
 * a thread keeps its frames for weeks, so such a photo is asked for again by its number (the answer is shared, 12 hours).
 * A photo the user has deleted leaves its place empty: the search by meaning fills it.
 */
export async function placedMedia(env: Env, placed: readonly PlacedFrame[], links: Links): Promise<Map<string, TextReelMedia>> {
  if (!placed.length) return new Map();
  const mine = await links(placed.flatMap((x) => ("photo" in x ? [x.photo] : [])));
  const all = await Promise.all(placed.map(async (x): Promise<TextReelMedia | null> => {
    if ("photo" in x) { const m = mine.get(x.photo); return m ? { at: x.at, photo: x.photo, url: m.url, type: m.type, ...(m.thumb ? { thumb: m.thumb } : {}) } : null; }
    if (!stockLinkExpires(x.url)) return x;
    const id = frameId(x), now = (await sharedShots(env, `quran-cache/stock-find/${id}.json`, 0, async () => { const m = await pixabayPhoto(env, id).catch(() => null); return m ? [m] : []; }))[0];
    return { ...x, ...now };
  }));
  return new Map(all.flatMap((m) => (m ? [[m.at!, m] as const] : [])));
}
