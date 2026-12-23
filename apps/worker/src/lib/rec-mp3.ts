import { bannedMedia, buildId3, id3Size, isRecReciter, ownFileName, readId3, recRangesLabel, SURAH_NAMES, type Id3Picture } from "@montazher/shared";
import type { Env } from "../env.ts";
import { hmacSha256, safeEqual, toHex } from "./crypto.ts";
import { attachment } from "./r2.ts";
import { ownCoverKey, recMarked, recRanges, recTitle, type RecRow } from "./recordings.ts";

/**
 * MP3 своих записей без чужих тегов (Mi 2026-12-23: «загружать без каких-либо тегов… теги ставятся наши: вводит чтеца —
 * он и прописывается в MP3; картинку только свою»). Загруженный файл сразу переписывается чистым звуком, а наши теги
 * (сура и аяты, чтец, своя картинка) встают в MP3 при выдаче, поэтому новое имя не требует переписывать файл.
 */

/** A bigger tag is cut off unread: only a huge picture makes it so. */
const MAX_TAG = 8 * 1024 * 1024;
const TAIL = 160;
export const NO_READER = "Неизвестный исполнитель";

const ascii = (b: Uint8Array, at: number, s: string) => at >= 0 && [...s].every((c, i) => b[at + i] === c.charCodeAt(0));
const le32 = (b: Uint8Array, i: number) => (b[i]! + b[i + 1]! * 256 + b[i + 2]! * 65536 + b[i + 3]! * 16777216);

/** How many bytes the tags at the end of an MP3 take: ID3v1 (128 bytes, «TAG») and APEv2 in front of it. `tail` — the last bytes. */
export function tailTags(tail: Uint8Array): number {
  const n = tail.length;
  let cut = ascii(tail, n - 128, "TAG") ? 128 : 0;
  const ape = n - cut - 32;
  if (ascii(tail, ape, "APETAGEX")) cut += le32(tail, ape + 12) + (tail[ape + 23]! & 0x80 ? 32 : 0);
  return cut;
}

type Bucket = Pick<Env, "BUCKET">;
async function bytes(env: Bucket, key: string, offset: number, length: number): Promise<Uint8Array> {
  if (length <= 0) return new Uint8Array();
  const o = await env.BUCKET.get(key, { range: { offset, length } });
  return o ? new Uint8Array(await o.arrayBuffer()) : new Uint8Array();
}

/** Where the sound of an MP3 lies in the file, between the tags at its start and end. */
export async function soundSpan(env: Bucket, key: string, size: number): Promise<{ from: number; to: number }> {
  let from = 0;
  for (let n = 0; n < 4; n++) {
    const s = id3Size(await bytes(env, key, from, Math.min(10, size - from)));
    if (!s) break;
    from += s;
  }
  const len = Math.min(TAIL, size - from);
  const to = size - (len > 0 ? tailTags(await bytes(env, key, size - len, len)) : 0);
  // Tags that claim more than the file holds are not tags: the file stays as it is.
  return from < to ? { from, to } : { from: 0, to: size };
}

/** All the text the tags hold, for the one thing they are read for: labels of banned media. */
async function tagTexts(env: Bucket, key: string, size: number, span: { from: number; to: number }): Promise<string[]> {
  const out: string[] = [];
  if (span.from && span.from <= MAX_TAG) {
    let rest = await bytes(env, key, 0, span.from);
    while (id3Size(rest.subarray(0, 10))) {
      const t = readId3(rest);
      out.push(t.title ?? "", t.artist ?? "", t.album ?? "");
      rest = rest.subarray(id3Size(rest.subarray(0, 10)));
    }
  }
  const tail = await bytes(env, key, span.to, Math.min(size - span.to, 1024 * 1024));
  // ID3v1 has fields of a fixed length with nothing between them; in APEv2 the next mark is glued to the last value.
  const v1 = tail.length - (ascii(tail, tail.length - 128, "TAG") ? 128 : 0);
  const parts = [tail.subarray(0, v1), ...(v1 < tail.length ? [[3, 33], [33, 63], [63, 93], [97, 127]].map(([a, b]) => tail.subarray(v1 + a!, v1 + b!)) : [])];
  for (const enc of ["utf-8", "windows-1251", "windows-1256"]) {
    for (const p of parts) out.push(new TextDecoder(enc).decode(p).replace(/APETAGEX|[\u0000-\u001f\ufffd]+/g, " "));
  }
  return out;
}

/**
 * The uploaded MP3 is written again without its tags. `banned`: they name media of a banned organisation, the file is
 * left as it was and the caller does not take it. Other formats are left alone: their tags are never read into anything.
 */
export async function cleanUploaded(env: Bucket, key: string, size: number): Promise<{ banned: boolean; size: number }> {
  if (!/\.mp3$/i.test(key) || !(size > 0)) return { banned: false, size };
  const span = await soundSpan(env, key, size);
  if (span.from === 0 && span.to === size) return { banned: false, size };
  if (bannedMedia(...(await tagTexts(env, key, size, span)))) return { banned: true, size };
  const length = span.to - span.from;
  const o = await env.BUCKET.get(key, { range: { offset: span.from, length } });
  if (!o) return { banned: false, size };
  // Streamed: a recording can be 200 MB. R2 swaps the object only when the new one is whole.
  const { readable, writable } = new FixedLengthStream(length);
  await Promise.all([o.body.pipeTo(writable), env.BUCKET.put(key, readable, { httpMetadata: { contentType: "audio/mpeg" } })]);
  return { banned: false, size: length };
}

// ---------- our tags in the MP3 that goes out ----------

const reader = (r: { name_ru: string; name_ar: string }) => r.name_ru || r.name_ar || NO_READER;

async function cover(env: Bucket, key: string | null): Promise<Id3Picture | undefined> {
  const o = key ? await env.BUCKET.get(key).catch(() => null) : null;
  if (!o) return undefined;
  const data = new Uint8Array(await o.arrayBuffer());
  return { mime: data[0] === 0x89 ? "image/png" : "image/jpeg", data };
}

/** The tags of the bot's MP3 read by a recording (or its copy in the collection): the ayahs, the reader, the user's picture. */
export async function recMp3Meta(env: Env, rid: string | undefined, keys: string[]): Promise<{ title: string; artist: string; album: string; cover?: Id3Picture } | null> {
  if (!rid || !isRecReciter(rid) || !keys.length) return null;
  const rec = await env.DB.prepare(`SELECT * FROM quran_recordings WHERE reciter_id = ?`).bind(rid).first<RecRow>();
  const col = rec ? null : await env.DB.prepare(`SELECT name_ru, name_ar, cover_key FROM quran_collection WHERE reciter_id = ?`).bind(rid).first<Pick<RecRow, "name_ru" | "name_ar" | "cover_key">>();
  const row = rec ?? col;
  if (!row || (rec && recMarked(rec))) return null;
  const [s1, a1] = keys[0]!.split(":").map(Number) as [number, number];
  const [s2, a2] = keys[keys.length - 1]!.split(":").map(Number) as [number, number];
  const title = s1 === s2 ? recRangesLabel([{ surah: s1, from: a1, to: a2 }]) : `${SURAH_NAMES[s1 - 1]} ${a1} – ${SURAH_NAMES[s2 - 1]} ${a2}`;
  const pic = await cover(env, rec ? ownCoverKey(rec) : row.cover_key);
  return { title, artist: reader(row), album: "Коран", ...(pic ? { cover: pic } : {}) };
}

const DL_SEC = 3600;
const dlSig = async (env: Pick<Env, "INTERNAL_SECRET">, id: string, exp: number) => toHex(await hmacSha256(env.INTERNAL_SECRET, `rec-dl|${id}|${exp}`));

/** «Скачать MP3»: only an MP3 has a place for our tags; a banned recording gets none. */
export const recHasMp3 = (row: RecRow) => /\.mp3$/i.test(row.src_key) && row.status === "ready" && !recMarked(row);

/** A link (1 h) to the recording with our tags; it works without Telegram's login. */
export async function recMp3Link(env: Env, row: RecRow, now = Date.now()): Promise<{ url: string; fileName: string }> {
  const exp = now + DL_SEC * 1000;
  return { url: `${(env.PUBLIC_URL ?? "").replace(/\/$/, "")}/dl/rec/${row.id}?e=${exp}&s=${await dlSig(env, row.id, exp)}`, fileName: recFileName(row) };
}
const recFileName = (row: RecRow) => ownFileName(recRanges(row)[0]?.surah ?? 0, recTitle(row), reader(row));

/** The file: our tag, then the sound without any other, streamed from R2. */
export async function recMp3Response(env: Env, id: string, exp: number, sig: string, wait: (p: Promise<unknown>) => void, now = Date.now()): Promise<Response> {
  if (!Number.isFinite(exp) || exp < now || !safeEqual(sig, await dlSig(env, id, exp))) return new Response("Ссылка устарела", { status: 403 });
  const row = await env.DB.prepare(`SELECT * FROM quran_recordings WHERE id = ?`).bind(id).first<RecRow>();
  const head = row && recHasMp3(row) ? await env.BUCKET.head(row.src_key) : null;
  if (!row || !head) return new Response("Нет такого файла", { status: 404 });
  const span = await soundSpan(env, row.src_key, head.size);
  const sound = await env.BUCKET.get(row.src_key, { range: { offset: span.from, length: span.to - span.from } });
  if (!sound) return new Response("Нет такого файла", { status: 404 });
  const artist = reader(row);
  const tag = buildId3({ title: recTitle(row), artist, album: "Коран", albumArtist: artist, genre: "Коран", picture: await cover(env, ownCoverKey(row)) });
  const length = tag.length + span.to - span.from;
  const { readable, writable } = new FixedLengthStream(length);
  wait((async () => {
    const w = writable.getWriter();
    await w.write(tag);
    w.releaseLock();
    await sound.body.pipeTo(writable);
  })().catch((e) => console.error("rec dl", e)));
  return new Response(readable, {
    headers: { "Content-Type": "audio/mpeg", "Content-Length": String(length), "Content-Disposition": attachment(recFileName(row)), "Cache-Control": "private, no-store" },
  });
}
