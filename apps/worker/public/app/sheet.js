// Шторка снизу, одна на «Публикации» и «Контент-завод»: её тянут вниз, закрывают кнопкой, нажатием мимо и «Назад» Telegram.
// Вид и движение — .pb-sheet в factory/cycles.css, числа те же, что у шторок экрана Корана (.os-sheet).
import { pushBack } from "./backstack.js";

/** Открытая шторка или null. */
export let sheet = null;
/**
 * `draw()` возвращает содержимое (null — закрыть); `wire(box)` вешает обработчики после каждой отрисовки. `cls` — класс
 * страницы для её собственных правил. `cancel` — «Отмена» слева вместо «Готово» справа: у шторки своя главная кнопка.
 */
export function openSheet(title, draw, wire, { cls = "", cancel = false } = {}) {
  if (sheet) sheet.close(true);
  const el = document.createElement("div");
  el.className = `pb-sheet fzp ${cls}`; el.style.cssText = "max-width:none;margin:0;padding:0";
  el.setAttribute("role", "dialog"); el.setAttribute("aria-label", title);
  el.innerHTML = `<div class="pb-veil"></div><div class="pb-box"><div class="pb-grab"></div><div class="pb-head"><span></span><button type="button" class="pb-done${cancel ? " no" : ""}">${cancel ? "Отмена" : "Готово"}</button></div><div class="pb-scroll"></div></div>`;
  el.querySelector(".pb-head span").textContent = title;
  const box = el.querySelector(".pb-box"), scroll = el.querySelector(".pb-scroll");
  const me = {
    redraw() {
      const html = draw();
      if (html === null) return me.close();
      // Пишут текст или выбирают время: перерисовка стёрла бы набранное.
      if (scroll.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && document.activeElement.type !== "checkbox") return;
      const y = scroll.scrollTop; scroll.innerHTML = html; wire(scroll); scroll.scrollTop = y;
    },
    close(now) {
      if (sheet !== me) return;
      sheet = null; release();
      document.body.classList.remove("noscroll");
      el.classList.remove("in");
      setTimeout(() => el.remove(), now ? 0 : 220);
    },
  };
  const release = pushBack(() => me.close());
  sheet = me;
  el.querySelector(".pb-veil").onclick = () => me.close();
  el.querySelector(".pb-done").onclick = () => { document.activeElement?.blur?.(); me.close(); };
  // Шторку тянут вниз за ручку и заголовок: дальше четверти высоты или рывком быстрее 0,5 px/мс — закрывается.
  let from = null;
  const start = (e) => { if (e.target.closest(".pb-done")) return; from = { y: e.clientY, t: e.timeStamp }; box.style.transition = "none"; el.querySelector(".pb-head").setPointerCapture?.(e.pointerId); };
  const move = (e) => { if (from) box.style.transform = `translateY(${Math.max(0, e.clientY - from.y)}px)`; };
  const end = (e) => {
    if (!from) return;
    const dy = e.clientY - from.y, v = dy / Math.max(1, e.timeStamp - from.t);
    from = null; box.style.transition = ""; box.style.transform = "";
    if (dy > box.offsetHeight / 4 || (dy > 24 && v > .5)) me.close();
  };
  const head = el.querySelector(".pb-head");
  head.addEventListener("pointerdown", start); head.addEventListener("pointermove", move); head.addEventListener("pointerup", end); head.addEventListener("pointercancel", end);
  document.body.append(el);
  document.body.classList.add("noscroll");
  me.redraw();
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add("in")));
  return me;
}
