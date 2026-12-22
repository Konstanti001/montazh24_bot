import { Hono } from "hono";
import type { Env } from "../env.ts";
import { isAdmin, isOwner, quota, quranExtras, tafsirLib, type UserRow } from "../lib/db.ts";
import { estimateCostUsd, FUNNEL, STAGE_LABELS, STEP_LABELS, type Step } from "../lib/events.ts";
import { ELEVEN_BILLING_URL, elevenPlan, planErrorText } from "../lib/eleven-plan.ts";
import { keys, presign } from "../lib/r2.ts";
import { Telegram } from "../lib/telegram.ts";
import { reciters } from "./admin-reciters.ts";
import { START_SOURCES, startSource, type StartSource } from "@montazher/shared";

type Ctx = { Bindings: Env; Variables: { user: UserRow } };
const DAY_MS = 24 * 3600 * 1000;
const LINK_TTL_SEC = 6 * 3600;

/**
 * Admin panel API. The user is already checked by the /api middleware (Telegram initData);
 * here we only let through Telegram ids from ADMIN_IDS. The secret is checked on the server
 * for every call, the page itself proves nothing.
 */
export const admin = new Hono<Ctx>();

admin.use("*", async (c, next) => {
  if (!isAdmin(c.env, c.get("user").id)) return c.json({ error: "forbidden" }, 403);
  await next();
});

// «Чтецы»: свои чтецы целыми сурами (Mi 2026-12-15).
admin.route("/reciters", reciters);

function periodStart(raw: string | undefined, now = Date.now()): { days: number; since: number } {
  const days = Math.min(365, Math.max(1, Math.round(Number(raw) || 7)));
  return { days, since: now - days * DAY_MS };
}

/** Totals, the funnel, errors by step and a day-by-day chart for the chosen period. */
admin.get("/stats", async (c) => {
  const { days, since } = periodStart(c.req.query("days"));
  const db = c.env.DB;
  const [funnelRows, usersAll, usersNew, active, done, failed, textEdits, errorRows, otherFails, daily, starts] = await Promise.all([
    db.prepare(`SELECT step, COUNT(DISTINCT user_id) AS n FROM events WHERE created_at >= ? GROUP BY step`).bind(since).all<{ step: string; n: number }>(),
    db.prepare(`SELECT COUNT(*) AS n FROM users`).first<{ n: number }>(),
    db.prepare(`SELECT COUNT(*) AS n FROM users WHERE created_at >= ?`).bind(since).first<{ n: number }>(),
    db.prepare(`SELECT COUNT(DISTINCT user_id) AS n FROM events WHERE created_at >= ?`).bind(since).first<{ n: number }>(),
    db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(duration_sec), 0) AS sec FROM jobs WHERE status = 'done' AND updated_at >= ?`).bind(since).first<{ n: number; sec: number }>(),
    db.prepare(`SELECT COUNT(*) AS n FROM jobs WHERE status = 'error' AND COALESCE(error, '') != 'cancelled' AND updated_at >= ?`).bind(since).first<{ n: number }>(),
    db.prepare(`SELECT COUNT(*) AS n FROM events WHERE step = 'edit' AND created_at >= ? AND json_extract(detail, '$.kind') LIKE 'словами%'`).bind(since).first<{ n: number }>(),
    db.prepare(
      `SELECT json_extract(detail, '$.stage') AS stage, json_extract(detail, '$.error') AS error, COUNT(*) AS n, MAX(created_at) AS last
       FROM events WHERE step = 'error' AND created_at >= ? GROUP BY stage, error ORDER BY n DESC, last DESC LIMIT 30`,
    ).bind(since).all<{ stage: string | null; error: string | null; n: number; last: number }>(),
    db.prepare(`SELECT step, COUNT(*) AS n, MAX(created_at) AS last FROM events WHERE ok = 0 AND step != 'error' AND created_at >= ? GROUP BY step ORDER BY n DESC`)
      .bind(since).all<{ step: string; n: number; last: number }>(),
    db.prepare(
      `SELECT CAST(created_at / ${DAY_MS} AS INTEGER) AS day, COUNT(DISTINCT user_id) AS users,
              SUM(CASE WHEN step = 'done' THEN 1 ELSE 0 END) AS videos
       FROM events WHERE created_at >= ? GROUP BY day ORDER BY day`,
    ).bind(since).all<{ day: number; users: number; videos: number }>(),
    // Переходы по ссылкам и QR-кодам (Mi 2026-12-21): «/start» со своей меткой; «новый» — аккаунт появился этим переходом.
    db.prepare(
      `SELECT json_extract(e.detail, '$.payload') AS p, e.user_id AS uid, COUNT(*) AS n, MIN(e.created_at) AS first, MIN(u.created_at) AS joined
       FROM events e LEFT JOIN users u ON u.id = e.user_id
       WHERE e.step = 'start' AND e.created_at >= ? AND json_extract(e.detail, '$.payload') IS NOT NULL
       GROUP BY p, uid LIMIT 20000`,
    ).bind(since).all<StartRow>(),
  ]);

  const byStep = new Map(funnelRows.results.map((r) => [r.step, r.n]));
  const minutes = (done?.sec ?? 0) / 60;
  return c.json({
    days,
    totals: {
      users: usersAll?.n ?? 0,
      newUsers: usersNew?.n ?? 0,
      activeUsers: active?.n ?? 0,
      videos: done?.n ?? 0,
      failedVideos: failed?.n ?? 0,
      videoMinutes: Math.round(minutes * 10) / 10,
      textEdits: textEdits?.n ?? 0,
      costUsd: estimateCostUsd(minutes, textEdits?.n ?? 0),
    },
    funnel: FUNNEL.map((f) => ({ step: f.step, label: f.label, users: byStep.get(f.step) ?? 0 })),
    errors: [
      ...errorRows.results.map((r) => ({ step: STAGE_LABELS[r.stage ?? ""] ?? r.stage ?? "—", title: r.error ?? "Без описания", count: r.n, last: r.last })),
      ...otherFails.results.map((r) => ({ step: FAIL_STAGE[r.step] ?? r.step, title: STEP_LABELS[r.step as Step] ?? r.step, count: r.n, last: r.last })),
    ].sort((a, b) => b.count - a.count || b.last - a.last),
    daily: daily.results.map((d) => ({ date: new Date(d.day * DAY_MS).toISOString().slice(0, 10), users: d.users, videos: d.videos })),
    links: linkCounts(starts.results),
  });
});

/** Тариф ElevenLabs: остаток кредитов и следующее списание. Счёт владельца, поэтому другим админам не показываем. */
admin.get("/eleven", async (c) => {
  if (!isOwner(c.env, c.get("user").id)) return c.json({ error: "forbidden" }, 403);
  if (!c.env.ELEVENLABS_API_KEY) return c.json({ connected: false, url: ELEVEN_BILLING_URL });
  try {
    return c.json({ connected: true, url: ELEVEN_BILLING_URL, plan: await elevenPlan(c.env) });
  } catch (e) {
    console.error("eleven plan", e);
    return c.json({ connected: true, url: ELEVEN_BILLING_URL, error: planErrorText(e) });
  }
});

export interface StartRow { p: string | null; uid: number; n: number; first: number; joined: number | null }
/**
 * Переходы по меткам: сколько раз открыли бот по ссылке, сколько это людей и сколько из них новые (аккаунт появился не
 * раньше чем за 2 минуты до первого перехода: бот создаёт его на первом сообщении). Каждый источник есть, даже с нулём.
 */
export function linkCounts(rows: readonly StartRow[]): { id: StartSource; label: string; clicks: number; users: number; fresh: number }[] {
  const acc = new Map<StartSource, { clicks: number; users: Set<number>; fresh: Set<number> }>();
  for (const id of Object.keys(START_SOURCES) as StartSource[]) acc.set(id, { clicks: 0, users: new Set(), fresh: new Set() });
  for (const r of rows) {
    const src = startSource(r.p);
    if (!src) continue;
    const a = acc.get(src)!;
    a.clicks += r.n; a.users.add(r.uid);
    if (r.joined !== null && r.joined >= r.first - 2 * 60_000) a.fresh.add(r.uid);
  }
  return [...acc].map(([id, a]) => ({ id, label: START_SOURCES[id], clicks: a.clicks, users: a.users.size, fresh: a.fresh.size }));
}

/**
 * «Сборки» (Mi 2026-12-15): the latest builds with how long each part took: waiting in the queue, the server's
 * preparation, the container start-up and every stage inside the container. Medians per branch on top.
 */
admin.get("/builds", async (c) => {
  const { days, since } = periodStart(c.req.query("days"));
  const rows = await c.env.DB.prepare(
    `SELECT j.id, j.user_id, j.status, j.paid_with, j.duration_sec, j.error, j.created_at, j.updated_at, j.started_at, j.restarts, j.steps,
            json_extract(j.text_spec, '$.quran') IS NOT NULL AS quran, json_extract(j.text_spec, '$.output') AS output, j.text_spec IS NOT NULL AS text,
            u.first_name, u.username
     FROM jobs j LEFT JOIN users u ON u.id = j.user_id WHERE j.created_at >= ? ORDER BY j.created_at DESC LIMIT 100`,
  ).bind(since).all<BuildDbRow>();
  const builds = rows.results.map(buildRow);
  return c.json({ days, builds, medians: buildMedians(builds) });
});

export interface BuildDbRow {
  id: string; user_id: number; status: string; paid_with: string; duration_sec: number | null; error: string | null;
  created_at: number; updated_at: number; started_at: number | null; restarts: number | null; steps: string | null;
  quran: number; output: string | null; text: number; first_name: string | null; username: string | null;
}

export function buildKind(r: Pick<BuildDbRow, "quran" | "output" | "text">): string {
  if (r.quran) return "Коран";
  if (r.text) return r.output === "mp3" ? "MP3" : "Текст в Reels";
  return "Видео";
}

/** One build for the page: seconds, not milliseconds; the total counts only when it ended. */
export function buildRow(r: BuildDbRow) {
  let steps: [string, number][] = [];
  try { steps = r.steps ? (JSON.parse(r.steps) as [string, number][]) : []; } catch { steps = []; }
  const ended = r.status === "done" || r.status === "error";
  return {
    id: r.id, userId: r.user_id, user: r.first_name || (r.username ? "@" + r.username : "ID " + r.user_id),
    kind: buildKind(r), status: r.status, edit: r.paid_with === "edit", at: r.created_at, restarts: r.restarts ?? 0,
    error: r.error ? r.error.slice(0, 200) : null, videoSec: r.duration_sec,
    totalSec: ended ? round1((r.updated_at - r.created_at) / 1000) : null,
    queueSec: r.started_at ? round1((r.started_at - r.created_at) / 1000) : null,
    steps: steps.map(([name, ms]) => ({ name, sec: round1(ms / 1000) })),
  };
}

export function buildMedians(builds: ReturnType<typeof buildRow>[]): { kind: string; count: number; totalSec: number }[] {
  const by = new Map<string, number[]>();
  for (const b of builds) if (b.status === "done" && b.totalSec !== null) by.set(b.kind, [...(by.get(b.kind) ?? []), b.totalSec]);
  return [...by].map(([kind, t]) => {
    const s = [...t].sort((a, b) => a - b);
    const m = s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2;
    return { kind, count: s.length, totalSec: round1(m) };
  });
}

const round1 = (x: number) => Math.round(x * 10) / 10;

/** Where on the path a non-render failure happened. */
const FAIL_STAGE: Record<string, string> = { upload_too_big: "Загрузка", no_quota: "Лимит роликов", edit_failed: "Правка словами", blocked: "Доступ" };

const FILTERS: Record<string, string> = {
  all: "1 = 1",
  new: `created_at >= ?1`,
  active: `last_seen >= ?1`,
  errors: `errors > 0`,
  blocked: `blocked = 1`,
};

/** The user list, newest activity first. `q` searches by id, @username or name. */
admin.get("/users", async (c) => {
  const filter = FILTERS[c.req.query("filter") ?? "all"] ?? FILTERS.all!;
  const q = (c.req.query("q") ?? "").trim().replace(/^@/, "").slice(0, 64);
  const since = Date.now() - 7 * DAY_MS;
  const rows = await c.env.DB.prepare(
    `SELECT * FROM (
       SELECT u.id, u.username, u.first_name, u.created_at, u.blocked, u.credits,
         (SELECT COUNT(*) FROM jobs j WHERE j.user_id = u.id AND j.status = 'done') AS videos,
         (SELECT COUNT(*) FROM jobs j WHERE j.user_id = u.id AND j.status = 'error' AND COALESCE(j.error, '') != 'cancelled') AS errors,
         COALESCE((SELECT MAX(e.created_at) FROM events e WHERE e.user_id = u.id), (SELECT MAX(j.updated_at) FROM jobs j WHERE j.user_id = u.id), u.created_at) AS last_seen
       FROM users u
     ) WHERE ?1 IS NOT NULL AND ${filter}
       AND (?2 = '' OR CAST(id AS TEXT) = ?2 OR username LIKE ?3 OR first_name LIKE ?3)
     ORDER BY last_seen DESC LIMIT 300`,
  )
    .bind(since, q, `%${q.replace(/[%_]/g, "")}%`)
    .all<{ id: number; username: string | null; first_name: string | null; created_at: number; blocked: number; credits: number; videos: number; errors: number; last_seen: number }>();
  return c.json(
    rows.results.map((r) => ({
      id: r.id, username: r.username, firstName: r.first_name, createdAt: r.created_at, blocked: Boolean(r.blocked),
      videos: r.videos, errors: r.errors, lastSeen: r.last_seen, isAdmin: isAdmin(c.env, r.id),
    })),
  );
});

/** One user: totals, their step-by-step log, and their videos with links to the source and the result. */
admin.get("/users/:id", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isSafeInteger(id)) return c.json({ error: "bad_id" }, 400);
  const db = c.env.DB;
  const u = await db.prepare(`SELECT * FROM users WHERE id = ?`).bind(id).first<UserRow>();
  if (!u) return c.json({ error: "not_found" }, 404);
  const [events, jobs] = await Promise.all([
    db.prepare(`SELECT id, step, ok, detail, project_id, job_id, created_at FROM events WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 300`)
      .bind(id).all<{ id: number; step: string; ok: number; detail: string | null; project_id: string | null; job_id: string | null; created_at: number }>(),
    db.prepare(`SELECT id, project_id, status, paid_with, duration_sec, error, created_at, updated_at FROM jobs WHERE user_id = ? ORDER BY created_at DESC LIMIT 100`)
      .bind(id).all<{ id: string; project_id: string; status: string; paid_with: string; duration_sec: number | null; error: string | null; created_at: number; updated_at: number }>(),
  ]);

  const sourceUrl = (projectId: string) => presign(c.env, keys.source(id, projectId), "GET", LINK_TTL_SEC);
  const outputUrl = (jobId: string) => presign(c.env, keys.output(id, jobId), "GET", LINK_TTL_SEC);
  const q = quota(c.env, u);
  return c.json({
    user: {
      id: u.id, username: u.username, firstName: u.first_name, language: u.language, createdAt: u.created_at,
      blocked: Boolean(u.blocked), isAdmin: isAdmin(c.env, u.id), credits: u.credits, renderLeft: q.unlimited ? null : q.total,
      quranExtras: quranExtras(c.env, u),
      tafsirLib: tafsirLib(c.env, u), owner: isOwner(c.env, u.id),
    },
    totals: {
      videos: jobs.results.filter((j) => j.status === "done").length,
      errors: jobs.results.filter((j) => j.status === "error" && j.error !== "cancelled").length,
      edits: jobs.results.filter((j) => j.paid_with === "edit").length,
    },
    events: await Promise.all(
      events.results.map(async (e) => {
        const detail = e.detail ? safeJson(e.detail) : null;
        return {
          id: e.id, step: e.step, ok: Boolean(e.ok), at: e.created_at,
          title: STEP_LABELS[e.step as Step] ?? e.step,
          note: describe(e.step, detail),
          sourceUrl: e.step === "upload" && e.project_id ? await sourceUrl(e.project_id) : null,
          resultUrl: (e.step === "done") && e.job_id ? await outputUrl(e.job_id) : null,
        };
      }),
    ),
    jobs: await Promise.all(
      jobs.results.map(async (j) => ({
        id: j.id, status: j.status, at: j.created_at, durationSec: j.duration_sec, edit: j.paid_with === "edit",
        error: j.error,
        sourceUrl: await sourceUrl(j.project_id),
        resultUrl: j.status === "done" ? await outputUrl(j.id) : null,
      })),
    ),
  });
});

/**
 * The user's Telegram profile photo, small size, for the round avatar in the list.
 * The bot asks Telegram (getUserProfilePhotos → getFile) and passes the picture through, so the
 * bot token never reaches the page. 404 when the user has no photo or hides it from bots:
 * the page then shows a circle with initials. Photos are kept in the Worker cache for a day.
 */
admin.get("/users/:id/photo", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isSafeInteger(id) || id <= 0) return c.json({ error: "bad_id" }, 400);
  const cache = typeof caches !== "undefined" ? (caches as unknown as { default: Cache }).default : null;
  const cacheKey = new Request(`https://avatar.internal/${id}`);
  const hit = await cache?.match(cacheKey).catch(() => undefined);
  if (hit) return new Response(hit.body, hit);

  const tg = Telegram.from(c.env);
  const res = await tg
    .call<{ total_count: number; photos: { file_id: string; width: number }[][] }>("getUserProfilePhotos", { user_id: id, limit: 1 })
    .catch(() => null);
  const file = pickPhotoSize(res?.photos?.[0]);
  if (!file) return c.json({ error: "no_photo" }, 404);
  const path = (await tg.getFile(file.file_id).catch(() => null))?.file_path;
  if (!path) return c.json({ error: "no_photo" }, 404);
  const img = await fetch(tg.fileUrl(path));
  if (!img.ok || !img.body) return c.json({ error: "no_photo" }, 404);
  const out = new Response(img.body, {
    headers: { "Content-Type": img.headers.get("Content-Type")?.startsWith("image/") ? img.headers.get("Content-Type")! : "image/jpeg", "Cache-Control": "private, max-age=86400" },
  });
  if (cache) {
    const copy = out.clone();
    c.executionCtx?.waitUntil?.(cache.put(cacheKey, new Response(copy.body, { headers: { "Content-Type": copy.headers.get("Content-Type")!, "Cache-Control": "max-age=86400" } })).catch(() => undefined));
  }
  return out;
});

/** The smallest size that still looks sharp in a 44 px circle on a phone screen. */
export function pickPhotoSize<T extends { width: number }>(sizes: T[] | undefined): T | null {
  if (!sizes?.length) return null;
  const sorted = [...sizes].sort((a, b) => a.width - b.width);
  return sorted.find((s) => s.width >= 120) ?? sorted[sorted.length - 1]!;
}

/** Give (or take back, with a negative number) one-off renders. */
admin.post("/users/:id/credits", async (c) => {
  const id = Number(c.req.param("id"));
  const { amount, notify } = await c.req.json<{ amount?: number; notify?: boolean }>().catch(() => ({ amount: undefined, notify: undefined }));
  if (!Number.isSafeInteger(id) || !Number.isInteger(amount) || amount === 0 || Math.abs(amount!) > 1000) return c.json({ error: "bad_amount" }, 400);
  const row = await c.env.DB.prepare(`UPDATE users SET credits = MAX(0, credits + ?) WHERE id = ? RETURNING credits`).bind(amount, id).first<{ credits: number }>();
  if (!row) return c.json({ error: "not_found" }, 404);
  if (amount! > 0 && notify !== false) {
    await Telegram.from(c.env).sendMessage(id, `🎁 Вам начислено роликов: <b>${amount}</b>. Сейчас доступно: ${row.credits}.`).catch(() => undefined);
  }
  return c.json({ ok: true, credits: row.credits });
});

/** Block or unblock. Admins cannot be blocked, so nobody locks the owner out. */
admin.post("/users/:id/block", async (c) => {
  const id = Number(c.req.param("id"));
  const { blocked } = await c.req.json<{ blocked?: boolean }>().catch(() => ({ blocked: undefined }));
  if (!Number.isSafeInteger(id) || typeof blocked !== "boolean") return c.json({ error: "bad_request" }, 400);
  if (blocked && isAdmin(c.env, id)) return c.json({ error: "cannot_block_admin" }, 400);
  const r = await c.env.DB.prepare(`UPDATE users SET blocked = ? WHERE id = ?`).bind(blocked ? 1 : 0, id).run();
  if (!r.meta.changes) return c.json({ error: "not_found" }, 404);
  return c.json({ ok: true, blocked });
});

/**
 * «Коран → Reels»: open or close the translation voice and the tafsir for one user (Mi 2026-12-13). Admins have them
 * anyway; this never makes anyone an admin.
 */
admin.post("/users/:id/quran-extras", async (c) => {
  const id = Number(c.req.param("id"));
  const { on } = await c.req.json<{ on?: boolean }>().catch(() => ({ on: undefined }));
  if (!Number.isSafeInteger(id) || typeof on !== "boolean") return c.json({ error: "bad_request" }, 400);
  const r = await c.env.DB.prepare(`UPDATE users SET quran_extras = ? WHERE id = ?`).bind(on ? 1 : 0, id).run();
  if (!r.meta.changes) return c.json({ error: "not_found" }, 404);
  return c.json({ ok: true, quranExtras: on || isAdmin(c.env, id) });
});

/**
 * «Библиотека тафсиров и цитаты» (Mi 2026-12-19): open or close the tafsir library (classical tafsirs, hadiths, the AI
 * translation) and the quotes for one account, found in the user list by @username. Opening it also opens the tafsir
 * page («Коран: перевод и тафсир»). The owner has it always.
 */
admin.post("/users/:id/tafsir-lib", async (c) => {
  const id = Number(c.req.param("id"));
  const { on } = await c.req.json<{ on?: boolean }>().catch(() => ({ on: undefined }));
  if (!Number.isSafeInteger(id) || typeof on !== "boolean") return c.json({ error: "bad_request" }, 400);
  const r = await c.env.DB.prepare(on ? `UPDATE users SET tafsir_lib = 1, quran_extras = 1 WHERE id = ?` : `UPDATE users SET tafsir_lib = 0 WHERE id = ?`).bind(id).run();
  if (!r.meta.changes) return c.json({ error: "not_found" }, 404);
  const u = await c.env.DB.prepare(`SELECT * FROM users WHERE id = ?`).bind(id).first<UserRow>();
  return c.json({ ok: true, tafsirLib: u ? tafsirLib(c.env, u) : on, quranExtras: u ? quranExtras(c.env, u) : on });
});

function safeJson(s: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(s);
    return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** One short line under a step, in plain words. */
export function describe(step: string, d: Record<string, unknown> | null): string {
  if (!d) return "";
  const mb = typeof d.bytes === "number" ? `${(d.bytes / 1048576).toFixed(1)} МБ` : "";
  switch (step) {
    case "upload":
    case "upload_too_big":
      return [d.via === "bot" ? "через бота" : d.via === "app" ? "через Mini App" : "", mb].filter(Boolean).join(" · ");
    case "render_start":
      return d.style ? `Стиль «${String(d.style)}»` : "";
    case "edit":
      return d.kind ? String(d.kind) : "";
    case "edit_failed":
      return d.text ? `«${String(d.text)}»` : "";
    case "done":
      return typeof d.durationSec === "number" ? `Длина ролика ${Math.round(d.durationSec)} с` : "";
    case "error":
      return [`Шаг: ${STAGE_LABELS[String(d.stage)] ?? String(d.stage ?? "—")}`, d.error ? String(d.error) : ""].filter(Boolean).join(". ") + ". Ролик вернули на баланс";
    case "start":
      return d.payload ? `Метка ссылки: ${String(d.payload)}` : "";
    default:
      return "";
  }
}
