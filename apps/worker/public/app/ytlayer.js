// «Как в YouTube» (Mi 2026-12-24: «трафарет должен быть не просто там силуэт, а именно реальный… вот как будет название
// наше… включить-выключить», «один в один изобразить в пропорциях»): поверх ролика стоит экран Shorts с настоящим
// названием, именем и картинкой канала. Видно, что прочитает зритель и что в кадре закроют кнопки.
// Все числа сняты со скриншота Mi (YouTube на iPhone, экран 440×956 pt). Слой нарисован в этих точках и целиком сжат под
// ширину ролика: пропорции всегда настоящие, а во весь экран на таком телефоне он один к одному. Ролик под ним стоит как
// в YouTube: до полоски времени (872 pt) во всю высоту, бока за краем. Шторка «Описание» нарисована по памяти.
//
// const layer = shortsLayer(); layer.update({ title, text, channel }); mountPlayer(box, { url, layer });
const W = 440, H = 956, KEY = "ytLayer";
let CSS_DONE = false;
const CSS = `
.yt { aspect-ratio: 440 / 956 !important; container-type: inline-size; background: #0F0F0F; overflow: hidden; }
.mv-in.yt { border-radius: 28px; }
.yt > video { position: absolute; left: 0; top: 0; width: 100%; height: 91.21%; max-width: none !important; max-height: none !important; object-fit: cover !important; }
.yl { position: absolute; left: 0; top: 0; z-index: 1; width: 440px; height: 956px; transform-origin: 0 0; pointer-events: none; color: #fff;
  font: 12px/16px -apple-system, "SF Pro Text", system-ui, Roboto, sans-serif; text-align: left; user-select: none; -webkit-user-select: none; transition: opacity .2s cubic-bezier(.2, 0, 0, 1); }
:not(.yt) > .yl { display: none; }
.mv.held .yl { opacity: 0; }
.yl::before { content: ""; position: absolute; left: 0; right: 0; top: 632px; height: 240px; background: linear-gradient(transparent, rgba(0, 0, 0, .4)); }
.yl svg { position: absolute; left: 0; top: 0; width: 440px; height: 956px; fill: none; stroke: #fff; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.yl svg text { fill: #fff; stroke: none; font-size: 10px; font-weight: 600; text-anchor: middle; }
.yl svg .cl { font-size: 17px; text-anchor: start; font-variant-numeric: tabular-nums; }
.yl svg .tab { font-size: 9px; font-weight: 400; fill: #F1F1F1; }
.yl .side { filter: drop-shadow(0 0 1.5px rgba(0, 0, 0, .35)); }
.yl.full .top { display: none; }
.yl .av { position: absolute; display: grid; place-items: center; box-sizing: border-box; border-radius: 50%; overflow: hidden; background: #5C6BC0 center / cover; font-weight: 500; }
.yl .low { position: absolute; left: 16px; bottom: 98px; width: 348px; text-shadow: 0 0 2px rgba(0, 0, 0, .35); }
.yl .who { position: relative; display: flex; align-items: center; gap: 10px; height: 32px; padding-left: 40px; margin-bottom: 8px; font-size: 14px; font-weight: 600; }
.yl .who span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.yl .who b { flex: none; padding: 0 12px; border-radius: 16px; background: #fff; color: #0F0F0F; font-size: 10px; font-weight: 600; line-height: 32px; text-shadow: none; }
.yl button { position: relative; display: block; width: auto; margin: 0; padding: 0; border: 0; border-radius: 0; background: none; color: inherit; font: inherit; text-align: left; text-shadow: inherit; pointer-events: auto; cursor: pointer; }
.yl button::after { content: ""; position: absolute; inset: -8px; }
.yl .t span { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; }
.yl .about { position: absolute; left: 0; right: 0; bottom: 0; height: 574px; z-index: 1; display: flex; flex-direction: column; border-radius: 16px 16px 0 0; background: #212121; pointer-events: auto; cursor: default;
  visibility: hidden; transform: translateY(100%); transition: transform .25s cubic-bezier(.32, .72, 0, 1), visibility 0s .25s; }
.yt-about > .yl .about { visibility: visible; transform: none; transition: transform .28s cubic-bezier(.32, .72, 0, 1), visibility 0s; }
.yl .ah { flex: none; display: flex; align-items: center; justify-content: space-between; height: 56px; padding: 0 16px; box-shadow: inset 0 -.5px 0 rgba(255, 255, 255, .15); font-size: 20px; font-weight: 700; }
.yl .ah svg { position: static; display: block; width: 24px; height: 24px; }
.yl .ab { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; padding: 16px 16px 48px; font-size: 14px; line-height: 20px; white-space: pre-wrap; overflow-wrap: anywhere; }
.yl .ab b { display: block; margin-bottom: 12px; font-size: 18px; line-height: 24px; font-weight: 700; }
.yl .ab i { font-style: normal; color: #3EA6FF; }
/* Полоска времени проигрывателя становится полоской YouTube: 2 pt на стыке ролика и кнопок, палец ловит её 44 px. */
.yt > .mv-ctl { bottom: calc(8.787% - 32px); display: block; height: 44px; padding: 0 !important; background: none; }
.yt > .mv-ctl > :not(.mv-seek) { display: none; }
.yt > .mv-ctl .mv-seek::before, .yt > .mv-ctl .mv-seek i { top: 12px; height: .4545cqw; border-radius: 0; background: rgb(114, 114, 116); }
.yt > .mv-ctl .mv-seek i { background: linear-gradient(90deg, #F03 80%, #FF1B74); }
.yt > .mv-ctl .mv-seek b { display: none; }
.yt > .mv-big { top: 45.6%; }
.yt-about > .mv-ctl, .yt-about > .mv-big, .yt-about > .mv-full { visibility: hidden; }
@media (prefers-reduced-motion: reduce) { .yl, .yl .about, .yt-about > .yl .about { transition: none; } }
`;
const label = (x, y, text, cls = "") => `<text x="${x}" y="${y}"${cls && ` class="${cls}"`}>${text}</text>`;
/** Весь неподвижный рисунок в точках скриншота: верх, кнопки справа, нижние кнопки. */
const ART = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><g class="top"><text class="cl" x="60" y="40"></text><circle cx="365" cy="87" r="8"/><path d="m371 93 4 4"/><path d="M408 88h0m6 0h0m6 0h0" stroke-width="4"/></g>`
  + `<g class="side"><path d="M399 599.2v-5.5a1 1 0 0 1 1-1h1.5c1 0 1.8-.5 2.1-1.5l2.4-7.4c.2-.6.7-.9 1.3-.7 1.9.4 2.8 1.9 2.4 3.7l-.7 2.9c-.2.6.2 1.1.8 1.1h4.7c1.5 0 2.6 1.3 2.3 2.7-.1.5-.3.9-.7 1.2.3 1 .1 1.7-.6 2.3.1 1-.2 1.7-.9 2.2-.2 1.2-1.2 1.8-2.4 1.8h-4.2c-1.4 0-2.8-.2-4.1-.7l-2.3-.8c-.5-.2-1-.3-1.5-.3z"/>`
  + `<path d="M401.4 643h13.2a2.5 2.5 0 0 1 2.5 2.5V656a2.5 2.5 0 0 1-2.5 2.5h-4.8l-5 2.4v-2.4h-3.4a2.5 2.5 0 0 1-2.5-2.5v-10.5a2.5 2.5 0 0 1 2.5-2.5ZM403.4 648.5h9.1m-9.1 3.8h5.6"/>`
  + `<path d="m407 703.2 9.7 8.8-9.7 8.8v-5.4c-3.9 0-6.4 1.5-8 5 0-7 2.4-11.7 8-12.1z"/>`
  + `<path d="M399.3 769.6a9 9 0 0 1 17-1.6m.9-3.6v4h-4M416.9 774.3a9 9 0 0 1-17 1.6m-1 3.6v-4h4M408.1 768.4v7.2m-3.6-3.6h7.2"/>`
  + `${label(408, 617.3, "2 тыс.")}${label(408, 677.3, "38")}${label(408, 737.3, "Поделиться")}${label(408, 797.3, "Ремикс")}</g>`
  + `<path d="M0 875h440v81H0z" fill="#0F0F0F" stroke="none"/><path d="M0 874h440v1H0z" fill="#3F3F3F" stroke="none"/><g stroke="#F1F1F1">`
  + `<path d="m34 888.8 10-5.8 10 5.8M36 888.3v11.2a1.5 1.5 0 0 0 1.5 1.5h4.6v-5.8a1.3 1.3 0 0 1 1.3-1.3h1.2a1.3 1.3 0 0 1 1.3 1.3v5.8h4.6a1.5 1.5 0 0 0 1.5-1.5v-11.2"/>`
  + `<path d="m128.2 890.2 7.6-4.5m-7.6 12.7 7.6-4.4" stroke-width="8.2"/><path d="M130 889v6l4.9-3z" fill="#0F0F0F" stroke="none"/>`
  + `<circle cx="220" cy="898.3" r="18" fill="#272727" stroke="none"/><path d="M211.8 898.3h16.4m-8.2-8.2v16.4"/>`
  + `<path d="M299.3 886h17.4a1.3 1.3 0 0 1 1.3 1.3v12.4a1.3 1.3 0 0 1-1.3 1.3h-17.4a1.3 1.3 0 0 1-1.3-1.3v-12.4a1.3 1.3 0 0 1 1.3-1.3Z"/><path d="M301.6 882h12.4" stroke-linecap="butt"/><path d="M306 890v7l6-3.5z" fill="#F1F1F1" stroke="none"/></g>`
  + `<circle cx="316" cy="886.5" r="6" fill="#0F0F0F" stroke="none"/><circle cx="316" cy="886.5" r="4" fill="#E1002D" stroke="none"/>`
  + `${label(44, 914.7, "Главная", "tab")}${label(132, 914.7, "Shorts", "tab")}${label(308, 914.7, "Подписки", "tab")}${label(396, 914.7, "Вы", "tab")}</svg>`;
const av = (x, y, size, style = "") => `<div class="av" style="left:${x}px;top:${y}px;width:${size}px;height:${size}px;font-size:${size / 2}px;${style}"></div>`;
const HTML = `${ART}${av(392, 822, 32, "border:2px solid #fff;border-radius:8px")}${av(384, 880, 24)}`
  + `<div class="low"><div class="who">${av(0, 0, 32)}<span></span><b>Подписаться</b></div><button type="button" class="t" data-own aria-label="Описание ролика"><span></span></button></div>`
  + `<div class="about" data-own><div class="ah">Описание<button type="button" class="x" aria-label="Закрыть описание"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 5 14 14M19 5 5 19"/></svg></button></div><div class="ab"><b></b><span></span></div></div>`;

export function shortsLayer() {
  const data = { title: "", text: "", channel: null }, places = new Map();
  let on = true, about = false;
  try { on = localStorage.getItem(KEY) !== "0"; } catch { /* закрытая память */ }

  /** Хэштеги и ссылки голубые, как в YouTube. */
  const words = (el, text) => el.replaceChildren(...text.split(/(#[\p{L}\p{N}_]+|https?:\/\/\S+)/u).map((w, i) => {
    if (!(i % 2)) return w;
    const a = document.createElement("i"); a.textContent = w;
    return a;
  }));
  const paint = ({ frame, el, onChange }) => {
    frame.classList.toggle("yt", on);
    frame.classList.toggle("yt-about", on && about);
    const c = data.channel, now = new Date(), name = c?.handle || c?.name || "@канал";
    el.querySelector(".cl").textContent = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    el.querySelector(".who span").textContent = name;
    el.querySelector(".t span").textContent = el.querySelector(".ab b").textContent = data.title;
    words(el.querySelector(".ab span"), data.text);
    for (const a of el.querySelectorAll(".av")) {
      a.style.backgroundImage = c?.avatar ? `url("${encodeURI(c.avatar)}")` : "";
      a.textContent = c?.avatar ? "" : (c?.name || name).replace(/^@/, "").slice(0, 1).toUpperCase();
    }
    onChange?.(on);
  };
  const all = () => { for (const p of places.values()) paint(p); };
  const layer = {
    name: "YouTube",
    /** Кто ещё показывает, включён ли слой (тумблер на странице). */
    onswitch: null,
    get on() { return on; },
    toggle(v = !on) {
      on = v;
      try { if (on) localStorage.removeItem(KEY); else localStorage.setItem(KEY, "0"); } catch { /* закрытая память */ }
      all(); layer.onswitch?.(on);
    },
    /** { title, text, channel: { name, handle, avatar } } — что поменялось. */
    update(d) { Object.assign(data, d); all(); },
    /** Шторка «Описание»; ответ — была ли она открыта. */
    about(v) { const was = on && about; about = v; all(); return was; },
    /** Слой поверх ролика в `frame`; ответ — как его снять. `full`: во весь экран, там сверху часы самого телефона. */
    mount(frame, { full = false, onChange } = {}) {
      if (!CSS_DONE) { const st = document.createElement("style"); st.textContent = CSS; document.head.append(st); CSS_DONE = true; }
      const el = document.createElement("div"); el.className = full ? "yl full" : "yl"; el.innerHTML = HTML;
      el.querySelector(".t").onclick = () => layer.about(true);
      el.querySelector(".x").onclick = () => layer.about(false);
      const size = new ResizeObserver(() => { el.style.transform = `scale(${frame.clientWidth / W})`; });
      const place = { frame, el, onChange, off: () => { size.disconnect(); places.delete(frame); el.remove(); } };
      places.get(frame)?.off();
      frame.append(el); places.set(frame, place); size.observe(frame); paint(place);
      return place.off;
    },
  };
  return layer;
}
