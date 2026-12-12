import { FACTORY_LOGO, parseLogoPrefs, type Brandbook, type LogoPrefs } from "@montazher/shared";
import type { Env } from "../env.ts";
import { keys, presign } from "./r2.ts";

// «Настройки → Логотип»: one logo per user (R2 users/<id>/logo, a PNG made by the Mini App) and its settings
// (users.logo_prefs). Every branch takes them when the job goes to a container, so the switch in «Настройки»
// is the only place where the logo is turned on or off.

export async function getLogoPrefs(env: Env, userId: number): Promise<LogoPrefs> {
  const row = await env.DB.prepare(`SELECT logo_prefs FROM users WHERE id = ?`).bind(userId).first<{ logo_prefs: string | null }>();
  // Never set: the standard place (the middle of the top), switched off until a logo is uploaded.
  if (!row?.logo_prefs) return parseLogoPrefs({ ...FACTORY_LOGO });
  try { return parseLogoPrefs(JSON.parse(row.logo_prefs)); } catch { return parseLogoPrefs({ ...FACTORY_LOGO }); }
}

/** «Сбросить настройки»: the logo goes back to its standard place, size and transparency; the picture, its look and the switch stay. */
export async function resetLogoPlace(env: Env, userId: number): Promise<LogoPrefs> {
  const row = await env.DB.prepare(`SELECT logo_prefs FROM users WHERE id = ?`).bind(userId).first<{ logo_prefs: string | null }>();
  if (!row?.logo_prefs) return getLogoPrefs(env, userId);
  return saveLogoPrefs(env, userId, { ...(await getLogoPrefs(env, userId)), ...FACTORY_LOGO });
}

/** Throws BrandbookError on values out of range. */
export async function saveLogoPrefs(env: Env, userId: number, raw: unknown): Promise<LogoPrefs> {
  const prefs = parseLogoPrefs(raw, true);
  await env.DB.prepare(`UPDATE users SET logo_prefs = ? WHERE id = ?`).bind(JSON.stringify(prefs), userId).run();
  return prefs;
}

/** What «Настройки → Логотип» shows: the settings, whether a logo is uploaded, and a short-lived link to see it. */
export async function logoInfo(env: Env, userId: number): Promise<LogoPrefs & { has: boolean; hasSrc: boolean; url: string | null }> {
  const prefs = await getLogoPrefs(env, userId);
  const [logo, src] = await Promise.all([env.BUCKET.head(keys.logo(userId)), env.BUCKET.head(keys.logoSrc(userId))]);
  const has = Boolean(logo);
  return { ...prefs, has, hasSrc: has && Boolean(src), url: has ? await presign(env, keys.logo(userId), "GET", 3600) : null };
}

const SRC_MAX = 6 * 1024 * 1024;
/**
 * The logo as it was uploaded, for the Mini App to draw the look from (a data URL: a canvas cannot read a picture
 * from another address). Logos uploaded before looks existed have no original yet: then it is the logo itself.
 */
export async function logoSource(env: Env, userId: number): Promise<{ dataUrl: string } | null> {
  const obj = (await env.BUCKET.get(keys.logoSrc(userId))) ?? (await env.BUCKET.get(keys.logo(userId)));
  if (!obj || obj.size > SRC_MAX) return null;
  const bytes = new Uint8Array(await obj.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { dataUrl: `data:image/png;base64,${btoa(bin)}` };
}

/**
 * Where the Mini App uploads a logo. "src": the original; "styled": the picture drawn from it; anything else
 * is a plain new logo (an older Mini App), so the original kept from the previous logo goes away.
 */
export async function logoUpload(env: Env, userId: number, kind: unknown): Promise<string> {
  if (kind === "src") return presign(env, keys.logoSrc(userId), "PUT", 600);
  if (kind !== "styled") await env.BUCKET.delete(keys.logoSrc(userId));
  return presign(env, keys.logo(userId), "PUT", 600);
}

export async function deleteLogo(env: Env, userId: number): Promise<LogoPrefs> {
  await env.BUCKET.delete(keys.logo(userId));
  await env.BUCKET.delete(keys.logoSrc(userId));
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
