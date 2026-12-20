import {
  buildId3, id3Size, isOwnCoverMode, isOwnMetaLang, isOwnReciter, isOwnTitleForm, ownAlbum, ownArtist, ownFileName, ownKeys, ownSurahTitle, readId3,
  surahNameIn, type Id3Write, type OwnCoverMode, type OwnMetaLang, type OwnTitleForm,
} from "@montazher/shared";
import type { Env } from "../env.ts";
import { hmacSha256, safeEqual, toHex } from "./crypto.ts";
import { attachment, presign } from "./r2.ts";

/**
 * Данные записей своего чтеца (Mi 2026-12-20): название, кто читает, альбом и обложка каждой суры. Задаются на всего
 * чтеца в админке и расходятся по всем сурам: в MP3 из админки («Скачать MP3 с данными»), в MP3 от бота, в «Кто читает».
 */

export interface OwnMetaRow {
  id: string; name_ru: string; name_ar: string; name_en: string; album: string;
  meta_lang: string; title_form: string; cover_mode: string; cover_stamp: number;
}
export interface OwnSurahMeta { surah: number; title: string; tags: string | null; cover_stamp: number }
/** What the file said, as we keep it: the cover is kept apart in R2 (`ownKeys.fileCover`). */
export interface FileTags { title?: string; artist?: string; album?: string; cover?: string }

export const metaLang = (r: Pick<OwnMetaRow, "meta_lang">): OwnMetaLang => (isOwnMetaLang(r.meta_lang) ? r.meta_lang : "ru");
export const titleForm = (r: Pick<OwnMetaRow, "title_form">): OwnTitleForm => (isOwnTitleForm(r.title_form) ? r.title_form : "name");
export const coverMode = (r: Pick<OwnMetaRow, "cover_mode">): OwnCoverMode => (isOwnCoverMode(r.cover_mode) ? r.cover_mode : "");
export const fileTags = (s: Pick<OwnSurahMeta, "tags">): FileTags | null => { try { return s.tags ? (JSON.parse(s.tags) as FileTags) : null; } catch { return null; } };

export async function ownMetaRow(env: Pick<Env, "DB">, rid: string): Promise<OwnMetaRow | null> {
  if (!isOwnReciter(rid)) return null;
  return env.DB.prepare(`SELECT * FROM own_reciters WHERE id = ?`).bind(rid).first<OwnMetaRow>();
}

/** The title, reader and album a surah's file carries. */
export function surahCaption(r: OwnMetaRow, s: Pick<OwnSurahMeta, "surah" | "title" | "tags">): { title: string; artist: string; album: string } {
  const lang = metaLang(r);
  return {
    title: ownSurahTitle({ surah: s.surah, lang, form: titleForm(r), custom: s.title, fileTitle: fileTags(s)?.title }),
    artist: ownArtist({ ru: r.name_ru, ar: r.name_ar, en: r.name_en }, lang),
    album: ownAlbum(r.album, lang),
  };
}

/** The R2 key of the reciter's own picture (for «Кто читает»), or null. */
export function reciterCoverKey(r: OwnMetaRow, thumb = true): string | null {
  const m = coverMode(r);
  return (m === "ours" || m === "one") && r.cover_stamp ? ownKeys.cover(r.id, r.cover_stamp, 0, thumb) : null;
}

/**
 * The R2 key of a surah's cover. Ours: the surah's own picture once it is drawn (until then the reciter's); one
 * picture: the same for all; the file's own: only the full picture (Telegram wants a small JPEG it can't have).
 */
export function surahCoverKey(r: OwnMetaRow, s: Pick<OwnSurahMeta, "surah" | "tags" | "cover_stamp">, thumb = false): string | null {
  const m = coverMode(r);
  if (m === "ours") return !r.cover_stamp ? null : ownKeys.cover(r.id, r.cover_stamp, s.cover_stamp === r.cover_stamp ? s.surah : 0, thumb);
  if (m === "one") return r.cover_stamp ? ownKeys.cover(r.id, r.cover_stamp, 0, thumb) : null;
  if (m === "files") return !thumb && fileTags(s)?.cover ? ownKeys.fileCover(r.id, s.surah) : null;
  return null;
}

/** A link to the reciter's picture for the page (6 h), or null. */
export async function reciterCoverLink(env: Env, r: OwnMetaRow): Promise<string | null> {
  const k = reciterCoverKey(r);
  return k ? presign(env, k, "GET", 6 * 3600).catch(() => null) : null;
}

async function picture(env: Pick<Env, "BUCKET">, key: string | null): Promise<{ mime: string; data: Uint8Array } | undefined> {
  if (!key) return undefined;
  const o = await env.BUCKET.get(key).catch(() => null);
  if (!o) return undefined;
  const data = new Uint8Array(await o.arrayBuffer());
  return { mime: data[0] === 0x89 ? "image/png" : "image/jpeg", data };
}

/** The whole new tag of a surah's file. */
export async function surahId3(env: Pick<Env, "BUCKET">, r: OwnMetaRow, s: OwnSurahMeta, extra: Partial<Id3Write> = {}): Promise<Uint8Array> {
  const c = surahCaption(r, s);
  return buildId3({
    title: c.title, artist: c.artist, album: c.album, albumArtist: c.artist, track: s.surah, genre: metaLang(r) === "ru" ? "Коран" : "Quran",
    picture: await picture(env, surahCoverKey(r, s)), ...extra,
  });
}

// ---------- reading what the files say ----------

/** Most a tag may take to be read (a big cover picture is in it too). */
const MAX_TAG = 8 * 1024 * 1024;

/** Read the tag at the head of a file in R2; the cover goes next to it. Not an MP3 with a tag: nothing. */
export async function readFileTags(env: Pick<Env, "BUCKET">, rid: string, surah: number, srcKey: string): Promise<FileTags> {
  const head = await env.BUCKET.get(srcKey, { range: { offset: 0, length: 10 } }).catch(() => null);
  if (!head) return {};
  const size = id3Size(new Uint8Array(await head.arrayBuffer()));
  if (!size || size > MAX_TAG) return {};
  const o = await env.BUCKET.get(srcKey, { range: { offset: 0, length: size } });
  if (!o) return {};
  const t = readId3(new Uint8Array(await o.arrayBuffer()));
  const out: FileTags = {};
  if (t.title) out.title = t.title.slice(0, 200);
  if (t.artist) out.artist = t.artist.slice(0, 120);
  if (t.album) out.album = t.album.slice(0, 200);
  if (t.picture) {
    await env.BUCKET.put(ownKeys.fileCover(rid, surah), t.picture.data, { httpMetadata: { contentType: t.picture.mime } });
    out.cover = t.picture.mime;
  }
  return out;
}

// ---------- the surah's MP3 with our data, for saving ----------

const DL_SEC = 3600;
const dlSig = async (env: Pick<Env, "INTERNAL_SECRET">, rid: string, surah: number, exp: number) => toHex(await hmacSha256(env.INTERNAL_SECRET, `own-dl|${rid}|${surah}|${exp}`));

/** A link (1 h) to the surah's MP3 with our title, reader and cover written in. It works without Telegram's login. */
export async function taggedLink(env: Env, rid: string, surah: number, now = Date.now()): Promise<string> {
  const exp = now + DL_SEC * 1000;
  const base = (env.PUBLIC_URL ?? "").replace(/\/$/, "");
  return `${base}/dl/own/${encodeURIComponent(rid)}/${surah}?e=${exp}&s=${await dlSig(env, rid, surah, exp)}`;
}

/**
 * The file: our tag, then the sound of the uploaded file without its old tag, streamed from R2 (a surah can be 300 MB,
 * it is never held in memory).
 */
export async function taggedResponse(env: Env, rid: string, surah: number, exp: number, sig: string, wait: (p: Promise<unknown>) => void, now = Date.now()): Promise<Response> {
  if (!Number.isFinite(exp) || exp < now || !safeEqual(sig, await dlSig(env, rid, surah, exp))) return new Response("Ссылка устарела", { status: 403 });
  const r = await ownMetaRow(env, rid);
  const s = await env.DB.prepare(`SELECT surah, title, tags, cover_stamp, src_key, status FROM own_reciter_surahs WHERE reciter_id = ? AND surah = ?`)
    .bind(rid, surah).first<OwnSurahMeta & { src_key: string; status: string }>();
  if (!r || !s || s.status === "uploading" || !s.src_key.endsWith(".mp3")) return new Response("Нет такого файла", { status: 404 });
  const head = await env.BUCKET.get(s.src_key, { range: { offset: 0, length: 10 } });
  if (!head) return new Response("Нет такого файла", { status: 404 });
  const skip = id3Size(new Uint8Array(await head.arrayBuffer()));
  const body = await env.BUCKET.get(s.src_key, { range: { offset: skip } });
  if (!body) return new Response("Нет такого файла", { status: 404 });
  const tag = await surahId3(env, r, s);
  const length = tag.length + (body.size - skip);
  const { readable, writable } = new FixedLengthStream(length);
  wait((async () => {
    const w = writable.getWriter();
    await w.write(tag);
    w.releaseLock();
    await body.body.pipeTo(writable);
  })().catch((e) => console.error("own dl", e)));
  const c = surahCaption(r, s);
  return new Response(readable, {
    headers: { "Content-Type": "audio/mpeg", "Content-Length": String(length), "Content-Disposition": attachment(ownFileName(surah, c.title, c.artist)), "Cache-Control": "private, no-store" },
  });
}

// ---------- the bot's MP3 of a Quran reel ----------

/**
 * Title, reader and cover for the MP3 the bot sends of a Quran reel read by an own reciter: «Аль-Бакара 255–257»,
 * the reciter's name, the surah's cover. Null for the other reciters (their MP3 stays as it was).
 */
export async function quranMp3Meta(env: Env, rid: string | undefined, keys: string[]): Promise<{ title: string; artist: string; album: string; cover?: { mime: string; data: Uint8Array }; thumb?: Uint8Array } | null> {
  if (!rid || !keys.length) return null;
  const r = await ownMetaRow(env, rid);
  if (!r) return null;
  const [s1, a1] = keys[0]!.split(":").map(Number) as [number, number];
  const [s2, a2] = keys[keys.length - 1]!.split(":").map(Number) as [number, number];
  const s = await env.DB.prepare(`SELECT surah, title, tags, cover_stamp FROM own_reciter_surahs WHERE reciter_id = ? AND surah = ?`).bind(rid, s1).first<OwnSurahMeta>()
    ?? { surah: s1, title: "", tags: null, cover_stamp: 0 };
  const c = surahCaption(r, s);
  const name = surahNameIn(metaLang(r), s1);
  const title = s1 === s2 ? `${name} ${a1}${a2 > a1 ? `–${a2}` : ""}` : `${name} ${a1} – ${surahNameIn(metaLang(r), s2)} ${a2}`;
  const cover = await picture(env, surahCoverKey(r, s));
  const thumbKey = surahCoverKey(r, s, true);
  const thumb = thumbKey && thumbKey !== surahCoverKey(r, s) ? (await picture(env, thumbKey))?.data : undefined;
  return { title, artist: c.artist, album: c.album, ...(cover ? { cover } : {}), ...(thumb ? { thumb } : {}) };
}
