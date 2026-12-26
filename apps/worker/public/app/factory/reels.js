// «Автомонтаж» и «Монтаж» на странице треда (Mi 2026-12-26: «Вот я нажимаю сейчас монтаж 3. Открывается Аль-Фатиха. И чё это
// вообще?»). Шаг вёл в ленту постов, а пост, из которого ролик уже собран, оттуда уходит: лента была пустой. Теперь шаг
// раскрывается на месте, как «Пробный ролик», и показывает то, о чём говорят его слова: собранные ролики треда. Нажали на
// ролик — он играет, под ним название и описание, с которыми он выйдет на каждой площадке. «Да» ролику говорят в одном
// месте, в «Публикациях»: кнопка внизу шторки ведёт к его окну там.
import { icon, NAMES } from "../platforms.js?v=20261224trial";
import { fillThumbs, thumbBox } from "../reelthumb.js?v=20261226made";
import { openSheet } from "../sheet.js?v=20261224trial";
import { shortsLayer } from "../ytlayer.js?v=20261224post";
import { reelView } from "./trialreel.js?v=20261226made";

const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
/** «Ан-Наба» не рвётся по дефису. */
const name = (t) => esc(t).replace(/([а-яё])-(?=[а-яё])/gi, "$1\u2011");
const long = (s) => (s ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "");
const plural = (n, a, b, c) => { const m = n % 100, k = n % 10; return m > 10 && m < 20 ? c : k === 1 ? a : k > 1 && k < 5 ? b : c; };
/** Ссылки в примере поста только показаны: нажимать их здесь незачем. */
const shown = (html) => html.replace(/<a href="[^"]*">/g, '<span class="lnk">').replace(/<\/a>/g, "</span>");
const plain = (html) => { const t = document.createElement("template"); t.innerHTML = html; return t.content.textContent; };

/** Шаг пути: `head` — отметка и слова строки. Список ставится при раскрытии. */
export const madeStep = (head) => `<div class="rsx" data-made="1"><button type="button" class="rs" aria-expanded="false">${head}<i class="chev"></i></button><div class="fold-b" inert><div class="mr"></div></div></div>`;

/** Кнопка под роликом: что с ним можно сделать в «Публикациях». Пока ролик собирается, делать нечего. */
const GO = { hold: "Одобрить или поправить текст", queue: "Изменить текст или время", out: "Открыть в «Публикациях»" };

/**
 * Собранные ролики треда `id`. `api`, `when`, `leave` — страницы; `info()` — что знает путь: { todo, auto } — сколько постов
 * ждут владельца в ленте и выходят ли ролики сами.
 */
export function reelsPart(id, { api, when, leave, info }) {
  const url = `/factory/cycles/${id}/reels`;
  let step = null, open = false, list = null, was = "", tab = "youtube", channel = null;

  const state = (r) => (r.state === "build" ? "собирается" : r.state === "hold" ? "ждёт вашего «да»"
    : r.state === "out" ? `вышел${r.at ? ` ${when(r.at)}` : ""}` : info().auto && r.at ? `одобрен, выйдет ${when(r.at)}` : "одобрен, расписание выключено");
  const no = (r) => (r.n ? `<span class="no">№${r.n}</span> ` : "");
  const row = (r, i) => `<button type="button" class="reel" data-i="${i}">${thumbBox({ jobId: r.job, format: r.format, url: r.url })}<span class="rb"><span class="rt">${no(r)}${name(r.name || r.place)}</span>`
    + `<small>${[r.name ? name(r.place) : "", long(r.sec)].filter(Boolean).join("\u00a0· ")}</small><small class="go ${r.state}">${esc(state(r))}</small></span></button>`;
  const todo = () => { const n = info().todo; return n ? `<a class="li" href="/app/quran/?cycle=${esc(id)}"><span class="nm">${n} ${plural(n, "пост ждёт", "поста ждут", "постов ждут")} вас<small>бот не собрал ролик сам, откройте ленту</small></span><i class="chev"></i></a>` : ""; };
  function draw() {
    if (!step?.isConnected || !open) return;
    const box = step.querySelector(".mr"), html = todo() + (list?.length ? list.map(row).join("") : list ? '<div class="note">Роликов пока нет.</div>' : '<div class="note">Загружаю…</div>');
    // Ссылки на файлы у каждого ответа новые, а ролики те же: перерисовка была бы видна как моргание.
    const now = html.replace(/ data-url="[^"]*"/g, "");
    if (now === was && box.firstChild) return;
    was = now; box.innerHTML = html; fillThumbs(box);
  }
  async function load() {
    try { list = (await api(url)).reels; draw(); } catch (e) { if (!list && step?.isConnected) step.querySelector(".mr").innerHTML = `<div class="note">${esc(e.message)}</div>`; }
  }
  const toggle = (on) => {
    open = on;
    step.classList.toggle("open", on);
    step.querySelector(".rs").setAttribute("aria-expanded", String(on)); step.querySelector(".fold-b").toggleAttribute("inert", !on);
    if (on) { was = ""; draw(); load(); }
  };

  /** Ролик и его пост. Экран YouTube поверх ролика показывает то же название и то же описание. */
  function show(r) {
    const layer = shortsLayer(), post = document.createElement("div");
    let posts = null, bad = "";
    const paint = () => {
      const x = posts?.find((p) => p.id === tab) ?? posts?.[0];
      post.innerHTML = '<div class="sec">Название и описание</div>'
        + (x ? `<div class="seg" role="tablist">${posts.map((p) => `<button type="button" role="tab" aria-selected="${p === x}" aria-label="${NAMES[p.id]}" class="${p === x ? "on" : ""}" data-tab="${p.id}">${icon(p.id, "s")}</button>`).join("")}</div>` : "")
        + `<div class="pv">${x ? `<b>${esc(x.title)}</b><p>${shown(x.html)}</p>` : esc(bad || "Загружаю…")}</div>`;
      for (const b of post.querySelectorAll("[data-tab]")) b.onclick = () => { tab = b.dataset.tab; paint(); };
    };
    paint();
    api(`${url}/${r.job}`).then((d) => {
      posts = d.posts;
      const yt = posts.find((p) => p.id === "youtube");
      if (yt) layer.update({ title: yt.title, text: plain(yt.html) });
    }, (e) => { bad = e.message; }).then(paint);
    (channel ??= api("/factory/channel")).then((d) => layer.update({ channel: d.channel }), () => { channel = null; });
    openSheet(r.n ? `Ролик №${r.n}` : "Ролик", () => `<div class="rv one"></div>${GO[r.state] ? `<div class="go-b"><button type="button" class="${r.state === "hold" ? "make" : "gl"}">${GO[r.state]}</button></div>` : ""}`, (box) => {
      reelView(box.querySelector(".rv"), { job: r.job, name: r.name, place: r.place, at: r.state === "build" ? 0 : r.built }, { api, when, post: () => ({ el: post, layer }) });
      const go = box.querySelector(".go-b button");
      if (go) go.onclick = () => {
        // «Назад» из «Публикаций» возвращает сюда же, к раскрытому списку.
        history.replaceState(null, "", `?cycle=${encodeURIComponent(id)}&reels=1`);
        leave(`/app/publish/?from=factory&job=${encodeURIComponent(r.job)}`);
      };
    }, { cls: "tall" });
  }

  return {
    /** Шаг на странице новый — вешаем нажатия; раскрытый до этого остаётся раскрытым. */
    wire(road) {
      const now = road.querySelector("[data-made]");
      if (now === step) return draw();
      step = now;
      if (!step) return;
      step.querySelector(".rs").onclick = () => toggle(!open);
      step.querySelector(".mr").onclick = (e) => { const b = e.target.closest("[data-i]"); if (b) show(list[Number(b.dataset.i)]); };
      if (open) toggle(true);
    },
    /** Путь узнал новое: раскрытый список тоже. */
    refresh() { if (open && step?.isConnected) load(); },
    open() { if (step && !open) toggle(true); },
  };
}
