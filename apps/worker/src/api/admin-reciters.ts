import { Hono } from "hono";
import { OWN_MAX_FILE_BYTES, OWN_PART_BYTES, ownAudioExt, ownKeys, ownReciterSlug, surahFromFileName, SURAH_AYAHS, SURAH_NAMES } from "@montazher/shared";
import type { Env } from "../env.ts";
import type { UserRow } from "../lib/db.ts";
import {
  dropUpload, finishUpload, kickAlign, partCount, partLinks, startUpload, uploadedParts, type OwnReciterRow, type OwnSurahRow,
} from "../lib/own-reciters.ts";
import { presign } from "../lib/r2.ts";

type Ctx = { Bindings: Env; Variables: { user: UserRow } };

/**
 * «Чтецы» в админке (Mi 2026-12-15): свои чтецы целыми сурами. Страница шлёт файл суры частями по 16 МБ прямо в R2
 * по ссылкам отсюда, потом говорит «готово»; сура встаёт в очередь на разметку. Админ проверяется в `admin.ts`.
 */
export const reciters = new Hono<Ctx>();

const cleanName = (x: unknown, max = 60) => String(x ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const surahOf = (x: unknown) => { const n = Number(x); return Number.isInteger(n) && n >= 1 && n <= 114 ? n : 0; };

async function reciterOr404(env: Env, id: string): Promise<OwnReciterRow | null> {
  return env.DB.prepare(`SELECT * FROM own_reciters WHERE id = ?`).bind(id).first<OwnReciterRow>();
}

reciters.get("/", async (c) => {
  c.executionCtx.waitUntil(kickAlign(c.env).catch((e) => console.error("kick", e)));
  const rows = await c.env.DB.prepare(
    `SELECT r.*, COUNT(s.surah) AS total, SUM(s.status = 'ready') AS ready, SUM(s.status IN ('waiting', 'aligning')) AS queued,
            SUM(s.status = 'error') AS failed, COALESCE(SUM(s.bytes), 0) AS bytes
     FROM own_reciters r LEFT JOIN own_reciter_surahs s ON s.reciter_id = r.id GROUP BY r.id ORDER BY r.created_at`,
  ).all<OwnReciterRow & { total: number; ready: number | null; queued: number | null; failed: number | null; bytes: number }>();
  return c.json({
    reciters: (rows.results ?? []).map((r) => ({
      id: r.id, name: r.name_ru, nameAr: r.name_ar, public: r.public === 1,
      surahs: r.total, ready: r.ready ?? 0, queued: r.queued ?? 0, failed: r.failed ?? 0, bytes: r.bytes,
    })),
  });
});

/** Which surah each picked file is, by its name (the page shows it and lets the admin fix it). */
reciters.post("/match", async (c) => {
  const b = await c.req.json<{ names?: unknown }>().catch(() => ({} as { names?: unknown }));
  const names = Array.isArray(b.names) ? b.names.slice(0, 300).map((x) => String(x ?? "").slice(0, 200)) : [];
  return c.json({ surahs: names.map((n) => surahFromFileName(n)), types: names.map((n) => Boolean(ownAudioExt(n))) });
});

reciters.post("/", async (c) => {
  const b = await c.req.json<{ name?: unknown; nameAr?: unknown }>().catch(() => ({} as { name?: unknown; nameAr?: unknown }));
  const name = cleanName(b.name), nameAr = cleanName(b.nameAr);
  if (name.length < 2) return c.json({ error: "bad_name", message: "Напишите имя чтеца" }, 400);
  const taken = new Set(((await c.env.DB.prepare(`SELECT id FROM own_reciters`).all<{ id: string }>()).results ?? []).map((r) => r.id));
  const id = ownReciterSlug(name, (x) => taken.has(x));
  await c.env.DB.prepare(`INSERT INTO own_reciters (id, name_ru, name_ar, public, created_by, created_at) VALUES (?, ?, ?, 0, ?, ?)`)
    .bind(id, name, nameAr, c.get("user").id, Date.now()).run();
  return c.json({ id });
});

reciters.patch("/:id", async (c) => {
  const id = c.req.param("id");
  const r = await reciterOr404(c.env, id);
  if (!r) return c.json({ error: "not_found" }, 404);
  const b = await c.req.json<{ name?: unknown; nameAr?: unknown; public?: unknown }>().catch(() => ({} as Record<string, unknown>));
  const name = b.name !== undefined ? cleanName(b.name) : r.name_ru;
  const nameAr = b.nameAr !== undefined ? cleanName(b.nameAr) : r.name_ar;
  const pub = typeof b.public === "boolean" ? (b.public ? 1 : 0) : r.public;
  if (name.length < 2) return c.json({ error: "bad_name", message: "Напишите имя чтеца" }, 400);
  await c.env.DB.prepare(`UPDATE own_reciters SET name_ru = ?, name_ar = ?, public = ? WHERE id = ?`).bind(name, nameAr, pub, id).run();
  return c.json({ ok: true });
});

/** One reciter: every surah with what happens to it. */
reciters.get("/:id", async (c) => {
  const id = c.req.param("id");
  const r = await reciterOr404(c.env, id);
  if (!r) return c.json({ error: "not_found" }, 404);
  c.executionCtx.waitUntil(kickAlign(c.env).catch((e) => console.error("kick", e)));
  const rows = await c.env.DB.prepare(`SELECT * FROM own_reciter_surahs WHERE reciter_id = ? ORDER BY surah`).bind(id).all<OwnSurahRow>();
  return c.json({
    reciter: { id: r.id, name: r.name_ru, nameAr: r.name_ar, public: r.public === 1 },
    names: SURAH_NAMES.map((name, i) => ({ n: i + 1, name, ayahs: SURAH_AYAHS[i] })),
    surahs: (rows.results ?? []).map((s) => ({
      surah: s.surah, name: SURAH_NAMES[s.surah - 1], ayahs: SURAH_AYAHS[s.surah - 1], file: s.file_name, bytes: s.bytes,
      status: s.status, progress: s.progress, duration: s.duration, error: s.error, attempts: s.attempts,
      lowConf: s.low_conf ? (JSON.parse(s.low_conf) as number[]) : [], updatedAt: s.updated_at,
    })),
  });
});

/**
 * Start (or go on with) the upload of one surah's file. The answer has a signed link for every part the page still has
 * to send; a page that lost its connection asks again with the same file and sends only the missing parts.
 */
reciters.post("/:id/uploads", async (c) => {
  const id = c.req.param("id");
  if (!(await reciterOr404(c.env, id))) return c.json({ error: "not_found" }, 404);
  const b = await c.req.json<{ surah?: unknown; fileName?: unknown; size?: unknown }>().catch(() => ({} as Record<string, unknown>));
  const surah = surahOf(b.surah), size = Number(b.size), fileName = cleanName(b.fileName, 200);
  const ext = ownAudioExt(fileName);
  if (!surah) return c.json({ error: "bad_surah", message: "Выберите суру" }, 400);
  if (!ext) return c.json({ error: "bad_type", message: "Нужен звуковой файл: MP3, M4A, WAV, OGG, FLAC" }, 400);
  if (!Number.isSafeInteger(size) || size < 1000 || size > OWN_MAX_FILE_BYTES) return c.json({ error: "bad_size", message: "Файл пустой или больше 1 ГБ" }, 400);
  const key = ownKeys.surah(id, surah, ext);
  const parts = partCount(size);
  const old = await c.env.DB.prepare(`SELECT * FROM own_reciter_surahs WHERE reciter_id = ? AND surah = ?`).bind(id, surah).first<OwnSurahRow>();
  if (old?.status === "aligning") return c.json({ error: "busy", message: "Эта сура сейчас размечается, подождите" }, 409);
  // The same file again (the page was closed halfway): go on with the parts R2 already has.
  if (old?.status === "uploading" && old.upload_id && old.bytes === size && old.file_name === fileName && old.src_key === key) {
    const have = await uploadedParts(c.env, key, old.upload_id).catch(() => null);
    if (have) {
      const todo = Array.from({ length: parts }, (_, i) => i + 1).filter((n) => !have.has(n));
      return c.json({ uploadId: old.upload_id, partSize: OWN_PART_BYTES, parts, links: await partLinks(c.env, key, old.upload_id, todo) });
    }
  }
  if (old?.status === "uploading" && old.upload_id) await dropUpload(c.env, old.src_key, old.upload_id);
  const uploadId = await startUpload(c.env, key);
  const now = Date.now();
  await c.env.DB.prepare(
    `INSERT INTO own_reciter_surahs (reciter_id, surah, src_key, file_name, bytes, upload_id, status, progress, attempts, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'uploading', 0, 0, ?)
     ON CONFLICT (reciter_id, surah) DO UPDATE SET src_key = excluded.src_key, file_name = excluded.file_name, bytes = excluded.bytes,
       upload_id = excluded.upload_id, status = 'uploading', progress = 0, attempts = 0, error = NULL, low_conf = NULL, updated_at = excluded.updated_at`,
  ).bind(id, surah, key, fileName, size, uploadId, now).run();
  return c.json({ uploadId, partSize: OWN_PART_BYTES, parts, links: await partLinks(c.env, key, uploadId, Array.from({ length: parts }, (_, i) => i + 1)) });
});

/** All parts are sent: R2 joins them into the file, the surah goes in line to be cut into ayahs. */
reciters.post("/:id/uploads/:surah/complete", async (c) => {
  const id = c.req.param("id"), surah = surahOf(c.req.param("surah"));
  const row = await c.env.DB.prepare(`SELECT * FROM own_reciter_surahs WHERE reciter_id = ? AND surah = ?`).bind(id, surah).first<OwnSurahRow>();
  if (!row || row.status !== "uploading" || !row.upload_id) return c.json({ error: "not_found" }, 404);
  const have = await uploadedParts(c.env, row.src_key, row.upload_id);
  const want = partCount(row.bytes);
  const missing = Array.from({ length: want }, (_, i) => i + 1).filter((n) => !have.has(n));
  if (missing.length) return c.json({ error: "missing_parts", missing, links: await partLinks(c.env, row.src_key, row.upload_id, missing) }, 409);
  await finishUpload(c.env, row.src_key, row.upload_id, have);
  const head = await c.env.BUCKET.head(row.src_key);
  if (!head || head.size !== row.bytes) return c.json({ error: "size_mismatch", message: "Файл дошёл не целиком, загрузите его ещё раз" }, 409);
  // Old ayah files of this surah are overwritten when the new cut is ready; until then the old ones keep working.
  await c.env.DB.prepare(`UPDATE own_reciter_surahs SET upload_id = NULL, status = 'waiting', progress = 0, attempts = 0, updated_at = ? WHERE reciter_id = ? AND surah = ?`)
    .bind(Date.now(), id, surah).run();
  c.executionCtx.waitUntil(kickAlign(c.env).catch((e) => console.error("kick", e)));
  return c.json({ ok: true });
});

/** Cut the surah again (after an error, or to try once more). */
reciters.post("/:id/surahs/:surah/realign", async (c) => {
  const id = c.req.param("id"), surah = surahOf(c.req.param("surah"));
  const r = await c.env.DB.prepare(`UPDATE own_reciter_surahs SET status = 'waiting', progress = 0, attempts = 0, error = NULL, updated_at = ? WHERE reciter_id = ? AND surah = ? AND status IN ('ready', 'error')`)
    .bind(Date.now(), id, surah).run();
  if (!r.meta.changes) return c.json({ error: "not_found" }, 404);
  c.executionCtx.waitUntil(kickAlign(c.env).catch((e) => console.error("kick", e)));
  return c.json({ ok: true });
});

/** Listen to the surah file as uploaded (to check it is the right one). */
reciters.get("/:id/surahs/:surah/file", async (c) => {
  const id = c.req.param("id"), surah = surahOf(c.req.param("surah"));
  const row = await c.env.DB.prepare(`SELECT src_key, status FROM own_reciter_surahs WHERE reciter_id = ? AND surah = ?`).bind(id, surah).first<{ src_key: string; status: string }>();
  if (!row || row.status === "uploading") return c.json({ error: "not_found" }, 404);
  return c.json({ url: await presign(c.env, row.src_key, "GET", 3600) });
});
