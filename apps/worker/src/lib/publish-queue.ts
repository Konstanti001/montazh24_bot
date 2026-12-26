/**
 * «Публикации» (Mi 2026-12-22): очередь выхода роликов и её движок. Ролик встаёт в очередь сам, когда Mi нажал
 * «Смонтировать» в «Контент-заводе», или по кнопке на странице `/app/publish/`. Время считает `planLane` (shared): у
 * каждого треда своё расписание, порядок постов строгий. В своё время ролик уходит на площадки с галочкой, каждая
 * загрузка — отдельная строка `publications` и одна попытка, поэтому дважды ролик не выйдет.
 *
 * Пока владелец не включил «Публиковать по расписанию» (`publish_settings.auto`), сама очередь ничего не публикует.
 */
import { planLane } from "@montazher/shared";
import type { Env } from "../env.ts";
import { pauseThread, postOutcome, reelRefused } from "../factory/outcome.ts";
import {
  accessToken, getAccount, getPublication, listAccounts, newPubId, panelUrl, PLATFORM_ICONS, PLATFORM_NAMES, PLATFORMS, postTexts, publishEnabled,
  type AccountRow, type Platform, type PublicationRow,
} from "./publish.ts";
import { JOB_POST, quranPost, type ReelJob } from "./publish-caption.ts";
import { ownWords } from "./publish-reciter.ts";
import type { PostTemplate } from "./publish-template.ts";
import { tellTrial, trialGone } from "./publish-trial.ts";
import { escapeHtml, Telegram } from "./telegram.ts";

/** The lane of the reels made one by one; Mi changes its time in the panel. */
export const ownLane = (uid: number) => `own:${uid}`;
export const OWN_TIMES: readonly string[] = ["18:00"];
const TZ = 180;
const TICK_MS = 10 * 60_000;

export interface LaneRow { id: string; user_id: number; name: string; times: string; tz: number }
export interface QueueItem {
  id: string; user_id: number; lane: string; ord: number; job_id: string; post_id: string | null; title: string | null; description: string | null;
  targets: string | null; slot_at: number | null; pinned: number; status: string; told: number; created_at: number;
  /** 1: «Проверка перед выходом» — the reel waits for the owner's «да» (no time, never goes out by itself). */
  hold: number;
  job_status: string | null; output_key: string | null; output_bytes: number | null; duration_sec: number | null; text_spec: string | null;
  format: string | null; project_title: string | null; newest: string | null; project_id: string | null;
  /** What the reel's uploaded reciter is called now, and what its thread says about its posts (`JOB_POST`). */
  reciter_now?: string | null; thread_now?: string | null;
}
const parse = <T>(s: string | null, d: T): T => { try { return s ? (JSON.parse(s) as T) : d; } catch { return d; } };

export const isAuto = async (env: Env, uid: number): Promise<boolean> =>
  (await env.DB.prepare(`SELECT auto FROM publish_settings WHERE user_id = ?`).bind(uid).first<{ auto: number }>())?.auto === 1;

// ---------- lanes ----------

/** The lane of a thread (its name and times come from the thread's settings) or the own one. */
export async function putLane(env: Env, uid: number, id: string, l: { name: string; times: readonly string[]; tz: number }): Promise<void> {
  await env.DB.prepare(`INSERT INTO publish_lanes (id, user_id, name, times, tz, updated_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET name = excluded.name, times = excluded.times, tz = excluded.tz, updated_at = excluded.updated_at`)
    .bind(id, uid, l.name, JSON.stringify(l.times), l.tz, Date.now()).run();
}
export async function lanesOf(env: Env, uid: number): Promise<Map<string, { id: string; name: string; times: string[]; tz: number }>> {
  const rows = (await env.DB.prepare(`SELECT * FROM publish_lanes WHERE user_id = ?`).bind(uid).all<LaneRow>()).results;
  const m = new Map(rows.map((r) => [r.id, { id: r.id, name: r.name, times: parse<string[]>(r.times, []), tz: r.tz }]));
  const own = ownLane(uid);
  if (!m.has(own)) m.set(own, { id: own, name: "", times: [...OWN_TIMES], tz: TZ });
  return m;
}
/** The thread's settings were saved: its reels in the queue move to the new times. */
export async function laneChanged(env: Env, uid: number, id: string, l: { name: string; times: readonly string[]; tz: number }): Promise<void> {
  if (!(await env.DB.prepare(`SELECT 1 AS x FROM publish_lanes WHERE id = ? AND user_id = ?`).bind(id, uid).first())) return;
  await putLane(env, uid, id, l);
  await syncQueue(env, uid);
}

// ---------- what waits ----------

const ITEMS = `SELECT q.*, j.status AS job_status, j.output_key, j.output_bytes, j.duration_sec, j.text_spec, j.project_id,
    json_extract(j.brandbook, '$.format') AS format, p.title AS project_title, ${JOB_POST},
    (SELECT n.id FROM jobs n WHERE n.project_id = j.project_id AND n.status != 'error' AND (n.output_key IS NULL OR n.output_key NOT LIKE '%.mp3')
      ORDER BY n.created_at DESC LIMIT 1) AS newest
  FROM publish_queue q LEFT JOIN jobs j ON j.id = q.job_id LEFT JOIN projects p ON p.id = j.project_id
  WHERE q.user_id = ? AND q.status = 'queued' ORDER BY q.lane, q.ord, q.created_at, q.rowid`;
const loadItems = async (env: Env, uid: number) => (await env.DB.prepare(ITEMS).bind(uid).all<QueueItem>()).results;
export const itemReady = (q: Pick<QueueItem, "job_status" | "output_key">) => q.job_status === "done" && Boolean(q.output_key?.endsWith(".mp4"));

/**
 * The waiting reels with their times counted anew. A reel built again in the same project takes the place of the old
 * version; a reel that did not get built (an error, «Отменить сборку», a deleted project) leaves the queue, and its
 * post goes back to the feed of the thread.
 */
export async function syncQueue(env: Env, uid: number, now = Date.now()): Promise<QueueItem[]> {
  let items = await loadItems(env, uid);
  let moved = false;
  for (const q of items) {
    if (q.newest && q.newest !== q.job_id) {
      await env.DB.prepare(`UPDATE publish_queue SET job_id = ?, updated_at = ? WHERE id = ? AND status = 'queued'`).bind(q.newest, now, q.id).run();
      moved = true;
    } else if (!q.newest) {
      const r = await env.DB.prepare(`UPDATE publish_queue SET status = 'removed', updated_at = ? WHERE id = ? AND status = 'queued'`).bind(now, q.id).run();
      if (r.meta.changes && q.post_id) await postOutcome(env, q.post_id, "voiced");
      moved = true;
    }
  }
  if (moved) items = await loadItems(env, uid);
  if (!items.length) return items;
  const [lanes, auto] = await Promise.all([lanesOf(env, uid), isAuto(env, uid)]);
  const own = lanes.get(ownLane(uid))!;
  const save = [];
  for (const id of new Set(items.map((q) => q.lane))) {
    // A reel that waits for the owner's «да» takes no time of the schedule; once approved it stands by its number again.
    const l = lanes.get(id) ?? own, line = items.filter((q) => q.lane === id && q.hold !== 1);
    for (const q of items) {
      if (q.lane !== id || q.hold !== 1 || (q.slot_at === null && q.pinned === 0)) continue;
      q.slot_at = null; q.pinned = 0;
      save.push(env.DB.prepare(`UPDATE publish_queue SET slot_at = NULL, pinned = 0 WHERE id = ? AND status = 'queued'`).bind(q.id));
    }
    const plan = planLane(line.map((q) => ({ id: q.id, slotAt: q.slot_at, pinned: q.pinned === 1 })), l.times.length ? l.times : own.times, l.tz, now, auto);
    for (const q of line) {
      const s = plan.get(q.id);
      if (!s || (s.slotAt === q.slot_at && s.pinned === (q.pinned === 1))) continue;
      q.slot_at = s.slotAt; q.pinned = s.pinned ? 1 : 0;
      save.push(env.DB.prepare(`UPDATE publish_queue SET slot_at = ?, pinned = ? WHERE id = ? AND status = 'queued'`).bind(q.slot_at, q.pinned, q.id));
    }
  }
  if (save.length) await env.DB.batch(save);
  // From the first to go out to the last (Mi 2026-12-26: «сначала хвост, а самый первый там внизу»): the approved ones by
  // their times, then the ones that wait for «да», by their numbers.
  return items.sort((a, b) => (a.hold - b.hold) || (a.slot_at ?? 0) - (b.slot_at ?? 0) || a.lane.localeCompare(b.lane) || a.ord - b.ord);
}
/** «Одобрить» (one reel, or every waiting reel of the owner): the reel takes its time in the schedule. Returns how many. */
export async function approve(env: Env, uid: number, id: string | null, now = Date.now()): Promise<number> {
  const r = id
    ? await env.DB.prepare(`UPDATE publish_queue SET hold = 0, updated_at = ? WHERE id = ? AND user_id = ? AND status = 'queued' AND hold = 1`).bind(now, id, uid).run()
    : await env.DB.prepare(`UPDATE publish_queue SET hold = 0, updated_at = ? WHERE user_id = ? AND status = 'queued' AND hold = 1`).bind(now, uid).run();
  if (r.meta.changes) await syncQueue(env, uid, now);
  return r.meta.changes ?? 0;
}
/**
 * «Убрать из очереди»: the reel stays in «Готовые»; a thread that builds its reels itself goes on without it. `pause`:
 * with the last reel of such a thread the thread itself stops, and its name comes back.
 */
export async function refuse(env: Env, uid: number, id: string, o: { pause?: boolean } = {}, now = Date.now()): Promise<boolean | string> {
  const q = await env.DB.prepare(`SELECT post_id, lane FROM publish_queue WHERE id = ? AND user_id = ?`).bind(id, uid).first<Pick<QueueItem, "post_id" | "lane">>();
  const r = await env.DB.prepare(`UPDATE publish_queue SET status = 'removed', updated_at = ? WHERE id = ? AND user_id = ? AND status = 'queued'`).bind(now, id, uid).run();
  if (!r.meta.changes || !q) return false;
  if (!q.post_id) return true;
  await reelRefused(env, q.post_id);
  const left = o.pause && await env.DB.prepare(`SELECT 1 AS x FROM publish_queue WHERE user_id = ? AND lane = ? AND status = 'queued' LIMIT 1`).bind(uid, q.lane).first();
  return (o.pause && !left && await pauseThread(env, uid, q.lane)) || true;
}
/**
 * «Собрать заново» of a thread that builds its reels itself: the ones that still wait for «да» leave the queue, a build
 * that goes on is stopped. Their posts are free to be made again.
 */
export async function refuseHeld(env: Env, uid: number, lane: string, stop: (jobId: string) => Promise<unknown>): Promise<void> {
  const rows = (await env.DB.prepare(`SELECT q.id, q.job_id, j.status FROM publish_queue q LEFT JOIN jobs j ON j.id = q.job_id WHERE q.user_id = ? AND q.lane = ? AND q.status = 'queued' AND q.hold = 1`)
    .bind(uid, lane).all<{ id: string; job_id: string; status: string | null }>()).results;
  for (const q of rows) {
    if (q.status && !["done", "error"].includes(q.status)) await stop(q.job_id).catch((e) => console.error("rebuild: stop", q.job_id, e));
    await refuse(env, uid, q.id);
  }
}
/**
 * What comes after the build, for the pages of «Контент-завод» (Mi 2026-12-23: «чтобы был порядок», «довести один тред
 * до финала»): how many reels wait, when the next one goes out, how many are out, where to, and the same for every lane
 * (a thread's id, `own` for the reels made one by one). Null where publishing is closed.
 */
export interface QueueSummary {
  auto: boolean; queued: number; nextAt: number | null; out: number; platforms: Platform[];
  /** How many reels wait for the owner's «да» («Проверка перед выходом»). */
  hold: number;
  lanes: Record<string, { queued: number; hold: number; nextAt: number | null }>;
}
export async function queueSummary(env: Env, uid: number, now = Date.now()): Promise<QueueSummary | null> {
  if (!publishEnabled(env, uid)) return null;
  const items = await syncQueue(env, uid, now);
  const [auto, accounts, out] = await Promise.all([
    isAuto(env, uid), listAccounts(env, uid),
    // «Пробный ролик» по ссылке ещё не вышел: его видит только владелец.
    env.DB.prepare(`SELECT COUNT(DISTINCT job_id) AS n FROM publications WHERE user_id = ? AND status = 'done' AND trial IS NULL`).bind(uid).first<{ n: number }>(),
  ]);
  const own = ownLane(uid), lanes: QueueSummary["lanes"] = {};
  let nextAt: number | null = null;
  // `items` come sorted by time, so the first reel of a lane that has somewhere to go is the lane's next one.
  for (const q of items) {
    const l = (lanes[q.lane === own ? "own" : q.lane] ??= { queued: 0, hold: 0, nextAt: null });
    l.queued++;
    if (q.hold === 1) { l.hold++; continue; }
    if (q.slot_at === null || q.slot_at < now || !targetsOf(q, accounts).length) continue;
    l.nextAt ??= q.slot_at;
    nextAt ??= q.slot_at;
  }
  return {
    auto, queued: items.length, hold: items.filter((q) => q.hold === 1).length, nextAt, out: out?.n ?? 0, lanes,
    platforms: PLATFORMS.filter((p) => accounts.some((a) => a.platform === p && a.enabled === 1 && !a.error)),
  };
}
/** A build ended without a video: the queue is looked at now, not at the engine's next turn. Never throws. */
export async function jobGone(env: Env, jobId: string): Promise<void> {
  try {
    const q = await env.DB.prepare(`SELECT user_id FROM publish_queue WHERE job_id = ? AND status = 'queued'`).bind(jobId).first<{ user_id: number }>();
    if (q) await syncQueue(env, q.user_id);
  } catch (e) { console.error("queue after a failed build", e); }
}

export interface EnqueueOpts { lane?: string; ord?: number; postId?: string; title?: string | null; /** Waits for the owner's «да». */ hold?: boolean }
/** Puts a reel in the queue (once: a reel that already waits stays where it is). Returns the line's id, or null. */
export async function enqueue(env: Env, uid: number, jobId: string, o: EnqueueOpts = {}, now = Date.now()): Promise<string | null> {
  const job = await env.DB.prepare(`SELECT id, project_id, status, output_key FROM jobs WHERE id = ? AND user_id = ?`).bind(jobId, uid)
    .first<{ id: string; project_id: string; status: string; output_key: string | null }>();
  if (!job || job.status === "error" || job.output_key?.endsWith(".mp3")) return null;
  const same = await env.DB.prepare(`SELECT q.id FROM publish_queue q JOIN jobs j ON j.id = q.job_id WHERE q.user_id = ? AND q.status = 'queued' AND j.project_id = ?`)
    .bind(uid, job.project_id).first<{ id: string }>();
  if (same) return same.id;
  const id = newPubId();
  await env.DB.prepare(`INSERT INTO publish_queue (id, user_id, lane, ord, job_id, post_id, title, hold, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id, uid, o.lane ?? ownLane(uid), o.ord ?? now, jobId, o.postId ?? null, o.title ?? null, o.hold ? 1 : 0, now, now).run();
  // Taken out of «Готовые» and now wanted again: out of the queue it comes back there.
  await env.DB.prepare(`DELETE FROM publish_hidden WHERE job_id = ? AND user_id = ?`).bind(jobId, uid).run();
  await syncQueue(env, uid, now);
  return id;
}
export const getItem = (env: Env, uid: number, id: string) =>
  env.DB.prepare(`SELECT * FROM publish_queue WHERE id = ? AND user_id = ?`).bind(id, uid).first<Pick<QueueItem, "id" | "status" | "post_id" | "job_id" | "hold">>();

/** Where the reel goes: its own choice, or the platforms switched on; only the ones the bot can publish to now. */
export function targetsOf(q: Pick<QueueItem, "targets">, accounts: readonly AccountRow[]): Platform[] {
  const own = parse<string[] | null>(q.targets, null);
  return PLATFORMS.filter((p) => {
    const a = accounts.find((x) => x.platform === p);
    return Boolean(a && !a.error && (own ? own.includes(p) : a.enabled));
  });
}
/** Title and text of the reel as the panel shows them: one text for all platforms, whole and with whole links (`postTexts` fits them). The title does not depend on the template. */
export function itemTexts(q: ReelJob & { title?: string | null; description?: string | null; project_title: string | null }, tpl?: PostTemplate) {
  return postTexts(q.project_title, quranPost(q, "ch", tpl), "telegram", { title: q.title, description: ownWords(q, tpl), whole: true });
}

// ---------- going out ----------

/**
 * Hands a waiting reel to its platforms. The line and the uploads are written in one transaction, so a crash in between
 * loses nothing: an upload not sent to the queue is sent by the next turn of the engine. Returns how many uploads began
 * (0: not ready, nowhere to go, or already taken).
 */
export async function release(env: Env, q: QueueItem, accounts: readonly AccountRow[], now = Date.now()): Promise<number> {
  const to = targetsOf(q, accounts);
  // A reel that waits for the owner's «да» goes nowhere, whoever asks.
  if (q.hold === 1 || !itemReady(q) || !to.length) return 0;
  const add = to.map((p) => {
    const a = accounts.find((x) => x.platform === p)!;
    return env.DB.prepare(
      `INSERT INTO publications (id, user_id, job_id, chat_id, platform, status, privacy, board_id, queue_id, created_at, updated_at)
       SELECT ?, ?, ?, ?, ?, 'queued', ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM publish_queue WHERE id = ? AND status = 'queued' AND hold = 0)
          AND NOT EXISTS (SELECT 1 FROM publications WHERE job_id = ? AND platform = ? AND trial IS NULL AND status IN ('queued', 'uploading', 'done'))`,
    ).bind(newPubId(), q.user_id, q.job_id, q.user_id, p, p === "youtube" ? a.privacy ?? "public" : "public", a.board_id, q.id, now, now, q.id, q.job_id, p);
  });
  const done = await env.DB.batch([...add, env.DB.prepare(`UPDATE publish_queue SET status = 'out', slot_at = ?, updated_at = ? WHERE id = ? AND status = 'queued' AND hold = 0`).bind(now, now, q.id)]);
  if (!done[done.length - 1]!.meta.changes) return 0;
  const rows = (await env.DB.prepare(`SELECT id FROM publications WHERE queue_id = ? AND status = 'queued'`).bind(q.id).all<{ id: string }>()).results;
  for (const r of rows) await env.RENDER_QUEUE.send({ publishId: r.id });
  // It was already out everywhere it goes (published from the chat): nothing to upload.
  if (!rows.length && q.post_id) await postOutcome(env, q.post_id, "published");
  return rows.length;
}

/** The reels whose time has come; the ones that come before the next turn get a message for their exact minute. */
async function releaseDue(env: Env, uid: number, now: number, ahead: boolean): Promise<void> {
  if (!(await isAuto(env, uid))) return void (await syncQueue(env, uid, now));
  const items = await syncQueue(env, uid, now);
  const accounts = await listAccounts(env, uid);
  let out = 0;
  for (const q of items) {
    if (q.slot_at === null || !itemReady(q)) continue;
    if (q.slot_at <= now) out += await release(env, q, accounts, now);
    else if (ahead && q.slot_at <= now + TICK_MS) await env.RENDER_QUEUE.send({ release: q.id }, { delaySeconds: Math.ceil((q.slot_at - now) / 1000) + 1 });
  }
  if (out) await syncQueue(env, uid, now);
}
/** The message sent for a reel's exact minute. */
export async function runRelease(env: Env, id: string, now = Date.now()): Promise<void> {
  const q = await env.DB.prepare(`SELECT user_id FROM publish_queue WHERE id = ? AND status = 'queued'`).bind(id).first<{ user_id: number }>();
  if (q) await releaseDue(env, q.user_id, now, false);
}

/** Every 10 minutes: the queue, uploads that were cut off, the check of what went out. */
export async function publishTick(env: Env, now = Date.now()): Promise<void> {
  const users = (await env.DB.prepare(`SELECT DISTINCT user_id FROM publish_queue WHERE status = 'queued'`).all<{ user_id: number }>()).results;
  for (const u of users) {
    if (publishEnabled(env, u.user_id)) await releaseDue(env, u.user_id, now, true).catch((e) => console.error("publish queue", u.user_id, e));
  }
  await rescue(env, now).catch((e) => console.error("publish rescue", e));
  await checkOut(env, now).catch((e) => console.error("publish check", e));
}

/** An upload that never reached the queue is sent again; one that was cut off is never repeated: it may already be out. */
async function rescue(env: Env, now: number): Promise<void> {
  const lost = (await env.DB.prepare(`SELECT id FROM publications WHERE status = 'queued' AND updated_at < ? AND updated_at > ? LIMIT 10`).bind(now - TICK_MS, now - 24 * 3600_000).all<{ id: string }>()).results;
  for (const r of lost) await env.RENDER_QUEUE.send({ publishId: r.id });
  const cut = (await env.DB.prepare(`SELECT id FROM publications WHERE status = 'uploading' AND updated_at < ? LIMIT 10`).bind(now - 30 * 60_000).all<{ id: string }>()).results;
  for (const r of cut) {
    const u = await env.DB.prepare(`UPDATE publications SET status = 'error', error = ?, updated_at = ? WHERE id = ? AND status = 'uploading'`)
      .bind("Загрузка прервалась. Проверьте на площадке, вышел ли ролик, и только потом нажмите «Повторить».", now, r.id).run();
    if (u.meta.changes) { await afterPublication(env, r.id); await tellTrial(env, r.id); }
  }
  // A trial that has ended, and the chat has not heard of it.
  const untold = (await env.DB.prepare(`SELECT id FROM publications WHERE trial IS NOT NULL AND report IS NULL AND status IN ('done', 'error') AND updated_at < ? AND updated_at > ? LIMIT 5`).bind(now - TICK_MS, now - 24 * 3600_000).all<{ id: string }>()).results;
  for (const r of untold) await tellTrial(env, r.id);
}

/** One upload of a reel from the queue has ended. When it was the last one, the chat gets one message about them all. */
export async function afterPublication(env: Env, pubId: string): Promise<void> {
  const pub = await getPublication(env, pubId);
  if (!pub?.queue_id) return;
  const q = await env.DB.prepare(`SELECT q.*, j.text_spec, p.title AS project_title, ${JOB_POST} FROM publish_queue q LEFT JOIN jobs j ON j.id = q.job_id LEFT JOIN projects p ON p.id = j.project_id WHERE q.id = ?`)
    .bind(pub.queue_id).first<QueueItem>();
  if (!q) return;
  if (pub.status === "done" && q.post_id) await postOutcome(env, q.post_id, "published");
  const all = (await env.DB.prepare(`SELECT * FROM publications WHERE queue_id = ? ORDER BY created_at`).bind(q.id).all<PublicationRow>()).results;
  if (all.some((x) => x.status === "queued" || x.status === "uploading")) return;
  if (!(await env.DB.prepare(`UPDATE publish_queue SET told = 1 WHERE id = ? AND told = 0`).bind(q.id).run()).meta.changes) return;
  const ok = all.some((x) => x.status === "done");
  const lines = PLATFORMS.flatMap((p) => all.filter((x) => x.platform === p)).map((x) => x.status === "done"
    ? `${PLATFORM_ICONS[x.platform]} <a href="${escapeHtml(x.url ?? "")}">${PLATFORM_NAMES[x.platform]}</a>`
    : `😔 ${PLATFORM_NAMES[x.platform]}: ${escapeHtml(x.error ?? "не получилось")}`);
  await Telegram.from(env).sendMessage(q.user_id, `${ok ? "✅ Вышел ролик" : "😔 Ролик не вышел:"} <b>${escapeHtml(itemTexts(q).title)}</b>\n${lines.join("\n")}`,
    [[{ text: "📣 Публикации", web_app: { url: panelUrl(env) } }]]).catch((e) => console.error("publish summary", e));
}

/** «Повторить» after an error, or one more platform for a reel that is already out. Returns the upload's id, or a reason. */
export async function publishMore(env: Env, uid: number, jobId: string, p: Platform, now = Date.now()): Promise<{ ok: true } | { ok: false; error: string }> {
  const acc = await getAccount(env, uid, p);
  if (!acc || acc.error) return { ok: false, error: "no_account" };
  const job = await env.DB.prepare(`SELECT status, output_key FROM jobs WHERE id = ? AND user_id = ?`).bind(jobId, uid).first<{ status: string; output_key: string | null }>();
  if (!job || job.status !== "done" || !job.output_key?.endsWith(".mp4")) return { ok: false, error: "not_found" };
  const rows = (await env.DB.prepare(`SELECT id, status, queue_id FROM publications WHERE user_id = ? AND job_id = ? AND platform = ? AND trial IS NULL AND status IN ('queued', 'uploading', 'done', 'error') ORDER BY updated_at DESC`)
    .bind(uid, jobId, p).all<{ id: string; status: string; queue_id: string | null }>()).results;
  if (rows.some((r) => r.status !== "error")) return { ok: false, error: "already" };
  const queueId = rows[0]?.queue_id ?? (await env.DB.prepare(`SELECT id FROM publish_queue WHERE user_id = ? AND job_id = ? AND status = 'out' ORDER BY updated_at DESC LIMIT 1`).bind(uid, jobId).first<{ id: string }>())?.id ?? null;
  let id = rows[0]?.id;
  if (id) {
    const r = await env.DB.prepare(`UPDATE publications SET status = 'queued', error = NULL, updated_at = ? WHERE id = ? AND status = 'error'`).bind(now, id).run();
    if (!r.meta.changes) return { ok: false, error: "already" };
  } else {
    id = newPubId();
    await env.DB.prepare(`INSERT INTO publications (id, user_id, job_id, chat_id, platform, status, privacy, board_id, queue_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'queued', ?, ?, ?, ?, ?)`)
      .bind(id, uid, jobId, uid, p, p === "youtube" ? acc.privacy ?? "public" : "public", acc.board_id, queueId, now, now).run();
  }
  if (queueId) await env.DB.prepare(`UPDATE publish_queue SET told = 0 WHERE id = ?`).bind(queueId).run();
  await env.RENDER_QUEUE.send({ publishId: id });
  return { ok: true };
}

// ---------- after it went out ----------

const CHECK_AFTER = 15 * 60_000, CHECK_UNTIL = 6 * 3600_000;
const REJECTED: Record<string, string> = {
  copyright: "авторские права", duplicate: "такой ролик уже есть на канале", claim: "заявка правообладателя", inappropriate: "нарушение правил", length: "слишком длинный", termsOfUse: "нарушение условий", trademark: "товарный знак", uploaderAccountClosed: "канал закрыт", uploaderAccountSuspended: "канал заблокирован",
};
/**
 * A quarter of an hour after an upload to YouTube: is it really among Shorts (the address /shorts/<id> opens without
 * being sent to /watch), and is it open to everyone (Google may lock the uploads of an app it has not checked).
 */
async function checkOut(env: Env, now: number, f: typeof fetch = fetch): Promise<void> {
  const rows = (await env.DB.prepare(`SELECT * FROM publications WHERE platform = 'youtube' AND status = 'done' AND checked_at IS NULL AND remote_id IS NOT NULL AND updated_at < ? AND updated_at > ? LIMIT 5`)
    .bind(now - CHECK_AFTER, now - 3 * 24 * 3600_000).all<PublicationRow>()).results;
  for (const pub of rows) {
    const r = await checkYouTube(env, pub, f);
    // Still being processed: look again on the next turn, but not for ever.
    if (r.wait && now - pub.updated_at < CHECK_UNTIL) continue;
    // A trial that is not there any more has been looked at and deleted by hand: nothing to warn about.
    if (pub.trial && r.gone) { await trialGone(env, pub); continue; }
    await env.DB.prepare(`UPDATE publications SET checked_at = ?, is_short = ?, note = ? WHERE id = ?`).bind(now, r.short === null ? null : r.short ? 1 : 0, r.note, pub.id).run();
    if (r.note) await Telegram.from(env).sendMessage(pub.user_id, `⚠️ YouTube: ${escapeHtml(r.note)}\n${escapeHtml(pub.url ?? "")}`).catch(() => undefined);
  }
}
export async function checkYouTube(env: Env, pub: Pick<PublicationRow, "user_id" | "remote_id" | "privacy">, f: typeof fetch = fetch): Promise<{ wait: boolean; gone: boolean; short: boolean | null; note: string | null }> {
  let note: string | null = null, wait = false, gone = false;
  try {
    const acc = await getAccount(env, pub.user_id, "youtube");
    if (acc && !acc.error) {
      const res = await f(`https://www.googleapis.com/youtube/v3/videos?part=status&id=${encodeURIComponent(pub.remote_id!)}`, { headers: { Authorization: `Bearer ${await accessToken(env, acc, f)}` } });
      // 403: the channel was connected before the panel, without the right to read; the check of the address still works.
      if (res.ok) {
        const st = ((await res.json()) as { items?: { status?: { uploadStatus?: string; privacyStatus?: string; rejectionReason?: string; failureReason?: string } }[] }).items?.[0]?.status;
        if (!st) { gone = true; note = "Ролика на канале нет: его удалили или YouTube его не принял."; }
        else if (st.uploadStatus === "rejected") note = `YouTube отклонил ролик: ${REJECTED[st.rejectionReason ?? ""] ?? st.rejectionReason ?? "причина не названа"}.`;
        else if (st.uploadStatus === "failed") note = `YouTube не смог обработать ролик (${st.failureReason ?? "причина не названа"}).`;
        else if (st.uploadStatus === "uploaded") wait = true;
        else if (st.privacyStatus === "private") note = "YouTube закрыл ролик, его видите только вы. Откройте его в YouTube Studio: «Контент» → «Видимость».";
      }
    }
  } catch (e) { console.error("youtube status", e); }
  let short: boolean | null = null;
  try {
    const res = await f(`https://www.youtube.com/shorts/${pub.remote_id}`, { method: "HEAD", redirect: "manual" });
    if (res.status === 200) short = true;
    else if (res.status >= 300 && res.status < 400 && /\/watch/.test(res.headers.get("Location") ?? "")) short = false;
  } catch { /* YouTube does not say: the panel shows what the rule says */ }
  return { wait, gone, short, note };
}

// ---------- the words under a finished video ----------

const MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
export function slotText(at: number, tz: number): string {
  const d = new Date(at + tz * 60_000);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} в ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}
/** «🗓 В очереди: выйдет 23 декабря в 12:00» for the caption of a reel that waits in the queue, or "". */
export async function queueLine(env: Env, job: { id: string; user_id: number }): Promise<string> {
  try {
    const q = (await syncQueue(env, job.user_id)).find((x) => x.job_id === job.id);
    if (q?.hold === 1) return "🗓 Ролик ждёт вашего «да»: посмотрите его и одобрите в «Публикациях».";
    if (!q || q.slot_at === null) return "";
    if (!(await isAuto(env, job.user_id))) return "🗓 Ролик в очереди на публикацию. Расписание пока выключено.";
    const to = targetsOf(q, await listAccounts(env, job.user_id)).map((p) => PLATFORM_NAMES[p]);
    const lane = (await lanesOf(env, job.user_id)).get(q.lane);
    return to.length ? `🗓 Выйдет ${slotText(q.slot_at, lane?.tz ?? TZ)}: ${to.join(", ")}` : "🗓 Ролик в очереди, но площадки не выбраны.";
  } catch (e) { console.error("queue line", e); return ""; }
}
