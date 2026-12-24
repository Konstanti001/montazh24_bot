/** Пост: как он собирается из частей, как выглядит в Telegram и что в нём проверяется без нейросети. */

export type Rubric = "news" | "idea" | "story";
export const RUBRICS: Record<Rubric, string> = { news: "Что вышло", idea: "Что можно собрать", story: "Как это собрано" };

export interface PostParts { title: string; what: string; can: string; consider: string; task: string }
export interface PostText { title: string; body: string; sourceLabel?: string | null; sourceUrl?: string | null }

/** Начала абзацев, которые в канале идут жирным. В поле правки это обычный текст, без звёздочек и значков. */
export const LEADS = { can: "Что с этим можно сделать.", consider: "Что учесть.", task: "Задание для ИИ:" } as const;
/** «Что попробовать.» пишет только человек, нейросеть держится трёх начал выше. */
const LEAD_LIST = [...Object.values(LEADS), "Что попробовать."];

export const TITLE_MAX = 120;
export const BODY_MAX = 3000;
/** Дольше на телефоне не дочитывают; нейросеть просим уложиться, Mi может написать длиннее. */
export const BODY_GOAL = 900;

const clean = (s: string) => s.replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();

export function composeBody(p: Omit<PostParts, "title">): string {
  // Нейросеть иногда сама ставит кавычки и точку: «…». → …
  const raw = clean(p.task), task = (/^[«"]/.test(raw) ? raw.replace(/^[«"]/, "").replace(/[»"]\.?$/, "") : raw).replace(/([^.])\.$/, "$1");
  return [
    clean(p.what),
    p.can.trim() && `${LEADS.can} ${clean(p.can)}`,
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

/** Текст для Telegram (parse_mode HTML): заголовок и начала абзацев жирные, внизу ссылка на источник. */
export function renderHtml(p: PostText): string {
  const paras = clean(p.body).split(/\n{2,}/).filter(Boolean).map((para) => {
    const lead = LEAD_LIST.find((l) => para.startsWith(l));
    return lead ? `<b>${escapeHtml(lead)}</b>${escapeHtml(para.slice(lead.length))}` : escapeHtml(para);
  });
  const src = p.sourceUrl && /^https:\/\//.test(p.sourceUrl) ? [`<a href="${escapeHtml(p.sourceUrl)}">${escapeHtml(p.sourceLabel || "Источник")}</a>`] : [];
  return [`<b>${escapeHtml(clean(p.title))}</b>`, ...paras, ...src].join("\n\n");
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
 * Чего в постах от имени Mi быть не может: выдуманного опыта и мнения, похвалы и призывов заказать (Mi: «без всякого
 * нахваливания»; с 2027 года за рекламу в Telegram в России штрафуют). В рубрике «Как это собрано» опыт настоящий.
 */
const EXPERIENCE = /(?:^|[^а-яё])(?:я|мы)\s+(?:уже\s+|сам[а]?\s+|давно\s+|сразу\s+)*(?:попробовал|проверил|протестировал|собрал|сделал|использ|пользу|пользов|люблю|считаю|думаю|рекоменд|совет|уверен)|мне\s+(?:очень\s+)?(?:нрав|понрав|кажется)|на\s+мой\s+взгляд|по\s+моему\s+опыту|мо[ийеё][а-яё]*\s+(?:клиент|проект|опыт)|наш[а-яё]*\s+клиент/i;
const HYPE = /революци|прорыв|невероятн|потрясающ|уникальн|шедевр|лучш(?:ий|ая|ее)\s+в\s+мире|!|🔥|🚀/i;
const SELL = /заказать\s+у\s+(?:меня|нас)|пишите\s+(?:мне|в\s+личк|в\s+директ)|оставьте\s+заявку|скидк|обращайтесь|под\s+ключ/i;

export function textProblems(p: { title: string; body: string }, rubric: Rubric): string[] {
  const all = `${p.title}\n${p.body}`;
  const out: string[] = [];
  const hit = (re: RegExp, why: string) => { const m = all.match(re); if (m) out.push(`${why}: «${m[0].trim()}»`); };
  if (rubric !== "story") hit(EXPERIENCE, "Выдуманный опыт или мнение от имени автора");
  hit(HYPE, "Похвала или восклицание");
  hit(SELL, "Призыв заказать услугу");
  if (p.title.length > TITLE_MAX) out.push(`Заголовок длиннее ${TITLE_MAX} знаков`);
  if (rubric !== "story" && p.body.length > BODY_GOAL) out.push(`Текст длиннее ${BODY_GOAL} знаков (сейчас ${p.body.length})`);
  return out;
}
