// Главная: порядок шрифтов, которыми «перелистывается» логотип Firdaws Studio.

/** Случайный порядок шрифтов: без повтора текущего в начале, последний (на нём остановка) тоже случайный. */
export function shuffleLogoFonts(fonts, current, rnd = Math.random) {
  const rest = fonts.filter((f) => f !== current);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  if (rest.length === fonts.length || rest.length < 2) return rest.length ? rest : fonts.slice();
  // Текущий шрифт тоже мелькает, но не первым и не последним, чтобы смена была видна.
  const at = 1 + Math.floor(rnd() * (rest.length - 1));
  rest.splice(at, 0, current);
  return rest;
}

/** Эффекты появления каждого нового шрифта (классы .logo.fx-*), выбираются случайно и не повторяются подряд. */
export const LOGO_EFFECTS = ["fx-blur", "fx-flip", "fx-rise", "fx-zoom", "fx-drop", "fx-glow"];
export function pickLogoEffect(prev, rnd = Math.random) {
  const pool = LOGO_EFFECTS.filter((e) => e !== prev);
  return pool[Math.floor(rnd() * pool.length)];
}
