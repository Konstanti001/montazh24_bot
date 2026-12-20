/**
 * «Контент-завод» — отдельный модуль (Mi 2026-12-19: «чтобы легко было переписать именно эту ветку»). Всё, что он берёт
 * у остального бота, проходит через этот файл: поменялся бот — правится только здесь.
 */
export type { Env, RenderMessage } from "../env.ts";
export { getUser, isOwner, type UserRow } from "../lib/db.ts";
export { findQuotes } from "../lib/tafsir-quotes.ts";
export { fetchAyahs, QuranError } from "../lib/quran.ts";
export { hmacSha256, safeEqual, toHex } from "../lib/crypto.ts";
export { Telegram } from "../lib/telegram.ts";
export { themeNames } from "../lib/themes.ts";

/** Where the notebook of «Цитаты из тафсиров» is kept (the same file the tafsir page reads). */
export const notebookKey = (uid: number) => `users/${uid}/quran/notebook.json`;

/**
 * Одобренная тема завода → наша база подтем. Пока у базы подтем нет записи своих тем (её делает тред «Собрать раздел
 * аятов по темам»), тема ложится в R2 `quran-themes/factory/approved.json`, откуда её заберёт база подтем.
 */
export async function saveTheme(env: import("../env.ts").Env, userId: number, surah: number, t: { from: number; to: number; title: string; focus: string }): Promise<void> {
  const key = "quran-themes/factory/approved.json";
  const raw = await env.BUCKET.get(key).then((o) => o?.json<{ items: unknown[] }>()).catch(() => null);
  const items = (Array.isArray(raw?.items) ? raw!.items : []) as { surah: number; from: number; to: number }[];
  const rest = items.filter((x) => !(x.surah === surah && x.from === t.from && x.to === t.to));
  rest.push({ surah, from: t.from, to: t.to, name: t.title, about: t.focus, by: userId, at: Date.now() } as never);
  await env.BUCKET.put(key, JSON.stringify({ items: rest.slice(-5000) }), { httpMetadata: { contentType: "application/json" } });
}
