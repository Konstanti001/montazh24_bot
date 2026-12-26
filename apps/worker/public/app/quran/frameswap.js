// Замена отдельных кадров в «Фон» → «Со стоков», когда включён «Подбор кадров по смыслу» (Mi 2026-12-24: «отдельные
// фотографии подменить… верхний левый угол дискетка — загрузить своё, в правом верхнем углу галочка… прошёлся по кадрам,
// поставил галочки… в конце этого ряда фотографий кнопка „Обновить“»). Галочка ловит всю плитку, дискета открывает шторку:
// своё фото или видео либо другой кадр со стоков. Ряд ставит плашка (screen.js), что стоит под аятами и что забраковано,
// помнит страница (H.swapShots, H.placeShot в quran.js), замену ищет сервер (stock-meaning.ts).
const FLOPPY = '<path d="M5 3.5h10.8l4.7 4.7V19a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19V5A1.5 1.5 0 0 1 5 3.5z"/><path d="M8 3.5v5h7.5v-5M7.5 20.5v-7h9v7"/>';
const CHECK = '<path d="M5 12.5l4.5 4.5L19 7.5"/>';
const REFRESH = '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 9"/><path d="M19.5 4v5h-5"/>';
/** Место кадра («78:3», второй кадр длинного аята «78:3.2», басмала перед сурой «b78:1») по частям. */
const placeOf = (at) => { const m = /^(b?)\d+:(\d+)(?:~\d+)?(?:\.(\d))?$/.exec(at || "") || []; return { bas: !!m[1], ayah: m[2] || "", k: m[3] || "" }; };
const nameOf = (at) => { const p = placeOf(at); return `${p.bas ? "Басмала" : `Аят ${p.ayah}`}${p.k ? `, кадр ${p.k}` : ""}`; };
const same = (a, b) => (a.photo || b.photo ? a.photo === b.photo : a.id && b.id ? a.id === b.id : a.url === b.url);

/**
 * `meaning` — ряд по смыслу ({ sig, shots }), общий с плашкой; `redraw` — перерисовать телефон и плашку; `row` — ряд на экране;
 * `ready(кадры)` — их картинки скачаны, можно показывать.
 */
export function mountSwap({ H, meaning, mk, esc, svg, plural, sheet, toast, thumbNode, ready, redraw, row, idle = () => "Под каждый аят свой кадр" }) {
  const marks = new Set(), busy = new Set(), loads = new Map(); // отмечены; ищется замена; грузится свой файл
  let els = new Map(), sig = "", fresh = new Set();

  // ---------- плитка ----------
  const button = (cls, attr, at, label, inner) => { const b = mk("button", cls, inner); b.type = "button"; b.dataset[attr] = at; b.setAttribute("aria-label", label); return b; };
  function build(s, up) {
    const el = mk("div", `th swap${s.photo ? " mine" : ""}`), p = placeOf(s.at), name = nameOf(s.at);
    el.append(thumbNode(up || s), mk("em", "", esc(up ? "" : `${s.type === "video" ? "▶ " : ""}${p.bas ? "басмала" : p.ayah} · ${s.photo ? "своё" : s.q || ""}`)));
    if (up) { el.classList.add("wait"); return el; }
    const ck = button("th-ck", "mark", s.at, `${name}: заменить`, `<i>${svg(CHECK)}</i>`);
    ck.setAttribute("role", "checkbox");
    el.append(ck, button("th-own", "mine", s.at, `${name}: поставить своё фото, видео или другой кадр`, `<i>${svg(FLOPPY)}</i>`));
    return el;
  }
  /** Плитка места одна и та же, пока на нём тот же кадр: плашка перерисовывается часто, картинки при этом не моргают. */
  function tile(s) {
    const up = loads.get(s.at), key = up ? `up|${up.url}` : `${s.photo || s.id || s.url}|${s.q || ""}`;
    let t = els.get(s.at);
    if (!t || t.key !== key) { t = { key, el: build(s, up) }; els.set(s.at, t); if (fresh.has(s.at)) t.el.classList.add("fresh"); }
    fresh.delete(s.at);
    const on = marks.has(s.at), ck = t.el.querySelector(".th-ck");
    t.el.classList.toggle("on", on); t.el.classList.toggle("busy", busy.has(s.at));
    if (ck) ck.setAttribute("aria-checked", on);
    if (up) t.el.querySelector("em").textContent = `${Math.round((up.pct || 0) * 100)} %`;
    return t.el;
  }
  const head = () => (busy.size ? "Подбираю другие кадры…" : marks.size ? `Заменить: ${marks.size} ${plural(marks.size, "кадр", "кадра", "кадров")}` : idle());
  let last = null;
  function paintLast() {
    const n = marks.size;
    last.className = `th add renew${busy.size ? " busy" : n ? " go" : ""}`;
    last.innerHTML = `${svg(REFRESH)}<span>${busy.size ? "Ищу…" : "Обновить"}</span>`;
    last.setAttribute("aria-disabled", !n || !!busy.size);
    last.setAttribute("aria-label", n ? `Обновить ${n} ${plural(n, "кадр", "кадра", "кадров")}` : "Обновить отмеченные кадры");
  }
  /** Плитки ряда по порядку аятов и «Обновить» в конце. */
  function tiles() {
    if (sig !== meaning.sig) { sig = meaning.sig; marks.clear(); els = new Map(); fresh = new Set(); }
    for (const at of marks) if (!meaning.shots.some((x) => x.at === at)) marks.delete(at);
    if (!last) { last = mk("button"); last.type = "button"; last.dataset.renew = ""; }
    paintLast();
    return [...meaning.shots.map(tile), last];
  }

  /** Ряда по смыслу на экране нет: отметки снимаются. */
  const clear = () => marks.clear();

  // ---------- галочка и «Обновить» ----------
  function mark(at) {
    if (busy.size) return;
    if (!marks.delete(at)) marks.add(at);
    H.tick();
    const s = meaning.shots.find((x) => x.at === at); if (s) tile(s);
    const h = row()?.previousElementSibling; if (h) h.textContent = head();
    paintLast();
  }
  async function renew() {
    if (busy.size) return;
    if (!marks.size) { toast("Отметьте галочкой кадры, которые заменить"); return; }
    const was = meaning.sig, want = new Set(marks);
    want.forEach((at) => busy.add(at)); redraw();
    let first = "";
    try {
      const r = await H.swapShots(meaning.shots, want);
      await ready(r.shots.filter((x) => r.changed.includes(x.at)));
      if (meaning.sig === was) {
        meaning.shots = r.shots; r.changed.forEach((at) => { marks.delete(at); fresh.add(at); });
        first = meaning.shots.find((x) => fresh.has(x.at))?.at || "";
      }
      const left = want.size - r.changed.length;
      if (left) toast(`${left === want.size ? "Другого кадра" : `Для ${left} ${plural(left, "аята", "аятов", "аятов")} другого кадра`} на стоках не нашлось. Поставьте свой: дискета слева`, 4200);
    } catch (e) { toast(e.message || "Не получилось найти кадры"); }
    busy.clear(); redraw();
    // «Обновить» стоит в конце ряда, а новые кадры могли встать в начале: ряд едет к первому из них.
    const box = row(), t = first && els.get(first)?.el;
    if (box && t?.isConnected) box.scrollTo({ left: Math.max(0, t.offsetLeft - 16), behavior: "smooth" });
  }

  // ---------- дискета: свой кадр или другой со стоков ----------
  /** `shots` — ряд, к которому кадр выбирали: пока файл грузился, на экран могли поставить другие аяты. */
  function put(shots, at, item) {
    const here = meaning.shots.some((x) => x.at === at), list = H.placeShot(here ? meaning.shots : shots, at, item);
    if (here) { meaning.shots = list; marks.delete(at); fresh.add(at); }
    redraw();
  }
  async function upload(at, file) {
    const shots = meaning.shots;
    try {
      const m = await H.uploadPhoto(file, (up) => { const same = loads.get(at) === up; loads.set(at, up); if (!same) redraw(); else { const s = meaning.shots.find((x) => x.at === at); if (s) tile(s); } });
      loads.delete(at); put(shots, at, H.photoItem(m));
    } catch (e) { loads.delete(at); redraw(); toast(`${file.name}: ${e.message}`); }
  }
  function open(at) {
    const s = meaning.shots.find((x) => x.at === at), p = placeOf(at), shots = meaning.shots;
    if (!s || busy.size) return;
    const sh = sheet(`Кадр${p.k ? ` ${p.k}` : ""} к ${p.bas ? "басмале" : `аяту ${p.ayah}`}`, "", `<div class="os-sec">Свои фото и видео</div><div class="hrow"><label class="th add"><b>＋</b>Загрузить<input type="file" accept="image/*,video/*" /></label></div>`
      + `<div class="os-sec">Со стоков</div><form class="tq" action="#"><input type="search" enterkeyhint="search" maxlength="60" autocomplete="off" autocorrect="off" placeholder="Своё слово: водопад" aria-label="Что найти на стоках" /><button type="submit">Найти</button></form><div class="th-grid"></div>`);
    const own = sh.body.querySelector(".hrow"), grid = sh.body.querySelector(".th-grid"), field = sh.body.querySelector(".tq input");
    const card = (x, label, item) => {
      const b = mk("button", "th"); b.type = "button"; b.setAttribute("aria-label", label);
      b.append(thumbNode(x)); if (x.type === "video") b.append(mk("em", "", "▶"));
      b.onclick = () => { sh.close(); H.tick(); put(shots, at, item); };
      return b;
    };
    for (const m of H.photos()) if (m.id && (m.pct == null || m.pct >= 1) && m.id !== s.photo) own.append(card(m, m.type === "video" ? "Моё видео" : "Моё фото", H.photoItem(m)));
    own.querySelector("input").addEventListener("change", (e) => { const f = e.target.files[0]; if (f) { sh.close(); upload(at, f); } });

    // Кадры по словам этого аята; своё слово — в поле. Стоящих в ряду и забракованных среди них нет.
    let q = s.q || "", list = [], run = 0;
    const free = (x) => !meaning.shots.some((y) => same(x, y)) && !(x.id && H.refused().includes(x.id));
    const tail = (...n) => { grid.querySelectorAll(".sk, .add, .os-note").forEach((e) => e.remove()); grid.append(...n); };
    async function find(more) {
      const n = ++run;
      if (!more) { list = []; grid.textContent = ""; }
      tail(...Array.from({ length: more ? 4 : 8 }, () => mk("span", "th sk")));
      let got = null;
      try { got = (await H.stockSearch(q, more ? 60 : 24)).filter((x) => free(x) && !list.some((y) => same(x, y))); } catch { /* скажет «Ещё раз» */ }
      if (n !== run || !sh.root.isConnected) return;
      const again = (text, go) => { const b = mk("button", "th add", `${svg(REFRESH)}<span>${text}</span>`); b.type = "button"; b.onclick = () => find(go); return b; };
      if (!got) { tail(again("Ещё раз", more)); return; }
      list.push(...got);
      tail(...got.map((x) => card(x, x.type === "video" ? "Видео со стока" : "Фото со стока", { url: x.url, type: x.type, id: x.id, thumb: x.thumb, dur: x.dur, q })));
      if (!list.length) tail(mk("div", "os-note", "Ничего не нашлось. Попробуйте другое слово"));
      else if (!more && list.length >= 12) tail(again("Ещё кадры", true));
    }
    sh.body.querySelector(".tq").addEventListener("submit", (e) => { e.preventDefault(); const t = field.value.trim(); if (!t) { field.focus(); return; } field.blur(); q = t; find(false); });
    if (q) find(false);
  }

  /** Нажатие в ряду; ответ — наше ли оно. */
  function click(b) {
    const d = b.dataset;
    if (d.mark) mark(d.mark); else if (d.mine) open(d.mine); else if (d.renew != null) renew(); else return false;
    return true;
  }
  return { tiles, head, click, clear };
}
