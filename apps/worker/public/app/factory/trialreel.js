// «Пробный ролик» прямо на странице треда (Mi 2026-12-24: «сделать такой же кликабельный раздел, как «Чтец и вид», и при
// нажатии чтобы он раскрывался, и там был ролик… данные появляются его… верхний правый угол можно полностью открыть на
// весь экран»). В чат бот может прислать не всякий ролик: Telegram берёт у ботов файлы до 50 МБ. Здесь ролик играет прямо
// из хранилища, и размер ему не мешает. Проигрыватель общий с «Публикациями» (../mediaviewer.js), файл сохраняется так же,
// как под готовым роликом в «Reels Коран» (../save.js). Поверх ролика — экран YouTube Shorts с настоящим названием, он
// выключается; под роликом название и описание, с которыми выйдет весь тред (posttexts.js).
import { mountPlayer } from "../mediaviewer.js?v=20261224post";
import { buildLine, canShareVideo, fileLine, fmtMb, saveJobFile, saveToGallery } from "../save.js";

/**
 * Шаг пути, который раскрывается: `head` — отметка и слова строки, ниже место для ролика. Ролик ставится при первом
 * раскрытии и живёт отдельно от слов: они меняются, а он играет дальше (`paintRoad` в cycles.js). `old` — ролик собран до
 * смены вида: под словами сразу «Собрать заново».
 */
export const reelStep = (job, head, old) => `<div class="rsx" data-reel="${job}"><button type="button" class="rs" aria-expanded="false">${head}<i class="chev"></i></button><div class="rs-old"${old ? "" : " hidden"}><button type="button" class="pill" data-rebuild>Собрать заново</button></div><div class="fold-b" inert><div class="rv"></div></div></div>`;

/**
 * Линия прогресса (Mi 2026-12-24: «чтобы какая-то полосочка ползла от галочки „Чтец и вид“ до „Пробный ролик“»): нить между
 * этими отметками заполняется золотом ровно настолько, насколько ролик собран (`progress`, его присылает сборщик). Ролик
 * собран — нить золотая целиком; сборка упала — линия стоит там, где остановилась, оранжевая.
 */
export const buildRun = '<i class="run" aria-hidden="true"><b></b></i>';
/** Шаги до линии: «Чтец и вид», а у треда с переводом ещё «Перевод голосом» и «Тафсир голосом» (voice.js). */
const before = (road, run) => [...road.children].slice(0, [...road.children].indexOf(run));
/** Место линии: от нижнего края отметки последнего шага перед ней до верхнего края отметки пробного ролика. */
function placeRun(road, run) {
  const [a, b] = [before(road, run).at(-1), run.nextElementSibling].map((x) => x.querySelector(".mk").getBoundingClientRect()), from = a.bottom - road.getBoundingClientRect().top;
  run.style.top = `${from}px`; run.style.height = `${b.top - a.bottom}px`;
}
export function paintRun(road, { step, progress }) {
  const run = road.querySelector(".run"), first = !run.style.height;
  placeRun(road, run);
  if (first) { const o = new ResizeObserver(() => { if (run.isConnected) placeRun(road, run); }); before(road, run).forEach((x) => o.observe(x)); }
  run.className = `run${step === "build" ? " live" : step === "failed" ? " bad" : ""}`;
  // Страницу открыли посреди сборки: линия сразу на своём месте, ползёт она с него. Её конец виден с самого начала (8 px).
  run.firstChild.style.transition = first ? "none" : "";
  run.firstChild.style.transform = step === "new" ? "" : `translateY(calc(${(progress - 1).toFixed(3)} * (100% - 8px)))`;
}

const OPEN_MS = 280; // столько раскрывается .fold-b (cycles.css)
const GONE = "Ролика уже нет в хранилище. Соберите пробный ещё раз.";
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Число не отрывается от своего слова: «в 12:49», «62 МБ», «за 1:47» переходят на новую строку целиком. */
const keep = (t) => t.replace(/ /g, "\u00a0");

/**
 * Ролик внутри `box`: проигрыватель, под ним пост и данные файла. Так стоит и пробный под своим шагом, и собранный ролик
 * треда в шторке (reels.js). `reel` — { job, name, place, at } от сервера, `when` — дата словами страницы, `post()` —
 * { el, layer }: что стоит под роликом и экран YouTube с его названием, `gone` — слова, когда файла уже нет. Ответ —
 * `stop()`: ролик замолкает.
 */
export function reelView(box, reel, { api, when, post, gone = "Ролика уже нет в хранилище." }) {
  let video = null;

  /** Данные под роликом: что в нём, сколько идёт, какой файл и когда собран. */
  const data = (len, file, took = "") => box.querySelector(".rv-d").replaceChildren(...[
    ["Тема", reel.name], ["Аяты", reel.place], ["Длина", len], ["Файл", file], ["Собран", [reel.at ? when(reel.at) : "", took].filter(Boolean).map(keep).join(", ")],
  ].filter(([, v]) => v).flatMap(([k, v]) => {
    const dt = document.createElement("dt"), dd = document.createElement("dd");
    dt.textContent = k; dd.textContent = v;
    return [dt, dd];
  }));
  const draw = () => {
    box.innerHTML = '<div class="rv-in"><label class="li rv-sw"><span class="nm">Как в YouTube</span><input type="checkbox" class="sw" /></label><div class="rv-v"></div><div class="rv-post"></div><dl class="rv-d"></dl><button type="button" class="gl" data-save hidden></button></div>';
    box.querySelector(".rv-post").append(post().el);
    const sw = box.querySelector(".sw"), { layer } = post();
    sw.checked = layer.on;
    sw.onchange = () => layer.toggle(sw.checked);
    layer.onswitch = (on) => { sw.checked = on; };
  };
  const fail = (text) => {
    const v = box.querySelector(".rv-v");
    video = null; v.className = "rv-v no"; v.style.aspectRatio = v.style.maxWidth = "";
    v.innerHTML = '<span></span><button type="button" class="pill">Ещё раз</button>';
    v.firstChild.textContent = text;
    v.lastChild.onclick = load;
    data("", "");
    box.querySelector("[data-save]").hidden = true;
  };
  async function load() {
    const v = box.querySelector(".rv-v");
    v.className = "rv-v load"; v.replaceChildren();
    data("…", "…");
    let j;
    try { j = await api(`/jobs/${reel.job}`); } catch (e) { return fail(e.code === "not_found" ? gone : e.message); }
    if (!j.downloadUrl) return fail(["done", "error", "cancelled"].includes(j.status) ? gone : "Ролик ещё собирается.");
    const f = j.file, sec = j.durationSec || 0;
    if (f?.width && f?.height) { v.style.aspectRatio = `${f.width} / ${f.height}`; v.style.maxWidth = f.width > f.height ? "none" : ""; }
    v.className = "rv-v";
    // Экран Shorts бывает только у вертикального ролика.
    const tall = !(f?.width > f?.height * 0.6);
    box.querySelector(".rv-sw").hidden = !tall;
    video = mountPlayer(v, { url: j.downloadUrl, sec, layer: tall ? post().layer : null });
    // Ссылка живёт сутки: страница стояла открытой дольше — «Ещё раз» берёт новую.
    video.addEventListener("error", () => fail("Не получилось открыть ролик."));
    // Длина такая же, как в проигрывателе над ней: целые секунды.
    data(fileLine({ ext: "", durationSec: Math.floor(sec) }), keep(fileLine(f && { ...f, ext: "", durationSec: 0 })).replace(/·\u00a0/g, "· "), buildLine(j.buildSec).replace("собрано ", ""));
    const save = box.querySelector("[data-save]"), mb = fmtMb(f?.bytes);
    save.textContent = canShareVideo() ? "Сохранить в галерею" : `Скачать${mb ? ` · ${mb}` : ""}`;
    save.onclick = () => (canShareVideo() ? saveToGallery(api, reel.job, save) : saveJobFile(api, reel.job));
    save.hidden = false;
  }
  draw(); load();
  return { stop: () => video?.pause() };
}

/** Шаг «Пробный ролик»: раскрывается по нажатию, ролик ставится при первом раскрытии. `reel` и `page` — как у `reelView`. */
export function wireReel(step, reel, page) {
  const head = step.querySelector(".rs"), body = step.querySelector(".fold-b"), box = step.querySelector(".rv");
  let view = null;
  /** Ролик не поместился под строкой — страница подъезжает ровно настолько, чтобы он был виден целиком. */
  const reveal = () => {
    const v = box.querySelector(".rv-v");
    if (!v || !step.classList.contains("open")) return;
    // Поля страницы — место под часами и кнопками Telegram сверху; снизу ролик заслоняли бы кнопки страницы (.savebar).
    const pad = getComputedStyle(document.body), over = v.getBoundingClientRect().bottom + 4 - document.getElementById("savebar").getBoundingClientRect().top;
    const room = head.getBoundingClientRect().top - parseFloat(pad.paddingTop);
    if (over > 0 && room > 0) window.scrollBy({ top: Math.min(over, room), behavior: calm() ? "auto" : "smooth" });
  };
  head.onclick = () => {
    const open = step.classList.toggle("open");
    head.setAttribute("aria-expanded", String(open));
    body.toggleAttribute("inert", !open);
    if (!open) return void view?.stop();
    view ??= reelView(box, reel, { ...page, gone: GONE });
    setTimeout(reveal, calm() ? 0 : OPEN_MS + 20);
  };
}
