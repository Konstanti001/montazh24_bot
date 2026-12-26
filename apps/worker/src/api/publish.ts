import { Hono } from "hono";
import { z } from "zod";
import { isShorts, platformIssue } from "@montazher/shared";
import type { Env } from "../env.ts";
import type { UserRow } from "../lib/db.ts";
import { checkChannel } from "../lib/publish-channel.ts";
import {
  approve, enqueue, getItem, isAuto, itemReady, itemTexts, lanesOf, ownLane, publishMore, putLane, refuse, release, syncQueue, targetsOf, type QueueItem,
} from "../lib/publish-queue.ts";
import { answerRenames, renamedByHand, renamesOf } from "../lib/publish-rename.ts";
import {
  accessToken, APPS, canEdit, connectLink, createBoard, disconnect, getAccount, listAccounts, listBoards, markReauth, PLATFORM_NAMES, PLATFORMS, platformReady,
  postPreviews, publishEnabled, PublishError, saveAccount, type Platform, type PublicationRow,
} from "../lib/publish.ts";
import { JOB_POST, QUEUED, quranPost, reelCard, reelReciter, type ReelJob } from "../lib/publish-caption.ts";
import { cleanSite, cleanTemplate, defaultTemplate, loadTemplate, SAMPLE_REEL, saveTemplate, templateOf, TITLE_MAX, type PostTemplate } from "../lib/publish-template.ts";
import { presign } from "../lib/r2.ts";

/**
 * Страница «Публикации» (Mi 2026-12-22): площадки и галочки, расписание, очередь и то, что вышло. Каждый видит только
 * свои аккаунты и ролики; раздел открыт там же, где публикация (`publishEnabled`).
 */
type Ctx = { Bindings: Env; Variables: { user: UserRow } };
export const publish = new Hono<Ctx>();
publish.use("*", async (c, next) => {
  if (!publishEnabled(c.env, c.get("user").id)) return c.json({ error: "forbidden" }, 403);
  await next();
});
publish.onError((e, c) => {
  if (e instanceof PublishError) return c.json({ error: e.code === "reauth" ? "reauth" : "failed", detail: e.userText }, 400);
  console.error("publish api", e);
  return c.json({ error: "internal" }, 500);
});

const TEXT_MAX = 2000, READY_MAX = 12, OUT_MAX = 20, HIDDEN_MAX = 50;
const isPlatform = (x: unknown): x is Platform => PLATFORMS.includes(x as Platform);
const videoUrl = (env: Env, key: string) => presign(env, key, "GET", 6 * 3600);

/** What a reel is: its length, will it be a Short, and what a platform will not take. */
function reelFacts(r: { duration_sec: number | null; format: string | null; output_bytes: number | null }) {
  const facts = { sec: r.duration_sec, bytes: r.output_bytes, format: r.format };
  const issues: Partial<Record<Platform, string>> = {};
  for (const p of PLATFORMS) { const t = platformIssue(p, facts); if (t) issues[p] = t; }
  return { sec: r.duration_sec, format: r.format ?? "9:16", short: isShorts(r.duration_sec, r.format), issues };
}

interface JobBits { job_id: string; duration_sec: number | null; output_bytes: number | null; output_key: string | null; text_spec: string | null; format: string | null; project_title: string | null; made?: number; lane?: string | null; ord?: number | null; post_id?: string | null; reciter_now?: string | null; thread_now?: string | null }

async function view(env: Env, uid: number) {
  const items = await syncQueue(env, uid);
  const [accounts, lanes, auto, building, ready, out, removed, { tpl, shown: template }, renames] = await Promise.all([
    listAccounts(env, uid), lanesOf(env, uid), isAuto(env, uid), buildingThreads(env, uid), readyReels(env, uid), outReels(env, uid), removedCount(env, uid),
    loadTemplate(env, uid), renamesOf(env, uid),
  ]);
  const own = ownLane(uid), { no, laneName } = naming(uid, lanes);
  const queue = await Promise.all(items.map(async (q) => {
    const t = itemTexts(q, tpl);
    return {
      id: q.id, jobId: q.job_id, title: t.title, text: t.description, ...cardOf(q, t.title, q.title), n: no(q), from: laneName(q.lane), at: q.slot_at, pinned: q.pinned === 1,
      // The thread goes on by itself: it makes another reel in the place of one that is taken out.
      goes: building.has(q.lane), last: items.filter((x) => x.lane === q.lane).length === 1,
      // «Проверка перед выходом»: the reel waits for the owner's «да» and has no time yet.
      hold: q.hold === 1,
      ready: itemReady(q), url: itemReady(q) ? await videoUrl(env, q.output_key!) : null, reciter: reelReciter(q), ...reelFacts(q),
      // null: the platforms switched on in the panel; a list: the reel's own checkboxes.
      targets: q.targets ? (JSON.parse(q.targets) as Platform[]) : null, to: targetsOf(q, accounts),
    };
  }));
  const used = new Set(items.map((q) => q.lane));
  return {
    auto, now: Date.now(), template,
    // The reels that are out with a reciter's old name in the description.
    renames,
    platforms: PLATFORMS.map((p) => {
      const a = accounts.find((x) => x.platform === p);
      return {
        id: p, name: PLATFORM_NAMES[p], ready: platformReady(env, p), connected: Boolean(a), account: a?.account_name ?? null, handle: a?.handle ?? null,
        on: a ? a.enabled === 1 : false, reauth: Boolean(a?.error),
        ...(p === "youtube" ? { privacy: a?.privacy ?? "public", edit: canEdit(a) } : {}),
        ...(p === "pinterest" ? { board: a?.board_id ? { id: a.board_id, name: a.board_name ?? "" } : null, trial: APPS.pinterest.trial } : {}),
      };
    }),
    lanes: [...lanes.values()].filter((l) => l.id === own || used.has(l.id)).map((l) => ({ id: l.id === own ? "own" : l.id, name: l.name, times: l.times, tz: l.tz })),
    queue,
    ready: await readyOut(env, uid, ready, tpl, lanes),
    // How many finished reels are taken out of «Готовые» («Убранные»).
    removed,
    out: await Promise.all(out.map(async (g) => {
      const b = g.rows[0]!;
      return {
        jobId: b.job_id, ...outTitle(b), n: no(b), from: b.lane ? laneName(b.lane) : "Из чата бота", at: g.at,
        url: b.output_key ? await videoUrl(env, b.output_key) : null, reciter: reelReciter(b), ...reelFacts(b),
        posts: g.rows.map((r) => ({ id: r.id, platform: r.platform, status: r.status, url: r.url, error: r.error, note: r.note, isShort: r.is_short === null ? null : r.is_short === 1, checked: r.checked_at !== null, privacy: r.privacy })),
      };
    })),
  };
}

type Lanes = Awaited<ReturnType<typeof lanesOf>>;
/** «№3» is the reel's number in its thread, the same on the page of the thread; the reels made one by one have none. */
const naming = (uid: number, lanes: Lanes) => {
  const own = ownLane(uid);
  return {
    no: (q: Pick<JobBits, "lane" | "ord" | "post_id">) => (q.post_id && q.lane && q.lane !== own ? q.ord ?? null : null),
    laneName: (id: string) => (id === own ? "Разовый ролик" : lanes.get(id)?.name || "Тред"),
  };
};
/** «Тема» and «Сура 78 Ан-Наба, аяты 6–16» of a card; a reel that is not of the Quran keeps its title. */
const cardOf = (job: ReelJob, title: string, own?: string | null) => { const c = reelCard(job, own); return { name: c?.name || title, place: c?.place ?? null }; };
const outTitle = (b: OutRow) => { const { title } = itemTexts({ ...b, title: b.own_title }); return { title, ...cardOf(b, title, b.own_title) }; };
/** The threads that are building their reels themselves right now («Автомонтаж»). */
async function buildingThreads(env: Env, uid: number): Promise<Set<string>> {
  const rows = (await env.DB.prepare(`SELECT id FROM factory_cycles WHERE user_id = ? AND status = 'active' AND json_extract(settings, '$.read') = 1 AND json_extract(settings, '$.auto') = 1`).bind(uid).all<{ id: string }>()).results;
  return new Set(rows.map((r) => r.id));
}

/** Finished reels that are neither in the queue nor out: the last version of each project. A thread's trial reel is not offered: the thread builds this topic again. */
const FINISHED = `FROM jobs j JOIN projects p ON p.id = j.project_id
      WHERE j.user_id = ?1 AND j.status = 'done' AND j.output_key LIKE '%.mp4'
        AND j.id = (SELECT n.id FROM jobs n WHERE n.project_id = j.project_id AND n.status = 'done' AND n.output_key LIKE '%.mp4' ORDER BY n.created_at DESC LIMIT 1)
        AND NOT EXISTS (SELECT 1 FROM publish_queue q JOIN jobs k ON k.id = q.job_id WHERE k.project_id = j.project_id AND q.status = 'queued')
        AND NOT EXISTS (SELECT 1 FROM publications b WHERE b.job_id = j.id AND b.status IN ('queued', 'uploading', 'done', 'error'))
        AND NOT EXISTS (SELECT 1 FROM publications t JOIN jobs k ON k.id = t.job_id WHERE k.project_id = j.project_id AND t.trial IS NOT NULL)`;
const isHidden = `EXISTS (SELECT 1 FROM publish_hidden h WHERE h.job_id = j.id)`;
/**
 * «Готовые», or with `hidden` the ones the person took out of there («Убранные», Mi 2026-12-23); a new version comes back.
 * The newest of them, the first one on top (Mi 2026-12-26: «вверху первый, потом дальше второй»): the reels of one thread
 * stand together in the order of its posts, whenever each of them was built.
 */
async function readyReels(env: Env, uid: number, hidden = false): Promise<JobBits[]> {
  const rows = (await env.DB.prepare(
    `SELECT j.id AS job_id, j.duration_sec, j.output_bytes, j.output_key, j.text_spec, json_extract(j.brandbook, '$.format') AS format, p.title AS project_title, j.created_at AS made, ${QUEUED("lane")} AS lane, ${QUEUED("ord")} AS ord, ${QUEUED("post_id")} AS post_id, ${JOB_POST}
       ${FINISHED} AND ${hidden ? "" : "NOT "}${isHidden} ORDER BY j.created_at DESC LIMIT ?2`,
  ).bind(uid, hidden ? HIDDEN_MAX : READY_MAX).all<JobBits>()).results;
  const since = new Map<string, number>(), at = (j: JobBits) => j.lane ?? j.job_id;
  for (const j of rows) since.set(at(j), Math.min(since.get(at(j)) ?? Infinity, j.made ?? 0));
  return rows.sort((a, b) => since.get(at(a))! - since.get(at(b))! || at(a).localeCompare(at(b)) || (a.ord ?? 0) - (b.ord ?? 0) || (a.made ?? 0) - (b.made ?? 0));
}
const removedCount = async (env: Env, uid: number) => (await env.DB.prepare(`SELECT COUNT(*) AS n ${FINISHED} AND ${isHidden}`).bind(uid).first<{ n: number }>())?.n ?? 0;
// Чтец (Mi 2026-12-23) виден в окне ролика, чтобы чужой не ушёл в очередь незамеченным; на карточке его нет (Mi 2026-12-26).
const readyOut = (env: Env, uid: number, list: JobBits[], tpl: PostTemplate, lanes: Lanes) => {
  const { no, laneName } = naming(uid, lanes);
  return Promise.all(list.map(async (j) => ({
    jobId: j.job_id, title: itemTexts(j).title, ...cardOf(j, itemTexts(j).title), n: no(j), from: j.lane ? laneName(j.lane) : null,
    text: itemTexts(j, tpl).description, url: await videoUrl(env, j.output_key!), reciter: reelReciter(j), made: j.made ?? null, ...reelFacts(j),
  })));
};

type OutRow = PublicationRow & JobBits & { own_title: string | null; description: string | null };
/** What went out (and what is on its way or failed), by reel, the first one on top; for a platform only its last word. `at`: when the reel went out. */
async function outReels(env: Env, uid: number): Promise<{ at: number; rows: OutRow[] }[]> {
  const rows = (await env.DB.prepare(
    `SELECT b.*, j.duration_sec, j.output_bytes, j.output_key, j.text_spec, json_extract(j.brandbook, '$.format') AS format, p.title AS project_title, ${JOB_POST},
            q.title AS own_title, q.description, q.lane, q.ord, q.post_id
       FROM publications b JOIN jobs j ON j.id = b.job_id LEFT JOIN projects p ON p.id = j.project_id LEFT JOIN publish_queue q ON q.id = b.queue_id
      WHERE b.user_id = ? AND b.trial IS NULL AND b.status IN ('queued', 'uploading', 'done', 'error') ORDER BY b.updated_at DESC LIMIT 100`,
  ).bind(uid).all<OutRow>()).results;
  const by = new Map<string, OutRow[]>();
  for (const r of rows) {
    const g = by.get(r.job_id) ?? [];
    const same = g.findIndex((x) => x.platform === r.platform);
    if (same < 0) g.push(r);
    // The reel is out there: a later failed try does not hide the post that is up.
    else if (g[same]!.status === "error" && r.status === "done") g[same] = r;
    by.set(r.job_id, g);
  }
  const first = new Map<string, number>();
  for (const r of rows) first.set(r.job_id, Math.min(first.get(r.job_id) ?? Infinity, r.created_at));
  return [...by.values()].map((g) => ({ at: first.get(g[0]!.job_id)!, rows: g.sort((a, b) => PLATFORMS.indexOf(a.platform) - PLATFORMS.indexOf(b.platform)) }))
    .sort((a, b) => a.at - b.at).slice(-OUT_MAX);
}

publish.get("/", async (c) => c.json(await view(c.env, c.get("user").id)));

// ---------- platforms ----------

/** The address of the sign-in page. `web`: the panel is open in a browser, the sign-in leads back to it. */
publish.post("/accounts/:p/connect", async (c) => {
  const p = c.req.param("p"), uid = c.get("user").id;
  if (!isPlatform(p) || p === "telegram") return c.json({ error: "bad_request" }, 400);
  if (!platformReady(c.env, p)) return c.json({ error: "no_keys" }, 409);
  const b = await c.req.json<{ web?: unknown }>().catch(() => ({} as never));
  return c.json({ url: await connectLink(c.env, uid, p, { web: b.web === true }) });
});
/** A Telegram channel is connected by its address: the bot and the person must both be its administrators. */
publish.post("/accounts/telegram", async (c) => {
  const uid = c.get("user").id;
  const b = await c.req.json<{ channel?: unknown }>().catch(() => ({} as never));
  await saveAccount(c.env, uid, "telegram", null, await checkChannel(c.env, String(b.channel ?? ""), uid));
  return c.json(await view(c.env, uid));
});
publish.put("/accounts/:p", async (c) => {
  const p = c.req.param("p"), uid = c.get("user").id;
  if (!isPlatform(p) || !(await getAccount(c.env, uid, p))) return c.json({ error: "not_found" }, 404);
  const r = z.object({ on: z.boolean().optional(), privacy: z.enum(["public", "unlisted"]).optional(), board: z.object({ id: z.string().min(1).max(64), name: z.string().max(180) }).nullable().optional() })
    .safeParse(await c.req.json().catch(() => null));
  if (!r.success) return c.json({ error: "bad_request" }, 400);
  const set = async (sql: string, ...v: unknown[]) => { await c.env.DB.prepare(`UPDATE social_accounts SET ${sql}, updated_at = ? WHERE user_id = ? AND platform = ?`).bind(...v, Date.now(), uid, p).run(); };
  if (r.data.on !== undefined) await set("enabled = ?", r.data.on ? 1 : 0);
  if (r.data.privacy && p === "youtube") await set("privacy = ?", r.data.privacy);
  if (r.data.board !== undefined && p === "pinterest") await set("board_id = ?, board_name = ?", r.data.board?.id ?? null, r.data.board?.name ?? null);
  return c.json(await view(c.env, uid));
});
publish.delete("/accounts/:p", async (c) => {
  const p = c.req.param("p"), uid = c.get("user").id;
  if (!isPlatform(p)) return c.json({ error: "bad_request" }, 400);
  await disconnect(c.env, uid, p);
  return c.json(await view(c.env, uid));
});
async function pinterestAccess(env: Env, uid: number): Promise<string> {
  const acc = await getAccount(env, uid, "pinterest");
  if (!acc) throw new PublishError("Сначала подключите Pinterest.");
  try { return await accessToken(env, acc); } catch (e) {
    if (e instanceof PublishError && e.code === "reauth") await markReauth(env, uid, "pinterest");
    throw e;
  }
}
publish.get("/boards", async (c) => c.json({ boards: await listBoards(await pinterestAccess(c.env, c.get("user").id)) }));
/** A new board on the person's Pinterest; it becomes the one the reels go to. */
publish.post("/boards", async (c) => {
  const uid = c.get("user").id;
  const b = await c.req.json<{ name?: unknown }>().catch(() => ({} as never));
  const name = String(b.name ?? "").replace(/\s+/g, " ").trim().slice(0, 50);
  if (!name) return c.json({ error: "bad_request", detail: "Напишите название доски." }, 400);
  const board = await createBoard(await pinterestAccess(c.env, uid), name);
  await c.env.DB.prepare(`UPDATE social_accounts SET board_id = ?, board_name = ?, updated_at = ? WHERE user_id = ? AND platform = 'pinterest'`).bind(board.id, board.name, Date.now(), uid).run();
  return c.json(await view(c.env, uid));
});

// ---------- schedule ----------

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
publish.put("/settings", async (c) => {
  const uid = c.get("user").id;
  const r = z.object({ auto: z.boolean().optional(), times: z.array(hhmm).min(1).max(2).optional(), tz: z.number().int().min(-720).max(840).optional() }).safeParse(await c.req.json().catch(() => null));
  if (!r.success) return c.json({ error: "bad_request" }, 400);
  if (r.data.times) {
    const own = (await lanesOf(c.env, uid)).get(ownLane(uid))!;
    await putLane(c.env, uid, own.id, { name: "", times: r.data.times, tz: r.data.tz ?? own.tz });
  }
  if (r.data.auto !== undefined) {
    // While the schedule was off the times only moved ahead; count them once more so that switching it on posts nothing at once.
    if (r.data.auto) await syncQueue(c.env, uid);
    await c.env.DB.prepare(`INSERT INTO publish_settings (user_id, auto, updated_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET auto = excluded.auto, updated_at = excluded.updated_at`)
      .bind(uid, r.data.auto ? 1 : 0, Date.now()).run();
  }
  return c.json(await view(c.env, uid));
});

// ---------- «Шаблон описания» (Mi 2026-12-24) ----------

const TemplatePatch = z.object({ text: z.string().max(4000).nullable().optional(), site: z.string().max(400).nullable().optional() });
/** Keeps the template or the link (null: the original). The reels whose text the person did not touch follow it at once. */
publish.put("/template", async (c) => {
  const uid = c.get("user").id;
  const r = TemplatePatch.safeParse(await c.req.json().catch(() => null));
  if (!r.success) return c.json({ error: "bad_request" }, 400);
  await saveTemplate(c.env, uid, r.data);
  return c.json(await view(c.env, uid));
});
/** «Как выйдет»: the template as it is being typed, on a sample reel, the way each platform will show it (HTML, escaped). */
publish.post("/template/preview", async (c) => {
  const uid = c.get("user").id;
  const r = TemplatePatch.safeParse(await c.req.json().catch(() => null));
  if (!r.success) return c.json({ error: "bad_request" }, 400);
  const d = defaultTemplate(c.env, uid), tpl = { text: cleanTemplate(r.data.text ?? "") ?? d.text, site: cleanSite(r.data.site ?? "") ?? d.site };
  return c.json(Object.fromEntries((await postPreviews(c.env, uid, (src) => quranPost(SAMPLE_REEL, src, tpl))).map(({ id, ...x }) => [id, x])));
});

// ---------- a reciter got another name (Mi 2026-12-24) ----------

/** For «Чтецы» in the admin panel: the question right after the name is saved. */
publish.get("/renames", async (c) => {
  const uid = c.get("user").id;
  return c.json({ renames: await renamesOf(c.env, uid), edit: canEdit(await getAccount(c.env, uid, "youtube")) });
});
/** «Обновить», «Повторить» or «Не менять» for one reciter. */
publish.post("/renames", async (c) => {
  const uid = c.get("user").id;
  const r = z.object({ reciter: z.string().min(1).max(80), what: z.enum(["go", "again", "skip"]) }).safeParse(await c.req.json().catch(() => null));
  if (!r.success) return c.json({ error: "bad_request" }, 400);
  await answerRenames(c.env, uid, r.data.reciter, r.data.what);
  return c.json(await view(c.env, uid));
});
/** «Готово» at a post the person has put right by hand. */
publish.post("/renames/:id/done", async (c) => {
  const uid = c.get("user").id;
  await renamedByHand(c.env, uid, c.req.param("id"));
  return c.json(await view(c.env, uid));
});

// ---------- «Готовые» ----------

publish.get("/ready/hidden", async (c) => {
  const uid = c.get("user").id, [reels, tpl, lanes] = await Promise.all([readyReels(c.env, uid, true), templateOf(c.env, uid), lanesOf(c.env, uid)]);
  return c.json({ reels: await readyOut(c.env, uid, reels, tpl, lanes) });
});
/** Takes a finished reel out of «Готовые» or puts it back (`jobId` left out: all of them). The reel, its file and project stay. */
publish.put("/ready", async (c) => {
  const uid = c.get("user").id;
  const r = z.object({ hidden: z.boolean(), jobId: z.string().min(1).max(80).optional() }).safeParse(await c.req.json().catch(() => null));
  if (!r.success) return c.json({ error: "bad_request" }, 400);
  const { hidden, jobId = null } = r.data;
  if (hidden) {
    await c.env.DB.prepare(`INSERT OR IGNORE INTO publish_hidden (job_id, user_id, created_at) SELECT j.id, j.user_id, ?2 ${FINISHED} AND (?3 IS NULL OR j.id = ?3)`).bind(uid, Date.now(), jobId).run();
  } else {
    await c.env.DB.prepare(`DELETE FROM publish_hidden WHERE user_id = ?1 AND (?2 IS NULL OR job_id = ?2)`).bind(uid, jobId).run();
  }
  return c.json(await view(c.env, uid));
});

// ---------- queue ----------

const ReelPatch = z.object({
  targets: z.array(z.enum(["youtube", "telegram", "instagram", "pinterest"])).max(4).nullable().optional(),
  at: z.number().int().nullable().optional(), title: z.string().max(TITLE_MAX).nullable().optional(), text: z.string().max(TEXT_MAX).nullable().optional(),
});
const badTime = (at: number | null | undefined) => typeof at === "number" && (at <= Date.now() || at > Date.now() + 366 * 24 * 3600_000);
/** The owner's own choices for one reel: where, when, the title and the text (null: as everywhere). */
async function patchItem(env: Env, id: string, d: z.infer<typeof ReelPatch>): Promise<void> {
  const set: string[] = [], vals: unknown[] = [];
  const put = (sql: string, ...v: unknown[]) => { set.push(sql); vals.push(...v); };
  if (d.targets !== undefined) put("targets = ?", d.targets ? JSON.stringify(PLATFORMS.filter((p) => d.targets!.includes(p))) : null);
  // null: back to the lane's own times.
  // A time set by hand is the owner's «да» for a reel that waited for it.
  if (d.at === null) put("slot_at = NULL, pinned = 0"); else if (d.at !== undefined) put("slot_at = ?, pinned = 1, hold = 0", d.at);
  if (d.title !== undefined) put("title = ?", d.title?.trim() || null);
  if (d.text !== undefined) put("description = ?", d.text === null ? null : d.text.replace(/\r/g, "").trim());
  if (set.length) await env.DB.prepare(`UPDATE publish_queue SET ${set.join(", ")}, updated_at = ? WHERE id = ? AND status = 'queued'`).bind(...vals, Date.now(), id).run();
}
/** Sends a waiting reel to its platforms now. Returns the reason why it did not go, or null. */
async function sendNow(env: Env, uid: number, id: string): Promise<string | null> {
  // «Опубликовать сейчас» on a reel that waited for «да» is that «да».
  await approve(env, uid, id);
  const q = (await syncQueue(env, uid)).find((x: QueueItem) => x.id === id);
  if (!q) return "gone";
  if (!itemReady(q)) return "not_ready";
  const accounts = await listAccounts(env, uid);
  if (!targetsOf(q, accounts).length) return "no_targets";
  await release(env, q, accounts);
  return null;
}

/** A finished reel goes into the queue, or straight out (`now`), with the choices made in its window. */
publish.post("/queue", async (c) => {
  const uid = c.get("user").id;
  const r = ReelPatch.extend({ jobId: z.string().max(80), now: z.boolean().optional() }).safeParse(await c.req.json().catch(() => null));
  if (!r.success) return c.json({ error: "bad_request" }, 400);
  if (badTime(r.data.at)) return c.json({ error: "bad_time" }, 400);
  const id = await enqueue(c.env, uid, r.data.jobId);
  if (!id) return c.json({ error: "not_found" }, 404);
  await patchItem(c.env, id, r.data);
  if (r.data.now) { const why = await sendNow(c.env, uid, id); if (why) return c.json({ error: why }, 409); }
  return c.json({ ...(await view(c.env, uid)), added: id });
});
publish.put("/queue/:id", async (c) => {
  const uid = c.get("user").id, id = c.req.param("id");
  const q = await getItem(c.env, uid, id);
  if (!q) return c.json({ error: "not_found" }, 404);
  if (q.status !== "queued") return c.json({ error: "gone" }, 409);
  const r = ReelPatch.safeParse(await c.req.json().catch(() => null));
  if (!r.success) return c.json({ error: "bad_request" }, 400);
  if (badTime(r.data.at)) return c.json({ error: "bad_time" }, 400);
  await patchItem(c.env, id, r.data);
  return c.json(await view(c.env, uid));
});
/** «Опубликовать сейчас»: this reel goes to its platforms without waiting, whether the schedule is on or not. */
publish.post("/queue/:id/now", async (c) => {
  const uid = c.get("user").id;
  const why = await sendNow(c.env, uid, c.req.param("id"));
  return why ? c.json({ error: why }, 409) : c.json(await view(c.env, uid));
});
/** «Одобрить»: a reel the thread built itself may go out at its time (`all`: every reel that waits for «да»). */
publish.post("/queue/:id/approve", async (c) => {
  const uid = c.get("user").id, id = c.req.param("id");
  if (!(await approve(c.env, uid, id === "all" ? null : id)) && id !== "all") return c.json({ error: "gone" }, 409);
  return c.json(await view(c.env, uid));
});
/**
 * «Убрать из очереди». The last reel of a thread that builds its reels itself is taken out: the thread goes on pause
 * (Mi 2026-12-26: «ты мне здесь уже собираешь ряды, хотя я ещё и не включал»: all three had been taken out, and the
 * thread was about to build three more). `paused`: the name of that thread.
 */
publish.delete("/queue/:id", async (c) => {
  const uid = c.get("user").id;
  const paused = await refuse(c.env, uid, c.req.param("id"), { pause: true });
  return c.json({ ...(await view(c.env, uid)), ...(typeof paused === "string" ? { paused } : {}) });
});
/** «Повторить» or one more platform for a reel that is already out. */
publish.post("/more", async (c) => {
  const uid = c.get("user").id;
  const b = await c.req.json<{ jobId?: unknown; platform?: unknown }>().catch(() => ({} as never));
  if (typeof b.jobId !== "string" || !isPlatform(b.platform)) return c.json({ error: "bad_request" }, 400);
  const r = await publishMore(c.env, uid, b.jobId, b.platform);
  return r.ok ? c.json(await view(c.env, uid)) : c.json({ error: r.error }, 409);
});
