import { ayahNumberMark, DALIL_BOT, dalilArSource, dalilCite, isDalilId, isNamelessReciter, mushafLine, proofInfo, translatedFrom, type DalilDoc } from "@montazher/shared";
import type { Env } from "../env.ts";
import { Telegram } from "./telegram.ts";

/**
 * «Паспорт ролика» (Mi 2026-12-19): the page of sources of a reel made from passages of tafsirs. It is kept in R2 when
 * the reel is started and never changes (only the page of a «Коран по темам» reel follows the tafsir under it until the
 * reel is out, `topic-dalil.ts`); anyone with the link may read it (the QR code in the reel leads here through the bot),
 * so it holds only what the reel itself says: the ayahs, the passages and the books they come from.
 */
export const dalilKey = (id: string) => `dalil/${id}.json`;

export async function saveDalil(env: Pick<Env, "BUCKET">, doc: DalilDoc): Promise<void> {
  await env.BUCKET.put(dalilKey(doc.id), JSON.stringify(doc), { httpMetadata: { contentType: "application/json" } });
}

/** The page of a reel's sources names the reciter as they are called now (renamed after the build, Mi 2026-12-24). */
export async function renameDalil(env: Pick<Env, "BUCKET">, job: { text_spec?: string | null; reciter_now?: string | null }): Promise<void> {
  const id = job.text_spec ? (JSON.parse(job.text_spec) as { quran?: { dalil?: unknown } }).quran?.dalil : null;
  if (!isDalilId(id) || typeof job.reciter_now !== "string") return;
  const doc = await loadDalil(env, id);
  if (doc && doc.reciter !== job.reciter_now) await saveDalil(env, { ...doc, reciter: job.reciter_now });
}

export async function loadDalil(env: Pick<Env, "BUCKET">, id: string): Promise<DalilDoc | null> {
  if (!isDalilId(id)) return null;
  const o = await env.BUCKET.get(dalilKey(id));
  if (!o) return null;
  try {
    const d = (await o.json()) as DalilDoc;
    return d && d.v === 1 && Array.isArray(d.sources) && Array.isArray(d.ayahs) ? d : null;
  } catch { return null; }
}

/**
 * The page's own revision in its address. A phone keeps a page it opened by its address: until 2026-12-24 for an hour
 * («max-age=3600»), so a page opened before a change stayed old after it. The page is «no-cache» now; the mark gives the
 * phones that still keep the old copy a new address.
 */
export const DALIL_PAGE_REV = 2;
/** The address of the page itself (opens in Telegram as a Mini App and in any browser). */
export const dalilPageUrl = (env: Pick<Env, "PUBLIC_URL">, id: string) => `${env.PUBLIC_URL}/d/${id}?v=${DALIL_PAGE_REV}`;

/** «1 цитата», «2 цитаты», «5 цитат». */
const quotesWord = (n: number) => {
  const d = n % 10, h = n % 100;
  return `${n} ${d === 1 && h !== 11 ? "цитата" : d >= 2 && d <= 4 && (h < 12 || h > 14) ? "цитаты" : "цитат"}`;
};

/** The books of the tafsir passages (each once, with how many passages it gave) and the hadiths and ayahs quoted. */
function dalilBooks(doc: DalilDoc) {
  const books = new Map<string, { book: string; author: string; n: number }>();
  for (const s of doc.sources) {
    if (proofInfo(s.book)) continue;
    const b = books.get(s.book);
    if (b) b.n++;
    else books.set(s.book, { book: s.bookName, author: s.author, n: 1 });
  }
  return { books: [...books.values()], proofs: [...new Set(doc.sources.filter((s) => proofInfo(s.book)).map((s) => s.title))] };
}

/**
 * The bot's message as a Telegram «rich message» (Mi 2026-12-24: «должно быть оформлено по принципу новых богатых
 * сообщений в Телеграме… Заголовок, описание… где-то выделено, где-то подчеркнуто, где-то крупным»): a big heading,
 * the reel in bold, a line of description, smaller headings over the books and the hadiths, the book names in bold,
 * the number of passages in italics, a divider and a quote saying what the page holds, «Оригинал» underlined.
 */
export function dalilRichHtml(doc: DalilDoc): string {
  const { books, proofs } = dalilBooks(doc);
  const lead = [`<b>${esc(doc.title)}</b>`, readerOf(doc), doc.translation ? `перевод смыслов: ${esc(doc.translation)}` : ""];
  return `<h2>📜 Источники ролика</h2>` +
    `<p>${lead.filter(Boolean).join(" · ")}</p>` +
    `<p>${doc.text ? "Тафсир под этим роликом составлен по книгам учёных." : "Цитаты из тафсира в этом ролике взяты из книг учёных."} Ниже эти книги, а на странице источников каждая цитата целиком.</p>` +
    (books.length ? `<h3>Тафсир по книгам</h3><ul>${books.slice(0, 12).map((b) => `<li><b>«${esc(b.book)}»</b> · ${esc(b.author)} · <i>${quotesWord(b.n)}</i></li>`).join("")}` +
      `${books.length > 12 ? `<li>и ещё ${books.length - 12}</li>` : ""}</ul>` : "") +
    (proofs.length ? `<h3>Хадисы и другие аяты</h3><ul>${proofs.slice(0, 8).map((p) => `<li>${esc(p)}</li>`).join("")}${proofs.length > 8 ? `<li>и ещё ${proofs.length - 8}</li>` : ""}</ul>` : "") +
    `<hr/><blockquote>Нажмите <b>«📜 Открыть источники»</b>: там каждая цитата по-русски, а под кнопкой <u>«Оригинал»</u> её арабский текст из книги.</blockquote>`;
}

/** The same as an ordinary message, for a Telegram that refuses the rich one. */
export function dalilPlainText(doc: DalilDoc): string {
  const { books, proofs } = dalilBooks(doc);
  return `📜 <b>Источники ролика</b>\n${esc(doc.title)}\n\n` +
    (books.length ? `Тафсир по книгам:\n${books.slice(0, 12).map((b) => `• ${esc(`${b.author}, «${b.book}»`)}`).join("\n")}${books.length > 12 ? `\n• и ещё ${books.length - 12}` : ""}\n\n` : "") +
    (proofs.length ? `Хадисы и другие аяты: ${esc(proofs.slice(0, 8).join("; "))}\n\n` : "") +
    `На странице каждая цитата по-русски, а под кнопкой «Оригинал» её арабский текст из книги.`;
}

/** «/start d_<id>»: the bot answers with the reel's sources and a button that opens their page. */
export async function sendDalil(env: Env, chatId: number, id: string): Promise<void> {
  const tg = Telegram.from(env);
  const doc = await loadDalil(env, id);
  if (!doc) {
    await tg.sendMessage(chatId, "Страница источников не найдена. Проверьте ссылку или QR-код.");
    return;
  }
  // Only the Mini App (Mi 2026-12-23: «не нужно делать кнопку „Открыть в браузере“… просто открыть источники, и пусть
  // открывается мини-ап»): whoever scanned the code is in Telegram already.
  const kb = [[{ text: "📜 Открыть источники", web_app: { url: dalilPageUrl(env, id) } }]];
  await tg.sendRichMessage(chatId, dalilRichHtml(doc), kb).catch(() => tg.sendMessage(chatId, dalilPlainText(doc), kb));
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
/** A paragraph break for every blank line, a line break for every single one. */
const paras = (s: string) => s.trim().split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");

/**
 * An ayah as the mushaf of Medina prints it (Mi 2026-12-24: «там стоят точки. Можно эти точки сделать так, чтобы были
 * цифры? Как в обычном Коране»). The dots were no ayah ends: the mushaf's font draws a black circle for the signs of the
 * source it has no picture of, the small meem after a tanween first of all (`mushafLine` puts that right, as in the
 * reel). The ayah's number stands after it, without «۝». The small seen of 52:37 the font cannot draw at all, so that word
 * takes the phone's font.
 */
const mushaf = (ar: string): string => esc(mushafLine(ar)).replace(/\S*\u06E3\S*/g, '<span class="sys">$&</span>').replace(/\u00A0([\u0660-\u0669]+)/g, '\u00A0<span class="num">$1</span>');
const mushafAyah = (a: { key: string; ar: string }): string => mushaf(`${a.ar.replace(/\s*\u06DD[\u0660-\u0669]*\s*$/, "").trim()} (${ayahNumberMark(a.key).slice(1)})`);
/** The reciter as the page and the message name them; an unnamed recording has nobody to name. */
const readerOf = (doc: DalilDoc): string => (doc.reciter && !isNamelessReciter(doc.reciter) ? `чтец ${esc(doc.reciter)}` : "");

/** The order of ayahs as they stand in the Quran: «2:5» before «2:10» before «3:1». */
const ayahOrder = (k: string) => { const [s, a] = k.split(":").map(Number); return s! * 1000 + a!; };

/**
 * The page: the ayahs (Arabic and the translation of meanings), then the passages by ayah, each with its book and author,
 * the Russian text, the Arabic original under «Оригинал» (with the author and the book in Arabic over it) and «Копировать». iOS-like grouped lists, light and dark,
 * Telegram's colours inside Telegram.
 */
export function dalilPage(doc: DalilDoc): string {
  const byAyah = new Map<string, number[]>();
  doc.sources.forEach((s, i) => { const l = byAyah.get(s.k) ?? []; l.push(i); byAyah.set(s.k, l); });
  const keys = [...byAyah.keys()].sort((a, b) => ayahOrder(a) - ayahOrder(b));
  const ayahs = doc.ayahs.map((a) => `<li class="ay"><span class="ref">${esc(a.key)}</span><p class="qa" dir="rtl" lang="ar">${mushafAyah(a)}</p>${a.tr ? `<p class="tr">${esc(a.tr)}</p>` : ""}</li>`).join("");
  const cards = keys.map((k) => `<h2>К аяту ${esc(k)}</h2>` + byAyah.get(k)!.map((i) => {
    const s = doc.sources[i]!, a = dalilArSource(s.book);
    return `<article class="card" data-i="${i}">
<div class="top"><b>${esc(s.title)}</b>${s.tag ? `<span class="tag">${esc(s.tag)}</span>` : ""}</div>
<div class="src">${esc(s.author)} · «${esc(s.bookName)}»</div>
<div class="ru">${paras(s.ru)}</div>
${s.translated ? `<div class="note">Перевод с ${translatedFrom(s.book)} сделан ИИ. Сверяйте с оригиналом.</div>` : ""}
${s.ar ? `<div class="ar hidden" dir="rtl" lang="ar">${a ? `<div class="arsrc">${esc(a.author)} · <span>«${esc(a.book)}»</span></div>` : ""}${proofInfo(s.book)?.kind === "quran" ? `<p class="qa">${mushaf(s.ar)}</p>` : paras(s.ar)}</div>` : ""}
<div class="act">${s.ar ? `<button type="button" data-a="ar" aria-expanded="false">Оригинал</button>` : ""}<button type="button" data-a="copy">Копировать</button></div>
</article>`;
  }).join("")).join("");
  // What «Копировать» puts on the clipboard; «<» is escaped so the text can't end the script tag.
  const cites = JSON.stringify(doc.sources.map(dalilCite)).replace(/</g, "\\u003c");
  const date = new Date(doc.at).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex">
<title>Источники · ${esc(doc.title)}</title>
<style>
@font-face{font-family:"KFGQPC Uthmanic Script HAFS";src:url("/app/fonts/KFGQPC-Uthmanic-Script-HAFS.otf");font-display:swap}
:root{--bg:#f2f2f7;--card:#fff;--text:#000;--sub:rgba(60,60,67,.6);--sep:rgba(60,60,67,.29);--fill:rgba(118,118,128,.12);--accent:#007aff;--gold:#a8780a;color-scheme:light dark}
@media(prefers-color-scheme:dark){:root{--bg:#000;--card:#1c1c1e;--text:#fff;--sub:rgba(235,235,245,.6);--sep:rgba(84,84,88,.6);--fill:rgba(118,118,128,.24);--accent:#0a84ff;--gold:#f5c451}}
html.tg{--bg:var(--tg-theme-secondary-bg-color);--card:var(--tg-theme-section-bg-color,var(--tg-theme-bg-color));--text:var(--tg-theme-text-color);--sub:var(--tg-theme-hint-color);--accent:var(--tg-theme-link-color)}
*{box-sizing:border-box}
html{-webkit-tap-highlight-color:transparent}a:active{opacity:.7}
body{margin:0;background:var(--bg);color:var(--text);font:17px/1.47 -apple-system,BlinkMacSystemFont,"SF Pro Text",system-ui,"Segoe UI",Roboto,sans-serif;-webkit-text-size-adjust:100%}
main{max-width:680px;margin:0 auto;padding:max(20px,env(safe-area-inset-top)) 16px max(32px,env(safe-area-inset-bottom))}
h1{font-size:34px;line-height:41px;font-weight:700;letter-spacing:.37px;margin:8px 4px 2px}
.lead{margin:0 4px 20px;color:var(--sub);font-size:15px;line-height:20px}
h2{font-size:13px;line-height:18px;font-weight:400;text-transform:uppercase;letter-spacing:-.08px;color:var(--sub);margin:24px 16px 7px}
ul{list-style:none;margin:0;padding:0;background:var(--card);border-radius:10px;overflow:hidden}
.ay{padding:12px 16px;border-top:.5px solid var(--sep)}.ay:first-child{border-top:0}
.ref{font-size:13px;color:var(--sub);font-variant-numeric:tabular-nums}
.qa{margin:4px 0 6px;font:26px/1.9 "KFGQPC Uthmanic Script HAFS","Amiri Quran",serif;text-align:right}
.ar .qa{margin-bottom:0}.qa .num{unicode-bidi:isolate}.qa .sys{font-family:"Geeza Pro","Noto Naskh Arabic",serif}
.tr{margin:0;font-size:15px;line-height:20px}
.foot{font-size:13px;line-height:18px;color:var(--sub);margin:7px 16px 0}
.card{background:var(--card);border-radius:10px;padding:14px 16px 6px;margin-bottom:12px}
.top{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.top b{font-size:17px;font-weight:600}
.tag{font-size:12px;line-height:16px;padding:2px 8px;border-radius:9px;background:var(--fill);color:var(--sub)}
.src{font-size:13px;line-height:18px;color:var(--sub);margin-top:2px}
.ru p,.ar p{margin:8px 0 0}
.say{padding-bottom:14px}.say .ru p:first-child{margin-top:0}
.note{font-size:13px;line-height:18px;color:var(--gold);margin-top:8px}
.ar{margin-top:10px;padding:10px 12px;border-radius:8px;background:var(--fill);font:19px/1.75 "Noto Naskh Arabic","Geeza Pro","Amiri",serif;text-align:right;user-select:text;-webkit-user-select:text}
.ar p:first-child,.arsrc+p{margin-top:0}
.arsrc{font-size:15px;line-height:1.6;color:var(--sub);margin-bottom:6px}.arsrc span{display:inline-block}
.hidden{display:none}
.act{display:flex;gap:4px;margin:6px -8px 0;border-top:.5px solid var(--sep)}
.act button{flex:1;min-height:44px;border:0;background:none;color:var(--accent);font:inherit;font-size:17px;border-radius:8px;cursor:pointer}
.act button:active{background:var(--fill)}
.by{margin:28px 16px 0;text-align:center;font-size:13px;color:var(--sub)}.by a{color:var(--accent);text-decoration:none}
.toast{position:fixed;left:50%;bottom:max(24px,env(safe-area-inset-bottom));transform:translateX(-50%);background:rgba(0,0,0,.8);color:#fff;padding:10px 16px;border-radius:20px;font-size:15px;opacity:0;transition:opacity .2s;pointer-events:none}
.toast.on{opacity:1}
</style></head><body><main>
<h1>Источники</h1>
<p class="lead">${esc(doc.title)}${readerOf(doc) ? ` · ${readerOf(doc)}` : ""} · ${esc(date)}</p>
<h2>Аяты</h2><ul>${ayahs}</ul>
${doc.translation ? `<p class="foot">Перевод смыслов: ${esc(doc.translation)}.</p>` : ""}
${doc.text ? `<h2>Тафсир под роликом</h2><div class="card say"><div class="ru">${paras(doc.text)}</div></div>` : ""}
${cards}
<p class="foot">${doc.text ? "Тафсир под роликом составлен по этим местам. Сами места приведены слово в слово по книгам: ИИ только выбирал их и переводил арабский текст." : "Цитаты приведены слово в слово по книгам: ИИ только выбирал места и переводил арабский текст."} Оригинал каждой цитаты под кнопкой «Оригинал».</p>
<p class="by">Ролик сделан в <a href="https://t.me/${DALIL_BOT}">@${DALIL_BOT}</a></p>
</main><div class="toast" id="toast" role="status" aria-live="polite"></div>
<script type="application/json" id="cites">${cites}</script>
<script>
(function(){var C=JSON.parse(document.getElementById("cites").textContent),t=document.getElementById("toast"),h;
function toast(s){t.textContent=s;t.classList.add("on");clearTimeout(h);h=setTimeout(function(){t.classList.remove("on")},1600)}
function copy(s){if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(s).then(function(){toast("Скопировано")},function(){old(s)});else old(s)}
function old(s){var a=document.createElement("textarea");a.value=s;a.setAttribute("readonly","");a.style.position="fixed";a.style.opacity="0";document.body.appendChild(a);a.select();try{document.execCommand("copy");toast("Скопировано")}catch(e){}a.remove()}
document.addEventListener("click",function(e){var b=e.target.closest("[data-a]");if(!b)return;var c=b.closest("[data-i]");
if(b.dataset.a==="copy")return copy(C[+c.dataset.i]);var ar=c.querySelector(".ar"),open=ar.classList.toggle("hidden")===false;b.textContent=open?"Скрыть":"Оригинал";b.setAttribute("aria-expanded",String(open))});
var w=window.Telegram&&window.Telegram.WebApp;function tg(){w=window.Telegram&&window.Telegram.WebApp;if(w&&w.initData!==undefined&&w.platform&&w.platform!=="unknown"){document.documentElement.classList.add("tg");w.ready();w.expand()}}
var s=document.createElement("script");s.src="https://telegram.org/js/telegram-web-app.js";s.async=true;s.onload=tg;document.head.appendChild(s);
})();
</script></body></html>`;
}
