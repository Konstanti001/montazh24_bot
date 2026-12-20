import { poolFromParts, type FactoryPoolItem } from "@montazher/shared";
import type { Env } from "./bridge.ts";
import type { Post } from "./db.ts";

/**
 * «Набор» поста (Mi 2026-12-20, шаг 1 из трёх): всё, что ИИ нашёл в книгах к аятам поста и перевёл. Лежит в R2 рядом с
 * постом: в базе только сам пост, а набор бывает в десятки тысяч знаков с арабскими оригиналами.
 */
export const poolKey = (postId: string) => `factory/posts/${postId}/pool.json`;

/** Набор поста; у постов, собранных до 2026-12-20, набора нет — тогда набор = его кусочки. */
export async function loadPool(env: Env, post: Post): Promise<FactoryPoolItem[]> {
  const raw = await env.BUCKET.get(poolKey(post.id)).then((o) => o?.json<FactoryPoolItem[]>()).catch(() => null);
  return Array.isArray(raw) ? raw : poolFromParts(post.content.parts ?? []);
}
