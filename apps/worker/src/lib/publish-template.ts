/**
 * «Шаблон описания» под роликом в соцсетях (Mi 2026-12-24): обычный текст со вставками в фигурных скобках. Строку, для
 * которой у ролика нет данных (нет тафсира, нет страницы источников), бот пропускает целиком. Порядок исходного шаблона
 * одобрил Mi: сначала сура и мысль ролика, потом источники, чтец и тафсиры, и только в конце короткий блок о себе.
 * Значения вставок считает `quranPost` (`publish-caption.ts`), правится шаблон в «Публикациях».
 */
import { DALIL_BOT } from "@montazher/shared";
import type { Env } from "../env.ts";
import { isOwner } from "./db.ts";
import { PublishError } from "./publish-types.ts";

export interface PostTemplate { text: string; /** The person's own link for {сайт}; null: the bot. */ site: string | null }

/** The insertions, in the order the panel offers them. */
export const TEMPLATE_FIELDS = [
  { id: "сура", name: "Сура и аяты" },
  { id: "мысль", name: "О чём ролик" },
  { id: "источники", name: "Источники" },
  { id: "чтец", name: "Чтец" },
  { id: "тафсир", name: "Тафсиры" },
  { id: "сайт", name: "Моя ссылка" },
  { id: "бот", name: "Ссылка на бота" },
  { id: "хэштеги", name: "Хэштеги" },
] as const;
export type TemplateField = (typeof TEMPLATE_FIELDS)[number]["id"];
export const TEMPLATE_MAX = 900, SITE_MAX = 200;

const HEAD = "{сура}\n{мысль}\n\nИсточники и тафсир этого ролика: {источники}\n\nЧтец: {чтец}\n{тафсир}";
/** Anyone's channel: nothing about the owner of the bot. */
export const PLAIN_TEMPLATE: PostTemplate = { text: `${HEAD}\n\nСделать свой ролик с аятами в нашем Telegram-боте: {бот}\n\n{хэштеги}`, site: null };
/**
 * The owner's channels: the block about himself (Mi 2026-12-24: «сделать личный бренд лучше», the name is «Абу Шаддад»,
 * «я делаю не только автоматизации, нужно написать»). The link is the page about this bot on the owner's site; `from` is set
 * per platform by markLinks. A link typed in the panel is stored in publish_settings.site and wins over this one.
 */
export const OWNER_TEMPLATE: PostTemplate = {
  text: `${HEAD}\n\nЯ Абу Шаддад, делаю ботов, приложения и автоматизации с помощью ИИ.\nЭтот канал ведёт мой бот: сам монтирует и публикует ролики.\nНужен бот или приложение для своего дела? {сайт}\n\n{хэштеги}`,
  site: "https://lichnyi-brend.myrsaljat.workers.dev/primery/ii-montazher?from=yt",
};
export const defaultTemplate = (env: Pick<Env, "OWNER_ID">, uid: number): PostTemplate => (isOwner(env, uid) ? OWNER_TEMPLATE : PLAIN_TEMPLATE);

const FIELD = /\{([^{}\n]*)\}/g;
const fieldId = (s: string): TemplateField | null => {
  const t = s.trim().toLowerCase().replace(/ё/g, "е");
  return TEMPLATE_FIELDS.find((f) => f.id === t)?.id ?? null;
};
/** The text with the insertions filled in; a line with an empty one is left out, and no more than one blank line stays. */
export function fillTemplate(text: string, values: Record<TemplateField, string>): string {
  return text.split("\n").flatMap((line) => {
    let empty = false;
    const out = line.replace(FIELD, (m, name: string) => {
      const id = fieldId(name);
      if (!id) return m;
      if (!values[id]) empty = true;
      return values[id];
    });
    return empty ? [] : [out.trimEnd()];
  }).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** The person's template as it may be kept: null for an empty one (the original comes back); a wrong insertion is named. */
export function cleanTemplate(raw: string): string | null {
  const text = raw.replace(/\r/g, "").replace(/[<>]/g, "").trim();
  if (text.length > TEMPLATE_MAX) throw new PublishError(`Шаблон длиннее ${TEMPLATE_MAX} знаков: описание не поместится в Telegram и Pinterest.`);
  for (const m of text.matchAll(FIELD)) {
    if (!fieldId(m[1]!)) throw new PublishError(`Такой вставки нет: ${m[0]}. Есть ${TEMPLATE_FIELDS.map((f) => `{${f.id}}`).join(", ")}.`);
  }
  return text || null;
}
/** «@name», «t.me/name», «site.ru/page» → a whole https address; null for an empty one. */
export function cleanSite(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  const at = /^@([a-z]\w{3,31})$/i.exec(s);
  if (at) return `https://t.me/${at[1]}`;
  const bad = new PublishError("Не похоже на ссылку. Впишите адрес сайта или @имя в Telegram.");
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { throw bad; }
  if (/\s/.test(s) || !/^https?:$/.test(u.protocol) || u.username || !/\.[a-z][a-z0-9-]+$/.test(u.hostname)) throw bad;
  u.protocol = "https:";
  const href = u.pathname === "/" && !u.search && !u.hash ? u.origin : u.href;
  if (href.length > SITE_MAX) throw new PublishError("Слишком длинный адрес.");
  return href;
}

/** What the reels of this person are described with (`tpl`), and the same for the panel (`shown`): the texts to edit and the insertions. */
export async function loadTemplate(env: Env, uid: number) {
  const row = await env.DB.prepare(`SELECT template, site FROM publish_settings WHERE user_id = ?`).bind(uid).first<{ template: string | null; site: string | null }>();
  const d = defaultTemplate(env, uid);
  const tpl: PostTemplate = { text: row?.template ?? d.text, site: row?.site ?? d.site };
  // `siteDefault`: what stands in the place of {сайт} while the field is empty.
  return { tpl, shown: { text: tpl.text, own: Boolean(row?.template), site: row?.site ?? "", siteDefault: (d.site ?? `https://t.me/${DALIL_BOT}`).replace("https://", ""), fields: TEMPLATE_FIELDS, max: TEMPLATE_MAX } };
}
export const templateOf = async (env: Env, uid: number): Promise<PostTemplate> => (await loadTemplate(env, uid)).tpl;
/** Keeps what was changed (`undefined`: not touched, null or "": back to the original). */
export async function saveTemplate(env: Env, uid: number, d: { text?: string | null; site?: string | null }): Promise<void> {
  const set: [string, string | null][] = [];
  if (d.text !== undefined) {
    const t = cleanTemplate(d.text ?? "");
    set.push(["template", t === defaultTemplate(env, uid).text ? null : t]);
  }
  if (d.site !== undefined) set.push(["site", cleanSite(d.site ?? "")]);
  for (const [col, v] of set) {
    await env.DB.prepare(`INSERT INTO publish_settings (user_id, ${col}, updated_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET ${col} = excluded.${col}, updated_at = excluded.updated_at`)
      .bind(uid, v, Date.now()).run();
  }
}

/** The reel the panel shows the template on. Ибн Касир к 2:255: «هذه آية الكرسي ولها شأن عظيم، قد صح الحديث… بأنها أفضل آية في كتاب الله». */
export const SAMPLE_REEL = {
  text_spec: JSON.stringify({ quran: {
    reciter: "ar.alafasy", ayahs: [{ key: "2:255", n: 262, ar: "", tr: "" }], dalil: "primer00", books: ["Ибн Касир", "ат-Табари"],
    tafsir: { slug: "ar-tafsir-ibn-kathir", text: "Это аят аль-Курси, и положение его велико: в достоверном хадисе от Посланника Аллаха ﷺ сказано, что это лучший аят в Книге Аллаха." },
  } }),
};
