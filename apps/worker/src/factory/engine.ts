import Anthropic from "@anthropic-ai/sdk";
import {
  ayahsByArabic, cleanAyahPick, findFocus, libraryWish, FIND_MAX, FIND_AYAHS_MAX, type FactoryPoolItem,
  autoChars, ayahId, cycleMode, isAutoSize, selectionRefs, SIZE_AUTO, type CycleSettings, type FactoryQuote,
  byCycleTags, cleanSelection, READ_ADD_SEC, readNeedsSense, rukuOf, withRefs, rukuRange, surahFitsReel, SURAH_AYAHS, questionTheme, talkChars, partPiece, reelChars, cleanThemes, cycleBooks, reciteSec, themeChars, themeLines, themeHints, themesSystem, themesUser, cycleReserve, factoryCandidates, fitPost, nextUnit, notebookChars, NotebookSchema, NOTEBOOK_MAX_ITEMS, NOTEBOOK_PARTS_MAX, poolFromParts, poolOf, QUOTE_BOOKS, QUOTE_MODES, selectionSystem, selectionUser,
  cleanHadithPick, HADITH_PICK_SYSTEM, isTopicsThread, wholeTopic, writerText,
  writeSystem, writeUser, type FactoryPart, type FactoryTheme, type NotebookItem, type QuoteBookId, type TafsirQuote,
} from "@montazher/shared";
import { fetchAyahs, findQuotes, meaningMedia, namedHadiths, notebookKey, QuranError, sahihHadiths, subtopicEdits, themeNames, type Env } from "./bridge.ts";
import { autoAfterPrepare, autoOn, autoTick } from "./auto.ts";
import { loadPool, poolKey } from "./pool.ts";
import { activeCycles, doneAutoCycles, addPost, claimCursor, countPosts, freeStuckBuilds, getCycle, getPost, postCounts, RESERVE_STATES, stuckPosts, unitMade, updateCycle, updatePost, type Cycle, type Post } from "./db.ts";

/**
 * The engine of «Контент-завод». Every 10 minutes (the cron the bot already has) each active cycle gets its next post
 * until the reserve is full; a post is prepared in the queue, in small steps that can be repeated safely: what the AI
 * found in a book for an ayah stays in the shared base of «Цитаты из тафсиров», so a step cut off by a deploy costs
 * nothing the second time.
 */
const MAX_TRIES = 6;
/** New (not kept) book readings in one step, and how long a step may run. */
const FRESH_PER_STEP = 10, STEP_MS = 150_000;
/** Book readings of one post at a time (Mi 2026-12-20 «очень медленно»: было 3). */
const READERS = 5;
/** The AI is busy (too many requests at once): the step waits this long and goes on, it is not a failure. */
const BUSY_WAIT = 45;
const busy = (e: unknown) => [429, 503, 529].includes(Number((e as { status?: unknown })?.status));
const MAX_CANDIDATES = 110, MAX_CANDIDATE_CHARS = 60_000;

const send = (env: Env, postId: string, delaySeconds = 0) => env.RENDER_QUEUE.send({ factory: postId }, delaySeconds ? { delaySeconds } : undefined);

/**
 * The next post of the cycle, sent to be prepared; null when the ayahs are over (the cycle is then done). With the step
 * «Руку по темам» the AI first divides the ruku into themes and each theme becomes a post (Mi 2026-12-20).
 */
export async function createNextPost(env: Env, c: Cycle): Promise<string | null> {
  // «Пробный ролик» (Mi 2026-12-24): один пост, что бы с ним ни стало; серию начинает только «Запустить тред».
  if (c.settings.trial && Object.keys(await postCounts(env, c.id)).length) return null;
  // «По темам» (Mi 2026-12-24): границы тем с правками Mi из приложения, пост несёт название своей темы.
  const byTopic = isTopicsThread(c.settings);
  const edits = byTopic ? await subtopicEdits(env) : undefined;
  let unit = c.cursor ? nextUnit(c.cursor, c.settings, c.settings.read && !byTopic && await shortSurah(env, c.cursor), edits) : null;
  // «Собрать заново» возвращает тред назад: тема, чей ролик уже одобрен или вышел, второй раз не собирается.
  while (byTopic && unit && await unitMade(env, c.id, unit)) unit = unit.next ? nextUnit(unit.next, c.settings, false, edits) : null;
  if (!unit || !c.cursor) { await updateCycle(env, c.id, { status: "done", cursor: null }); return null; }
  const from = c.cursor;
  // «Разовый ролик»: один пост, тема — вопрос владельца.
  const once = c.settings.once;
  const themes = once ? [questionTheme(once.question, unit.from, unit.to)] : c.settings.step === "themes" && !c.settings.read ? await planThemes(env, c, unit) : null;
  // Разбор руку идёт долго: пока ИИ думал, эти аяты мог уже взять другой (cron или очередь) — тогда ничего не добавляем.
  if (!(await claimCursor(env, c.id, from, unit.next))) { c.cursor = (await getCycle(env, c.id, null))?.cursor ?? null; return null; }
  c.cursor = unit.next;
  const ids: string[] = [];
  // The reel covers the whole topic, so it takes the topic's name (a topic cut by the end of the thread stays unnamed).
  const topic = byTopic ? wholeTopic(unit.surah, unit.from, unit.to, edits, await themeNames(env)) : null;
  const named: FactoryTheme | null = topic?.name ? { from: unit.from, to: unit.to, title: topic.name, focus: "", wide: false } : null;
  for (const t of themes ?? [null]) ids.push(await addPost(env, c, t ? { surah: unit.surah, from: t.from, to: t.to } : unit, t ? { theme: t } : named ? { theme: named } : undefined));
  for (const id of ids) await send(env, id);
  return ids[0]!;
}

/**
 * «Чтение по руку»: the surah starts at `at`, has more than one ruku and its whole recitation fits one reel — then it is
 * read in one reel (Mi 2026-12-20: «если маленькая сура… можно сделать один ролик, даже если там несколько тем»).
 */
async function shortSurah(env: Env, at: { surah: number; ayah: number }): Promise<boolean> {
  const max = SURAH_AYAHS[at.surah - 1] ?? 0;
  if (at.ayah !== 1 || (rukuRange(rukuOf(at.surah, 1))?.to ?? max) >= max || !surahFitsReel(0, max)) return false;
  try {
    const ayahs = await postAyahs(env, { surah: at.surah, from: 1, to: max });
    return surahFitsReel(ayahs.reduce((n, a) => n + reciteSec(a.ar), 0), max);
  } catch (e) { console.error("factory short surah", at.surah, say(e)); return false; }
}

/** «Разбор руку»: the themes of the unit (one theme for the whole unit when the AI cannot answer). */
async function planThemes(env: Env, c: Cycle, unit: { surah: number; from: number; to: number }): Promise<FactoryTheme[]> {
  let ayahs: { n: number; ar: string; tr: string }[] = [];
  try {
    ayahs = await postAyahs(env, unit);
    if (!env.ANTHROPIC_API_KEY) throw new QuranError("no_ai", 409);
    const res = await ai(env).messages.create({
      model: env.CLAUDE_MODEL || "claude-opus-5-5",
      max_tokens: 4000,
      output_config: { effort: "medium" },
      system: themesSystem(c.settings, c.name),
      // Mi 2026-12-20: ИИ сначала смотрит наши разметки руку (руку, подтемы, аз-Зухайли) и от них предлагает свои темы.
      messages: [{ role: "user", content: themesUser(unit.surah, ayahs, themeHints(unit, await themeNames(env), await subtopicEdits(env))) }],
    });
    const reply = res.stop_reason === "refusal" ? "[]" : res.content.map((x) => (x.type === "text" ? x.text : "")).join("");
    return cleanThemes(reply, unit, (n) => reciteSec(ayahs.find((a) => a.n === n)?.ar ?? ""));
  } catch (e) {
    console.error("factory themes", c.id, say(e));
    return cleanThemes("[]", unit, (n) => reciteSec(ayahs.find((a) => a.n === n)?.ar ?? ""));
  }
}
/** Room for the commentary of the post: a theme gets what is left of 3 minutes after the reciter. */
export function postChars(s: Pick<CycleSettings, "maxChars" | "once" | "read">, post: Pick<Post, "content">, ayahs: { ar: string }[]): number {
  // Длина, выбранная вкладкой в ленте, держится и после «Собрать всё заново».
  if (post.content.size && post.content.maxChars) return post.content.maxChars;
  // «Разовый ролик»: длина разъяснения, которую владелец выбрал (или поменял в ленте).
  // «Авто» считается заново: предел мог поменяться с тех пор, как пост собрали.
  if (s.once) return isAutoSize(s, post.content.size) ? autoChars(s, 0) : post.content.maxChars ?? talkChars(s.once.talk);
  // «Чтение по руку»: к очень короткому ролику — около 30 секунд общего смысла аятов.
  if (s.read) return post.content.maxChars ?? talkChars(READ_ADD_SEC);
  if (!post.content.theme) return s.maxChars;
  return themeChars(ayahs.reduce((n, a) => n + reciteSec(a.ar), 0), s.maxChars);
}

/** The cron: posts that stopped go back in line, and each active cycle short of its reserve gets one more post. */
export async function factoryTick(env: Env): Promise<void> {
  await freeStuckBuilds(env, 20 * 60_000).catch((e) => console.error("factory stuck builds", e));
  for (const p of await stuckPosts(env, 20 * 60_000)) await send(env, p.id).catch((e) => console.error("factory requeue", e));
  for (const c of await activeCycles(env)) {
    try {
      // «Автомонтаж»: готовый пост чтения тред собирает сам, по одному за проход.
      if (c.template) await autoTick(env, c).catch((e) => console.error("factory auto", c.id, e));
      if (!c.template || !c.cursor) continue;
      if (await countPosts(env, c.id, RESERVE_STATES) < cycleReserve(c.settings)) await createNextPost(env, c);
    } catch (e) { console.error("factory tick", c.id, e); }
  }
  // Аяты треда кончились, а готовые посты ещё не собраны: автомонтаж доделывает их.
  for (const c of await doneAutoCycles(env).catch(() => [])) await autoTick(env, c).catch((e) => console.error("factory auto", c.id, e));
}

const say = (e: unknown) => (e instanceof QuranError ? e.message : String((e as Error)?.message ?? e)).slice(0, 300);

/**
 * Mi 2026-12-20: «Продолжить» менялась на «Пауза» через 20–30 секунд — первые посты (с разбором руку ИИ) делались прямо
 * в запросе страницы. Теперь страница только ставит задачу в очередь и сразу отвечает.
 */
export const queueStart = (env: Env, cycleId: string, more = false) => send(env, `${more ? "more" : "start"}:${cycleId}`);
/** The first posts are made at once when the cycle starts, so there is something to look at in a few minutes. */
export async function startCycle(env: Env, id: string, more = false): Promise<void> {
  const cy = await getCycle(env, id, null);
  if (!cy || !cy.template || !cy.cursor || (more ? cy.status === "draft" : cy.status !== "active")) return;
  if (more) { await createNextPost(env, cy); return; }
  // «Руку по темам» даёт за раз несколько постов: считаем посты заново после каждого шага.
  for (let i = 0; i < 2 && await countPosts(env, cy.id, RESERVE_STATES) < Math.min(2, cycleReserve(cy.settings)); i++) if (!(await createNextPost(env, cy))) break;
}

/** One step of preparing a post (a queue message), or the first posts of a cycle (`start:<id>`, `more:<id>`). */
export async function runFactoryMessage(env: Env, postId: string): Promise<void> {
  const job = /^(start|more):(.+)$/.exec(postId);
  if (job) return startCycle(env, job[2]!, job[1] === "more").catch((e) => console.error("factory start", job[2], say(e)));
  const post = await getPost(env, postId, null);
  if (!post || post.state !== "preparing") return;
  const cycle = await getCycle(env, post.cycleId, null);
  if (!cycle) return;
  try {
    const done = await preparePost(env, cycle, post);
    if (done === true) await autoAfterPrepare(env, postId).catch((e) => console.error("factory auto", postId, e));
    if (done === "busy") await send(env, postId, BUSY_WAIT);
    else if (!done) await send(env, postId);
  } catch (e) {
    console.error("factory prepare", postId, e);
    const tries = post.tries + 1;
    if (tries >= MAX_TRIES || (e instanceof QuranError && e.message === "no_ai")) await updatePost(env, postId, { state: "failed", tries, error: e instanceof QuranError && e.message === "no_ai" ? "Нет ключа ИИ: текст не из чего собрать." : `Не получилось подготовить: ${say(e)}` });
    else { await updatePost(env, postId, { tries }); await send(env, postId, 60 * tries); }
  }
}

/** False: the step ended before the books were read through (the next message goes on); "busy": the AI asked to wait. */
async function preparePost(env: Env, cycle: Cycle, post: Post): Promise<boolean | "busy"> {
  const s = cycle.settings, mode = cycleMode(s), books = cycleBooks(s);
  // «Чтение по руку»: только чтение, без ИИ; очень короткий ролик (или «Собрать заново» с пожеланием) идёт за смыслом.
  // Тред с автомонтажом — «просто Коран» (Mi 2026-12-23): ИИ к нему не ходит, даже за коротким смыслом. «Коран по темам»
  // (Mi 2026-12-24: «сейчас мы публикуем просто Коран») тоже: короткие темы для него и нарезаны; смысл — только по пожеланию.
  const sense = async () => Boolean(post.content.wish?.trim()) || (!isTopicsThread(s) && readNeedsSense(await reciteOf(env, post)));
  if (s.read && (autoOn(s) || !env.ANTHROPIC_API_KEY || !(await sense()))) return plainRead(env, post);
  const until = Date.now() + STEP_MS;
  const pairs: [QuoteBookId, number][] = [];
  for (let a = post.from; a <= post.to; a++) for (const b of books) pairs.push([b, a]);
  const quotes = new Map<string, TafsirQuote>();
  const theme = post.content.theme;
  const focus = themeLines(theme).join("\n") || undefined;
  let fresh = 0, next = 0, cut = false, failed = 0, noAi = false, wait = false;
  const worker = async () => {
    for (let i = next++; i < pairs.length; i = next++) {
      if (fresh >= FRESH_PER_STEP || Date.now() > until) { cut = true; return; }
      const [book, ayah] = pairs[i]!;
      try {
        const r = await findQuotes(env, book, post.surah, ayah, fetch, env.BUCKET, mode, focus, s.lib === false ? undefined : libraryWish(post, theme));
        if (!r.cached && !r.empty) fresh++;
        for (const q of r.quotes) if (q.surah === post.surah && q.ayah >= post.from && q.ayah <= post.to) quotes.set(q.id, q);
      } catch (e) {
        // ИИ перегружен: это не «нет текста», книгу прочитаем в следующем шаге (прочитанное уже в общей базе).
        if (busy(e)) { wait = cut = true; return; }
        // One book without a text for this ayah (or an answer the AI refused) must not stop the post.
        if (e instanceof QuranError && e.message === "no_ai") noAi = true;
        failed++;
        console.error("factory quotes", book, `${post.surah}:${ayah}`, say(e));
      }
    }
  };
  await Promise.all(Array.from({ length: READERS }, worker));
  if (noAi) throw new QuranError("no_ai", 409);
  if (wait) return "busy";
  if (cut) return false;
  if (failed === pairs.length) throw new Error("книги не ответили");

  const order = (q: TafsirQuote) => q.ayah * 100 + books.indexOf(q.book);
  // Достоверные хадисы к аятам стоят в наборе первыми (Mi 2026-12-22: «привести сразу достоверный хадис, если есть»).
  const found: FactoryQuote[] = [...(s.read ? [] : await postHadiths(env, post, theme)), ...[...quotes.values()].sort((x, y) => order(x) - order(y))];
  // Шаг 1, «Набор» (Mi 2026-12-20): всё найденное и переведённое остаётся при посте, его можно прочитать целиком.
  const pool = poolOf(found);
  await env.BUCKET.put(poolKey(post.id), JSON.stringify(pool), { httpMetadata: { contentType: "application/json" } });
  let chars = 0;
  const cands = factoryCandidates(byCycleTags(found, s.tags.filter((t) => (QUOTE_MODES[mode].tags as readonly string[]).includes(t)))).slice(0, MAX_CANDIDATES)
    .filter((c) => (chars += c.quote.ru.length) <= MAX_CANDIDATE_CHARS);
  const ayahs = await postAyahs(env, post);
  const poster = { ar: ayahs[0]?.ar ?? "", tr: ayahs[0]?.tr ?? "" };
  const maxChars = postChars(s, post, ayahs);
  if (!cands.length && s.read) return plainRead(env, post, ayahs);
  if (!cands.length) {
    await updatePost(env, post.id, { state: "failed", content: { ...post.content, poster }, error: found.length && s.tags.length ? "По темам треда к этим аятам ничего не нашлось (весь набор книг виден во вкладке «Набор»). Пропустите пост или добавьте темы в настройках треда." : "В выбранных книгах к этим аятам ничего не нашлось. Поменяйте книги или «Что искать» в настройках треда." });
    return true;
  }
  const wish = post.content.wish?.trim();
  // Шаг 2, «Блокнот»: из набора ИИ берёт лучшее по наказу цикла, с запасом (больше, чем войдёт в пост).
  const res = await ai(env).messages.create({
    model: env.CLAUDE_MODEL || "claude-opus-5-5",
    max_tokens: 8000,
    output_config: { effort: "medium" },
    system: selectionSystem({ ...s, mode, maxChars, books: cycleBooks(s) }, cycle.name, notebookChars(maxChars), theme) + (wish ? `\nFor this video the owner also asks (in Russian): ${wish.slice(0, 600)}` : ""),
    messages: [{ role: "user", content: selectionUser(ayahs.map((a) => ({ n: a.n, ar: a.ar, tr: a.tr })), post.surah, cands) }],
  });
  if (res.stop_reason === "refusal") throw new Error("ИИ отказался отвечать");
  const reply = res.content.map((c) => (c.type === "text" ? c.text : "")).join("");
  let parts = cleanSelection(reply, cands, notebookChars(maxChars));
  // «Один аят растолковать другим»: аяты, которые назвал ИИ, программа берёт из источника и кладёт в блокнот и в набор.
  if (parts.length) {
    const refs = await refParts(env, selectionRefs(reply, post), post);
    if (refs.length) { parts = withRefs(parts, refs); await env.BUCKET.put(poolKey(post.id), JSON.stringify([...poolFromParts(refs), ...pool]), { httpMetadata: { contentType: "application/json" } }); }
  }
  if (!parts.length && s.read) return plainRead(env, post, ayahs);
  if (!parts.length) {
    await updatePost(env, post.id, { state: "failed", content: { ...post.content, poster }, error: "ИИ не нашёл в книгах подходящих мест под наказ треда. Нажмите «Собрать заново» или поправьте наказ." });
    return true;
  }
  // Шаг 3, «Пост»: ИИ пишет 2–3 мысли только из блокнота.
  // Пока ИИ пишет, заранее подбираем кадры по смыслу аятов: предпросмотр в ленте потом открывается сразу (общая база).
  const [text] = await Promise.all([
    writePost(env, cycle, { ...post, content: { ...post.content, maxChars } }, parts, ayahs, wish, "high"),
    meaningMedia(env, { ayahs: ayahs.map((a) => ({ key: `${post.surah}:${a.n}`, ar: a.ar, tr: a.tr })), read: "both", speed: 1, source: "both", noPeople: true, fallback: "" }, true)
      .catch((e) => console.error("factory shots", post.id, say(e))),
  ]);
  await keepInNotebook(env, post.id, post.userId, parts).catch((e) => console.error("factory notebook", e));
  await updatePost(env, post.id, { state: "review", content: { ...post.content, text, parts, poster, maxChars, recite: Math.round(ayahs.reduce((n, a) => n + reciteSec(a.ar), 0)), pool: true, stale: false }, error: null, edited: false });
  return true;
}

export const reciteOf = async (env: Env, post: Pick<Post, "surah" | "from" | "to">) => (await postAyahs(env, post)).reduce((n, a) => n + reciteSec(a.ar), 0);
/** «Чтение по руку»: the post is the recitation alone, ready to be made (nothing to voice). */
async function plainRead(env: Env, post: Post, list?: { n: number; ar: string; tr: string }[]): Promise<boolean> {
  const ayahs = list ?? await postAyahs(env, post);
  const poster = { ar: ayahs[0]?.ar ?? "", tr: ayahs[0]?.tr ?? "" };
  await updatePost(env, post.id, { state: "review", content: { ...post.content, text: "", parts: [], poster, recite: Math.round(ayahs.reduce((n, a) => n + reciteSec(a.ar), 0)), stale: false }, error: null, edited: false });
  return true;
}

/** Hadiths a post can hold in its set, and their letters together (a hadith of al-Bukhari may run to a page). */
const HADITHS_MAX = 12, HADITH_CHARS = 12_000;
/** Hadiths the AI looks through at once, and how much of each it reads. */
const HADITH_LOOK_MAX = 60, HADITH_LOOK_CHARS = 700;
/**
 * Of the linked hadiths the ones a commentary can stand on, and up to three more of al-Bukhari and Muslim the AI knows by
 * number (Mi 2026-12-22); the AI does not answer — the first ones stay.
 */
async function bestHadiths(env: Env, post: Pick<Post, "surah" | "from" | "to">, list: FactoryQuote[], theme?: FactoryTheme): Promise<FactoryQuote[]> {
  if (!env.ANTHROPIC_API_KEY) return list;
  const look = list.slice(0, HADITH_LOOK_MAX);
  try {
    const ayahs = await postAyahs(env, post);
    const res = await ai(env).messages.create({
      model: env.CLAUDE_MODEL || "claude-opus-5-5",
      max_tokens: 4000,
      output_config: { effort: "low" },
      system: [HADITH_PICK_SYSTEM, ...themeLines(theme)].join("\n"),
      messages: [{ role: "user", content: [`Сура ${post.surah}. Аяты:`, ...ayahs.map((a) => `${a.n}: ${a.tr}`), "", "Хадисы:", ...look.map((q, i) => `[${i + 1}] ${q.ru.slice(0, HADITH_LOOK_CHARS)}`)].join("\n") }],
    });
    const pick = cleanHadithPick(res.content.map((c) => (c.type === "text" ? c.text : "")).join(""), look.length);
    if (!pick) return list;
    const have = new Set(look.map((q) => q.id));
    const more = await namedHadiths(pick.more.filter((x) => !have.has(x.id)), fetch, env.BUCKET);
    return [...more.map((h) => ({ id: h.id, src: h.id, surah: post.surah, ayah: post.from, tag: "hadith" as const, ru: h.ru, translated: false })), ...pick.take.map((i) => look[i]!)];
  } catch (e) { console.error("factory hadith pick", `${post.surah}:${post.from}`, say(e)); return list; }
}
/** The authentic hadiths to the ayahs of the post; without access to them the post is made from the books alone. */
async function postHadiths(env: Env, post: Pick<Post, "surah" | "from" | "to">, theme?: FactoryTheme): Promise<FactoryQuote[]> {
  const ayahs = Array.from({ length: post.to - post.from + 1 }, (_, i) => post.from + i);
  const byAyah = new Map<number, FactoryQuote[]>();
  let next = 0, off = false;
  const worker = async () => {
    for (let i = next++; i < ayahs.length && !off; i = next++) {
      const a = ayahs[i]!;
      try { byAyah.set(a, (await sahihHadiths(env, post.surah, a, fetch, env.BUCKET)).map((h) => ({ id: h.id, src: h.id, surah: post.surah, ayah: a, tag: "hadith" as const, ru: h.ru, translated: false }))); }
      // Нет ключа или права: другие аяты спрашивать незачем. Сбой одного запроса остальным не мешает.
      catch (e) { if (e instanceof QuranError && /^qf_/.test(e.message)) off = true; console.error("factory hadith", `${post.surah}:${a}`, say(e)); }
    }
  };
  await Promise.all(Array.from({ length: 3 }, worker));
  // Один хадис бывает у нескольких аятов: остаётся у первого.
  const seen = new Set<string>();
  let chars = 0;
  const all = ayahs.flatMap((a) => byAyah.get(a) ?? []).filter((q) => !seen.has(q.id) && seen.add(q.id));
  return (await bestHadiths(env, post, all, theme)).filter((q) => (chars += q.ru.length) <= HADITH_CHARS).slice(0, HADITHS_MAX);
}
/** An ayah longer than this explains nothing in a short reel. */
const REF_CHARS = 500;
/** Other ayahs that explain the post's ones, word for word from the source. */
async function refParts(env: Env, keys: readonly string[], post: Pick<Post, "surah" | "from">): Promise<FactoryPart[]> {
  const got = await Promise.all(keys.map(async (key): Promise<FactoryPart[]> => {
    const [surah, ayah] = key.split(":").map(Number) as [number, number];
    const [a] = await postAyahs(env, { surah, from: ayah, to: ayah }).catch((e) => { console.error("factory ref", key, say(e)); return []; });
    const id = ayahId(key);
    return a?.tr && a.tr.length <= REF_CHARS ? [{ src: id, pid: id, k: `${post.surah}:${post.from}`, text: a.tr, ar: a.ar, tag: "quran" }] : [];
  }));
  return got.flat();
}

const ai = (env: Env) => new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
/** The ayahs of the post: number, Arabic text and the translation of Kuliev. */
export async function postAyahs(env: Env, post: Pick<Post, "surah" | "from" | "to">): Promise<{ n: number; ar: string; tr: string }[]> {
  const list = await fetchAyahs([{ surah: post.surah, from: post.from, to: post.to }], "ru.kuliev", false, fetch, env.BUCKET);
  return list.map((a) => ({ n: Number(a.key.split(":")[1]), ar: a.ar, tr: a.tr ?? "" }));
}
/** «Создать текст»: the post from the notebook (the AI writes, only from these pieces). */
export async function writePost(env: Env, cycle: Cycle, post: Pick<Post, "surah" | "from" | "to" | "content">, parts: readonly FactoryPart[], ayahs?: { n: number; ar: string; tr: string }[], wish?: string, effort: "medium" | "high" = "medium"): Promise<string> {
  if (!env.ANTHROPIC_API_KEY) throw new QuranError("no_ai", 409);
  const s = { ...cycle.settings, maxChars: post.content.maxChars ?? cycle.settings.maxChars, auto: isAutoSize(cycle.settings, post.content.size) };
  const res = await ai(env).messages.create({
    model: env.CLAUDE_MODEL || "claude-opus-5-5",
    max_tokens: 16000,
    // В очереди ИИ думает дольше (от этого текста зависит весь ролик); когда человек ждёт у экрана — быстрее.
    output_config: { effort },
    system: writeSystem(s, cycle.name, post.content.theme) + (wish ? `\nFor this video the owner also asks (in Russian): ${wish.slice(0, 600)}` : ""),
    messages: [{ role: "user", content: writeUser(ayahs ?? await postAyahs(env, post), post.surah, parts) }],
  });
  if (res.stop_reason === "refusal") throw new QuranError("refused", 400);
  const text = fitPost(writerText(res.content.map((c) => (c.type === "text" ? c.text : "")).join("")), s.maxChars);
  if (!text) throw new Error("ИИ вернул пустой текст");
  return text;
}

/**
 * The pieces of the post go into the owner's notebook of «Цитаты из тафсиров»: the page of sources («Паспорт ролика»)
 * is made from the notebook entries found in the reel's text, and the owner sees them by their ayahs.
 */
export async function keepInNotebook(env: Env, postId: string, userId: number, parts: readonly FactoryPart[]): Promise<void> {
  const key = notebookKey(userId);
  const raw = await env.BUCKET.get(key).then((o) => o?.json()).catch(() => null);
  const nb = NotebookSchema.safeParse(raw ?? { items: [] });
  const old = (nb.success ? nb.data.items : []).filter((x) => !x.id.startsWith(`fz-${postId}-`));
  const now = Date.now();
  // Хадис и другой аят — не цитата тафсира: они остаются в посте и на странице источников ролика, а сюда не идут.
  const add: NotebookItem[] = parts.filter((p) => !p.src).map((p, i) => ({
    id: `fz-${postId}-${i + 1}`, k: p.k, kind: p.note ? "note" as const : "quote" as const, text: p.text, ...(p.book ? { book: p.book } : {}), ...(p.tag ? { tag: p.tag } : {}),
    ...(p.translated ? { translated: true } : {}), ...(p.ar ? { ar: p.ar.slice(0, 8000) } : {}), at: now + i,
  }));
  if (old.length + add.length > NOTEBOOK_MAX_ITEMS) return;
  await env.BUCKET.put(key, JSON.stringify({ items: [...old, ...add] }), { httpMetadata: { contentType: "application/json" } });
}

/** Claude drafts the cycle's own instruction from its name and description (Mi: «либо чтобы ты написал его»). */
export async function draftPrompt(env: Env, name: string, about: string, modeTitle: string, levelTitle: string): Promise<string> {
  if (!env.ANTHROPIC_API_KEY) throw new QuranError("no_ai", 409);
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const res = await client.messages.create({
    model: env.CLAUDE_MODEL || "claude-opus-5-5",
    max_tokens: 2000,
    output_config: { effort: "low" },
    system: [
      "You write a short instruction in Russian for an AI editor. The editor makes a series of short Islamic videos: the reciter reads several ayahs, then a narrator reads a commentary made of exact passages from the books of tafsir.",
      "The editor only chooses which passages go into each video. Your instruction tells it what to look for and what to leave out in this series, so every video of the series is made the same way.",
      "Write 5 to 8 plain sentences in Russian, addressed to the editor («Выбирай…», «Не бери…»). Be concrete about: what kind of places to choose, what matters most, what to leave out, the tone, and how the pieces should follow one another.",
      "Do not invent rules of religion, do not name books or scholars, do not mention length limits or formats (the program sets them). Return only the instruction, no heading and no quotes.",
      `Books the series reads: ${Object.values(QUOTE_BOOKS).slice(0, 6).map((b) => b.title).join(", ")} and others.`,
    ].join("\n"),
    messages: [{ role: "user", content: `Название серии: ${name.slice(0, 80)}\nОписание от владельца: ${about.slice(0, 600) || "нет"}\nЧто ищем в книгах: ${modeTitle}\nЗритель: ${levelTitle}` }],
  });
  if (res.stop_reason === "refusal") throw new QuranError("refused", 400);
  return res.content.map((c) => (c.type === "text" ? c.text : "")).join("").trim().slice(0, 4000);
}

/**
 * «Длина ролика» (Mi 2026-12-20: «сделал Reels на 1 минуту… давай дополним, сделаем по 2 минуты»): the reel of `min`
 * minutes. When it grows, the AI adds to the notebook from the set what it lacks (not repeating what is there), then
 * writes the post again for the new length; when it shrinks, the post is only written shorter.
 */
export async function resizePost(env: Env, cycle: Cycle, post: Post, size: { min: number } | { talk: number }): Promise<{ parts: FactoryPart[]; text: string; maxChars: number; recite: number }> {
  if (!env.ANTHROPIC_API_KEY) throw new QuranError("no_ai", 409);
  const s = cycle.settings, theme = post.content.theme;
  const ayahs = await postAyahs(env, post);
  const recite = Math.round(ayahs.reduce((n, a) => n + reciteSec(a.ar), 0));
  // «Разовый ролик» меряет длину разъяснения (сек речи диктора), цикл — длину всего ролика вместе с чтецом.
  const length = "talk" in size ? size.talk : size.min;
  const maxChars = length === SIZE_AUTO ? autoChars(s, recite) : "talk" in size ? talkChars(size.talk) : reelChars(size.min, recite);
  let parts = [...(post.content.parts ?? [])];
  const have = parts.reduce((n, p) => n + partPiece(p).length + 2, 0);
  const room = notebookChars(maxChars) - have;
  if (room > 300) {
    const used = new Set(parts.map((p) => p.pid).filter(Boolean));
    const mode = cycleMode(s);
    const tags = s.tags.filter((t) => (QUOTE_MODES[mode].tags as readonly string[]).includes(t));
    const quotes: FactoryQuote[] = (await loadPool(env, post)).filter((x) => !used.has(x.id)).map((x) => ({
      id: x.id, ...(x.src ? { src: x.src } : { book: x.book! }), surah: Number(x.k.split(":")[0]), ayah: Number(x.k.split(":")[1]), tag: (x.tag ?? "meaning") as TafsirQuote["tag"], ru: x.ru, translated: Boolean(x.translated), ...(x.ar ? { ar: x.ar } : {}),
    }));
    let chars = 0;
    const cands = factoryCandidates(byCycleTags(quotes, tags)).slice(0, MAX_CANDIDATES).filter((c) => (chars += c.quote.ru.length) <= MAX_CANDIDATE_CHARS);
    if (cands.length) {
      const res = await ai(env).messages.create({
        model: env.CLAUDE_MODEL || "claude-opus-5-5",
        max_tokens: 8000,
        output_config: { effort: "medium" },
        system: selectionSystem({ ...s, mode, maxChars, books: cycleBooks(s) }, cycle.name, room, theme)
          + "\nThe notebook already holds the pieces below. Add only what deepens or completes them for a longer reel; never repeat their thoughts.\n"
          + parts.map((p, i) => `(${i + 1}) ${partPiece(p).slice(0, 400)}`).join("\n"),
        messages: [{ role: "user", content: selectionUser(ayahs, post.surah, cands) }],
      });
      if (res.stop_reason !== "refusal") {
        const reply = res.content.map((c) => (c.type === "text" ? c.text : "")).join("");
        const refs = selectionRefs(reply, post).filter((k) => !used.has(ayahId(k)));
        parts = withRefs(parts, [...cleanSelection(reply, cands, room), ...await refParts(env, refs, post)]).slice(0, NOTEBOOK_PARTS_MAX);
      }
    }
  }
  const text = await writePost(env, cycle, { ...post, content: { ...post.content, maxChars, size: length } }, parts, ayahs, post.content.wish);
  return { parts, text, maxChars, recite };
}

/**
 * «Найти в тафсирах» (Mi 2026-12-20: «найди тафсир, что значит алиф лям мим… выдала 10… выбрал, добавил»): the books of
 * the cycle are read for the owner's question at the ayahs it is about, the found places join the post's «Набор», and
 * up to FIND_MAX of them come back, the books in the cycle's order (the more authoritative first). A search cut by time
 * says `more`: the next call goes on (what is read is kept in the shared base).
 */
export async function findForPost(env: Env, cycle: Cycle, post: Post, question: string): Promise<{ items: FactoryPoolItem[]; ayahs: number[]; more: boolean }> {
  if (!env.ANTHROPIC_API_KEY) throw new QuranError("no_ai", 409);
  const ayahs = await postAyahs(env, post);
  let at = ayahsByArabic(question, ayahs);
  if (!at.length && ayahs.length <= FIND_AYAHS_MAX) at = ayahs.map((a) => a.n);
  if (!at.length) {
    // Вопрос без арабского слова: ИИ коротко называет аяты, о которых он (обычно один-два).
    const res = await ai(env).messages.create({
      model: env.CLAUDE_MODEL || "claude-opus-5-5",
      max_tokens: 200,
      output_config: { effort: "low" },
      system: `You get ayahs of surah ${post.surah} (number: Arabic — Russian translation) and a question in Russian about them. Reply only with the numbers of the 1 to ${FIND_AYAHS_MAX} ayahs the question is about, comma separated.`,
      messages: [{ role: "user", content: `${ayahs.map((a) => `${a.n}: ${a.ar} — ${a.tr}`).join("\n")}\n\nВопрос: ${question}` }],
    });
    at = cleanAyahPick(res.content.map((x) => (x.type === "text" ? x.text : "")).join(""), ayahs.map((a) => a.n));
    if (!at.length) at = ayahs.slice(0, FIND_AYAHS_MAX).map((a) => a.n);
  }
  const s = cycle.settings, mode = cycleMode(s), books = cycleBooks(s);
  const pairs: [QuoteBookId, number][] = [];
  for (const b of books) for (const a of at) pairs.push([b, a]);
  const found: TafsirQuote[] = [];
  const until = Date.now() + 75_000;
  let next = 0, cut = false;
  const worker = async () => {
    for (let i = next++; i < pairs.length; i = next++) {
      if (Date.now() > until) { cut = true; return; }
      const [book, ayah] = pairs[i]!;
      try {
        const r = await findQuotes(env, book, post.surah, ayah, fetch, env.BUCKET, mode, findFocus(question, ayah), s.lib === false ? undefined : libraryWish(post, questionTheme(question, ayah, ayah)));
        for (const q of r.quotes) if (q.surah === post.surah && q.ayah >= post.from && q.ayah <= post.to) found.push(q);
      } catch (e) { console.error("factory find", book, `${post.surah}:${ayah}`, say(e)); }
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  const order = (q: TafsirQuote) => books.indexOf(q.book) * 1000 + q.ayah;
  const items = poolOf(found.sort((x, y) => order(x) - order(y)));
  // Найденное ложится в «Набор» поста: оттуда его можно перенести в блокнот, как всё остальное.
  const pool = await loadPool(env, post);
  const have = new Set(pool.map((x) => x.id));
  await env.BUCKET.put(poolKey(post.id), JSON.stringify([...items.filter((x) => !have.has(x.id)), ...pool]), { httpMetadata: { contentType: "application/json" } });
  if (!post.content.pool) await updatePost(env, post.id, { content: { ...post.content, pool: true } });
  return { items: items.slice(0, FIND_MAX), ayahs: at, more: cut };
}
