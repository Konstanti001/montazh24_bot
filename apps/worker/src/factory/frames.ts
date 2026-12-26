import { frameId, framesNeed, placeIn, readPlaced, readRefused, takeFrames, type PlacedFrame, type ShotFit } from "@montazher/shared";
import { parsePicked, photoViews, saveStockPhoto, sha16, stockLinkExpires, type Env, type PickedFrame } from "./bridge.ts";
import { getCycle, type Cycle, type Post } from "./db.ts";
import { voiceSig } from "./voice.ts";

/**
 * «Свои кадры» треда (Mi 2026-12-24: «где-то, может быть, нужно подобрать по смыслу, а где-то пользователь сам в каких-то
 * тредах будет загружать»): кадры, выбранные в «Фоне» на странице вида треда, — одна подборка на все его ролики. Она лежит в
 * шаблоне треда (`template.frames`), ролики берут её по очереди: каждый начинает там, где закончил прошлый, и по кругу.
 * Так же по очереди тред берёт и кадры со стоков по теме «Что в кадре» (`visuals.skip`, `quranStock`).
 */
export const threadPool = (cy: Pick<Cycle, "template">): PickedFrame[] => parsePicked(cy.template?.frames) ?? [];

// ---------- «Автоподбор фото» ----------
type Visuals = Record<string, unknown> & { meaning?: boolean };
const visualsOf = (cy: Pick<Cycle, "template">) => (cy.template?.render as { visuals?: Visuals } | undefined)?.visuals;
/**
 * «Автоподбор фото» (Mi 2026-12-24: «зашёл один раз, поставил кадры по смыслу… и в следующий раз чтобы я уже туда не заходил»):
 * каждый ролик треда сам подбирает кадр по смыслу под каждый свой аят. Включается в настройках треда и в «Фоне» его вида,
 * это одна настройка. Её ещё не трогали: как одобрен вид (выбраны свои кадры — идут они), а у треда без вида подбор включён.
 */
export const meaningOn = (cy: Pick<Cycle, "template" | "settings">): boolean => {
  const v = visualsOf(cy);
  return cy.settings.meaning ?? (v ? v.meaning === true && !threadPool(cy).length : true);
};
/** Кадры в запросе сборки вида — с этой настройкой. Выключили подбор: снова тема кадров и их смена, которые стоят в виде. */
export function threadVisuals(cy: Pick<Cycle, "template" | "settings">): Visuals {
  const v: Visuals = { ...visualsOf(cy) }, on = cy.settings.meaning ?? null;
  if (on === null || on === (v.meaning === true)) return v;
  // Switched on in the thread's settings over a look approved without it: a frame for each ayah, until the look is saved again.
  if (on) return { ...v, meaning: true, fit: "ayah", shuffle: false };
  const { query, themes, fit, shuffle } = (cy.template ?? {}) as { query?: string; themes?: unknown[]; fit?: string; shuffle?: boolean };
  return { ...v, meaning: false, fit: fit ?? "ayah", shuffle: shuffle === true, ...(query?.trim() || themes?.length ? { query: query ?? "", themes: themes ?? [] } : {}) };
}
/** Кадры, которые владелец сам поставил под аяты треда («Фон» → «Обновить», дискета), и забракованные кадры стоков. */
export const threadPlaced = (cy: Pick<Cycle, "template">): PlacedFrame[] => readPlaced(cy.template?.placed);
export const threadRefused = (cy: Pick<Cycle, "template">): string[] => readRefused(cy.template?.refused);
const placedFor = (cy: Pick<Cycle, "template">, p: Unit) => threadPlaced(cy).filter((x) => placeIn(x.at, [p]));
type Unit = Pick<Post, "surah" | "from" | "to">;

/** Пустое и выключенное одно и то же, порядок полей не важен: вид, открытый и закрытый без правок, остаётся прежним. */
const plain = (x: unknown): unknown => {
  if (Array.isArray(x)) return x.length ? x.map(plain) : undefined;
  if (!x || typeof x !== "object") return x === false || x === "" || x === null ? undefined : x;
  const e = Object.entries(x).map(([k, v]) => [k, plain(v)] as const).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1));
  return e.length ? Object.fromEntries(e) : undefined;
};
/** С чем собран ролик этих аятов, одним словом: вид, чтец и кадры. По нему видно, что пробный собран до их смены. */
export function lookSig(cy: Pick<Cycle, "template" | "settings">, p: Unit): Promise<string> {
  const key = (x: { photo: string } | { url: string; id?: string }) => ("photo" in x ? x.photo : frameId(x)), all = threadVisuals(cy);
  // Кадры по смыслу: тема кадров тогда ничего не решает, а их смена — только если она не «С каждым аятом» (Mi 2026-12-26).
  const { query: _q, themes: _t, shuffle: _s, fit, shotSec, autoShot, ...rest } = all;
  const byMeaning = !fit || fit === "ayah" ? rest : { ...rest, fit, shotSec, autoShot };
  const [visuals, frames] = meaningOn(cy) ? [byMeaning, placedFor(cy, p).map((x) => `${x.at} ${key(x)}`).sort()] : [all, threadPool(cy).map(key)];
  // Перевод и тафсир голосом решает тред: что о них осталось в запросе вида, на ролик не влияет.
  const voice = voiceSig(cy), { read: _r, trWhen: _w, trVoice: _v, narrator: _d, ...mute } = (cy.template?.render ?? {}) as Record<string, unknown>;
  return sha16(JSON.stringify(plain({ ...(voice ? { ...mute, voice } : cy.template?.render as object | undefined), visuals, frames })));
}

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
 * Кадры ролика, который тред собирает сам: выбранные для этого поста, иначе по смыслу его аятов, если включён «Автоподбор
 * фото», иначе его черёд в подборке треда. Фото, которое владелец удалил из «Мои фото», пропускается; не осталось ни
 * одного — ролик берёт кадры сам, как без своих.
 */
export async function reelFrames(env: Env, cy: Cycle, post: Pick<Post, "id" | "content"> & Unit): Promise<{ picked: PickedFrame[]; skip: number; placed?: PlacedFrame[]; refused?: string[]; thread?: string }> {
  const own = parsePicked(post.content.picked);
  const { skip, need } = (await frameTurns(env, cy)).get(post.id) ?? { skip: 0, need: 1 };
  if (!own?.length && meaningOn(cy)) return { picked: [], skip, placed: placedFor(cy, post), refused: threadRefused(cy), thread: cy.id };
  let all = own ?? threadPool(cy);
  if (!own && all.some(expires)) all = (await keepThreadFrames(env, cy.id)).filter((x) => !expires(x));
  const views = all.length ? await photosOf(env, cy.userId, all) : null, live = all.filter((x) => !("photo" in x) || views!.has(x.photo));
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
  const turns = pool.length && posts.length && !meaningOn(cy) ? await frameTurns(env, cy) : null, own = new Map<string, FrameView[]>();
  for (const p of posts) { const list = parsePicked(p.content.picked); if (list) own.set(p.id, await frameViews(env, cy.userId, list)); }
  return { pool, of: (p) => { const t = turns?.get(p.id); return { picked: own.get(p.id) ?? null, frames: t ? takeFrames(pool, t.skip, t.need) : [] }; } };
}
/** Вид одного треда для другого: без его кадров, они только его. */
export function lookOnly(template: Record<string, unknown>): Record<string, unknown> {
  const { frames: _, placed: __, refused: ___, ...look } = template;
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
