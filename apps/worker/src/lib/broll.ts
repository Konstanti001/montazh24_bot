import type { BrollClip, Word } from "@montazher/shared";
import type { Env } from "../env.ts";
import { pickBrollMoments } from "./llm.ts";

interface PixabayHit {
  duration?: number;
  videos?: Record<string, { url?: string; width?: number; height?: number; size?: number }>;
}

/** The clip the container downloads must come from Pixabay's CDN over https. */
export function isPixabayVideoUrl(u: unknown): u is string {
  if (typeof u !== "string") return false;
  try {
    const url = new URL(u);
    return url.protocol === "https:" && (url.hostname === "cdn.pixabay.com" || url.hostname.endsWith(".pixabay.com"));
  } catch {
    return false;
  }
}

/** First suitable Pixabay video for a query: at least 3 s long, a rendition up to ~1280 px wide and under 30 MB. */
export function chooseClip(hits: PixabayHit[]): string | null {
  for (const h of hits) {
    if ((h.duration ?? 0) < 3) continue;
    for (const size of ["medium", "small", "tiny"]) {
      const v = h.videos?.[size];
      if (v && isPixabayVideoUrl(v.url) && (v.width ?? 0) >= 540 && (v.size ?? 0) < 30e6) return v.url;
    }
  }
  return null;
}

export async function searchPixabay(env: Env, query: string): Promise<string | null> {
  const u = new URL("https://pixabay.com/api/videos/");
  u.searchParams.set("key", env.PIXABAY_API_KEY!);
  u.searchParams.set("q", query);
  u.searchParams.set("safesearch", "true");
  u.searchParams.set("video_type", "film");
  u.searchParams.set("per_page", "5");
  const res = await fetch(u, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`pixabay ${res.status}`);
  const body = (await res.json()) as { hits?: PixabayHit[] };
  return chooseClip(body.hits ?? []);
}

/** Pick moments with the model, then find one stock clip for each. Moments without a clip are skipped. */
export async function findBroll(env: Env, words: Word[]): Promise<BrollClip[]> {
  if (!env.PIXABAY_API_KEY) return [];
  const moments = await pickBrollMoments(env, words);
  const out: BrollClip[] = [];
  for (const m of moments) {
    const url = await searchPixabay(env, m.query).catch(() => null);
    if (url) out.push({ start: m.start, url });
  }
  return out;
}
