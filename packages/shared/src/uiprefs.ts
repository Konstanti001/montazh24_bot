import { z } from "zod";
import { VOICES } from "./brandbook.ts";
import { PaletteSchema } from "./motion.ts";
import { QrStyleSchema } from "./qrstyle.ts";
import { STOCK_SOURCE_IDS } from "./stock.ts";

/** A field that is wrong is dropped on its own, the rest is kept. */
const opt = <T extends z.ZodType>(s: T) => s.optional().catch(undefined);

/**
 * What a branch page looked like when the user left it: control id → its value. Only plain values, short keys and
 * a limited count, so the page can put them back; the render itself is still checked by the brandbook schema.
 */
const PageBag = z.record(z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,39}$/), z.union([z.string().max(600), z.number().finite(), z.boolean()]))
  .refine((o) => Object.keys(o).length <= 80);

/**
 * «Видео → Reels» и «Текст или аудио → Reels»: the choices on the two pages (restored the next time) and the
 * settings that moved to «⚙ Настройки» (stock source, voice of the translation, colours of motion graphics).
 * Titles, names and texts of a reel are not kept.
 */
export const UiPrefsSchema = z.object({
  video: opt(PageBag),
  text: opt(PageBag),
  stockSource: opt(z.enum(STOCK_SOURCE_IDS)),
  dubVoice: opt(z.enum(VOICES.filter((v) => v !== "none") as [string, ...string[]])),
  motionPalette: opt(PaletteSchema),
  /**
   * Прежняя общая галочка «Автоподбор» из «Настройки → Стоки» (Mi 2026-12-20). С 2026-12-24 «Подбор кадров по смыслу»
   * стоит в плашке «Фон», свой у раздела и у каждого треда (`byMeaning` в quranprefs.ts); снятая тогда галочка значит
   * только «выключен, пока переключатель не трогали».
   */
  autoPick: opt(z.boolean()),
  /** «Настройки → QR-код» (Mi 2026-12-21): вид, размер, место, строки, подпись и шрифты QR-кода в роликах Корана. */
  qr: opt(QrStyleSchema),
});
export type UiPrefs = z.infer<typeof UiPrefsSchema>;

export function parseUiPrefs(x: unknown): UiPrefs {
  const r = UiPrefsSchema.safeParse(x && typeof x === "object" && !Array.isArray(x) ? x : {});
  if (!r.success) return {};
  return Object.fromEntries(Object.entries(r.data).filter(([, v]) => v !== undefined)) as UiPrefs;
}

/** A partial save: only the keys that came are replaced. */
export function mergeUiPrefs(old: UiPrefs, patch: unknown): UiPrefs {
  const p = patch && typeof patch === "object" && !Array.isArray(patch) ? (patch as Record<string, unknown>) : {};
  const keys = Object.keys(UiPrefsSchema.shape);
  return parseUiPrefs({ ...old, ...Object.fromEntries(Object.entries(p).filter(([k]) => keys.includes(k))) });
}
