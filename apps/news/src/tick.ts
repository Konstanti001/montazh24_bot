import type { Env } from "./env.ts";
import { addPost, bestItem, claim, countPosts, endRun, forgetItems, getPost, getSetting, listPosts, movePost, newItems, saveItems, saveScores, setItem, setSetting, startRun, usedIdeas, writtenTitles, type PostRow } from "./db.ts";
import { showNew, sync } from "./chat.ts";
import { connectChannel, messageUrl, site, SiteError, UserError, type Channel, type Site, type Who } from "./channel.ts";
import { IDEAS } from "./ideas.ts";
import { AskError, claude, type Ask } from "./llm.ts";
import { lookOf } from "./card.ts";
import { escapeHtml } from "./post.ts";
import { FRESH_DAYS, readAll, readDetails, type Fetch } from "./sources.ts";
import { FIT_SCORE, pickNews, writeIdea, writeNews, writeStory } from "./write.ts";

const HOUR = 3_600_000, DAY = 24 * HOUR;
/** 07:00 UTC = 10:00 по Москве: собрать новости. 09:00 UTC = 12:00 по Москве: автовыход, если Mi его включит. */
export const COLLECT_HOUR = 7, AUTO_HOUR = 9;
/** Не проверено столько постов: новых не пишем, чтобы не копить и не тратить деньги впустую. */
export const MAX_WAITING = 6;
/** Идей столько же, сколько новостей: сами по себе новости читателя не держат (Mi 2026-12-24). */
const NEWS_PER_WEEK = 2, IDEAS_PER_WEEK = 2;

export interface Deps { now: () => number; fetcher: Fetch; ask: Ask | null; site: Site }
export const realDeps = (env: Env): Deps => ({ now: () => Date.now(), fetcher: (u, i) => fetch(u, i), ask: env.ANTHROPIC_API_KEY ? claude(env) : null, site: site(env) });

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Прочитать ленты, отобрать, написать не больше одной новости и одной идеи. Пост попадает только на проверку. */
export async function collect(env: Env, d: Deps, kind: "collect" | "manual"): Promise<void> {
  const start = d.now(), run = await startRun(env, kind, start), notes: string[] = [];
  let usd = 0, found = 0, made = 0;
  const count = async <T extends { usd: number }>(p: Promise<T>): Promise<T> => {
    try { const r = await p; usd += r.usd; return r; } catch (e) { if (e instanceof AskError) usd += e.usd; throw e; }
  };
  try {
    const { items, errors } = await readAll(d.fetcher, start);
    notes.push(...errors);
    found = await saveItems(env, items, start);
    await forgetItems(env, start - 60 * DAY);
    if (!d.ask) { notes.push("Нет ключа нейросети"); return; }
    const fresh = start - FRESH_DAYS * DAY;
    if (await countPosts(env, { status: "draft" }) >= MAX_WAITING) { notes.push("Много непроверенных постов, новых не пишу"); return; }

    const items2 = await newItems(env, fresh);
    const { scored } = await count(pickNews(d.ask, items2, await writtenTitles(env, start - 60 * DAY)));
    await saveScores(env, scored, FIT_SCORE);

    // Просьба «найти сейчас» пишет пост и сверх недельной нормы: Mi этого и хочет.
    if (kind === "manual" || await countPosts(env, { rubric: "news", since: start - 7 * DAY }) < NEWS_PER_WEEK) {
      for (let tries = 0; tries < 3; tries++) {
        const item = await bestItem(env, fresh);
        if (!item) break;
        const w = await count(writeNews(d.ask, item, await readDetails(d.fetcher, item)));
        if ("skip" in w) { await setItem(env, item.id, "skip", w.skip); continue; }
        await setItem(env, item.id, "used");
        await addPost(env, w.draft, d.now(), { itemId: item.id });
        made++;
        break;
      }
    }
    if (kind === "collect" && await countPosts(env, { rubric: "idea", since: start - 7 * DAY }) < IDEAS_PER_WEEK) {
      const used = await usedIdeas(env), idea = IDEAS.find((i) => !used.has(i.key));
      if (idea) {
        const w = await count(writeIdea(d.ask, idea.topic));
        if ("draft" in w) { await addPost(env, w.draft, d.now(), { idea: idea.key }); made++; }
      }
    }
  } catch (e) {
    notes.push(String((e as Error).message ?? e).slice(0, 300));
  } finally {
    await endRun(env, run, { found, made, usd, note: notes.length ? notes.join("\n").slice(0, 1000) : null }, d.now());
  }
}

/** Рассказ Mi → черновик. Ошибку видит Mi на странице. */
export async function story(env: Env, d: Deps, words: string): Promise<number> {
  if (!d.ask) throw new UserError("Нейросеть пока не подключена");
  const start = d.now(), run = await startRun(env, "story", start);
  let usd = 0, note: string | null = null, made = 0;
  try {
    const w = await writeStory(d.ask, words);
    usd = w.usd;
    if (!("draft" in w) || !w.draft.title || !w.draft.body) throw new Error("пустой ответ");
    made = 1;
    return await addPost(env, w.draft, d.now());
  } catch (e) {
    if (e instanceof AskError) usd += e.usd;
    note = String((e as Error).message).slice(0, 300);
    throw new UserError("Не получилось сделать пост. Ваш текст остался в поле, попробуйте ещё раз.");
  } finally {
    await endRun(env, run, { found: 0, made, usd, note }, d.now());
  }
}

/** Каким видом Telegram принял пост в последний раз: видно в «News status», если новый вид перестал проходить. */
export const noteLook = (env: Env, where: "chat" | "channel", sent: { look?: string; why?: string }) => setSetting(env, `look_${where}`, [sent.look ?? "text", sent.why?.trim()].filter(Boolean).join(" · ").slice(0, 400));

/** Пост в канал. Нажали дважды или совпало с автовыходом: в канал уйдёт один раз. */
export async function publish(env: Env, d: Deps, id: number): Promise<PostRow> {
  // Канал мог не подключиться сразу (бот ещё не был администратором): пробуем снова и говорим причину.
  const { channel: ch, why: noChannel } = await ensureChannel(env, d.site, await d.site("who", {}));
  if (!ch) throw new UserError(noChannel || "Сначала подключите канал");
  const post = await getPost(env, id);
  if (!post) throw new UserError("Такого поста нет");
  if (!(await movePost(env, id, "draft", "publishing"))) throw new UserError(post.status === "published" ? "Этот пост уже в канале" : "Этот пост сейчас не на проверке");
  let messageId: number;
  try {
    const sent = await d.site("publish", await lookOf(env, post));
    messageId = sent.message;
    await noteLook(env, "channel", sent);
  } catch (e) {
    const why = String((e as Error)?.message ?? e);
    // Отказ: в канал ничего не вышло. Иначе связь оборвалась, и пост мог выйти: второй раз сам не шлём.
    if (e instanceof SiteError && e.refused) {
      await movePost(env, id, "publishing", "draft");
      throw new UserError(/not enough rights|kicked|not found|not a member|administrator/i.test(why) ? "Бот больше не может писать в канал. Проверьте, что он администратор с правом публиковать." : `Telegram не принял пост: ${why.slice(0, 160)}`);
    }
    await movePost(env, id, "publishing", "unsure");
    throw new UserError("Telegram не ответил. Посмотрите в канале, вышел ли пост: сам второй раз не отправлю.");
  }
  await env.DB.prepare("UPDATE posts SET status = 'published', message_id = ?, url = ?, published_at = ? WHERE id = ?").bind(messageId, messageUrl(ch, messageId), d.now(), id).run();
  return (await getPost(env, id))!;
}

/** Telegram не ответил, и Mi посмотрел в канале сам: пост там (`out`) или его нет, тогда он снова на проверке. */
export async function settle(env: Env, id: number, out: boolean, now: number): Promise<void> {
  const r = await env.DB.prepare("UPDATE posts SET status = ?, published_at = ? WHERE id = ? AND status IN ('unsure', 'publishing')").bind(out ? "published" : "draft", out ? now : null, id).run();
  if (!r.meta.changes) throw new UserError("Этот пост уже разобран");
}

/**
 * Автовыход: выключен, пока Mi не включит. Не больше поста в день, без замечаний, и у Mi было три часа посмотреть.
 * Мнение, которого Mi не подтверждал, само не выходит: пост идёт без него.
 */
export async function autoPublish(env: Env, d: Deps): Promise<number | null> {
  if ((await getSetting(env, "auto")) !== "1" || !(await d.site("who", {})).channel) return null;
  const now = d.now();
  const last = (await listPosts(env, ["published"], 1))[0];
  if (last?.published_at && now - last.published_at < 20 * HOUR) return null;
  const next = await env.DB.prepare("SELECT id FROM posts WHERE status = 'draft' AND warning IS NULL AND rubric <> 'story' AND created_at BETWEEN ? AND ? ORDER BY created_at LIMIT 1")
    .bind(now - FRESH_DAYS * DAY, now - 3 * HOUR).first<{ id: number }>();
  if (!next || !(await claim(env, "auto_day", day(now)))) return null;
  await env.DB.prepare("UPDATE posts SET opinion = NULL WHERE id = ? AND edited = 0 AND status = 'draft'").bind(next.id).run();
  try { await publish(env, d, next.id); } finally { await sync(env, d, next.id); }
  return next.id;
}

/** Канал из настроек выпуска (`CHANNEL`) подключаем сами, как только бот стал в нём администратором. */
export async function ensureChannel(env: Env, s: Site, who: Who): Promise<{ channel: Channel | null; why: string }> {
  if (who.channel || !who.owner || !env.CHANNEL) return { channel: who.channel, why: "" };
  try { return { channel: await connectChannel(s, env.CHANNEL), why: "" }; } catch (e) { return { channel: null, why: (e as Error).message }; }
}

/** Один раз, когда у бота появился владелец: кнопка меню «Посты» в его чате и письмо, как проверять посты. */
export async function greet(env: Env, d: Deps): Promise<boolean> {
  if (await getSetting(env, "greeted")) return false;
  const who = await d.site("who", {});
  if (!who.owner) return false;
  const { channel, why } = await ensureChannel(env, d.site, who);
  await d.site("menu", { button: { text: "Посты", url: `${env.PUBLIC_URL}/` } });
  await d.site("message", {
    html: `${channel ? `Канал «${escapeHtml(channel.title)}» подключён.` : `Канал пока не подключён. ${escapeHtml(why)}`.trim()}\n\nПосты на проверку буду присылать сюда. Каждый выглядит так же, как в канале. «Опубликовать» сразу отправит его в канал. «Изменить текст» и «Экспертное мнение» спросят, что поправить. Мнение предлагает нейросеть, решаете вы. Без вашей кнопки в канал ничего не уйдёт.`,
  });
  await setSetting(env, "greeted", String(who.owner));
  return true;
}

/** Канал не подключился с первым письмом: пробуем снова и пишем Mi, когда получилось. Причину видно в «News status». */
async function retryChannel(env: Env, d: Deps): Promise<boolean> {
  if (!env.CHANNEL || !(await getSetting(env, "greeted"))) return false;
  const who = await d.site("who", {});
  if (who.channel) return false;
  const { channel, why } = await ensureChannel(env, d.site, who);
  await setSetting(env, "channel_why", why);
  if (channel) await d.site("message", { html: `Канал «${escapeHtml(channel.title)}» подключён. Кнопка «Опубликовать» под постами работает.` });
  return !!channel;
}

/** Каждые 10 минут. Деньги на нейросеть не тратим, пока у бота нет владельца: проверять посты было бы некому. */
export async function tick(env: Env, d: Deps): Promise<string[]> {
  const did: string[] = [], now = d.now(), hour = new Date(now).getUTCHours();
  if (await greet(env, d).catch((e: Error) => { console.log("greet:", e.message); return false; })) did.push("greet");
  if (await retryChannel(env, d).catch((e: Error) => { console.log("channel:", e.message); return false; })) did.push("channel");
  if (d.ask && await getSetting(env, "greeted")) {
    if ((await getSetting(env, "want")) === "1") {
      await setSetting(env, "want", "0");
      await collect(env, d, "manual");
      did.push("manual");
    } else if (hour >= COLLECT_HOUR && await claim(env, "collect_day", day(now))) {
      await collect(env, d, "collect");
      did.push("collect");
    }
  }
  if (await showNew(env, d).catch((e: Error) => { console.log("show:", e.message); return 0; })) did.push("show");
  if (hour >= AUTO_HOUR && hour < 18) {
    const id = await autoPublish(env, d).catch((e: Error) => { console.log("auto:", e.message); return null; });
    if (id) did.push("auto");
  }
  return did;
}
