import { parseTextStyle, patchBrandbook, type Brandbook, type TextStyle } from "@montazher/shared";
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

export async function deleteMyLook(env: Env, userId: number, id: string): Promise<MyLook[]> {
  const next = (await listMyLooks(env, userId)).filter((x) => x.id !== id);
  await env.DB.prepare(`UPDATE users SET text_presets = ? WHERE id = ?`).bind(JSON.stringify(next), userId).run();
  return next;
}
