// «Накрыто тканью» (вариант Mi из Gemini, 2026-12-20): ткань — готовый SVG в index.html (#factoryWrap .velvet-svg),
// вид и отгиб уголка в styles.css. Здесь только: накрыть или открыть плитку и отогнуть уголок по нажатию на 1,5 с.
const PEEK_MS = 1500;

/** `wrap` — обёртка с плиткой и тканью. Возвращает `{ setVeiled(on) }`. */
export function mountVeil(wrap) {
  const tile = wrap.querySelector(".tile");
  let timer = 0;
  wrap.addEventListener("click", (e) => {
    if (!wrap.classList.contains("is-covered")) return;
    e.preventDefault();
    e.stopPropagation();
    window.Telegram?.WebApp?.HapticFeedback?.impactOccurred?.("soft");
    wrap.classList.add("is-peeking");
    clearTimeout(timer);
    timer = setTimeout(() => wrap.classList.remove("is-peeking"), PEEK_MS);
  }, true);
  return {
    setVeiled(on) {
      wrap.classList.toggle("is-covered", Boolean(on));
      if (!on) wrap.classList.remove("is-peeking");
      tile.setAttribute("aria-label", on ? "Контент-завод: скоро" : "Контент-завод");
    },
  };
}
