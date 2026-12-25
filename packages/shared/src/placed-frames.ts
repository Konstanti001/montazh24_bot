import { z } from "zod";
import { isStockUrl, stockHost } from "./stock.ts";

/**
 * «Подбор кадров по смыслу» with the person's own hand (Mi 2026-12-24: «прошёлся по кадрам, поставил галочки, которые
 * хочет заменить… и со стоков заменились ещё 3», «либо сам это уже вручную подобрал»). A frame that stands at its place is
 * kept together with the place, so the reel takes it whatever the search finds the next time; a stock frame the person
 * turned down is kept by its number and never comes back.
 */

/**
 * A place is the ayah the frame stands under: «78:3». The second and third frame of a long ayah: «78:3.2», «78:3.3». The
 * basmala read before a surah: «b78:1» (it is one and the same ayah 1:1, but every reel has its own frame for it). An
 * ayah chosen twice: «78:3~2».
 */
const FRAME_PLACE = /^b?\d{1,3}:\d{1,3}(~\d{1,2})?(\.[2-9])?$/;
/** The place of each ayah of a reel, in the order of the reel. */
export function ayahPlaces(ayahs: readonly { key: string }[]): string[] {
  const seen = new Map<string, number>();
  return ayahs.map((a, i) => {
    const next = ayahs[i + 1]?.key, at = a.key === "1:1" && next && !next.startsWith("1:") ? `b${next}` : a.key;
    const n = (seen.get(at) ?? 0) + 1;
    seen.set(at, n);
    return n > 1 ? `${at}~${n}` : at;
  });
}
/** The place of the k-th frame (from 0) of one ayah. */
export const shotPlace = (place: string, k: number): string => (k ? `${place}.${k + 1}` : place);
/**
 * What stands under the basmala a reel begins with: a calm scene of nature, its own for every place the reel starts at. The
 * basmala is one and the same ayah everywhere, and by its own words every reel opened with one and the same frame (Mi
 * 2026-12-25: «у них у всех, у троих одинаковая первая фотография»). Counted from the place, so the plate in «Фон» shows the
 * same scene the reel takes.
 */
const BASMALA_SCENES = [
  "sunrise over mountains", "calm sea waves", "starry night sky", "misty green valley", "gentle rain leaves", "desert dunes sunset", "sun rays clouds", "river in forest",
  "full moon night", "wheat field wind", "snowy mountain peaks", "palm trees sunset", "waterfall nature", "clouds over mountains", "lake reflection morning", "flower meadow sunlight",
  "ocean horizon sunrise", "olive trees", "milky way stars", "autumn forest light", "island sea aerial", "morning dew grass", "golden clouds sky",
] as const;
export function basmalaScene(place: string): string | null {
  const m = /^b(\d+):(\d+)/.exec(place);
  return m ? BASMALA_SCENES[(Number(m[1]) * 7 + Number(m[2])) % BASMALA_SCENES.length]! : null;
}
/** Is the place under one of these ayahs (the basmala belongs to the ayah it is read before)? */
export function placeIn(at: string, rows: readonly { surah: number; from: number; to: number }[]): boolean {
  const m = /^b?(\d+):(\d+)/.exec(at), surah = Number(m?.[1]), ayah = Number(m?.[2]);
  return rows.some((r) => r.surah === surah && r.from <= ayah && ayah <= r.to);
}

const FRAME_ID = /^[a-z]{1,3}-[0-9a-z]{1,20}$/;
/** The number of a Pixabay photo as a frame's name: the only one its link does not tell. */
export const pixabayId = (n: unknown): string | undefined => (Number.isSafeInteger(n) && Number(n) > 0 ? `pb-${n}` : undefined);
/** A stock frame by its number in its service: a link to a Pixabay photo is new every day, the number stays. */
export function frameId(m: { id?: string; url: string }): string {
  if (m.id) return m.id;
  const num = (re: RegExp) => re.exec(m.url)?.[1];
  const photo = num(/^https:\/\/images\.pexels\.com\/photos\/(\d+)\//), clip = num(/^https:\/\/videos\.pexels\.com\/video-files\/(\d+)\//);
  if (photo) return `px-${photo}`;
  if (clip) return `pxv-${clip}`;
  const pix = stockHost(m.url) === "pixabay" ? num(/\/video\/\d+\/\d+\/\d+\/(\d+)-/) : undefined;
  if (pix) return `pbv-${pix}`;
  let h = 0;
  for (const c of m.url) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0;
  return `u-${h.toString(36)}`;
}

const at = z.string().regex(FRAME_PLACE), type = z.enum(["image", "video"]);
const link = z.string().max(600).refine(isStockUrl, "not a stock url");
/** What only the page shows: the small picture, the length and the words the frame was found by. */
const shown = { thumb: link.optional().catch(undefined), dur: z.number().positive().max(3600).optional().catch(undefined), q: z.string().max(80).optional().catch(undefined) };
/** The user's own photo or clip from «Мои фото», or a stock frame. */
export const PlacedFrameSchema = z.union([
  z.object({ at, photo: z.string().uuid(), type }),
  z.object({ at, url: link, type, id: z.string().regex(FRAME_ID).optional().catch(undefined), ...shown }),
]);
export type PlacedFrame = z.infer<typeof PlacedFrameSchema>;

/** Frames one reel can hold; a thread keeps them for several reels ahead. */
export const REEL_PLACED = 40;
const THREAD_PLACED = 120, REFUSED = 300;
/** Frames at their places, from the page or from storage: what does not fit is dropped, a place has one frame, the last one. */
export function readPlaced(x: unknown, max = THREAD_PLACED): PlacedFrame[] {
  const out = new Map<string, PlacedFrame>();
  for (const f of Array.isArray(x) ? x : []) {
    const r = PlacedFrameSchema.safeParse(f);
    if (!r.success) continue;
    out.delete(r.data.at);
    out.set(r.data.at, Object.fromEntries(Object.entries(r.data).filter(([, v]) => v !== undefined)) as PlacedFrame);
  }
  return [...out.values()].slice(-max);
}
/** The numbers of the frames turned down, the newest last. */
export const readRefused = (x: unknown): string[] => [...new Set((Array.isArray(x) ? x : []).filter((f): f is string => typeof f === "string" && FRAME_ID.test(f)))].slice(-REFUSED);
/** «Обновить»: how many frames in a row were turned down at each place that wants a new one. */
export const readTurns = (x: unknown): Record<string, number> => Object.fromEntries(Object.entries(x && typeof x === "object" ? x : {}).filter(([k, n]) => FRAME_PLACE.test(k) && Number.isInteger(n) && n > 0).slice(0, REEL_PLACED));
export const RefusedSchema = z.array(z.string().regex(FRAME_ID)).max(REFUSED);

/** A thread's frames after its page was saved: the page knows only the ayahs it shows, the frames of the others stay. */
export const mergePlaced = (was: readonly PlacedFrame[], now: readonly PlacedFrame[], rows: readonly { surah: number; from: number; to: number }[]): PlacedFrame[] =>
  [...was.filter((x) => !placeIn(x.at, rows)), ...now.filter((x) => placeIn(x.at, rows))].slice(-THREAD_PLACED);
