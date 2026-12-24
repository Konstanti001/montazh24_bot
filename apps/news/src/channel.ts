import type { Env } from "./env.ts";

/** Понятная Mi ошибка: её текст показываем на странице как есть. */
export class UserError extends Error {}

/** Сайт не выполнил просьбу. `refused`: точно ничего не ушло; иначе связь оборвалась, и сообщение могло дойти. */
export class SiteError extends Error {
  code: string;
  refused: boolean;
  constructor(code: string, text: string, refused: boolean) {
    super(text || code);
    this.code = code;
    this.refused = refused;
  }
}

export interface Channel { id: number; title: string; handle: string | null }
/** Кто владелец бота, кто открыл страницу (0, если подпись Telegram не сошлась) и какой канал подключён. */
export interface Who { owner: number; person: number; channel: Channel | null }
/** `rich` это новый вид сообщений Telegram; не принял его, и сайт сам шлёт `photo` с `html` в подписи или просто `html`. */
interface Look { html: string; rich?: string; photo?: string }
/** `look`: каким видом сообщение ушло, `why`: почему не лучшим. */
interface Sent { message: number; look?: "rich" | "photo" | "text"; why?: string }
interface Actions {
  who: [{ initData?: string }, Who];
  connect: [{ ref: string }, { channel: Channel }];
  /** Сообщение Mi: пост с кнопками, вопрос с полем ответа (`ask` это подсказка в нём) или просто слова. */
  message: [Look & { buttons?: Button[][]; ask?: string }, Sent];
  /** Другие кнопки под прежним сообщением. */
  edit: [{ message: number; buttons: Button[][] }, object];
  publish: [Look, Sent];
  menu: [{ button: { text: string; url: string } }, object];
}
/** `data` это действие с постом, `url` ссылка, `page` страница внутри Telegram. */
export interface Button { text: string; data?: string; url?: string; page?: string; style?: "primary" }
export type Site = <A extends keyof Actions>(action: A, body: Actions[A][0]) => Promise<Actions[A][1]>;

/** Бот сайта. Адрес условный: запрос идёт внутри Cloudflare и в интернет не выходит. */
export const site = (env: Env): Site => async (action, body) => {
  let r: { ok?: boolean; error?: string; text?: string; refused?: boolean };
  try {
    r = await (await env.SITE.fetch("https://kanal/", { method: "POST", body: JSON.stringify({ ...body, action }) })).json();
  } catch (e) {
    throw new SiteError("link", String((e as Error).message ?? e).slice(0, 200), false);
  }
  if (!r.ok) throw new SiteError(r.error ?? "link", r.text ?? "", r.refused === true);
  return r as never;
};

/** «https://t.me/name», «t.me/name», «@name», «name», «-100123» → то, что понимает Bot API. */
export function channelRef(raw: string): string | null {
  const s = raw.trim().replace(/^(?:https?:\/\/)?(?:www\.)?(?:t|telegram)\.me\//i, "").replace(/[/?#].*$/, "").replace(/^@/, "");
  if (/^-100\d{5,15}$/.test(s)) return s;
  return /^[a-z][a-z0-9_]{3,31}$/i.test(s) ? `@${s}` : null;
}

const HOW = "Откройте канал → «Управление» → «Администраторы» → добавьте этого бота с правом публиковать сообщения.";
const WHY: Record<string, string> = {
  not_found: `Канал не нашёлся. Проверьте адрес. Если канал закрытый, сначала добавьте в него бота. ${HOW}`,
  not_channel: "Это не канал. Нужен адрес Telegram-канала.",
  bot_rights: `Бот ещё не может писать в этот канал. ${HOW}`,
  not_yours: "Подключить можно только свой канал: вас нет среди его администраторов.",
};

/** Подключить канал. Проверяет и запоминает его сайт: администраторы в нём и бот, и Mi, в чужой канал посты не уйдут. */
export async function connectChannel(s: Site, raw: string): Promise<Channel> {
  const ref = channelRef(raw);
  if (!ref) throw new UserError("Напишите адрес канала, например @abushaddad");
  try {
    return (await s("connect", { ref })).channel;
  } catch (e) {
    if (e instanceof SiteError) throw new UserError(WHY[e.code] ?? "Telegram не ответил. Попробуйте ещё раз.");
    throw e;
  }
}

export const messageUrl = (ch: Channel, id: number) =>
  ch.handle ? `https://t.me/${ch.handle.slice(1)}/${id}` : `https://t.me/c/${String(ch.id).replace(/^-100/, "")}/${id}`;
