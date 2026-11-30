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
