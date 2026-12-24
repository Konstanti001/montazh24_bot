/**
 * Откуда берём новости: только официальные ленты самих сервисов. Чужие обзоры и Telegram-каналы не читаем: там ошибки,
 * слухи и чужие тексты, а условия Telegram запрещают собирать чужие посты для ИИ. Условия каждого источника проверены
 * 2026-12-24, см. `.claude/rules/news-channel.md`.
 */

export interface NewsItem {
  id: string;
  source: SourceKey;
  title: string;
  url: string;
  publishedAt: number;
  text: string;
  /** Ссылки из новости на тот же сайт: там обычно подробности (цены, ограничения). */
  links: string[];
}

interface Source {
  name: string;
  /** Тег в конце поста, без решётки: по нему читатель ищет всё об этом сервисе. */
  tag: string;
  feed: string;
  parse: (body: string, feed: string) => RawItem[];
  /** Новость дня у этих лент состоит из нескольких, каждая под своим заголовком. */
  split?: "h3";
  /** На этом сайте у страниц есть текстовая копия: тот же адрес с «.md». */
  md?: boolean;
}
type RawItem = { guid: string; title: string; url: string; publishedAt: number; html: string };

const DAY = 86_400_000;
/** Старше двух недель уже не новость. */
export const FRESH_DAYS = 14;
const TEXT_LIMIT = 12_000;

export const SOURCES = {
  lovable: { name: "Lovable", tag: "Lovable", feed: "https://docs.lovable.dev/changelog/rss.xml", parse: parseRss, split: "h3", md: true },
  replit: { name: "Replit", tag: "Replit", feed: "https://docs.replit.com/updates", parse: parseReplit, md: true },
  openai: { name: "OpenAI", tag: "ChatGPT", feed: "https://openai.com/products/release-notes/rss.xml", parse: parseRss },
  claude: { name: "Anthropic", tag: "Claude", feed: "https://claude.com/changelog/rss.xml", parse: parseRss },
  google: { name: "Google", tag: "Google", feed: "https://blog.google/innovation-and-ai/technology/ai/rss/", parse: parseRss },
  cursor: { name: "Cursor", tag: "Cursor", feed: "https://cursor.com/changelog/rss.xml", parse: parseRss },
  telegram: { name: "Telegram", tag: "Telegram", feed: "https://core.telegram.org/bots/api-changelog.md", parse: parseTelegram, md: true },
  n8n: { name: "n8n", tag: "n8n", feed: "https://blog.n8n.io/rss/", parse: parseRss },
} satisfies Record<string, Source>;
export type SourceKey = keyof typeof SOURCES;
const source = (key: SourceKey): Source => SOURCES[key];

// ---------- разбор лент ----------

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "—", ndash: "–", hellip: "…", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”" };
export function unescapeHtml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => {
    if (e[0] === "#") {
      const n = e[1]!.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
    }
    return ENTITIES[e.toLowerCase()] ?? all;
  });
}

/** HTML → текст: абзацы и пункты списка с новой строки, без стилей, скриптов и меню сайта. */
export function plain(html: string): string {
  return unescapeHtml(
    html
      .replace(/<(script|style|svg|nav|footer|header|form|noscript)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<li\b[^>]*>/gi, "\n- ")
      .replace(/<\/?(p|div|section|article|h[1-6]|ul|ol|table|tr|br|blockquote|figure)\b[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function tag(xml: string, name: string): string {
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`));
  if (!m) return "";
  const cdata = m[1]!.match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
  return cdata ? cdata[1]! : unescapeHtml(m[1]!).trim();
}

export function parseRss(xml: string): RawItem[] {
  const out: RawItem[] = [];
  for (const m of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/g)) {
    const it = m[1]!;
    const url = tag(it, "link");
    const publishedAt = Date.parse(tag(it, "pubDate"));
    if (!url || !Number.isFinite(publishedAt)) continue;
    out.push({ guid: tag(it, "guid") || url, title: plain(tag(it, "title")), url, publishedAt, html: tag(it, "content:encoded") || tag(it, "description") });
  }
  return out;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const mdToHtml = (md: string) => md
  .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
  .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>')
  .replace(/^#{1,6} +(.*)$/gm, "<h4>$1</h4>")
  .replace(/^[-*] +/gm, "<li>")
  .replace(/\*\*|`/g, "");

/** Изменения Bot API: «#### November 22, 2026», под датой «**Bot API 10.5**» и список. */
export function parseTelegram(md: string): RawItem[] {
  const out: RawItem[] = [];
  const parts = md.split(/^#### +/m).slice(1);
  for (const part of parts) {
    const date = part.match(/^([A-Z][a-z]+ \d{1,2}, \d{4})/)?.[1];
    if (!date) continue;
    const publishedAt = Date.parse(`${date} UTC`);
    if (!Number.isFinite(publishedAt)) continue;
    const title = part.match(/\*\*(Bot API [\d.]+)\*\*/)?.[1] ?? "Обновление Bot API";
    out.push({ guid: slug(date), title, url: `https://core.telegram.org/bots/api-changelog#${slug(date)}`, publishedAt, html: mdToHtml(part.slice(date.length)) });
  }
  return out;
}

/** Обновления Replit за неделю: «# December 18, 2026», под датой новости «### …». */
export function parseReplit(md: string, page: string): RawItem[] {
  const date = md.match(/^# +([A-Z][a-z]+ \d{1,2}, \d{4})\s*$/m)?.[1];
  const publishedAt = date ? Date.parse(`${date} UTC`) : NaN;
  if (!Number.isFinite(publishedAt)) return [];
  return md.split(/^### +/m).slice(1).map((part) => {
    const nl = part.indexOf("\n");
    const title = part.slice(0, nl < 0 ? undefined : nl).trim();
    return { guid: `${date}:${title}`, title, url: `${page.replace(/\.md$/, "")}#${slug(title)}`, publishedAt, html: mdToHtml(part.slice(title.length)) };
  });
}

/** «Новость дня» → отдельные новости под своими заголовками. */
function splitH3(raw: RawItem): RawItem[] {
  const parts = raw.html.split(/<h3\b[^>]*>/i);
  if (parts.length < 2) return [raw];
  return parts.slice(1).map((part) => {
    const end = part.search(/<\/h3>/i);
    const title = plain(end < 0 ? part.slice(0, 120) : part.slice(0, end));
    return { ...raw, guid: `${raw.guid}:${title}`, title, html: end < 0 ? part : part.slice(end + 5) };
  });
}

function hrefs(html: string, base: string): string[] {
  const host = new URL(base).host;
  const page = base.replace(/#.*$/, "");
  const out = new Set<string>();
  for (const m of html.matchAll(/href="([^"]+)"/g)) {
    try {
      const u = new URL(unescapeHtml(m[1]!), base);
      u.hash = "";
      if (u.protocol === "https:" && u.host === host && u.href !== page) out.add(u.href);
    } catch { /* не адрес */ }
  }
  return [...out].slice(0, 5);
}

export async function itemId(key: SourceKey, guid: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${key}:${guid}`));
  return [...new Uint8Array(h)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Лента → свежие новости. `page` — адрес, на котором лента открылась (у Replit он меняется каждую неделю). */
export async function parseFeed(key: SourceKey, body: string, page: string, now: number): Promise<NewsItem[]> {
  const s = source(key);
  const raw = s.parse(body, page)
    .filter((r) => r.publishedAt > now - FRESH_DAYS * DAY && r.publishedAt < now + DAY)
    .flatMap((r) => (s.split === "h3" ? splitH3(r) : [r]))
    .filter((r) => r.title);
  return Promise.all(raw.map(async (r) => ({
    id: await itemId(key, r.guid), source: key, title: r.title.slice(0, 300), url: r.url, publishedAt: r.publishedAt,
    text: plain(r.html).slice(0, TEXT_LIMIT), links: hrefs(r.html, r.url),
  })));
}

// ---------- сеть ----------

const HEADERS = { "User-Agent": "news-reader/1.0", Accept: "application/rss+xml, application/xml, text/markdown, text/html;q=0.8" };
const BODY_LIMIT = 4_000_000;
export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

async function get(fetcher: Fetch, url: string): Promise<{ body: string; url: string; type: string }> {
  const res = await fetcher(url, { headers: HEADERS, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`${new URL(url).host}: ответ ${res.status}`);
  return { body: (await res.text()).slice(0, BODY_LIMIT), url: res.url || url, type: res.headers.get("content-type") ?? "" };
}

export async function readSource(fetcher: Fetch, key: SourceKey, now: number): Promise<NewsItem[]> {
  const s = source(key);
  let page = await get(fetcher, s.feed);
  // docs.replit.com/updates переводит на страницу последней недели; у неё есть текстовая копия.
  if (key === "replit") page = await get(fetcher, `${page.url.replace(/[?#].*$/, "")}.md`);
  return parseFeed(key, page.body, page.url, now);
}

/** Все ленты сразу. Если одна не открылась, остальные всё равно читаются. */
export async function readAll(fetcher: Fetch, now: number): Promise<{ items: NewsItem[]; errors: string[] }> {
  const keys = Object.keys(SOURCES) as SourceKey[];
  const res = await Promise.allSettled(keys.map((k) => readSource(fetcher, k, now)));
  const items: NewsItem[] = [], errors: string[] = [];
  res.forEach((r, i) => {
    if (r.status === "fulfilled") items.push(...r.value);
    else errors.push(`${source(keys[i]!).name}: ${String((r.reason as Error)?.message ?? r.reason).slice(0, 120)}`);
  });
  return { items, errors };
}

/**
 * Подробности новости: страница, на которую она ссылается (или она сама, если в ленте только заголовок). Открываем
 * только тот же сайт, что и лента. Не открылось: пишем по тому, что есть в ленте.
 */
export async function readDetails(fetcher: Fetch, item: Pick<NewsItem, "source" | "url" | "text" | "links">): Promise<{ url: string; text: string } | null> {
  const s = source(item.source);
  const target = item.text.length < 600 && !item.url.includes("#") ? item.url : item.links[0];
  if (!target) return null;
  const url = new URL(target);
  if (url.protocol !== "https:" || url.host !== new URL(item.url).host) return null;
  try {
    const page = await get(fetcher, s.md && !/\.\w+$/.test(url.pathname) ? `${url.href.replace(/[?#].*$/, "")}.md` : url.href);
    const text = /markdown/.test(page.type) || /\.md$/.test(page.url)
      ? plain(mdToHtml(page.body.replace(/^---\n[\s\S]*?\n---\n/, "").replace(/^>.*$/gm, "")))
      : plain(page.body.match(/<main\b[\s\S]*?<\/main>/i)?.[0] ?? page.body.match(/<article\b[\s\S]*?<\/article>/i)?.[0] ?? "")
        // У claude.com под новостью идут прежние новости, к этой они не относятся.
        .split(/\n(?:Earlier updates|Related posts|Related stories)\n/)[0]!;
    return text.length > 200 ? { url: target, text: text.slice(0, TEXT_LIMIT) } : null;
  } catch {
    return null;
  }
}
