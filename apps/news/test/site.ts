/** Вместо сайта Mi (вход Kanal воркера lichnyi-brend): владелец 77, канал подключается, сообщения складываются в `calls`. */
export type Call = { action: string; [k: string]: any };
export function fakeSite({ owner = 77 } = {}) {
  let channel: object | null = null, custom: ((c: Call) => object | Error | null) | null = null;
  const calls: Call[] = [];
  const answer = (c: Call): object => {
    // Подпись Telegram проверяет сайт; здесь вместо неё просто номер человека.
    if (c.action === "who") return { person: Number(c.initData) || 0, owner, channel };
    if (!owner) return { ok: false, error: "owner", refused: true };
    if (c.action === "connect") return { channel: (channel = { id: -1001, title: "Канал", handle: c.ref }) };
    if (c.action === "publish" && !channel) return { ok: false, error: "channel", refused: true };
    return { message: 42 };
  };
  const SITE = { fetch: async (_url: string, init: RequestInit) => {
    const c = JSON.parse(String(init.body)) as Call;
    if (c.action !== "who") calls.push(c);
    const r = custom?.(c);
    if (r instanceof Error) throw r;
    return Response.json({ ok: true, ...(r ?? answer(c)) });
  } };
  return { SITE, calls, on: (f: typeof custom) => { custom = f; } };
}
