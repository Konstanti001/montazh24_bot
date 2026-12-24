import { ALL_LOOKS, FACTORY_QURAN_STYLE, FACTORY_STYLE, FONT_ADV, FONT_CATALOG, parseTextStyle, patchBrandbook, TextStyleSchema, type Brandbook, type TextStyle } from "@montazher/shared";
import type { Env } from "../env.ts";
import { standardVoicePrefs } from "./textreels.ts";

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
export const QURAN_LOOK_KEY = "quran-cache/default-look-v4.json";
export const QURAN_LOOK_NAME = /коран|quran|قرآن/i;
/** «Стандартный» in the style lists: the built-in style, not one of «Мои стили». */
export const STD_LOOK_ID = "std";
export async function quranStandardLook(env: Env): Promise<TextStyle> {
  const o = await env.BUCKET.get(QURAN_LOOK_KEY).catch(() => null);
  if (o) {
    try { const style = parseTextStyle(JSON.parse(await o.text())); if (style) return style; } catch { /* broken: the built-in one */ }
  }
  return FACTORY_QURAN_STYLE;
}

/**
 * What the style editor needs (`GET /api/fonts`): the fonts with their letter widths (`adv`, for the count of the lines
 * as in the reel), the ready-made looks (the app turns one into a style like lookStyle()), and «Стандартный» outside and
 * inside the Quran (an admin may have chosen the Quran one).
 */
export async function fontsAnswer(env: Env) {
  return {
    fonts: FONT_CATALOG.map((f) => ({ ...f, ...(FONT_ADV[f.id] ? { adv: FONT_ADV[f.id] } : {}) })), base: TextStyleSchema.parse({}), looks: ALL_LOOKS,
    factory: FACTORY_STYLE, factoryQuran: await quranStandardLook(env),
  };
}

/**
 * Ready looks of the Quran feed as the user has edited them (Mi 2026-12-24: «это стили уже пользователя, он их может
 * менять»): look id («std» or a ready look's) → its style. Only the user's own copy changes; without one the look is
 * the ready one from the code.
 */
export async function userQuranLooks(env: Env, userId: number): Promise<Map<string, TextStyle>> {
  const rows = (await env.DB.prepare(`SELECT look_id, style FROM user_quran_looks WHERE user_id = ?`).bind(userId).all<{ look_id: string; style: string }>()).results ?? [];
  return new Map(rows.flatMap((r) => {
    try { const st = parseTextStyle(JSON.parse(r.style)); return st ? [[r.look_id, st] as const] : []; } catch { return []; }
  }));
}
export async function saveUserQuranLook(env: Env, userId: number, lookId: string, style: TextStyle): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO user_quran_looks (user_id, look_id, style, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, look_id) DO UPDATE SET style = excluded.style, updated_at = excluded.updated_at`,
  ).bind(userId, lookId, JSON.stringify(style), Date.now()).run();
}
/** «Вернуть исходный вид». */
export async function dropUserQuranLook(env: Env, userId: number, lookId: string): Promise<void> {
  await env.DB.prepare(`DELETE FROM user_quran_looks WHERE user_id = ? AND look_id = ?`).bind(userId, lookId).run();
}

/**
 * «Сбросить настройки» for the Quran page: its «Стиль текста» is «Стандартный» again ("std", built in). The user's own
 * saved styles, a «Коран» one too, are not touched.
 */
export async function resetQuranLook(env: Env, userId: number): Promise<void> {
  const row = await env.DB.prepare(`SELECT quran_prefs FROM users WHERE id = ?`).bind(userId).first<{ quran_prefs: string | null }>();
  if (!row?.quran_prefs) return; // never opened: the page starts with «Стандартный» anyway
  let prefs: Record<string, unknown> = {};
  try { prefs = JSON.parse(row.quran_prefs) as Record<string, unknown>; } catch { /* broken: only the choice of style is kept */ }
  await env.DB.prepare(`UPDATE users SET quran_prefs = ? WHERE id = ?`).bind(JSON.stringify({ ...prefs, look: STD_LOOK_ID }), userId).run();
}

/**
 * «Сбросить настройки» (Mi 2026-12-12: «сбрасывалось всё, и голос, и текст»): the narrator becomes the standard one
 * and the settings kept in «Настройки» (stock source, voice of video translation, colours of motion graphics) go back
 * to their defaults.
 * The choices left on the branch pages, the user's own voices, music, logo picture and saved styles stay.
 */
export async function resetVoiceAndPrefs(env: Env, userId: number): Promise<void> {
  const row = await env.DB.prepare(`SELECT ui_prefs FROM users WHERE id = ?`).bind(userId).first<{ ui_prefs: string | null }>();
  let ui: Record<string, unknown> = {};
  try { ui = row?.ui_prefs ? (JSON.parse(row.ui_prefs) as Record<string, unknown>) : {}; } catch { ui = {}; }
  const { stockSource: _s, dubVoice: _d, motionPalette: _m, ...rest } = ui;
  // The narrator: the standard one (Сидор, fastest, calm, pause 0.25), written as chosen.
  const voice = await standardVoicePrefs(env, userId).catch(() => null);
  await env.DB.prepare(`UPDATE users SET voice_prefs = ?, ui_prefs = ? WHERE id = ?`).bind(voice ? JSON.stringify(voice) : null, JSON.stringify(rest), userId).run();
}
