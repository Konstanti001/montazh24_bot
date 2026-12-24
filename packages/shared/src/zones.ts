import { z } from "zod";

/**
 * Подписи кадра на едином экране Корана (Mi 2026-12-18: «все слои регулируются: тему, номер аята, чтеца, заголовок,
 * логотип можно перенести вверх или вниз»). Кадр делится на зоны: «top» — над аятом, «bottom» — под ним, «ayah» —
 * подпись суры и аята в одном блоке с аятом. Перенесённая человеком подпись помнит {z, y}: y — её верхний край в верхней
 * зоне и нижний в нижней (доля высоты кадра), null — встать вплотную к остальным со стороны аята.
 * Карточка вида на странице и настоящий кадр ролика раскладывают подписи одним и тем же проходом (`stackZones`):
 * страница — по измеренным строкам (zones.js рядом со страницей, тот же код), ролик — по размерам шрифтов.
 */
export const ZONE_KEYS = ["label", "head", "topic", "rec", "logo", "src"] as const;
export type ZoneKey = (typeof ZONE_KEYS)[number];
const SpotSchema = z.object({ z: z.enum(["top", "bottom", "ayah"]), y: z.number().min(0).max(1).nullable() });
export type ZoneSpot = z.infer<typeof SpotSchema>;
/** Сломанное место одной подписи отбрасывается само, остальные остаются. */
const spot = SpotSchema.optional().catch(undefined);
export const QuranZonesSchema = z.object({ label: spot, head: spot, topic: spot, rec: spot, logo: spot, src: spot });
export type QuranZones = z.infer<typeof QuranZonesSchema>;

/** Только осмысленные места: «у аята» бывает лишь у подписи суры; пустой объект — как без переносов. */
export function cleanZones(x: unknown): QuranZones | undefined {
  const r = QuranZonesSchema.safeParse(x && typeof x === "object" && !Array.isArray(x) ? x : {});
  if (!r.success) return undefined;
  const out: QuranZones = {};
  for (const k of ZONE_KEYS) {
    const s = r.data[k];
    if (!s || (s.z === "ayah" && k !== "label")) continue;
    out[k] = s.z === "ayah" ? { z: "ayah", y: null } : { z: s.z, y: s.y === null ? null : Math.round(s.y * 10000) / 10000 };
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Одна подпись для прохода: «lb» подпись суры, «logo» логотип, «hd» заголовок (с темой под ним и линией над ним) или
 * одна тема на его месте, «tp» тема, перенесённая отдельно, «rec» чтец, «ln» линия на своей высоте,
 * «src» сноска «Источник» (несколько строк, h — вся её высота).
 * top и bottom — её края в кадре (px от верха) вместе с тем, что висит на ней; h — высота её собственной строки
 * (от неё считаются просветы); moved — перенесена человеком; inner — перенесена кнопкой (встаёт вплотную).
 * «qr» — QR-код в верхнем углу (fixed): сам не двигается, подписи, которые на него наехали бы, встают под ним
 * (Mi 2026-12-21: код горизонтально, во всю ширину угла).
 */
export type ZoneUnit = { id: "lb" | "logo" | "hd" | "tp" | "rec" | "ln" | "src" | "qr"; z: "top" | "bottom"; moved?: boolean; inner?: boolean; fixed?: boolean; top: number; bottom: number; h: number };
const ORDER = { lb: 0, logo: 1, hd: 2, tp: 3, rec: 4, ln: 5, src: 6, qr: 7 } as const;
/** Просветы прохода (доли высоты строки подписи; у линии — доля высоты кадра; у QR — доля его высоты), одни и те же на карточке и в ролике. */
export const ZONE_GAPS = { logo: 0.16, line: 0.025, recBottom: 0.2, row: 0.42, innerTop: 0.08, innerBottom: 0.9, qr: 0.08, src: 0.16 } as const;

/**
 * Подписи одной зоны не наезжают друг на друга. В верхней зоне они встают столбиком сверху вниз, в нижней — снизу вверх.
 * Каждая стоит на своём месте (подпись суры и логотип раньше заголовка с темой; внизу заголовок ниже чтеца) или там,
 * куда её перенесли; перенесённая кнопкой встаёт вплотную к остальным со стороны аята. Если тесно, следующая
 * отодвигается на просвет. Возвращает сдвиг каждой подписи по вертикали (px, плюс — вниз), в порядке `units`.
 * Порядок `units` — как на карточке: lb, ln, hd, tp, logo, rec, src (при равных местах он решает, кто раньше).
 */
export function stackZones(units: readonly ZoneUnit[], H: number, frameTop = 0): number[] {
  const dy = units.map(() => 0);
  const gapB = (x: ZoneUnit) => (x.id === "logo" ? ZONE_GAPS.logo * x.h : x.id === "ln" ? ZONE_GAPS.line * H : x.z === "bottom" && x.id === "rec" ? ZONE_GAPS.recBottom * x.h : x.id === "src" ? ZONE_GAPS.src * x.h : ZONE_GAPS.row * x.h);
  const gapA = (x: ZoneUnit) => (x.id === "logo" ? ZONE_GAPS.logo * x.h : x.id === "qr" ? ZONE_GAPS.qr * x.h : 0);
  const idx = units.map((_, i) => i);
  // Верхняя зона: подпись суры и логотип по месту, заголовок с темой после них, перенесённые — куда их поставили.
  const tops = idx.filter((i) => units[i]!.z === "top");
  const lbTop = Math.max(-1e9, ...tops.filter((i) => !units[i]!.moved && (units[i]!.id === "lb" || units[i]!.id === "logo")).map((i) => units[i]!.top));
  // QR-код стоит на месте; подпись, которая кончается ниже его верха, встаёт после него.
  const fix = tops.filter((i) => units[i]!.fixed).map((i) => units[i]!);
  const tk0 = (x: ZoneUnit) => (x.inner ? 1e9 + ORDER[x.id] : !x.moved && (x.id === "hd" || x.id === "tp") ? Math.max(x.top, lbTop + 0.01) : x.top);
  const tk = (x: ZoneUnit) => (x.fixed || x.inner ? tk0(x) : Math.max(tk0(x), ...fix.filter((f) => x.bottom + gapB(x) > f.top).map((f) => f.top + 0.02)));
  let prev = -1;
  for (const i of tops.sort((a, b) => tk(units[a]!) - tk(units[b]!))) {
    const x = units[i]!, p = prev >= 0 ? units[prev]! : null;
    const min = p ? p.bottom + dy[prev]! + gapA(p) + gapB(x) : -1e9;
    dy[i] = x.fixed ? 0 : (x.inner ? (p ? min : frameTop + ZONE_GAPS.innerTop * H) : Math.max(x.top, min)) - x.top;
    prev = i;
  }
  // Нижняя зона: снизу вверх; заголовок вида «Подпись внизу» стоит ниже чтеца, как задумано в виде.
  const bots = idx.filter((i) => units[i]!.z === "bottom");
  const recB = Math.max(-1e9, ...bots.filter((i) => !units[i]!.moved && units[i]!.id === "rec").map((i) => units[i]!.bottom));
  // QR-код внизу («Настройки → QR-код») стоит на месте; подпись, которая начинается выше его низа, встаёт над ним.
  const fixB = bots.filter((i) => units[i]!.fixed).map((i) => units[i]!);
  const bk0 = (x: ZoneUnit) => (x.inner ? -1e9 - ORDER[x.id] : !x.moved && x.id === "hd" ? Math.max(x.bottom, recB + 0.01) : x.bottom);
  const bk = (x: ZoneUnit) => (x.fixed || x.inner ? bk0(x) : Math.min(bk0(x), ...fixB.filter((f) => x.top - gapB(x) < f.bottom).map((f) => f.bottom - 0.02)));
  prev = -1;
  for (const i of bots.sort((a, b) => bk(units[b]!) - bk(units[a]!))) {
    const x = units[i]!, p = prev >= 0 ? units[prev]! : null;
    const max = p ? p.top + dy[prev]! - gapA(p) - gapB(x) : 1e9;
    dy[i] = x.fixed ? 0 : (x.inner ? (p ? max : frameTop + ZONE_GAPS.innerBottom * H) : Math.min(x.bottom, max)) - x.bottom;
    prev = i;
  }
  return dy;
}

/**
 * Логотип стоит в столбике подписей, когда он на стандартном месте посередине кадра (свои x и y, x у середины):
 * так его ставит «Настройки → Логотип» по умолчанию. Логотип в углу или на своём месте из редактора стоит там же, где
 * всегда, и в столбик не входит. Тот же признак у карточки на странице (frame.js `logoInStack`).
 */
export function logoInStack(lg: { x?: number; y?: number } | null | undefined): boolean {
  return typeof lg?.x === "number" && typeof lg?.y === "number" && Math.abs(lg.x - 0.5) < 0.02;
}

/**
 * Середина логотипа по высоте кадра (доля), пока его не перенесли: своя высота из «Настройки → Логотип», но ниже
 * подписи суры, если та стоит у самого верха, и целиком на картинке, если у вида чёрные полосы.
 * labelTopY — верх подписи суры по виду (доля), когда она показана и стоит наверху, иначе null.
 */
export function logoDesignY(baseY: number, labelTopY: number | null, bars: number): number {
  return Math.max(labelTopY !== null && labelTopY < 0.15 ? labelTopY + 0.085 : baseY, bars ? bars + 0.045 : 0);
}

/** Высокий кадр (9:16): только в нём у вида «окно» между своими полосами (Mi 2026-12-21, образец Shorts). */
export const WINDOW_MIN_ASPECT = 1.6;
export type FrameBars = { top: number; bottom: number; shade: number; window: boolean; edge: "hard" | "gold" | "soft"; centerY: number };
/**
 * Чёрные полосы вида, доли высоты кадра. «Окно» (barTop/barBottom/shade) — только в высоком кадре: кнопки плеера Shorts
 * лежат на чёрном; в 4:5 и 1:1 у такого вида полос нет, кадр целиком. Иначе одинаковые полосы «Кинотитров» (bars).
 * centerY — середина блока аята с переводом (у вида с `center`): в окне своя (в 4:5 и 1:1 у вида с окном — середина
 * кадра), у вида без полос — середина кадра или место, на котором блок стоял, когда вид сохранили под новым именем.
 * Карточка (zones.js) и ролик (ass.ts) берут полосы отсюда; тест tests/quran-zones.test.mjs сверяет обе копии.
 */
export function frameBars(d: { bars?: number; barTop?: number; barBottom?: number; barEdge?: string; shade?: number; centerY?: number } | null | undefined, W: number, H: number): FrameBars {
  const bars = !!d && ((d.barTop ?? 0) > 0 || (d.barBottom ?? 0) > 0 || (d.shade ?? 0) > 0), win = bars && H / W >= WINDOW_MIN_ASPECT;
  if (win) {
    const edge = d!.barEdge === "gold" || d!.barEdge === "soft" ? d!.barEdge : "hard";
    return { top: d!.barTop ?? 0, bottom: d!.barBottom ?? 0, shade: d!.shade ?? 0, window: true, edge, centerY: d!.centerY ?? 0.5 };
  }
  return { top: d?.bars ?? 0, bottom: d?.bars ?? 0, shade: 0, window: false, edge: "hard", centerY: bars ? 0.5 : d?.centerY ?? 0.5 };
}

/** Высота логотипа из «Настройки → Логотип», когда человек сам его не двигал: место угла, как его ставит ролик (px кадра). */
export function logoBaseY(logo: { y?: number; corner?: string }, frameH: number, logoH: number): number {
  if (typeof logo.y === "number") return logo.y;
  return String(logo.corner || "").startsWith("bottom") ? (frameH - 160 - logoH / 2) / frameH : (120 + logoH / 2) / frameH;
}
