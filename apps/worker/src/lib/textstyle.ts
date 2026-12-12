import { FACTORY_QURAN_STYLE, parseTextStyle, patchBrandbook, type Brandbook, type TextStyle } from "@montazher/shared";
import type { Env } from "../env.ts";

/** The user's saved subtitle look, or null if they never changed it. */
export async function getTextStyle(env: Env, userId: number): Promise<TextStyle | null> {
  const row = await env.DB.prepare(`SELECT text_style FROM users WHERE id = ?`).bind(userId).first<{ text_style: string | null }>();
  if (!row?.text_style) return null;
  try { return parseTextStyle(JSON.parse(row.text_style)); } catch { return null; }
}

export async function saveTextStyle(env: Env, userId: number, style: TextStyle): Promise<void> {
  await env.DB.prepare(`UPDATE users SET text_style = ? WHERE id = ?`).bind(JSON.stringify(style), userId).run();
}

/**
 * Put the user's look on a new video's style. A look sent with the request is saved first,
 * so the next video, text reel or scenario starts with the same fonts.
 */
export async function withTextStyle(env: Env, userId: number, b: Brandbook, sent?: unknown): Promise<Brandbook> {
  const style = await textStyleFor(env, userId, sent);
  return style ? patchBrandbook(b, { subtitles: style }) : b;
}

/** The look a new video gets: the one sent (and now saved), else the saved one, else none. */
export async function textStyleFor(env: Env, userId: number, sent?: unknown): Promise<TextStyle | null> {
  const style = sent === undefined || sent === null ? null : parseTextStyle(sent);
  if (style) {
    await saveTextStyle(env, userId, style);
    return style;
  }
  return getTextStyle(env, userId);
}

/** «Сбросить настройки»: forget the last look, so the standard one is used again. «Мои стили» stay. */
export async function clearTextStyle(env: Env, userId: number): Promise<void> {
  await env.DB.prepare(`UPDATE users SET text_style = NULL WHERE id = ?`).bind(userId).run();
}

export interface MyLook { id: string; name: string; style: TextStyle }
const MAX_MY_LOOKS = 30;

/** «Мои стили»: looks the user saved under a name. */
export async function listMyLooks(env: Env, userId: number): Promise<MyLook[]> {
  const row = await env.DB.prepare(`SELECT text_presets FROM users WHERE id = ?`).bind(userId).first<{ text_presets: string | null }>();
  if (!row?.text_presets) return [];
  try {
    const arr = JSON.parse(row.text_presets) as { id: string; name: string; style: unknown }[];
    return arr.flatMap((x) => { const style = parseTextStyle(x.style); return style ? [{ id: String(x.id), name: String(x.name).slice(0, 40), style }] : []; });
  } catch { return []; }
}

export async function addMyLook(env: Env, userId: number, name: string, style: TextStyle): Promise<MyLook[]> {
  const list = await listMyLooks(env, userId);
  const look = { id: crypto.randomUUID(), name: name.trim().slice(0, 40) || "Мой стиль", style: { ...style, styleId: "" } };
  const next = [look, ...list].slice(0, MAX_MY_LOOKS);
  await env.DB.prepare(`UPDATE users SET text_presets = ? WHERE id = ?`).bind(JSON.stringify(next), userId).run();
  return next;
}

/** Change a saved look: a new name, a new style, or both. An unknown id changes nothing. */
export async function updateMyLook(env: Env, userId: number, id: string, patch: { name?: string; style?: TextStyle }): Promise<MyLook[]> {
  const list = await listMyLooks(env, userId);
  const next = list.map((x) => x.id !== id ? x : {
    ...x,
    ...(patch.name !== undefined && patch.name.trim() ? { name: patch.name.trim().slice(0, 40) } : {}),
    ...(patch.style ? { style: { ...patch.style, styleId: "" } } : {}),
  });
  await env.DB.prepare(`UPDATE users SET text_presets = ? WHERE id = ?`).bind(JSON.stringify(next), userId).run();
  return next;
}

export async function deleteMyLook(env: Env, userId: number, id: string): Promise<MyLook[]> {
  const next = (await listMyLooks(env, userId)).filter((x) => x.id !== id);
  await env.DB.prepare(`UPDATE users SET text_presets = ? WHERE id = ?`).bind(JSON.stringify(next), userId).run();
  return next;
}

/**
 * «Стандартный стиль Корана»: the look a user gets in «Мои стили» as «Коран» on the first visit of the Quran page,
 * and gets back with «Сбросить настройки». It is the built-in one (FACTORY_QURAN_STYLE) until an admin makes one of
 * their own styles the standard (kept once for everybody in the shared base). The key got a new name when the
 * built-in look appeared (2026-12-12), so a standard chosen before that no longer applies.
 */
export const QURAN_LOOK_KEY = "quran-cache/default-look-v2.json";
export const QURAN_LOOK_NAME = /коран|quran|قرآن/i;
export async function quranStandardLook(env: Env): Promise<TextStyle> {
  const o = await env.BUCKET.get(QURAN_LOOK_KEY).catch(() => null);
  if (o) {
    try { const style = parseTextStyle(JSON.parse(await o.text())); if (style) return style; } catch { /* broken: the built-in one */ }
  }
  return FACTORY_QURAN_STYLE;
}

/** «Сбросить настройки»: the user's «Коран» style becomes the standard one again (made anew when it was deleted). */
export async function resetQuranLook(env: Env, userId: number): Promise<MyLook[]> {
  const style = await quranStandardLook(env);
  const mine = (await listMyLooks(env, userId)).find((l) => QURAN_LOOK_NAME.test(l.name));
  const looks = mine ? await updateMyLook(env, userId, mine.id, { style }) : await addMyLook(env, userId, "Коран", style);
  // The Quran page remembers which style was chosen: it is «Коран» again.
  const id = looks.find((l) => QURAN_LOOK_NAME.test(l.name))?.id;
  const row = await env.DB.prepare(`SELECT quran_prefs FROM users WHERE id = ?`).bind(userId).first<{ quran_prefs: string | null }>();
  if (id && row?.quran_prefs) {
    try {
      const prefs = JSON.parse(row.quran_prefs) as Record<string, unknown>;
      await env.DB.prepare(`UPDATE users SET quran_prefs = ? WHERE id = ?`).bind(JSON.stringify({ ...prefs, look: id }), userId).run();
    } catch { /* broken prefs: the page starts anew by itself */ }
  }
  return looks;
}
