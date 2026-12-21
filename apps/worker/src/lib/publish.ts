/**
 * Публикация готового ролика в YouTube Shorts и Pinterest (Mi 2026-12-15).
 *
 * Путь человека: под готовым роликом в чате кнопки «▶️ В YouTube» и «📌 В Pinterest». Первый раз бот присылает
 * кнопку входа (OAuth: человек сам входит на сайте площадки и разрешает загрузку, пароль нам не попадает).
 * Затем бот спрашивает, как публиковать (YouTube: всем или по ссылке; Pinterest: на какую доску), и ставит
 * загрузку в очередь. Загрузка идёт из R2 потоком, без чтения файла в память, и бот присылает ссылку.
 *
 * Токены лежат в D1 зашифрованными (AES-GCM, ключ из INTERNAL_SECRET). Состояние входа подписано HMAC
 * и живёт 30 минут, поэтому чужая ссылка входа не привяжет аккаунт к другому человеку.
 */
import type { Env } from "../env.ts";
import { hmacSha256, safeEqual, toHex } from "./crypto.ts";
import { isAdmin, type JobRow } from "./db.ts";
import { quranCaption } from "./quran.ts";
import { escapeHtml, Telegram, type InlineButton, type InlineKeyboard } from "./telegram.ts";

export type Platform = "youtube" | "pinterest";
export const PLATFORMS: readonly Platform[] = ["youtube", "pinterest"];
export const PLATFORM_NAMES: Record<Platform, string> = { youtube: "YouTube", pinterest: "Pinterest" };
/** Short codes for Telegram buttons (callback_data is at most 64 bytes). */
export const PLATFORM_CODES: Record<Platform, string> = { youtube: "yt", pinterest: "pin" };
export function platformFromCode(code: string): Platform | null {
  return (PLATFORMS.find((p) => PLATFORM_CODES[p] === code || p === code)) ?? null;
}

/** YouTube treats a vertical video up to 3 minutes as a Short. */
export const SHORTS_MAX_SEC = 180;

type Fetch = typeof fetch;
type PublishEnv = Pick<Env, "ADMIN_IDS" | "PUBLISH" | "GOOGLE_CLIENT_ID" | "GOOGLE_CLIENT_SECRET" | "PINTEREST_APP_ID" | "PINTEREST_APP_SECRET" | "PINTEREST_SANDBOX" | "PUBLIC_URL">;

/** Trial like «Текст в Reels»: admins first; the `PUBLISH=all` secret opens it to everyone. */
export function publishEnabled(env: Pick<Env, "ADMIN_IDS" | "PUBLISH">, userId: number): boolean {
  return env.PUBLISH === "all" || isAdmin(env, userId);
}

/** A platform shows up only once the owner has put its app keys into the secrets. */
export function platformReady(env: PublishEnv, p: Platform): boolean {
  return p === "youtube" ? Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) : Boolean(env.PINTEREST_APP_ID && env.PINTEREST_APP_SECRET);
}

/** The «▶️ В YouTube · 📌 В Pinterest» row under a finished video, or null when there is nothing to show. */
export function publishRow(env: PublishEnv, userId: number, jobId: string): InlineButton[] | null {
  if (!publishEnabled(env, userId)) return null;
  const row: InlineButton[] = [];
  if (platformReady(env, "youtube")) row.push({ text: "▶️ В YouTube", callback_data: `pub:${jobId}:yt` });
  if (platformReady(env, "pinterest")) row.push({ text: "📌 В Pinterest", callback_data: `pub:${jobId}:pin` });
  return row.length ? row : null;
}

// ---------- signed OAuth state ----------

export interface OAuthState { u: number; p: Platform; pub?: string; exp: number }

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
/** Only the upload right: the bot can add videos to the channel and nothing else (no reading, no deleting). */
export const YOUTUBE_SCOPE = "https://www.googleapis.com/auth/youtube.upload";
const PINTEREST_AUTH = "https://www.pinterest.com/oauth/";
/** Pinterest wants the read scopes too to create a Pin on a board. */
export const PINTEREST_SCOPES = "boards:read,boards:write,pins:read,pins:write,user_accounts:read";

/** Pinterest's Trial access works only in the sandbox (`PINTEREST_SANDBOX=1`); Standard access uses the real API. */
export function pinterestApi(env: Pick<Env, "PINTEREST_SANDBOX">): string {
  return env.PINTEREST_SANDBOX && env.PINTEREST_SANDBOX !== "0" ? "https://api-sandbox.pinterest.com/v5" : "https://api.pinterest.com/v5";
}

export function redirectUri(env: Pick<Env, "PUBLIC_URL">, p: Platform): string {
  return `${env.PUBLIC_URL}/oauth/${p}/callback`;
}

export function authUrl(env: PublishEnv, p: Platform, state: string): string {
  const u = new URL(p === "youtube" ? GOOGLE_AUTH : PINTEREST_AUTH);
  const q = u.searchParams;
  q.set("client_id", (p === "youtube" ? env.GOOGLE_CLIENT_ID : env.PINTEREST_APP_ID) ?? "");
  q.set("redirect_uri", redirectUri(env, p));
  q.set("response_type", "code");
  q.set("state", state);
  if (p === "youtube") {
    q.set("scope", YOUTUBE_SCOPE);
    // offline + consent: Google gives a refresh token, so the bot can upload later without a new sign-in.
    q.set("access_type", "offline");
    q.set("prompt", "consent");
  } else {
    q.set("scope", PINTEREST_SCOPES);
  }
  return u.toString();
}

export interface Tokens { access: string; refresh?: string; expiresIn: number }

export class PublishError extends Error {
  userText: string;
  code: string;
  constructor(userText: string, code = "failed") { super(userText); this.userText = userText; this.code = code; }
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
    res = await f(`${pinterestApi(env)}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: `Basic ${btoa(`${env.PINTEREST_APP_ID}:${env.PINTEREST_APP_SECRET}`)}` },
      body: new URLSearchParams(params),
    });
  }
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; message?: string };
  if (!res.ok || !j.access_token) {
    // invalid_grant: the person took the access back (or it ran out): a new sign-in is needed.
    if (j.error === "invalid_grant" || res.status === 401) throw new PublishError(`Доступ к ${PLATFORM_NAMES[p]} закрыт или устарел. Подключите аккаунт заново.`, "reauth");
    throw new PublishError(`${PLATFORM_NAMES[p]} не выдал доступ (${res.status} ${j.error ?? j.message ?? ""}).`.trim());
  }
  return { access: j.access_token, refresh: j.refresh_token, expiresIn: Number(j.expires_in) || 3600 };
}

export function exchangeCode(env: PublishEnv, p: Platform, code: string, f: Fetch = fetch): Promise<Tokens> {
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
}

export function getAccount(env: Env, userId: number, p: Platform) {
  return env.DB.prepare(`SELECT * FROM social_accounts WHERE user_id = ? AND platform = ?`).bind(userId, p).first<AccountRow>();
}

export async function saveAccount(env: Env, userId: number, p: Platform, t: Tokens, name: string | null): Promise<void> {
  const now = Date.now();
  const refresh = await sealToken(env.INTERNAL_SECRET, t.refresh ?? t.access);
  const access = await sealToken(env.INTERNAL_SECRET, t.access);
  await env.DB.prepare(
    `INSERT INTO social_accounts (user_id, platform, account_name, refresh_enc, access_enc, access_expires, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, platform) DO UPDATE SET account_name = excluded.account_name, refresh_enc = excluded.refresh_enc,
       access_enc = excluded.access_enc, access_expires = excluded.access_expires, updated_at = excluded.updated_at`,
  ).bind(userId, p, name, refresh, access, now + t.expiresIn * 1000, now, now).run();
}

/** A working access token: the saved one while it is fresh, otherwise a new one from the refresh token. */
export async function accessToken(env: Env, acc: AccountRow, f: Fetch = fetch): Promise<string> {
  if (acc.access_enc && (acc.access_expires ?? 0) > Date.now() + 5 * 60_000) return openToken(env.INTERNAL_SECRET, acc.access_enc);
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

/** Title and description of the post: the project's title, or for a Quran reel its ayahs, reciter and translation. */
export function postTexts(projectTitle: string | null, quran: string | null, p: Platform): { title: string; description: string } {
  const clean = (s: string) => s.replace(/[<>]/g, "").replace(/\s+/g, " ").trim();
  let title: string, desc: string[] = [];
  if (quran) {
    const lines = quran.split("\n").filter((l) => !l.startsWith("Изменить"));
    title = clean(lines[0].replace(/^📖\s*/, ""));
    desc = lines.slice(1);
  } else {
    title = clean(projectTitle ?? "") || "Новый ролик";
  }
  title = title.slice(0, 100);
  if (p === "youtube") desc.push("#Shorts");
  return { title, description: desc.join("\n").slice(0, p === "youtube" ? 5000 : 800) };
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

export interface VideoFile { body: ReadableStream<Uint8Array>; size: number }

const YT_REASONS: Record<string, string> = {
  quotaExceeded: "У YouTube закончилась дневная норма загрузок для приложения. Попробуйте завтра.",
  uploadLimitExceeded: "YouTube не принимает больше видео с этого канала сегодня. Попробуйте завтра.",
  youtubeSignupRequired: "У этого аккаунта Google ещё нет канала YouTube. Создайте канал на youtube.com и попробуйте снова.",
  forbidden: "YouTube не разрешил загрузку. Подключите аккаунт заново.",
};

async function ytError(res: Response): Promise<PublishError> {
  const j = (await res.json().catch(() => ({}))) as { error?: { errors?: { reason?: string }[]; message?: string } };
  const reason = j.error?.errors?.[0]?.reason ?? "";
  if (res.status === 401) return new PublishError("Доступ к YouTube устарел. Подключите аккаунт заново.", "reauth");
  return new PublishError(YT_REASONS[reason] ?? `YouTube ответил ошибкой ${res.status}${reason ? ` (${reason})` : ""}.`);
}

/** Resumable upload: first the video's details, then the file itself, streamed. Returns the video id. */
export async function uploadYouTube(access: string, file: VideoFile, meta: { title: string; description: string; privacy: "public" | "unlisted" | "private" }, f: Fetch = fetch): Promise<string> {
  const start = await f("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${access}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Length": String(file.size),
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
    body: joinedStream([file.body], file.size),
  });
  if (!put.ok) throw await ytError(put);
  const v = (await put.json()) as { id?: string };
  if (!v.id) throw new PublishError("YouTube принял файл, но не вернул ссылку.");
  return v.id;
}

async function pinCall<T>(env: PublishEnv, access: string, path: string, init: RequestInit, f: Fetch): Promise<T> {
  const res = await f(`${pinterestApi(env)}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json", ...(init.headers as Record<string, string> | undefined) },
  });
  const j = (await res.json().catch(() => ({}))) as T & { code?: number; message?: string };
  if (!res.ok) {
    if (res.status === 401) throw new PublishError("Доступ к Pinterest устарел. Подключите аккаунт заново.", "reauth");
    // 403 code 29: the app has Trial access, and Trial writes only to the sandbox.
    if (res.status === 403 && j.code === 29) throw new PublishError("Приложению Pinterest пока дан только пробный доступ. Нужен «стандартный доступ» (заявка в кабинете разработчика Pinterest).");
    throw new PublishError(`Pinterest ответил ошибкой ${res.status}${j.message ? `: ${j.message}` : ""}.`);
  }
  return j;
}

export interface Board { id: string; name: string }

export async function listBoards(env: PublishEnv, access: string, f: Fetch = fetch): Promise<Board[]> {
  const j = await pinCall<{ items?: { id: string; name: string }[] }>(env, access, "/boards?page_size=50", { method: "GET" }, f);
  return (j.items ?? []).map((b) => ({ id: String(b.id), name: String(b.name) }));
}

export async function createBoard(env: PublishEnv, access: string, name: string, f: Fetch = fetch): Promise<Board> {
  const b = await pinCall<{ id: string; name: string }>(env, access, "/boards", { method: "POST", body: JSON.stringify({ name }) }, f);
  return { id: String(b.id), name: String(b.name) };
}

export async function pinterestUser(env: PublishEnv, access: string, f: Fetch = fetch): Promise<string | null> {
  try {
    const u = await pinCall<{ username?: string }>(env, access, "/user_account", { method: "GET" }, f);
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
export async function uploadPinterest(env: PublishEnv, access: string, file: VideoFile, meta: { title: string; description: string; boardId: string },
  f: Fetch = fetch, wait: (ms: number) => Promise<unknown> = sleep): Promise<string> {
  const media = await pinCall<{ media_id: string; upload_url: string; upload_parameters: Record<string, string> }>(env, access, "/media",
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
    const st = await pinCall<{ status?: string }>(env, access, `/media/${media.media_id}`, { method: "GET" }, f);
    if (st.status === "succeeded") break;
    if (st.status === "failed") throw new PublishError("Pinterest не смог обработать видео.");
    if (i >= 120) throw new PublishError("Pinterest слишком долго обрабатывает видео. Попробуйте позже.");
    await wait(5000);
  }
  const pin = await pinCall<{ id: string }>(env, access, "/pins", {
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
}

function newPubId(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(8)).buffer as ArrayBuffer);
}

export function getPublication(env: Env, id: string) {
  return env.DB.prepare(`SELECT * FROM publications WHERE id = ?`).bind(id).first<PublicationRow>();
}

async function connectKeyboard(env: Env, userId: number, p: Platform, pubId?: string): Promise<InlineKeyboard> {
  const state = await signState(env.INTERNAL_SECRET, { u: userId, p, pub: pubId, exp: Date.now() + 30 * 60_000 });
  return [[{ text: `🔑 Войти в ${PLATFORM_NAMES[p]}`, url: authUrl(env, p, state) }]];
}

/** «▶️ В YouTube» / «📌 В Pinterest» pressed under a video. */
export async function startPublish(env: Env, userId: number, chatId: number, job: JobRow, p: Platform): Promise<string | undefined> {
  if (!publishEnabled(env, userId)) return "Публикация пока в пробном доступе";
  if (!platformReady(env, p)) return `${PLATFORM_NAMES[p]} ещё не подключён к боту`;
  if (job.user_id !== userId || job.status !== "done" || !job.output_key || job.output_key.endsWith(".mp3")) return "Ролик не найден";
  const id = newPubId();
  const now = Date.now();
  await env.DB.prepare(`INSERT INTO publications (id, user_id, job_id, chat_id, platform, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'draft', ?, ?)`)
    .bind(id, userId, job.id, chatId, p, now, now).run();
  const acc = await getAccount(env, userId, p);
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

/** The question before the upload: YouTube for everyone or by link; Pinterest on which board. */
export async function sendConfirm(env: Env, pub: PublicationRow, acc: AccountRow, f: Fetch = fetch): Promise<void> {
  const tg = Telegram.from(env);
  const job = await env.DB.prepare(`SELECT j.duration_sec, j.text_spec, p.title FROM jobs j JOIN projects p ON p.id = j.project_id WHERE j.id = ?`)
    .bind(pub.job_id).first<{ duration_sec: number | null; text_spec: string | null; title: string | null }>();
  const { title } = postTexts(job?.title ?? null, job ? quranCaption(job) : null, pub.platform);
  const who = acc.account_name ? ` (${escapeHtml(acc.account_name)})` : "";
  if (pub.platform === "youtube") {
    const long = (job?.duration_sec ?? 0) > SHORTS_MAX_SEC;
    await tg.sendMessage(pub.chat_id,
      `▶️ <b>Публикация в YouTube</b>${who}\nНазвание: «${escapeHtml(title)}»\n` +
      (long ? `\nРолик длиннее 3 минут, поэтому YouTube покажет его как обычное видео, а не Shorts.\n` : "") +
      `\nКак опубликовать?`,
      [[{ text: "🌍 Открыто всем", callback_data: `pc:${pub.id}:public` }, { text: "🔗 По ссылке", callback_data: `pc:${pub.id}:unlisted` }],
       [{ text: "✖️ Отмена", callback_data: `pc:${pub.id}:cancel` }]]);
    return;
  }
  let board = pub.board_id ? { id: pub.board_id, name: pub.board_id === acc.board_id ? acc.board_name ?? "" : "" } : acc.board_id ? { id: acc.board_id, name: acc.board_name ?? "" } : null;
  if (!board) {
    try {
      const boards = await listBoards(env, await accessToken(env, acc, f), f);
      if (boards[0]) board = boards[0];
    } catch (e) {
      if (e instanceof PublishError) return void (await tg.sendMessage(pub.chat_id, `😔 ${escapeHtml(e.userText)}`, e.code === "reauth" ? await connectKeyboard(env, pub.user_id, "pinterest", pub.id) : undefined));
      throw e;
    }
  }
  if (board) await env.DB.prepare(`UPDATE publications SET board_id = ? WHERE id = ?`).bind(board.id, pub.id).run();
  await tg.sendMessage(pub.chat_id,
    `📌 <b>Публикация в Pinterest</b>${who}\nНазвание: «${escapeHtml(title)}»\n` +
    `Доска: ${board ? `«${escapeHtml(board.name || "выбранная")}»` : "«ИИ-монтажёр» (создам новую)"}`,
    [[{ text: "📌 Опубликовать", callback_data: `pc:${pub.id}:go` }, { text: "🗂 Другая доска", callback_data: `pc:${pub.id}:boards` }],
     [{ text: "✖️ Отмена", callback_data: `pc:${pub.id}:cancel` }]]);
}

/** Buttons under the confirm question: `public` / `unlisted` / `go` / `boards` / `b<N>` / `cancel`. */
export async function onPublishChoice(env: Env, userId: number, pubId: string, opt: string, f: Fetch = fetch): Promise<string | undefined> {
  const pub = await getPublication(env, pubId);
  if (!pub || pub.user_id !== userId) return "Публикация не найдена";
  if (pub.status !== "draft") return pub.status === "cancelled" ? "Уже отменено" : "Уже отправлено";
  const tg = Telegram.from(env);
  const now = Date.now();
  if (opt === "cancel") {
    await env.DB.prepare(`UPDATE publications SET status = 'cancelled', updated_at = ? WHERE id = ? AND status = 'draft'`).bind(now, pub.id).run();
    return "Отменено";
  }
  const acc = await getAccount(env, userId, pub.platform);
  if (!acc) {
    await tg.sendMessage(pub.chat_id, `Аккаунт ${PLATFORM_NAMES[pub.platform]} не подключён.`, await connectKeyboard(env, userId, pub.platform, pub.id));
    return undefined;
  }
  if (pub.platform === "pinterest" && (opt === "boards" || /^b\d+$/.test(opt))) {
    let boards: Board[];
    try { boards = await listBoards(env, await accessToken(env, acc, f), f); } catch (e) {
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
  const privacy = pub.platform === "youtube" ? (opt === "public" || opt === "unlisted" ? opt : null) : opt === "go" ? "public" : null;
  if (!privacy) return undefined;
  const r = await env.DB.prepare(`UPDATE publications SET status = 'queued', privacy = ?, updated_at = ? WHERE id = ? AND status = 'draft'`).bind(privacy, now, pub.id).run();
  if (!r.meta.changes) return "Уже отправлено";
  await env.RENDER_QUEUE.send({ publishId: pub.id });
  await tg.sendMessage(pub.chat_id, `⏳ Загружаю ролик в ${PLATFORM_NAMES[pub.platform]}. Пришлю ссылку, когда закончу.`);
  return "Загружаю…";
}

/** The queue's part: the upload itself. Never throws: the outcome goes to the chat. */
export async function runPublication(env: Env, pubId: string, f: Fetch = fetch): Promise<void> {
  const claimed = await env.DB.prepare(`UPDATE publications SET status = 'uploading', updated_at = ? WHERE id = ? AND status = 'queued'`).bind(Date.now(), pubId).run();
  if (!claimed.meta.changes) return; // already taken (a repeated queue message)
  const pub = (await getPublication(env, pubId))!;
  const tg = Telegram.from(env);
  const name = PLATFORM_NAMES[pub.platform];
  try {
    const job = await env.DB.prepare(`SELECT j.*, p.title AS project_title FROM jobs j JOIN projects p ON p.id = j.project_id WHERE j.id = ?`)
      .bind(pub.job_id).first<JobRow & { project_title: string | null }>();
    if (!job?.output_key) throw new PublishError("Готовый файл не найден.");
    const acc = await getAccount(env, pub.user_id, pub.platform);
    if (!acc) throw new PublishError(`Аккаунт ${name} не подключён.`, "reauth");
    const access = await accessToken(env, acc, f);
    const obj = await env.BUCKET.get(job.output_key);
    if (!obj) throw new PublishError("Готовый файл уже удалён из хранилища.");
    // The links in the description carry the platform's mark: the admin counts who came from YouTube or Pinterest.
    const texts = postTexts(job.project_title, quranCaption(job, pub.platform === "youtube" ? "yt" : "pin"), pub.platform);
    let remoteId: string, url: string;
    if (pub.platform === "youtube") {
      remoteId = await uploadYouTube(access, { body: obj.body, size: obj.size }, { ...texts, privacy: pub.privacy === "unlisted" ? "unlisted" : "public" }, f);
      url = (job.duration_sec ?? 0) <= SHORTS_MAX_SEC ? `https://youtube.com/shorts/${remoteId}` : `https://youtu.be/${remoteId}`;
    } else {
      let boardId = pub.board_id;
      if (!boardId) {
        const boards = await listBoards(env, access, f);
        const b = boards.find((x) => x.name === "ИИ-монтажёр") ?? await createBoard(env, access, "ИИ-монтажёр", f);
        boardId = b.id;
        await env.DB.prepare(`UPDATE social_accounts SET board_id = ?, board_name = ? WHERE user_id = ? AND platform = 'pinterest'`).bind(b.id, b.name, pub.user_id).run();
      }
      remoteId = await uploadPinterest(env, access, { body: obj.body, size: obj.size }, { ...texts, boardId }, f);
      url = `https://www.pinterest.com/pin/${remoteId}/`;
    }
    await env.DB.prepare(`UPDATE publications SET status = 'done', remote_id = ?, url = ?, updated_at = ? WHERE id = ?`).bind(remoteId, url, Date.now(), pub.id).run();
    await tg.sendMessage(pub.chat_id,
      `✅ Опубликовано в ${name}: <a href="${escapeHtml(url)}">${escapeHtml(url)}</a>` +
      (pub.platform === "youtube" ? `\nYouTube ещё несколько минут обрабатывает видео, потом оно откроется по ссылке.` : "") +
      (pub.platform === "pinterest" && pinterestApi(env).includes("sandbox") ? `\n(Пробный режим Pinterest: пин виден только вам.)` : ""));
  } catch (e) {
    const err = e instanceof PublishError ? e : new PublishError(`Не получилось загрузить: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
    console.error("publish failed", pub.id, e);
    await env.DB.prepare(`UPDATE publications SET status = 'error', error = ?, updated_at = ? WHERE id = ?`).bind(err.message.slice(0, 500), Date.now(), pub.id).run();
    if (err.code === "reauth") await env.DB.prepare(`DELETE FROM social_accounts WHERE user_id = ? AND platform = ?`).bind(pub.user_id, pub.platform).run();
    await tg.sendMessage(pub.chat_id, `😔 Не получилось опубликовать в ${name}. ${escapeHtml(err.userText)}`,
      err.code === "reauth" ? await connectKeyboard(env, pub.user_id, pub.platform) : undefined).catch(() => undefined);
  }
}

/** The sign-in came back to `/oauth/<platform>/callback`. Returns the text of the page the person sees. */
export async function finishOAuth(env: Env, p: Platform, q: { code?: string; state?: string; error?: string }, f: Fetch = fetch): Promise<{ ok: boolean; text: string }> {
  const st = q.state ? await readState(env.INTERNAL_SECRET, q.state) : null;
  if (!st || st.p !== p) return { ok: false, text: "Ссылка для входа устарела. Вернитесь в Telegram и нажмите кнопку публикации ещё раз." };
  if (q.error || !q.code) return { ok: false, text: `Вход в ${PLATFORM_NAMES[p]} отменён. Вернитесь в Telegram.` };
  if (!platformReady(env, p)) return { ok: false, text: `${PLATFORM_NAMES[p]} ещё не подключён к боту.` };
  let t: Tokens;
  try { t = await exchangeCode(env, p, q.code, f); } catch (e) {
    return { ok: false, text: e instanceof PublishError ? e.userText : `${PLATFORM_NAMES[p]} не выдал доступ. Попробуйте ещё раз.` };
  }
  if (p === "youtube" && !t.refresh) return { ok: false, text: "Google не выдал постоянный доступ. Попробуйте войти ещё раз." };
  const name = p === "pinterest" ? await pinterestUser(env, t.access, f) : null;
  await saveAccount(env, st.u, p, t, name);
  const tg = Telegram.from(env);
  await tg.sendMessage(st.u, `✅ ${PLATFORM_NAMES[p]} подключён${name ? ` (${escapeHtml(name)})` : ""}. Отключить можно командой /accounts.`).catch(() => undefined);
  if (st.pub) {
    const pub = await getPublication(env, st.pub);
    const acc = await getAccount(env, st.u, p);
    if (pub && acc && pub.user_id === st.u && pub.status === "draft") await sendConfirm(env, pub, acc, f).catch((e) => console.error("confirm after sign-in", e));
  }
  return { ok: true, text: `${PLATFORM_NAMES[p]} подключён. Вернитесь в Telegram: бот уже прислал сообщение.` };
}

/** `/accounts`: which accounts are connected, with «Подключить» / «Отключить». */
export async function sendAccounts(env: Env, userId: number, chatId: number): Promise<void> {
  const tg = Telegram.from(env);
  const ready = PLATFORMS.filter((p) => platformReady(env, p));
  if (!publishEnabled(env, userId) || !ready.length) {
    await tg.sendMessage(chatId, "Публикация в соцсети пока не подключена.");
    return;
  }
  const lines: string[] = ["<b>Соцсети для публикации</b>"];
  const rows: InlineKeyboard = [];
  for (const p of ready) {
    const acc = await getAccount(env, userId, p);
    if (acc) {
      lines.push(`${PLATFORM_NAMES[p]}: подключён${acc.account_name ? ` (${escapeHtml(acc.account_name)})` : ""}${p === "pinterest" && acc.board_name ? `, доска «${escapeHtml(acc.board_name)}»` : ""}`);
      rows.push([{ text: `Отключить ${PLATFORM_NAMES[p]}`, callback_data: `ac:${PLATFORM_CODES[p]}:off` }]);
    } else {
      lines.push(`${PLATFORM_NAMES[p]}: не подключён`);
      rows.push(...(await connectKeyboard(env, userId, p)));
    }
  }
  lines.push("", "Публиковать: кнопки «▶️ В YouTube» и «📌 В Pinterest» под готовым роликом.");
  await tg.sendMessage(chatId, lines.join("\n"), rows);
}

/** The small page shown in the browser after a sign-in. */
export function oauthPage(ok: boolean, text: string): string {
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ИИ-монтажёр</title><style>body{font:17px/1.47 -apple-system,system-ui,sans-serif;margin:0;min-height:100vh;display:grid;place-items:center;background:#f2f2f7;color:#1c1c1e}
main{max-width:360px;margin:24px;padding:28px 24px;background:#fff;border-radius:16px;text-align:center}h1{font-size:22px;margin:0 0 8px}p{margin:0;color:#3c3c43}
@media(prefers-color-scheme:dark){body{background:#000;color:#fff}main{background:#1c1c1e}p{color:#ebebf5}}</style></head>
<body><main><h1>${ok ? "✅ Готово" : "Не получилось"}</h1><p>${escapeHtml(text)}</p></main></body></html>`;
}
