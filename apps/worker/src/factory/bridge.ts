/**
 * «Контент-завод» — отдельный модуль (Mi 2026-12-19: «чтобы легко было переписать именно эту ветку»). Всё, что он берёт
 * у остального бота, проходит через этот файл: поменялся бот — правится только здесь.
 */
import { isQfOnlyReciter, QURAN_RECITERS } from "@montazher/shared";
import type { Env } from "../env.ts";
import { getJob } from "../lib/db.ts";
import { cancelJob } from "../lib/job-cancel.ts";
import { ownRecitersFor } from "../lib/own-reciters.ts";
import { qfConfigured } from "../lib/quran.ts";
import { presign } from "../lib/r2.ts";
export type { Env, RenderMessage } from "../env.ts";
export { getUser, isAdmin, isOwner, lastReciter, type UserRow } from "../lib/db.ts";
export { findQuotes } from "../lib/tafsir-quotes.ts";
export { fetchAyahs, fetchTafsir, QuranError, sha16 } from "../lib/quran.ts";
/** «Автомонтаж»: тред собирает ролик тем же кодом, что страница «Reels Коран» по кнопке «Смонтировать». */
export { renderQuran } from "../api/quran.ts";
/** «Перевод и тафсир голосом» треда: тот же диктор и те же записи, что на странице «Reels Коран», и голос «Настройки голоса». */
export { recitationSec, voiceTafsir, voiceTranslation, type NotVoiced, type Voiced } from "../api/quran.ts";
export { loadVoicePrefs } from "../api/text-reels.ts";
export { elevenPlan, planErrorText } from "../lib/eleven-plan.ts";
export { arHadith, namedHadiths, sahihHadiths } from "../lib/hadith.ts";
export { hmacSha256, safeEqual, toHex } from "../lib/crypto.ts";
export { webLinkTo, webOwner, webPassFromLink, webPassUser } from "../lib/webpass.ts";
export { Telegram } from "../lib/telegram.ts";
export { addSubtopic, subtopicEdits, themeNames } from "../lib/themes.ts";
/** «Паспорт ролика» follows the tafsir under a reel of «Коран по темам» until the reel is out. */
export { syncTopicDalil } from "../lib/topic-dalil.ts";
/** «Библиотека тафсиров»: место, которое владелец отправил в ролик, и соседние места к тем же аятам. */
export { countUses, libraryPlace, placeNo, searchLibrary, type LibraryCard } from "../lib/tafsir-library.ts";
export { meaningMedia } from "../lib/stock-meaning.ts";
/** Кадры, которые человек выбрал сам: из «Мои фото» и со стоков. */
export { parsePicked, type PickedFrame } from "../lib/drafts.ts";
export { photoViews, saveStockPhoto, stockLinkExpires } from "../lib/photos.ts";
/** Очередь публикаций (Mi 2026-12-22): смонтированный пост встаёт в неё сам, время выхода — из настроек треда. */
export { enqueue as queueReel, itemReady, laneChanged, putLane, queueSummary, refuseHeld, syncQueue } from "../lib/publish-queue.ts";
/** Описание, которое владелец поправил в «Публикациях» у одного ролика: с нынешним именем чтеца. */
export { ownWords } from "../lib/publish-reciter.ts";
/** Готовый файл ролика для страницы: ссылка живёт шесть часов, как в «Публикациях». */
export const reelUrl = (env: Env, key: string): Promise<string> => presign(env, key, "GET", 6 * 3600);
/** «Отменить сборку» ролика, который тред собирает заново. */
export const stopJob = async (env: Env, jobId: string): Promise<void> => { const j = await getJob(env, jobId); if (j) await cancelJob(env, j); };
export { JOB_POST, postValues, quranPost, reciterNow, reelTafsir, reelTitle, topicBookNames, type PostText, type ReelJob } from "../lib/publish-caption.ts";
/** «Название и описание роликов» треда: вставки те же, что в «Шаблоне описания» «Публикаций». */
export { cleanTemplate, cleanTitle, TEMPLATE_MAX, templateOf, THREAD_TEXT_FIELDS, TITLE_FIELDS, TITLE_MAX, TOPICS_TITLE } from "../lib/publish-template.ts";
export { PublishError } from "../lib/publish-types.ts";
/** Канал YouTube, куда уходят ролики: имя и картинка для показа «Как в YouTube». */
export { channelCard, postPreviews, postTexts } from "../lib/publish.ts";
/** «Пробный ролик»: куда его можно отправить, отправка на выбранные площадки, ссылки и «Удалить» на странице треда. */
export { PLATFORMS, type Platform } from "../lib/publish.ts";
export { addTrial, deleteTrial, lookTrial, sendTrialTo, trialOut, type TrialJob, type TrialNo, type TrialPlace, type TrialPost } from "../lib/publish-trial.ts";

/**
 * «Чтец из нашего списка» (Mi 2026-12-23) для нового треда: свои чтецы целыми сурами и встроенные, как в «Кто читает».
 * Своих записей отдельных аятов здесь нет: тред идёт по Корану подряд, запись читает только свои аяты.
 */
export async function reciterList(env: Env): Promise<{ id: string; title: string; own?: true; surahs?: number }[]> {
  const own = await ownRecitersFor(env, true).catch(() => []);
  return [
    ...own.map((r) => ({ id: r.id, title: r.title, own: true as const, surahs: r.surahs.length })),
    ...Object.entries(QURAN_RECITERS).filter(([id]) => !isQfOnlyReciter(id) || qfConfigured(env)).map(([id, title]) => ({ id, title })),
  ];
}
export { isReciterId } from "@montazher/shared";

/** Where the notebook of «Цитаты из тафсиров» is kept (the same file the tafsir page reads). */
export const notebookKey = (uid: number) => `users/${uid}/quran/notebook.json`;

