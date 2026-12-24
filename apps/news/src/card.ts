/**
 * Картинка к посту: градиент с еле видным кодом, внизу рубрика, короткий заголовок, линия, знак, слоган и адрес сайта. Шаблон один на все посты, вид целиком
 * лежит в `STYLE`: другой градиент, адрес, слоган, знак или узор меняются там, раскладка остаётся. Чужих картинок здесь нет.
 */
import { codeBehind, type Box } from "./code.ts";
import type { PostRow } from "./db.ts";
import { escapeHtml, renderHtml, renderRich, RUBRICS, type Rubric } from "./post.ts";
import { MARK } from "./mark.ts";
import { WIDTHS } from "./widths.ts";

export const W = 1280, H = 720;
/** Раскладка шаблона «Подпись внизу» (файлы проекта, `avatar/kanal/shablon-kartinki/chistovoi/CHITAI.md`), в пикселях картинки. */
const LEFT = 64, COLUMN = W - LEFT * 2, TITLE_BOTTOM = 570, LINE = 602, SIGN = 664;
/** Знак слева от слогана: квадрат 56, середина на середине строки, до слов 16. */
const MARK_SIZE = 56, MARK_TOP = 623;
const SMALL = 34, SIZES = [92, 84, 76, 70];
const MAX_LINES = 3, LEADING = 1.06, TRACKING = -0.018;

/** Выбор Mi 2026-12-24: «графит», «первый вариант, подпись внизу», серьёзно, знак «Кубики»; имени «Абу Шаддад» нет. */
export const STYLE = {
  ink: "#ffffff",
  /** Из угла в угол, как `linear-gradient(135deg, первый 25%, второй 100%)`. */
  gradient: ["#111316", "#454c57"],
  /** Mi: «может быть, какой-то слоган». Этот предложен, Mi ещё не подтвердил(а). Пусто: адрес встанет слева. */
  slogan: "От идеи до программы",
  /** Знак слева от слогана, SVG в квадрате 512×512. Пусто: слоган встанет к краю. */
  mark: MARK,
  /** Mi: «ссылку тоже сразу измени». Только надпись: домен ещё покупают, ссылки в постах ведут на рабочий адрес. */
  site: "abushaddad.com",
  /** Еле видный код поверх градиента (Mi просит). Получает верх слов карточки. */
  pattern: codeBehind,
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
  const { size, lines } = fitTitle(cover);
  // Заголовок стоит на линии и растёт вверх: у Inter от низа строки до опорной линии 0,166 размера.
  const base = (i: number) => TITLE_BOTTOM - size * (0.166 + (lines.length - 1 - i) * LEADING);
  const words = STYLE.mark ? LEFT + MARK_SIZE + 16 : LEFT;
  const top = TITLE_BOTTOM - lines.length * size * LEADING;
  const text = (x: number, y: number, px: number, weight: number, words: string, more = "") => `<text x="${x}" y="${y.toFixed(1)}" font-size="${px}" font-weight="${weight}"${more}>${escapeHtml(words)}</text>`;
  // Где слова: вокруг них код на фоне гаснет. От левого края, чтобы рядом с текстом не торчали обрывки строк.
  const busy: Box[] = [[0, top - 28 - SMALL, LEFT + textWidth(RUBRICS[rubric], SMALL), top - 20],
    ...lines.map((l, i): Box => [0, base(i) - size * 0.74, LEFT + textWidth(l, size), base(i) + size * 0.2]), [0, LINE, W, H]];
  // Линия градиента под 135° в CSS: через середину кадра, длина (ширина + высота) / √2.
  const reach = (W + H) / 4, at = (n: number, sign: number) => n / 2 + sign * reach;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
    `<linearGradient id="g" gradientUnits="userSpaceOnUse" x1="${at(W, -1)}" y1="${at(H, -1)}" x2="${at(W, 1)}" y2="${at(H, 1)}"><stop offset=".25" stop-color="${STYLE.gradient[0]}"/><stop offset="1" stop-color="${STYLE.gradient[1]}"/></linearGradient>` +
    `<rect width="${W}" height="${H}" fill="url(#g)"/>${STYLE.pattern(busy)}` +
    `<g font-family="Inter" fill="${STYLE.ink}">${text(LEFT, top - 28, SMALL, 600, RUBRICS[rubric])}` +
    lines.map((l, i) => text(LEFT, base(i), size, 700, l, ` letter-spacing="${(size * TRACKING).toFixed(2)}"`)).join("") +
    `<rect x="${LEFT}" y="${LINE}" width="${COLUMN}" height="2" opacity=".38"/>` +
    (STYLE.mark && `<g transform="translate(${LEFT} ${MARK_TOP}) scale(${MARK_SIZE / 512})">${STYLE.mark}</g>`) +
    (STYLE.slogan ? text(words, SIGN, 36, 600, STYLE.slogan) + text(W - LEFT, SIGN, SMALL, 600, STYLE.site, ' text-anchor="end" opacity=".88"') : text(words, SIGN, SMALL, 600, STYLE.site)) +
    "</g></svg>";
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
