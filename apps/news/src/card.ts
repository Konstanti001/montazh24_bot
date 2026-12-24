/**
 * Картинка к посту: градиент, рубрика, короткий заголовок, внизу имя и сайт. Шаблон один на все посты, вид целиком лежит
 * в `STYLE`: другой градиент, адрес сайта или узор меняются там, раскладка остаётся. Чужих картинок здесь нет.
 */
import type { PostRow } from "./db.ts";
import { escapeHtml, renderHtml, renderRich, RUBRICS, type Rubric } from "./post.ts";
import { WIDTHS } from "./widths.ts";

export const W = 1280, H = 720;
const LEFT = 72, COLUMN = W - LEFT * 2, TOP = 68, BOTTOM = 68;
/** На телефоне картинка около 390 пунктов в ширину: 38 px здесь это около 12 пунктов, мельче не ставим. */
const SMALL = 38;
const SIZES = [112, 104, 96, 88, 80, 72];
const MAX_LINES = 3, LEADING = 1.1, TRACKING = -0.02;

/** Шаблон по словам Mi (2026-12-24): простой, серьёзный, с градиентом, именем и сайтом. Логотип потом, слева от имени. */
export const STYLE = {
  ink: "#ffffff",
  /** Из угла в угол, как `linear-gradient(135deg, первый 25%, второй 100%)`: графит с синим. */
  gradient: ["#14181f", "#1d4ed8"],
  name: "Абу Шаддад",
  /** Mi купит свой домен: тогда адрес меняется только здесь. */
  site: "lichnyi-brend.myrsaljat.workers.dev",
  /** Узор поверх градиента: SVG без внешнего тега. Пусто, пока Mi не попросит. */
  pattern: "",
};

const widthOf = new Map(Object.entries(WIDTHS).flatMap(([w, chars]) => [...chars].map((c) => [c, Number(w) / 1000] as const)));
export const textWidth = (s: string, size: number) => [...s].reduce((n, c) => n + (widthOf.get(c) ?? 0.7) + TRACKING, 0) * size;

/** Короткие слова («и», «в», «по») не оставляем в конце строки: приклеиваем к следующему. */
const glue = (s: string) => s.trim().replace(/\s+/g, " ").replace(/(^| )([^ ]{1,2}) (?=[^ ])/g, "$1$2\u00a0").replace(/(\u00a0)([^ \u00a0]{1,2}) (?=[^ ])/g, "$1$2\u00a0");

/** Строки ровной длины: самое узкое деление с наименьшим числом строк. null: не помещается. */
function balance(words: string[], size: number): string[] | null {
  const split = (limit: number): string[] | null => {
    const out: string[] = [];
    for (const w of words) {
      if (textWidth(w, size) > limit) return null;
      const last = out.at(-1), joined = last === undefined ? w : `${last} ${w}`;
      if (last !== undefined && textWidth(joined, size) <= limit) out[out.length - 1] = joined; else out.push(w);
    }
    return out;
  };
  const best = split(COLUMN);
  if (!best || best.length > MAX_LINES) return null;
  let lines = best;
  for (let limit = COLUMN - 10; limit > COLUMN / 3; limit -= 10) {
    const next = split(limit);
    if (!next || next.length > best.length) break;
    lines = next;
  }
  return lines;
}

/** Заголовок как можно крупнее, не больше трёх строк. */
export function fitTitle(title: string): { size: number; lines: string[] } {
  const words = glue(title).split(" ").filter(Boolean);
  for (const size of SIZES) {
    const lines = balance(words, size);
    if (lines) return { size, lines };
  }
  // Не помещается: уменьшаем под самое длинное слово, лишнее убираем.
  const size = Math.min(SIZES.at(-1)!, Math.floor(COLUMN / Math.max(...words.map((w) => textWidth(`${w}…`, 1)))));
  for (let n = words.length; n > 0; n--) {
    const lines = balance(n === words.length ? words : [...words.slice(0, n - 1), `${words[n - 1]!.replace(/[.,:;]$/, "")}…`], size);
    if (lines) return { size, lines };
  }
  return { size, lines: [] };
}

export function cardSvg(rubric: Rubric, cover: string): string {
  const { size, lines } = fitTitle(cover), cap = 0.728; // высота заглавной буквы Inter
  const first = TOP + SMALL * cap + 52 + size * cap;
  const small = (y: number, text: string, weight = 600, opacity = 1) => `<text x="${LEFT}" y="${y.toFixed(1)}" font-size="${SMALL}" font-weight="${weight}" opacity="${opacity}">${escapeHtml(text)}</text>`;
  // Линия градиента под 135° в CSS: через середину кадра, длина (ширина + высота) / √2.
  const reach = (W + H) / 4, at = (n: number, sign: number) => n / 2 + sign * reach;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
    `<linearGradient id="g" gradientUnits="userSpaceOnUse" x1="${at(W, -1)}" y1="${at(H, -1)}" x2="${at(W, 1)}" y2="${at(H, 1)}"><stop offset=".25" stop-color="${STYLE.gradient[0]}"/><stop offset="1" stop-color="${STYLE.gradient[1]}"/></linearGradient>` +
    `<rect width="${W}" height="${H}" fill="url(#g)"/>${STYLE.pattern}` +
    `<g font-family="Inter" fill="${STYLE.ink}">${small(TOP + SMALL * cap, RUBRICS[rubric], 600, 0.8)}` +
    lines.map((l, i) => `<text x="${LEFT}" y="${(first + i * size * LEADING).toFixed(1)}" font-size="${size}" font-weight="700" letter-spacing="${(size * TRACKING).toFixed(2)}">${escapeHtml(l)}</text>`).join("") +
    `${small(H - BOTTOM - SMALL * 1.35, STYLE.name, 700)}${small(H - BOTTOM, STYLE.site, 600, 0.8)}</g></svg>`;
}

/** Что показывает картинка: короткий заголовок, а без него заголовок поста. */
const coverOf = (p: PostRow) => p.cover || p.title;

export const postSvg = (p: PostRow) => cardSvg(p.rubric, coverOf(p));

/** Отпечаток картинки: поменялся заголовок или шаблон, поменялся адрес, и Telegram не покажет старую картинку. */
export async function cardKey(p: PostRow): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(postSvg(p))))].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Пост со всем, что нужно, чтобы показать его в чате, в канале и на странице: одинаково везде. */
export async function lookOf(env: { PUBLIC_URL: string }, p: PostRow): Promise<{ html: string; rich: string; photo: string }> {
  const photo = `${env.PUBLIC_URL}/card/${p.id}-${await cardKey(p)}.png`, post = { ...p, sourceLabel: p.source_label, sourceUrl: p.source_url };
  return { html: renderHtml(post), rich: renderRich(post, photo), photo };
}
