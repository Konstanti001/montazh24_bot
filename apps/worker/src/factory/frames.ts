import { framesNeed, takeFrames, type ShotFit } from "@montazher/shared";
import { parsePicked, photoViews, saveStockPhoto, stockLinkExpires, type Env, type PickedFrame } from "./bridge.ts";
import { getCycle, type Cycle, type Post } from "./db.ts";

/**
 * «Свои кадры» треда (Mi 2026-12-24: «где-то, может быть, нужно подобрать по смыслу, а где-то пользователь сам в каких-то
 * тредах будет загружать»): кадры, выбранные в «Фоне» на странице вида треда, — одна подборка на все его ролики. Она лежит в
 * шаблоне треда (`template.frames`), ролики берут её по очереди: каждый начинает там, где закончил прошлый, и по кругу.
 * Так же по очереди тред берёт и кадры со стоков по теме «Что в кадре» (`visuals.skip`, `quranStock`).
 */
export const threadPool = (cy: Pick<Cycle, "template">): PickedFrame[] => parsePicked(cy.template?.frames) ?? [];

/** Чей черёд: сколько кадров взяли прошлые ролики треда и сколько нужно этому. */
export interface FrameTurn { skip: number; need: number }
interface TurnRow { id: string; ayah_from: number; ayah_to: number; sec: number | null; chars: number | null }
/** Чтец бывает медленнее оценки по буквам (`reciteSec`): кадров берём с запасом, лишний лучше, чем тот же второй раз. */
const SLOW_RECITER = 1.4, TEXT_CHARS_SEC = 14;
/** Больше кадров в подборке не бывает (`parsePicked`). */
const POOL_MAX = 40;

/** Очередь кадров всех роликов треда, по порядку. «Разовый ролик» один, ему идёт вся подборка. */
export async function frameTurns(env: Env, cy: Pick<Cycle, "id" | "template" | "settings">): Promise<Map<string, FrameTurn>> {
  const v = ((cy.template?.render as { visuals?: { fit?: ShotFit; shotSec?: number } } | undefined)?.visuals) ?? {};
  const rows = (await env.DB.prepare(
    `SELECT id, ayah_from, ayah_to, json_extract(content, '$.recite') AS sec, length(json_extract(content, '$.text')) AS chars FROM factory_posts WHERE cycle_id = ? ORDER BY n`,
  ).bind(cy.id).all<TurnRow>()).results;
  const out = new Map<string, FrameTurn>(), single = Boolean(cy.settings.once) && !cy.settings.pick;
  let skip = 0;
  for (const r of rows) {
    const need = single ? POOL_MAX : framesNeed({ ayahs: r.ayah_to - r.ayah_from + 1, sec: (r.sec ?? 0) * SLOW_RECITER + (r.chars ?? 0) / TEXT_CHARS_SEC, fit: v.fit, shotSec: v.shotSec });
    out.set(r.id, { skip, need });
    skip += need;
  }
  return out;
}

const photosOf = (env: Env, userId: number, frames: PickedFrame[]) => photoViews(env, userId, frames.flatMap((x) => ("photo" in x ? [x.photo] : [])));
/** Ссылка, которая скоро умрёт: фото Pixabay, ещё не скопированное в хранилище. */
const expires = (x: PickedFrame) => !("photo" in x) && stockLinkExpires(x.url);
/**
 * Кадры ролика, который тред собирает сам: выбранные для этого поста, иначе его черёд в подборке треда. Фото, которое
 * владелец удалил из «Мои фото», пропускается; не осталось ни одного — ролик берёт кадры сам, как без своих.
 */
export async function reelFrames(env: Env, cy: Cycle, post: Pick<Post, "id" | "content">): Promise<{ picked: PickedFrame[]; skip: number }> {
  const own = parsePicked(post.content.picked);
  let all = own ?? threadPool(cy);
  if (!own && all.some(expires)) all = (await keepThreadFrames(env, cy.id)).filter((x) => !expires(x));
  const views = all.length ? await photosOf(env, cy.userId, all) : null, live = all.filter((x) => !("photo" in x) || views!.has(x.photo));
  const { skip, need } = (await frameTurns(env, cy)).get(post.id) ?? { skip: 0, need: 1 };
  return { picked: own ? live : takeFrames(live, skip, need), skip };
}

/** Кадр со ссылками, чтобы показать его на странице (у «Мои фото» они живут час). */
export type FrameView = { photo?: string; type: "image" | "video"; url: string; thumb?: string | null; dur?: number };
async function frameViews(env: Env, userId: number, frames: PickedFrame[]): Promise<FrameView[]> {
  const views = await photosOf(env, userId, frames);
  return frames.flatMap((x): FrameView[] => {
    if (!("photo" in x)) return [x];
    const v = views.get(x.photo);
    return v ? [{ photo: x.photo, type: v.type, url: v.url, thumb: v.thumb }] : [];
  });
}
/** Для страницы: подборка треда, кадры, которые владелец выбрал посту сам (не выбирал — null), и черёд поста в подборке. */
export async function feedFrames(env: Env, cy: Cycle, posts: Pick<Post, "id" | "content">[]): Promise<{ pool: FrameView[]; of(p: Pick<Post, "id">): { picked: FrameView[] | null; frames: FrameView[] } }> {
  const pool = await frameViews(env, cy.userId, threadPool(cy));
  const turns = pool.length && posts.length ? await frameTurns(env, cy) : null, own = new Map<string, FrameView[]>();
  for (const p of posts) { const list = parsePicked(p.content.picked); if (list) own.set(p.id, await frameViews(env, cy.userId, list)); }
  return { pool, of: (p) => { const t = turns?.get(p.id); return { picked: own.get(p.id) ?? null, frames: t ? takeFrames(pool, t.skip, t.need) : [] }; } };
}
/** Вид одного треда для другого: без его кадров, они только его. */
export function lookOnly(template: Record<string, unknown>): Record<string, unknown> {
  const { frames: _, ...look } = template;
  return look;
}

/**
 * Ссылка на фото Pixabay живёт около суток, а тред берёт свои кадры неделями: такие фото копируются в хранилище один раз и
 * встают в подборку на то же место. В «Мои фото» копии не видны. Ответ — подборка, какой она стала.
 */
export async function keepThreadFrames(env: Env, cycleId: string): Promise<PickedFrame[]> {
  const cy = await getCycle(env, cycleId, null), pool = cy ? threadPool(cy) : [];
  const old = pool.flatMap((x) => (!("photo" in x) && stockLinkExpires(x.url) ? [x] : []));
  if (!cy || !old.length) return pool;
  const saved = new Map<string, PickedFrame>(), swap = (x: PickedFrame) => ("photo" in x ? x : saved.get(x.url) ?? x);
  for (let i = 0; i < old.length; i += 5) {
    await Promise.all(old.slice(i, i + 5).map(async (x) => {
      const kept = await saveStockPhoto(env, cy.userId, x, fetch, cy.id).catch((e) => { console.error("thread frame not kept", e); return null; });
      if (!kept) return;
      saved.set(x.url, { photo: kept.id, type: x.type });
      // Копию уже сделал проект ролика: удалят проект — тред не должен остаться без кадра.
      if (kept.already) await env.DB.prepare(`UPDATE photos SET project_id = ? WHERE id = ? AND project_id IS NOT NULL`).bind(cy.id, kept.id).run();
    }));
  }
  // Пока копировали, владелец мог выбрать другие кадры или вид: меняются только ссылки, которые ещё стоят в подборке.
  const now = saved.size ? await getCycle(env, cycleId, null) : null;
  if (now?.template?.frames) {
    await env.DB.prepare(`UPDATE factory_cycles SET template = json_set(template, '$.frames', json(?)) WHERE id = ? AND json_extract(template, '$.frames') = json(?)`)
      .bind(JSON.stringify(threadPool(now).map(swap)), cycleId, JSON.stringify(now.template.frames)).run();
  }
  return pool.map(swap);
}
