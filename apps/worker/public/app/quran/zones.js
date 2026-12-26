// Раскладка подписей кадра по зонам на едином экране Корана (Mi 2026-12-18: подписи можно перенести вверх или вниз).
// Тот же проход, что в настоящем кадре ролика: packages/shared/src/zones.ts (`stackZones`, `logoDesignY`).
// Страница кладёт в него измеренные строки карточки, ролик — размеры шрифтов; тест tests/quran-zones.test.mjs
// сверяет оба файла на одних и тех же данных. Меняя числа здесь, меняйте их и там.

/** Просветы прохода: доли высоты строки подписи; у линии — доля высоты кадра. */
export const ZONE_GAPS = { logo: 0.16, line: 0.025, recBottom: 0.2, row: 0.42, innerTop: 0.08, innerBottom: 0.9, qr: 0.08, src: 0.16 };
const ORDER = { lb: 0, logo: 1, hd: 2, tp: 3, rec: 4, ln: 5, src: 6, qr: 7 };

/**
 * Подписи одной зоны не наезжают друг на друга. В верхней зоне они встают столбиком сверху вниз, в нижней — снизу вверх.
 * units: [{ id: lb|logo|hd|tp|rec|ln, z: top|bottom, moved, inner, top, bottom, h }] в порядке карточки (lb, ln, hd, tp,
 * logo, rec, src — сноска «Источник»); top и bottom — края подписи вместе с тем, что на ней висит, h — высота её собственной строки.
 * «qr» с fixed — QR-код в верхнем углу: сам не двигается, подписи, которые на него наехали бы, встают под ним;
 * внизу («Настройки → QR-код») — так же снизу: подписи встают над ним.
 * Возвращает сдвиг каждой подписи по вертикали (плюс — вниз) в том же порядке.
 */
export function stackZones(units, H, frameTop = 0) {
  const dy = units.map(() => 0);
  const gapB = (x) => (x.id === "logo" ? ZONE_GAPS.logo * x.h : x.id === "ln" ? ZONE_GAPS.line * H : x.z === "bottom" && x.id === "rec" ? ZONE_GAPS.recBottom * x.h : x.id === "src" ? ZONE_GAPS.src * x.h : ZONE_GAPS.row * x.h);
  const gapA = (x) => (x.id === "logo" ? ZONE_GAPS.logo * x.h : x.id === "qr" ? ZONE_GAPS.qr * x.h : 0);
  const idx = units.map((_, i) => i);
  // Верхняя зона: подпись суры и логотип по месту, заголовок с темой после них, перенесённые — куда их поставили.
  const tops = idx.filter((i) => units[i].z === "top");
  const lbTop = Math.max(-1e9, ...tops.filter((i) => !units[i].moved && (units[i].id === "lb" || units[i].id === "logo")).map((i) => units[i].top));
  // QR-код стоит на месте; подпись, которая кончается ниже его верха, встаёт после него.
  const fix = tops.filter((i) => units[i].fixed).map((i) => units[i]);
  const tk0 = (x) => (x.inner ? 1e9 + ORDER[x.id] : !x.moved && (x.id === "hd" || x.id === "tp") ? Math.max(x.top, lbTop + 0.01) : x.top);
  const tk = (x) => (x.fixed || x.inner ? tk0(x) : Math.max(tk0(x), ...fix.filter((f) => x.bottom + gapB(x) > f.top).map((f) => f.top + 0.02)));
  let prev = -1;
  for (const i of tops.sort((a, b) => tk(units[a]) - tk(units[b]))) {
    const x = units[i], p = prev >= 0 ? units[prev] : null;
    const min = p ? p.bottom + dy[prev] + gapA(p) + gapB(x) : -1e9;
    dy[i] = x.fixed ? 0 : (x.inner ? (p ? min : frameTop + ZONE_GAPS.innerTop * H) : Math.max(x.top, min)) - x.top;
    prev = i;
  }
  // Нижняя зона: снизу вверх; заголовок вида «Подпись внизу» стоит ниже чтеца, как задумано в виде.
  const bots = idx.filter((i) => units[i].z === "bottom");
  const recB = Math.max(-1e9, ...bots.filter((i) => !units[i].moved && units[i].id === "rec").map((i) => units[i].bottom));
  // QR-код внизу («Настройки → QR-код») стоит на месте; подпись, которая начинается выше его низа, встаёт над ним.
  const fixB = bots.filter((i) => units[i].fixed).map((i) => units[i]);
  const bk0 = (x) => (x.inner ? -1e9 - ORDER[x.id] : !x.moved && x.id === "hd" ? Math.max(x.bottom, recB + 0.01) : x.bottom);
  const bk = (x) => (x.fixed || x.inner ? bk0(x) : Math.min(bk0(x), ...fixB.filter((f) => x.top - gapB(x) < f.bottom).map((f) => f.bottom - 0.02)));
  prev = -1;
  for (const i of bots.sort((a, b) => bk(units[b]) - bk(units[a]))) {
    const x = units[i], p = prev >= 0 ? units[prev] : null;
    const max = p ? p.top + dy[prev] - gapA(p) - gapB(x) : 1e9;
    dy[i] = x.fixed ? 0 : (x.inner ? (p ? max : frameTop + ZONE_GAPS.innerBottom * H) : Math.min(x.bottom, max)) - x.bottom;
    prev = i;
  }
  return dy;
}

/**
 * Середина логотипа по высоте кадра (доля), пока его не перенесли: своя высота из «Настройки → Логотип», но ниже
 * подписи суры, если та стоит у самого верха, и целиком на картинке, если у вида чёрные полосы.
 * labelTopY — верх подписи суры по виду (доля), когда она показана и стоит наверху, иначе null.
 */
export function logoDesignY(baseY, labelTopY, bars) {
  return Math.max(labelTopY !== null && labelTopY < 0.15 ? labelTopY + 0.085 : baseY, bars ? bars + 0.045 : 0);
}
/** Высокий кадр (9:16): только в нём у вида «окно» между своими полосами (Mi 2026-12-21, образец Shorts). */
export const WINDOW_MIN_ASPECT = 1.6;
/**
 * Чёрные полосы вида, доли высоты кадра: «окно» (barTop/barBottom/shade) только в высоком кадре, иначе одинаковые
 * полосы «Кинотитров» (bars). centerY — середина блока аята с переводом у вида с `center`. Тот же расчёт, что frameBars
 * в packages/shared/src/zones.ts.
 */
export function frameBars(d, W, H) {
  const bars = !!d && ((d.barTop ?? 0) > 0 || (d.barBottom ?? 0) > 0 || (d.shade ?? 0) > 0), win = bars && H / W >= WINDOW_MIN_ASPECT;
  if (win) {
    const edge = d.barEdge === "gold" || d.barEdge === "soft" ? d.barEdge : "hard";
    return { top: d.barTop ?? 0, bottom: d.barBottom ?? 0, shade: d.shade ?? 0, window: true, edge, centerY: d.centerY ?? 0.5 };
  }
  return { top: d?.bars ?? 0, bottom: d?.bars ?? 0, shade: 0, window: false, edge: "hard", centerY: bars ? 0.5 : d?.centerY ?? 0.5 };
}
/** Высота логотипа из «Настройки → Логотип», когда человек сам его не двигал: место угла, как его ставит ролик. */
export function logoBaseY(logo, frameH, logoH) {
  if (typeof logo.y === "number") return logo.y;
  return String(logo.corner || "").startsWith("bottom") ? (frameH - 160 - logoH / 2) / frameH : (120 + logoH / 2) / frameH;
}

// ---------- сноска «Источник» (Mi 2026-12-22) ----------
/** Вид сноски, те же числа, что в packages/shared/src/source-look.ts; строки приходят с сервера уже разложенными. */
export const SOURCE_LOOK = { family: "Golos Text", boldWeight: 700, textWeight: 500, lh: 1.21, gap: 4, color: "#FFFFFF", dim: "#E6E6E6", rule: { w: 96, h: 3, gap: 14 } };
/** Где стоит сноска: левый край и низ (px кадра); как sourcePlace там же. `k` — её размер, выбранный в редакторе (1 — обычный). */
export function sourcePlace(deco, W, H, k = 1) {
  const tall = H / W > 1.5, fb = frameBars(deco, W, H), low = tall ? 0.86 * H : 0.94 * H;
  return { x: Math.round(Math.min((W - 920) / 2, (W - (tall ? 780 : 920) * k) / 2)), bottom: Math.round(Math.min(low, fb.bottom > 0 ? (1 - fb.bottom) * H - 40 : low)) };
}
/** Тонкая линия над сноской: золотая у видов с золотыми линиями, у остальных белая. */
export const sourceRuleColor = (deco) => (deco?.color && ((deco.line ?? "none") !== "none" || deco.barEdge === "gold") ? deco.color : SOURCE_LOOK.color);
