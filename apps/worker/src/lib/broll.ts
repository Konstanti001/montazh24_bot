import { isStockUrl, sourceOrder, stockHost, type BrollClip, type StockSource, type Word } from "@montazher/shared";
import type { Env } from "../env.ts";
import { pickBrollMoments } from "./llm.ts";

interface PixabayHit {
  duration?: number;
  videos?: Record<string, { url?: string; width?: number; height?: number; size?: number }>;
}

export interface PexelsVideo {
  duration?: number;
  /** Page link, e.g. https://www.pexels.com/video/a-man-walking-123/ : the only place the subject is named. */
  url?: string;
  /** Still frame of the clip (images.pexels.com), for a preview. */
  image?: string;
  video_files?: PexelsFile[];
}

export interface PexelsFile {
  quality?: string | null; file_type?: string; width?: number | null; height?: number | null; link?: string; size?: number | null;
  /** Frames a second of this rendition (Pexels reports it; often 25, 30, 50 or 60). */
  fps?: number | null;
}

/** The clip the container downloads must come from Pixabay's CDN over https. */
export function isPixabayVideoUrl(u: unknown): u is string {
  return stockHost(u) === "pixabay";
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

/**
 * The best mp4 of one Pexels video: short side at least 540 px, long side up to 1920 px (no 4K downloads),
 * under the size limit when Pexels reports a size. Prefers 50–60 frames a second (it slows down twice without
 * made-up frames), then the biggest that fits.
 */
export function choosePexelsFile(v: PexelsVideo, maxBytes = 30e6): string | null {
  return bestPexelsFile(v, maxBytes)?.link ?? null;
}

export function bestPexelsFile(v: PexelsVideo, maxBytes = 30e6): (PexelsFile & { link: string }) | null {
  const files = (v.video_files ?? []).filter((f) => {
    const w = f.width ?? 0, h = f.height ?? 0;
    return stockHost(f.link) === "pexels" && (f.file_type ?? "video/mp4") === "video/mp4"
      && Math.min(w, h) >= 540 && Math.max(w, h) <= 1920 && (f.size ?? 0) < maxBytes;
  });
  const smooth = (f: PexelsFile) => ((f.fps ?? 0) >= 49 ? 1 : 0);
  files.sort((a, b) => smooth(b) - smooth(a) || (b.width ?? 0) * (b.height ?? 0) - (a.width ?? 0) * (a.height ?? 0));
  const f = files[0];
  return f?.link ? (f as PexelsFile & { link: string }) : null;
}

/** First suitable Pexels video for a query: at least 3 s long, see choosePexelsFile. */
export function choosePexelsClip(videos: PexelsVideo[]): string | null {
  for (const v of videos) {
    if ((v.duration ?? 0) < 3) continue;
    const link = choosePexelsFile(v);
    if (link) return link;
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

/** Pexels video search. The key goes in the Authorization header. `locale`: the language of the words, English without it. */
export async function pexelsVideos(env: Env, query: string, perPage: number, orientation?: "portrait" | "landscape", locale?: string, page = 1): Promise<PexelsVideo[]> {
  const u = new URL("https://api.pexels.com/videos/search");
  u.searchParams.set("query", query);
  u.searchParams.set("per_page", String(perPage));
  u.searchParams.set("size", "medium");
  if (orientation) u.searchParams.set("orientation", orientation);
  if (locale) u.searchParams.set("locale", locale);
  if (page > 1) u.searchParams.set("page", String(page));
  const res = await fetch(u, { headers: { Authorization: env.PEXELS_API_KEY! }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`pexels ${res.status}`);
  return ((await res.json()) as { videos?: PexelsVideo[] }).videos ?? [];
}

export async function searchPexels(env: Env, query: string): Promise<string | null> {
  return choosePexelsClip(await pexelsVideos(env, query, 5));
}

/** Pick moments with the model, then find one stock clip for each. Moments without a clip are skipped. */
export async function findBroll(env: Env, words: Word[], source: StockSource): Promise<BrollClip[]> {
  const moments = await pickBrollMoments(env, words);
  const out: BrollClip[] = [];
  for (const m of moments) {
    for (const s of sourceOrder(source, out.length)) {
      const url = await (s === "pexels" ? searchPexels(env, m.query) : searchPixabay(env, m.query)).catch(() => null);
      if (url && isStockUrl(url)) { out.push({ start: m.start, url }); break; }
    }
  }
  return out;
}
