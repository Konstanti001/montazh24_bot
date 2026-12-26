import { Hono } from "hono";
import {
  estimateSeconds, isQuoteBook, dalilBooks, topicDalil, type ShownTafsir, ANALYSIS_BOOKS, ANALYSIS_BOOKS_DEFAULT, ANALYSIS_MAX_BOOKS, ANALYSIS_PROMPT_DEFAULT, ANALYSIS_PROMPT_MAX, analysisBookInfo, analysisBooks, analysisPrompt, tafsirBookLine, tafsirBookWhen, TAFSIR_BOOK_NOTES, NotebookSchema, dalilSources, reelSourceCaption, newDalilId, isQuoteMode, type QuranRange, LISTED_BOOKS, QUOTE_BOOKS_DEFAULT, QUOTE_MODES, QUOTE_TAGS, MAX_TAFSIR_CHARS, TAFSIR_GAP_SEC, restSpeed, ttsErrorText, ttsParallel, ttsPiece, VoicePrefsSchema,
  EVERYAYAH_FOLDERS, parseQuranPrefs, newcomerDefaults, withUserPinFrames, checkRanges, MAX_QURAN_AYAHS, QURAN_REEL_MAX_SEC, QURAN_REEL_SLACK, parseTextReelSpec, patchBrandbook, arabicWords, qfWordTimes, isQfOnlyReciter, QF_WORD_RECITERS, QURAN_RECITERS, QURAN_TAFSIRS, QURAN_TRANSLATIONS, tafsirLang, themesFor, quranEstimateSec, SENTENCE_WORDS, splitUnit, type JoinedMember, mergeJoinedAyahs, previewTimeline, bareArabic, kulievAudioUrl,
  SHOT_TRANSITIONS, QURAN_TRANSITIONS, PICTURE_GRADES, SHOT_FITS, SLOW_MOTIONS, STOCK_THEMES, SURAH_AYAHS, SURAH_NAMES, PHOTO_MOTIONS, globalAyah,
  frameBars, frameSize,
  basmalaBefore, ourRecTitle, type Brandbook, type QuranAyah, type QuranReciter, type QuranTafsir, type QuranTranslation, type TextReelSpec, type TextStyle,
} from "@montazher/shared";
import type { Env } from "../env.ts";
import { autoPickFor, cleanTitle, consumeRender, isAdmin, isOwner, quranExtras, readUiPrefs, tafsirLib, type UserRow } from "../lib/db.ts";
import { MAX_TRANSLATE_CHARS, TranslateError, translateParts, translateTafsir } from "../lib/tafsir-translate.ts";
import { findQuotes, quotesAllowed } from "../lib/tafsir-quotes.ts";
import { keepTranslation } from "../lib/tafsir-library.ts";
import { analysisPromptKey, makeAnalysis } from "../lib/ayah-analysis.ts";
import { saveDalil } from "../lib/dalil.ts";
import { quranTitle } from "../lib/publish-caption.ts";
export { quranTitle } from "../lib/publish-caption.ts";
import { logEvent } from "../lib/events.ts";
import {
  ayahSeconds, countAyahs, mp3Seconds, fetchAyahs, fetchTafsir, fetchTafsirText, qcache, rangeKeys, recitationKey, istiadhaKey, sha16, tafsirOwnKey, tafsirPlan, translationPlan,
  hasWordTimes, qfAyahWords, qfCheck, qfConfigured, qfWordsCheck, QuranError, quranEnabled, type TafsirPiece,
} from "../lib/quran.ts";
import { addTrace, draftProject, findProject, numberProject, parsePicked, projectNo, updateState, type PickedFrame, type ProjectRef } from "../lib/drafts.ts";
import { loadSay, prepareSay, SayError, saidText, saveSay, type SayBy } from "../lib/say-text.ts";
import { photoViews, saveStockPhoto, stockLinkExpires } from "../lib/photos.ts";
import { keys, presign } from "../lib/r2.ts";
import { recHasMp3, recMp3Link } from "../lib/rec-mp3.ts";
import { shortenText, stockMedia, ttsKeys } from "../lib/textreels.ts";
import { meaningMedia, threadTaken } from "../lib/stock-meaning.ts";
import { placedMedia } from "../lib/placed-media.ts";
import { quranStock, sharedShots } from "../lib/stock-shared.ts";
import { Telegram } from "../lib/telegram.ts";
import { dropUserQuranLook, getTextStyle, listMyLooks, QURAN_LOOK_KEY, quranStandardLook, saveUserQuranLook, STD_LOOK_ID, userQuranLooks } from "../lib/textstyle.ts";
import { ownAyahJoins, ownMissingSurahs, ownReciterTitle, ownRecitersFor } from "../lib/own-reciters.ts";
import { addToCollection, colOut, colReciter, colReciterEntry, deleteColItem, listCollection, renameTheme, saveSubtopics, subtopicEdits, themeNames, themesEditor, themesEnabled, type ColRow } from "../lib/themes.ts";
import {
  acceptRecs, checkBatch, cleanBatchFiles, cleanName, cleanTitle as cleanRecTitle, createBatch, deleteRec, getRec, REC_COVER_MAX, recCompare, recCoverKey, recEnabled, recLook, recReciter,
  recRecitersFor, recView, MARKED_TEXT, oursRecs, recMarked, recRanges, removeRecs, renameRecs, hiddenList, reviewList, runRec, startRec, uploadedRec, type RecRow,
} from "../lib/recordings.ts";
import { allSubtopics, ayahTopics, bannedMedia, cleanCutOpts, cleanRecRanges, cleanThemeSource, isRecReciter, recMissing, recRangesLabel, RUKU_COUNT, RUKU_ORDER, subtopicsOfRuku, themeOf, ZUH_BASE, ZUHAYLI_COUNT } from "@montazher/shared";
import { AyahFadeSchema, ayahFirstStyle, ayahGapFor, ayahIsMain, fontInfo, isOwnReciter, isReciterId, QURAN_RECITERS_AR, type BuiltinReciter, LABEL_DECOR, LABEL_DECOR_FORMATS, labelDecorLook, LABEL_FORMATS, LABEL_ORNAMENTS, parseTextStyle, pinLook, QURAN_PIN_LOOKS, stockHost, type LabelFormat } from "@montazher/shared";
import { frameId, readPlaced, readRefused, readTurns, REEL_PLACED, STOCK_SOURCE_IDS, STOCK_TOPICS, STOCK_UNFIT, type StockSource, TRANSLATION_PLACE_Y, JUZ_STARTS, MEDINAN_SURAHS, QR_WHEN, qrStyleOf, SURAH_NAMES_AR, type QrWhen } from "@montazher/shared";
import { cleanZones, FONT_ADV, PIN_PREFIX, pinPreview, QURAN_AR_PICKS, QURAN_AYAH_FONT_PX, QURAN_STD_CARD, QURAN_TR_PICKS, QURAN_TR_PX, quranLookFonts, quranLookTr, quranStdCardStyle, type LookFont } from "@montazher/shared";
import { cleanSay, MAX_SAY_CHARS, plainSay, SAY_PAUSES, SAY_TAGS, sayBlocks, sayDiff, tafsirShown } from "@montazher/shared";
import { textBrandbook } from "./text-reels.ts";

/**
 * The lines under a tafsir on the tafsir page (Mi 2026-12-20): what its name means and when it was written, then why
 * the book stands out. The page's title already carries the book's name, so the first line does not repeat it.
 */
function bookAbout(id: string, about: string | undefined): { sub?: string; about?: string } {
  const n = TAFSIR_BOOK_NOTES[id];
  if (!n) return about ? { about } : {};
  const sub = n.meaning ? `«${n.meaning}»${n.when ? `, ${tafsirBookWhen(n.when)}` : ""}` : n.name;
  return { sub, about: n.fame };
}

type Ctx = { Bindings: Env; Variables: { user: UserRow } };

/**
 * A tafsir this user may open: the ones open to all who have the tafsir page, and the library in trial (classical
 * Arabic tafsirs, hadiths to the ayah; Mi 2026-12-19) only for Mi (`tafsirLib`).
 */
function tafsirAllowed(env: Env, user: UserRow, slug: unknown): slug is QuranTafsir {
  if (typeof slug !== "string" || !(slug in QURAN_TAFSIRS)) return false;
  return QURAN_TAFSIRS[slug as QuranTafsir].access === "all" || tafsirLib(env, user);
}

/**
 * «Коран → Reels» (trial). The ayahs, translations and tafsirs come from the source as they are;
 * nothing here writes or changes them. The job is a text reel whose voice is the reciter.
 */
export const quran = new Hono<Ctx>();

quran.use("*", async (c, next) => {
  if (!quranEnabled(c.env, c.get("user").id)) return c.json({ error: "not_enabled" }, 403);
  await next();
});

/**
 * The translation read aloud and the tafsir are in trial (Mi 2026-12-13): only admins and the users an admin gave
 * access to in the admin panel. Their paid parts (voicing, AI summary, own recording) are closed to the rest.
 */
quran.use("/tafsir/*", async (c, next) => {
  if (!quranExtras(c.env, c.get("user"))) return c.json({ error: "no_extras" }, 403);
  await next();
});
quran.use("/translation/voice", async (c, next) => {
  if (!quranExtras(c.env, c.get("user"))) return c.json({ error: "no_extras" }, 403);
  await next();
});

quran.onError((e, c) => {
  if (e instanceof QuranError) return c.json({ error: e.code, detail: e.message !== e.code ? e.message : undefined }, e.status);
  console.error("quran", e);
  return c.json({ error: "internal", detail: String((e as Error).message ?? e).slice(0, 300) }, 500);
});

async function readPrefs(env: Env, userId: number) {
  const row = await env.DB.prepare(`SELECT quran_prefs FROM users WHERE id = ?`).bind(userId).first<{ quran_prefs: string | null }>();
  // Новый человек (ничего ещё не выбирал) начинает со стандарта, который задал админ (Mi 2026-12-15).
  if (!row?.quran_prefs) return newcomerPrefs(env);
  try { return parseQuranPrefs(JSON.parse(row.quran_prefs)); } catch { return {}; }
}

/** Where the admin's standard for newcomers is kept: one small JSON in R2, read for a user's first visit only. */
const DEFAULTS_KEY = "config/quran-defaults.json";
async function newcomerPrefs(env: Env) {
  try {
    const obj = await env.BUCKET.get(DEFAULTS_KEY);
    return obj ? parseQuranPrefs(await obj.json()) : {};
  } catch { return {}; }
}

/**
 * «Мои настройки — стандарт для новых» (admins, menu «⋮»): the admin's own saved choice, without the personal parts and
 * with the translation as text only (`newcomerDefaults`), becomes what a new user's page opens with.
 */
quran.post("/defaults", async (c) => {
  const user = c.get("user");
  if (!isAdmin(c.env, user.id)) return c.json({ error: "forbidden" }, 403);
  // What the page shows now (sent by it), else the admin's last saved choice.
  const sent = await c.req.json().catch(() => null);
  let mine = sent ? parseQuranPrefs(sent) : {};
  if (!Object.keys(mine).length) {
    const own = await c.env.DB.prepare(`SELECT quran_prefs FROM users WHERE id = ?`).bind(user.id).first<{ quran_prefs: string | null }>();
    try { mine = parseQuranPrefs(own?.quran_prefs ? JSON.parse(own.quran_prefs) : null); } catch { mine = {}; }
  }
  const defaults = newcomerDefaults(mine);
  await c.env.BUCKET.put(DEFAULTS_KEY, JSON.stringify({ ...defaults }), { httpMetadata: { contentType: "application/json" }, customMetadata: { by: String(user.id), at: new Date().toISOString() } });
  return c.json({ ok: true, defaults });
});

/**
 * The project the page works in: the one asked for (`?project=`, from «Мои проекты»), or the section's draft.
 * A new draft starts with the user's last choice; an old project without a saved choice takes it from its last version.
 */
async function pageProject(env: Env, userId: number, asked: string | undefined, mine?: ReturnType<typeof readPrefs>): Promise<ProjectRef> {
  const p = asked ? await findProject(env, userId, "quran", asked) : null;
  if (p) {
    if (!p.state.prefs) p.state.prefs = await prefsFromLastJob(env, p.id);
    if (!p.state.picked) p.state.picked = await pickedFromLastJob(env, p.id);
    return p;
  }
  const d = await draftProject(env, userId, "quran", "Коран");
  // Последний выбор человека, если /config его уже читает (тот же запрос, не второй раз).
  if (!d.state.prefs) d.state.prefs = mine ? structuredClone(await mine) : await readPrefs(env, userId);
  return d;
}

/** The choice of a project built before projects kept it: what its last version was made with. */
async function prefsFromLastJob(env: Env, projectId: string) {
  const j = await env.DB.prepare(`SELECT text_spec FROM jobs WHERE project_id = ? ORDER BY created_at DESC LIMIT 1`).bind(projectId).first<{ text_spec: string | null }>();
  try {
    const q = (JSON.parse(j?.text_spec ?? "null") as { quran?: { ranges?: unknown; reciter?: unknown; translation?: unknown; basmala?: unknown; istiadha?: unknown; show?: unknown; read?: unknown } } | null)?.quran;
    if (!q) return undefined;
    return parseQuranPrefs({ rows: q.ranges, reciter: q.reciter, translation: q.translation, basmala: q.basmala, istiadha: q.istiadha, show: q.show, read: q.read });
  } catch { return undefined; }
}

/** The frames a project built before frames were kept was made with: those of its last version. */
async function pickedFromLastJob(env: Env, projectId: string): Promise<PickedFrame[] | undefined> {
  const j = await env.DB.prepare(`SELECT text_spec FROM jobs WHERE project_id = ? ORDER BY created_at DESC LIMIT 1`).bind(projectId).first<{ text_spec: string | null }>();
  try { return parsePicked((JSON.parse(j?.text_spec ?? "null") as { visuals?: { picked?: unknown } } | null)?.visuals?.picked); } catch { return undefined; }
}

/**
 * The project for the page. Its picked frames come with links to show them: a photo (the user's, or a copy kept
 * for the project) gets a fresh link; one that is gone is left out.
 */
async function projectOut(env: Env, userId: number, p: ProjectRef) {
  const picked = p.state.picked ?? [];
  const views = await photoViews(env, userId, picked.flatMap((x) => ("photo" in x ? [x.photo] : [])));
  return {
    id: p.id, no: projectNo(p.num, "quran"), title: p.title, built: p.built, heard: p.state.heard ?? [], voices: p.state.voices ?? [],
    picked: picked.flatMap((x): Record<string, unknown>[] => {
      if (!("photo" in x)) return [x];
      const v = views.get(x.photo);
      return v ? [{ photo: x.photo, type: v.type, url: v.url, thumb: v.thumb }] : [];
    }),
  };
}

/**
 * After a build: the project keeps the frames it was made with, so «Открыть и изменить» opens with the same
 * background. A stock photo whose link expires (Pixabay) is copied into storage for the project once.
 */
async function keepFrames(env: Env, userId: number, projectId: string, sent: PickedFrame[]): Promise<void> {
  const p = await findProject(env, userId, "quran", projectId);
  if (!p) return;
  // The page's own list has the previews; the one sent to build is the order that counts.
  const known = new Map((p.state.picked ?? []).map((x) => ["photo" in x ? `p:${x.photo}` : x.url, x] as const));
  const out: PickedFrame[] = [];
  for (const x of sent) {
    const k = "photo" in x ? `p:${x.photo}` : x.url;
    const full = known.get(k) ?? x;
    if (!("photo" in full) && stockLinkExpires(full.url)) {
      const saved = await saveStockPhoto(env, userId, { url: full.url, type: full.type, thumb: full.thumb }, fetch, projectId).catch((e) => { console.error("keep frame failed", e); return null; });
      out.push(saved ? { photo: saved.id, type: full.type } : full);
    } else out.push(full);
  }
  await updateState(env, userId, "quran", projectId, (s) => ({ ...s, picked: out }));
}

quran.put("/default-look", async (c) => {
  const user = c.get("user");
  if (!isAdmin(c.env, user.id)) return c.json({ error: "forbidden" }, 403);
  const b = await c.req.json<{ lookId?: unknown }>().catch(() => ({} as { lookId?: unknown }));
  // Вид ленты берётся таким, каким его отредактировал этот админ.
  const edited = cardLook(b.lookId) ? (await userQuranLooks(c.env, user.id)).get(String(b.lookId).slice(PIN_PREFIX.length)) : undefined;
  const style = edited ?? (await lookFor(c.env, user.id, b.lookId));
  if (!style) return c.json({ error: "no_style", message: "Стиль не найден" }, 400);
  await c.env.BUCKET.put(QURAN_LOOK_KEY, JSON.stringify({ ...style, styleId: "" }), { httpMetadata: { contentType: "application/json" } });
  return c.json({ ok: true });
});

/**
 * «Мои стили» карточками в ленте видов единого экрана (Mi 2026-12-20: «мои стили тоже должны находиться в списке и
 * отображаться… здесь было бы удобно сравнить»): у каждого сохранённого стиля и у «Последнего варианта» (стиль, оставленный
 * в редакторе) — то, что нужно странице, чтобы нарисовать текст карточки, как его соберёт ролик (`pinPreview`).
 */
async function ownLooksOut(env: Env, userId: number, looks?: Awaited<ReturnType<typeof listMyLooks>>) {
  const [list, current] = await Promise.all([looks ? Promise.resolve(looks) : listMyLooks(env, userId), getTextStyle(env, userId)]);
  const pv = (st: TextStyle) => { try { return pinPreview(st); } catch { return null; } };
  return {
    // Стиль, открытый в редакторе с ещё не сохранёнными правками, рисуется с правками: так его возьмёт ролик (lookFor).
    looks: list.map((l) => ({ id: l.id, name: l.name, pv: pv(current?.styleId === `my:${l.id}` ? current : l.style) })),
    lastPv: current ? pv(current) : null,
  };
}

/**
 * Готовые виды — уже стили пользователя (Mi 2026-12-24: «он их может менять… как он их отредактировал, так они и
 * сохраняются»). Правки из редактора стиля сохраняются в самом виде, только у этого человека; `DELETE` — «Вернуть
 * исходный вид». Ролик берёт стиль, который прислала страница (`lookStyle`), поэтому собранные ролики и запущенные треды
 * «Контент-завода» с их шаблоном от новой правки не меняются.
 */
quran.put("/looks/:id", async (c) => {
  const id = c.req.param("id");
  if (!cardLook(PIN_PREFIX + id)) return c.json({ error: "no_look" }, 404);
  const style = parseTextStyle((await c.req.json<{ style?: unknown }>().catch(() => ({ style: undefined }))).style);
  if (!style) return c.json({ error: "bad_style" }, 400);
  await saveUserQuranLook(c.env, c.get("user").id, id, style);
  return c.json({ ok: true, style, pv: pinPreview(style) });
});
quran.delete("/looks/:id", async (c) => {
  const id = c.req.param("id");
  if (!cardLook(PIN_PREFIX + id)) return c.json({ error: "no_look" }, 404);
  await dropUserQuranLook(c.env, c.get("user").id, id);
  return c.json({ ok: true });
});

quran.get("/own-looks", async (c) => c.json(await ownLooksOut(c.env, c.get("user").id)));

quran.get("/config", async (c) => {
  const user = c.get("user");
  // Независимые чтения базы и хранилища идут разом, а не одно за другим (Mi 2026-12-21: «грузится по 2–3 секунды»):
  // раньше экран ждал около десяти обращений подряд.
  const ownLooks = ownLooksOut(c.env, user.id);
  const ownRecs = ownRecitersFor(c.env, isAdmin(c.env, user.id));
  const recRecs = recEnabled(c.env, user.id) ? recRecitersFor(c.env, user.id) : Promise.resolve([]);
  const stdLook = quranStandardLook(c.env), autoPick = autoPickFor(c.env, user.id), editedLooks = userQuranLooks(c.env, user.id);
  // «Настройки → QR-код» (Mi 2026-12-21): вид кода на карточке — тот же, что в ролике.
  const qrOpen = Boolean(quotesAllowed(c.env, user) && c.env.ANTHROPIC_API_KEY);
  const qrUi = qrOpen ? readUiPrefs(c.env, user.id) : Promise.resolve(null);
  // Отказ одного из них виден в общем Promise.all ниже; здесь только чтобы он не числился «без обработчика».
  for (const p of [ownLooks, ownRecs, recRecs, stdLook, autoPick, qrUi, editedLooks]) p.catch(() => {});
  const minePrefs = readPrefs(c.env, user.id);
  const [project, mine] = await Promise.all([pageProject(c.env, user.id, c.req.query("project") || undefined, minePrefs), minePrefs]);
  const prefs = withUserPinFrames(parseQuranPrefs(project.state.prefs), mine);
  // «Аяты по темам»: a recording from the collection is in «Кто читает» only while it is the chosen reciter.
  const colEntry = (typeof prefs.reciter === "string" ? colReciter(c.env, prefs.reciter, user.id) : Promise.resolve(null)).then((row) => (row ? colReciterEntry(c.env, row) : null));
  const [own, projOut, recList, colOne, ownList, std, pick, ui, edited] = await Promise.all([ownLooks, projectOut(c.env, user.id, project), recRecs, colEntry, ownRecs, stdLook, autoPick, qrUi, editedLooks]);
  return c.json({
    // Вид кадра каждой карточки — последний выбор человека, в любом проекте (Mi 2026-12-16).
    prefs,
    project: projOut,
    surahs: SURAH_NAMES.map((name, i) => ({ n: i + 1, name, ayahs: SURAH_AYAHS[i] })),
    // `hl`: the reciter's words have times at Quran.Foundation («Подсветка слова» is offered for him).
    // Own reciters («Свои чтецы», uploaded by an admin) come first with the surahs they have; admins see all of them.
    reciters: [
      // «Своя запись» (Mi 2026-12-16): the user's own recordings first, each with the ayahs found in it.
      ...recList,
      ...(colOne ? [colOne] : []),
      ...ownList,
      ...Object.entries(QURAN_RECITERS).filter(([id]) => !isQfOnlyReciter(id) || qfConfigured(c.env)).map(([id, title]) => ({ id, title, ar: QURAN_RECITERS_AR[id as BuiltinReciter], ...(EVERYAYAH_FOLDERS[id] ? { folder: EVERYAYAH_FOLDERS[id] } : {}), ...(QF_WORD_RECITERS[id] && qfConfigured(c.env) ? { hl: true } : {}) })),
    ],
    ownRec: recEnabled(c.env, user.id),
    // «Аяты по темам» (Mi 2026-12-16): the section, and who may fill the collection and rename themes.
    ayahThemes: themesEnabled(c.env, user.id),
    themesEditor: themesEditor(c.env, user.id),
    translations: Object.entries(QURAN_TRANSLATIONS).map(([id, t]) => ({ id, title: t.title, lang: t.lang })),
    // The tafsirs grouped on the page (Russian, hadiths, classical, fiqh, language); the library only for Mi.
    tafsirs: Object.entries(QURAN_TAFSIRS).filter(([id]) => tafsirAllowed(c.env, user, id)).map(([id, t]) => ({ id, title: t.title, lang: t.lang, group: t.group, ...bookAbout(id, "about" in t ? t.about : undefined), ...(t.access === "lib" ? { lib: true } : {}) })),
    themes: Object.entries(STOCK_THEMES).map(([id, t]) => ({ id, title: t.title })),
    // Calm camera moves only: no flying or falling cards over the ayahs (Mi 2026-12-12).
    motions: QURAN_MOTIONS.map((id) => ({ id, title: id === "pan" ? "Панорама" : id === "auto" ? "Авто" : PHOTO_MOTIONS[id] })),
    transitions: QURAN_TRANSITIONS.map((id) => ({ id, title: SHOT_TRANSITIONS[id] })),
    slowmos: Object.entries(SLOW_MOTIONS).map(([id, title]) => ({ id, title })),
    fits: Object.entries(SHOT_FITS).map(([id, title]) => ({ id, title })),
    looks: own.looks, lastPv: own.lastPv,
    // The ready looks of the «Вид» feed (Mi 2026-12-13), with what the page needs to draw their small cards.
    pins: QURAN_PIN_LOOKS.map((l) => ({ id: l.id, title: l.title, note: l.note, fonts: l.fonts, page: l.page, bg: l.bg, ...lookOut(l.style, edited.get(l.id)) })),
    // Единый экран (Mi 2026-12-18): карточка «Стандартный» в ленте видов и шрифты, которые можно поставить вместо
    // шрифта вида (у арабских — размер по правилу «Строка 1000 px», чтобы строка осталась той же ширины).
    std: { ...stdCard(std), ...lookOut(quranStdCardStyle(std), edited.get(QURAN_STD_CARD.id)) },
    trPx: QURAN_TR_PX,
    arFonts: QURAN_AR_PICKS.map(pickFont), trFonts: QURAN_TR_PICKS.map(pickFont),
    // «Нумерация» (Mi 2026-12-24): оформления подписи «Сура · аят» со своим шрифтом, размером и резным узором; страница
    // рисует их теми же числами, что ролик (`LABEL_DECOR`), и красит узор по тому же правилу (`ornamentColor`).
    labelDecor: LABEL_DECOR_FORMATS.map((id) => {
      const d = LABEL_DECOR[id], k = labelDecorLook(id)!;
      return { ...pickFont(d.font), id, font: d.font, size: k.sizePx, sp: k.spacing, upper: k.uppercase, one: d.one, ...(d.many ? { many: d.many } : {}) };
    }),
    ornaments: { chars: LABEL_ORNAMENTS.chars, gold: LABEL_ORNAMENTS.gold, light: LABEL_ORNAMENTS.light },
    maxAyahs: MAX_QURAN_AYAHS,
    // Длина ролика (Mi 2026-12-20: «просто 3 минуты»); у админов её нет (null).
    maxSec: reelMaxSec(c.env, user.id),
    stock: Boolean(c.env.PIXABAY_API_KEY || c.env.PEXELS_API_KEY),
    stockSources: { pixabay: Boolean(c.env.PIXABAY_API_KEY), pexels: Boolean(c.env.PEXELS_API_KEY) },
    isAdmin: isAdmin(c.env, user.id),
    owner: isOwner(c.env, user.id),
    // «Подбор кадров по смыслу» в плашке «Фон» (пока только владельцу): включён, пока его не трогали и ничего не выбрано.
    autoPick: pick,
    // «Что в кадре» (Mi 2026-12-24): готовые темы кадров со стоков. Странице хватает названий, искать умеет сервер.
    stockTopics: STOCK_TOPICS.map((g) => ({ title: g.title, items: g.items.map((t) => t.title) })),
    // «Озвучить перевод» and «Тафсир» in the first step (admins and those given access).
    extras: quranExtras(c.env, user),
    qf: qfConfigured(c.env),
    canSummarize: Boolean(c.env.ANTHROPIC_API_KEY),
    // «Перевести на русский» an Arabic tafsir (Mi 2026-12-19): only Mi for now.
    canTranslate: Boolean(c.env.ANTHROPIC_API_KEY) && tafsirLib(c.env, user),
    maxTafsirChars: MAX_TAFSIR_CHARS,
    // «Цитаты из тафсиров» (Mi 2026-12-19, в разработке: пока только владельцу): книги и темы для страницы тафсира.
    quotes: quotesAllowed(c.env, user) && c.env.ANTHROPIC_API_KEY ? {
      books: LISTED_BOOKS.map(([id, b]) => ({ id, title: b.title, book: b.book, author: b.author, lang: b.lang, group: b.group, line: tafsirBookLine(id), fame: TAFSIR_BOOK_NOTES[id]?.fame ?? "" })),
      tags: Object.entries(QUOTE_TAGS).map(([id, title]) => ({ id, title })),
      defaults: QUOTE_BOOKS_DEFAULT,
      // What the AI looks for (Mi 2026-12-19: «Ключевые цитаты», «Логика связки»; later grammar, hadiths and sira…).
      modes: Object.entries(QUOTE_MODES).map(([id, m]) => ({ id, title: m.title, about: m.about, tags: m.tags, defaults: m.defaults, explain: m.explain })),
    } : null,
    // QR-код «Стекло» (Mi 2026-12-21) там, где открыты «Цитаты»: карточка сама пишет сведения о суре первого аята
    // (арабское название, мекканская или мединская, джуз), как ролик (qrInfo в shared).
    // `style` — «Настройки → QR-код»; `styleSet` — человек уже открывал редактор (иначе страница берёт прежний «Когда»).
    qr: qrOpen ? { ar: SURAH_NAMES_AR, medinan: [...MEDINAN_SURAHS], juz: JUZ_STARTS, style: qrStyleOf(ui?.qr), styleSet: Boolean(ui?.qr) } : null,
    // «Языковой разбор аята» (Mi 2026-12-20): there where «Цитаты» are open; the books, and the prompt Mi can change.
    analysis: quotesAllowed(c.env, user) && c.env.ANTHROPIC_API_KEY ? {
      books: ANALYSIS_BOOKS.map((id) => ({ id, title: analysisBookInfo(id).title, line: tafsirBookLine(id), fame: TAFSIR_BOOK_NOTES[id]?.fame ?? "" })),
      defaults: ANALYSIS_BOOKS_DEFAULT, maxBooks: ANALYSIS_MAX_BOOKS, promptMax: ANALYSIS_PROMPT_MAX, surahAyahs: SURAH_AYAHS,
    } : null,
  });
});

/**
 * The page saves what the user chose (not the title): in the project it works in (`?project=`), and as the user's
 * last choice, which a new project starts with. The reciter of the last choice changes only when the user picked one on
 * the page (`recPicked`): an old project that was only opened must not hand its reciter to the next reels (Mi 2026-12-23).
 */
quran.put("/prefs", async (c) => {
  const user = c.get("user");
  const raw = await c.req.json().catch(() => null);
  const prefs = parseQuranPrefs(raw);
  // The picked frames belong to the project (not to the user's usual choice).
  const picked = parsePicked((raw as { picked?: unknown } | null)?.picked);
  const last = { ...prefs };
  if ((raw as { recPicked?: unknown } | null)?.recPicked === false) {
    const before = (await readPrefs(c.env, user.id)).reciter;
    if (before) last.reciter = before;
    else delete last.reciter;
  }
  await c.env.DB.prepare(`UPDATE users SET quran_prefs = ? WHERE id = ?`).bind(JSON.stringify(last), user.id).run();
  const pid = c.req.query("project");
  if (pid) await updateState(c.env, user.id, "quran", pid, (s) => ({ ...s, prefs, ...(picked ? { picked } : {}) }));
  return c.json({ ok: true, prefs });
});

// ---------- «Своя запись» (Mi 2026-12-16) ----------
// The page sends the file straight to storage, then the container finds which ayahs it reads and cuts it; the page
// asks how it goes every couple of seconds. Trial: admins (QURAN_OWN_REC=all opens it to everyone).

quran.use("/rec/*", async (c, next) => {
  if (!recEnabled(c.env, c.get("user").id)) return c.json({ error: "not_enabled" }, 403);
  await next();
});
quran.use("/rec", async (c, next) => {
  if (!recEnabled(c.env, c.get("user").id)) return c.json({ error: "not_enabled" }, 403);
  await next();
});
quran.use("/recs/*", async (c, next) => {
  if (!recEnabled(c.env, c.get("user").id)) return c.json({ error: "not_enabled" }, 403);
  await next();
});

// ---------- «Пачкой» (Mi 2026-12-17) ----------
// The page counts each file's SHA-256 and asks first what becomes of the batch (the summary «выбрано 100, повторы 2,
// в очередь 98»); on «Загрузить» the rows are made, the files go up one by one and wait in line; the ready ones wait in
// «На проверку» until the user accepts them.

/** The summary before anything goes up: same files, files the user already has, analyses already in the base. */
quran.post("/recs/check", async (c) => {
  const b = await c.req.json<{ files?: unknown }>().catch(() => ({} as { files?: unknown }));
  const files = cleanBatchFiles(b.files);
  if (!files) return c.json({ error: "bad_request", detail: "Выберите от 1 до 200 файлов." }, 400);
  const { items, counts } = await checkBatch(c.env, c.get("user").id, files);
  return c.json({ items, counts });
});

/** «Загрузить»: rows for the files and links to upload them; `single` — one file from «Выбрать файл» or the microphone. */
/** Our own fields («Чтец», «Название») do not take the names of banned organisations. */
const BANNED_NAME = "Такую подпись не сохраняем: в ней название запрещённой организации.";

quran.post("/recs/batch", async (c) => {
  const b = await c.req.json<{ files?: unknown; single?: unknown; name?: unknown }>().catch(() => ({} as { files?: unknown; single?: unknown; name?: unknown }));
  const files = cleanBatchFiles(b.files);
  const single = b.single === true;
  if (!files || (single && files.length !== 1)) return c.json({ error: "bad_request", detail: "Выберите от 1 до 200 файлов." }, 400);
  if (bannedMedia(cleanName(b.name))) return c.json({ error: "banned_name", detail: BANNED_NAME }, 400);
  const r = await createBatch(c.env, c.get("user").id, files, single, b.name);
  if ("error" in r) return c.json({ error: r.error, detail: `Записей слишком много: можно добавить ещё ${r.room}. Удалите старые.` }, 409);
  return c.json(r);
});

/** «На проверку»: the batch recordings waiting for the user, the counts, the last batch, the names already used. */
quran.get("/recs/review", async (c) => c.json(await reviewList(c.env, c.get("user").id)));

/** «Принять» some, or «Принять уверенные разом». */
quran.post("/recs/accept", async (c) => {
  const b = await c.req.json<{ ids?: unknown; confident?: unknown }>().catch(() => ({} as { ids?: unknown; confident?: unknown }));
  return c.json({ accepted: await acceptRecs(c.env, c.get("user").id, b.ids, b.confident === true) });
});

/** One name for a group of recordings (one reciter, signed with one tap). */
quran.put("/recs/names", async (c) => {
  const b = await c.req.json<{ ids?: unknown; name?: unknown; nameAr?: unknown }>().catch(() => ({} as { ids?: unknown; name?: unknown; nameAr?: unknown }));
  if (bannedMedia(cleanName(b.name), cleanName(b.nameAr))) return c.json({ error: "banned_name", detail: BANNED_NAME }, 400);
  return c.json({ renamed: await renameRecs(c.env, c.get("user").id, b.ids, b.name, b.nameAr) });
});

/** «Заменить на наши» (Mi 2026-12-23): the files' titles, readers and covers go from the signatures of older recordings. */
quran.post("/recs/ours", async (c) => c.json({ changed: await oursRecs(c.env, c.get("user").id) }));

/** Remove many at once (the repeats found, files that did not go up). */
quran.post("/recs/remove", async (c) => {
  const b = await c.req.json<{ ids?: unknown }>().catch(() => ({} as { ids?: unknown }));
  return c.json({ removed: await removeRecs(c.env, c.get("user").id, b.ids) });
});

quran.post("/rec", async (c) => {
  const b = await c.req.json<{ fileName?: unknown; bytes?: unknown; name?: unknown; nameAr?: unknown }>().catch(() => ({} as never));
  const r = await startRec(c.env, c.get("user").id, b);
  if ("error" in r) return c.json({ error: r.error, detail: r.error === "too_many" ? "Записей слишком много: удалите старые." : "Файл слишком большой (до 200 МБ)." }, r.status);
  return c.json({ ...(await recView(c.env, r.row)), uploadUrl: r.uploadUrl });
});

/** The user's recordings, newest first (the sheet «Своя запись» lists them, also those still being cut). */
quran.get("/recs", async (c) => {
  if (!recEnabled(c.env, c.get("user").id)) return c.json({ error: "not_enabled" }, 403);
  const rows = await c.env.DB.prepare(`SELECT * FROM quran_recordings WHERE user_id = ? AND status != 'uploading' AND review = 0 AND hidden = 0 ORDER BY created_at DESC LIMIT 60`)
    .bind(c.get("user").id).all<RecRow>();
  // A batch still being analysed or waiting to be checked: one row «Пачка» above «Мои записи».
  const wait = await c.env.DB.prepare(
    `SELECT COUNT(*) AS n, SUM(status IN ('queued', 'finding', 'cutting', 'uploading')) AS busy FROM quran_recordings WHERE user_id = ? AND review = 1 AND hidden = 0`,
  ).bind(c.get("user").id).first<{ n: number; busy: number | null }>();
  const off = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM quran_recordings WHERE user_id = ? AND hidden = 1`).bind(c.get("user").id).first<{ n: number }>();
  return c.json({ recordings: await Promise.all((rows.results ?? []).map((r) => recView(c.env, r))), review: { total: wait?.n ?? 0, busy: wait?.busy ?? 0 }, hidden: off?.n ?? 0 });
});

/** «Скрытые»: the recordings out of «Кто читает» (Mi 2026-12-23), to check them and to bring them back. */
quran.get("/recs/hidden", async (c) => {
  if (!recEnabled(c.env, c.get("user").id)) return c.json({ error: "not_enabled" }, 403);
  return c.json({ items: await hiddenList(c.env, c.get("user").id) });
});

quran.get("/rec/:id", async (c) => {
  const row = await getRec(c.env, c.get("user").id, c.req.param("id"));
  return row ? c.json(await recView(c.env, row)) : c.json({ error: "not_found" }, 404);
});

/**
 * «Послушать нарезку» with the time bar (Mi 2026-12-16): the ayahs' files and where each lies in the original, so the
 * page lays the cut over the original and shows what was cut out and how the joins went. The original: admins only.
 */
quran.get("/rec/:id/compare", async (c) => {
  const user = c.get("user");
  const row = await getRec(c.env, user.id, c.req.param("id"));
  if (!row) return c.json({ error: "not_found" }, 404);
  if (row.status !== "ready") return c.json({ error: "not_ready", detail: "Запись ещё режется." }, 409);
  const r = await recCompare(c.env, row, isAdmin(c.env, user.id));
  return r ? c.json(r) : c.json({ error: "no_timing", detail: "Нарежьте запись заново: разметки нет." }, 409);
});

/**
 * «Указать аяты самому» (Mi 2026-12-17): the original to listen to, what the model heard, the file's title and tags,
 * and the surahs they name. The original is the user's own file, so everyone sees it here.
 */
quran.get("/rec/:id/look", async (c) => {
  const row = await getRec(c.env, c.get("user").id, c.req.param("id"));
  if (!row) return c.json({ error: "not_found" }, 404);
  return c.json(await recLook(c.env, row));
});

/** A whole surah's text with its translation, to find the place a recording reads (naming its ayahs by hand). */
quran.get("/surah/:n", async (c) => {
  const n = Number(c.req.param("n"));
  if (!Number.isInteger(n) || n < 1 || n > 114) return c.json({ error: "bad_surah" }, 400);
  const tr = c.req.query("tr");
  const translation = (tr && tr in QURAN_TRANSLATIONS ? tr : "ru.kuliev") as QuranTranslation;
  const ayahs = await fetchAyahs([{ surah: n, from: 1, to: SURAH_AYAHS[n - 1]! }], translation, false, fetch, c.env.BUCKET);
  return c.json({ surah: n, ayahs: ayahs.map((a) => ({ n: Number(a.key.split(":")[1]), ar: a.ar, tr: a.tr })) });
});

/** The file is uploaded: look for its ayahs. Also «try again» after an error. */
quran.post("/rec/:id/start", async (c) => {
  const row = await getRec(c.env, c.get("user").id, c.req.param("id"));
  if (!row) return c.json({ error: "not_found" }, 404);
  const r = await uploadedRec(c.env, row);
  if ("fail" in r) return c.json({ error: r.fail, detail: r.fail === "marked" ? "Файл не принят: в нём метки медиа запрещённой организации." : "Файл не дошёл до сервера, загрузите его ещё раз." }, 409);
  return c.json(await recView(c.env, r));
});

/** «Скачать MP3»: the recording with our tags (surah and ayahs, the reader typed, the user's own picture). */
quran.get("/rec/:id/mp3", async (c) => {
  const row = await getRec(c.env, c.get("user").id, c.req.param("id"));
  if (!row || !recHasMp3(row)) return c.json({ error: "not_found", detail: "Этой записи нет в MP3." }, 404);
  return c.json(await recMp3Link(c.env, row));
});

/**
 * Name of the reciter, «вырезать повторы», or other ayahs than the search found (the user knows better): a new name
 * only renames; other ayahs or the repeats choice cut the recording again.
 */
quran.put("/rec/:id", async (c) => {
  const user = c.get("user");
  let row = await getRec(c.env, user.id, c.req.param("id"));
  if (!row) return c.json({ error: "not_found" }, 404);
  const b = await c.req.json<{ name?: unknown; nameAr?: unknown; title?: unknown; keepRepeats?: unknown; cut?: unknown; ranges?: unknown; search?: unknown; hidden?: unknown }>().catch(() => ({} as never));
  // Banned media keeps its own signature: ours would only hide where the sound comes from (`recMarked`).
  if ((b.title !== undefined || b.name !== undefined || b.nameAr !== undefined) && recMarked(row)) return c.json({ error: "marked", detail: MARKED_TEXT }, 409);
  // What is typed into our fields is checked as well (Mi 2026-12-23).
  if (bannedMedia(cleanRecTitle(b.title), cleanName(b.name), cleanName(b.nameAr))) return c.json({ error: "banned_name", detail: BANNED_NAME }, 400);
  // «Скрыть из «Кто читает»» / «Вернуть» (Mi 2026-12-23): the files, the cuts and the analysis are not touched.
  // «Вернуть» is the user's own word about this recording: a ready one goes straight to the list, past «На проверку».
  if (typeof b.hidden === "boolean") {
    const review = !b.hidden && row.status === "ready" ? 0 : row.review;
    await c.env.DB.prepare(`UPDATE quran_recordings SET hidden = ?, review = ? WHERE id = ?`).bind(b.hidden ? 1 : 0, review, row.id).run();
    row = { ...row, hidden: b.hidden ? 1 : 0, review };
  }
  if (b.title !== undefined) {
    // Our own title (surah and ayahs) is not written down: it follows the ayahs when they change.
    const typed = cleanRecTitle(b.title), title = typed === ourRecTitle(recRanges(row)) ? "" : typed;
    await c.env.DB.prepare(`UPDATE quran_recordings SET title = ? WHERE id = ?`).bind(title, row.id).run();
    row = { ...row, title };
  }
  if (b.name !== undefined || b.nameAr !== undefined) {
    const ru = b.name !== undefined ? cleanName(b.name) : row.name_ru, ar = b.nameAr !== undefined ? cleanName(b.nameAr) : row.name_ar;
    await c.env.DB.prepare(`UPDATE quran_recordings SET name_ru = ?, name_ar = ? WHERE id = ?`).bind(ru, ar, row.id).run();
    row = { ...row, name_ru: ru, name_ar: ar };
  }
  const busy = row.status === "uploading";
  let recut: ReturnType<typeof cleanRecRanges> | undefined;
  if (typeof b.keepRepeats === "boolean" && Number(b.keepRepeats) !== row.keep_repeats) {
    await c.env.DB.prepare(`UPDATE quran_recordings SET keep_repeats = ? WHERE id = ?`).bind(b.keepRepeats ? 1 : 0, row.id).run();
    row = { ...row, keep_repeats: b.keepRepeats ? 1 : 0 };
    recut = cleanRecRanges(JSON.parse(row.ranges ?? "null"));
  }
  // How the cuts sound (Mi 2026-12-16): smoothing, silence where a repeat was cut out, a breath between joined ayahs.
  // The recording is cut again from the file in storage, nothing is uploaded again.
  if (b.cut !== undefined) {
    const cut = JSON.stringify(cleanCutOpts(b.cut));
    // A cut from before «Паузы между аятами» (no `pause` written down) is cut again even with the same settings.
    const old = row.status === "ready" && (JSON.parse(row.cut_opts ?? "null") as { pause?: unknown } | null)?.pause === undefined;
    if (old || cut !== JSON.stringify(cleanCutOpts(JSON.parse(row.cut_opts ?? "null")))) {
      await c.env.DB.prepare(`UPDATE quran_recordings SET cut_opts = ? WHERE id = ?`).bind(cut, row.id).run();
      row = { ...row, cut_opts: cut };
      recut ??= cleanRecRanges(JSON.parse(row.ranges ?? "null"));
    }
  }
  if (b.ranges !== undefined) {
    const r = cleanRecRanges(b.ranges);
    if (!r) return c.json({ error: "bad_ranges", detail: "Укажите суру и аяты." }, 400);
    recut = r;
  }
  if (!busy && b.search === true) row = await runRec(c.env, row, null);
  else if (!busy && recut) row = await runRec(c.env, row, recut);
  return c.json(await recView(c.env, row));
});

/** Another cover picture (the page sends a JPEG it made, up to 1 MB), or none (DELETE). */
quran.put("/rec/:id/cover", async (c) => {
  const row = await getRec(c.env, c.get("user").id, c.req.param("id"));
  if (!row) return c.json({ error: "not_found" }, 404);
  const buf = await c.req.arrayBuffer();
  const b = new Uint8Array(buf);
  // A JPEG or PNG by its first bytes, not by what the request says it is.
  const ok = b.length > 200 && b.length <= REC_COVER_MAX && ((b[0] === 0xff && b[1] === 0xd8) || (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47));
  if (!ok) return c.json({ error: "bad_image", detail: "Нужна картинка JPEG или PNG до 1 МБ." }, 400);
  const key = recCoverKey(row.reciter_id).replace(/\.jpg$/, b[0] === 0x89 ? ".png" : ".jpg");
  await c.env.BUCKET.put(key, buf, { httpMetadata: { contentType: b[0] === 0x89 ? "image/png" : "image/jpeg" } });
  if (row.cover_key) await c.env.BUCKET.delete(row.cover_key).catch(() => undefined);
  await c.env.DB.prepare(`UPDATE quran_recordings SET cover_key = ? WHERE id = ?`).bind(key, row.id).run();
  return c.json(await recView(c.env, { ...row, cover_key: key }));
});

quran.delete("/rec/:id/cover", async (c) => {
  const row = await getRec(c.env, c.get("user").id, c.req.param("id"));
  if (!row) return c.json({ error: "not_found" }, 404);
  if (row.cover_key) await c.env.BUCKET.delete(row.cover_key).catch(() => undefined);
  await c.env.DB.prepare(`UPDATE quran_recordings SET cover_key = '' WHERE id = ?`).bind(row.id).run();
  return c.json(await recView(c.env, { ...row, cover_key: "" }));
});

quran.delete("/rec/:id", async (c) => {
  const row = await getRec(c.env, c.get("user").id, c.req.param("id"));
  if (!row) return c.json({ error: "not_found" }, 404);
  await deleteRec(c.env, row);
  return c.json({ ok: true });
});

// ---------- «Аяты по темам» (Mi 2026-12-16) ----------
// 556 themes (ruku) with Russian names; the collection: frozen copies of good recordings, each under its themes.
// Trial: admins; QURAN_THEMES=all opens the section to everyone (they see the items shown to everyone).

const colAsRec = (row: ColRow | null) => {
  if (!row) return null;
  const ranges = cleanRecRanges(JSON.parse(row.ranges)) ?? [];
  return { ru: row.name_ru || row.name_ar || "Запись из коллекции", ar: row.name_ar, ranges };
};

quran.get("/themes", async (c) => {
  const user = c.get("user");
  if (!themesEnabled(c.env, user.id)) return c.json({ error: "not_enabled" }, 403);
  const [names, edits] = await Promise.all([themeNames(c.env), subtopicEdits(c.env)]);
  const rows = await listCollection(c.env, user.id);
  return c.json({
    // Compact: [n, surah, from, to, name] for every ruku, in the order of the ayahs (our splits of a ruku, numbered after
    // 556, stand in their places).
    themes: RUKU_ORDER.map((n) => { const t = themeOf(n, names)!; return [t.n, t.surah, t.from, t.to, t.name]; }),
    // The same for the passages of az-Zuhayli's tafsir (Mi 2026-12-19): a second markup shown next to ours in the search.
    // Subtopics inside the ruku (QUL boundaries, our names; Mi 2026-12-18): the second level.
    // Our own divisions of a ruku (Mi 2026-12-20) stand instead of its QUL subtopics; `edited` — which ruku are ours.
    subtopics: allSubtopics(edits, names).map((t) => [t.n, t.surah, t.from, t.to, t.name]),
    edited: [...edits.keys()],
    zuhayli: Array.from({ length: ZUHAYLI_COUNT }, (_, i) => { const t = themeOf(ZUH_BASE + i + 1, names)!; return [t.n, t.surah, t.from, t.to, t.name]; }),
    items: await Promise.all(rows.map((r) => colOut(c.env, r, names))),
    editor: themesEditor(c.env, user.id),
  });
});

/** An admin's own name for a theme (empty: back to ours). */
quran.put("/themes/:n", async (c) => {
  const user = c.get("user");
  if (!themesEditor(c.env, user.id)) return c.json({ error: "forbidden" }, 403);
  const b = await c.req.json<{ name?: unknown }>().catch(() => ({} as { name?: unknown }));
  const n = Number(c.req.param("n"));
  if (!(await renameTheme(c.env, n, b.name, user.id))) return c.json({ error: "bad_request" }, 400);
  const t = themeOf(n, await themeNames(c.env), await subtopicEdits(c.env))!;
  return c.json({ n: t.n, name: t.name });
});

/**
 * Subtopics of a ruku set by hand (Mi 2026-12-20: «из одной темы 1–30 сделать 3»): `parts` [{ from, name }] in order,
 * the first from the start of the ruku. DELETE: back to our division in the code or, without one, the QUL subtopics. Answers the ruku's subtopics as they are now.
 */
const subtopicsReply = async (c: { env: Env }, ruku: number) => {
  const [names, edits] = await Promise.all([themeNames(c.env), subtopicEdits(c.env)]);
  return { ruku, edited: edits.has(ruku), subtopics: subtopicsOfRuku(ruku, edits, names).map((t) => [t.n, t.surah, t.from, t.to, t.name]) };
};
quran.put("/subtopics/:ruku", async (c) => {
  const user = c.get("user");
  if (!themesEditor(c.env, user.id)) return c.json({ error: "forbidden" }, 403);
  const ruku = Number(c.req.param("ruku"));
  const b = await c.req.json<{ parts?: unknown }>().catch(() => ({} as { parts?: unknown }));
  if (!Number.isInteger(ruku) || ruku < 1 || ruku > RUKU_COUNT || !(await saveSubtopics(c.env, ruku, b.parts ?? [], user.id))) {
    return c.json({ error: "bad_request", detail: "Проверьте номера аятов: каждая подтема начинается позже предыдущей и внутри руку." }, 400);
  }
  return c.json(await subtopicsReply(c, ruku));
});
quran.delete("/subtopics/:ruku", async (c) => {
  const user = c.get("user");
  if (!themesEditor(c.env, user.id)) return c.json({ error: "forbidden" }, 403);
  const ruku = Number(c.req.param("ruku"));
  if (!Number.isInteger(ruku) || ruku < 1 || ruku > RUKU_COUNT) return c.json({ error: "bad_request" }, 400);
  await saveSubtopics(c.env, ruku, null, user.id);
  return c.json(await subtopicsReply(c, ruku));
});

/** «В коллекцию»: a copy of the recording as it sounds now goes under its themes. */
quran.post("/rec/:id/collect", async (c) => {
  const user = c.get("user");
  if (!themesEditor(c.env, user.id)) return c.json({ error: "forbidden" }, 403);
  const row = await getRec(c.env, user.id, c.req.param("id"));
  if (!row) return c.json({ error: "not_found" }, 404);
  const names = await themeNames(c.env);
  const r = await addToCollection(c.env, row, user.id, names);
  if ("error" in r) {
    const detail = r.error === "not_ready" ? "Запись ещё режется: дождитесь конца." : r.error === "marked" ? MARKED_TEXT : r.error === "too_many" ? "Коллекция полна (500 записей)." : "Не получилось сохранить.";
    return c.json({ error: r.error, detail }, 409);
  }
  return c.json(await colOut(c.env, r, names));
});

/** «Показывать всем» or another name of the reciter on a collection item. */
quran.put("/col/:id", async (c) => {
  const user = c.get("user");
  if (!themesEditor(c.env, user.id)) return c.json({ error: "forbidden" }, 403);
  const row = await c.env.DB.prepare(`SELECT * FROM quran_collection WHERE id = ?`).bind(c.req.param("id")).first<ColRow>();
  if (!row) return c.json({ error: "not_found" }, 404);
  const b = await c.req.json<{ public?: unknown; name?: unknown }>().catch(() => ({} as { public?: unknown; name?: unknown }));
  if (typeof b.public === "boolean") { await c.env.DB.prepare(`UPDATE quran_collection SET public = ? WHERE id = ?`).bind(b.public ? 1 : 0, row.id).run(); row.public = b.public ? 1 : 0; }
  if (b.name !== undefined) { const n = cleanName(b.name); await c.env.DB.prepare(`UPDATE quran_collection SET name_ru = ? WHERE id = ?`).bind(n, row.id).run(); row.name_ru = n; }
  return c.json(await colOut(c.env, row, await themeNames(c.env)));
});

quran.delete("/col/:id", async (c) => {
  const user = c.get("user");
  if (!themesEditor(c.env, user.id)) return c.json({ error: "forbidden" }, 403);
  const row = await c.env.DB.prepare(`SELECT * FROM quran_collection WHERE id = ?`).bind(c.req.param("id")).first<ColRow>();
  if (!row) return c.json({ error: "not_found" }, 404);
  await deleteColItem(c.env, row);
  return c.json({ ok: true });
});

/** A trace in the project: a reciter or a narrator voice the user listened to (shown as listened next time). */
quran.post("/trail", async (c) => {
  const b = await c.req.json<{ projectId?: unknown; reciter?: unknown; voice?: unknown }>().catch(() => ({} as never));
  if (typeof b.projectId !== "string") return c.json({ error: "bad_request" }, 400);
  const reciter = isReciterId(b.reciter) ? b.reciter : null;
  const voice = typeof b.voice === "string" && /^[\w.:|-]{3,120}$/.test(b.voice) ? b.voice : null;
  if (!reciter && !voice) return c.json({ error: "bad_request" }, 400);
  const st = await updateState(c.env, c.get("user").id, "quran", b.projectId, (s) => ({
    ...s, ...(reciter ? { heard: addTrace(s.heard, reciter) } : {}), ...(voice ? { voices: addTrace(s.voices, voice) } : {}),
  }));
  if (!st) return c.json({ error: "not_found" }, 404);
  return c.json({ heard: st.heard ?? [], voices: st.voices ?? [] });
});

/**
 * «Послушать»: one ayah read by one reciter, from the shared base (fetched from the source the first time).
 * Listening again, to this reciter or any other one heard before, downloads nothing new.
 */
quran.get("/recitation", async (c) => {
  const reciter = c.req.query("reciter") ?? "";
  const m = (c.req.query("key") ?? "").match(/^(\d{1,3}):(\d{1,3})$/);
  if (!isReciterId(reciter) || !m) return c.json({ error: "bad_request" }, 400);
  const s = Number(m[1]), a = Number(m[2]);
  if (s < 1 || s > 114 || a < 1 || a > SURAH_AYAHS[s - 1]!) return c.json({ error: "bad_request" }, 400);
  const key = await recitationKey(c.env, reciter as QuranReciter, globalAyah(s, a));
  // Своему чтецу аят берётся только из его нарезки: нет её — это не сбой источника (окно «Источник текста Корана
  // не ответил» пугало при прослушке своей записи без басмалы, Mi 2026-12-17).
  if (!key) return isOwnReciter(reciter)
    ? c.json({ error: "not_cut", detail: "Этот аят у чтеца ещё не нарезан." }, 404)
    : c.json({ error: "recitation_failed", detail: "Не получилось загрузить чтение." }, 502);
  await countAyahs(c.env, [`${s}:${a}`], "listened");
  // Своему чтецу: связал ли он этот аят со следующим без остановки (прослушка играет их встык, как ролик).
  const joined = isOwnReciter(reciter) && a < SURAH_AYAHS[s - 1]!
    ? (await ownAyahJoins(c.env, reciter, [`${s}:${a}`, `${s}:${a + 1}`]).catch(() => undefined))?.[0] === true : false;
  return c.json({ key: `${s}:${a}`, url: await presign(c.env, key, "GET", 3600), ...(joined ? { joined: true } : {}) });
});

/** «Начать с аузу»: the reciter's isti'adha to listen to, or `url: null` when he has none (the checkbox greys out). */
quran.get("/istiadha", async (c) => {
  const reciter = c.req.query("reciter") ?? "";
  if (!isReciterId(reciter)) return c.json({ error: "bad_request" }, 400);
  const key = await istiadhaKey(c.env, reciter as QuranReciter).catch((e) => { console.error("istiadha", e); return null; });
  return c.json({ url: key ? await presign(c.env, key, "GET", 3600) : null });
});

function readChoice(b: { ranges?: unknown; translation?: unknown; basmala?: unknown }) {
  const r = checkRanges(b.ranges);
  if (!r.ok) throw new QuranError("bad_ranges", 400, r.error);
  const translation = (typeof b.translation === "string" && b.translation in QURAN_TRANSLATIONS ? b.translation : "ru.kuliev") as QuranTranslation;
  return { ranges: r.ranges, translation, basmala: b.basmala === true };
}

/** What is heard: the reciter, the translation read by the narrator, or both. */
const readOf = (x: unknown): "ar" | "tr" | "both" => (x === "tr" || x === "both" ? x : "ar");

/** The chosen ayahs with their translation, to read before building. */
quran.post("/ayahs", async (c) => {
  const b = await c.req.json<{ ranges?: unknown; translation?: unknown; basmala?: unknown; show?: unknown; read?: unknown; peek?: unknown; reciter?: unknown }>().catch(() => ({} as { ranges?: unknown; show?: unknown; read?: unknown; peek?: unknown; reciter?: unknown }));
  const ch = readChoice(b);
  const ayahs = await fetchAyahs(ch.ranges, ch.translation, ch.basmala, fetch, c.env.BUCKET);
  // An own reciter: `joined` on an ayah he read on into the next one without a stop (the reel keeps them together).
  const joins = typeof b.reciter === "string" && isOwnReciter(b.reciter)
    ? await ownAyahJoins(c.env, b.reciter, ayahs.map((a) => a.key)).catch(() => undefined) : undefined;
  // `peek`: the page loads the text ahead, while the ayahs are being chosen; it is counted as opened by /opened.
  if (b.peek !== true) await countAyahs(c.env, rangeKeys(ch.ranges), "opened");
  // «Частями»: the same parts as in the reel, so the page can show how each ayah and its translation are cut.
  // Always sent (Mi 2026-12-11): «Разбить на предложения» then splits the open text at once, with no new request.
  // Both ways of cutting are sent: «в одну строку» (`parts`) and «по предложениям» (`sents`), so the page switches at once.
  // A joined block is cut ayah by ayah (`splitUnit`), as the reel cuts it.
  const cuts = (a: { key: string; ar: string; tr: string; members?: JoinedMember[] }) => ({ parts: splitUnit(a, undefined, "lines"), sents: splitUnit(a, SENTENCE_WORDS, "sentences") });
  const out = ayahs.map((a, i) => ({ ...a, ...cuts(a), ...(joins?.[i] ? { joined: true } : {}) }));
  // Joined ayahs (Mi 2026-12-16: «на предпросмотре точно так же, как потом на картинке»): the first of them carries the
  // block exactly as the reel builds it (`mergeJoinedAyahs`) and cuts it, with the inner numbers (`num`) and without.
  out.forEach((a, i) => {
    if (!joins?.[i] || (i && joins[i - 1])) return;
    let j = i; while (j < out.length - 1 && joins[j]) j++;
    const members = ayahs.slice(i, j + 1);
    if (members.length < 2) return;
    const block = (num: boolean) => { const m = mergeJoinedAyahs(members, num); return { ar: m.ar, tr: m.tr, ...cuts(m) }; };
    Object.assign(a, { block: { num: block(true), plain: block(false) } });
  });
  return c.json({ ayahs: out, estSec: Math.round(quranEstimateSec(ayahs, readOf(b.read))) });
});

/** Ayahs measured for the editor's timeline; the rest are estimated from them (a long range stays fast). */
const TIMELINE_MEASURED = 30;
/** Ayahs whose files the timeline's ▶ plays (more ayahs than this are heard only in the reel). */
const TIMELINE_AUDIO = 80;

/** The reel's length limit for this user in seconds, or null: the admins have none (Mi 2026-12-20). */
const reelMaxSec = (env: Env, id: number): number | null => (isAdmin(env, id) ? null : QURAN_REEL_MAX_SEC);

/** «3 мин», «3 мин 40 с», «50 с». */
const minSec = (sec: number): string => { const t = Math.round(sec), m = Math.floor(t / 60), r = t % 60; return m ? (r ? `${m} мин ${r} с` : `${m} мин`) : `${r} с`; };

/** Each ayah's seconds: the measured ones as they are, the rest by letters at this reciter's own pace (about 5 letters a second when nothing was measured). */
function atReciterPace(ayahs: { ar: string }[], measured: (number | null | undefined)[]): number[] {
  const letters = (a: { ar: string }) => Math.max(1, bareArabic(a.ar).replace(/\s/g, "").length);
  let secs = 0, lets = 0;
  measured.forEach((d, i) => { if (d) { secs += d; lets += letters(ayahs[i]!); } });
  const pace = secs && lets ? secs / lets : 1 / 5;
  return ayahs.map((a, i) => measured[i] ?? letters(a) * pace);
}

/** Seconds of these ayahs by this reciter: the first ones by his files, the rest at his own pace. */
export async function recitationSec(env: Env, reciter: unknown, ayahs: QuranAyah[]): Promise<number> {
  const measured = isReciterId(reciter) ? await Promise.all(ayahs.slice(0, 12).map((a) => ayahSeconds(env, reciter, a.n).catch(() => null))) : [];
  return atReciterPace(ayahs, measured).reduce((x, y) => x + y, 0);
}

/**
 * The editor's timeline (Mi 2026-12-12): when each part of the ayahs and its translation will be on screen, counted
 * as the render counts it (`previewTimeline`). The reciter's lengths come from the files in the shared base
 * (only their first bytes are read); the narrator's from the length of the text.
 */
quran.post("/timeline", async (c) => {
  type Body = { ranges?: unknown; translation?: unknown; basmala?: unknown; reciter?: unknown; show?: unknown; read?: unknown; trWhen?: unknown; trVoice?: unknown; subtitles?: { trOn?: boolean; trText?: boolean; num?: boolean; hl?: boolean; learn?: boolean }; narrator?: { speed?: unknown; pauseSec?: unknown } };
  const b = await c.req.json<Body>().catch((): Body => ({}));
  const ch = readChoice(b);
  const reciter: QuranReciter = isReciterId(b.reciter) ? b.reciter : "ar.alafasy";
  const ayahs = await fetchAyahs(ch.ranges, ch.translation, ch.basmala, fetch, c.env.BUCKET);
  const read = ch.translation === "none" ? "ar" : readOf(b.read);
  const measured = await Promise.all(ayahs.slice(0, TIMELINE_MEASURED).map((a) => ayahSeconds(c.env, reciter, a.n).catch(() => null)));
  // «Подсветка слова» / «Обучающий режим» with a Quran.Foundation reciter: the reel plays QF's files, so the editor
  // counts and plays the same (Mi 2026-12-12: the reciter's voice and the highlight in the editor).
  const hl = b.subtitles?.hl === true && hasWordTimes(c.env, reciter);
  const learn = b.subtitles?.learn === true;
  const qf = (hl || learn) && hasWordTimes(c.env, reciter)
    ? await qfAyahWords(c.env, reciter, ayahs.slice(0, TIMELINE_MEASURED).map((a) => a.key), fetch, c.env.BUCKET).catch(() => [])
    : [];
  const wordTimes: ([number, number][] | undefined)[] = [];
  const qfFrom: number[] = [];
  // The QF file plays whole, from its first second to its last (Mi 2026-12-12), as in the reel: its length is the
  // ayah's length, the word times sit inside it.
  const qfLens = await Promise.all(qf.map((w) => (w ? qfFileSeconds(w.audio).catch(() => null) : Promise.resolve(null))));
  qf.forEach((w, i) => {
    const t = w ? qfWordTimes(w.segs, arabicWords(ayahs[i]!.ar).length) : null;
    if (!t) return;
    qfFrom[i] = 0;
    wordTimes[i] = t;
    measured[i] = Math.max(0.3, qfLens[i] ?? t[t.length - 1]![1] / 1000 + 0.3);
  });
  const recDurs = atReciterPace(ayahs, measured);
  const speed = Math.min(2, Math.max(0.5, Number(b.narrator?.speed) || 1));
  const pauseSec = Math.min(2, Math.max(0, Number(b.narrator?.pauseSec ?? 0.35) || 0));
  // «Запись» Кулиева: its own pace, measured from the files' first bytes; a piece of an ayah gets its share by letters.
  const recorded = read !== "ar" && (b.trVoice === "kuliev" || b.trVoice === "kuliev1") && ch.translation === "ru.kuliev" ? b.trVoice : null;
  let trPace = 1;
  if (recorded) {
    const lens = await Promise.all(ayahs.slice(0, TIMELINE_MEASURED).map((a) => (a.n > 0 && a.tr.trim() ? mp3UrlSeconds(kulievAudioUrl(a.n, recorded)).catch(() => null) : Promise.resolve(null))));
    let real = 0, est = 0;
    lens.forEach((d, i) => { if (d) { real += d; est += estimateSeconds(ayahs[i]!.tr.trim(), 1, 0.35); } });
    if (real && est) trPace = Math.min(3, Math.max(0.33, real / est));
  }
  const narrate = (text: string) => (recorded ? estimateSeconds(text, 1, 0.35) * trPace : estimateSeconds(text, speed, pauseSec));
  const show = b.show === "parts" || b.show === "lines" ? b.show : "ayah";
  // An own reciter's ayahs read on without a stop (Mi 2026-12-16, on this screen 2026-12-19): one block in the frame,
  // no pause, the translation after the block, exactly as the render keeps them (`ayahJoin` → `reciteAyahs`).
  const joins = read !== "tr" && isOwnReciter(reciter)
    ? await ownAyahJoins(c.env, reciter, ayahs.map((a) => a.key)).catch(() => undefined) : undefined;
  const t = previewTimeline(ayahs, recDurs, {
    read, trWhen: b.trWhen === "end" || b.trWhen === "part" ? b.trWhen : "ayah", show,
    subs: ch.translation !== "none" && b.subtitles?.trOn !== false, trText: b.subtitles?.trText !== false, num: b.subtitles?.num === true,
    trSec: narrate, wordTimes, hl, learn, gap: ayahGapFor(reciter, read), joins,
  });
  // The voices for the play button under the timeline (Mi 2026-12-12 the reciter, 2026-12-19 the translation too): each
  // piece's file, where it starts on the timeline (`at`) and how long the timeline gives it (`dur`), so the page lays
  // them edge to edge as the reel does. `trim`: the page cuts the quiet edges as the render does (not «Своя запись»
  // read alone and not a Quran.Foundation file with word times: they play whole). `joined`: the reciter read on into
  // the next ayah without a stop (an own reciter; the reel plays them with no pause). The narrator's voice («Диктор»)
  // comes as `tts`: the page voices it only when ▶ is pressed (/quran/translation/voice, kept in the shared base).
  const natural = read === "ar" && ayahGapFor(reciter, read) === 0;
  // Two files of a block sound edge to edge (`joined`), unless the ayahs play untrimmed edge to edge anyway («Своя запись»).
  const joinedNext = (i: number) => !natural && Boolean(t.groups?.some((g) => g.includes(i) && g.at(-1) !== i));
  const arUrl = new Map<number, Promise<string | null>>();
  const arFile = (i: number) => {
    if (!arUrl.has(i)) arUrl.set(i, qfFrom[i] !== undefined && qf[i] ? Promise.resolve(qf[i]!.audio)
      : recitationKey(c.env, reciter, ayahs[i]!.n).then((k) => (k ? presign(c.env, k, "GET", 3600) : null)).catch(() => null));
    return arUrl.get(i)!;
  };
  const audio = (await Promise.all(t.voice.filter((v) => v.i < TIMELINE_AUDIO).map(async (v) => {
    const a = ayahs[v.i]!;
    const base = { kind: v.kind, key: a.key, at: v.at, dur: v.dur, from: 0, ...(v.cut ? { cut: v.cut } : {}) };
    if (v.kind === "tr") {
      if (!a.tr.trim()) return null;
      if (recorded) return a.n > 0 ? { ...base, url: kulievAudioUrl(a.n, recorded), trim: true } : null;
      return v.cut ? null : { ...base, tts: true };
    }
    const url = await arFile(v.i);
    if (!url) return null;
    const whole = natural || qfFrom[v.i] !== undefined;
    // `stop`: the reciter stops here and a pause follows — «Затихание на стыках» fades this end (as the render does);
    // `rise`: he starts here after a pause — the start fades in.
    const stop = !natural && !joinedNext(v.i) && !(v.cut && v.cut[1] < 1);
    const rise = !natural && !(v.i > 0 && joinedNext(v.i - 1)) && !(v.cut && v.cut[0] > 0);
    return { ...base, url, trim: !whole, ...(joinedNext(v.i) ? { joined: true } : {}), ...(stop ? { stop: true } : {}), ...(rise ? { rise: true } : {}) };
  }))).filter(Boolean);
  // The reel's data block under the steps (Mi 2026-12-15): how long the reciter reads and how long the translation is read.
  const recSec = read === "tr" ? 0 : round1(recDurs.reduce((x, y) => x + y, 0));
  const trSec = read === "ar" ? 0 : round1(ayahs.reduce((x, a) => x + (a.tr.trim() ? narrate(a.tr.trim()) : 0), 0));
  return c.json({ ...t, recSec, trSec, audio, measured: measured.filter(Boolean).length, ayahs: ayahs.length, labels: timelineLabels(ayahs, t) });
});

/**
 * Where each frame of the timeline starts: one per ayah, one per block of joined ayahs (`to`: its last ayah, the
 * frame's label then shows both numbers, «1:3–4», as the render's `ayahRangeLabel`).
 */
export function timelineLabels(ayahs: { key: string }[], t: { spans: { start: number }[]; groups?: number[][] }): { key: string; start: number; to?: string }[] {
  const groups = t.groups ?? ayahs.map((_, i) => [i]);
  return groups.map((g) => ({ key: ayahs[g[0]!]!.key, start: t.spans[g[0]!]?.start ?? 0, ...(g.length > 1 ? { to: ayahs[g[g.length - 1]!]!.key } : {}) }));
}

/** Length of an MP3 on a CDN from its first bytes and its size (Quran.Foundation's ayah files, Кулиев's recordings). */
const mp3UrlSeconds = (url: string) => qfFileSeconds(url);

/** Length of a Quran.Foundation ayah file from its first bytes and its size (not kept: its times live in the shared base). */
async function qfFileSeconds(url: string): Promise<number | null> {
  const r = await fetch(url, { headers: { range: "bytes=0-16383" } });
  if (!r.ok) return null;
  const total = Number(r.headers.get("content-range")?.split("/")[1] ?? r.headers.get("content-length"));
  const sec = mp3Seconds(new Uint8Array(await r.arrayBuffer()), total);
  return sec && Number.isFinite(sec) && sec > 0.2 && sec < 1200 ? sec : null;
}

/** «Текст аятов» opened with a text loaded ahead: the ayahs count as opened (popularity of ayahs). */
quran.post("/opened", async (c) => {
  const r = checkRanges((await c.req.json<{ ranges?: unknown }>().catch(() => ({} as { ranges?: unknown }))).ranges);
  if (!r.ok) throw new QuranError("bad_ranges", 400, r.error);
  await countAyahs(c.env, rangeKeys(r.ranges), "opened");
  return c.json({ ok: true });
});

/** One tafsir for one ayah. */
quran.get("/tafsir", async (c) => {
  const slug = c.req.query("slug") ?? "";
  const m = (c.req.query("key") ?? "").match(/^(\d{1,3}):(\d{1,3})$/);
  if (!(slug in QURAN_TAFSIRS) || !m) return c.json({ error: "bad_request" }, 400);
  if (!tafsirAllowed(c.env, c.get("user"), slug)) return c.json({ error: "no_lib" }, 403);
  const s = Number(m[1]), a = Number(m[2]);
  if (s < 1 || s > 114 || a < 1 || a > SURAH_AYAHS[s - 1]!) return c.json({ error: "bad_request" }, 400);
  const text = await fetchTafsir(slug, s, a, fetch, c.env.BUCKET, c.env);
  return c.json({ key: `${s}:${a}`, slug, title: QURAN_TAFSIRS[slug].title, lang: tafsirLang(slug, text), text });
});

// ---------- tafsir in the reel ----------

/** The tafsir of all chosen ayahs as one text to check and edit before it is voiced. */
quran.post("/tafsir/text", async (c) => {
  const b = await c.req.json<{ slug?: unknown; ranges?: unknown }>().catch(() => ({} as never));
  if (typeof b.slug !== "string" || !(b.slug in QURAN_TAFSIRS)) return c.json({ error: "bad_request" }, 400);
  if (!tafsirAllowed(c.env, c.get("user"), b.slug)) return c.json({ error: "no_lib" }, 403);
  const r = checkRanges(b.ranges);
  if (!r.ok) throw new QuranError("bad_ranges", 400, r.error);
  const slug = b.slug;
  const t = await fetchTafsirText(slug, r.ranges, fetch, c.env.BUCKET, c.env);
  return c.json({ slug, lang: tafsirLang(slug, t.text), text: t.text, chars: t.text.length, maxChars: MAX_TAFSIR_CHARS, estSec: Math.round(estimateSeconds(t.text)), ayahs: t.ayahs, empty: t.empty });
});

/** «Сделать выжимку»: the main meaning of the tafsir in about `targetSec` seconds of reading (the user checks it). */
quran.post("/tafsir/summary", async (c) => {
  const b = await c.req.json<{ text?: unknown; targetSec?: unknown; slug?: unknown; ref?: unknown; ranges?: unknown; lang?: unknown }>().catch(() => ({} as never));
  if (!c.env.ANTHROPIC_API_KEY) return c.json({ error: "no_ai" }, 409);
  const text = String(b.text ?? "").trim();
  if (!text) return c.json({ error: "empty" }, 400);
  const targetSec = Math.min(300, Math.max(15, Number(b.targetSec) || 60));
  const slug: QuranTafsir = tafsirAllowed(c.env, c.get("user"), b.slug) ? b.slug : "tafsir-as-saadi-russian";
  // A translated Arabic tafsir is summarised in Russian; so is an Arabic one when «На русском» is on (`lang: "ru"`).
  const toRu = b.lang === "ru" && tafsirLang(slug, text) === "ar";
  const lang = toRu ? "ru" : tafsirLang(slug, text);
  const ref = typeof b.ref === "string" ? b.ref.slice(0, 80) : "";
  const task = `This is the tafsir «${QURAN_TAFSIRS[slug].title}»${ref ? ` of the ayahs ${ref}` : ""}. It is read aloud in a reel right after the recitation of the ayahs. ` +
    "Make a short summary of its main meaning: only what the tafsir says, in its own wording where possible, without your own opinions or new facts. " +
    "Do not quote the Arabic text of the ayah and do not retell the translation of the ayah at length. " +
    "Keep the names of Allah and the honorifics as in the source. Start right with the meaning, without phrases like «В этом аяте…» repeated.";
  // A summary of the tafsir exactly as the source gives it is made once for everyone; of a changed text, for this user.
  const rr = checkRanges(b.ranges);
  const source = rr.ok ? await fetchTafsirText(slug, rr.ranges, fetch, c.env.BUCKET, c.env).then((t) => t.text).catch(() => null) : null;
  const hash = await sha16(`${slug}|${targetSec}|${ref}|${text}${toRu ? "|ru" : ""}`);
  const key = source === text ? qcache.summary(hash) : `users/${c.get("user").id}/ai-cache/${hash}.json`;
  const hit = await c.env.BUCKET.get(key).then((o) => o?.json<{ text?: string }>()).catch(() => null);
  if (hit?.text) return c.json({ text: hit.text.slice(0, MAX_TAFSIR_CHARS), estSec: Math.round(estimateSeconds(hit.text)), cached: true });
  const out = await shortenText(c.env, text, task, targetSec, lang);
  await c.env.BUCKET.put(key, JSON.stringify({ text: out }), { httpMetadata: { contentType: "application/json" } }).catch((e) => console.error("summary keep failed", e));
  await logEvent(c.env, c.get("user").id, "quran_tafsir_summary", { detail: { slug, chars: text.length, out: out.length, targetSec } });
  return c.json({ text: out.slice(0, MAX_TAFSIR_CHARS), estSec: Math.round(estimateSeconds(out)) });
});

/**
 * «На русском (перевод ИИ)» (Mi 2026-12-19, only Mi for now): the Arabic tafsir put into Russian by the AI in the
 * manner of its scholar. A long text goes in parts of about 5 000 letters (`part`), one request each, so each answers
 * within a minute; the page asks for them and joins them. The translation of the text exactly as the source gives it
 * is kept for everyone; of a changed text, for this user.
 */
quran.post("/tafsir/translate", async (c) => {
  const user = c.get("user");
  if (!tafsirLib(c.env, user)) return c.json({ error: "no_lib" }, 403);
  if (!c.env.ANTHROPIC_API_KEY) return c.json({ error: "no_ai" }, 409);
  const b = await c.req.json<{ text?: unknown; slug?: unknown; ref?: unknown; ranges?: unknown; part?: unknown }>().catch(() => ({} as never));
  if (!tafsirAllowed(c.env, user, b.slug)) return c.json({ error: "bad_request" }, 400);
  const slug = b.slug;
  const text = String(b.text ?? "").trim();
  if (!text) return c.json({ error: "empty" }, 400);
  if (text.length > MAX_TRANSLATE_CHARS) return c.json({ error: "translate_too_long", maxChars: MAX_TRANSLATE_CHARS }, 400);
  const ref = typeof b.ref === "string" ? b.ref.slice(0, 80) : "";
  const rr = checkRanges(b.ranges);
  const ranges = rr.ok ? rr.ranges : [];
  const src = ranges.length ? await fetchTafsirText(slug, ranges, fetch, c.env.BUCKET, c.env).catch(() => null) : null;
  // Mi 2026-12-19: the text as the source gives it is translated and kept ayah by ayah (by the book's own text of
  // each ayah), so another choice of ayahs (1–3 after 1–5) takes the ready pieces. A changed text goes whole, as before.
  const byAyah = src?.text.trim() === text && src.pieces.length > 0;
  const plan = byAyah
    ? src!.pieces.flatMap((p) => translateParts(p.text).map((t, i, all) => ({ text: t, i, n: all.length, range: { surah: p.surah, from: p.from, to: p.to } })))
    : translateParts(text).map((t, i, all) => ({ text: t, i, n: all.length, range: null as QuranRange | null }));
  const part = Number(b.part ?? 0);
  if (!Number.isInteger(part) || part < 0 || part >= plan.length) return c.json({ error: "bad_request" }, 400);
  const job = plan[part]!;
  const ayahRanges = job.range ? [job.range] : ranges;
  const jobRef = job.range ? `${job.range.surah}:${job.range.from}${job.range.to > job.range.from ? `–${job.range.to}` : ""}` : ref;
  const many = job.n > 1 ? `${job.i}/${job.n}|` : "";
  const key = byAyah
    ? `quran-cache/translate/a1/${await sha16(`translate|${slug}|${jobRef}|${many}${job.text}`)}.json`
    : `users/${user.id}/ai-cache/${await sha16(`translate|${slug}|${ref}|${plan.length > 1 ? `${part}/${plan.length}|` : ""}${job.text}`)}.json`;
  const hit = await c.env.BUCKET.get(key).then((o) => o?.json<{ text?: string }>()).catch(() => null);
  if (hit?.text) return c.json({ text: hit.text, part, parts: plan.length, cached: true });
  // The AI is told the ayahs this piece explains (Arabic and Kuliev from the source) and their theme.
  const ayahs = ayahRanges.length ? await fetchAyahs(ayahRanges, "ru.kuliev", false, fetch, c.env.BUCKET).catch(() => []) : [];
  const names = ayahRanges.length ? await themeNames(c.env).catch(() => new Map<number, string>()) : new Map<number, string>();
  const topics = ayahRanges.length ? themesFor(ayahRanges, names).themes.map((t) => t.name).filter(Boolean).slice(0, 4) : [];
  let out: string;
  try {
    out = await translateTafsir(c.env, { slug, text: job.text, ref: jobRef, topics, ayahs: ayahs.map((a) => ({ key: a.key, ar: a.ar, tr: a.tr })), part: job.i, parts: job.n });
  } catch (e) {
    if (e instanceof TranslateError) return c.json({ error: e.code }, e.status);
    throw e;
  }
  await c.env.BUCKET.put(key, JSON.stringify({ text: out }), { httpMetadata: { contentType: "application/json" } }).catch((e) => console.error("translate keep failed", e));
  // «Библиотека тафсиров»: the same words, with their themes, for the search (hadiths of Quran.Foundation are not kept).
  if (job.range && isQuoteBook(slug)) await keepTranslation(c.env, slug, job.range, out, job.i).catch((e) => console.error("library keep failed", e));
  await logEvent(c.env, user.id, "quran_tafsir_translate", { detail: { slug, chars: job.text.length, out: out.length, part, parts: plan.length, ref: jobRef } });
  return c.json({ text: out, part, parts: plan.length });
});

/**
 * «Цитаты из тафсиров» (Mi 2026-12-19): exact passages of one book for one ayah, each with its theme, its ayah and, for
 * an Arabic book, a translation. The page asks book by book and ayah by ayah and shows the cards as they come.
 */
quran.post("/tafsir/quotes", async (c) => {
  if (!quotesAllowed(c.env, c.get("user"))) return c.json({ error: "forbidden" }, 403);
  const b = await c.req.json<{ book?: unknown; surah?: unknown; ayah?: unknown; mode?: unknown }>().catch(() => ({} as never));
  const surah = Number(b.surah), ayah = Number(b.ayah);
  const mode = b.mode === undefined ? "key" : b.mode;
  if (!isQuoteMode(mode)) return c.json({ error: "bad_request" }, 400);
  if (!isQuoteBook(b.book) || !Number.isInteger(surah) || surah < 1 || surah > 114 || !Number.isInteger(ayah) || ayah < 1 || ayah > (SURAH_AYAHS[surah - 1] ?? 0)) return c.json({ error: "bad_request" }, 400);
  const r = await findQuotes(c.env, b.book, surah, ayah, fetch, c.env.BUCKET, mode);
  if (!r.cached && !r.empty) await logEvent(c.env, c.get("user").id, "quran_tafsir_quotes", { detail: { book: b.book, key: `${surah}:${ayah}`, n: r.quotes.length, mode } });
  return c.json(r);
});

/**
 * «Языковой разбор аята» (Mi 2026-12-20, по его образцу): the prompt is Mi's to read and replace from the page
 * («чтобы промпт можно было вставлять самому»); an empty one brings the starting prompt back.
 */
quran.get("/tafsir/analysis/prompt", async (c) => {
  const user = c.get("user");
  if (!quotesAllowed(c.env, user)) return c.json({ error: "forbidden" }, 403);
  const own = await c.env.BUCKET.get(analysisPromptKey(user.id)).then((o) => o?.text()).catch(() => undefined);
  const prompt = analysisPrompt(own);
  return c.json({ prompt, own: prompt !== ANALYSIS_PROMPT_DEFAULT, defaultPrompt: ANALYSIS_PROMPT_DEFAULT });
});
quran.put("/tafsir/analysis/prompt", async (c) => {
  const user = c.get("user");
  if (!quotesAllowed(c.env, user)) return c.json({ error: "forbidden" }, 403);
  const b = await c.req.json<{ prompt?: unknown }>().catch(() => ({} as never));
  if (b.prompt !== undefined && typeof b.prompt !== "string") return c.json({ error: "bad_request" }, 400);
  const text = String(b.prompt ?? "").trim();
  if (text.length > ANALYSIS_PROMPT_MAX) return c.json({ error: "prompt_too_long" }, 400);
  if (!text || text === ANALYSIS_PROMPT_DEFAULT) await c.env.BUCKET.delete(analysisPromptKey(user.id));
  else await c.env.BUCKET.put(analysisPromptKey(user.id), text, { httpMetadata: { contentType: "text/plain; charset=utf-8" } });
  await logEvent(c.env, user.id, "quran_analysis_prompt", { detail: { chars: text.length, own: Boolean(text) && text !== ANALYSIS_PROMPT_DEFAULT } });
  const prompt = analysisPrompt(text);
  return c.json({ prompt, own: prompt !== ANALYSIS_PROMPT_DEFAULT });
});
/** The analysis of one ayah by the chosen books and the user's prompt; the page asks ayah by ayah. */
quran.post("/tafsir/analysis", async (c) => {
  const user = c.get("user");
  if (!quotesAllowed(c.env, user)) return c.json({ error: "forbidden" }, 403);
  const b = await c.req.json<{ surah?: unknown; ayah?: unknown; books?: unknown; force?: unknown }>().catch(() => ({} as never));
  const surah = Number(b.surah), ayah = Number(b.ayah);
  if (!Number.isInteger(surah) || surah < 1 || surah > 114 || !Number.isInteger(ayah) || ayah < 1 || ayah > (SURAH_AYAHS[surah - 1] ?? 0)) return c.json({ error: "bad_request" }, 400);
  const own = await c.env.BUCKET.get(analysisPromptKey(user.id)).then((o) => o?.text()).catch(() => undefined);
  const r = await makeAnalysis(c.env, { surah, ayah, books: analysisBooks(b.books), prompt: analysisPrompt(own), force: b.force === true }, fetch, c.env.BUCKET);
  if (!r.cached) await logEvent(c.env, user.id, "quran_analysis", { detail: { key: r.key, books: r.books.length, chars: r.text.length } });
  return c.json(r);
});

/**
 * «Блокнот к связке аятов» (Mi 2026-12-19): the picked passages and own notes, kept by ayah for good. The page loads the
 * whole notebook once and sends it back whole after a change (one small JSON in the user's folder).
 */
const notebookKey = (uid: number) => `users/${uid}/quran/notebook.json`;
quran.get("/notebook", async (c) => {
  const user = c.get("user");
  if (!quotesAllowed(c.env, user)) return c.json({ error: "forbidden" }, 403);
  const raw = await c.env.BUCKET.get(notebookKey(user.id)).then((o) => o?.json()).catch(() => null);
  const r = NotebookSchema.safeParse(raw ?? { items: [] });
  return c.json(r.success ? r.data : { items: [] });
});
quran.put("/notebook", async (c) => {
  const user = c.get("user");
  if (!quotesAllowed(c.env, user)) return c.json({ error: "forbidden" }, 403);
  const r = NotebookSchema.safeParse(await c.req.json().catch(() => null));
  if (!r.success) return c.json({ error: "bad_request" }, 400);
  await c.env.BUCKET.put(notebookKey(user.id), JSON.stringify(r.data), { httpMetadata: { contentType: "application/json" } });
  return c.json({ ok: true, n: r.data.items.length });
});

/**
 * «Текст для диктора» (Mi 2026-12-23): the text of the tafsir as the narrator reads it — stress, tones, no numbers of
 * someone else's list. It is kept by the text it was made of (lib/say-text.ts): the tafsir page, «Ролик» and a post of
 * «Контент-завод» with the same words share it, and a changed text is a new one, nobody has looked at yet.
 */
const sayView = (env: Env, text: string, s: Awaited<ReturnType<typeof loadSay>>) => {
  const say = s.say ?? text;
  return { say: s.say, by: s.by, missing: s.missing, plain: plainSay(say), diff: sayDiff(text, say), ai: Boolean(env.ANTHROPIC_API_KEY), tones: SAY_TAGS.map((t) => t.label), pauses: SAY_PAUSES.map((p) => p.label) };
};
quran.post("/tafsir/say", async (c) => {
  const b = await c.req.json<{ text?: unknown }>().catch(() => ({} as never));
  const text = String(b.text ?? "").trim();
  if (!text) return c.json({ error: "empty" }, 400);
  if (text.length > MAX_TAFSIR_CHARS) return c.json({ error: "tafsir_too_long" }, 400);
  return c.json(sayView(c.env, text, await loadSay(c.env, c.get("user").id, text)));
});
/** Kept as the user left it: edited, taken from the AI, or `say: null` — looked at and read as it is. */
quran.put("/tafsir/say", async (c) => {
  const b = await c.req.json<{ text?: unknown; say?: unknown; by?: unknown; missing?: unknown }>().catch(() => ({} as never));
  const text = String(b.text ?? "").trim();
  if (!text) return c.json({ error: "empty" }, 400);
  if (text.length > MAX_TAFSIR_CHARS) return c.json({ error: "tafsir_too_long" }, 400);
  const say = typeof b.say === "string" ? cleanSay(b.say) : "";
  if (say.length > MAX_SAY_CHARS) return c.json({ error: "say_too_long" }, 400);
  if (b.say != null && !/[\p{L}\p{N}]/u.test(plainSay(say))) return c.json({ error: "say_empty" }, 400);
  const by: SayBy = !say || say === text ? "asis" : b.by === "ai" ? "ai" : "hand";
  const user = c.get("user"), missing = Array.isArray(b.missing) ? b.missing.filter((x): x is number => Number.isInteger(x)) : [];
  await saveSay(c.env, user.id, text, by === "asis" ? null : say, by, missing);
  return c.json(sayView(c.env, text, missing.length ? await loadSay(c.env, user.id, text) : { say: by === "asis" ? null : say, by, missing: [] }));
});
/** «Подготовить»: the AI marks the paragraphs the page sends (all, or only the ones added since). */
quran.post("/tafsir/say/prepare", async (c) => {
  const user = c.get("user");
  const b = await c.req.json<{ blocks?: unknown; ref?: unknown; again?: unknown }>().catch(() => ({} as never));
  const blocks = Array.isArray(b.blocks) ? b.blocks.map((x) => String(x ?? "").trim()).filter(Boolean) : [];
  const size = blocks.reduce((n, x) => n + x.length, 0);
  if (!blocks.length || blocks.length > 60 || blocks.some((x) => sayBlocks(x).length !== 1)) return c.json({ error: "bad_request" }, 400);
  if (size > MAX_TAFSIR_CHARS) return c.json({ error: "tafsir_too_long" }, 400);
  try {
    const r = await prepareSay(c.env, user.id, blocks, typeof b.ref === "string" ? b.ref.slice(0, 80) : "", b.again === true);
    if (r.asked) await logEvent(c.env, user.id, "quran_tafsir_say", { detail: { chars: size, blocks: blocks.length, asked: r.asked } });
    return c.json({ blocks: r.blocks });
  } catch (e) {
    if (e instanceof SayError) return c.json({ error: e.code }, e.status);
    throw e;
  }
});

/** The voice the page sends (the one of «Настройки → Голос»), checked as saved settings are. */
function tafsirVoice(x: unknown) {
  const r = VoicePrefsSchema.safeParse(x ?? {});
  if (!r.success || !r.data.voice) throw new QuranError("no_voice", 400, "Выберите голос диктора.");
  return r.data;
}

/** A spec carrying only what voicing the tafsir needs. */
function tafsirOnlySpec(slug: QuranTafsir, text: string, vp: ReturnType<typeof tafsirVoice>, ranges: { surah: number; from: number; to: number }[] | null, say?: string): TextReelSpec {
  return parseTextReelSpec({
    text: "x", voice: vp.voice, arabicVoice: vp.arabicVoice, style: vp.style, speed: vp.speed, elevenModel: vp.elevenModel, pauseSec: vp.pauseSec,
    // Without the ayahs (an old page) nothing is compared with the source, and the pieces are kept for the user only.
    quran: { reciter: "ar.alafasy", ranges: ranges ?? [{ surah: 1, from: 1, to: 1 }], ayahs: [{ key: "1:1", n: 1, ar: "x", tr: "" }], tafsir: { slug, text, ...(say ? { say } : {}) } },
  });
}

/** Voices the pieces not kept yet (a few at a time); an error text, or null when all are there. */
async function voicePieces(env: Env, plan: TafsirPiece[], spec: TextReelSpec): Promise<string | null> {
  let next = 0, failed: string | null = null;
  const worker = async () => {
    for (let i = next++; i < plan.length && !failed; i = next++) {
      const p = plan[i]!;
      if (await env.BUCKET.head(p.key)) continue;
      try {
        const out = await ttsPiece(p.provider, p.id, p.piece.text, { style: spec.style, speed: spec.speed, elevenModel: spec.elevenModel, arabic: p.piece.arabic, keys: ttsKeys(env), signal: AbortSignal.timeout(90_000) });
        await env.BUCKET.put(p.key, out.audio, { httpMetadata: { contentType: out.format === "wav" ? "audio/wav" : "audio/mpeg" } });
        if (out.alignment?.characters?.length) await env.BUCKET.put(`${p.key}.json`, JSON.stringify(out.alignment), { httpMetadata: { contentType: "application/json" } });
      } catch (e) {
        console.error("piece voice failed", e);
        failed = ttsErrorText(p.provider, e).slice(0, 200);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(...plan.map((p) => ttsParallel(p.provider)), plan.length) }, worker));
  return failed;
}

/** «провайдер:голос|манера|скорость» — how a tried narrator voice is remembered in the project. */
const voiceTrace = (vp: ReturnType<typeof tafsirVoice>) => `${vp.voice!.provider}:${vp.voice!.id}|${vp.style}|${vp.speed.toFixed(2)}`.slice(0, 120);
async function traceVoice(env: Env, userId: number, projectId: unknown, vp: ReturnType<typeof tafsirVoice>) {
  if (typeof projectId !== "string" || !/^[\w-]{36}$/.test(projectId)) return;
  const v = voiceTrace(vp);
  if (!/^[\w.:|-]{3,120}$/.test(v)) return;
  await updateState(env, userId, "quran", projectId, (s) => ({ ...s, voices: addTrace(s.voices, v) })).catch(() => null);
}

/**
 * «Прослушать тафсир»: the narrator reads the text piece by piece. Each piece is kept, so listening again is free
 * and the reel uses exactly what was heard.
 */
quran.post("/tafsir/voice", async (c) => {
  const user = c.get("user");
  const b = await c.req.json<{ slug?: unknown; text?: unknown; voice?: unknown; ranges?: unknown; projectId?: unknown; kept?: unknown; say?: unknown }>().catch(() => ({} as never));
  const r = await voiceTafsir(c.env, user, b);
  if ("no" in r) return c.json(r.no, r.status);
  await traceVoice(c.env, user.id, b.projectId, r.narrator);
  return c.json({ parts: r.parts, rate: r.rate, estSec: r.estSec });
});
/** What the narrator has read, piece by piece, or why he has not. */
export interface Voiced { parts: { url: string; pause: number; key?: string }[]; rate: number; narrator: ReturnType<typeof tafsirVoice> }
export interface NotVoiced { no: { error: string; detail?: string }; status: 400 | 403 | 409 | 502 }
const notVoiced = (status: NotVoiced["status"], error: string, detail?: string): NotVoiced => ({ no: { error, ...(detail ? { detail } : {}) }, status });
const allKept = async (env: Env, plan: TafsirPiece[]) => (await Promise.all(plan.map((p) => env.BUCKET.head(p.key)))).every(Boolean);
/**
 * Voices a tafsir as the reel does. `kept`: only a recording made before (Mi 2026-12-22: the narrator is paid, he reads
 * only on «Озвучить»). A thread of «Контент-завод» voices its reels by it before the build, so a build made again costs nothing.
 */
export async function voiceTafsir(env: Env, user: UserRow, b: { slug?: unknown; text?: unknown; voice?: unknown; ranges?: unknown; kept?: unknown; say?: unknown }): Promise<(Voiced & { estSec: number }) | NotVoiced> {
  if (typeof b.slug !== "string" || !(b.slug in QURAN_TAFSIRS)) return notVoiced(400, "bad_request");
  if (!tafsirAllowed(env, user, b.slug)) return notVoiced(403, "no_lib");
  const text = String(b.text ?? "").trim();
  if (!text) return notVoiced(400, "empty");
  if (text.length > MAX_TAFSIR_CHARS) return notVoiced(400, "tafsir_too_long");
  const vp = tafsirVoice(b.voice);
  const rr = checkRanges(b.ranges);
  let spec: TextReelSpec;
  // The prepared text is found by the text itself; one sentence tried on «Текст для диктора» comes with its own.
  const say = typeof b.say === "string" ? cleanSay(b.say).slice(0, MAX_SAY_CHARS) || undefined : await saidText(env, user.id, text);
  try { spec = tafsirOnlySpec(b.slug as QuranTafsir, text, vp, rr.ok ? rr.ranges : null, say); } catch (e) { return notVoiced(400, "bad_request", String((e as Error).message).slice(0, 200)); }
  let plan: TafsirPiece[];
  try { plan = await tafsirPlan(env, user.id, rr.ok ? spec : { ...spec, quran: { ...spec.quran!, ranges: [] } }); } catch { return notVoiced(409, "voice_not_ready"); }
  if (b.kept === true && !(await allKept(env, plan))) return notVoiced(409, "not_voiced", "Этот текст ещё не озвучен этим голосом: нажмите «Озвучить».");
  const failed = await voicePieces(env, plan, spec);
  if (failed) return notVoiced(502, "voice_failed", failed);
  // Готовую запись страница спрашивает сама, при каждом открытии: это не прослушивание.
  if (b.kept !== true) await logEvent(env, user.id, "quran_tafsir_voice", { detail: { pieces: plan.length, chars: text.length, provider: vp.voice!.provider } });
  return {
    parts: await Promise.all(plan.map(async (p) => ({ url: await presign(env, p.key, "GET", 3600), pause: p.piece.pause }))),
    // What the service did not do itself is sped up in the reel, and on the page by the player.
    rate: plan[0] ? restSpeed(plan[0].provider, spec.elevenModel, spec.speed) : 1, narrator: vp,
    estSec: Math.round(estimateSeconds(tafsirShown(spec.quran!.tafsir!), spec.speed, spec.pauseSec)),
  };
}

/**
 * «Прослушать перевод»: the narrator reads the translation of the chosen ayahs, exactly as the source gives it.
 * Each piece is kept in the shared base: the same translation in the same voice is voiced once for everyone,
 * coming back to a voice tried before is instant, and the reel uses exactly what was heard.
 */
quran.post("/translation/voice", async (c) => {
  const user = c.get("user");
  const b = await c.req.json<{ ranges?: unknown; translation?: unknown; basmala?: unknown; voice?: unknown; projectId?: unknown }>().catch(() => ({} as never));
  const r = await voiceTranslation(c.env, user.id, b);
  if ("no" in r) return c.json(r.no, r.status);
  await traceVoice(c.env, user.id, b.projectId, r.narrator);
  return c.json({ parts: r.parts, rate: r.rate });
});
/** Voices the translation of these ayahs as the reel does (`kept`: as in `voiceTafsir`). */
export async function voiceTranslation(env: Env, userId: number, b: { ranges?: unknown; translation?: unknown; basmala?: unknown; voice?: unknown }, kept = false): Promise<Voiced | NotVoiced> {
  const ch = readChoice(b);
  if (ch.translation === "none") return notVoiced(400, "read_no_translation");
  const vp = tafsirVoice(b.voice);
  const ayahs = await fetchAyahs(ch.ranges, ch.translation, ch.basmala, fetch, env.BUCKET);
  let spec: TextReelSpec;
  try {
    spec = parseTextReelSpec({
      text: "x", voice: vp.voice, arabicVoice: vp.arabicVoice, style: vp.style, speed: vp.speed, elevenModel: vp.elevenModel, pauseSec: vp.pauseSec,
      quran: { reciter: "ar.alafasy", translation: ch.translation, read: "tr", ranges: ch.ranges, ayahs },
    });
  } catch (e) { return notVoiced(400, "bad_request", String((e as Error).message).slice(0, 200)); }
  let plans: TafsirPiece[][];
  try { plans = await translationPlan(env, userId, spec); } catch { return notVoiced(409, "voice_not_ready"); }
  if (kept && !(await allKept(env, plans.flat()))) return notVoiced(409, "not_voiced");
  const failed = await voicePieces(env, plans.flat(), spec);
  if (failed) return notVoiced(502, "voice_failed", failed);
  if (!kept) await logEvent(env, userId, "quran_translation_voice", { detail: { ayahs: ayahs.length, provider: vp.voice!.provider } });
  // One list to play: the pieces of each ayah, with the pause between ayahs after its last piece.
  const parts = await Promise.all(plans.flatMap((plan, i) => plan.map(async (p, k) => ({
    url: await presign(env, p.key, "GET", 3600), pause: k < plan.length - 1 ? p.piece.pause : i < plans.length - 1 ? AYAH_PAUSE_SEC : 0, key: ayahs[i]!.key,
  }))));
  const first = plans.flat()[0];
  return { parts, rate: first ? restSpeed(first.provider, spec.elevenModel, spec.speed) : 1, narrator: vp };
}

/** Pause between ayahs when the page plays the translation (as AYAH_GAP_SEC in the reel). */
const AYAH_PAUSE_SEC = 0.6;

/** «Записать свой голос»: the page sends the recording straight to storage. */
quran.post("/tafsir/own", async (c) => {
  const b = await c.req.json<{ size?: unknown; type?: unknown }>().catch(() => ({} as never));
  const size = Number(b.size);
  if (!(size > 0) || size > MAX_TAFSIR_REC_BYTES) return c.json({ error: "bad_size", maxBytes: MAX_TAFSIR_REC_BYTES }, 400);
  const id = crypto.randomUUID();
  const key = tafsirOwnKey(c.get("user").id, id);
  return c.json({ id, uploadUrl: await presign(c.env, key, "PUT", 3600) });
});

/** The recording to listen to again (a link for an hour). */
quran.get("/tafsir/own/:id", async (c) => {
  const id = c.req.param("id");
  if (!/^[0-9a-f-]{36}$/.test(id)) return c.json({ error: "bad_request" }, 400);
  const key = tafsirOwnKey(c.get("user").id, id);
  if (!(await c.env.BUCKET.head(key))) return c.json({ error: "not_found" }, 404);
  return c.json({ id, url: await presign(c.env, key, "GET", 3600) });
});

const MAX_TAFSIR_REC_BYTES = 50 * 1024 * 1024;

/**
 * «Показать кадры»: stock photos and clips for the chosen themes or the user's own words, to pick from.
 * Each press is one search per theme and service (Pixabay allows 100 a minute, Pexels 200 an hour); a topic without
 * themes («Что в кадре»: горы, мечети…) is kept in the shared base, where the reel takes it from too (`quranStock`).
 */
quran.post("/stock", async (c) => {
  const b = await c.req.json<{ themes?: unknown; query?: unknown; noPeople?: boolean; source?: unknown; format?: unknown; count?: unknown }>().catch(() => ({} as never));
  if (!c.env.PIXABAY_API_KEY && !c.env.PEXELS_API_KEY) return c.json({ error: "no_stock" }, 409);
  let spec: TextReelSpec;
  try {
    spec = parseTextReelSpec({ text: "x", voice: { provider: "openai", id: "alloy" }, visuals: {
      own: false, stock: true, themes: Array.isArray(b.themes) ? b.themes.slice(0, 6) : [], query: typeof b.query === "string" ? b.query.slice(0, 80) : "",
      noPeople: b.noPeople !== false, source: typeof b.source === "string" ? b.source : "pixabay",
    } });
  } catch (e) {
    return c.json({ error: "bad_request", detail: String((e as Error).message).slice(0, 200) }, 400);
  }
  const vertical = b.format !== "16:9";
  const count = Math.min(60, Math.max(6, Number(b.count) || 24));
  // У каждого кадра свой номер: по нему страница узнаёт кадр, который человек уже забраковал («Обновить», дискета).
  return c.json({ shots: (await quranStock(c.env, spec, count, vertical)).map((m) => ({ ...m, id: frameId(m) })) });
});

/**
 * The free photo of each ready look (Mi 2026-12-13: «у каждого вида своё фото: горы, море, цветы, Мекка, Медина, лес»):
 * the card shows it while nothing is picked, so a reel can be made without choosing anything. One search per look,
 * kept in the shared base for 12 hours (a Pixabay link lives about a day); Pexels first, its links do not expire.
 */
const LOOK_BGS_KEY = "quran-cache/look-bgs.json";
const LOOK_BGS_TTL = 12 * 3600_000;
/**
 * A stock picture through our own address, for the preview of «Вид кадра» (Mi 2026-12-15): the page colours the frame
 * itself, pixel by pixel, and a browser gives the pixels only of a picture that came with a permission (CORS). When a
 * stock CDN sends none, the page asks for the same picture here. Only pictures of the stock CDNs (stockHost).
 */
const PIC_MAX_BYTES = 30 * 1024 * 1024;
quran.get("/pic", async (c) => {
  const u = c.req.query("u") ?? "";
  if (!stockHost(u)) return c.json({ error: "bad_url" }, 400);
  const r = await fetch(u, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
  const type = r?.headers.get("content-type") ?? "";
  // Только картинка и только обычного размера: адрес не должен служить воротами для больших файлов.
  if (!r?.ok || !r.body || !type.startsWith("image/") || Number(r.headers.get("content-length") ?? 0) > PIC_MAX_BYTES) return c.json({ error: "no_picture" }, 502);
  return new Response(r.body, { headers: { "content-type": type, "cache-control": "private, max-age=3600" } });
});

/**
 * Аудио чужих CDN для голоса под полоской времени (Mi 2026-12-19): страница складывает куски в одну запись и должна
 * прочитать их байты, а у CDN записи перевода Кулиева и Quran.Foundation нет разрешения CORS. Только эти адреса и
 * только звук до 40 МБ: адрес не должен служить воротами куда угодно.
 */
const AUDIO_PROXY_MAX_BYTES = 40 * 1024 * 1024;
export function audioProxyOk(u: string): boolean {
  let url: URL;
  try { url = new URL(u); } catch { return false; }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
  if (url.hostname === "cdn.islamic.network") return url.pathname.startsWith("/quran/audio/");
  return ["verses.quran.foundation", "verses.quran.com", "audio.qurancdn.com"].includes(url.hostname);
}
quran.get("/audio", async (c) => {
  const u = c.req.query("u") ?? "";
  if (!audioProxyOk(u)) return c.json({ error: "bad_url" }, 400);
  const r = await fetch(u, { headers: { "User-Agent": "montazh24-bot" }, signal: AbortSignal.timeout(30_000) }).catch(() => null);
  const type = r?.headers.get("content-type") ?? "";
  if (!r?.ok || !r.body || !(type.startsWith("audio/") || type === "application/octet-stream" || type === "binary/octet-stream")
    || Number(r.headers.get("content-length") ?? 0) > AUDIO_PROXY_MAX_BYTES) return c.json({ error: "no_audio" }, 502);
  return new Response(r.body, { headers: { "content-type": type.startsWith("audio/") ? type : "audio/mpeg", "cache-control": "private, max-age=86400" } });
});

quran.get("/look-bgs", async (c) => {
  type Bg = { url: string; thumb?: string; title: string; q: string };
  const hit = await c.env.BUCKET.get(LOOK_BGS_KEY).then((o) => o?.json<{ at: number; bgs: Record<string, Bg> }>()).catch(() => null);
  // A new look (2026-12-17: виды с темой) has no photo in the saved set yet: the set is gathered again, at most every
  // half hour (a search that keeps finding nothing must not cost a stock request on every page open).
  const cards = [QURAN_STD_CARD, ...QURAN_PIN_LOOKS];
  const full = !!hit && cards.every((l) => hit.bgs[l.id]);
  if (hit && Date.now() - hit.at < (full ? LOOK_BGS_TTL : 30 * 60_000) && Object.keys(hit.bgs).length) return c.json({ bgs: hit.bgs });
  if (!c.env.PIXABAY_API_KEY && !c.env.PEXELS_API_KEY) return c.json({ bgs: {} });
  const bgs: Record<string, Bg> = {};
  await Promise.all(cards.map(async (l) => {
    const spec = parseTextReelSpec({ text: "x", voice: { provider: "openai", id: "alloy" }, visuals: { own: false, stock: true, themes: [], query: l.bg.q, noPeople: true, source: "pexels" } });
    const shots = await stockMedia(c.env, spec, 8, true, STOCK_UNFIT).catch(() => []);
    const ph = shots.find((s) => s.type === "image");
    if (ph) bgs[l.id] = { url: ph.url, thumb: ph.thumb, title: l.bg.title, q: l.bg.q };
  }));
  if (Object.keys(bgs).length) await c.env.BUCKET.put(LOOK_BGS_KEY, JSON.stringify({ at: Date.now(), bgs }), { httpMetadata: { contentType: "application/json" } });
  return c.json({ bgs });
});

/**
 * Единый экран (Mi 2026-12-18): в плашке «Фон» сразу видны кадры по теме выбранного вида (горы, море, облака…), без
 * поиска. Подборка общая для всех: один поиск на вид и на форму кадра (вертикальный или горизонтальный), хранится в общей
 * базе 12 часов, как фото видов (ссылка Pixabay живёт около суток); пустая — полчаса, чтобы не искать на каждом открытии.
 */
quran.get("/look-shots", async (c) => {
  const card = [QURAN_STD_CARD, ...QURAN_PIN_LOOKS].find((l) => l.id === c.req.query("look"));
  if (!card) return c.json({ error: "bad_look" }, 400);
  const vertical = c.req.query("format") !== "16:9";
  if (!c.env.PIXABAY_API_KEY && !c.env.PEXELS_API_KEY) return c.json({ shots: [] });
  // Оба стока по очереди, как у «Что в кадре»; кадры с людьми и лицами отсеиваются всегда.
  const spec = parseTextReelSpec({ text: "x", voice: { provider: "openai", id: "alloy" }, visuals: { own: false, stock: true, themes: [], query: card.bg.q, noPeople: true, source: "both" } });
  const find = () => stockMedia(c.env, spec, 24, vertical, STOCK_UNFIT).catch(() => []);
  return c.json({ shots: await sharedShots(c.env, `quran-cache/look-shots/${card.id}-${vertical ? "v" : "h"}.json`, 30 * 60_000, find) });
});

/**
 * «По смыслу аятов» (Mi 2026-12-20): the shots the reel will take for the chosen ayahs when nothing is picked, each
 * under its ayah (горы → горы, пчёлы → пчела). The words are asked once per ayah for everyone (shared base), the
 * searches are kept 12 hours, so the reel finds the same shots. Only for the owner so far; whether a reel takes them
 * is the switch in «Фон», kept with the page's choice (its own in every thread, Mi 2026-12-24).
 */
quran.post("/meaning-shots", async (c) => {
  const b = await c.req.json<{ ranges?: unknown; translation?: unknown; basmala?: unknown; read?: unknown; format?: unknown; source?: unknown; fallback?: unknown; placed?: unknown; refused?: unknown; turns?: unknown; thread?: unknown }>().catch(() => ({} as never));
  if (!c.env.PIXABAY_API_KEY && !c.env.PEXELS_API_KEY) return c.json({ shots: [] });
  const uid = c.get("user").id;
  if (!isOwner(c.env, uid)) return c.json({ shots: [] });
  const ch = readChoice(b);
  const ayahs = await fetchAyahs(ch.ranges, ch.translation, ch.basmala, fetch, c.env.BUCKET);
  const source = typeof b.source === "string" && (STOCK_SOURCE_IDS as readonly string[]).includes(b.source) ? b.source as StockSource : "both";
  const shots = await meaningMedia(c.env, {
    ayahs, read: readOf(b.read), speed: 1, source, noPeople: true, fallback: typeof b.fallback === "string" ? b.fallback.slice(0, 80) : "",
    // «Обновить» in «Фон» (Mi 2026-12-24): the frames that stay stand at their places, the ones turned down do not come back.
    placed: await placedMedia(c.env, readPlaced(b.placed, REEL_PLACED), (ids) => photoViews(c.env, uid, ids)), refused: readRefused(b.refused), turns: readTurns(b.turns),
    // On a thread's page: the frames its other reels have are not shown, the reel will not take them either.
    taken: await threadTaken(c.env, uid, threadOf(b.thread), ayahs),
  }, b.format !== "16:9");
  // Every stock frame goes with its number: the page keeps it by the number, not by a link that changes.
  return c.json({ shots: shots.map((s) => ({ ...s, ...(s.photo ? {} : { id: frameId(s) }), ayah: s.beat !== undefined ? ayahs[s.beat]?.key : undefined })) });
});

/** Own photos and videos: the page sends each file straight to storage. The project is made at the first file. */
quran.post("/media", async (c) => {
  const user = c.get("user");
  const b = await c.req.json<{ projectId?: string; size?: number; type?: string; name?: string }>().catch(() => ({} as never));
  const type = b.type === "video" ? "video" : b.type === "image" ? "image" : null;
  if (!type) return c.json({ error: "bad_type" }, 400);
  const size = Number(b.size);
  if (!(size > 0) || size > MAX_MEDIA_BYTES[type]) return c.json({ error: "bad_size", maxBytes: MAX_MEDIA_BYTES[type] }, 400);
  const projectId = await ensureQuranProject(c.env, user.id, b.projectId);
  const n = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM text_media WHERE project_id = ?`).bind(projectId).first<{ n: number }>();
  if ((n?.n ?? 0) >= MAX_MEDIA_PER_PROJECT) return c.json({ error: "too_many_media" }, 400);
  const id = crypto.randomUUID();
  const key = keys.textMedia(user.id, projectId, id);
  await c.env.DB.prepare(`INSERT INTO text_media (id, project_id, user_id, key, type, name, bytes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id, projectId, user.id, key, type, String(b.name ?? "").slice(0, 80) || null, Math.round(size), Date.now()).run();
  return c.json({ projectId, id, uploadUrl: await presign(c.env, key, "PUT", 3600) });
});

quran.delete("/media/:id", async (c) => {
  const row = await c.env.DB.prepare(`SELECT key FROM text_media WHERE id = ? AND user_id = ?`).bind(c.req.param("id"), c.get("user").id).first<{ key: string }>();
  if (row) {
    await c.env.BUCKET.delete(row.key);
    await c.env.DB.prepare(`DELETE FROM text_media WHERE id = ?`).bind(c.req.param("id")).run();
  }
  return c.json({ ok: true });
});

const MAX_MEDIA_BYTES = { image: 40 * 1024 * 1024, video: 400 * 1024 * 1024 } as const;
const MAX_MEDIA_PER_PROJECT = 40;

/** This user's Quran project (an id from the page), or a new one. */
async function ensureQuranProject(env: Env, userId: number, projectId: string | undefined, title?: string): Promise<string> {
  if (projectId) {
    const p = await env.DB.prepare(`SELECT id FROM projects WHERE id = ? AND user_id = ? AND kind = 'quran'`).bind(projectId, userId).first();
    if (!p) throw new QuranError("not_found", 404);
    if (title) await env.DB.prepare(`UPDATE projects SET title = ? WHERE id = ?`).bind(title, projectId).run();
    return projectId;
  }
  const id = crypto.randomUUID();
  // The made video (recitation + pictures) is small and already a working copy, so it is never replaced.
  await env.DB.prepare(`INSERT INTO projects (id, user_id, source_key, title, kind, source_compact, created_at) VALUES (?, ?, ?, ?, 'quran', 1, ?)`)
    .bind(id, userId, keys.source(userId, id), title ?? "Коран", Date.now()).run();
  return id;
}

/** Admin: does the Quran.Foundation key work? */
quran.get("/qf-check", async (c) => {
  if (!isAdmin(c.env, c.get("user").id)) return c.json({ error: "forbidden" }, 403);
  if (!qfConfigured(c.env)) return c.json({ ok: false, detail: "Ключ не добавлен (QF_CLIENT_ID, QF_CLIENT_SECRET)" });
  return c.json(await qfCheck(c.env));
});

/** Admin: which reciters give word timings and is there a Russian word-by-word translation (answers kept in R2). */
quran.get("/qf-words", async (c) => {
  if (!isAdmin(c.env, c.get("user").id)) return c.json({ error: "forbidden" }, 403);
  if (!qfConfigured(c.env)) return c.json({ ok: false, lines: ["Ключ не добавлен (QF_CLIENT_ID, QF_CLIENT_SECRET)"] });
  return c.json(await qfWordsCheck(c.env, fetch, c.env.BUCKET));
});

/** «Собрать»: one render is charged as for a video (admins: free); the job goes to the queue. */
/** Where in the frame the QR code was moved (its middle, a part of the width and of the height) and when it shows; anything else is left out. */
function qrPlace(x: unknown, when: unknown, y?: unknown): { qrX?: number; qrY?: number; qrWhen?: QrWhen } {
  const part = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1 ? Math.round(v * 1000) / 1000 : undefined);
  const px = part(x), py = part(y);
  return {
    ...(px !== undefined ? { qrX: px } : {}),
    ...(py !== undefined ? { qrY: py } : {}),
    ...((QR_WHEN as readonly unknown[]).includes(when) ? { qrWhen: when as QrWhen } : {}),
  };
}

/** The thread of «Контент-завод» a request is about, its id; whose it is, the query itself checks. */
const threadOf = (x: unknown): string | undefined => (typeof x === "string" && /^[0-9a-f-]{36}$/.test(x) ? x : undefined);
/** The choices of a reel as the page sends them (`POST /quran/render`). */
export interface QuranRenderBody {
    ranges?: unknown; translation?: unknown; basmala?: unknown; istiadha?: unknown; reciter?: unknown; output?: unknown; title?: unknown; projectId?: string; show?: unknown;
    visuals?: { own?: boolean; stock?: boolean; source?: unknown; picked?: unknown; shuffle?: boolean; themes?: unknown; query?: unknown; noPeople?: boolean; meaning?: boolean; placed?: unknown; refused?: unknown; thread?: unknown; motion?: unknown; transition?: unknown;
      grade?: unknown; gradeAmt?: unknown; vignette?: unknown; grain?: unknown; dim?: unknown; shotSec?: unknown; autoShot?: boolean; slowmo?: unknown; fit?: unknown; skip?: unknown };
    format?: string; titleText?: string; color?: string; lookId?: unknown;
    subtitles?: { enabled?: boolean; ayahOn?: boolean; trOn?: boolean; trText?: boolean; label?: boolean; labelFmt?: unknown; reciterName?: boolean; num?: boolean; numMark?: unknown; hl?: boolean; learn?: boolean; positionY?: number; topic?: boolean; topicSrc?: unknown;
      /** Единый экран: переносы подписей (зоны), сдвиг блока текста и шрифты на выбор у вида из ленты. */
      at?: unknown; dy?: unknown; arFont?: unknown; trFont?: unknown; qrX?: unknown; qrY?: unknown;
      /** Перевод карточки (Mi 2026-12-24): «Заглавные», размер и место, куда его перенесли отдельно от аята. */
      trCaps?: unknown; trPx?: unknown; trUp?: unknown; trGap?: unknown; trY?: unknown; put?: unknown };
    /** Вид ленты с правками человека: стиль целиком (снимок). Нет — вид из коробки. */
    lookStyle?: unknown;
    read?: unknown; trWhen?: unknown; trVoice?: unknown; narrator?: unknown; stopFade?: unknown;
    tafsir?: { slug?: unknown; text?: unknown; voice?: unknown; ownId?: unknown; showText?: unknown; narrator?: unknown; sources?: unknown; passport?: unknown; caption?: unknown };
    /** The «QR-код» capsule under the phone is on; when the code shows (all the reel, its start or its end). */
    qr?: unknown; qrWhen?: unknown;
  }
/** What a build answers: the page gets `json` with this status. */
export interface QuranRenderAnswer { status: 200 | 400 | 402; json: Record<string, unknown> }
const answer = (json: Record<string, unknown>, status: QuranRenderAnswer["status"] = 200): QuranRenderAnswer => ({ status, json });
quran.post("/render", async (c) => {
  const body = await c.req.json<QuranRenderBody>().catch(() => ({} as never));
  const r = await renderQuran(c.env, c.get("user"), body, async (p) => { try { c.executionCtx.waitUntil(p); } catch { await p; } });
  return c.json(r.json, r.status);
});
/**
 * Starts the build of a Quran reel: checks the choices, takes one build from the user's balance, writes the job and
 * sends it to the queue. The page calls it through `POST /quran/render`; a thread of «Контент-завод» that builds its
 * reels itself calls it with the body its template keeps (Mi 2026-12-23: «надо сделать автомонтаж для тредов»), so
 * both give the same reel. `wait` takes what may end after the answer (copying the frames into the project). `topic`: the
 * tafsir that stands under a thread's reel (Mi 2026-12-25), its places go to the page of sources; never from the page.
 */
export async function renderQuran(env: Env, user: UserRow, body: QuranRenderBody, wait: (p: Promise<unknown>) => Promise<void> | void = async (p) => { await p; }, topic?: Pick<ShownTafsir, "text" | "sources"> | null): Promise<QuranRenderAnswer> {
  const ch = readChoice(body);
  const user0 = user;
  // The tafsir after the ayahs: its text as the user left it, and who reads it.
  // Without access to the translation voice and the tafsir (Mi 2026-12-13) the reel is the recitation only.
  const extras = quranExtras(env, user0);
  // «Тема» in the frame: where «Аяты по темам» is open (admins; QURAN_THEMES=all opens it to everyone).
  const topicOn = body.subtitles?.topic === true && themesEnabled(env, user0.id);
  const tb = extras ? body.tafsir : undefined;
  let tafsir: { slug: QuranTafsir; text: string; say?: string; voice: "tts" | "own"; ownId?: string; showText: boolean } | undefined;
  let narrator: ReturnType<typeof tafsirVoice> | undefined;
  if (tb && typeof tb.slug === "string" && tb.slug in QURAN_TAFSIRS) {
    if (!tafsirAllowed(env, user0, tb.slug)) throw new QuranError("no_lib", 400, "Этот тафсир пока открыт только владельцу.");
    const text = String(tb.text ?? "").trim();
    if (!text) throw new QuranError("tafsir_empty", 400, "Текст тафсира пустой: загрузите его в шаге «Тафсир».");
    if (text.length > MAX_TAFSIR_CHARS) throw new QuranError("tafsir_too_long", 400, `Тафсир длиннее ${MAX_TAFSIR_CHARS} знаков: сократите его или сделайте выжимку.`);
    const own = tb.voice === "own";
    if (own) {
      if (typeof tb.ownId !== "string" || !/^[0-9a-f-]{36}$/.test(tb.ownId) || !(await env.BUCKET.head(tafsirOwnKey(user0.id, tb.ownId)))) {
        throw new QuranError("tafsir_no_recording", 400, "Запишите тафсир своим голосом или выберите диктора.");
      }
    } else narrator = tafsirVoice(tb.narrator);
    const say = own ? undefined : await saidText(env, user0.id, text);
    tafsir = { slug: tb.slug as QuranTafsir, text, ...(say ? { say } : {}), voice: own ? "own" : "tts", ...(own ? { ownId: tb.ownId as string } : {}), showText: tb.showText !== false };
  }
  // The translation read aloud needs a translation and the narrator voice (the same one as for the tafsir).
  const read = extras ? readOf(body.read) : "ar";
  if (read !== "ar") {
    if (ch.translation === "none") throw new QuranError("read_no_translation", 400, "Чтобы прочитать перевод вслух, выберите перевод смыслов.");
    // «Эльмир Кулиев (запись)» needs no narrator (Mi 2026-12-14); the tafsir may still bring its own.
    if (!((body.trVoice === "kuliev" || body.trVoice === "kuliev1") && ch.translation === "ru.kuliev")) narrator ??= tafsirVoice(body.narrator);
  }
  // Nobody is put in the place of a reciter that was not picked or is gone (Mi 2026-12-23).
  if (!isReciterId(body.reciter)) return answer({ error: "bad_reciter", detail: "Выберите, кто будет читать аяты." }, 400);
  const reciter: QuranReciter = body.reciter;
  // An own reciter («Свои чтецы») reads only the surahs already uploaded and cut into ayahs.
  // «Своя запись» (Mi 2026-12-16): the user's recording reads only the ayahs found in it, and only for this user.
  // «Аяты по темам»: a recording from the collection reads for everyone who may see it.
  const rec = isRecReciter(reciter) ? (await recReciter(env, reciter, user.id)) ?? colAsRec(await colReciter(env, reciter, user.id)) : null;
  const reciterTitle = rec ? { ru: rec.ru, ar: rec.ar } : await ownReciterTitle(env, reciter);
  if (isRecReciter(reciter)) {
    if (!rec) return answer({ error: "bad_reciter", detail: "Этой записи нет в «Кто читает»: выберите другого чтеца." }, 400);
    const need = rangeKeys(ch.ranges).concat(ch.basmala && basmalaBefore(ch.ranges[0]) ? ["1:1"] : []);
    const missing = recMissing(rec.ranges, need);
    if (missing.length) {
      const bas = missing.includes("1:1") && !rangeKeys(ch.ranges).includes("1:1");
      return answer({ error: "reciter_no_surah", detail: bas ? "В записи нет басмалы отдельным аятом: выключите «Басмала»." : `В записи нет аятов: ${missing.slice(0, 6).join(", ")}${missing.length > 6 ? "…" : ""}. В ней есть: ${recRangesLabel(rec.ranges)}.` }, 400);
    }
  } else if (isOwnReciter(reciter)) {
    if (!reciterTitle) return answer({ error: "bad_reciter", detail: "Этого чтеца больше нет." }, 400);
    const need = ch.ranges.map((r) => r.surah).concat(ch.basmala && basmalaBefore(ch.ranges[0]) ? [1] : []);
    const missing = await ownMissingSurahs(env, reciter, need);
    if (missing.length) return answer({ error: "reciter_no_surah", detail: `У чтеца ${reciterTitle.ru} пока нет: ${missing.map((n) => SURAH_NAMES[n - 1]).join(", ")}.` }, 400);
  }
  const ayahs = await fetchAyahs(ch.ranges, ch.translation, ch.basmala, fetch, env.BUCKET);
  const output = body.output === "mp3" ? "mp3" : "reel";
  const name = cleanTitle(body.title) ?? quranTitle(ayahs);
  // «Паспорт ролика» (Mi 2026-12-19): the passages of «Цитаты» that went into the reel get a page of sources; the reel
  // carries a QR code with a link to it and the description the same link. Where «Цитаты» are open, unless switched off.
  const sources = topic ? topicDalil(topic.sources) : tafsir && tb?.passport !== false && quotesAllowed(env, user0) ? dalilSources(tb?.sources) : [];
  const dalilId = sources.length ? newDalilId() : undefined;
  // «Источник» (Mi 2026-12-22): the footnote with the author, the book and whose words these are, while the tafsir is read.
  const footnote = tafsir && tb?.caption === true && output === "reel" && quotesAllowed(env, user0) ? reelSourceCaption(tb.sources, tafsir.text, body.format !== "1:1" && body.format !== "16:9") : null;
  // The capsule «QR-код» is on but there is no page of sources (no tafsir from «Цитаты»): the QR code leads to the bot
  // with the call «Создай свой ролик» (Mi 2026-12-21: «QR-код включен, но его нету»). Where the capsule is (as «Цитаты»).
  const qrBot = !dalilId && body.qr === true && output === "reel" && quotesAllowed(env, user0);
  // A thread's reel has the code where its look has it; the link to the page stands in the description in any case.
  const qrOff = Boolean(topic && dalilId && body.qr !== true), qrShown = qrBot || Boolean(dalilId && !qrOff);
  // «Настройки → QR-код» (Mi 2026-12-21): вид, размер, место, строки, подпись и шрифты кода — как сейчас в настройках.
  const qrStyle = qrShown ? qrStyleOf((await readUiPrefs(env, user0.id)).qr) : undefined;
  const v = body.visuals ?? {};
  // «Подбор кадров по смыслу» (Mi 2026-12-24): the switch of the page or of the thread, only for the owner so far. Frames
  // the person picked come first.
  const byMeaning = v.meaning === true && isOwner(env, user.id) && !(Array.isArray(v.picked) && v.picked.length);
  // «Затихание на стыках» (Mi 2026-12-20 вечером: «открой для всех»).
  const fade = AyahFadeSchema.safeParse(body.stopFade);
  const stopFade = fade.success ? fade.data : undefined;
  let spec: TextReelSpec;
  try {
    spec = parseTextReelSpec({
      // The text is kept for the job list and the title; the reciter's audio is what is heard.
      text: ayahs.map((a) => a.ar).join("\n").slice(0, 60_000),
      output, language: "ar", arabicApart: false,
      // The reciter reads the ayahs; the narrator voice (if any) reads the tafsir and, when asked, the translation.
      ...(narrator
        ? { voice: narrator.voice, arabicVoice: narrator.arabicVoice, style: narrator.style, speed: narrator.speed, elevenModel: narrator.elevenModel, pauseSec: narrator.pauseSec }
        : { voice: { provider: "openai", id: "alloy" } }),
      title: name.slice(0, 80),
      visuals: {
        // Nothing picked means frames from the stocks, never a bare dark background (Mi 2026-12-12: «если нету фона, брать
        // фотографии, сколько отрезков»): the «Кадры со стоков» switch only shows or hides the gallery on the page.
        own: v.own === true, stock: true, source: typeof v.source === "string" ? v.source : "pixabay",
        picked: Array.isArray(v.picked) ? v.picked.slice(0, 40).map((p: { url?: unknown; photo?: unknown; type?: unknown }) => (p?.photo ? { photo: p.photo, type: p.type } : { url: p?.url, type: p?.type })) : [], themes: Array.isArray(v.themes) ? v.themes.slice(0, 6) : ["nature", "sky"],
        query: typeof v.query === "string" ? v.query.slice(0, 80) : "", noPeople: v.noPeople !== false,
        // «По смыслу аятов» (Mi 2026-12-20): nothing picked — each ayah gets its own shot by meaning; `query` is the fallback.
        meaning: byMeaning, ...(byMeaning ? { placed: readPlaced(v.placed, REEL_PLACED), refused: readRefused(v.refused), ...(threadOf(v.thread) ? { thread: threadOf(v.thread) } : {}) } : {}),
        // «Вид кадра» (Mi 2026-12-12): Кино by default; an old page without it keeps the old mix of motions.
        motion: v.motion ?? (v.grade === undefined ? "mix" : "auto"), transition: v.transition ?? "fade",
        grade: typeof v.grade === "string" && v.grade in PICTURE_GRADES ? v.grade : "none",
        gradeAmt: clampInt(v.gradeAmt, 0, 200, 60), vignette: clampInt(v.vignette, 0, 100, 0), grain: v.grain === true, dim: clampInt(v.dim, 0, 80, 0), shotSec: Number(v.shotSec) || 5, autoShot: v.autoShot !== false,
        // Frames found for the ayahs go in the order of the reading, never shuffled; how often they change is up to
        // «Смена кадров» (Mi 2026-12-26; until then they always changed with the ayah and the setting was locked).
        shuffle: v.shuffle === true && !byMeaning,
        slowmo: v.slowmo ?? "blend",
        // In the Quran each clip keeps its own length by default: nothing to slow down or speed up.
        fit: v.fit ?? "ayah",
        // A reel of a thread goes on from the stock frames its earlier reels took.
        skip: clampInt(v.skip, 0, 100_000, 0),
      },
      quran: { reciter, ...(reciterTitle ? { reciterTitle } : {}), translation: ch.translation, basmala: ch.basmala,
        // «Начать с аузу»: only with the reciter heard (the translation alone has no recitation to start).
        istiadha: body.istiadha === true && read !== "tr", show: body.show === "parts" || body.show === "lines" ? body.show : "ayah", read,
        trWhen: body.trWhen === "end" || body.trWhen === "part" ? body.trWhen : "ayah",
        trVoice: body.trVoice === "kuliev" || body.trVoice === "kuliev1" ? body.trVoice : "tts",
        subs: ch.translation !== "none" && body.subtitles?.trOn !== false, trText: body.subtitles?.trText !== false, label: body.subtitles?.label === true,
        labelFmt: (LABEL_FORMATS as readonly unknown[]).includes(body.subtitles?.labelFmt) ? body.subtitles!.labelFmt as LabelFormat : "name",
        reciterName: body.subtitles?.reciterName === true, num: body.subtitles?.num === true,
        hl: body.subtitles?.hl === true && hasWordTimes(env, reciter),
        learn: body.subtitles?.learn === true,
        heading: String(body.titleText ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 80),
        // «Тема» (Mi 2026-12-17): the theme of each ayah, with the admins' names; only where «Аяты по темам» is open.
        // The markup is the one the theme was picked from in the search (ruku or az-Zuhayli).
        ...(topicOn ? { topics: ayahTopics(ayahs, await themeNames(env), cleanThemeSource(body.subtitles?.topicSrc), await subtopicEdits(env)) } : {}),
        ranges: ch.ranges, ayahs, ...(tafsir ? { tafsir } : {}), ...(dalilId ? { dalil: dalilId, books: dalilBooks(sources.filter((s) => isQuoteBook(s.book))) } : {}), ...(footnote ? { source: footnote } : {}), ...(qrBot || qrOff ? { qr: qrBot ? "bot" as const : "off" as const } : {}),
        // The QR code «Стекло» (Mi 2026-12-21): moved across by hand on the card, and when it shows.
        ...(qrShown ? { ...qrPlace(body.subtitles?.qrX, body.qrWhen ?? qrStyle?.when, body.subtitles?.qrY), qrStyle } : {}),
        ...(stopFade ? { stopFade } : {}) },
    });
  } catch (e) {
    return answer({ error: "bad_spec", detail: String((e as Error).message).slice(0, 300) }, 400);
  }
  // Единый экран (Mi 2026-12-18): у вида из ленты человек мог сменить шрифт аята и перевода, перенести подписи и
  // сдвинуть текст. Свой стиль из редактора собирается как есть: его раскладку задаёт редактор.
  const card = cardLook(body.lookId);
  // Вид, который человек отредактировал («это стили уже пользователя», Mi 2026-12-24), приходит целиком: ролик собирается
  // по тому, что было на экране, а шаблон треда «Контент-завода» хранит свой снимок вида.
  const style0 = (card && body.lookStyle !== undefined ? parseTextStyle(body.lookStyle) : null) ?? (await lookFor(env, user.id, body.lookId));
  // «Заглавные», размер и своё место перевода с карточки (Mi 2026-12-24); у своего стиля с карточки приходит только место.
  const sub = body.subtitles ?? {}, moveTr = { trUp: sub.trUp, trGap: sub.trGap, trY: sub.trY, put: sub.put };
  const style = style0 && card ? quranLookTr(quranLookFonts(style0, { arFont: sub.arFont, trFont: sub.trFont }), { trCaps: sub.trCaps, trPx: sub.trPx, ...moveTr })
    : style0 && Object.values(moveTr).some((v) => v !== undefined) ? quranLookTr(ayahFirstStyle(style0), moveTr) : style0;
  let brandbook = quranBrandbook(textBrandbook({ format: body.format, titleText: "", color: v.grade === undefined ? body.color : "none", subtitles: body.subtitles }, spec, style ? ayahFirstStyle(style) : style), ch.translation, !style0 || ayahIsMain(style0), spec.quran!.hl || spec.quran!.learn);
  // «Аят на экране» and «Перевод смыслов» on the page are independent and decide what this reel shows
  // (only the ayah, only the translation, both or nothing); the layer eyes in the style editor don't override them.
  // An old page sends no ayahOn: the ayah then follows «enabled» as before.
  {
    const ayahOn = body.subtitles?.enabled !== false && body.subtitles?.ayahOn !== false;
    // The translation may be fetched only to be read aloud: on screen it shows when its switch is on.
    const trOn = ch.translation !== "none" && body.subtitles?.trOn !== false;
    // The second line also carries the translation's text while the narrator reads it (Mi 2026-12-11).
    const trLine = trOn || (read !== "ar" && spec.quran!.trText);
    brandbook = patchBrandbook(brandbook, { subtitles: { enabled: ayahOn || trLine, mainOn: ayahOn, translation: { on: trLine } } });
  }
  {
    // `zones` is always set for a card look (empty when nothing was moved): the reel then lays its captions out like
    // the card (the zone pass of media-engine/src/ass.ts) and moves the text block with `blockDy`.
    // The user's own style gets them only once something was moved on its card (Mi 2026-12-20); untouched, it stays as
    // the editor laid it out (`ownMoved` in screen.js draws the card the same way). A QR code in a top corner (Mi
    // 2026-12-21: always a row, as wide as a corner gets) stays put and the captions go under it, the own style too.
    const zones = cleanZones(body.subtitles?.at) ?? {}, dy = Number(body.subtitles?.dy);
    const moved = Object.keys(zones).length > 0 || (Number.isFinite(dy) && Math.abs(dy) >= 0.002) || (style !== style0);
    const fs = frameSize(brandbook), fb = frameBars(brandbook.subtitles.deco, fs.w, fs.h);
    const qrCorner = qrShown && output === "reel" && !(fb.window && fb.top > 0);
    if (card || moved || qrCorner) brandbook = patchBrandbook(brandbook, { subtitles: { zones, ...(Number.isFinite(dy) && Math.abs(dy) >= 0.002 ? { blockDy: Math.max(-0.5, Math.min(0.5, Math.round(dy * 10000) / 10000)) } : {}) } });
  }
  // The ayah number's sign chosen on the page: the mushaf's ornament (default), our ring or the «узор».
  const mark = body.subtitles?.numMark;
  brandbook = patchBrandbook(brandbook, { subtitles: { numMark: mark === "ring" || mark === "rosette" ? mark : "mushaf" } });
  // Without the ayah on screen the tafsir text still shows when asked: the first line is off, the second on.
  if (tafsir?.showText && output === "reel" && !brandbook.subtitles.enabled) {
    brandbook = patchBrandbook(brandbook, { subtitles: { enabled: true, mainOn: false, translation: { on: true } } });
  }
  // «Где текст» chosen on the page moves the ayah; a translation at its own place in the style would stay behind
  // (and could end up over the ayah), so it goes right under the ayah. Without a choice the style's places are kept.
  if (typeof body.subtitles?.positionY === "number" && !["below", "above"].includes(brandbook.subtitles.translation.place)) {
    brandbook = patchBrandbook(brandbook, { subtitles: { translation: { place: "below" } } });
  }

  // Длина ролика (Mi 2026-12-20): не число аятов, а минуты. Считаем, как полоска времени: чтец по его файлам (первые
  // аяты, остальные по его темпу), паузы, перевод голосом, аузу и тафсир. Счёт грубее страницы, поэтому с запасом.
  const maxSec = reelMaxSec(env, user0.id);
  if (maxSec) {
    const rec = read === "tr" ? 0 : await recitationSec(env, reciter, ayahs);
    const tr = read === "ar" ? 0 : ayahs.reduce((x, a) => x + (a.tr.trim() ? estimateSeconds(a.tr.trim(), spec.speed, spec.pauseSec) : 0), 0);
    const sec = rec + tr + ayahs.length * ayahGapFor(reciter, read) + (spec.quran!.istiadha ? 5 : 0)
      + (tafsir ? estimateSeconds(tafsirShown(tafsir), spec.speed, spec.pauseSec) + TAFSIR_GAP_SEC : 0);
    if (sec > maxSec * QURAN_REEL_SLACK) {
      throw new QuranError("too_long", 400, `Ролик выходит примерно ${minSec(sec)}, а можно до ${minSec(maxSec)}. Уберите часть аятов.`);
    }
  }
  // The project already exists when own photos were added; one project is one reel.
  const projectId = await ensureQuranProject(env, user.id, typeof body.projectId === "string" && body.projectId ? body.projectId : undefined, name);
  const num = await numberProject(env, user.id, "quran", projectId);
  const paidWith = await consumeRender(env, user.id);
  if (!paidWith) {
    await logEvent(env, user.id, "no_quota", { ok: false, detail: { via: "quran" } });
    return answer({ error: "no_quota" }, 402);
  }
  const jobId = crypto.randomUUID();
  const now = Date.now();
  if (dalilId) {
    await saveDalil(env, {
      v: 1, id: dalilId, at: now, title: quranTitle(ayahs),
      reciter: reciterTitle?.ru ?? (QURAN_RECITERS as Record<string, string>)[reciter] ?? "",
      translation: ch.translation !== "none" ? QURAN_TRANSLATIONS[ch.translation].title : "",
      ayahs: ayahs.map((a) => ({ key: a.key, ar: a.ar, tr: ch.translation !== "none" ? a.tr : "" })),
      ...(topic ? { text: topic.text } : {}), sources,
    });
  }
  const m = await Telegram.from(env).sendMessage(user.id, "⏳ В очереди: собираю чтение аятов…").catch(() => null);
  await env.DB.prepare(
    `INSERT INTO jobs (id, project_id, user_id, chat_id, status, brandbook, paid_with, status_message_id, output_key, text_spec, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'queued', ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(jobId, projectId, user.id, user.id, JSON.stringify(brandbook), paidWith, m?.message_id ?? null,
    output === "mp3" ? keys.outputMp3(user.id, jobId) : null, JSON.stringify(spec), now, now).run();
  await env.RENDER_QUEUE.send({ jobId });
  await logEvent(env, user.id, "render_start", { projectId, jobId, detail: { via: "quran", output, reciter, ayahs: ayahs.length, translation: ch.translation, tafsir: tafsir ? `${tafsir.slug}:${tafsir.voice}` : null } });
  await countAyahs(env, rangeKeys(ch.ranges), "built");
  // Copying a frame can take a moment: the answer does not wait for it.
  const kept = keepFrames(env, user.id, projectId, parsePicked(spec.visuals.picked) ?? []).catch((e) => console.error("keep frames failed", e));
  await wait(kept);
  return answer({ jobId, projectId, no: projectNo(num, "quran"), estSec: Math.round(quranEstimateSec(ayahs, read, spec.speed) + (spec.quran!.istiadha ? 5 : 0) + (tafsir ? estimateSeconds(tafsirShown(tafsir), spec.speed, spec.pauseSec) + TAFSIR_GAP_SEC : 0)) });
}

/** Карточка «Стандартный» единого экрана приходит на сервер как вид ленты: «pin:std». */
const STD_CARD_ID = PIN_PREFIX + QURAN_STD_CARD.id;
/** Вид, который рисует карточка единого экрана (готовый вид или «Стандартный»): у него работают шрифты на выбор, перенос подписей и сдвиг текста. */
const cardLook = (lookId: unknown): boolean => lookId === STD_CARD_ID || !!pinLook(lookId);
/** Шрифт на выбор для страницы: имя, как его рисовать, и выверенный размер аята (у арабских). */
function pickFont(id: string) {
  const f = fontInfo(id);
  return { id: f.id, label: f.label === "Мусхаф Медины" ? "Мусхаф" : f.label, family: f.family, weight: f.weight, em: f.k * f.css, lh: 1 / f.css, k: f.k, wd: f.wd, ...(FONT_ADV[f.id] ? { adv: FONT_ADV[f.id] } : {}), ...(QURAN_AYAH_FONT_PX[f.id] ? { px: QURAN_AYAH_FONT_PX[f.id] } : {}) };
}
/** Карточка «Стандартный»: стандартный стиль Корана (встроенный или выбранный админом) в раскладке готовых видов. */
function stdCard(std: TextStyle) {
  const style = quranStdCardStyle(std);
  const name = (id: string) => fontInfo(id).label;
  const tr = style.translation.font === "auto" ? style.font : style.translation.font, lb = style.label.font === "auto" ? style.font : style.label.font;
  const fonts: LookFont[] = [
    { role: "Арабский шрифт", use: "Аят", name: name(style.font), about: style.font === "Amiri Quran Regular" ? "Книжный насх с полными знаками Корана. В стандартном виде буквы чуть вытянуты вверх." : "", layer: "ar" },
    { role: "Русский шрифт", use: "Перевод", name: name(tr), about: tr === "Manrope Bold" ? "Чистый современный шрифт без засечек, легко читается." : "", layer: "tr" },
    { role: "Шрифт номера", use: "Сура и аят", name: name(lb), about: "Заглавные с разрядкой над аятом.", layer: "label" },
  ];
  return { ...QURAN_STD_CARD, fonts };
}
/** Вид ленты, как он у этого человека: из коробки или с его правками (`edited`; `base` — исходный, «Вернуть исходный вид»). */
function lookOut(base: TextStyle, edited: TextStyle | undefined) {
  return edited ? { pv: pinPreview(edited), style: edited, edited: true, base: { pv: pinPreview(base), style: base } } : { pv: pinPreview(base), style: base };
}

/** A saved look of «Мои стили» (for example one named «Коран»), or the user's usual look. Nothing is saved here. */
async function lookFor(env: Env, userId: number, lookId: unknown): Promise<TextStyle | null> {
  if (lookId === STD_LOOK_ID) return quranStandardLook(env);
  // Карточка «Стандартный» единого экрана: стандартный стиль в раскладке готовых видов (quranStdCardStyle).
  if (lookId === STD_CARD_ID) return quranStdCardStyle(await quranStandardLook(env));
  // A ready-made look «как на образце» (Mi 2026-12-13); the editor, once opened, makes it the user's own look.
  const pin = pinLook(lookId);
  if (pin) return pin.style;
  const current = await getTextStyle(env, userId);
  if (typeof lookId === "string" && lookId) {
    // The look in use now (as the editor shows it, with tweaks not yet saved into «Мои стили») wins over its saved copy.
    if (current?.styleId === `my:${lookId}`) return current;
    const look = (await listMyLooks(env, userId)).find((l) => l.id === lookId);
    if (look) return look.style;
  }
  return current;
}

/** The highlight colour when the style has none of its own (the gold of the app). */
const HL_GOLD = "#F5C451";

/**
 * The style of a Quran reel on top of the text reel style: the ayah is shown in parts (one part at a time,
 * no word highlight, since the timing is per ayah), no capitals, no AI extras; the translation comes ready.
 */
const QURAN_MOTIONS = ["auto", "zoomin", "zoomout", "pan", "none"] as const;

function clampInt(x: unknown, lo: number, hi: number, dflt: number): number {
  const n = Number(x);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : dflt;
}

export function quranBrandbook(b: Brandbook, translation: QuranTranslation, ayahMain = true, hl = false): Brandbook {
  // «Подсветка слова» (Mi 2026-12-12): the word being read in the style's second colour and a bit larger, as in «Видео».
  // A style whose second colour is the text colour gets gold, or the word would only grow.
  const same = b.subtitles.activeWordColor.toLowerCase() === b.subtitles.color.toLowerCase();
  const active = hl ? (same ? HL_GOLD : b.subtitles.activeWordColor) : b.subtitles.color;
  return patchBrandbook(b, {
    name: "Коран → Reels",
    speech: { language: "ar", translate: false, voice: "none", ...(QURAN_TRANSLATIONS[translation].lang ? { translateTo: QURAN_TRANSLATIONS[translation].lang } : {}) },
    // A style whose main layer is not Arabic came here with its layers changed over (ayahFirstStyle):
    // the title and the label keep the look of that main layer, which is now the second line.
    subtitles: { wordsOnScreen: 1, popActiveWord: hl, activeWordColor: active, uppercase: false, headLook: ayahMain ? "main" : "translation" },
    extras: { emoji: false, sfx: false, broll: false },
    motion: { enabled: false },
    audio: { music: { trackId: "none" }, cleanVoice: false },
  });
}

const round1 = (x: number) => Math.round(x * 10) / 10;
