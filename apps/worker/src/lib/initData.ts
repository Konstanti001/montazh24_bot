import { hmacSha256, safeEqual, toHex } from "./crypto.ts";

export interface TgUser {
  id: number;
  first_name?: string;
  username?: string;
  language_code?: string;
}

/**
 * Validate Telegram Mini App initData.
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */
export async function validateInitData(initData: string, botToken: string, maxAgeSec = 24 * 3600, now = Date.now()): Promise<TgUser | null> {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;
  params.delete("hash");
  const dataCheck = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
  const secret = await hmacSha256("WebAppData", botToken);
  const expected = toHex(await hmacSha256(secret, dataCheck));
  if (!safeEqual(expected, hash)) return null;
  const authDate = Number(params.get("auth_date") ?? 0);
  if (!authDate || now / 1000 - authDate > maxAgeSec) return null;
  try {
    const user = JSON.parse(params.get("user") ?? "null") as TgUser | null;
    return user && typeof user.id === "number" ? user : null;
  } catch {
    return null;
  }
}
