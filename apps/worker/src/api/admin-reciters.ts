import { Hono } from "hono";
import {
  isJuzUnit, juzAyahs, juzFromFileName, juzSurahs, juzUnit, OWN_JUZ_BASE, OWN_MAX_FILE_BYTES, OWN_PART_BYTES, ownAudioExt, ownKeys, ownReciterSlug,
  surahFromFileName, SURAH_AYAHS, SURAH_NAMES, isOwnCoverMode, isOwnMetaLang, isOwnTitleForm, OWN_ALBUM_DEFAULT, OWN_META_LANGS, surahCoverLabel, surahNameIn,
} from "@montazher/shared";
import type { Env } from "../env.ts";
import type { UserRow } from "../lib/db.ts";
import {
  dropUpload, finishUpload, fromJuz, kickAlign, partCount, partLinks, startUpload, uploadedParts, type OwnReciterRow, type OwnSurahRow,
} from "../lib/own-reciters.ts";
import { presign } from "../lib/r2.ts";
import { translateReciterName } from "../lib/llm.ts";
import {
  coverMode, fileTags, metaLang, readFileTags, reciterCoverLink, surahCaption, surahCoverKey, taggedLink, titleForm, type OwnMetaRow,
} from "../lib/own-meta.ts";

type Ctx = { Bindings: Env; Variables: { user: UserRow } };

/**
 * «Чтецы» в админке (Mi 2026-12-15): свои чтецы целыми сурами. Страница шлёт файл суры частями по 16 МБ прямо в R2
 * по ссылкам отсюда, потом говорит «готово»; сура встаёт в очередь на разметку. Админ проверяется в `admin.ts`.
 */
export const reciters = new Hono<Ctx>();

const cleanName = (x: unknown, max = 60) => String(x ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
/** A surah (1..114) or a juz file (200 + juz, Mi 2026-12-16): the number a file has in the list. */
const surahOf = (x: unknown) => { const n = Number(x); return Number.isInteger(n) && ((n >= 1 && n <= 114) || isJuzUnit(n)) ? n : 0; };
/** «Джуз 18 · 23:1–25:20» */
function juzTitle(unit: number): string {
  const j = unit - OWN_JUZ_BASE, p = juzSurahs(j);
  return `Джуз ${j} · ${p[0]!.surah}:${p[0]!.from}–${p[p.length - 1]!.surah}:${p[p.length - 1]!.to}`;
}
/** The juz that hold the ayahs a partial surah still lacks. */
function juzOfMissing(surah: number, have: Set<number>): number[] {
  const out: number[] = [];
  for (let j = 1; j <= 30; j++) {
    const p = juzSurahs(j).find((x) => x.surah === surah);
    if (p && Array.from({ length: p.to - p.from + 1 }, (_, i) => p.from + i).some((a) => !have.has(a))) out.push(j);
  }
  return out;
}

async function reciterOr404(env: Env, id: string): Promise<OwnReciterRow | null> {
  return env.DB.prepare(`SELECT * FROM own_reciters WHERE id = ?`).bind(id).first<OwnReciterRow>();
}

reciters.get("/", async (c) => {
  c.executionCtx.waitUntil(kickAlign(c.env).catch((e) => console.error("kick", e)));
  const rows = await c.env.DB.prepare(
    `SELECT r.*, SUM(s.surah <= 114) AS total, SUM(s.status = 'ready' AND s.surah <= 114) AS ready, SUM(s.status IN ('waiting', 'aligning')) AS queued,
            SUM(s.status = 'error') AS failed, COALESCE(SUM(s.bytes), 0) AS bytes
     FROM own_reciters r LEFT JOIN own_reciter_surahs s ON s.reciter_id = r.id GROUP BY r.id ORDER BY r.created_at`,
  ).all<OwnReciterRow & { total: number | null; ready: number | null; queued: number | null; failed: number | null; bytes: number }>();
  return c.json({
    reciters: await Promise.all((rows.results ?? []).map(async (r) => ({
      id: r.id, name: r.name_ru, nameAr: r.name_ar, public: r.public === 1, cover: await reciterCoverLink(c.env, r as unknown as OwnMetaRow),
      surahs: r.total ?? 0, ready: r.ready ?? 0, queued: r.queued ?? 0, failed: r.failed ?? 0, bytes: r.bytes,
    }))),
  });
});

/** Which surah each picked file is, by its name (the page shows it and lets the admin fix it). */
reciters.post("/match", async (c) => {
  const b = await c.req.json<{ names?: unknown }>().catch(() => ({} as { names?: unknown }));
  const names = Array.isArray(b.names) ? b.names.slice(0, 300).map((x) => String(x ?? "").slice(0, 200)) : [];
  // «Juz 18.mp3» is a juz (its number would read as surah 18).
  return c.json({ surahs: names.map((n) => { const j = juzFromFileName(n); return j ? juzUnit(j) : surahFromFileName(n); }), types: names.map((n) => Boolean(ownAudioExt(n))) });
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
  const b = await c.req.json<Record<string, unknown>>().catch(() => ({} as Record<string, unknown>));
  const m = r as OwnReciterRow & OwnMetaRow;
  const name = b.name !== undefined ? cleanName(b.name) : r.name_ru;
  const nameAr = b.nameAr !== undefined ? cleanName(b.nameAr) : r.name_ar;
  const pub = typeof b.public === "boolean" ? (b.public ? 1 : 0) : r.public;
  // Данные записей (Mi 2026-12-20): имя латиницей, язык подписей, вид названия, альбом, обложка.
  const nameEn = b.nameEn !== undefined ? cleanName(b.nameEn) : m.name_en;
  const album = b.album !== undefined ? cleanName(b.album, 80) : m.album;
  const lang = isOwnMetaLang(b.lang) ? b.lang : metaLang(m);
  const form = isOwnTitleForm(b.titleForm) ? b.titleForm : titleForm(m);
  const cover = isOwnCoverMode(b.coverMode) ? b.coverMode : coverMode(m);
  if (name.length < 2) return c.json({ error: "bad_name", message: "Напишите имя чтеца" }, 400);
  await c.env.DB.prepare(`UPDATE own_reciters SET name_ru = ?, name_ar = ?, public = ?, name_en = ?, album = ?, meta_lang = ?, title_form = ?, cover_mode = ? WHERE id = ?`)
    .bind(name, nameAr, pub, nameEn, album, lang, form, cover, id).run();
  return c.json({ ok: true });
});

/** One reciter: every surah with what happens to it. */
reciters.get("/:id", async (c) => {
  const id = c.req.param("id");
  const r = await reciterOr404(c.env, id);
  if (!r) return c.json({ error: "not_found" }, 404);
  c.executionCtx.waitUntil(kickAlign(c.env).catch((e) => console.error("kick", e)));
  const meta = r as OwnReciterRow & OwnMetaRow;
  const rows = await c.env.DB.prepare(`SELECT * FROM own_reciter_surahs WHERE reciter_id = ? ORDER BY surah`).bind(id).all<OwnSurahRow & { title: string; tags: string | null; cover_stamp: number }>();
  const timingOf = async (s: number) => {
    const o = await c.env.BUCKET.get(ownKeys.timing(id, s)).catch(() => null);
    const t = o ? ((await o.json().catch(() => null)) as { ayahs?: unknown[] } | null) : null;
    return new Set((t?.ayahs ?? []).flatMap((x, i) => (x ? [i + 1] : [])));
  };
  return c.json({
    reciter: {
      id: r.id, name: r.name_ru, nameAr: r.name_ar, public: r.public === 1,
      nameEn: meta.name_en, album: meta.album, lang: metaLang(meta), titleForm: titleForm(meta), coverMode: coverMode(meta),
      coverStamp: meta.cover_stamp, cover: await reciterCoverLink(c.env, meta),
    },
    names: SURAH_NAMES.map((name, i) => ({ n: i + 1, name, ayahs: SURAH_AYAHS[i] })),
    // For the page to draw covers and show captions before they are saved: names and «Сура 2 · 286 аятов» per language.
    lang: Object.fromEntries(OWN_META_LANGS.map((l) => [l, {
      names: SURAH_NAMES.map((_, i) => surahNameIn(l, i + 1)), labels: SURAH_NAMES.map((_, i) => surahCoverLabel(l, i + 1)), album: OWN_ALBUM_DEFAULT[l],
    }])),
    juz: Array.from({ length: 30 }, (_, i) => ({
      n: juzUnit(i + 1), name: juzTitle(juzUnit(i + 1)), ayahs: juzAyahs(i + 1),
      parts: juzSurahs(i + 1).map((p) => ({ ...p, all: SURAH_AYAHS[p.surah - 1] })),
    })),
    surahs: await Promise.all((rows.results ?? []).map(async (s) => {
      const juz = isJuzUnit(s.surah);
      // A surah with only some ayahs from juz files: which juz would bring the rest.
      const need = s.status === "partial" ? juzOfMissing(s.surah, await timingOf(s.surah)) : undefined;
      return {
        surah: s.surah, name: juz ? juzTitle(s.surah) : SURAH_NAMES[s.surah - 1], ayahs: juz ? juzAyahs(s.surah - OWN_JUZ_BASE) : SURAH_AYAHS[s.surah - 1],
        juz, fromJuz: !juz && fromJuz(s), have: s.ayahs, ...(need ? { needJuz: need } : {}),
        file: s.file_name, bytes: s.bytes,
        status: s.status, progress: s.progress, duration: s.duration, error: s.error, attempts: s.attempts,
        lowConf: s.low_conf ? (JSON.parse(s.low_conf) as (number | string)[]) : [], updatedAt: s.updated_at,
        // What the file carries now: our title (or the admin's own), what the file said, whether its cover is drawn.
        ...(juz ? {} : {
          title: s.title, caption: surahCaption(meta, s).title, fileTags: fileTags(s), mp3: s.src_key.endsWith(".mp3") && !fromJuz(s),
          coverOk: coverMode(meta) !== "ours" || (meta.cover_stamp > 0 && s.cover_stamp === meta.cover_stamp),
          hasCover: Boolean(surahCoverKey(meta, s)),
        }),
      };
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
  if (!surah) return c.json({ error: "bad_surah", message: "Выберите суру или джуз" }, 400);
  if (!ext) return c.json({ error: "bad_type", message: "Нужен звуковой файл: MP3, M4A, WAV, OGG, FLAC" }, 400);
  if (!Number.isSafeInteger(size) || size < 1000 || size > OWN_MAX_FILE_BYTES) return c.json({ error: "bad_size", message: "Файл пустой или больше 1 ГБ" }, 400);
  const key = ownKeys.source(id, surah, ext);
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
  const cur = await c.env.DB.prepare(`SELECT src_key FROM own_reciter_surahs WHERE reciter_id = ? AND surah = ?`).bind(id, surah).first<{ src_key: string }>();
  if (cur && surah <= 114 && fromJuz(cur)) return c.json({ error: "from_juz", message: "Эта сура взята из джуза: нарежьте заново сам джуз" }, 400);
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
  // «MP3 с данными» (Mi 2026-12-20): our title, reader and cover written in front of the same sound.
  if (c.req.query("tagged") === "1") {
    if (!row.src_key.endsWith(".mp3") || fromJuz(row)) return c.json({ error: "not_mp3", message: "Данные можно вписать только в MP3 самой суры" }, 400);
    return c.json({ url: await taggedLink(c.env, id, surah) });
  }
  return c.json({ url: await presign(c.env, row.src_key, "GET", 3600) });
});

// ---------- данные записей (Mi 2026-12-20) ----------

/** The admin's own title for one surah ("" — back to the reciter's rule). */
reciters.patch("/:id/surahs/:surah", async (c) => {
  const id = c.req.param("id"), surah = surahOf(c.req.param("surah"));
  const b = await c.req.json<{ title?: unknown }>().catch(() => ({} as { title?: unknown }));
  if (!surah || surah > 114 || typeof b.title !== "string") return c.json({ error: "bad_request" }, 400);
  const r = await c.env.DB.prepare(`UPDATE own_reciter_surahs SET title = ? WHERE reciter_id = ? AND surah = ?`).bind(cleanName(b.title, 120), id, surah).run();
  if (!r.meta.changes) return c.json({ error: "not_found" }, 404);
  return c.json({ ok: true });
});

/** Read what the files say (title, reader, album, cover), a few surahs a call; the page asks until nothing is left. */
reciters.post("/:id/tags", async (c) => {
  const id = c.req.param("id");
  if (!(await reciterOr404(c.env, id))) return c.json({ error: "not_found" }, 404);
  const b = await c.req.json<{ again?: unknown }>().catch(() => ({} as { again?: unknown }));
  if (b.again === true) await c.env.DB.prepare(`UPDATE own_reciter_surahs SET tags = NULL WHERE reciter_id = ?`).bind(id).run();
  const todo = await c.env.DB.prepare(
    `SELECT surah, src_key FROM own_reciter_surahs WHERE reciter_id = ? AND tags IS NULL AND status NOT IN ('uploading') AND surah <= 114 ORDER BY surah LIMIT 6`,
  ).bind(id).all<{ surah: number; src_key: string }>();
  for (const s of todo.results ?? []) {
    const t = fromJuz(s) ? {} : await readFileTags(c.env, id, s.surah, s.src_key).catch((e) => { console.error("tags", e); return {}; });
    await c.env.DB.prepare(`UPDATE own_reciter_surahs SET tags = ? WHERE reciter_id = ? AND surah = ?`).bind(JSON.stringify(t), id, s.surah).run();
  }
  const left = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM own_reciter_surahs WHERE reciter_id = ? AND tags IS NULL AND status NOT IN ('uploading') AND surah <= 114`)
    .bind(id).first<{ n: number }>();
  return c.json({ done: (todo.results ?? []).length, left: left?.n ?? 0 });
});

/** The reciter's name in Russian, Arabic and Latin letters, from the one the admin has (a suggestion; saved by the page). */
reciters.post("/:id/translate", async (c) => {
  const b = await c.req.json<{ name?: unknown }>().catch(() => ({} as { name?: unknown }));
  const name = cleanName(b.name);
  if (name.length < 2) return c.json({ error: "bad_name", message: "Напишите имя хотя бы на одном языке" }, 400);
  if (!c.env.ANTHROPIC_API_KEY) return c.json({ error: "no_key", message: "Для перевода нужен ключ Anthropic в секретах" }, 400);
  try { return c.json(await translateReciterName(c.env, name)); }
  catch (e) { console.error("translate name", e); return c.json({ error: "failed", message: "Не получилось перевести, попробуйте ещё раз" }, 502); }
});

/**
 * Covers, all at once: the page draws our cover («Дорожка») for each surah, or one picture for all, and sends them
 * here by these links (a big one and a small one for Telegram each). 0 is the reciter's own picture.
 */
reciters.post("/:id/covers", async (c) => {
  const id = c.req.param("id");
  if (!(await reciterOr404(c.env, id))) return c.json({ error: "not_found" }, 404);
  const b = await c.req.json<{ surahs?: unknown }>().catch(() => ({} as { surahs?: unknown }));
  const list = [0, ...new Set((Array.isArray(b.surahs) ? b.surahs : []).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 114))];
  const stamp = Date.now();
  const links: Record<number, { big: string; thumb: string }> = {};
  for (const n of list) {
    links[n] = { big: await presign(c.env, ownKeys.cover(id, stamp, n), "PUT", 3600), thumb: await presign(c.env, ownKeys.cover(id, stamp, n, true), "PUT", 3600) };
  }
  return c.json({ stamp, links });
});

/** The covers are sent: they become the ones every file carries; the old ones are removed. */
reciters.post("/:id/covers/done", async (c) => {
  const id = c.req.param("id");
  const r = await reciterOr404(c.env, id) as (OwnReciterRow & OwnMetaRow) | null;
  if (!r) return c.json({ error: "not_found" }, 404);
  const b = await c.req.json<{ stamp?: unknown; surahs?: unknown; mode?: unknown }>().catch(() => ({} as Record<string, unknown>));
  const stamp = Number(b.stamp);
  const mode = b.mode === "one" ? "one" : "ours";
  if (!Number.isSafeInteger(stamp) || stamp < Date.now() - 6 * 3600_000 || stamp > Date.now() + 60_000) return c.json({ error: "bad_stamp" }, 400);
  if (!(await c.env.BUCKET.head(ownKeys.cover(id, stamp, 0)))) return c.json({ error: "missing", message: "Обложка не дошла, попробуйте ещё раз" }, 409);
  const surahs = (Array.isArray(b.surahs) ? b.surahs : []).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 114);
  await c.env.DB.prepare(`UPDATE own_reciters SET cover_mode = ?, cover_stamp = ? WHERE id = ?`).bind(mode, stamp, id).run();
  if (surahs.length) {
    await c.env.DB.prepare(`UPDATE own_reciter_surahs SET cover_stamp = ? WHERE reciter_id = ? AND surah IN (${surahs.map(() => "?").join(",")})`).bind(stamp, id, ...surahs).run();
  }
  // Everything drawn before goes away (a phone that still has an old link shows it from its cache, that's fine).
  c.executionCtx.waitUntil(dropOldCovers(c.env, id, stamp).catch((e) => console.error("old covers", e)));
  return c.json({ ok: true });
});

async function dropOldCovers(env: Env, id: string, keep: number): Promise<void> {
  const mine = `${ownKeys.coverDir(id)}${keep.toString(36)}/`;
  let cursor: string | undefined;
  do {
    const page = await env.BUCKET.list({ prefix: ownKeys.coverDir(id), cursor });
    const old = page.objects.map((o) => o.key).filter((k) => !k.startsWith(mine));
    if (old.length) await env.BUCKET.delete(old);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
}
