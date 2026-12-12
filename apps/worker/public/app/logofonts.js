// Главная: шрифты, которыми «перелистывается» логотип Firdaws Studio.
// 10 латинских, 10 русских, 10 арабских (Google Fonts, грузятся только буквы названия, см. index.html).
// Название пишется буквами той письменности, для которой шрифт сделан.

export const LOGO_TEXT = { en: "Firdaws Studio", ru: "Фирдаус Студио", ar: "فردوس ستوديو" };

/** f: семейство, s: множитель размера (шрифты разного «роста» выглядят одинаково). */
export const LOGO_FONTS = [
  ...[
    ["Pacifico", 0.95], ["Monoton", 0.85], ["Bungee Shade", 0.82], ["Abril Fatface", 1], ["Righteous", 1],
    ["Cinzel Decorative", 0.9], ["Fascinate", 0.95], ["UnifrakturMaguntia", 1.05], ["Megrim", 1.05], ["Fredericka the Great", 0.95],
  ].map(([f, s]) => ({ lang: "en", f, s })),
  ...[
    ["Marck Script", 1.1], ["Ruslan Display", 0.95], ["Lobster", 1.05], ["Press Start 2P", 0.65], ["Rubik Wet Paint", 0.9],
    ["Rubik Glitch", 0.9], ["Bad Script", 1], ["Rubik Moonrocks", 0.9], ["Russo One", 0.9], ["Yeseva One", 1],
  ].map(([f, s]) => ({ lang: "ru", f, s })),
  ...[
    ["Reem Kufi Fun", 1.05], ["Aref Ruqaa", 1.1], ["Lalezar", 1.1], ["Rakkas", 1.1], ["Jomhuria", 1.6],
    ["Lemonada", 0.85], ["Marhey", 1.05], ["Blaka", 1.15], ["Katibeh", 1.35], ["Badeen Display", 1.05],
  ].map(([f, s]) => ({ lang: "ar", f, s })),
];

function shuffled(list, rnd) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Рулетка при открытии: count случайных шрифтов подряд без повторов, первым не текущий; на последнем остановка. */
export function logoRoulette(current, count = 12, rnd = Math.random) {
  return shuffled(LOGO_FONTS.filter((x) => x.f !== current), rnd).slice(0, count);
}

/** Касание: один случайный шрифт, отличный от текущего. */
export function nextLogoFont(current, rnd = Math.random) {
  const pool = LOGO_FONTS.filter((x) => x.f !== current);
  return pool[Math.floor(rnd() * pool.length)];
}

/** Эффекты появления каждого нового шрифта (классы .logo.fx-*), выбираются случайно и не повторяются подряд. */
export const LOGO_EFFECTS = ["fx-blur", "fx-flip", "fx-rise", "fx-zoom", "fx-drop", "fx-glow"];
export function pickLogoEffect(prev, rnd = Math.random) {
  const pool = LOGO_EFFECTS.filter((e) => e !== prev);
  return pool[Math.floor(rnd() * pool.length)];
}
