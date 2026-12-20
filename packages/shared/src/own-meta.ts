import { SURAH_AYAHS, SURAH_NAMES } from "./quran.ts";
import { SURAH_NAMES_AR, SURAH_NAMES_EN } from "./own-reciters.ts";

/**
 * Данные записей своего чтеца (Mi 2026-12-20): как подписан каждый файл суры (название, кто читает, альбом) и какая
 * у него обложка. Админ задаёт это один раз на всего чтеца, и оно расходится по всем сурам: в MP3, который скачивается
 * из админки, в MP3 от бота и в «Кто читает». Название можно поправить у отдельной суры.
 */

export const OWN_META_LANGS = ["ru", "ar", "en"] as const;
export type OwnMetaLang = (typeof OWN_META_LANGS)[number];
/** How a surah's file is titled: «Аль-Бакара», «2. Аль-Бакара», «Сура 2 · Аль-Бакара», or what the file itself said. */
export const OWN_TITLE_FORMS = ["name", "num", "sura", "file"] as const;
export type OwnTitleForm = (typeof OWN_TITLE_FORMS)[number];
/** Cover of every surah: ours («Дорожка» with the surah's name, Mi 2026-12-17), one picture for all, each file's own, none. */
export const OWN_COVER_MODES = ["ours", "one", "files", ""] as const;
export type OwnCoverMode = (typeof OWN_COVER_MODES)[number];

export const isOwnMetaLang = (x: unknown): x is OwnMetaLang => OWN_META_LANGS.includes(x as OwnMetaLang);
export const isOwnTitleForm = (x: unknown): x is OwnTitleForm => OWN_TITLE_FORMS.includes(x as OwnTitleForm);
export const isOwnCoverMode = (x: unknown): x is OwnCoverMode => OWN_COVER_MODES.includes(x as OwnCoverMode);

/** English names as alquran.cloud spells them, made easier to read: «Al-Faatiha» → «Al-Fatiha». */
function englishName(i: number): string {
  if (i === 2) return "Al Imran";
  return SURAH_NAMES_EN[i]!.replace(/aa/gi, (m) => m[0]!).replace(/oo/g, "u").replace(/ee/g, "i");
}

/** The surah's name in the language of the captions. */
export function surahNameIn(lang: OwnMetaLang, surah: number): string {
  const i = surah - 1;
  if (i < 0 || i >= 114) return String(surah);
  return lang === "ar" ? SURAH_NAMES_AR[i]! : lang === "en" ? englishName(i) : SURAH_NAMES[i]!;
}

/** «Сура 2 · 286 аятов» over the name on our cover. */
export function surahCoverLabel(lang: OwnMetaLang, surah: number): string {
  const n: number = SURAH_AYAHS[surah - 1] ?? 0;
  if (lang === "en") return `Surah ${surah} · ${n} ${n === 1 ? "ayah" : "ayahs"}`;
  if (lang === "ar") return `سورة ${surah} · ${n} آية`;
  const w = n % 10 === 1 && n % 100 !== 11 ? "аят" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "аята" : "аятов";
  return `Сура ${surah} · ${n} ${w}`;
}

export interface OwnTitleInput {
  surah: number;
  lang: OwnMetaLang;
  form: OwnTitleForm;
  /** The admin's own title for this one surah ("" — none). */
  custom?: string;
  /** What the file's tag said. */
  fileTitle?: string;
}

/** The title a surah's file carries. */
export function ownSurahTitle(t: OwnTitleInput): string {
  if (t.custom?.trim()) return t.custom.trim();
  if (t.form === "file" && t.fileTitle?.trim()) return t.fileTitle.trim();
  const name = surahNameIn(t.lang, t.surah);
  if (t.form === "num") return `${t.surah}. ${name}`;
  if (t.form === "sura") return t.lang === "ar" ? `سورة ${name}` : t.lang === "en" ? `Surah ${t.surah} · ${name}` : `Сура ${t.surah} · ${name}`;
  return name;
}

export interface OwnNames { ru: string; ar: string; en: string }

/** Who reads, in the language of the captions (Russian when that one is not written). */
export const ownArtist = (n: OwnNames, lang: OwnMetaLang) => (n[lang] || n.ru || n.en || n.ar).trim();

export const OWN_ALBUM_DEFAULT: Record<OwnMetaLang, string> = { ru: "Коран", ar: "القرآن الكريم", en: "The Holy Quran" };
export const ownAlbum = (album: string, lang: OwnMetaLang) => album.trim() || OWN_ALBUM_DEFAULT[lang];

/** A file name for saving: «002 Аль-Бакара — Мишари Рашид.mp3». */
export function ownFileName(surah: number, title: string, artist: string, ext = "mp3"): string {
  const base = `${String(surah).padStart(3, "0")} ${title}${artist ? ` — ${artist}` : ""}`.replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim();
  return `${base.slice(0, 120)}.${ext}`;
}
