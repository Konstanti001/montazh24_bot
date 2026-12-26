/**
 * Публикация готового ролика: YouTube Shorts и Pinterest (Mi 2026-12-15), Telegram-канал и Instagram (Mi 2026-12-22).
 * Панель, галочки площадок и очередь выхода — `publish-queue.ts` и страница `/app/publish/`; здесь площадки: вход,
 * токены, тексты и сама загрузка.
 *
 * Путь человека: под готовым роликом в чате кнопки «▶️ В YouTube» и «📌 В Pinterest». Первый раз бот присылает
 * кнопку входа (OAuth: человек сам входит на сайте площадки и разрешает загрузку, пароль нам не попадает).
 * Затем бот спрашивает, как публиковать (YouTube: всем или по ссылке; Pinterest: на какую доску), и ставит
 * загрузку в очередь. Загрузка идёт из R2 потоком, без чтения файла в память, и бот присылает ссылку.
 *
 * Токены лежат в D1 зашифрованными (AES-GCM, ключ из INTERNAL_SECRET). Состояние входа подписано HMAC
 * и живёт 30 минут, поэтому чужая ссылка входа не привяжет аккаунт к другому человеку.
 */
import { isShorts, isTall, SHORTS_MAX_SEC, type LinkSource } from "@montazher/shared";
import type { Env } from "../env.ts";
import { hmacSha256, safeEqual, toHex } from "./crypto.ts";
import { isAdmin, isOwner, type JobRow } from "./db.ts";
import { renameDalil } from "./dalil.ts";
import { fitPost, JOB_POST, markLinks, ownReciterOf, plainLinks, quranPost, underTitle, wordLinks, type PostText } from "./publish-caption.ts";
import { deleteFromChannel, frameOf, sendToChannel } from "./publish-channel.ts";
import { instagramCode, instagramHas, instagramMe, uploadInstagram, INSTAGRAM_AUTH } from "./publish-instagram.ts";
import { ownWords } from "./publish-reciter.ts";
import { templateOf, TITLE_MAX } from "./publish-template.ts";
import { syncTopicDalil } from "./topic-dalil.ts";
import { APPS, PublishError, type Tokens } from "./publish-types.ts";
import { escapeHtml, Telegram, type InlineButton, type InlineKeyboard } from "./telegram.ts";
export { APPS, PublishError, type Tokens } from "./publish-types.ts";
export { SHORTS_MAX_SEC } from "@montazher/shared";

export type Platform = "youtube" | "telegram" | "instagram" | "pinterest";
/** In the order the panel shows them. */
export const PLATFORMS: readonly Platform[] = ["youtube", "telegram", "instagram", "pinterest"];
export const PLATFORM_NAMES: Record<Platform, string> = { youtube: "YouTube", telegram: "Telegram", instagram: "Instagram", pinterest: "Pinterest" };
/** The mark of a platform in the messages of the bot. */
export const PLATFORM_ICONS: Record<Platform, string> = { youtube: "▶️", telegram: "✈️", instagram: "📷", pinterest: "📌" };
/** Short codes for Telegram buttons (callback_data is at most 64 bytes). */
export const PLATFORM_CODES: Record<Platform, string> = { youtube: "yt", telegram: "tg", instagram: "ig", pinterest: "pin" };
/** The mark in the bot's links of a description: the admin counts who came from where. */
export const PLATFORM_LINKS: Record<Platform, LinkSource> = { youtube: "yt", telegram: "ch", instagram: "ig", pinterest: "pin" };
export function platformFromCode(code: string): Platform | null {
  return (PLATFORMS.find((p) => PLATFORM_CODES[p] === code || p === code)) ?? null;
}

type Fetch = typeof fetch;
type PublishEnv = Pick<Env, "ADMIN_IDS" | "PUBLISH" | "GOOGLE_CLIENT_ID" | "GOOGLE_CLIENT_SECRET" | "PINTEREST_APP_SECRET" | "INSTAGRAM_APP_SECRET" | "PUBLIC_URL">;

/** Trial like «Текст в Reels»: admins first; the `PUBLISH=all` secret opens it to everyone. */
export function publishEnabled(env: Pick<Env, "ADMIN_IDS" | "PUBLISH">, userId: number): boolean {
  return env.PUBLISH === "all" || isAdmin(env, userId);
}

/** A platform can be connected only once the owner has put its app keys into the secrets; a channel needs only the bot. */
export function platformReady(env: PublishEnv, p: Platform): boolean {
  if (p === "telegram") return true;
  if (p === "youtube") return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
  if (p === "instagram") return Boolean(env.INSTAGRAM_APP_SECRET);
  return Boolean(env.PINTEREST_APP_SECRET);
}

/** The page of accounts, checkboxes and the queue («Публикации», Mi 2026-12-22). */
export const panelUrl = (env: Pick<Env, "PUBLIC_URL">, jobId?: string) => `${env.PUBLIC_URL}/app/publish/${jobId ? `?job=${jobId}` : ""}`;
/** The page of a thread of «Контент-завод»; `send`: with «Куда отправить пробный» open. */
export const threadUrl = (env: Pick<Env, "PUBLIC_URL">, id: string, send = false) => `${env.PUBLIC_URL}/app/factory/?cycle=${encodeURIComponent(id)}${send ? "&send=1" : ""}`;

/** The «▶️ В YouTube · 📌 В Pinterest» row under a finished video, or null when there is nothing to show. */
export function publishRow(env: PublishEnv, userId: number, jobId: string): InlineButton[] | null {
  if (!publishEnabled(env, userId)) return null;
  const row: InlineButton[] = [];
  if (platformReady(env, "youtube")) row.push({ text: "▶️ В YouTube", callback_data: `pub:${jobId}:yt` });
  if (platformReady(env, "pinterest")) row.push({ text: "📌 В Pinterest", callback_data: `pub:${jobId}:pin` });
  return row.length ? row : null;
}
/** All the publishing buttons under a video: the quick ones and «куда и когда» in the panel (Telegram takes such a button only in a private chat). */
export function publishRows(env: PublishEnv, userId: number, jobId: string, chatId = userId): InlineKeyboard {
  if (!publishEnabled(env, userId)) return [];
  const row = publishRow(env, userId, jobId);
  return [...(row ? [row] : []), ...(chatId > 0 ? [[{ text: "📣 Все соцсети: куда и когда", web_app: { url: panelUrl(env, jobId) } }]] : [])];
}

// ---------- signed OAuth state ----------

/** `w`: the sign-in was started in the panel opened in a browser, so the last page leads back to it. */
export interface OAuthState { u: number; p: Platform; pub?: string; w?: 1; exp: number }

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64url(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

export async function signState(secret: string, st: OAuthState): Promise<string> {
  const body = b64url(new TextEncoder().encode(JSON.stringify(st)));
  return `${body}.${toHex(await hmacSha256(secret, `oauth:${body}`)).slice(0, 32)}`;
}

export async function readState(secret: string, s: string, now = Date.now()): Promise<OAuthState | null> {
  const [body, sig] = s.split(".");
  if (!body || !sig) return null;
  if (!safeEqual(sig, toHex(await hmacSha256(secret, `oauth:${body}`)).slice(0, 32))) return null;
  try {
    const st = JSON.parse(new TextDecoder().decode(fromB64url(body))) as OAuthState;
    if (!Number.isInteger(st.u) || !PLATFORMS.includes(st.p) || !(st.exp > now)) return null;
    return st;
  } catch { return null; }
}

// ---------- tokens at rest ----------

async function tokenKey(secret: string): Promise<CryptoKey> {
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`social-tokens:${secret}`));
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function sealToken(secret: string, plain: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await tokenKey(secret), new TextEncoder().encode(plain)));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv); out.set(ct, iv.length);
  return b64url(out);
}

export async function openToken(secret: string, sealed: string): Promise<string> {
  const all = fromB64url(sealed);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(0, 12) }, await tokenKey(secret), all.slice(12));
  return new TextDecoder().decode(pt);
}

// ---------- OAuth ----------

const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
const YT_UPLOAD = "https://www.googleapis.com/auth/youtube.upload";
/** The only right with which videos.update works, short of managing the whole account (the API's discovery document, 2026-12-22). */
export const YT_EDIT = "https://www.googleapis.com/auth/youtube.force-ssl";
/**
 * The upload right and reading the channel (Mi 2026-12-22: «чтобы было понятно, куда публикуется»): the panel shows the
 * channel's name, and after an upload the bot checks that the reel is open to everyone. The third right is for two things
 * (Mi 2026-12-24): a reciter's new name in the descriptions of the reels that are out, and «Удалить» at a trial reel. The
 * bot deletes nothing but a trial it has uploaded itself, by the owner's press. Without this right everything else works.
 */
export const YOUTUBE_SCOPE = `${YT_UPLOAD} https://www.googleapis.com/auth/youtube.readonly ${YT_EDIT}`;
/** May the bot change what is written under the videos of this channel, and take a trial reel off it? */
export const canEdit = (a: Pick<AccountRow, "scope" | "error"> | null | undefined): boolean => Boolean(a && !a.error && a.scope?.split(" ").includes(YT_EDIT));
const PINTEREST_AUTH = "https://www.pinterest.com/oauth/";
/** Pinterest wants the read scopes too to create a Pin on a board. */
export const PINTEREST_SCOPES = "boards:read,boards:write,pins:read,pins:write,user_accounts:read";

/** Pinterest's Trial access works only in the sandbox (`APPS.pinterest.trial`); Standard access uses the real API. */
export function pinterestApi(trial: boolean = APPS.pinterest.trial): string {
  return trial ? "https://api-sandbox.pinterest.com/v5" : "https://api.pinterest.com/v5";
}

export function redirectUri(env: Pick<Env, "PUBLIC_URL">, p: Platform): string {
  return `${env.PUBLIC_URL}/oauth/${p}/callback`;
}

export function authUrl(env: PublishEnv, p: Platform, state: string): string {
  const u = new URL(p === "youtube" ? GOOGLE_AUTH : p === "instagram" ? INSTAGRAM_AUTH : PINTEREST_AUTH);
  const q = u.searchParams;
  q.set("client_id", p === "youtube" ? env.GOOGLE_CLIENT_ID ?? "" : p === "instagram" ? APPS.instagram.id : APPS.pinterest.id);
  q.set("redirect_uri", redirectUri(env, p));
  q.set("response_type", "code");
  q.set("state", state);
  if (p === "youtube") {
    q.set("scope", YOUTUBE_SCOPE);
    // offline + consent: Google gives a refresh token, so the bot can upload later without a new sign-in.
    q.set("access_type", "offline");
    q.set("prompt", "consent");
  } else if (p === "instagram") {
    // As in the link Meta itself makes for the app: the rights are listed in its configuration, and the code comes only
    // with the override. login: always offer both Instagram and Facebook to sign in with.
    q.set("config_id", APPS.instagram.config);
    q.set("override_default_response_type", "true");
    q.set("prompt", "login");
  } else {
    q.set("scope", PINTEREST_SCOPES);
  }
  return u.toString();
}

async function tokenCall(env: PublishEnv, p: Platform, params: Record<string, string>, f: Fetch): Promise<Tokens> {
  let res: Response;
  if (p === "youtube") {
    res = await f(GOOGLE_TOKEN, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ ...params, client_id: env.GOOGLE_CLIENT_ID ?? "", client_secret: env.GOOGLE_CLIENT_SECRET ?? "" }),
    });
  } else {
    res = await f(`${pinterestApi()}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: `Basic ${btoa(`${APPS.pinterest.id}:${env.PINTEREST_APP_SECRET}`)}` },
      body: new URLSearchParams(params),
    });
  }
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string; message?: string };
  if (!res.ok || !j.access_token) {
    // invalid_grant: the person took the access back (or it ran out): a new sign-in is needed.
    if (j.error === "invalid_grant" || res.status === 401) throw new PublishError(`Доступ к ${PLATFORM_NAMES[p]} закрыт или устарел. Подключите аккаунт заново.`, "reauth");
    throw new PublishError(`${PLATFORM_NAMES[p]} не выдал доступ (${res.status} ${j.error ?? j.message ?? ""}).`.trim());
  }
  return { access: j.access_token, refresh: j.refresh_token, expiresIn: Number(j.expires_in) || 3600, ...(j.scope ? { scope: j.scope } : {}) };
}

export function exchangeCode(env: PublishEnv, p: Platform, code: string, f: Fetch = fetch): Promise<Tokens> {
  if (p === "instagram") return instagramCode(env, code, redirectUri(env, p), f);
  const params: Record<string, string> = { grant_type: "authorization_code", code, redirect_uri: redirectUri(env, p) };
  // Pinterest: a refresh token that renews itself (apps made after 2025-09-25 get it anyway).
  if (p === "pinterest") params.continuous_refresh = "true";
  return tokenCall(env, p, params, f);
}

export function refreshTokens(env: PublishEnv, p: Platform, refresh: string, f: Fetch = fetch): Promise<Tokens> {
  return tokenCall(env, p, { grant_type: "refresh_token", refresh_token: refresh }, f);
}

// ---------- accounts ----------

export interface AccountRow {
  user_id: number; platform: Platform; account_name: string | null; refresh_enc: string; access_enc: string | null;
  access_expires: number | null; board_id: string | null; board_name: string | null;
  /** YouTube channel id, Instagram account id, Telegram chat id. */
  remote_id: string | null;
  /** «@basair_tafsir», the Instagram or Pinterest name. */
  handle: string | null;
  /** 1: new reels of the queue go here unless the reel has its own choice. */
  enabled: number;
  privacy: string | null;
  /** «reauth»: the platform no longer takes the access, the person has to sign in again. */
  error: string | null;
  /** The rights given at the sign-in, by spaces (YouTube). */
  scope: string | null;
  /** The address of the channel's picture (YouTube) and when it was asked for. */
  avatar: string | null; avatar_at: number | null;
}
/** Who the account is on its platform. */
export interface Who { name: string | null; handle?: string | null; remoteId?: string | null; avatar?: string | null }

export function getAccount(env: Env, userId: number, p: Platform) {
  return env.DB.prepare(`SELECT * FROM social_accounts WHERE user_id = ? AND platform = ?`).bind(userId, p).first<AccountRow>();
}

/** The account the bot can publish with right now: connected and not waiting for a new sign-in. */
export async function liveAccount(env: Env, userId: number, p: Platform): Promise<AccountRow | null> {
  const acc = await getAccount(env, userId, p);
  return acc && !acc.error ? acc : null;
}
export async function listAccounts(env: Env, userId: number): Promise<AccountRow[]> {
  return (await env.DB.prepare(`SELECT * FROM social_accounts WHERE user_id = ?`).bind(userId).all<AccountRow>()).results;
}

/** Saves a sign-in. The checkbox and the privacy stay as the person left them; the board stays only with the same account. */
export async function saveAccount(env: Env, userId: number, p: Platform, t: Tokens | null, who: Who): Promise<void> {
  const now = Date.now();
  // A Telegram channel has no tokens: the bot itself is its administrator.
  const refresh = t ? await sealToken(env.INTERNAL_SECRET, t.refresh ?? t.access) : "";
  const access = t ? await sealToken(env.INTERNAL_SECRET, t.access) : null;
  await env.DB.prepare(
    `INSERT INTO social_accounts (user_id, platform, account_name, handle, remote_id, refresh_enc, access_enc, access_expires, scope, avatar, avatar_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, platform) DO UPDATE SET account_name = excluded.account_name, handle = excluded.handle, remote_id = excluded.remote_id,
       board_id = CASE WHEN social_accounts.handle IS excluded.handle THEN social_accounts.board_id END,
       board_name = CASE WHEN social_accounts.handle IS excluded.handle THEN social_accounts.board_name END,
       refresh_enc = excluded.refresh_enc, access_enc = excluded.access_enc, access_expires = excluded.access_expires, scope = excluded.scope, error = NULL,
       avatar = excluded.avatar, avatar_at = excluded.avatar_at, updated_at = excluded.updated_at`,
  ).bind(userId, p, who.name, who.handle ?? null, who.remoteId ?? null, refresh, access, t ? now + t.expiresIn * 1000 : null, t?.scope ?? null, who.avatar ?? null, who.avatar ? now : null, now, now).run();
}
/** The platform no longer takes the access: the account stays in the panel with «Войдите заново». */
export function markReauth(env: Env, userId: number, p: Platform) {
  return env.DB.prepare(`UPDATE social_accounts SET error = 'reauth', updated_at = ? WHERE user_id = ? AND platform = ?`).bind(Date.now(), userId, p).run();
}

/** A working access token: the saved one while it is fresh, otherwise a new one from the refresh token. */
export async function accessToken(env: Env, acc: AccountRow, f: Fetch = fetch): Promise<string> {
  if (acc.access_enc && (acc.access_expires ?? 0) > Date.now() + 5 * 60_000) return openToken(env.INTERNAL_SECRET, acc.access_enc);
  // Instagram's access has no end by itself; one that ran out can only be given again by the person.
  if (acc.platform === "instagram") throw new PublishError("Доступ к Instagram устарел. Подключите аккаунт заново.", "reauth");
  const t = await refreshTokens(env, acc.platform, await openToken(env.INTERNAL_SECRET, acc.refresh_enc), f);
  const now = Date.now();
  await env.DB.prepare(`UPDATE social_accounts SET access_enc = ?, access_expires = ?, refresh_enc = COALESCE(?, refresh_enc), updated_at = ? WHERE user_id = ? AND platform = ?`)
    .bind(await sealToken(env.INTERNAL_SECRET, t.access), now + t.expiresIn * 1000, t.refresh ? await sealToken(env.INTERNAL_SECRET, t.refresh) : null, now, acc.user_id, acc.platform).run();
  return t.access;
}

/** «Отключить»: the bot forgets the tokens and asks Google to take the access back. */
export async function disconnect(env: Env, userId: number, p: Platform, f: Fetch = fetch): Promise<boolean> {
  const acc = await getAccount(env, userId, p);
  if (!acc) return false;
  if (p === "youtube") {
    try { await f(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(await openToken(env.INTERNAL_SECRET, acc.refresh_enc))}`, { method: "POST" }); } catch { /* forgotten anyway */ }
  }
  await env.DB.prepare(`DELETE FROM social_accounts WHERE user_id = ? AND platform = ?`).bind(userId, p).run();
  return true;
}

// ---------- texts ----------

export interface PostOwn {
  title?: string | null; description?: string | null; short?: boolean;
  /** The Telegram channel the reel goes to as well («@name»): where its sources can be found. */
  channel?: string | null;
  /** The panel shows and edits the whole text; a platform with little room gets its own share of it (`fitPost`). */
  whole?: boolean;
}
/** Title and description of the post: the project's title, or for a Quran reel its own caption (`quranPost`). */
export function postTexts(projectTitle: string | null, quran: PostText | null, p: Platform, own: PostOwn = {}): PostText {
  const clean = (s: string) => s.replace(/[<>]/g, "").replace(/\s+/g, " ").trim();
  // The owner's own words for this reel (the panel) stand instead of ours.
  const title = clean(own.title ?? "") || clean(quran?.title ?? projectTitle ?? "") || "Новый ролик";
  let text = markLinks((own.description ?? quran?.description ?? "").replace(/[<>]/g, ""), PLATFORM_LINKS[p]).trim();
  // Addresses can be pressed in a Telegram channel and under a usual YouTube video, not in Shorts, Instagram and Pinterest.
  if (p !== "telegram" && !(p === "youtube" && own.short === false)) text = plainLinks(text, own.channel);
  // Only for a reel that YouTube will really put among Shorts: on a long or wide one the tag would be untrue.
  if (p === "youtube" && own.short !== false && !/#shorts\b/i.test(text)) text += `${/(^|\n)#[^\n]*$/.test(text) ? " " : "\n\n"}#Shorts`;
  const room = own.whole ? DESCRIPTION_MAX.youtube : DESCRIPTION_MAX[p];
  return { title: title.slice(0, TITLE_MAX), description: fitPost(text.trim(), quran?.spare, room).slice(0, room) };
}
/** What each platform takes: YouTube 5 000, Pinterest 800, Instagram 2 200 with the title, a Telegram caption 1 024 with it. */
const DESCRIPTION_MAX: Record<Platform, number> = { youtube: 5000, pinterest: 800, instagram: 2090, telegram: 900 };
/** A caption where the platform has one text instead of a title and a description. */
export const captionOf = (t: PostText) => { const text = underTitle(t); return text ? `${t.title}\n\n${text}` : t.title; };
/**
 * A post on every platform as the app shows it before it goes out: `post` gives the reel's words with the platform's links,
 * `own` is what the owner has written for this very reel.
 */
export async function postPreviews(env: Env, userId: number, post: (src: LinkSource) => PostText | null, own: Pick<PostOwn, "title" | "description" | "short"> = {}): Promise<{ id: Platform; title: string; html: string }[]> {
  const channel = (await listAccounts(env, userId)).find((a) => a.platform === "telegram" && !a.error)?.handle ?? null;
  return PLATFORMS.map((id) => {
    const t = postTexts(null, post(PLATFORM_LINKS[id]), id, { short: true, ...own, channel });
    // Telegram and Instagram have one text, the title is its first line.
    const text = id === "telegram" || id === "instagram" ? underTitle(t) : t.description;
    return { id, title: t.title, html: id === "telegram" ? wordLinks(escapeHtml(text)) : escapeHtml(text) };
  });
}

// ---------- uploads ----------

/** A stream of known length made of byte pieces and streams (Workers needs the length to send a body as is). */
export function joinedStream(parts: (Uint8Array | ReadableStream<Uint8Array>)[], total: number): ReadableStream<Uint8Array> {
  const FLS = (globalThis as { FixedLengthStream?: new (n: number) => TransformStream<Uint8Array, Uint8Array> }).FixedLengthStream;
  const ts = FLS ? new FLS(total) : new TransformStream<Uint8Array, Uint8Array>();
  void (async () => {
    try {
      for (const part of parts) {
        if (part instanceof Uint8Array) {
          const w = ts.writable.getWriter();
          await w.write(part);
          w.releaseLock();
        } else {
          // pipeTo lets the runtime move the file without our code touching every chunk.
          await part.pipeTo(ts.writable, { preventClose: true });
        }
      }
      await ts.writable.close();
    } catch (e) { await ts.writable.abort(e).catch(() => undefined); }
  })();
  return ts.readable;
}

/** `tail`: a few bytes of ours after the file. */
export interface VideoFile { body: ReadableStream<Uint8Array>; size: number; tail?: Uint8Array }
/**
 * An empty MP4 box («free», ISO/IEC 14496-12): players pass over it. With it the trial reel is not the very same file that
 * may go out for everyone later: YouTube turns down a second upload of the same file («duplicate»).
 */
export function freeBox(mark: string): Uint8Array {
  const text = new TextEncoder().encode(mark), box = new Uint8Array(8 + text.length);
  new DataView(box.buffer).setUint32(0, box.length);
  box.set(new TextEncoder().encode("free"), 4); box.set(text, 8);
  return box;
}

const YT_REASONS: Record<string, string> = {
  quotaExceeded: "У YouTube закончилась дневная норма загрузок для приложения. Попробуйте завтра.",
  uploadLimitExceeded: "YouTube не принимает больше видео с этого канала сегодня. Попробуйте завтра.",
  youtubeSignupRequired: "У этого аккаунта Google ещё нет канала YouTube. Создайте канал на youtube.com и попробуйте снова.",
  forbidden: "YouTube не разрешил загрузку. Подключите аккаунт заново.",
};

export async function ytError(res: Response): Promise<PublishError> {
  const j = (await res.json().catch(() => ({}))) as { error?: { errors?: { reason?: string }[]; message?: string } };
  const reason = j.error?.errors?.[0]?.reason ?? "";
  if (res.status === 401) return new PublishError("Доступ к YouTube устарел. Подключите аккаунт заново.", "reauth");
  return new PublishError(YT_REASONS[reason] ?? `YouTube ответил ошибкой ${res.status}${reason ? ` (${reason})` : ""}.`, reason || "failed");
}

export interface YouTubeVideo { id: string; channelId?: string; channelTitle?: string }
/** Resumable upload: first the video's details, then the file itself, streamed. `quiet`: no word to the subscribers (YouTube tells them unless asked not to). */
export async function uploadYouTube(access: string, file: VideoFile, meta: { title: string; description: string; privacy: "public" | "unlisted" | "private"; quiet?: boolean }, f: Fetch = fetch): Promise<YouTubeVideo> {
  const size = file.size + (file.tail?.length ?? 0);
  const start = await f(`https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status${meta.quiet ? "&notifySubscribers=false" : ""}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${access}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Length": String(size),
      "X-Upload-Content-Type": "video/mp4",
    },
    body: JSON.stringify({
      snippet: { title: meta.title, description: meta.description, categoryId: "22" },
      status: { privacyStatus: meta.privacy, selfDeclaredMadeForKids: false },
    }),
  });
  if (!start.ok) throw await ytError(start);
  const session = start.headers.get("Location");
  if (!session) throw new PublishError("YouTube не дал адрес для загрузки.");
  const put = await f(session, {
    method: "PUT",
    headers: { "Content-Type": "video/mp4" }, // the length comes from the stream
    body: joinedStream(file.tail ? [file.body, file.tail] : [file.body], size),
  });
  if (!put.ok) throw await ytError(put);
  const v = (await put.json()) as { id?: string; snippet?: { channelId?: string; channelTitle?: string } };
  if (!v.id) throw new PublishError("YouTube принял файл, но не вернул ссылку.");
  return { id: v.id, channelId: v.snippet?.channelId, channelTitle: v.snippet?.channelTitle };
}

/** Takes a video off the channel (needs `YT_EDIT`; developers.google.com/youtube/v3/docs/videos/delete). It is not there any more: done. */
export async function deleteYouTube(access: string, id: string, f: Fetch = fetch): Promise<void> {
  const res = await f(`https://www.googleapis.com/youtube/v3/videos?id=${encodeURIComponent(id)}`, { method: "DELETE", headers: { Authorization: `Bearer ${access}` } });
  if (res.ok || res.status === 404) return;
  const e = await ytError(res);
  if (e.code === "reauth") throw e;
  if (e.code === "insufficientPermissions") throw new PublishError("Боту не разрешили удалять ролики с YouTube.", "right");
  throw new PublishError(e.code === "quotaExceeded" ? "У YouTube закончилась дневная норма для приложения. Попробуйте завтра или удалите ролик в YouTube Studio."
    : `YouTube не дал боту удалить ролик (${res.status}). Удалите его в YouTube Studio.`);
}

/** Which channel the access belongs to (needs `youtube.readonly`); null when Google does not say. */
export async function youtubeChannel(access: string, f: Fetch = fetch): Promise<Who | null> {
  try {
    const res = await f("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", { headers: { Authorization: `Bearer ${access}` } });
    if (!res.ok) return null;
    const c = ((await res.json()) as { items?: { id?: string; snippet?: { title?: string; customUrl?: string; thumbnails?: { medium?: { url?: string }; default?: { url?: string } } } }[] }).items?.[0];
    const t = c?.snippet?.thumbnails, avatar = t?.medium?.url ?? t?.default?.url;
    return c?.id ? { remoteId: c.id, name: c.snippet?.title ?? null, handle: c.snippet?.customUrl ?? null, ...(avatar?.startsWith("https://") ? { avatar } : {}) } : null;
  } catch { return null; }
}

/** The YouTube channel as its viewers see it. */
export interface ChannelCard { name: string; handle: string | null; avatar: string | null }
const WEEK = 7 * 24 * 3600_000;
/**
 * The channel for «Как в YouTube» (Mi 2026-12-24): its name, «@handle» and picture. The picture is asked from YouTube when
 * there is none yet and then once a week, together with the name; when YouTube does not answer, in an hour again. Null:
 * no channel is connected.
 */
export async function channelCard(env: Env, userId: number, f: Fetch = fetch, now = Date.now()): Promise<ChannelCard | null> {
  const acc = await getAccount(env, userId, "youtube");
  if (!acc) return null;
  let who: Who = { name: acc.account_name, handle: acc.handle, avatar: acc.avatar };
  if (!acc.error && (acc.avatar_at ?? 0) < now - WEEK) {
    // The page waits for this answer: a slow YouTube gives way to what is known already.
    const fresh = await Promise.race([accessToken(env, acc, f).then((t) => youtubeChannel(t, f)).catch(() => null), sleep(4000).then(() => null)]);
    // Another channel behind the same sign-in is a matter of the panel, not of a picture.
    const mine = fresh && (!acc.remote_id || fresh.remoteId === acc.remote_id) ? fresh : null;
    if (mine) who = { name: mine.name ?? who.name, handle: mine.handle ?? who.handle, avatar: mine.avatar ?? null };
    await env.DB.prepare(`UPDATE social_accounts SET account_name = ?, handle = ?, avatar = ?, avatar_at = ? WHERE user_id = ? AND platform = 'youtube'`)
      .bind(who.name, who.handle ?? null, who.avatar ?? null, mine ? now : now - WEEK + 3600_000, userId).run();
  }
  return { name: who.name ?? "", handle: who.handle ?? null, avatar: who.avatar ?? null };
}

async function pinCall<T>(access: string, path: string, init: RequestInit, f: Fetch): Promise<T> {
  const res = await f(`${pinterestApi()}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json", ...(init.headers as Record<string, string> | undefined) },
  });
  const j = (await res.json().catch(() => ({}))) as T & { code?: number; message?: string };
  if (!res.ok) {
    if (res.status === 401) throw new PublishError("Доступ к Pinterest устарел. Подключите аккаунт заново.", "reauth");
    // 403 code 29: the app has Trial access, and Trial writes only to the sandbox.
    if (res.status === 403 && j.code === 29) throw new PublishError("Приложению Pinterest пока дан только пробный доступ. Нужен «стандартный доступ» (заявка в кабинете разработчика Pinterest).");
    throw new PublishError(`Pinterest ответил ошибкой ${res.status}${j.message ? `: ${j.message}` : ""}.`, res.status === 404 ? "gone" : "failed");
  }
  return j;
}
/** Takes a Pin off its board. It is not there any more: done. */
export async function deletePin(access: string, id: string, f: Fetch = fetch): Promise<void> {
  await pinCall(access, `/pins/${encodeURIComponent(id)}`, { method: "DELETE" }, f).catch((e) => { if (!(e instanceof PublishError && e.code === "gone")) throw e; });
}

export interface Board { id: string; name: string }

export async function listBoards(access: string, f: Fetch = fetch): Promise<Board[]> {
  const j = await pinCall<{ items?: { id: string; name: string }[] }>(access, "/boards?page_size=50", { method: "GET" }, f);
  return (j.items ?? []).map((b) => ({ id: String(b.id), name: String(b.name) }));
}

export async function createBoard(access: string, name: string, f: Fetch = fetch): Promise<Board> {
  const b = await pinCall<{ id: string; name: string }>(access, "/boards", { method: "POST", body: JSON.stringify({ name }) }, f);
  return { id: String(b.id), name: String(b.name) };
}

export async function pinterestUser(access: string, f: Fetch = fetch): Promise<string | null> {
  try {
    const u = await pinCall<{ username?: string }>(access, "/user_account", { method: "GET" }, f);
    return u.username ?? null;
  } catch { return null; }
}

/** The pieces around the file in a multipart/form-data body: every upload parameter, then the file as `file`. */
export function multipartParts(fields: Record<string, string>, fileName: string, boundary: string): { head: Uint8Array; tail: Uint8Array } {
  const enc = new TextEncoder();
  let head = "";
  for (const [k, v] of Object.entries(fields)) head += `--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`;
  head += `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${fileName}"\r\nContent-Type: video/mp4\r\n\r\n`;
  return { head: enc.encode(head), tail: enc.encode(`\r\n--${boundary}--\r\n`) };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Register the video, send it to Pinterest's storage, wait until it is processed, then make the Pin. Returns the Pin id. */
export async function uploadPinterest(access: string, file: VideoFile, meta: { title: string; description: string; boardId: string },
  f: Fetch = fetch, wait: (ms: number) => Promise<unknown> = sleep): Promise<string> {
  const media = await pinCall<{ media_id: string; upload_url: string; upload_parameters: Record<string, string> }>(access, "/media",
    { method: "POST", body: JSON.stringify({ media_type: "video" }) }, f);
  const boundary = `----montazher${crypto.randomUUID().replace(/-/g, "")}`;
  const { head, tail } = multipartParts(media.upload_parameters ?? {}, "video.mp4", boundary);
  const total = head.length + file.size + tail.length;
  const up = await f(media.upload_url, {
    method: "POST",
    headers: { "Content-Type": `multipart/form-data; boundary=${boundary}` }, // the length comes from the stream
    body: joinedStream([head, file.body, tail], total),
  });
  if (!up.ok) throw new PublishError(`Pinterest не принял файл (${up.status}).`);
  // Processing usually takes seconds; give it up to 10 minutes.
  for (let i = 0; ; i++) {
    const st = await pinCall<{ status?: string }>(access, `/media/${media.media_id}`, { method: "GET" }, f);
    if (st.status === "succeeded") break;
    if (st.status === "failed") throw new PublishError("Pinterest не смог обработать видео.");
    if (i >= 120) throw new PublishError("Pinterest слишком долго обрабатывает видео. Попробуйте позже.");
    await wait(5000);
  }
  const pin = await pinCall<{ id: string }>(access, "/pins", {
    method: "POST",
    body: JSON.stringify({
      board_id: meta.boardId,
      title: meta.title,
      description: meta.description,
      media_source: { source_type: "video_id", media_id: media.media_id, cover_image_key_frame_time: 1 },
    }),
  }, f);
  return String(pin.id);
}

// ---------- the flow in the chat ----------

export interface PublicationRow {
  id: string; user_id: number; job_id: string; chat_id: number; platform: Platform; status: string;
  privacy: string | null; board_id: string | null; remote_id: string | null; url: string | null; error: string | null;
  /** The line of the queue it went out from; null: a button in the chat. */
  queue_id: string | null; checked_at: number | null; is_short: number | null; note: string | null;
  /** «Пробный ролик» (`publish-trial.ts`): the thread it was made for. Such an upload is not «out»; on YouTube it is by the link only. */
  trial: string | null;
  /** The message in the chat that tells how this trial upload ended; 0: being sent. */
  report: number | null;
  /** The uploaded reciter of the reel and the name it stands with in the description («»: none), and where a post's number belongs. */
  reciter_id: string | null; reciter_name: string | null; account_id: string | null;
  created_at: number; updated_at: number;
}
/** The button of a trial reel: where it goes is chosen on the page of its thread. */
export const TRIAL_SEND = "📣 Отправить пробный";
export const trialSend = (env: Pick<Env, "PUBLIC_URL">, thread: string): InlineButton => ({ text: TRIAL_SEND, web_app: { url: threadUrl(env, thread, true) } });
/** An upload the person may still begin. A trial that failed is sent again by the same button. */
const canSend = (pub: Pick<PublicationRow, "status" | "trial">): boolean => pub.status === "draft" || (pub.trial !== null && pub.status === "error");

export function newPubId(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(8)).buffer as ArrayBuffer);
}

export function getPublication(env: Env, id: string) {
  return env.DB.prepare(`SELECT * FROM publications WHERE id = ?`).bind(id).first<PublicationRow>();
}

/** The address of the platform's sign-in page, good for 30 minutes. */
export async function connectLink(env: Env, userId: number, p: Platform, o: { pub?: string; web?: boolean } = {}): Promise<string> {
  return authUrl(env, p, await signState(env.INTERNAL_SECRET, { u: userId, p, ...(o.pub ? { pub: o.pub } : {}), ...(o.web ? { w: 1 as const } : {}), exp: Date.now() + 30 * 60_000 }));
}
export async function connectKeyboard(env: Env, userId: number, p: Platform, pubId?: string): Promise<InlineKeyboard> {
  // A channel is chosen in the panel: Telegram has no sign-in page for it.
  if (p === "telegram") return [[{ text: "✈️ Выбрать канал", web_app: { url: panelUrl(env) } }]];
  return [[{ text: `🔑 Войти в ${PLATFORM_NAMES[p]}`, url: await connectLink(env, userId, p, { pub: pubId }) }]];
}

/** «▶️ В YouTube» / «📌 В Pinterest» pressed under a video. */
export async function startPublish(env: Env, userId: number, chatId: number, job: JobRow, p: Platform): Promise<string | undefined> {
  if (!publishEnabled(env, userId)) return "Публикация пока в пробном доступе";
  if (p !== "youtube" && p !== "pinterest") return "Откройте «Все соцсети» под роликом";
  if (!platformReady(env, p)) return `${PLATFORM_NAMES[p]} ещё не подключён к боту`;
  if (job.user_id !== userId || job.status !== "done" || !job.output_key || job.output_key.endsWith(".mp3")) return "Ролик не найден";
  const id = newPubId();
  const now = Date.now();
  await env.DB.prepare(`INSERT INTO publications (id, user_id, job_id, chat_id, platform, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'draft', ?, ?)`)
    .bind(id, userId, job.id, chatId, p, now, now).run();
  const acc = await liveAccount(env, userId, p);
  if (!acc) {
    const tg = Telegram.from(env);
    await tg.sendMessage(chatId,
      `Чтобы публиковать в ${PLATFORM_NAMES[p]}, подключите аккаунт один раз. Нажмите кнопку, войдите на сайте ${PLATFORM_NAMES[p]} и разрешите загрузку видео. ` +
      `Пароль вводится на сайте ${PLATFORM_NAMES[p]}, бот его не видит.` +
      (p === "youtube" ? `\n\nЕсли Google предупредит, что приложение не проверено, нажмите «Дополнительные настройки» → «Перейти».` : ""),
      await connectKeyboard(env, userId, p, id));
    return undefined;
  }
  await sendConfirm(env, (await getPublication(env, id))!, acc);
  return undefined;
}

/** Where YouTube will put the reel (Mi 2026-12-22: «как понять, что будет публиковаться именно в Shorts?»). */
export function shortsLine(sec: number | null | undefined, format: string | null | undefined): string {
  if (isShorts(sec, format)) return "Выйдет в Shorts: ролик вертикальный и не длиннее 3 минут.";
  return isTall(format) ? "Ролик длиннее 3 минут: YouTube покажет его как обычное видео, а не Shorts." : "Ролик горизонтальный: YouTube покажет его как обычное видео, а не Shorts.";
}

/** The question before the upload: YouTube for everyone or by link; Pinterest on which board. */
export async function sendConfirm(env: Env, pub: PublicationRow, acc: AccountRow, f: Fetch = fetch): Promise<void> {
  const tg = Telegram.from(env);
  // The person has signed in to send a trial reel: the platforms are chosen on the page of its thread.
  if (pub.trial) return void (await tg.sendMessage(pub.chat_id, "Теперь пробный ролик можно отправить.", [[trialSend(env, pub.trial)]]));
  const job = await env.DB.prepare(`SELECT j.duration_sec, j.text_spec, p.title, json_extract(j.brandbook, '$.format') AS format, ${JOB_POST} FROM jobs j JOIN projects p ON p.id = j.project_id WHERE j.id = ?`)
    .bind(pub.job_id).first<{ duration_sec: number | null; text_spec: string | null; title: string | null; format: string | null; reciter_now: string | null; thread_now: string | null }>();
  const { title } = postTexts(job?.title ?? null, job ? quranPost(job, PLATFORM_LINKS[pub.platform]) : null, pub.platform);
  const who = acc.account_name ? ` (${escapeHtml(acc.account_name)})` : "";
  // The queue or an earlier tap may have posted this reel already: say so before a second post.
  const before = await env.DB.prepare(`SELECT url FROM publications WHERE job_id = ? AND platform = ? AND status = 'done' AND trial IS NULL AND id != ? ORDER BY updated_at DESC LIMIT 1`)
    .bind(pub.job_id, pub.platform, pub.id).first<{ url: string | null }>();
  const again = before ? `\n⚠️ Этот ролик там уже вышел${before.url ? `: <a href="${escapeHtml(before.url)}">${escapeHtml(before.url)}</a>` : ""}. Опубликуется ещё раз.\n` : "";
  if (pub.platform === "youtube") {
    await tg.sendMessage(pub.chat_id,
      `▶️ <b>Публикация в YouTube</b>${who}\nНазвание: «${escapeHtml(title)}»\n` + again + `\n${shortsLine(job?.duration_sec, job?.format)}\n` +
      `\nКак опубликовать?`,
      [[{ text: "🌍 Открыто всем", callback_data: `pc:${pub.id}:public` }, { text: "🔗 По ссылке", callback_data: `pc:${pub.id}:unlisted` }],
       [{ text: "✖️ Отмена", callback_data: `pc:${pub.id}:cancel` }]]);
    return;
  }
  let board = pub.board_id ? { id: pub.board_id, name: pub.board_id === acc.board_id ? acc.board_name ?? "" : "" } : acc.board_id ? { id: acc.board_id, name: acc.board_name ?? "" } : null;
  if (!board) {
    try {
      const boards = await listBoards(await accessToken(env, acc, f), f);
      if (boards[0]) board = boards[0];
    } catch (e) {
      if (e instanceof PublishError) return void (await tg.sendMessage(pub.chat_id, `😔 ${escapeHtml(e.userText)}`, e.code === "reauth" ? await connectKeyboard(env, pub.user_id, "pinterest", pub.id) : undefined));
      throw e;
    }
  }
  if (board) await env.DB.prepare(`UPDATE publications SET board_id = ? WHERE id = ?`).bind(board.id, pub.id).run();
  await tg.sendMessage(pub.chat_id,
    `📌 <b>Публикация в Pinterest</b>${who}\nНазвание: «${escapeHtml(title)}»\n` + again +
    `Доска: ${board ? `«${escapeHtml(board.name || "выбранная")}»` : "«ИИ-монтажёр» (создам новую)"}`,
    [[{ text: "📌 Опубликовать", callback_data: `pc:${pub.id}:go` }, { text: "🗂 Другая доска", callback_data: `pc:${pub.id}:boards` }],
     [{ text: "✖️ Отмена", callback_data: `pc:${pub.id}:cancel` }]]);
}

/** Buttons under the confirm question: `public` / `unlisted` / `go` / `boards` / `b<N>` / `cancel`. */
export async function onPublishChoice(env: Env, userId: number, pubId: string, opt: string, f: Fetch = fetch): Promise<string | undefined> {
  const pub = await getPublication(env, pubId);
  if (!pub || pub.user_id !== userId) return "Публикация не найдена";
  if (!canSend(pub)) return pub.status === "cancelled" ? "Уже отменено" : "Уже отправлено";
  const tg = Telegram.from(env);
  const now = Date.now();
  if (opt === "cancel") {
    await env.DB.prepare(`UPDATE publications SET status = 'cancelled', updated_at = ? WHERE id = ? AND status = 'draft'`).bind(now, pub.id).run();
    return "Отменено";
  }
  const acc = await liveAccount(env, userId, pub.platform);
  if (!acc) {
    await tg.sendMessage(pub.chat_id, `Аккаунт ${PLATFORM_NAMES[pub.platform]} не подключён.`, await connectKeyboard(env, userId, pub.platform, pub.id));
    return undefined;
  }
  if (pub.platform === "pinterest" && (opt === "boards" || /^b\d+$/.test(opt))) {
    let boards: Board[];
    try { boards = await listBoards(await accessToken(env, acc, f), f); } catch (e) {
      if (e instanceof PublishError) return e.userText.slice(0, 190);
      throw e;
    }
    if (opt === "boards") {
      const shown = boards.slice(0, 10);
      const rows: InlineKeyboard = shown.map((b, i) => [{ text: b.name.slice(0, 60), callback_data: `pc:${pub.id}:b${i}` }]);
      rows.push([{ text: "➕ Новая доска «ИИ-монтажёр»", callback_data: `pc:${pub.id}:bnew` }]);
      await tg.sendMessage(pub.chat_id, shown.length ? "На какую доску положить ролик?" : "Досок пока нет. Создам новую:", rows);
      return undefined;
    }
    const b = boards[Number(opt.slice(1))];
    if (!b) return "Доска не найдена";
    await env.DB.prepare(`UPDATE social_accounts SET board_id = ?, board_name = ?, updated_at = ? WHERE user_id = ? AND platform = 'pinterest'`).bind(b.id, b.name, now, userId).run();
    await env.DB.prepare(`UPDATE publications SET board_id = ? WHERE id = ?`).bind(b.id, pub.id).run();
    await sendConfirm(env, { ...pub, board_id: b.id }, { ...acc, board_id: b.id, board_name: b.name }, f);
    return `Доска «${b.name.slice(0, 40)}»`;
  }
  if (pub.platform === "pinterest" && opt === "bnew") {
    await env.DB.prepare(`UPDATE publications SET board_id = NULL WHERE id = ?`).bind(pub.id).run();
    await env.DB.prepare(`UPDATE social_accounts SET board_id = NULL, board_name = NULL WHERE user_id = ? AND platform = 'pinterest'`).bind(userId).run();
    opt = "go";
    pub.board_id = null;
  }
  // The button of an earlier trial, «Отправить пробный» without a choice: to YouTube and by the link only, whatever it says.
  const privacy = pub.trial ? "unlisted" : pub.platform === "youtube" ? (opt === "public" || opt === "unlisted" ? opt : null) : opt === "go" ? "public" : null;
  if (!privacy) return undefined;
  const r = await env.DB.prepare(`UPDATE publications SET status = 'queued', privacy = ?, error = NULL, report = NULL, updated_at = ? WHERE id = ? AND status = ?`).bind(privacy, now, pub.id, pub.status).run();
  if (!r.meta.changes) return "Уже отправлено";
  await env.RENDER_QUEUE.send({ publishId: pub.id });
  if (pub.trial) {
    // The reel is on its way already: a message that did not get through must not look like a failed press on the page.
    await tg.sendMessage(pub.chat_id, "⏳ Загружаю пробный ролик на YouTube. Пришлю ссылку, когда закончу.").catch((e) => console.error("trial message", e));
    return "Загружаю…";
  }
  await tg.sendMessage(pub.chat_id, `⏳ Загружаю ролик в ${PLATFORM_NAMES[pub.platform]}. Пришлю ссылку, когда закончу.`);
  return "Загружаю…";
}

type PubJob = JobRow & { project_title: string | null; own_title: string | null; own_description: string | null; reciter_now: string | null; thread_now: string | null };

/** The open Telegram channel this very reel goes to or is already in; null: nowhere to send for its sources. */
export async function channelOf(env: Env, pub: Pick<PublicationRow, "user_id" | "job_id">): Promise<string | null> {
  const r = await env.DB.prepare(`SELECT a.handle FROM social_accounts a WHERE a.user_id = ? AND a.platform = 'telegram' AND a.error IS NULL
    AND EXISTS (SELECT 1 FROM publications p WHERE p.user_id = a.user_id AND p.job_id = ? AND p.platform = 'telegram' AND p.status IN ('queued', 'uploading', 'done'))`)
    .bind(pub.user_id, pub.job_id).first<{ handle: string | null }>();
  return r?.handle ?? null;
}

/** The upload itself, by platform. Returns the post's id and address, and the title it went out with. */
async function deliver(env: Env, pub: PublicationRow, job: PubJob, acc: AccountRow, f: Fetch): Promise<{ remoteId: string; url: string; title: string }> {
  const { w, h, format } = frameOf(job.brandbook);
  const short = isShorts(job.duration_sec, format);
  // The links in the description carry the platform's mark: the admin counts who came from YouTube or Pinterest.
  const tpl = await templateOf(env, pub.user_id);
  const texts = postTexts(job.project_title, quranPost(job, PLATFORM_LINKS[pub.platform], tpl), pub.platform,
    { title: job.own_title, description: ownWords({ ...job, description: job.own_description }, tpl), short, channel: pub.platform === "telegram" ? null : await channelOf(env, pub) });
  const { title } = texts;
  const access = pub.platform === "telegram" ? "" : await accessToken(env, acc, f);
  if (pub.platform === "instagram") {
    // Instagram takes the file by its address, not from our hands: a signed link to this very file, for three hours.
    const remote = await uploadInstagram(access, acc.remote_id ?? "", { videoUrl: await pubFileUrl(env, pub.id), caption: captionOf(texts) }, f);
    return { remoteId: remote.id, url: remote.permalink ?? `https://www.instagram.com/${acc.handle ?? ""}`, title };
  }
  const obj = await env.BUCKET.get(job.output_key!);
  if (!obj) throw new PublishError("Готовый файл уже удалён из хранилища.");
  if (pub.platform === "telegram") {
    return { ...(await sendToChannel(env, acc, { bytes: () => obj.arrayBuffer(), size: obj.size, width: w, height: h, duration: job.duration_sec }, texts, pub.trial !== null)), title };
  }
  if (pub.platform === "youtube") {
    const v = await uploadYouTube(access, { body: obj.body, size: obj.size, ...(pub.trial ? { tail: freeBox(pub.id) } : {}) },
      { ...texts, privacy: pub.trial || pub.privacy === "unlisted" ? "unlisted" : "public", quiet: pub.trial !== null }, f);
    // An account connected before the panel had no name: the upload itself says which channel it is.
    if (!acc.account_name && v.channelTitle) {
      await env.DB.prepare(`UPDATE social_accounts SET account_name = ?, remote_id = COALESCE(remote_id, ?) WHERE user_id = ? AND platform = 'youtube'`).bind(v.channelTitle, v.channelId ?? null, pub.user_id).run();
    }
    return { remoteId: v.id, url: short ? `https://youtube.com/shorts/${v.id}` : `https://youtu.be/${v.id}`, title };
  }
  let boardId = pub.board_id;
  if (!boardId) {
    const boards = await listBoards(access, f);
    const b = boards.find((x) => x.name === "ИИ-монтажёр") ?? await createBoard(access, "ИИ-монтажёр", f);
    boardId = b.id;
    await env.DB.prepare(`UPDATE social_accounts SET board_id = ?, board_name = ? WHERE user_id = ? AND platform = 'pinterest'`).bind(b.id, b.name, pub.user_id).run();
  }
  const remoteId = await uploadPinterest(access, { body: obj.body, size: obj.size }, { ...texts, boardId }, f);
  return { remoteId, url: `https://www.pinterest.com/pin/${remoteId}/`, title };
}

/**
 * The other way round: the post leaves its platform (Mi 2026-12-24: «посмотрел, опубликовалось, всё нормально, проверил,
 * удалил»). Only a trial is ever deleted (`publish-trial.ts`). Instagram has no such right for our kind of app: Meta gives it
 * to «Instagram API with Facebook Login» alone (developers.facebook.com, IG Media, checked 2026-12-24).
 */
export async function takeDown(env: Env, pub: PublicationRow, acc: AccountRow | null, f: Fetch = fetch): Promise<void> {
  if (pub.platform === "telegram") return deleteFromChannel(env, pub.account_id ?? acc?.remote_id ?? null, pub.remote_id!);
  if (!acc) throw new PublishError(`Аккаунт ${PLATFORM_NAMES[pub.platform]} не подключён.`, "reauth");
  if (pub.account_id && acc.remote_id && pub.account_id !== acc.remote_id) throw new PublishError(`Ролик вышел в другом аккаунте ${PLATFORM_NAMES[pub.platform]}, у бота там доступа уже нет. Удалите его там сами.`);
  if (pub.platform === "youtube") return deleteYouTube(await accessToken(env, acc, f), pub.remote_id!, f);
  if (pub.platform === "pinterest") return deletePin(await accessToken(env, acc, f), pub.remote_id!, f);
  throw new PublishError("Instagram не даёт боту удалять ролики. Удалите его в самом Instagram.");
}
/** Is the post still there? False only when the platform itself says it is gone: the person may have deleted it by hand. A channel does not tell a bot. */
export async function stillOut(env: Env, pub: PublicationRow, acc: AccountRow, f: Fetch = fetch): Promise<boolean> {
  if (pub.platform === "telegram" || !pub.remote_id || (pub.account_id && acc.remote_id && pub.account_id !== acc.remote_id)) return true;
  const access = await accessToken(env, acc, f), get = (url: string) => f(url, { headers: { Authorization: `Bearer ${access}` } });
  if (pub.platform === "instagram") return instagramHas(access, acc.remote_id ?? "", pub.remote_id, f);
  if (pub.platform === "pinterest") return (await get(`${pinterestApi()}/pins/${encodeURIComponent(pub.remote_id)}`)).status !== 404;
  const res = await get(`https://www.googleapis.com/youtube/v3/videos?part=id&id=${encodeURIComponent(pub.remote_id)}`);
  const items = res.ok ? ((await res.json().catch(() => ({}))) as { items?: unknown[] }).items : undefined;
  return !Array.isArray(items) || items.length > 0;
}

/**
 * The queue's part: the upload itself. Never throws. The outcome of a button in the chat goes to the chat from here; a
 * reel of the publishing queue is reported once for all its platforms (`afterPublication` in `publish-queue.ts`), and so is
 * a trial reel (`tellTrial` in `publish-trial.ts`).
 */
export async function runPublication(env: Env, pubId: string, f: Fetch = fetch): Promise<void> {
  const claimed = await env.DB.prepare(`UPDATE publications SET status = 'uploading', error = NULL, updated_at = ? WHERE id = ? AND status = 'queued'`).bind(Date.now(), pubId).run();
  if (!claimed.meta.changes) return; // already taken (a repeated queue message)
  const pub = (await getPublication(env, pubId))!;
  const name = PLATFORM_NAMES[pub.platform];
  const say = async (text: string, keyboard?: InlineKeyboard) => { if (!pub.queue_id && !pub.trial) await Telegram.from(env).sendMessage(pub.chat_id, text, keyboard).catch((e) => console.error("publish message", e)); };
  try {
    const found = await env.DB.prepare(`SELECT j.*, p.title AS project_title, q.title AS own_title, q.description AS own_description, ${JOB_POST}
        FROM jobs j JOIN projects p ON p.id = j.project_id LEFT JOIN publish_queue q ON q.id = ? WHERE j.id = ?`)
      .bind(pub.queue_id, pub.job_id).first<PubJob>();
    if (!found?.output_key) throw new PublishError("Готовый файл не найден.");
    const acc = await liveAccount(env, pub.user_id, pub.platform);
    if (!acc) throw new PublishError(`Аккаунт ${name} не подключён.`, "reauth");
    // «Коран по темам»: the page of sources says what the description says. Without it the reel goes out as it is.
    const job = await syncTopicDalil(env, found).catch((e) => { console.error("sources: topic", found.id, e); return found; });
    const { remoteId, url, title } = await deliver(env, pub, job, acc, f);
    // Which name it went out with: when an unknown reciter gets a name, the panel finds these posts (`publish-rename.ts`).
    const by = ownReciterOf(job);
    await env.DB.prepare(`UPDATE publications SET status = 'done', remote_id = ?, url = ?, reciter_id = ?, reciter_name = ?, account_id = ?, updated_at = ? WHERE id = ?`)
      .bind(remoteId, url, by?.id ?? null, by?.now ?? null, acc.remote_id, Date.now(), pub.id).run();
    if (by && by.was !== by.now) await renameDalil(env, job).catch((e) => console.error("sources: reciter", e));
    // The title it went out with stays with it, on the other platforms too: the thread may call its next reels otherwise.
    if (pub.queue_id) await env.DB.prepare(`UPDATE publish_queue SET title = ? WHERE id = ? AND title IS NULL`).bind(title, pub.queue_id).run();
    await say(`✅ Опубликовано в ${name}: <a href="${escapeHtml(url)}">${escapeHtml(url)}</a>` +
      (pub.platform === "youtube" ? `\nYouTube ещё несколько минут обрабатывает видео, потом оно откроется по ссылке.` : "") +
      (pub.platform === "pinterest" && APPS.pinterest.trial ? `\n(Пробный режим Pinterest: пин виден только вам.)` : ""));
  } catch (e) {
    const err = e instanceof PublishError ? e : new PublishError(`Не получилось загрузить: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
    console.error("publish failed", pub.id, e);
    await env.DB.prepare(`UPDATE publications SET status = 'error', error = ?, updated_at = ? WHERE id = ?`).bind(err.message.slice(0, 500), Date.now(), pub.id).run();
    if (err.code === "reauth") await markReauth(env, pub.user_id, pub.platform);
    await say(`😔 Не получилось опубликовать в ${name}. ${escapeHtml(err.userText)}`, err.code === "reauth" ? await connectKeyboard(env, pub.user_id, pub.platform) : undefined);
  }
}

// ---------- the file for Instagram ----------

const pubFileSig = async (env: Pick<Env, "INTERNAL_SECRET">, id: string, exp: number) => toHex(await hmacSha256(env.INTERNAL_SECRET, `pub-file|${id}|${exp}`)).slice(0, 40);
/** The address Instagram downloads the reel from: signed, for one publication, three hours. */
export async function pubFileUrl(env: Pick<Env, "INTERNAL_SECRET" | "PUBLIC_URL">, pubId: string, now = Date.now()): Promise<string> {
  const exp = now + 3 * 3600_000;
  return `${env.PUBLIC_URL}/dl/pub/${pubId}/video.mp4?e=${exp}&s=${await pubFileSig(env, pubId, exp)}`;
}
/** The file by that address, whole or in parts (`Range`): R2's own signed links allow only one method each. */
export async function pubFileResponse(env: Env, req: { method: string; range: string | null }, pubId: string, exp: number, sig: string, now = Date.now()): Promise<Response> {
  if (!Number.isFinite(exp) || exp < now || !safeEqual(sig, await pubFileSig(env, pubId, exp))) return new Response("expired", { status: 403 });
  const row = await env.DB.prepare(`SELECT j.output_key FROM publications b JOIN jobs j ON j.id = b.job_id WHERE b.id = ?`).bind(pubId).first<{ output_key: string | null }>();
  const head = row?.output_key ? await env.BUCKET.head(row.output_key) : null;
  if (!head) return new Response("not found", { status: 404 });
  const h: Record<string, string> = { "Content-Type": "video/mp4", "Accept-Ranges": "bytes", "Cache-Control": "private, no-store" };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.range ?? "");
  if (m && (m[1] || m[2])) {
    const from = m[1] ? Number(m[1]) : Math.max(0, head.size - Number(m[2])), to = m[1] && m[2] ? Math.min(Number(m[2]), head.size - 1) : head.size - 1;
    if (from > to) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${head.size}` } });
    const part = { ...h, "Content-Range": `bytes ${from}-${to}/${head.size}`, "Content-Length": String(to - from + 1) };
    if (req.method === "HEAD") return new Response(null, { status: 206, headers: part });
    const obj = await env.BUCKET.get(row!.output_key!, { range: { offset: from, length: to - from + 1 } });
    return obj ? new Response(obj.body, { status: 206, headers: part }) : new Response("not found", { status: 404 });
  }
  if (req.method === "HEAD") return new Response(null, { headers: { ...h, "Content-Length": String(head.size) } });
  const obj = await env.BUCKET.get(row!.output_key!);
  return obj ? new Response(obj.body, { headers: { ...h, "Content-Length": String(head.size) } }) : new Response("not found", { status: 404 });
}

/** The sign-in came back to `/oauth/<platform>/callback`. `text` is the page the person sees, `back` — its button. */
export async function finishOAuth(env: Env, p: Platform, q: { code?: string; state?: string; error?: string }, f: Fetch = fetch): Promise<{ ok: boolean; text: string; back?: string }> {
  const st = q.state ? await readState(env.INTERNAL_SECRET, q.state) : null;
  if (!st || st.p !== p) return { ok: false, text: "Ссылка для входа устарела. Откройте «Публикации» и нажмите «Подключить» ещё раз." };
  const pub = st.pub ? await getPublication(env, st.pub) : null;
  // In a browser the page can lead straight back, to the panel or to the thread of the trial reel; inside Telegram it is still open behind.
  const back = st.w ? (pub?.trial ? threadUrl(env, pub.trial) : panelUrl(env)) : undefined;
  const home = st.w ? "" : " Вернитесь в Telegram.";
  if (q.error || !q.code) return { ok: false, text: `Вход в ${PLATFORM_NAMES[p]} отменён.${home}`, back };
  if (!platformReady(env, p)) return { ok: false, text: `${PLATFORM_NAMES[p]} ещё не подключён к боту.`, back };
  let t: Tokens;
  try { t = await exchangeCode(env, p, q.code, f); } catch (e) {
    return { ok: false, text: e instanceof PublishError ? e.userText : `${PLATFORM_NAMES[p]} не выдал доступ. Попробуйте ещё раз.`, back };
  }
  if (p === "youtube" && !t.refresh) return { ok: false, text: "Google не выдал постоянный доступ. Попробуйте войти ещё раз.", back };
  // Google lets the person untick a right on its page; without the upload one nothing can be published.
  if (p === "youtube" && t.scope && !t.scope.split(" ").includes(YT_UPLOAD)) return { ok: false, text: "На странице Google осталась снята галочка «загрузка видео». Войдите ещё раз и отметьте все галочки.", back };
  let who: Who | null = null;
  if (p === "youtube") who = await youtubeChannel(t.access, f);
  else if (p === "instagram") {
    try { who = await instagramMe(t.access, f); } catch (e) {
      return { ok: false, text: e instanceof PublishError ? e.userText : "Instagram не назвал аккаунт. Войдите ещё раз.", back };
    }
  }
  else { const name = await pinterestUser(t.access, f); who = { name, handle: name }; }
  await saveAccount(env, st.u, p, t, who ?? { name: null });
  // Descriptions that waited for the right to be changed: go on now.
  const edits = p !== "youtube" || Boolean(t.scope?.split(" ").includes(YT_EDIT));
  if (p === "youtube" && edits) {
    const w = await env.DB.prepare(`UPDATE publications SET rename_at = ? WHERE user_id = ? AND platform = 'youtube' AND rename_state = 'wait'`).bind(Date.now(), st.u).run();
    if (w.meta.changes) await env.RENDER_QUEUE.send({ rename: st.u });
  }
  const shown = whoLine(who);
  if (!st.w) {
    await Telegram.from(env).sendMessage(st.u, `✅ ${PLATFORM_NAMES[p]} подключён${shown ? `: ${escapeHtml(shown)}` : ""}. Куда и когда выходят ролики — в «Публикациях».`,
      [[{ text: "📣 Открыть публикации", web_app: { url: panelUrl(env) } }]]).catch(() => undefined);
  }
  const acc = pub?.user_id === st.u ? await getAccount(env, st.u, p) : null;
  if (pub && acc) {
    if (canSend(pub)) await sendConfirm(env, pub, acc, f).catch((e) => console.error("confirm after sign-in", e));
    // They signed in once more to let the bot delete the trial reel.
    else if (pub.trial && pub.status === "done" && (p !== "youtube" || canEdit(acc)) && !st.w) {
      await Telegram.from(env).sendMessage(pub.chat_id, `Теперь бот может удалить пробный ролик: ${PLATFORM_NAMES[p]}.`, [[{ text: "🗑 Удалить", callback_data: `pt:${pub.id}:yes` }]]).catch((e) => console.error("delete after sign-in", e));
    }
  }
  const left = edits ? "" : " Ролики выходить будут, а менять описания вышедших и удалять пробные бот не сможет: галочка «просмотр, изменение и удаление видео» осталась снята.";
  return { ok: true, text: `${PLATFORM_NAMES[p]} подключён${shown ? `: ${shown}` : ""}.${left}${home}`, back };
}
/** «Басаир (@basair_tafsir)». */
export const whoLine = (w: { name?: string | null; handle?: string | null } | null | undefined): string =>
  !w ? "" : w.name && w.handle && w.name !== w.handle ? `${w.name} (${w.handle.startsWith("@") ? w.handle : `@${w.handle}`})` : w.name || w.handle || "";

/** «Ссылка для браузера» под ответом на /accounts: панель с компьютера, только владельцу (пропуск — `webpass.ts`). */
export const PANEL_WEB = "ac:web:link";
/** `/accounts`: what is connected, and the button to the panel where it is connected, switched on and off. */
export async function sendAccounts(env: Env, userId: number, chatId: number): Promise<void> {
  const tg = Telegram.from(env);
  if (!publishEnabled(env, userId)) {
    await tg.sendMessage(chatId, "Публикация в соцсети пока не подключена.");
    return;
  }
  const accs = new Map((await listAccounts(env, userId)).map((a) => [a.platform, a]));
  const lines = PLATFORMS.map((p) => {
    const a = accs.get(p);
    const state = !a ? (platformReady(env, p) ? "не подключён" : "нужны ключи приложения") : a.error ? "нужно войти заново" : `${whoLine({ name: a.account_name, handle: a.handle }) || "подключён"}${a.enabled ? "" : ", публикация выключена"}`;
    return `${PLATFORM_NAMES[p]}: ${escapeHtml(state)}`;
  });
  await tg.sendMessage(chatId, `<b>Соцсети для публикации</b>\n${lines.join("\n")}\n\nПодключить, отключить, выбрать площадки и посмотреть очередь — в «Публикациях».`,
    [[{ text: "📣 Открыть публикации", web_app: { url: panelUrl(env) } }], ...(isOwner(env, userId) ? [[{ text: "💻 Ссылка для браузера", callback_data: PANEL_WEB }]] : [])]);
}

/** The small page shown in the browser after a sign-in. */
export function oauthPage(ok: boolean, text: string, back?: string): string {
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ИИ-монтажёр</title><style>body{font:17px/1.47 -apple-system,system-ui,sans-serif;margin:0;min-height:100vh;display:grid;place-items:center;background:#f2f2f7;color:#1c1c1e}
main{max-width:360px;margin:24px;padding:28px 24px;background:#fff;border-radius:16px;text-align:center}h1{font-size:22px;margin:0 0 8px}p{margin:0;color:#3c3c43}
a{display:block;margin-top:20px;padding:14px;border-radius:14px;background:#c5a059;color:#16130d;font-weight:600;text-decoration:none}
@media(prefers-color-scheme:dark){body{background:#000;color:#fff}main{background:#1c1c1e}p{color:#ebebf5}}</style></head>
<body><main><h1>${ok ? "✅ Готово" : "Не получилось"}</h1><p>${escapeHtml(text)}</p>${back ? `<a href="${escapeHtml(back)}">${back.includes("/app/factory/") ? "Вернуться к треду" : "Открыть публикации"}</a>` : ""}</main></body></html>`;
}
