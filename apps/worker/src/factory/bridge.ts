/**
 * «Контент-завод» — отдельный модуль (Mi 2026-12-19: «чтобы легко было переписать именно эту ветку»). Всё, что он берёт
 * у остального бота, проходит через этот файл: поменялся бот — правится только здесь.
 */
export type { Env, RenderMessage } from "../env.ts";
export { getUser, isOwner, lastReciter, type UserRow } from "../lib/db.ts";
export { findQuotes } from "../lib/tafsir-quotes.ts";
export { fetchAyahs, QuranError } from "../lib/quran.ts";
export { namedHadiths, sahihHadiths } from "../lib/hadith.ts";
export { hmacSha256, safeEqual, toHex } from "../lib/crypto.ts";
export { webLinkTo, webOwner, webPassFromLink, webPassUser } from "../lib/webpass.ts";
export { Telegram } from "../lib/telegram.ts";
export { addSubtopic, subtopicEdits, themeNames } from "../lib/themes.ts";
/** «Библиотека тафсиров»: место, которое владелец отправил в ролик, и соседние места к тем же аятам. */
export { countUses, libraryPlace, placeNo, searchLibrary, type LibraryCard } from "../lib/tafsir-library.ts";
export { meaningMedia } from "../lib/stock-meaning.ts";
/** Очередь публикаций (Mi 2026-12-22): смонтированный пост встаёт в неё сам, время выхода — из настроек треда. */
export { enqueue as queueReel, laneChanged, putLane, queueSummary } from "../lib/publish-queue.ts";
export { reelTitle } from "../lib/publish-caption.ts";

/** Where the notebook of «Цитаты из тафсиров» is kept (the same file the tafsir page reads). */
export const notebookKey = (uid: number) => `users/${uid}/quran/notebook.json`;

