/** Пост: как он собирается из частей, как выглядит в Telegram и что в нём проверяется без нейросети. */

export type Rubric = "news" | "idea" | "story";
export const RUBRICS: Record<Rubric, string> = { news: "Что вышло", idea: "Что можно собрать", story: "Как это собрано" };

/** Из чего нейросеть собирает пост. `cover` это короткий заголовок на картинке. */
export interface PostParts { title: string; cover: string; what: string; gain: string; consider: string; task: string; opinion: string }
/** То, что Mi видит и правит. `body` без мнения: у текста и у мнения свои кнопки, и правка одного не трогает другое. */
export interface PostWords { title: string; body: string; opinion?: string | null; cover?: string | null; tags?: string | null }
export interface PostText extends PostWords { sourceLabel?: string | null; sourceUrl?: string | null }

/** Начала абзацев, которые в канале становятся подзаголовками. В поле правки это обычный текст, без значков. */
export const LEADS = { gain: "Что это вам даёт.", consider: "Что учесть.", task: "Задание для ИИ:" } as const;
const LEAD_LIST: string[] = Object.values(LEADS);

export const CHANNEL = "@VibeCoding_24";
/** Имя автора под мнением и строка внизу каждого поста. Без призыва заказать: просто где задать свой вопрос. */
export const AUTHOR = "Абу Шаддад";
export const BRIDGE = "Есть похожая задача? Расскажите о ней ассистенту: @iiAssistent24_bot";
/** Наши теги: по ним посты ищутся внутри канала. Третий, по сервису, берётся из `SOURCES`. */
const RUBRIC_TAGS: Record<Rubric, string> = { news: "#чтовышло", idea: "#чтоможнособрать", story: "#какэтособрано" };
export const postTags = (rubric: Rubric, service?: string) => ["#вайбкодинг", RUBRIC_TAGS[rubric], ...(service ? [`#${service}`] : [])].join(" ");
/** Теги, которые вернула нейросеть по просьбе Mi: только слова, не больше пяти. */
export const cleanTags = (raw: string) => [...new Set(raw.match(/#[\p{L}\p{N}_]{2,30}/gu) ?? [])].slice(0, 5).join(" ");

export const TITLE_MAX = 120;
export const BODY_MAX = 3000;
export const OPINION_MAX = 1200;
/** Дольше на телефоне не дочитывают; нейросеть просим уложиться, Mi может написать длиннее. */
export const BODY_GOAL = 800, OPINION_GOAL = 450;
/** Заголовок на картинке: длиннее не остаётся крупным. */
export const COVER_MAX = 48;

const clean = (s: string) => s.replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
/** «Экспертное мнение. По-моему…» → «По-моему…»: подзаголовок ставит программа. */
export const cleanOpinion = (s: string) => clean(s).replace(/^(?:экспертное|мо[её]) мнение\s*[.:]\s*/i, "");

export function composeBody(p: Pick<PostParts, "what" | "gain" | "consider" | "task">): string {
  // Нейросеть иногда сама ставит кавычки и точку: «…». → …
  const raw = clean(p.task), task = (/^[«"]/.test(raw) ? raw.replace(/^[«"]/, "").replace(/[»"]\.?$/, "") : raw).replace(/([^.])\.$/, "$1");
  return [
    clean(p.what),
    p.gain.trim() && `${LEADS.gain} ${clean(p.gain)}`,
    p.consider.trim() && `${LEADS.consider} ${clean(p.consider)}`,
    task && `${LEADS.task} «${task}»`,
  ].filter(Boolean).join("\n\n");
}

const MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
export function ruDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const paragraphs = (body: string) => clean(body).split(/\n{2,}/).filter(Boolean).map((para) => {
  const lead = LEAD_LIST.find((l) => para.startsWith(l));
  return lead ? { lead, text: para.slice(lead.length).trim() } : { lead: null, text: para };
});
const sourceLink = (p: PostText) => (p.sourceUrl && /^https:\/\//.test(p.sourceUrl) ? `<a href="${escapeHtml(p.sourceUrl)}">${escapeHtml(p.sourceLabel || "Источник")}</a>` : "");
const lastLine = (p: PostText) => [CHANNEL, p.tags].filter(Boolean).join(" · ");

/**
 * Пост в новом виде сообщений Telegram (Bot API 10.1, https://core.telegram.org/bots/api#rich-html-style; Mi 2026-12-24:
 * «пост должен быть оформлен в стиле новых сообщений»): картинка, крупный заголовок, подзаголовки, мнение цитатой с
 * подписью. Эту же разметку показывает страница «Посты».
 */
export function renderRich(p: PostText, photo?: string): string {
  const lines = (s: string) => escapeHtml(s).replace(/\n/g, "<br>");
  const block = (s: string) => {
    const items = s.split("\n").map((l) => /^\s*[-–—•]\s+(.+)$/.exec(l)?.[1]);
    return items.length > 1 && items.every(Boolean) ? `<ul>${items.map((i) => `<li>${escapeHtml(i!)}</li>`).join("")}</ul>` : `<p>${lines(s)}</p>`;
  };
  const src = sourceLink(p), opinion = clean(p.opinion ?? "");
  return [
    photo ? `<img src="${escapeHtml(photo)}"/>` : "",
    `<h2>${escapeHtml(clean(p.title))}</h2>`,
    ...paragraphs(p.body).map(({ lead, text }) => (lead ? `<h3>${escapeHtml(lead.slice(0, -1))}</h3>` : "") + (lead === LEADS.task ? `<p><code>${escapeHtml(text.replace(/^«([\s\S]*)»$/, "$1"))}</code></p>` : text && block(text))),
    opinion && `<h3>Экспертное мнение</h3><blockquote>${lines(opinion.replace(/\n+/g, "\n"))}<cite>${AUTHOR}</cite></blockquote>`,
    `<p>${escapeHtml(BRIDGE)}</p>`,
    src && `<p>${src}</p>`,
    `<footer>${escapeHtml(lastLine(p))}</footer>`,
  ].join("");
}

/** То же обычным сообщением (parse_mode HTML): уходит, если Telegram новый вид не принял. */
export function renderHtml(p: PostText): string {
  const opinion = clean(p.opinion ?? "");
  return [
    `<b>${escapeHtml(clean(p.title))}</b>`,
    ...paragraphs(p.body).map(({ lead, text }) => (lead ? `<b>${escapeHtml(lead)}</b> ${escapeHtml(text)}` : escapeHtml(text))),
    opinion && `<b>Экспертное мнение.</b> ${escapeHtml(opinion)}`,
    escapeHtml(BRIDGE),
    sourceLink(p),
    escapeHtml(lastLine(p)),
  ].filter(Boolean).join("\n\n");
}

/** Короткий заголовок на картинку. Длинный, хвастливый или с чужим числом не берём: на картинке будет заголовок поста. */
export function safeCover(cover: string, post: { title: string; body: string }): string | null {
  const s = clean(cover).replace(/\.$/, ""), known = new Set(numbers(`${post.title}\n${post.body}`));
  return s && s.length <= COVER_MAX && !s.includes("\n") && !HYPE.test(s) && numbers(s).every((n) => known.has(n)) ? s : null;
}

// ---------- проверка без нейросети ----------

/** «2 500», «2,500», «2 500», «5,6», «5.6» → одинаковая запись, чтобы сравнить пост с источником. */
export function numbers(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\d+(?:[ \u00a0\u202f]\d{3})+(?!\d)|\d+(?:[.,]\d+)*/g)) {
    let n = m[0].replace(/[ \u00a0\u202f]/g, "");
    if (/^\d{1,3}(,\d{3})+$/.test(n)) n = n.replace(/,/g, "");
    out.push(n.replace(/,/g, "."));
  }
  return out;
}

/** Числа поста, которых нет ни в источнике, ни в дате новости. */
export function strangeNumbers(post: string, source: string, publishedAt: number): string[] {
  const d = new Date(publishedAt);
  const known = new Set([...numbers(source), String(d.getUTCDate()), String(d.getUTCFullYear())]);
  return [...new Set(numbers(post))].filter((n) => !known.has(n));
}

/**
 * Чего в постах от имени Mi быть не может: выдуманного опыта, похвалы и призывов заказать (Mi: «без всякого
 * нахваливания»). Мнение бывает только в своём блоке: его предлагает нейросеть, а решает Mi, когда нажимает
 * «Опубликовать». В рубрике «Как это собрано» опыт настоящий.
 */
const EXPERIENCE = /(?:^|[^а-яё])(?:я|мы)\s+(?:уже\s+|сам[а]?\s+|давно\s+|сразу\s+)*(?:попробовал|проверил|протестировал|собрал|сделал|использ|пользу|пользов|люблю)|мне\s+(?:очень\s+)?(?:нрав|понрав)|по\s+моему\s+опыту|мо[ийеё][а-яё]*\s+(?:клиент|проект|опыт)|наш[а-яё]*\s+клиент/i;
const VIEW = /(?:^|[^а-яё])(?:я|мы)\s+(?:считаю|думаю|рекоменд|совет|уверен)|мне\s+(?:очень\s+)?кажется|на\s+мой\s+взгляд|по-моему/i;
const HYPE = /революци|прорыв|невероятн|потрясающ|уникальн|шедевр|лучш(?:ий|ая|ее)\s+в\s+мире|!|🔥|🚀/i;
const SELL = /заказать\s+у\s+(?:меня|нас)|пишите\s+(?:мне|в\s+личк|в\s+директ)|оставьте\s+заявку|скидк|обращайтесь|под\s+ключ/i;

/** Опыт от первого лица: в мнение он попадает только со слов Mi. */
export const claimsExperience = (s: string) => EXPERIENCE.test(s);

export function textProblems(p: PostWords, rubric: Rubric): string[] {
  const text = `${p.title}\n${p.body}`, opinion = p.opinion ?? "";
  const out: string[] = [];
  const hit = (where: string, re: RegExp, why: string) => { const m = where.match(re); if (m) out.push(`${why}: «${m[0].trim()}»`); };
  if (rubric !== "story") {
    hit(`${text}\n${opinion}`, EXPERIENCE, "Выдуманный опыт от имени автора");
    hit(text, VIEW, "Мнение автора вне блока мнения");
    if (p.body.length > BODY_GOAL) out.push(`Текст длиннее ${BODY_GOAL} знаков (сейчас ${p.body.length})`);
  }
  hit(`${text}\n${opinion}`, HYPE, "Похвала или восклицание");
  hit(`${text}\n${opinion}`, SELL, "Призыв заказать услугу");
  if (p.title.length > TITLE_MAX) out.push(`Заголовок длиннее ${TITLE_MAX} знаков`);
  if (opinion.length > OPINION_GOAL) out.push(`Мнение длиннее ${OPINION_GOAL} знаков (сейчас ${opinion.length})`);
  return out;
}
