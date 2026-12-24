/**
 * Instagram: «Instagram API with Unified Login» (Mi 2026-12-22). A Meta app made now gets only this sign-in, the older
 * «Instagram Login» is not offered to it. It needs a professional account that belongs to a business portfolio; the
 * owner's own account publishes without the app's review (Standard Access). Instagram takes the reel by the address of
 * the file: container → wait for processing → publish → link. Checked with Meta's documentation 2026-12-22
 * (developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login).
 */
import type { Env } from "../env.ts";
import { APPS, PublishError, type Tokens } from "./publish-types.ts";

type Fetch = typeof fetch;
export const INSTAGRAM_AUTH = "https://www.facebook.com/dialog/oauth";
/** The Graph version of November 2026: an app made later cannot call an older one. */
const V = "https://graph.facebook.com/v27.0";
/** Meta gives this access with no end by default; the panel only needs a date to compare with. */
const NO_END = 10 * 365 * 24 * 3600;

interface GraphError { error?: { message?: string; code?: number; error_user_msg?: string }; error_message?: string; error_type?: string }
async function graph<T>(res: Response, what: string): Promise<T> {
  const j = (await res.json().catch(() => ({}))) as T & GraphError;
  if (res.ok && !j.error) return j;
  // 190: the token was taken back or ran out.
  if (j.error?.code === 190 || res.status === 401) throw new PublishError("Доступ к Instagram устарел. Подключите аккаунт заново.", "reauth");
  const why = j.error?.error_user_msg || j.error?.message || j.error_message || "";
  throw new PublishError(`${what} (Instagram, ${res.status}${why ? `: ${why.slice(0, 200)}` : ""}).`);
}

/** The code of the sign-in → the access of the business portfolio, which lives until it is taken back. */
export async function instagramCode(env: Pick<Env, "INSTAGRAM_APP_SECRET">, code: string, redirect: string, f: Fetch = fetch): Promise<Tokens> {
  const q = new URLSearchParams({ client_id: APPS.instagram.id, client_secret: env.INSTAGRAM_APP_SECRET ?? "", redirect_uri: redirect, code });
  const j = await graph<{ access_token?: string; expires_in?: number }>(await f(`${V}/oauth/access_token?${q}`), "Instagram не выдал доступ");
  if (!j.access_token) throw new PublishError("Instagram не выдал доступ. Попробуйте ещё раз.");
  return { access: j.access_token, refresh: j.access_token, expiresIn: Number(j.expires_in) || NO_END };
}

/** The Instagram account the person chose on Meta's page. `/me` is Meta's service user here, not the account. */
export async function instagramMe(access: string, f: Fetch = fetch): Promise<{ name: string | null; handle: string | null; remoteId: string }> {
  const get = (path: string, fields: string) => f(`${V}/${path}?${new URLSearchParams({ fields })}`, { headers: { Authorization: `Bearer ${access}` } });
  const list = (await graph<{ data?: { id: string; username?: string }[] }>(await get("me/assigned_instagram_accounts", "id,username"), "Instagram не назвал аккаунт")).data ?? [];
  if (!list.length) throw new PublishError("Meta не показала боту ни одного аккаунта Instagram. Аккаунт должен быть профессиональным, и на странице Meta его нужно выбрать. Войдите ещё раз.");
  if (list.length > 1) throw new PublishError("На странице Meta отмечено несколько аккаунтов Instagram. Войдите ещё раз и оставьте один, на который публиковать ролики.");
  const { id, username } = list[0]!;
  // The name is only for show: without it the panel shows the address.
  const more = await graph<{ name?: string }>(await get(id, "name"), "").catch(() => null);
  return { remoteId: id, handle: username ?? null, name: more?.name || username || null };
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
/** Is this reel among the newest posts of the account? True as well when Instagram does not answer. */
export async function instagramHas(access: string, igId: string, mediaId: string, f: Fetch = fetch): Promise<boolean> {
  const res = await f(`${V}/${igId}/media?fields=id&limit=50`, { headers: { Authorization: `Bearer ${access}` } });
  const list = res.ok ? ((await res.json().catch(() => ({}))) as { data?: { id?: string }[] }).data : undefined;
  return !Array.isArray(list) || list.some((x) => x.id === mediaId);
}
