// Кадр ролика на карточке: сам ролик без звука, остановленный на первой секунде. Общий у «Публикаций» и страницы треда
// «Контент-завода»; вид — .pb-th в factory/cycles.css. Элемент живёт между перерисовками: иначе кадр мигал бы при каждом
// ответе сервера. Адрес ставится, только когда карточка подошла к экрану.
const thumbs = new Map();
const eye = "IntersectionObserver" in window ? new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) { load(e.target); eye.unobserve(e.target); } }, { rootMargin: "300px" }) : null;
const load = (v) => { if (!v.src) v.src = `${v.dataset.src}#t=1`; };
function thumb(key, url) {
  let v = thumbs.get(key);
  if (!v) {
    v = document.createElement("video");
    v.muted = true; v.playsInline = true; v.preload = "metadata"; v.tabIndex = -1; v.setAttribute("playsinline", ""); v.setAttribute("aria-hidden", "true");
    v.dataset.src = url;
    thumbs.set(key, v);
  }
  if (eye && !v.src) eye.observe(v); else load(v);
  return v;
}
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const wide = (format) => { const m = /^(\d+):(\d+)$/.exec(format); return m && Number(m[1]) > Number(m[2]); };
/** Место кадра на карточке. `r` — { jobId, format, url }; без `url` ролик ещё собирается, в кадре кружок. */
export const thumbBox = (r) => `<span class="pb-th${wide(r.format) ? " wide" : ""}" ${r.url ? `data-job="${esc(r.jobId)}" data-url="${esc(r.url)}"` : ""}>${r.url ? "" : "<i></i>"}</span>`;
/** У шторки (`where`) свой кадр: один элемент не может стоять и на карточке, и в шторке. */
export function fillThumbs(box, where = "") { for (const s of box.querySelectorAll(".pb-th[data-job]")) if (!s.querySelector("video")) s.prepend(thumb(where + s.dataset.job, s.dataset.url)); }
