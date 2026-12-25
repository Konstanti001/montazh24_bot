/**
 * «Шаблон описания» под роликом в соцсетях (Mi 2026-12-24): обычный текст со вставками в фигурных скобках. Строку, для
 * которой у ролика нет данных (нет тафсира, нет страницы источников), бот пропускает целиком. Порядок исходного шаблона
 * одобрил Mi: сначала сура и мысль ролика, потом источники, чтец и тафсиры, и только в конце короткий блок о себе.
 * Тафсир темы (Mi 2026-12-25, `topic-tafsir.ts`) встаёт сразу после мысли ролика; пока он есть у роликов «Коран по темам».
 * Значения вставок считает `quranPost` (`publish-caption.ts`), правится шаблон в «Публикациях».
 */
import { DALIL_BOT, POST_TITLE_MAX } from "@montazher/shared";
import type { Env } from "../env.ts";
import { isOwner } from "./db.ts";
import { PublishError } from "./publish-types.ts";

export interface PostTemplate { text: string; /** The person's own link for {сайт}; null: the bot. */ site: string | null }

/** The insertions, in the order the panel offers them. */
export const TEMPLATE_FIELDS = [
  { id: "сура", name: "Сура и аяты" },
  { id: "тема", name: "Тема" },
  { id: "мысль", name: "О чём ролик" },
  { id: "тафсир", name: "Тафсир" },
  { id: "источники", name: "Источники" },
  { id: "чтец", name: "Чтец" },
  { id: "книги", name: "Книги тафсира" },
  { id: "сайт", name: "Моя ссылка" },
  { id: "бот", name: "Ссылка на бота" },
  { id: "хэштеги", name: "Хэштеги" },
] as const;
/**
 * The name of the thread the reel was made in (Mi 2026-12-24: «я создаю тред, который называется „Коран по темам“… поменяю
 * название, просто напишу „Коран“, значит автоподстановка будет „Коран“»). Empty for a reel of no such thread.
 */
const THREAD_FIELD = { id: "название треда", name: "Название треда" } as const;
/**
 * The insertions of a title (Mi 2026-12-24: «чтобы подстановки были, чтобы можно было выбрать»): every one stands by itself
 * («Сура 78», «Ан-Наба», «аяты 1–5»), so any of them can be left out. The page keeps the same order (`posttitle.js`).
 */
export const TITLE_FIELDS = [
  THREAD_FIELD,
  { id: "тема", name: "Тема" },
  { id: "номер суры", name: "Номер суры" },
  { id: "название суры", name: "Название суры" },
  { id: "аяты", name: "Аяты" },
  { id: "чтец", name: "Чтец" },
] as const;
/** The insertions of a description a thread has of its own: those of the common template and the thread's name. */
export const THREAD_TEXT_FIELDS = [THREAD_FIELD, ...TEMPLATE_FIELDS] as const;
export type PostField = (typeof TEMPLATE_FIELDS)[number]["id"] | (typeof TITLE_FIELDS)[number]["id"];
export type PostValues = Record<PostField, string>;
export const TEMPLATE_MAX = 900, SITE_MAX = 200;
/** YouTube takes 100 letters of a title; the other platforms are given the same one. */
export const TITLE_MAX = 100;
/** The title of every reel of a «Коран по темам» thread until the owner writes another one (Mi 2026-12-24: «везде в ролике должно быть название „Коран по темам“»): it begins with the name of the thread. */
export const TOPICS_TITLE = "{название треда}: {тема} · {номер суры} {название суры}, {аяты}";

const HEAD = "{сура}\n{мысль}\n\n{тафсир}\n\nИсточники и тафсир этого ролика: {источники}\n\nЧтец: {чтец}\n{книги}";
/** Anyone's channel: nothing about the owner of the bot. */
export const PLAIN_TEMPLATE: PostTemplate = { text: `${HEAD}\n\nСделать свой ролик с аятами в нашем Telegram-боте: {бот}\n\n{хэштеги}`, site: null };
/**
 * The owner's channels end with one sentence from the owner's site and its address below, nothing else (Mi 2026-12-24:
 * «вот то, что на сайте стоит», instead of three longer blocks). The link is the page about this bot on that site; `from`
 * is set per platform by markLinks. A link typed in the panel is stored in publish_settings.site and wins over this one.
 */
export const OWNER_TEMPLATE: PostTemplate = {
  text: `${HEAD}\n\nС помощью ИИ превращаю ваши идеи в рабочие программы и упрощаю ручную работу\n{сайт}\n\n{хэштеги}`,
  site: "https://lichnyi-brend.myrsaljat.workers.dev/primery/ii-montazher?from=yt",
};
export const defaultTemplate = (env: Pick<Env, "OWNER_ID">, uid: number): PostTemplate => (isOwner(env, uid) ? OWNER_TEMPLATE : PLAIN_TEMPLATE);

const FIELD = /\{([^{}\n]*)\}/g;
const KNOWN: readonly PostField[] = [...TEMPLATE_FIELDS, ...TITLE_FIELDS].map((f) => f.id);
const fieldId = (s: string): PostField | null => {
  const t = s.trim().toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ");
  return KNOWN.find((id) => id === t) ?? null;
};
/** A text no longer than `max`, cut between words. */
export const cut = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1).replace(/\s+\S*$/, "").replace(/[\s,.;:—–-]+$/, "")}…`);
/** The text with the insertions filled in; a line with an empty one is left out, and no more than one blank line stays. */
export function fillTemplate(text: string, values: PostValues): string {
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

/** What parts of a title stand between: «: », « · », «, », « — »; two of them in a row lose a space, so it is put back. */
const TITLE_SEP = /(\s*[·•|;]\s*|:\s+|,\s*|\s+[-–—]\s+)/;
const spaced = (sep: string) => sep.trim().replace(/[·•|–—-]/, " $&") + " ";
/**
 * The title with the insertions filled in. A part between two separators whose insertions are all empty is left out with
 * its separator, as a line of a description is («…, {аяты}» of a whole surah). Too long a title gets a shorter theme.
 * The page counts the same while the owner types (`fillTitle` in posttitle.js; `tests/post-title.test.mjs` compares them).
 */
export function fillTitle(text: string, values: Partial<PostValues>, max = TITLE_MAX): string {
  const make = (v: Partial<PostValues>): string => {
    const parts = text.split(TITLE_SEP);
    let out = "";
    for (let i = 0; i < parts.length; i += 2) {
      let has = 0, full = 0;
      const part = parts[i]!.replace(FIELD, (m, name: string) => {
        const id = fieldId(name);
        if (!id) return m;
        has++;
        if (v[id]) full++;
        return v[id] ?? "";
      }).replace(/\(\s*\)|«\s*»|"\s*"/g, "").replace(/\s+/g, " ").trim();
      if (part && (full || !has)) out += (out ? spaced(parts[i - 1]!) : "") + part;
    }
    // A bracket whose pair went away with an empty part.
    const n = (c: string) => out.split(c).length;
    return `${out}${")".repeat(Math.max(0, n("(") - n(")")))}${"»".repeat(Math.max(0, n("«") - n("»")))}`;
  };
  const whole = make(values), theme = values["тема"] ?? "", room = max - (whole.length - theme.length);
  if (whole.length <= max) return whole;
  return cut(theme && room >= 12 ? make({ ...values, "тема": cut(theme, room) }) : whole, max);
}

/** Insertions that are not on the list are named: a slip of the finger would go out as it is. */
function checkFields(text: string, list: readonly { id: PostField }[], known: readonly PostField[] = list.map((f) => f.id)): void {
  for (const m of text.matchAll(FIELD)) {
    const id = fieldId(m[1]!);
    if (!id || !known.includes(id)) throw new PublishError(`Такой вставки нет: ${m[0]}. Есть ${list.map((f) => `{${f.id}}`).join(", ")}.`);
  }
}
/** The person's template as it may be kept: null for an empty one (the original comes back); a wrong insertion is named. */
export function cleanTemplate(raw: string): string | null {
  const text = raw.replace(/\r/g, "").replace(/[<>]/g, "").trim();
  if (text.length > TEMPLATE_MAX) throw new PublishError(`Шаблон длиннее ${TEMPLATE_MAX} знаков: описание не поместится в Telegram и Pinterest.`);
  checkFields(text, TEMPLATE_FIELDS, KNOWN);
  return text || null;
}
/** The title of a thread's reels as it may be kept: one line, null for an empty one (the original comes back). */
export function cleanTitle(raw: string): string | null {
  const text = raw.replace(/[<>]/g, "").replace(/\s+/g, " ").trim();
  if (text.length > POST_TITLE_MAX) throw new PublishError("Название слишком длинное: YouTube берёт 100 знаков.");
  checkFields(text, TITLE_FIELDS);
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
