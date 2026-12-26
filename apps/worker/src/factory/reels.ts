import { isShorts, SURAH_NAMES, unitLabel } from "@montazher/shared";
import { itemReady, JOB_POST, ownWords, postPreviews, quranPost, reelUrl, syncQueue, templateOf, type Env, type ReelJob } from "./bridge.ts";
import type { Cycle } from "./db.ts";
import { withPage } from "./post-text.ts";

/**
 * «Автомонтаж» треда (Mi 2026-12-26: «Вот я нажимаю сейчас монтаж 3. Открывается Аль-Фатиха. И чё это вообще?»): шаг вёл в
 * ленту постов, а пост, из которого ролик уже собран, из неё уходит, и лента пуста. Здесь то, что тред собрал: ролики из его
 * очереди «Публикаций», каждый с тем, где он сейчас, и постом, с которым он выйдет.
 */
export interface ThreadReel {
  job: string;
  /** The number of the post in the thread («№3», the same in «Публикации»); null: its post is deleted. */
  n: number | null;
  /** The topic, or null: a thread that goes by ruku has only the place. */
  name: string | null; place: string;
  /** `build`: still in the works; `hold`: waits for the owner's «да»; `queue`: approved; `out`: went out. */
  state: "build" | "hold" | "queue" | "out";
  /** When it goes out by the schedule, or when it went out. */
  at: number | null;
  sec: number | null; format: string; built: number; url: string | null;
}

/**
 * Top to bottom as they go out, №1 first (Mi 2026-12-26): a few that went out last, then the ones that wait. The rest is in
 * «Публикации».
 */
const OUT_SHOWN = 3, SHOWN = 20;
const OF_THREAD = `FROM publish_queue q JOIN jobs j ON j.id = q.job_id LEFT JOIN factory_posts f ON f.id = q.post_id
  WHERE q.user_id = ?1 AND q.lane = ?2`;
interface Row {
  n: number | null; job_id: string; status: string; hold: number; slot_at: number | null; job_status: string; output_key: string | null; duration_sec: number | null; format: string | null; created_at: number;
  name: string | null; surah: number; ayah_from: number; ayah_to: number;
}

export async function threadReels(env: Env, cy: Pick<Cycle, "id" | "userId">): Promise<ThreadReel[]> {
  // A reel built again takes its place in the queue first, a build that failed leaves it: the list is as it is now.
  await syncQueue(env, cy.userId);
  const at = (part: string) => `json_extract(j.text_spec, '$.quran.ranges[0].${part}')`;
  const take = async (status: "out" | "queued", order: "DESC" | "ASC", max: number) => (await env.DB.prepare(`SELECT f.n, q.job_id, q.status, q.hold, q.slot_at, j.status AS job_status, j.output_key, j.duration_sec,
      json_extract(j.brandbook, '$.format') AS format, j.created_at, json_extract(f.content, '$.theme.title') AS name, ${at("surah")} AS surah, ${at("from")} AS ayah_from, ${at("to")} AS ayah_to
    ${OF_THREAD} AND q.status = ?3 ORDER BY q.ord ${order}, q.created_at ${order} LIMIT ?4`).bind(cy.userId, cy.id, status, max).all<Row>()).results;
  const [out, wait] = await Promise.all([take("out", "DESC", OUT_SHOWN), take("queued", "ASC", SHOWN)]), rows = [...out.reverse(), ...wait];
  return Promise.all(rows.map(async (r) => {
    const ready = itemReady(r);
    return {
      job: r.job_id, n: r.n, name: r.name, place: `${SURAH_NAMES[r.surah - 1] ?? ""} ${unitLabel({ surah: r.surah, from: r.ayah_from, to: r.ayah_to }).split(":")[1]}`.trim(),
      state: r.status === "out" ? "out" as const : !ready ? "build" as const : r.hold === 1 ? "hold" as const : "queue" as const,
      at: r.slot_at, sec: r.duration_sec, format: r.format ?? "9:16", built: r.created_at,
      url: ready ? await reelUrl(env, r.output_key!) : null,
    };
  }));
}

/** How many reels of the thread stand in its queue and are not built yet: «собрано N» does not count them. */
export async function stillBuilding(env: Env, cy: Pick<Cycle, "id" | "userId">): Promise<number> {
  return (await env.DB.prepare(`SELECT COUNT(*) AS n ${OF_THREAD} AND q.status = 'queued' AND j.status != 'done'`).bind(cy.userId, cy.id).first<{ n: number }>())?.n ?? 0;
}

/** The post of one reel of the thread on every platform, word for word as it goes out (`deliver`); null: the thread has no such reel. */
export async function reelPosts(env: Env, cy: Pick<Cycle, "id" | "userId">, jobId: string) {
  const job = await env.DB.prepare(`SELECT q.title, q.description, j.text_spec, j.duration_sec, json_extract(j.brandbook, '$.format') AS format, ${JOB_POST} ${OF_THREAD} AND q.status IN ('queued', 'out') AND q.job_id = ?3 LIMIT 1`)
    .bind(cy.userId, cy.id, jobId).first<ReelJob & { title: string | null; description: string | null; duration_sec: number | null; format: string | null }>();
  if (!job) return null;
  const tpl = await templateOf(env, cy.userId), reel = withPage(job);
  return postPreviews(env, cy.userId, (src) => quranPost(reel, src, tpl), { title: job.title, description: ownWords(job, tpl), short: isShorts(job.duration_sec, job.format ?? "9:16") });
}
