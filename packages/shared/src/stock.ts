/**
 * Stock sources for video inserts and «Текст в Reels» shots. The owner compares Pixabay and Pexels,
 * so the user picks one of them or both in turn.
 */
export const STOCK_SOURCES = {
  pixabay: "Pixabay",
  pexels: "Pexels",
  both: "Оба по очереди",
} as const;
export type StockSource = keyof typeof STOCK_SOURCES;
export const STOCK_SOURCE_IDS = Object.keys(STOCK_SOURCES) as [StockSource, ...StockSource[]];

/** Which of the two services a stock url comes from, or null if it is not a stock CDN url over https. */
export function stockHost(u: unknown): "pixabay" | "pexels" | null {
  if (typeof u !== "string") return null;
  try {
    const url = new URL(u);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    const h = url.hostname;
    if (h === "pixabay.com" || h.endsWith(".pixabay.com")) return "pixabay";
    if (h === "videos.pexels.com" || h === "images.pexels.com") return "pexels";
    return null;
  } catch {
    return null;
  }
}

/** True for a file the container may download as a stock shot. */
export const isStockUrl = (u: unknown): u is string => stockHost(u) !== null;

/**
 * The source actually used: the chosen one when its key is set, else the one that has a key.
 * Null when neither key is set (stock is off).
 */
export function resolveStockSource(wanted: StockSource, have: { pixabay: boolean; pexels: boolean }): StockSource | null {
  if (!have.pixabay && !have.pexels) return null;
  if (wanted === "both") return have.pixabay && have.pexels ? "both" : have.pixabay ? "pixabay" : "pexels";
  if (have[wanted]) return wanted;
  return have.pixabay ? "pixabay" : "pexels";
}

/** The service to ask first for the n-th insert: one source, or both taking turns (Pixabay first). */
export function sourceOrder(source: StockSource, n: number): ("pixabay" | "pexels")[] {
  if (source === "pixabay") return ["pixabay"];
  if (source === "pexels") return ["pexels"];
  return n % 2 === 0 ? ["pixabay", "pexels"] : ["pexels", "pixabay"];
}
