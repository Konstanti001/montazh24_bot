import { parseLogoPrefs, type Brandbook, type LogoPrefs } from "@montazher/shared";
import type { Env } from "../env.ts";
import { keys, presign } from "./r2.ts";

// «Настройки → Логотип»: one logo per user (R2 users/<id>/logo, a PNG made by the Mini App) and its settings
// (users.logo_prefs). Every branch takes them when the job goes to a container, so the switch in «Настройки»
// is the only place where the logo is turned on or off.

export async function getLogoPrefs(env: Env, userId: number): Promise<LogoPrefs> {
  const row = await env.DB.prepare(`SELECT logo_prefs FROM users WHERE id = ?`).bind(userId).first<{ logo_prefs: string | null }>();
  if (!row?.logo_prefs) return parseLogoPrefs(null);
  try { return parseLogoPrefs(JSON.parse(row.logo_prefs)); } catch { return parseLogoPrefs(null); }
}

/** Throws BrandbookError on values out of range. */
export async function saveLogoPrefs(env: Env, userId: number, raw: unknown): Promise<LogoPrefs> {
  const prefs = parseLogoPrefs(raw, true);
  await env.DB.prepare(`UPDATE users SET logo_prefs = ? WHERE id = ?`).bind(JSON.stringify(prefs), userId).run();
  return prefs;
}

/** What «Настройки → Логотип» shows: the settings, whether a logo is uploaded, and a short-lived link to see it. */
export async function logoInfo(env: Env, userId: number): Promise<LogoPrefs & { has: boolean; url: string | null }> {
  const prefs = await getLogoPrefs(env, userId);
  const has = Boolean(await env.BUCKET.head(keys.logo(userId)));
  return { ...prefs, has, url: has ? await presign(env, keys.logo(userId), "GET", 3600) : null };
}

export async function deleteLogo(env: Env, userId: number): Promise<LogoPrefs> {
  await env.BUCKET.delete(keys.logo(userId));
  return saveLogoPrefs(env, userId, { ...(await getLogoPrefs(env, userId)), enabled: false });
}

/**
 * Put the saved logo settings into a job's style right before it is rendered. Returns the link the container
 * downloads the logo from, or undefined when the logo is off or not uploaded (then the style has it off too).
 */
export async function applyLogo(env: Env, userId: number, brandbook: Brandbook): Promise<string | undefined> {
  const prefs = await getLogoPrefs(env, userId);
  const has = prefs.enabled && Boolean(await env.BUCKET.head(keys.logo(userId)));
  brandbook.overlay.logo = { ...prefs, enabled: has };
  return has ? presign(env, keys.logo(userId), "GET", 6 * 3600) : undefined;
}
