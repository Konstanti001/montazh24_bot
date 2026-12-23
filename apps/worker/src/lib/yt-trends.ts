// «Что залетает» (Mi 2026-12-19): once a week the bot asks YouTube's open search for the most watched Quran Shorts of
// the last 7 days and sends the owner a report (`trendMessages`). `/trends` sends it at once (owner and admins).
// Key: YOUTUBE_API_KEY (YouTube Data API v3 switched on in the Google project); the voice key GOOGLE_TTS_API_KEY is
// tried when there is no own key, it works if that project has the API on and the key is not limited to TTS.
import { analyzeTrends, isoSeconds, TREND_QUERIES, trendMessages, type TrendVideo } from "@montazher/shared";
import type { Env } from "../env.ts";
import { OWNER_TG_ID } from "./db.ts";
import { Telegram } from "./telegram.ts";

const API = "https://www.googleapis.com/youtube/v3";

export function ytKey(env: Pick<Env, "YOUTUBE_API_KEY" | "GOOGLE_TTS_API_KEY">): string {
  return (env.YOUTUBE_API_KEY || env.GOOGLE_TTS_API_KEY || "").trim();
}

/** A refusal from YouTube said in plain words (the key is wrong, the API is off, the day's limit is spent). */
export class TrendsError extends Error {}

function why(status: number, body: string): string {
  if (/accessNotConfigured|SERVICE_DISABLED|has not been used|is disabled/i.test(body))
    return "В проекте Google не включён YouTube Data API v3. Включите его и повторите /trends.";
  if (/API_KEY_SERVICE_BLOCKED|blocked/i.test(body)) return "Ключ ограничен другими API. Добавьте в его ограничения YouTube Data API v3.";
  if (/quotaExceeded|dailyLimitExceeded|rateLimitExceeded/i.test(body)) return "YouTube исчерпал лимит запросов на сегодня. Завтра снова можно.";
  if (/keyInvalid|API_KEY_INVALID|API key not valid/i.test(body)) return "YouTube не принял ключ. Проверьте секрет YOUTUBE_API_KEY.";
  return `YouTube ответил ошибкой ${status}.`;
}

async function getJson<T>(url: URL, f: typeof fetch): Promise<T> {
  const res = await f(url.toString());
  const text = await res.text();
  if (!res.ok) throw new TrendsError(why(res.status, text));
  return JSON.parse(text) as T;
}

interface SearchList { items?: { id?: { videoId?: string } }[] }
interface VideoList {
  items?: { id: string; snippet?: { title?: string; channelTitle?: string; publishedAt?: string; description?: string; tags?: string[]; categoryId?: string }; statistics?: { viewCount?: string; likeCount?: string }; contentDetails?: { duration?: string } }[];
}

/** The week's Quran Shorts: up to 50 per query, then their views and lengths, 50 ids a request. */
export async function fetchTrends(key: string, now: Date, f: typeof fetch = fetch): Promise<TrendVideo[]> {
  if (!key) throw new TrendsError("Нет ключа YouTube: добавьте секрет YOUTUBE_API_KEY.");
  const after = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const ru = new Set<string>();
  const ids: string[] = [];
  for (const { q, lang } of TREND_QUERIES) {
    const u = new URL(`${API}/search`);
    for (const [k, v] of Object.entries({ part: "id", type: "video", videoDuration: "short", order: "viewCount", maxResults: "50", publishedAfter: after, q, key }))
      u.searchParams.set(k, v);
    if (lang) u.searchParams.set("relevanceLanguage", lang);
    const r = await getJson<SearchList>(u, f);
    for (const it of r.items ?? []) {
      const id = it.id?.videoId;
      if (!id) continue;
      if (!ids.includes(id)) ids.push(id);
      if (lang === "ru") ru.add(id);
    }
  }
  const out: TrendVideo[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const u = new URL(`${API}/videos`);
    u.searchParams.set("part", "snippet,statistics,contentDetails");
    u.searchParams.set("id", ids.slice(i, i + 50).join(","));
    u.searchParams.set("key", key);
    const r = await getJson<VideoList>(u, f);
    for (const v of r.items ?? []) {
      const title = v.snippet?.title ?? "";
      out.push({
        id: v.id, title, channel: v.snippet?.channelTitle ?? "", published: v.snippet?.publishedAt ?? now.toISOString(),
        views: Number(v.statistics?.viewCount ?? 0), likes: Number(v.statistics?.likeCount ?? 0),
        seconds: isoSeconds(v.contentDetails?.duration ?? ""), ru: ru.has(v.id) || /[а-яё]/i.test(title),
        description: (v.snippet?.description ?? "").slice(0, 2000), tags: (v.snippet?.tags ?? []).slice(0, 30), category: v.snippet?.categoryId,
      });
    }
  }
  return out;
}

/** The report as Telegram messages; a refusal from YouTube becomes one message in plain words. */
export async function trendReport(env: Pick<Env, "YOUTUBE_API_KEY" | "GOOGLE_TTS_API_KEY">, f: typeof fetch = fetch): Promise<string[]> {
  try {
    const now = new Date();
    return trendMessages(analyzeTrends(await fetchTrends(ytKey(env), now, f), now));
  } catch (e) {
    if (!(e instanceof TrendsError)) console.error("trends", e);
    return [`📈 Отчёт «Что залетает» не собрался. ${e instanceof TrendsError ? e.message : "Ошибка в боте."}`];
  }
}

/** To one chat (`/trends`), or once a week to the owner and to the OWNER_ID secret's account if it names another. */
export async function sendTrends(env: Env, chatIds?: number[]): Promise<void> {
  const to = new Set<number>(chatIds ?? [OWNER_TG_ID]);
  const extra = Number((env.OWNER_ID ?? "").trim());
  if (!chatIds && Number.isSafeInteger(extra) && extra > 0) to.add(extra);
  const msgs = await trendReport(env);
  const tg = Telegram.from(env);
  for (const id of to) for (const m of msgs) await tg.sendMessage(id, m).catch((e) => console.error("trends to", e));
}
