import { isAutoSize, ONCE_TALKS, SIZE_AUTO, talkChars, type FactoryPart } from "@montazher/shared";
import type { Env } from "./bridge.ts";
import type { Cycle, Post } from "./db.ts";

/**
 * Длины поста вкладками (Mi 2026-12-22: «чтобы они открывались как вкладки… потом вернулся, выдаётся именно последнее
 * сохранение, то, что составил пользователь»). Открытая длина лежит в самом посте (`content.size` и текст с блокнотом),
 * остальные готовые — в R2 рядом с набором, по файлу на длину: блокнот с арабскими оригиналами велик для базы.
 */
export interface SavedSize { text: string; parts: FactoryPart[]; maxChars?: number; stale?: boolean; voiced?: boolean; edited?: boolean }
const sizeKey = (postId: string, size: number) => `factory/posts/${postId}/size-${size}.json`;

/** Длина, которая сейчас открыта: выбранная, а у поста, где её ещё не меняли, «Авто» или ближайшая к его месту или времени. */
export function openSize(cycle: Pick<Cycle, "settings">, post: Pick<Post, "content">, recite: number): number {
  const c = post.content, once = cycle.settings.once;
  if (c.size !== undefined) return c.size;
  if (isAutoSize(cycle.settings)) return SIZE_AUTO;
  if (once) {
    const chars = c.maxChars ?? talkChars(once.talk);
    return ONCE_TALKS.reduce((a: number, v) => (Math.abs(talkChars(v) - chars) < Math.abs(talkChars(a) - chars) ? v : a), ONCE_TALKS[0]);
  }
  return Math.max(1, Math.min(3, Math.round((recite + (c.text ?? "").length / 14) / 60)));
}
/** Нынешний текст и блокнот поста — во вкладку `size`. False: сохранять нечего. */
export async function keepSize(env: Env, post: Post, size: number): Promise<boolean> {
  const c = post.content;
  if (!c.text && !c.parts?.length) return false;
  const saved: SavedSize = { text: c.text ?? "", parts: c.parts ?? [], ...(c.maxChars ? { maxChars: c.maxChars } : {}), stale: Boolean(c.stale), voiced: post.state === "voiced", edited: post.edited };
  await env.BUCKET.put(sizeKey(post.id, size), JSON.stringify(saved), { httpMetadata: { contentType: "application/json" } });
  return true;
}
/** Готовая вкладка; null — такой длины ещё нет (или файл не прочитался), её пишет ИИ. */
export async function savedSize(env: Env, post: Post, size: number): Promise<SavedSize | null> {
  if (!post.content.sizes?.includes(size)) return null;
  const s = await env.BUCKET.get(sizeKey(post.id, size)).then((o) => o?.json<SavedSize>()).catch(() => null);
  return s && typeof s.text === "string" && Array.isArray(s.parts) ? s : null;
}
export const sizeKeys = (post: Post) => (post.content.sizes ?? []).map((v) => sizeKey(post.id, v));
