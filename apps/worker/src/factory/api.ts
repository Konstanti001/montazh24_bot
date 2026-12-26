import { Hono } from "hono";
import {
  CycleSettingsSchema, cycleBooks, tafsirBookLine, TAFSIR_BOOK_NOTES, cycleReserve, FACTORY_LEVELS, FACTORY_NAME_MAX, JUZ_STARTS, FACTORY_MAX_AYAHS, MAX_TAFSIR_CHARS, LISTED_BOOKS, QUOTE_MODES, readCycleSettings, SURAH_AYAHS,
  SURAH_NAMES, allSubtopics, firstPlace, isTopicsThread, topicsAhead, templatePrefs, FIND_QUESTION_MAX, ONCE_QUESTION_MAX, ONCE_TALKS, SIZE_AUTO, sourceTitle, unitLabel, mergePlaced, QuranRangeSchema, readPlaced, readRefused, NotebookPartInSchema, notebookFromInput, NOTEBOOK_PARTS_MAX, pieceTag, captionSources, sourceCaption, type QuoteModeId,
} from "@montazher/shared";
import { z } from "zod";
import { cleanThemeName, parseTextStyle, pinPreview, TAFSIR_STEP_IDS, type TafsirStep } from "@montazher/shared";
import { addSubtopic, channelCard, countUses, deleteTrial, elevenPlan, isAdmin, isOwner, isReciterId, laneChanged, lookTrial, notebookKey, parsePicked, planErrorText, PLATFORMS, PublishError, queueSummary, QuranError, reciterList, refuseHeld, stopJob, subtopicEdits, themeNames, type Env, type UserRow } from "./bridge.ts";
import { autoOn, cleanRender, laneOf, queuePost, templateRender } from "./auto.ts";
import { feedFrames, keepThreadFrames, lookOnly, meaningOn, threadPlaced, threadPool, threadRefused } from "./frames.ts";
import {
  countPosts, createCycle, deleteCycle, dropPosts, FEED_STATES, getCycle, getPost, listCycles, listPosts, postCounts, RESERVE_STATES, updateCycle, updatePost,
  type Cycle, type Post, type PostState,
} from "./db.ts";
import { postAyahs } from "./ayahs.ts";
import { draftPrompt, findForPost, queueStart, keepInNotebook, postChars, reciteOf, resizePost, writePost } from "./engine.ts";
import { postFromLibrary } from "./library-post.ts";
import { loadPool, poolKey } from "./pool.ts";
import { hasPostTexts, postTextsView, savePostTexts, topicPosts } from "./post-text.ts";
import { askTafsir, commentsView, pickTafsir, saveOwnTafsir, saveTafsir, tafsirBrief, tafsirView, takeReady, topicOfThread } from "./tafsir.ts";
import { reelPosts, stillBuilding, threadReels } from "./reels.ts";
import { dropTrial, remakeTrial, sendTrial, seriesOn, trialView } from "./trial.ts";
import { keepSize, openSize, savedSize, sizeKeys } from "./sizes.ts";
import { copyThread, listenVoice, saveVoice, voiceOfLook, voiceOn, voiceView } from "./voice.ts";

/**
 * The pages of «Контент-завод» talk to these addresses. Only the owner: the cycles spend the AI and publish under his
 * name (Mi 2026-12-19: «доступ только мне»).
 */
type Ctx = { Bindings: Env; Variables: { user: UserRow } };
export const factory = new Hono<Ctx>();
factory.use("*", async (c, next) => {
  if (!isOwner(c.env, c.get("user").id)) return c.json({ error: "forbidden" }, 403);
  await next();
});
factory.onError((e, c) => {
  if (e instanceof QuranError) return c.json({ error: e.message }, e.status as 400);
  // «Название и описание роликов»: the person reads what is wrong with the text.
  if (e instanceof PublishError) return c.json({ error: "bad_text", detail: e.userText }, 400);
  console.error("factory api", e);
  return c.json({ error: "internal" }, 500);
});

const MAX_CYCLES = 30, MAX_ONCE = 200, TEMPLATE_BYTES = 120_000;
const cleanName = (x: unknown) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, FACTORY_NAME_MAX);
const title = (p: { surah: number; from: number; to: number }) => `${SURAH_NAMES[p.surah - 1] ?? ""} ${unitLabel(p).split(":")[1]}`;
const unitAyahs = (p: { surah: number; from: number; to: number }) => Array.from({ length: p.to - p.from + 1 }, (_, i) => ({ key: `${p.surah}:${p.from + i}` }));

/** `full`: for the page of the thread itself. The lists need no links and no accounts of its trial. */
async function cycleView(env: Env, c: Cycle, full = true) {
  const counts = await postCounts(env, c.id), topics = isTopicsThread(c.settings) ? await topicsView(env, c) : null;
  const sum = (states: readonly PostState[]) => states.reduce((n, s) => n + (counts[s] ?? 0), 0);
  // «Автомонтаж»: пост чтения, который тред соберёт сам, владельца не ждёт — он «в сборке», а не «на проверке».
  const wait = autoOn(c.settings) && c.status !== "paused" && templateRender(c) ? await autoWaiting(env, c.id) : 0;
  return {
    id: c.id, name: c.name, about: c.about, status: c.status, createdAt: c.createdAt, settings: c.settings, hasTemplate: !!c.template, books: cycleBooks(c.settings),
    next: c.cursor ? `${c.cursor.surah}:${c.cursor.ayah}` : null, reserve: cycleReserve(c.settings),
    // Кто читает: чтец вида (шаблона), до первого одобрения вида — выбранный при создании треда.
    reciter: typeof c.template?.reciter === "string" ? c.template.reciter : c.settings.reciter,
    // «Автомонтаж»: включён ли, и есть ли у вида всё для сборки (нет — вид надо открыть и одобрить ещё раз).
    auto: autoOn(c.settings), autoReady: Boolean(templateRender(c)), autoError: autoOn(c.settings) ? await autoError(env, c.id) : null,
    // `canTrial`: «Тестовый режим» на странице треда можно включить, пока ни один ролик серии не одобрен и не вышел.
    // `meaning`: «Автоподбор фото» в настройках треда и «Подбор кадров по смыслу» в «Фоне» его вида, одна настройка.
    ...(topics ? { topics, meaning: meaningOn(c), canTrial: c.settings.trial || c.status === "draft" || !(await seriesOn(env, c)) } : {}),
    // «Тафсир»: what stands under the next reel, for the folded row of the settings.
    ...(topics && full ? { tafsir: await tafsirBrief(env, c, topics.shown) } : {}),
    // «Пробный ролик»: тред ещё не запущен, здесь — где сейчас его единственный ролик, его ссылки и куда его можно отправить.
    ...(c.settings.trial ? { trial: await trialView(env, c, full) } : {}),
    counts: { check: sum(["review", "voiced"]) - wait, wait, preparing: counts.preparing ?? 0, failed: counts.failed ?? 0, ready: sum(["rendering", "ready"]), out: counts.published ?? 0, skipped: counts.skipped ?? 0,
      // Of the `ready` ones: the reel is in the queue, its build still goes on.
      ...(full ? { making: await stillBuilding(env, c) } : {}) },
  };
}
/** «Коран по темам» (Mi 2026-12-24): which surahs the thread goes through, how many topics it has, how many are still ahead and which come next. */
async function topicsView(env: Env, c: Cycle) {
  const [edits, names] = await Promise.all([subtopicEdits(env), themeNames(env)]);
  // A trial takes no topic from the series: all of them are still ahead, and its own one is the first.
  const { start, end, trial, fromEnd } = c.settings, ahead = topicsAhead(trial ? start : c.cursor, c.settings, trial ? 4 : 3, edits, names);
  // The page of the look stands on the topic whose reel is made next: the trial's own one while the thread is on trial
  // (Mi 2026-12-24: the frames of «Фон» and the trial reel have to be of the same ayahs).
  const shown = ahead.first[0] ?? null;
  // «Текущая тема» (Mi 2026-12-24) is the one the thread took last; the next ones follow it.
  const now = trial ? ahead.first.shift()?.name : (await env.DB.prepare(`SELECT json_extract(content, '$.theme.title') AS name FROM factory_posts WHERE cycle_id = ? ORDER BY n DESC LIMIT 1`).bind(c.id).first<{ name: string | null }>())?.name;
  const last = end?.surah ?? (fromEnd ? 1 : SURAH_NAMES.length);
  return { place: start.surah === last ? SURAH_NAMES[last - 1] : `Суры ${start.surah}–${last}`, total: topicsAhead(start, c.settings, 0, edits).count, left: ahead.count, now: now ?? null, shown, next: ahead.first };
}
/** Posts of a reading thread that «Автомонтаж» will build by itself (nothing for the owner to do). */
async function autoWaiting(env: Env, cycleId: string): Promise<number> {
  const r = await env.DB.prepare(`SELECT COUNT(*) AS n FROM factory_posts WHERE cycle_id = ? AND state = 'review' AND COALESCE(json_extract(content, '$.autoTried'), 0) = 0 AND COALESCE(json_extract(content, '$.text'), '') = ''`).bind(cycleId).first<{ n: number }>();
  return r?.n ?? 0;
}
/** Why «Автомонтаж» could not build a post of the thread (the first such post), or null. */
async function autoError(env: Env, cycleId: string): Promise<string | null> {
  const r = await env.DB.prepare(`SELECT error FROM factory_posts WHERE cycle_id = ? AND state = 'review' AND error IS NOT NULL AND (json_extract(content, '$.autoTried') = 1 OR json_extract(content, '$.voiceFail') IS NOT NULL) ORDER BY n LIMIT 1`).bind(cycleId).first<{ error: string | null }>();
  return r?.error ?? null;
}
/** The books and hadiths a post stands on: for «Паспорт ролика» and the footnote «Источник». */
const sourcesOf = (p: Post) => (p.content.parts ?? []).filter((x) => (x.book || x.src) && !x.note).map((x) => ({
  k: x.k, book: x.src ?? x.book!, text: x.text, ...(x.ar ? { ar: x.ar } : {}), ...(x.translated ? { translated: true } : {}), ...(x.tag ? { tag: x.tag } : {}), ...(x.say ? { say: x.say } : {}),
}));
/** «Источник» as the reel will draw it, laid out for a tall frame and for the others. */
const captionOf = (p: Post) => { const s = captionSources(sourcesOf(p), p.content.text ?? ""); return { tall: sourceCaption(s, true), wide: sourceCaption(s, false) }; };
/** A post for the page; its frames come with the feed (`feedFrames`): their links live an hour. */
const postView = (p: Post) => ({
  id: p.id, n: p.n, surah: p.surah, from: p.from, to: p.to, title: title(p), state: p.state, text: p.content.text ?? "", edited: p.edited,
  // Блокнот поста: у кусочка книги — номер места в «Наборе» (pid), у своей мысли — note.
  parts: (p.content.parts ?? []).map((x, i) => ({
    k: x.k, book: sourceTitle(x), bookId: x.book ?? x.src ?? "", word: x.word ?? "", text: x.text, tag: pieceTag(x.tag),
    ...(x.note ? { note: true } : { pid: x.pid ?? `p${i + 1}` }), ...(x.point ? { point: true } : {}), ...(x.g ? { g: x.g } : {}), ...(x.ar ? { hasAr: true } : {}),
  })),
  poster: p.content.poster ?? null, error: p.error, wish: p.content.wish ?? "", pool: Boolean(p.content.pool), stale: Boolean(p.content.stale), caption: captionOf(p), ...(p.content.lib ? { lib: p.content.lib } : {}),
  theme: p.content.theme ? { title: p.content.theme.title, focus: p.content.theme.focus, wide: p.content.theme.wide, change: p.content.theme.change ?? null, verdict: p.content.theme.verdict ?? null, ask: Boolean(p.content.theme.ask) } : null, maxChars: p.content.maxChars ?? null, recite: p.content.recite ?? null, size: p.content.size ?? null, sizes: p.content.sizes ?? [],
});

/** What the pages need to draw the settings: the modes, the levels, the books, the surahs and the juz. */
factory.get("/meta", async (c) => c.json({
  modes: Object.entries(QUOTE_MODES).map(([id, m]) => ({ id, title: m.title, about: m.about, defaults: m.defaults, tags: (m.tags as readonly string[]).map((t) => ({ id: t, title: pieceTag(t) })) })),
  levels: Object.entries(FACTORY_LEVELS).map(([id, l]) => ({ id, title: l.title, about: l.about })),
  books: LISTED_BOOKS.map(([id, b]) => ({ id, title: b.title, book: b.book, lang: b.lang, group: b.group, line: tafsirBookLine(id), fame: TAFSIR_BOOK_NOTES[id]?.fame ?? "" })),
  surahs: SURAH_NAMES.map((name, i) => ({ n: i + 1, name, ayahs: SURAH_AYAHS[i] })),
  juz: JUZ_STARTS,
  // «Выбрать чтеца из нашего списка» (Mi 2026-12-23): первый шаг нового треда.
  reciters: await reciterList(c.env),
  // Вход в «Чтецы» админки (загрузить чтеца, его имя) у строки «Кто читает»: только тем, кого админка пустит.
  admin: isAdmin(c.env, c.get("user").id),
  defaults: CycleSettingsSchema.parse({}),
  ai: Boolean(c.env.ANTHROPIC_API_KEY),
  // «Автоподбор фото» ищет кадры на стоках: без их ключей переключателя нет.
  stock: Boolean(c.env.PIXABAY_API_KEY || c.env.PEXELS_API_KEY),
}));

/**
 * The short topics of every surah in order, [first ayah, name], with the owner's own edits: for «Коран по темам», where
 * the thread is told from which topic to begin and the page counts its reels.
 */
factory.get("/topics", async (c) => {
  const [edits, names] = await Promise.all([subtopicEdits(c.env), themeNames(c.env)]);
  const surahs: [number, string][][] = SURAH_NAMES.map(() => []);
  for (const t of allSubtopics(edits, names)) surahs[t.surah - 1]!.push([t.from, t.name]);
  return c.json({ surahs });
});

factory.get("/cycles", async (c) => {
  const list = await listCycles(c.env, c.get("user").id);
  return c.json({ cycles: await Promise.all(list.map((x) => cycleView(c.env, x, false))) });
});
/**
 * Главная завода (Mi 2026-12-23: «заходишь — и всё на одной странице… каша»): треды, разовые ролики и лента «Из
 * библиотеки» одним списком и то, что после монтажа: сколько роликов ждёт выхода, когда ближайший и сколько вышло.
 * Сбой очереди публикаций главную не роняет: без `pipe` она показывает только свои счётчики.
 */
factory.get("/home", async (c) => {
  const uid = c.get("user").id;
  const [list, pipe] = await Promise.all([listCycles(c.env, uid), queueSummary(c.env, uid).catch((e) => { console.error("factory home: queue", e); return null; })]);
  return c.json({ cycles: await Promise.all(list.map((x) => cycleView(c.env, x, false))), pipe });
});
factory.post("/cycles", async (c) => {
  const user = c.get("user");
  const b = await c.req.json<{ name?: unknown; read?: unknown; settings?: unknown }>().catch(() => ({} as never));
  const name = cleanName(b.name);
  if (!name) return c.json({ error: "bad_request" }, 400);
  // Новый тред по шагам (Mi 2026-12-23): чтец, начало, нарезка, расписание и выход заданы сразу, до экрана вида.
  let given: z.infer<typeof CycleSettingsSchema> | null = null;
  if (b.settings !== undefined) {
    const r = CycleSettingsSchema.safeParse(b.settings);
    if (!r.success || r.data.once || r.data.pick) return c.json({ error: "bad_settings", detail: r.success ? "" : r.error.issues[0]?.path.join(".") ?? "" }, 400);
    if (r.data.reciter !== null && !isReciterId(r.data.reciter)) return c.json({ error: "bad_settings", detail: "reciter" }, 400);
    // Пробный ролик собирает сам тред: в нём нет ни текста, ни голоса, которые Mi проверяет до сборки.
    if (r.data.trial && !autoOn(r.data)) return c.json({ error: "bad_settings", detail: "trial" }, 400);
    given = r.data;
  }
  if ((await listCycles(c.env, user.id)).filter((x) => !x.settings.once).length >= MAX_CYCLES) return c.json({ error: "too_many" }, 409);
  const cy = await createCycle(c.env, user.id, name);
  if (given) {
    await updateCycle(c.env, cy.id, { settings: given, cursor: given.start });
    return c.json(await cycleView(c.env, (await getCycle(c.env, cy.id, null))!));
  }
  // «Чтение по руку» (Mi 2026-12-20): тред только с чтением Корана по руку, с первой суры.
  if (b.read === true) {
    const settings = CycleSettingsSchema.parse({ read: true, step: "ruku", start: { surah: 1, ayah: 1 } });
    await updateCycle(c.env, cy.id, { settings, cursor: settings.start });
    return c.json(await cycleView(c.env, (await getCycle(c.env, cy.id, null))!));
  }
  return c.json(await cycleView(c.env, cy));
});
/**
 * «Разовый ролик» (Mi 2026-12-20): «указываю суру, первые 5 аятов и разъяснить, что такое قَوْلًا ثَقِيلًا» — один
 * пост на эти аяты, разъяснение отвечает на вопрос. Вид и книги берутся у выбранного цикла или ролика (`like`); без него
 * страница сначала ведёт на выбор вида. Это цикл с `settings.once`: тот же движок, лента, озвучка и монтаж.
 */
const isTalk = (x: number) => x === SIZE_AUTO || (ONCE_TALKS as readonly number[]).includes(x);
const OnceSchema = z.object({
  surah: z.number().int().min(1).max(114), from: z.number().int().min(1).max(286), to: z.number().int().min(1).max(286),
  question: z.string().trim().min(1).max(ONCE_QUESTION_MAX), talk: z.number().int().refine(isTalk),
  like: z.string().max(80).nullable().optional(),
});
factory.post("/once", async (c) => {
  const user = c.get("user");
  const r = OnceSchema.safeParse(await c.req.json().catch(() => null));
  if (!r.success) return c.json({ error: "bad_request" }, 400);
  const o = r.data, max = SURAH_AYAHS[o.surah - 1]!;
  if (o.from > max || o.to > max || o.to < o.from) return c.json({ error: "bad_ayahs" }, 400);
  if (o.to - o.from + 1 > FACTORY_MAX_AYAHS) return c.json({ error: "too_many_ayahs" }, 400);
  const all = await listCycles(c.env, user.id);
  if (all.length >= MAX_CYCLES + MAX_ONCE) return c.json({ error: "too_many" }, 409);
  const like = o.like ? all.find((x) => x.id === o.like) ?? null : null;
  const settings = CycleSettingsSchema.parse({
    ...(like ? { level: like.settings.level, books: like.settings.books, lessonBooks: like.settings.lessonBooks, mode: like.settings.mode } : {}),
    start: { surah: o.surah, ayah: o.from }, end: { surah: o.surah, ayah: o.to }, step: "ayahs", stepN: 1, ahead: 1,
    once: { question: o.question, talk: o.talk },
  });
  const short = o.question.replace(/\s+/g, " ").trim();
  const head = `${SURAH_NAMES[o.surah - 1]} ${o.from}${o.to > o.from ? `–${o.to}` : ""}`;
  const name = cleanName(`${head} · ${short}`.length <= FACTORY_NAME_MAX ? `${head} · ${short}` : `${head} · ${short.slice(0, FACTORY_NAME_MAX - head.length - 4).trim()}…`);
  const cy = await createCycle(c.env, user.id, name);
  await updateCycle(c.env, cy.id, { settings, cursor: settings.start, ...(like?.template ? { template: lookOnly(like.template), status: "active" as const } : {}) });
  await start(c.env, cy.id);
  return c.json(await cycleView(c.env, (await getCycle(c.env, cy.id, null))!));
});

/** «В ролик» на кусочке «Библиотеки тафсиров» (Mi 2026-12-22): пост с его аятами и текстом слово в слово, без ИИ. */
const FromLibrarySchema = z.object({ id: z.string().regex(/^[0-9a-z]{1,10}$/), from: z.number().int().min(1).max(286).optional(), to: z.number().int().min(1).max(286).optional() });
factory.post("/from-library", async (c) => {
  const r = FromLibrarySchema.safeParse(await c.req.json().catch(() => null));
  if (!r.success || (r.data.from === undefined) !== (r.data.to === undefined)) return c.json({ error: "bad_request" }, 400);
  const { id, from, to } = r.data;
  const x = await postFromLibrary(c.env, c.get("user").id, id, from === undefined ? undefined : { from, to: to! }, (p) => { try { c.executionCtx.waitUntil(p); } catch { /* без контекста (тесты) работа идёт сама */ } });
  return c.json({ cycle: x.cycle.id, post: x.postId, hasTemplate: Boolean(x.cycle.template), again: x.again });
});

factory.get("/cycles/:id", async (c) => {
  const cy = await getCycle(c.env, c.req.param("id"), c.get("user").id);
  if (!cy) return c.json({ error: "not_found" }, 404);
  // The trial may have been deleted on its platform by hand: looked for behind the answer, the page asks again by itself.
  if (cy.settings.trial) behind(c, lookTrial(c.env, cy.userId, cy.id));
  return c.json(await cycleView(c.env, cy));
});
/** How far the trial reel is, for the line that fills while it is built: the page asks every few seconds, so nothing else is read. */
factory.get("/cycles/:id/trial", async (c) => {
  const cy = await getCycle(c.env, c.req.param("id"), c.get("user").id);
  if (!cy?.settings.trial) return c.json({ error: "not_found" }, 404);
  const { step, progress } = await trialView(c.env, cy);
  return c.json({ step, progress });
});
/** «Автомонтаж» on the page of the thread (Mi 2026-12-26): the reels it has built, and one of them with its post on every platform. */
factory.get("/cycles/:id/reels", async (c) => {
  const cy = await getCycle(c.env, c.req.param("id"), c.get("user").id);
  return cy ? c.json({ reels: await threadReels(c.env, cy) }) : c.json({ error: "not_found" }, 404);
});
factory.get("/cycles/:id/reels/:job", async (c) => {
  const cy = await getCycle(c.env, c.req.param("id"), c.get("user").id), posts = cy && await reelPosts(c.env, cy, c.req.param("job"));
  return posts ? c.json({ posts }) : c.json({ error: "not_found" }, 404);
});
/** Goes on after the answer. Without a context (tests) it goes on by itself. */
function behind(c: { executionCtx: { waitUntil(p: Promise<unknown>): void } }, work: Promise<unknown>) {
  const p = work.catch((e) => console.error("factory: behind", e));
  try { c.executionCtx.waitUntil(p); } catch { /* no context */ }
}

/** The first posts: the queue makes them (the AI divides the ruku), the page does not wait (Mi 2026-12-20). */
async function start(env: Env, id: string) {
  const cy = await getCycle(env, id, null);
  if (cy?.status === "active" && cy.template && cy.cursor && await countPosts(env, cy.id, RESERVE_STATES) < Math.min(2, cycleReserve(cy.settings))) await queueStart(env, id);
}
factory.put("/cycles/:id", async (c) => {
  const cy = await getCycle(c.env, c.req.param("id"), c.get("user").id);
  if (!cy) return c.json({ error: "not_found" }, 404);
  const b = await c.req.json<{ name?: unknown; about?: unknown; settings?: unknown; status?: unknown }>().catch(() => ({} as never));
  const patch: Parameters<typeof updateCycle>[2] = {};
  let back = false;
  if (b.name !== undefined) { const name = cleanName(b.name); if (!name) return c.json({ error: "bad_request" }, 400); patch.name = name; }
  if (b.about !== undefined) patch.about = String(b.about ?? "").trim().slice(0, 600);
  if (b.settings !== undefined) {
    const r = CycleSettingsSchema.safeParse(b.settings);
    if (!r.success) return c.json({ error: "bad_settings", detail: r.error.issues[0]?.path.join(".") ?? "" }, 400);
    if (r.data.trial && !autoOn(r.data)) return c.json({ error: "bad_settings", detail: "trial" }, 400);
    // «Запустить тред» после пробного ролика (Mi 2026-12-24): те же настройки становятся серией с первой темы. И обратно:
    // «Пробный ролик» выбран у уже созданного треда («здесь, наверное, тоже надо добавить»), пока серия не началась.
    const launch = cy.settings.trial && !r.data.trial;
    back = r.data.trial && !cy.settings.trial && cy.status !== "draft";
    if (back && await seriesOn(c.env, cy)) return c.json({ error: "series_on" }, 409);
    // The texts of the posts, «Автоподбор фото», «Тафсир» and the voice have their own requests: the form may have been opened before they were changed.
    patch.settings = { ...r.data, post: cy.settings.post, meaning: cy.settings.meaning, tafsir: cy.settings.tafsir, voice: cy.settings.voice };
    if (launch) await dropTrial(c.env, cy.id);
    // Where the cycle starts can be moved until its first post exists; after that the walk goes on from where it is, and the same way.
    const any = Object.keys(await postCounts(c.env, cy.id)).length > 0;
    if (!any) patch.cursor = r.data.start;
    else if (!cy.settings.trial) patch.settings.fromEnd = cy.settings.fromEnd;
    if ((cy.status === "draft" || launch) && cy.template) patch.status = "active";
  }
  if (b.status === "paused" && cy.status === "active") patch.status = "paused";
  if (b.status === "active" && cy.status === "paused") patch.status = cy.cursor ? "active" : "done";
  await updateCycle(c.env, cy.id, patch);
  if (back) {
    // Ролики серии, которые ждут «да» или ещё собираются, уходят; остаётся один пробный, на первую тему.
    await refuseHeld(c.env, cy.userId, cy.id, (jobId) => stopJob(c.env, jobId));
    await remakeTrial(c.env, { id: cy.id, settings: patch.settings! });
  }
  if (patch.settings || patch.name) await laneChanged(c.env, cy.userId, cy.id, laneOf({ ...cy, name: patch.name ?? cy.name, settings: patch.settings ?? cy.settings }));
  await start(c.env, cy.id);
  return c.json(await cycleView(c.env, (await getCycle(c.env, cy.id, null))!));
});
/** «Опубликовать» в «Куда отправить пробный»: выбранные площадки (страница, открытая до обновления, шлёт только на YouTube). */
const TrialTo = z.object({ to: z.array(z.enum(PLATFORMS)).min(1).max(PLATFORMS.length).default(["youtube"]) });
factory.post("/cycles/:id/trial/send", async (c) => {
  const cy = await getCycle(c.env, c.req.param("id"), c.get("user").id);
  if (!cy?.settings.trial) return c.json({ error: "not_found" }, 404);
  const r = TrialTo.safeParse(await c.req.json().catch(() => ({})));
  if (!r.success) return c.json({ error: "bad_request" }, 400);
  const no = await sendTrial(c.env, cy, r.data.to);
  return no ? c.json(no, 409) : c.json(await cycleView(c.env, cy));
});
/** «Удалить» напротив площадки: ролик уходит с неё сразу. `url` в отказе — вход, без которого площадка удалять не даёт. */
factory.post("/cycles/:id/trial/posts/:pub/delete", async (c) => {
  const cy = await getCycle(c.env, c.req.param("id"), c.get("user").id);
  if (!cy) return c.json({ error: "not_found" }, 404);
  const b = await c.req.json<{ web?: unknown }>().catch(() => ({} as never));
  const no = await deleteTrial(c.env, cy.userId, c.req.param("pub"), b.web === true);
  return no ? c.json(no, no.error === "not_found" ? 404 : 409) : c.json(await cycleView(c.env, cy));
});
// ---------- «Название и описание роликов» в соцсетях (Mi 2026-12-24) ----------
const PostPatch = z.object({ title: z.string().max(1000).nullable().optional(), text: z.string().max(4000).nullable().optional() });
/** The thread of the address when its posts have texts of their own («Коран по темам»), or null. */
const postCycle = async (c: { env: Env; req: { param(k: string): string | undefined }; get(k: "user"): UserRow }) => {
  const cy = await getCycle(c.env, c.req.param("id") ?? "", c.get("user").id);
  return cy && hasPostTexts(cy) ? cy : null;
};
factory.get("/cycles/:id/post", async (c) => {
  const cy = await postCycle(c);
  return cy ? c.json(await postTextsView(c.env, cy)) : c.json({ error: "not_found" }, 404);
});
/** The YouTube channel the reels go to: its name and picture for «Как в YouTube»; null: not connected. */
factory.get("/channel", async (c) => c.json({ channel: await channelCard(c.env, c.get("user").id) }));
/** Keeps the title or the description (null: the original). The reels that are not out yet follow it. */
factory.put("/cycles/:id/post", async (c) => {
  const cy = await postCycle(c);
  if (!cy) return c.json({ error: "not_found" }, 404);
  const r = PostPatch.safeParse(await c.req.json().catch(() => null));
  if (!r.success) return c.json({ error: "bad_request" }, 400);
  return c.json(await postTextsView(c.env, await savePostTexts(c.env, cy, r.data)));
});
// ---------- «Тафсир» в описании роликов (Mi 2026-12-25) ----------
/** The topic the block is about: the one named in the address, else the one whose reel is next. */
const tafsirTopic = async (env: Env, cy: Cycle, at: unknown) => (at ? await topicOfThread(env, cy, at) : (await topicsView(env, cy)).shown ?? await topicOfThread(env, cy, `${cy.settings.start.surah}:${cy.settings.start.ayah}`));
factory.get("/cycles/:id/tafsir", async (c) => {
  const cy = await postCycle(c), t = cy && await tafsirTopic(c.env, cy, c.req.query("at"));
  return cy && t ? c.json(await tafsirView(c.env, cy, t)) : c.json({ error: "not_found" }, 404);
});
/** The settings of the block, those that were changed; `at`: the topic the page shows. */
factory.put("/cycles/:id/tafsir", async (c) => {
  const cy = await postCycle(c);
  if (!cy) return c.json({ error: "not_found" }, 404);
  const b = await c.req.json<Record<string, unknown>>().catch(() => null), saved = b && typeof b === "object" && !Array.isArray(b) ? await saveTafsir(c.env, cy, b) : null;
  if (!saved) return c.json({ error: "bad_request" }, 400);
  const t = await tafsirTopic(c.env, saved, b!.at);
  return t ? c.json(await tafsirView(c.env, saved, t)) : c.json({ error: "not_found" }, 404);
});
/** The owner's words under the reel of a topic; null: «вернуть исходный». */
const TafsirText = z.object({ at: z.string().max(8), text: z.string().max(4000).nullable() });
factory.put("/cycles/:id/tafsir/text", async (c) => {
  const cy = await postCycle(c), r = TafsirText.safeParse(await c.req.json().catch(() => null));
  if (!r.success) return c.json({ error: "bad_request" }, 400);
  const t = cy && await topicOfThread(c.env, cy, r.data.at);
  if (!cy || !t) return c.json({ error: "not_found" }, 404);
  await saveOwnTafsir(c.env, cy, t, r.data.text);
  return c.json(await tafsirView(c.env, cy, t));
});
/** The AI writes the text of a topic: by the ladder, or of the step the owner has pressed. The queue does it, the page asks how it goes. */
const TafsirAsk = z.object({ at: z.string().max(8), step: z.enum(TAFSIR_STEP_IDS as [TafsirStep, ...TafsirStep[]]).nullable().default(null), fresh: z.boolean().default(false) });
factory.post("/cycles/:id/tafsir/write", async (c) => {
  const cy = await postCycle(c), r = TafsirAsk.safeParse(await c.req.json().catch(() => null));
  if (!r.success) return c.json({ error: "bad_request" }, 400);
  const t = cy && await topicOfThread(c.env, cy, r.data.at);
  if (!cy || !t) return c.json({ error: "not_found" }, 404);
  if (r.data.fresh || !(await takeReady(c.env, cy, t, r.data.step))) {
    if (!c.env.ANTHROPIC_API_KEY) return c.json({ error: "no_ai", detail: "Ключа ИИ у бота нет." }, 409);
    await askTafsir(c.env, cy.id, t, r.data.step, r.data.fresh);
  }
  return c.json(await tafsirView(c.env, cy, t));
});
/** The comments of the books to choose from, and the choice: `ids` of them stand in the description; none — our own text again. */
factory.get("/cycles/:id/tafsir/comments", async (c) => {
  const cy = await postCycle(c), t = cy && await tafsirTopic(c.env, cy, c.req.query("at"));
  return cy && t ? c.json(await commentsView(c.env, cy, t)) : c.json({ error: "not_found" }, 404);
});
const TafsirPick = z.object({ at: z.string().max(8), ids: z.array(z.string().max(80)).max(20) });
factory.put("/cycles/:id/tafsir/comments", async (c) => {
  const cy = await postCycle(c), r = TafsirPick.safeParse(await c.req.json().catch(() => null));
  if (!r.success) return c.json({ error: "bad_request" }, 400);
  const t = cy && await topicOfThread(c.env, cy, r.data.at);
  if (!cy || !t) return c.json({ error: "not_found" }, 404);
  const no = await pickTafsir(c.env, cy, t, [...new Set(r.data.ids)]);
  return no ? c.json({ error: "no_room", detail: no }, 409) : c.json(await tafsirView(c.env, cy, t));
});
/** «Попробовать»: the finished posts of the topic on every platform. */
factory.get("/cycles/:id/tafsir/posts", async (c) => {
  const cy = await postCycle(c), t = cy && await tafsirTopic(c.env, cy, c.req.query("at"));
  return cy && t ? c.json(await topicPosts(c.env, cy, t)) : c.json({ error: "not_found" }, 404);
});
// ---------- «Перевод голосом» и «Тафсир голосом» (Mi 2026-12-25) ----------
/** The thread of the address when it has spoken layers, and the topic the block is about; null: no such thread or topic. */
async function voiceCycle(c: Parameters<typeof postCycle>[0], at: unknown) {
  const cy = await postCycle(c), t = cy && voiceOn(cy) && await tafsirTopic(c.env, cy, at);
  return cy && t ? { cy, t } : null;
}
factory.get("/cycles/:id/voice", async (c) => {
  const x = await voiceCycle(c, c.req.query("at"));
  return x ? c.json(await voiceView(c.env, x.cy, c.get("user"), x.t)) : c.json({ error: "not_found" }, 404);
});
/** The switches, those that were changed. A trial built before is told to be old by the thread's own view. */
factory.put("/cycles/:id/voice", async (c) => {
  const b = await c.req.json<Record<string, unknown>>().catch(() => null), x = await voiceCycle(c, b?.at);
  if (!x) return c.json({ error: "not_found" }, 404);
  const saved = await saveVoice(c.env, x.cy, b!);
  return saved ? c.json({ voice: await voiceView(c.env, saved, c.get("user"), x.t), cycle: await cycleView(c.env, saved) }) : c.json({ error: "bad_request" }, 400);
});
/** «Озвучить» and «Послушать»: the narrator reads the translation or the tafsir of the topic; kept, it goes into the reel. */
factory.post("/cycles/:id/voice/listen", async (c) => {
  const b = await c.req.json<{ at?: unknown; what?: unknown }>().catch(() => ({} as never)), x = await voiceCycle(c, b.at);
  if (!x) return c.json({ error: "not_found" }, 404);
  const r = await listenVoice(c.env, x.cy, c.get("user"), x.t, b.what === "tafsir" ? "tafsir" : "tr");
  return "no" in r ? c.json(r.no, r.status) : c.json({ parts: r.parts, rate: r.rate });
});
/** What is left of the month at ElevenLabs, or why it cannot be told. */
factory.get("/voice-plan", async (c) => {
  if (!c.env.ELEVENLABS_API_KEY) return c.json({ error: "Ключа ElevenLabs у бота нет" });
  try { const { left, limit, resetAt } = await elevenPlan(c.env); return c.json({ left, limit, resetAt }); } catch (e) { return c.json({ error: planErrorText(e) }); }
});
/** «Сделать копию»: the same thread once more, with the translation read aloud, waiting for its trial reel. */
factory.post("/cycles/:id/copy", async (c) => {
  const cy = await postCycle(c);
  if (!cy) return c.json({ error: "not_found" }, 404);
  if ((await listCycles(c.env, cy.userId)).filter((x) => !x.settings.once).length >= MAX_CYCLES) return c.json({ error: "too_many" }, 409);
  return c.json(await cycleView(c.env, await copyThread(c.env, cy)));
});
/**
 * «Автоподбор фото» in the thread's settings (Mi 2026-12-24: «где-то вот между этих настроек поставить автоподбор фото»):
 * saved at once, like the switch in «Фон» of its look, and it is the same switch. The frames the owner picked himself stay
 * with the thread and come back when it is switched off.
 */
factory.put("/cycles/:id/meaning", async (c) => {
  const cy = await getCycle(c.env, c.req.param("id"), c.get("user").id);
  if (!cy || !isTopicsThread(cy.settings)) return c.json({ error: "not_found" }, 404);
  const b = await c.req.json<{ on?: unknown }>().catch(() => ({} as never));
  if (typeof b.on !== "boolean") return c.json({ error: "bad_request" }, 400);
  await setMeaning(c.env, cy.id, b.on);
  return c.json(await cycleView(c.env, (await getCycle(c.env, cy.id, null))!));
});
/** Only this field: the other settings may be saved at the same moment by their own button. */
const setMeaning = (env: Env, id: string, on: boolean) => env.DB.prepare(`UPDATE factory_cycles SET settings = json_set(settings, '$.meaning', json(?)), updated_at = ? WHERE id = ?`).bind(JSON.stringify(on), Date.now(), id).run();
/** «Одобрить вид»: the choices of the «Reels Коран» page become the cycle's template (without what belongs to one post). */
factory.put("/cycles/:id/template", async (c) => {
  const cy = await getCycle(c.env, c.req.param("id"), c.get("user").id);
  if (!cy) return c.json({ error: "not_found" }, 404);
  const b = await c.req.json<{ prefs?: unknown; render?: unknown; frames?: unknown; rows?: unknown; placed?: unknown; refused?: unknown; meaning?: unknown; approved?: unknown }>().catch(() => ({} as never));
  if (!b.prefs || typeof b.prefs !== "object" || Array.isArray(b.prefs)) return c.json({ error: "bad_request" }, 400);
  // «Автомонтаж» (Mi 2026-12-23): со страницы вида приходит и готовое тело запроса сборки — им тред соберёт ролик сам,
  // точно так же, как страница по кнопке «Смонтировать». Старая страница его не шлёт: остаётся прежнее.
  const render = cleanRender(b.render) ?? templateRender(cy);
  // Свои кадры треда (Mi 2026-12-24) приходят отдельно от выбора страницы; старая страница их не шлёт: остаются прежние.
  const frames = b.frames === undefined ? threadPool(cy) : parsePicked(b.frames) ?? [];
  // The frames by meaning the owner changed himself (Mi 2026-12-24): the page sends those of the ayahs it shows (`rows`).
  const rows = z.array(QuranRangeSchema).max(6).safeParse(b.rows);
  const placed = rows.success ? mergePlaced(threadPlaced(cy), readPlaced(b.placed), rows.data) : threadPlaced(cy);
  const refused = b.refused === undefined ? threadRefused(cy) : readRefused(b.refused);
  const template = {
    ...templatePrefs(b.prefs as Record<string, unknown>), ...(render ? { render } : {}), ...(frames.length ? { frames } : {}),
    ...(placed.length ? { placed } : {}), ...(refused.length ? { refused } : {}),
  };
  if (JSON.stringify(template).length > TEMPLATE_BYTES) return c.json({ error: "too_large" }, 413);
  // The settings were saved before the look (the owner came back to change it): the cycle may start. The page also keeps
  // the choice while the owner is still choosing (`approved: false`): that never starts a thread, only his approval does.
  // «Тестовый режим» (Mi 2026-12-26: «просто сделать «Сохранить настройки», пробный ролик пока не собирать сразу»): the look is
  // only kept. The trial reel is built from the thread's page, where the tafsir is chosen first; one built before is told as old.
  const settled = b.approved !== false && !cy.settings.trial && (cy.cursor !== null || cy.status !== "draft");
  await updateCycle(c.env, cy.id, { template, ...(cy.status === "draft" && settled ? { status: "active" as const } : {}) });
  // «Подбор кадров по смыслу» of the look and «Автоподбор фото» of the settings are one switch.
  if (isTopicsThread(cy.settings) && typeof b.meaning === "boolean" && b.meaning !== cy.settings.meaning) await setMeaning(c.env, cy.id, b.meaning);
  // «Читать перевод» on the look's page and «Перевод голосом» of the settings are one switch too.
  if (voiceOn(cy) && b.render && render) await saveVoice(c.env, cy, voiceOfLook(render));
  if (frames.length) behind(c, keepThreadFrames(c.env, cy.id));
  await start(c.env, cy.id);
  return c.json({ ok: true });
});
factory.delete("/cycles/:id", async (c) => {
  const cy = await getCycle(c.env, c.req.param("id"), c.get("user").id);
  if (!cy) return c.json({ error: "not_found" }, 404);
  await deleteCycle(c.env, cy.id);
  return c.json({ ok: true });
});
factory.post("/cycles/:id/prompt", async (c) => {
  const cy = await getCycle(c.env, c.req.param("id"), c.get("user").id);
  if (!cy) return c.json({ error: "not_found" }, 404);
  const b = await c.req.json<{ name?: unknown; about?: unknown; mode?: unknown; level?: unknown; tags?: unknown }>().catch(() => ({} as never));
  const s = readCycleSettings({ mode: b.mode, level: b.level, tags: b.tags });
  const themes = s.tags.length ? ` Темы: ${s.tags.map(pieceTag).join(", ")}.` : "";
  return c.json({ prompt: await draftPrompt(c.env, cleanName(b.name) || cy.name, String(b.about ?? cy.about), `${QUOTE_MODES[s.mode as QuoteModeId].title}. ${QUOTE_MODES[s.mode as QuoteModeId].about}.${themes}`, `${FACTORY_LEVELS[s.level].title} (${FACTORY_LEVELS[s.level].about})`) });
});
/** «Подготовить ещё один»: the next post now, without waiting for the engine's turn. */
factory.post("/cycles/:id/more", async (c) => {
  const cy = await getCycle(c.env, c.req.param("id"), c.get("user").id);
  if (!cy) return c.json({ error: "not_found" }, 404);
  if (!cy.template || cy.status === "draft") return c.json({ error: "not_ready" }, 409);
  if (await countPosts(c.env, cy.id, ["preparing"]) >= 3) return c.json({ error: "busy" }, 409);
  if (!cy.cursor) return c.json({ error: "done" }, 409);
  await queueStart(c.env, cy.id, true);
  return c.json({ ok: true });
});

/** The feed: the cycle's template and the posts that wait for the owner, in order. */
factory.get("/cycles/:id/feed", async (c) => {
  const cy = await getCycle(c.env, c.req.param("id"), c.get("user").id);
  if (!cy) return c.json({ error: "not_found" }, 404);
  // «Из библиотеки»: the place sent last stands first; the post named in the address is there however old it is.
  const posts = await listPosts(c.env, cy.id, FEED_STATES, 24, cy.settings.pick), want = c.req.query("post");
  if (want && !posts.some((p) => p.id === want)) {
    const p = await getPost(c.env, want, c.get("user").id);
    if (p && p.cycleId === cy.id && FEED_STATES.includes(p.state)) posts.push(p);
  }
  // Вид шаблона с правками владельца: снимок, с которым тред одобрен (Mi 2026-12-24: свои правки готовых видов).
  const snap = parseTextStyle(templateRender(cy)?.lookStyle), shots = await feedFrames(c.env, cy, posts);
  return c.json({ cycle: await cycleView(c.env, cy), template: cy.template, look: snap ? { style: snap, pv: pinPreview(snap) } : null, frames: shots.pool, posts: posts.map((p) => ({ ...postView(p), ...shots.of(p) })) });
});

const OWNER_STATES: Record<string, readonly PostState[]> = {
  // what the owner may do to a post from the page: from → to
  skipped: ["review", "voiced", "failed"], review: ["skipped", "voiced"], voiced: ["review"], ready: ["review", "voiced"],
};
factory.put("/posts/:id", async (c) => {
  const p = await getPost(c.env, c.req.param("id"), c.get("user").id);
  if (!p) return c.json({ error: "not_found" }, 404);
  const b = await c.req.json<{ text?: unknown; state?: unknown; picked?: unknown; jobId?: unknown }>().catch(() => ({} as never));
  const patch: Parameters<typeof updatePost>[2] = {};
  const content = { ...p.content };
  if (typeof b.text === "string") {
    const text = b.text.replace(/\r/g, "").trim();
    if (!text) return c.json({ error: "empty" }, 400);
    if (text.length > MAX_TAFSIR_CHARS) return c.json({ error: "tafsir_too_long" }, 400);
    if (text !== (p.content.text ?? "")) {
      content.text = text; patch.content = content; patch.edited = true;
      // A changed text has to be voiced again before the reel is made.
      if (p.state === "voiced") patch.state = "review";
    }
  }
  if (Array.isArray(b.picked)) { content.picked = parsePicked(b.picked); patch.content = content; }
  if (typeof b.state === "string") {
    if (!OWNER_STATES[b.state]?.includes(patch.state ?? p.state)) return c.json({ error: "bad_state" }, 409);
    patch.state = b.state as PostState;
  }
  await updatePost(c.env, p.id, patch);
  if (patch.state === "ready") await countUses(c.env, p, content.parts ?? []).catch((e) => console.error("factory uses", e));
  if (patch.state === "ready" && typeof b.jobId === "string") await queuePost(c.env, p, b.jobId).catch((e) => console.error("factory queue", e));
  return c.json(postView((await getPost(c.env, p.id, null))!));
});
/** «Собрать заново»: the AI composes the text again, with the owner's wish for this post. */
factory.post("/posts/:id/redo", async (c) => {
  const p = await getPost(c.env, c.req.param("id"), c.get("user").id);
  if (!p) return c.json({ error: "not_found" }, 404);
  if (!["review", "voiced", "failed", "skipped"].includes(p.state)) return c.json({ error: "bad_state" }, 409);
  const b = await c.req.json<{ wish?: unknown }>().catch(() => ({} as never));
  const wish = String(b.wish ?? "").trim().slice(0, 600);
  await updatePost(c.env, p.id, { state: "preparing", tries: 0, error: null, content: { ...p.content, ...(wish ? { wish } : {}) } });
  await c.env.RENDER_QUEUE.send({ factory: p.id });
  return c.json({ ok: true });
});

/**
 * «В подтемы»: the theme the AI found in the ruku goes into our subtopics of «Аяты по темам», if there is none with these
 * ayahs (Mi 2026-12-20: «эти темы можно будет вписать в наши подтемы, если их нету»).
 */
factory.post("/posts/:id/subtopic", async (c) => {
  const p = await getPost(c.env, c.req.param("id"), c.get("user").id);
  const t = p?.content.theme;
  if (!p || !t?.title) return c.json({ error: "not_found" }, 404);
  const r = await addSubtopic(c.env, { surah: p.surah, from: t.from, to: t.to, name: t.title }, c.get("user").id);
  if (!r.ok) {
    return r.error === "exists"
      ? c.json({ ok: true, exists: true, name: r.theme?.name ?? "" })
      : c.json({ error: "bad_request", detail: "Аяты темы в разных руку: такую подтему не вписать." }, 400);
  }
  return c.json({ ok: true, exists: false, name: r.theme.name, parts: r.parts.map((x) => ({ from: x.from, to: x.to, name: x.name })) });
});

// ---------- три шага поста: «Набор» → «Блокнот» → «Пост» (Mi 2026-12-20) ----------

/** «Набор»: всё, что ИИ нашёл в книгах к аятам поста, с арабскими оригиналами. */
factory.get("/posts/:id/pool", async (c) => {
  const p = await getPost(c.env, c.req.param("id"), c.get("user").id);
  if (!p) return c.json({ error: "not_found" }, 404);
  const pool = await loadPool(c.env, p);
  return c.json({
    kept: Boolean(p.content.pool),
    items: pool.map(poolView),
  });
});
const EDITABLE: readonly PostState[] = ["review", "voiced", "failed"];
/** Блокнот после правки владельца: удалил, переписал, добавил из набора или свою мысль. Текст поста не трогается. */
factory.put("/posts/:id/notebook", async (c) => {
  const p = await getPost(c.env, c.req.param("id"), c.get("user").id);
  if (!p) return c.json({ error: "not_found" }, 404);
  if (!EDITABLE.includes(p.state)) return c.json({ error: "bad_state" }, 409);
  const b = await c.req.json<{ parts?: unknown }>().catch(() => ({} as never));
  const r = z.array(NotebookPartInSchema).max(NOTEBOOK_PARTS_MAX).safeParse(b.parts);
  if (!r.success) return c.json({ error: "bad_request" }, 400);
  const parts = notebookFromInput(r.data, await loadPool(c.env, p), p);
  await updatePost(c.env, p.id, { content: { ...p.content, parts, stale: true } });
  await keepInNotebook(c.env, p.id, p.userId, parts).catch((e) => console.error("factory notebook", e));
  return c.json(postView((await getPost(c.env, p.id, null))!));
});
/** «Создать текст»: ИИ пишет пост из блокнота. Озвученный пост после нового текста снова ждёт озвучки. */
factory.post("/posts/:id/write", async (c) => {
  const p = await getPost(c.env, c.req.param("id"), c.get("user").id);
  if (!p) return c.json({ error: "not_found" }, 404);
  if (!EDITABLE.includes(p.state)) return c.json({ error: "bad_state" }, 409);
  const parts = p.content.parts ?? [];
  if (!parts.length) return c.json({ error: "empty_notebook" }, 400);
  const cy = (await getCycle(c.env, p.cycleId, null))!;
  const b = await c.req.json<{ wish?: unknown }>().catch(() => ({} as never));
  const wish = String(b.wish ?? "").trim().slice(0, 600);
  // Тред чтения: у поста без своей длины разъяснение короткое (≈30 с), длину потом можно поменять.
  const maxChars = cy.settings.read && !p.content.maxChars ? postChars(cy.settings, p, await postAyahs(c.env, p)) : p.content.maxChars;
  const post = maxChars ? { ...p, content: { ...p.content, maxChars } } : p;
  const text = await writePost(c.env, cy, post, parts, undefined, wish || undefined);
  await updatePost(c.env, p.id, { state: "review", error: null, edited: false, content: { ...post.content, text, stale: false, ...(wish ? { wish } : {}) } });
  return c.json(postView((await getPost(c.env, p.id, null))!));
});
/** Набор в виде, который читает страница (название книги, тема по-русски). */
const poolView = (x: { id: string; k: string; book?: string; src?: string; ru: string; ar?: string; tag?: string; translated?: boolean }) => ({
  id: x.id, k: x.k, book: sourceTitle(x), ...(x.src ? { proof: true } : {}), text: x.ru, ar: x.ar ?? "", tag: pieceTag(x.tag), translated: Boolean(x.translated), ...(x.id.startsWith("lib-") ? { lib: true } : {}),
});
/**
 * «Найти в тафсирах» (Mi 2026-12-20): вопрос к аятам поста прямо в окошке проверки — до 10 мест из книг треда; они
 * ложатся в «Набор», владелец переносит нужные в блокнот и пишет текст.
 */
factory.post("/posts/:id/find", async (c) => {
  const p = await getPost(c.env, c.req.param("id"), c.get("user").id);
  if (!p) return c.json({ error: "not_found" }, 404);
  if (!EDITABLE.includes(p.state)) return c.json({ error: "bad_state" }, 409);
  const b = await c.req.json<{ question?: unknown }>().catch(() => ({} as never));
  const question = String(b.question ?? "").replace(/\s+/g, " ").trim().slice(0, FIND_QUESTION_MAX);
  if (question.length < 2) return c.json({ error: "bad_request" }, 400);
  const cy = (await getCycle(c.env, p.cycleId, null))!;
  const r = await findForPost(c.env, cy, p, question);
  return c.json({ items: r.items.map(poolView), ayahs: r.ayahs, more: r.more });
});
/**
 * «Только чтение» (Mi 2026-12-20: «если тафсир слабый, его можно убрать»): у поста треда чтения разъяснение убирается,
 * ролик — одно чтение, монтировать можно сразу.
 */
factory.post("/posts/:id/plain", async (c) => {
  const p = await getPost(c.env, c.req.param("id"), c.get("user").id);
  if (!p) return c.json({ error: "not_found" }, 404);
  if (!EDITABLE.includes(p.state)) return c.json({ error: "bad_state" }, 409);
  const cy = (await getCycle(c.env, p.cycleId, null))!;
  if (!cy.settings.read) return c.json({ error: "bad_state" }, 409);
  await updatePost(c.env, p.id, { state: "review", error: null, edited: false, content: { ...p.content, text: "", parts: [], stale: false } });
  await keepInNotebook(c.env, p.id, p.userId, []).catch((e) => console.error("factory notebook", e));
  return c.json(postView((await getPost(c.env, p.id, null))!));
});
/** Источники для «Паспорта ролика» (QR-код): кусочки книг из блокнота поста, с арабским оригиналом. */
factory.get("/posts/:id/sources", async (c) => {
  const p = await getPost(c.env, c.req.param("id"), c.get("user").id);
  if (!p) return c.json({ error: "not_found" }, 404);
  return c.json({ sources: sourcesOf(p) });
});
/**
 * «Длина ролика»: 1, 2 или 3 минуты; длиннее — ИИ добирает из набора в блокнот и пишет пост заново. Длины работают
 * вкладками (Mi 2026-12-22): уходя, прежняя сохраняется с правками владельца, готовая открывается без ИИ и без озвучки.
 */
factory.post("/posts/:id/length", async (c) => {
  const p = await getPost(c.env, c.req.param("id"), c.get("user").id);
  if (!p) return c.json({ error: "not_found" }, 404);
  if (!EDITABLE.includes(p.state) || !(p.content.parts ?? []).length) return c.json({ error: "bad_state" }, 409);
  const b = await c.req.json<{ min?: unknown; talk?: unknown }>().catch(() => ({} as never));
  // «Разовый ролик»: длина разъяснения в секундах (30 с … 3 мин); цикл: длина ролика 1, 2 или 3 минуты. 0 — «Авто».
  const min = typeof b.min === "number" ? b.min : NaN, talk = typeof b.talk === "number" ? b.talk : NaN;
  if (b.talk !== undefined ? !isTalk(talk) : ![SIZE_AUTO, 1, 2, 3].includes(min)) return c.json({ error: "bad_request" }, 400);
  const cy = (await getCycle(c.env, p.cycleId, null))!;
  const size = b.talk !== undefined ? talk : min;
  const recite = p.content.recite ?? Math.round(await reciteOf(c.env, p));
  if (openSize(cy, p, recite) === size) {
    if (p.content.size === undefined) await updatePost(c.env, p.id, { content: { ...p.content, size, recite } });
    return c.json(postView((await getPost(c.env, p.id, null))!));
  }
  const saved = await savedSize(c.env, p, size);
  const r = saved ?? await resizePost(c.env, cy, p, b.talk !== undefined ? { talk } : { min });
  // ИИ пишет до минуты: прежняя длина сохраняется такой, какой она стала к этому времени.
  const now = await getPost(c.env, p.id, null);
  if (!now || !EDITABLE.includes(now.state)) return c.json({ error: "bad_state" }, 409);
  const was = openSize(cy, now, recite), kept = was !== size && await keepSize(c.env, now, was);
  const sizes = [...new Set([...(now.content.sizes ?? []), ...(kept ? [was] : []), size])].sort((x, y) => x - y);
  await updatePost(c.env, p.id, {
    state: saved?.voiced ? "voiced" : "review", error: null, edited: Boolean(saved?.edited),
    content: { ...now.content, parts: r.parts, text: r.text, maxChars: r.maxChars, recite, stale: Boolean(saved?.stale), size, sizes },
  });
  await keepInNotebook(c.env, p.id, p.userId, r.parts).catch((e) => console.error("factory notebook", e));
  return c.json(postView((await getPost(c.env, p.id, null))!));
});
/**
 * Предложение темы (Mi 2026-12-20): «одобрить, отклонить или одобрить со своей подправкой». Одобренная тема
 * вписывается в нашу базу подтем (`addSubtopic` треда «Аяты по темам»: подтемы внутри темы вливаются в неё); название поста меняется сразу.
 */
factory.put("/posts/:id/theme", async (c) => {
  const p = await getPost(c.env, c.req.param("id"), c.get("user").id);
  if (!p?.content.theme) return c.json({ error: "not_found" }, 404);
  const b = await c.req.json<{ title?: unknown; verdict?: unknown }>().catch(() => ({} as never));
  if (b.verdict !== "approved" && b.verdict !== "declined") return c.json({ error: "bad_request" }, 400);
  const title = b.title === undefined ? p.content.theme.title : cleanThemeName(b.title);
  if (!title) return c.json({ error: "bad_request" }, 400);
  const theme = { ...p.content.theme, title, verdict: b.verdict as "approved" | "declined" };
  if (b.verdict === "approved") {
    const r = await addSubtopic(c.env, { surah: p.surah, from: theme.from, to: theme.to, name: title }, c.get("user").id);
    if (!r.ok && r.error === "bad") return c.json({ error: "bad_request", detail: "Аяты темы в разных руку: такую подтему не вписать." }, 400);
  }
  await updatePost(c.env, p.id, { content: { ...p.content, theme } });
  return c.json(postView((await getPost(c.env, p.id, null))!));
});
/**
 * «Пересобрать посты» (Mi 2026-12-20: «как эту очередь сбросить… и запустить по-новому»): посты, которые ещё не ушли
 * на монтаж, удаляются, цикл встаёт на первый аят первого из них и готовит посты заново по нынешним настройкам
 * (шаг «Руку по темам», три шага, темы). Готовые к выходу ролики не трогаются. У треда с «Автомонтажом» заново собираются
 * и ролики, которые ещё ждут «да»: посмотрел первый ролик, поменял вид — и те же аяты выходят новым видом. У пробного
 * ролика это «собрать его ещё раз».
 */
factory.post("/cycles/:id/restart", async (c) => {
  const cy = await getCycle(c.env, c.req.param("id"), c.get("user").id);
  if (!cy) return c.json({ error: "not_found" }, 404);
  if (cy.settings.trial) {
    await remakeTrial(c.env, cy);
    await start(c.env, cy.id);
    return c.json({ dropped: 1, cycle: await cycleView(c.env, (await getCycle(c.env, cy.id, null))!) });
  }
  if (autoOn(cy.settings)) await refuseHeld(c.env, cy.userId, cy.id, (jobId) => stopJob(c.env, jobId));
  const gone = await dropPosts(c.env, cy.id);
  if (gone.length) {
    await updateCycle(c.env, cy.id, { cursor: firstPlace(gone, cy.settings.fromEnd), ...(cy.status === "done" ? { status: "active" as const } : {}) });
    await Promise.all(gone.map((p) => Promise.resolve().then(() => c.env.BUCKET.delete([poolKey(p.id), ...sizeKeys(p)])).catch(() => {})));
    const ids = new Set(gone.map((p) => `fz-${p.id}-`));
    const key = notebookKey(cy.userId);
    const nb = await c.env.BUCKET.get(key).then((o) => o?.json<{ items: { id: string }[] }>()).catch(() => null);
    if (nb?.items) await c.env.BUCKET.put(key, JSON.stringify({ items: nb.items.filter((x) => ![...ids].some((pre) => x.id.startsWith(pre))) }), { httpMetadata: { contentType: "application/json" } });
  }
  await start(c.env, cy.id);
  return c.json({ dropped: gone.length, cycle: await cycleView(c.env, (await getCycle(c.env, cy.id, null))!) });
});
