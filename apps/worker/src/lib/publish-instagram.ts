/**
 * Instagram: «Instagram API with Instagram Login» (Mi 2026-12-22). Нужны профессиональный аккаунт и приложение Meta;
 * свой аккаунт, добавленный в кабинете приложения, публикует без проверки приложения (Standard Access). Ролик Instagram
 * забирает сам по адресу файла: контейнер → ждём обработки → публикация → ссылка. Проверено по документации Meta
 * 2026-12-22 (developers.facebook.com/docs/instagram-platform).
 */
import type { Env } from "../env.ts";
import { PublishError, type Tokens } from "./publish-types.ts";

type Fetch = typeof fetch;
export const INSTAGRAM_AUTH = "https://www.instagram.com/oauth/authorize";
export const INSTAGRAM_SCOPES = "instagram_business_basic,instagram_business_content_publish";
const GRAPH = "https://graph.instagram.com";
/** The Graph version of November 2026: an app made later cannot call an older one. */
const V = `${GRAPH}/v27.0`;

interface GraphError { error?: { message?: string; code?: number; error_user_msg?: string }; error_message?: string; error_type?: string }
async function graph<T>(res: Response, what: string): Promise<T> {
  const j = (await res.json().catch(() => ({}))) as T & GraphError;
  if (res.ok && !j.error) return j;
  // 190: the token was taken back or ran out.
  if (j.error?.code === 190 || res.status === 401) throw new PublishError("Доступ к Instagram устарел. Подключите аккаунт заново.", "reauth");
  const why = j.error?.error_user_msg || j.error?.message || j.error_message || "";
  throw new PublishError(`${what} (Instagram, ${res.status}${why ? `: ${why.slice(0, 200)}` : ""}).`);
}

/** The code of the sign-in → a token for an hour → a token for 60 days. */
export async function instagramCode(env: Pick<Env, "INSTAGRAM_APP_ID" | "INSTAGRAM_APP_SECRET">, code: string, redirect: string, f: Fetch = fetch): Promise<Tokens> {
  const short = await graph<{ access_token?: string; data?: { access_token?: string }[] }>(await f("https://api.instagram.com/oauth/access_token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env.INSTAGRAM_APP_ID ?? "", client_secret: env.INSTAGRAM_APP_SECRET ?? "", grant_type: "authorization_code", redirect_uri: redirect, code: code.replace(/#_$/, "") }),
  }), "Instagram не выдал доступ");
  const first = short.access_token ?? short.data?.[0]?.access_token;
  if (!first) throw new PublishError("Instagram не выдал доступ. Попробуйте ещё раз.");
  return longToken(await f(`${GRAPH}/access_token?${new URLSearchParams({ grant_type: "ig_exchange_token", client_secret: env.INSTAGRAM_APP_SECRET ?? "", access_token: first })}`));
}
async function longToken(res: Response): Promise<Tokens> {
  const j = await graph<{ access_token?: string; expires_in?: number }>(res, "Instagram не продлил доступ");
  if (!j.access_token) throw new PublishError("Instagram не выдал постоянный доступ. Попробуйте ещё раз.");
  return { access: j.access_token, refresh: j.access_token, expiresIn: Number(j.expires_in) || 60 * 24 * 3600 };
}
/** Another 60 days for a token that is at least a day old and has not run out. */
export const instagramRenew = async (access: string, f: Fetch = fetch): Promise<Tokens> =>
  longToken(await f(`${GRAPH}/refresh_access_token?${new URLSearchParams({ grant_type: "ig_refresh_token", access_token: access })}`));

/** Which account signed in. */
export async function instagramMe(access: string, f: Fetch = fetch): Promise<{ name: string | null; handle: string | null; remoteId: string | null } | null> {
  try {
    const r = await graph<{ user_id?: string | number; username?: string; name?: string }>(await f(`${V}/me?${new URLSearchParams({ fields: "user_id,username,name", access_token: access })}`), "Instagram не назвал аккаунт");
    return { remoteId: r.user_id ? String(r.user_id) : null, handle: r.username ?? null, name: r.name || r.username || null };
  } catch (e) { console.error("instagram me", e); return null; }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Container → wait until Instagram has read and processed the file → publish → the address of the reel. */
export async function uploadInstagram(access: string, igId: string, meta: { videoUrl: string; caption: string }, f: Fetch = fetch, wait: (ms: number) => Promise<unknown> = sleep): Promise<{ id: string; permalink: string | null }> {
  const post = (path: string, body: Record<string, string>) => f(`${V}/${igId}/${path}`, {
    method: "POST", headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const get = (path: string, fields: string) => f(`${V}/${path}?fields=${fields}`, { headers: { Authorization: `Bearer ${access}` } });
  const box = await graph<{ id?: string }>(await post("media", { media_type: "REELS", video_url: meta.videoUrl, caption: meta.caption, share_to_feed: "true" }), "Instagram не принял ролик");
  if (!box.id) throw new PublishError("Instagram не принял ролик. Попробуйте ещё раз.");
  // Processing usually takes under a minute; the queue's step may last 15 minutes, so give it ten.
  for (let i = 0; ; i++) {
    const st = await graph<{ status_code?: string; status?: string }>(await get(box.id, "status_code,status"), "Instagram не отвечает");
    if (st.status_code === "FINISHED") break;
    if (st.status_code === "ERROR" || st.status_code === "EXPIRED") throw new PublishError(`Instagram не смог обработать видео${st.status ? `: ${st.status.slice(0, 160)}` : ""}.`);
    if (i >= 75) throw new PublishError("Instagram слишком долго обрабатывает видео. Попробуйте позже.");
    await wait(8000);
  }
  const out = await graph<{ id?: string }>(await post("media_publish", { creation_id: box.id }), "Instagram не опубликовал ролик");
  if (!out.id) throw new PublishError("Instagram не опубликовал ролик. Попробуйте ещё раз.");
  // The reel is out already: a missing address is not a failure.
  const link = await graph<{ permalink?: string }>(await get(out.id, "permalink"), "").catch(() => null);
  return { id: out.id, permalink: link?.permalink ?? null };
}
