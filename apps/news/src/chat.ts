/** Проверка постов в чате Mi с ботом сайта: пост показан так же, как выйдет в канале, под ним кнопки, правки словами. */
import { messageUrl, SiteError, UserError, type Button } from "./channel.ts";
import { claim, endRun, getPost, getSetting, movePost, setSetting, startRun, type PostRow } from "./db.ts";
import type { Env } from "./env.ts";
import { AskError } from "./llm.ts";
import { lookOf } from "./card.ts";
import { escapeHtml } from "./post.ts";
import { noteLook, publish, settle, type Deps } from "./tick.ts";
import { rewriteOpinion, rewriteText } from "./write.ts";

/** Что меняет правка: текст поста или мнение. Вторая часть остаётся слово в слово (Mi 2026-12-24: «кнопки сделай 2»). */
type Part = "text" | "view";
/** Правка словами: разбирает очередь, потому что нейросеть думает дольше, чем Telegram ждёт ответа. */
export interface Edit { post: number; words: string; part: Part }
/** Прошлая версия каждой части поста: для «верни как было». */
interface Prev { title: string; body: string; cover: string | null; tags: string | null; source: { label: string | null; url: string } | null; opinion?: string | null }
/** Столько после кнопки и каждой правки слова Mi без ответа на сообщение относятся к тому же посту. */
const EDIT_WAITS = 30 * 60_000;

const say = (d: Deps, text: string) => d.site("message", { html: escapeHtml(text) });

function keys(p: PostRow): Button[][] {
  switch (p.status) {
    case "draft": return [
      [{ text: "Опубликовать", data: `post:pub:${p.id}`, style: "primary" }],
      [{ text: "Изменить текст", data: `post:text:${p.id}` }, { text: "Экспертное мнение", data: `post:view:${p.id}` }],
      [{ text: "Не надо", data: `post:no:${p.id}` }],
    ];
    case "rejected": return [[{ text: "Вернуть пост", data: `post:back:${p.id}` }]];
    case "unsure": return [[{ text: "Пост вышел", data: `post:out:${p.id}` }, { text: "Поста нет", data: `post:in:${p.id}` }]];
    case "published": return p.url ? [[{ text: "Открыть в канале", url: p.url }]] : [];
    default: return [];
  }
}

const setKeys = (d: Deps, message: number, buttons: Button[][]) => d.site("edit", { message, buttons }).catch((e: Error) => console.log("keys:", e.message));
/** Кнопки под постом в чате после любого решения, и на странице тоже. Не вышло: не беда, решение уже записано. */
export async function sync(env: Env, d: Deps, id: number): Promise<void> {
  const p = await getPost(env, id);
  if (p && (p.chat_message ?? 0) > 0) await setKeys(d, p.chat_message!, keys(p));
}

/** Показать пост. Замечание идёт отдельным сообщением перед ним: сам пост выглядит точно как в канале. */
async function show(env: Env, d: Deps, p: PostRow): Promise<void> {
  if (p.warning) await say(d, `Проверьте следующий пост перед публикацией:\n${p.warning}`);
  const sent = await d.site("message", { ...(await lookOf(env, p)), buttons: keys(p) });
  await env.DB.prepare("UPDATE posts SET chat_message = ? WHERE id = ?").bind(sent.message, p.id).run();
  await noteLook(env, "chat", sent);
  if ((p.chat_message ?? 0) < 0) await setKeys(d, -p.chat_message!, []);
}

/**
 * Все посты на проверке, которых Mi в чате ещё не видел (`chat_message` пуст) или видел прежнюю версию (номер старого
 * сообщения с минусом: под ним кнопки убираем). Каждый показываем один раз, даже если два запуска совпали.
 */
export async function showNew(env: Env, d: Deps): Promise<number> {
  if (!(await getSetting(env, "greeted"))) return 0;
  const { results } = await env.DB.prepare("SELECT * FROM posts WHERE status = 'draft' AND (chat_message IS NULL OR chat_message < 0) ORDER BY id LIMIT 10").all<PostRow>();
  if (results.length) await sendNotice(env, d);
  let shown = 0;
  for (const p of results) {
    if (!(await env.DB.prepare("UPDATE posts SET chat_message = 0 WHERE id = ? AND chat_message IS ?").bind(p.id, p.chat_message).run()).meta.changes) continue;
    try { await show(env, d, p); shown++; } catch (e) {
      await env.DB.prepare("UPDATE posts SET chat_message = ? WHERE id = ? AND chat_message = 0").bind(p.chat_message, p.id).run();
      throw e;
    }
  }
  return shown;
}

/** Письмо Mi перед следующими постами, один раз: что в них поменялось. Текст кладёт миграция в настройку `notice`. */
async function sendNotice(env: Env, d: Deps): Promise<void> {
  const text = await getSetting(env, "notice");
  if (!text || !(await claim(env, "notice", ""))) return;
  await say(d, text).catch(async (e) => { await setSetting(env, "notice", text); throw e; });
}

// ---------- нажатия и слова Mi (их присылает сайт) ----------

/** Нажата кнопка под постом. Возвращает короткую подсказку, она мелькнёт на экране; важное говорим сообщением. */
export async function onButton(env: Env, d: Deps, data: string, message: number): Promise<string> {
  const m = /^post:(pub|text|view|edit|no|back|out|in):(\d+)$/.exec(data), post = m && await getPost(env, Number(m[2]));
  if (!m || !post) return "Такого поста уже нет";
  // Под прежней версией кнопки убраны, но Telegram мог не успеть: старый текст Mi видит, а вышел бы новый.
  if (post.chat_message !== message) return "Это прежняя версия, новая ниже";
  const id = post.id;
  let done = "";
  try {
    if (m[1] === "pub") { await publish(env, d, id); done = "Пост в канале"; }
    if (m[1] === "no") done = await movePost(env, id, "draft", "rejected") ? "Пост убран" : "Этот пост уже не на проверке";
    if (m[1] === "back") done = await movePost(env, id, "rejected", "draft") ? "Пост снова на проверке" : "Этот пост уже не вернуть";
    if (m[1] === "out" || m[1] === "in") await settle(env, id, m[1] === "out", d.now());
    if (m[1] === "text" || m[1] === "view") {
      if (post.status !== "draft") return "Этот пост уже не на проверке";
      const name = `«${escapeHtml(post.title)}»`;
      const ask = await d.site("message", m[1] === "text"
        ? { html: `Что изменить в тексте поста ${name}? Напишите своими словами, например: «короче» или «убери последний абзац». Можно прислать и свой готовый текст.`, ask: "Что изменить в тексте" }
        : { html: `Какое мнение поставить в пост ${name}? Напишите своё, как думаете. Или попросите: «другое мнение», «короче», «убери мнение».`, ask: "Ваше мнение" });
      await setSetting(env, `ask:${ask.message}`, `${id}|${m[1]}`);
      await setSetting(env, "editing", `${id}|${d.now()}|${m[1]}`);
      return "";
    }
  } catch (e) {
    if (!(e instanceof UserError)) throw e;
    await say(d, e.message);
  }
  await sync(env, d, id);
  return done;
}

/** Mi написал боту. true: это правка поста, сайту отвечать не нужно. */
export async function onText(env: Env, d: Deps, replyTo: number, text: string): Promise<boolean> {
  let id = 0, part: Part = "text";
  const as = (raw?: string): Part => (raw === "view" ? "view" : "text");
  if (replyTo) {
    const [post, asked] = ((await getSetting(env, `ask:${replyTo}`)) ?? "").split("|");
    if (post) { id = Number(post); part = as(asked); } else {
      // Ответ на сам пост, без кнопки: о чём речь, видно по словам.
      id = (await env.DB.prepare("SELECT id FROM posts WHERE chat_message = ?").bind(replyTo).first<{ id: number }>())?.id ?? 0;
      part = /мнени/i.test(text) ? "view" : "text";
    }
  } else {
    const [post, at, asked] = ((await getSetting(env, "editing")) ?? "").split("|");
    if (post && d.now() - Number(at) < EDIT_WAITS) { id = Number(post); part = as(asked); }
  }
  const post = id ? await getPost(env, id) : null;
  if (!post) return false;
  if (post.status !== "draft") { await say(d, post.status === "published" ? "Этот пост уже в канале. Поправить его можно прямо там." : "Этот пост уже не на проверке."); return true; }
  if (!text.trim()) { await say(d, "Пока понимаю только текст. Напишите правку словами: на телефоне её можно надиктовать кнопкой микрофона на клавиатуре."); return true; }
  await env.EDITS.send({ post: id, words: text.trim().slice(0, 4000), part });
  await setSetting(env, "editing", `${id}|${d.now()}|${part}`);
  await say(d, `Меняю ${part === "view" ? "мнение" : "текст"}. Новая версия поста придёт сюда, обычно за минуту.`);
  return true;
}

/** Очередь дошла до правки: нейросеть переделывает пост, новая версия приходит с теми же кнопками. */
export async function applyEdit(env: Env, d: Deps, { post: id, words, part }: Edit): Promise<void> {
  const old = await getPost(env, id);
  if (!old || old.status !== "draft") { await say(d, "Пост уже не на проверке, правку не применяю."); return; }
  const start = d.now(), run = await startRun(env, "edit", start);
  let usd = 0, note: string | null = null;
  try {
    if (!d.ask) throw new Error("Нет ключа нейросети");
    const item = old.item_id ? await env.DB.prepare("SELECT title, text FROM items WHERE id = ?").bind(old.item_id).first<{ title: string; text: string }>() : null;
    const before = old.prev ? JSON.parse(old.prev) as Prev : null, basis = item ? `${item.title}\n${item.text}` : "";
    // Убранную ссылку на источник помним, чтобы Mi мог её вернуть.
    const source = old.source_url ? { label: old.source_label, url: old.source_url } : before?.source ?? null;
    const now = { title: old.title, body: old.body, cover: old.cover, tags: old.tags, source };
    let r: { note: string; usd: number }, saved: D1Result;
    // Номер прежнего сообщения с минусом: showNew пришлёт новую версию и уберёт кнопки под старой.
    const save = (set: string, ...values: (string | null)[]) => env.DB.prepare(`UPDATE posts SET ${set}, warning = ?, prev = ?, edited = 1, chat_message = -ABS(chat_message) WHERE id = ? AND status = 'draft'`).bind(...values, id).run();
    if (part === "view") {
      const v = r = await rewriteOpinion(d.ask, old, words, basis, before?.opinion ?? null);
      saved = await save("opinion = ?", v.opinion, v.warning, JSON.stringify({ ...(before ?? now), opinion: old.opinion } satisfies Prev));
    } else {
      const t = r = await rewriteText(d.ask, old, words, basis, before, source && (old.source_url ? "есть" : "убрана"));
      const link = t.source ? source : null;
      saved = await save("title = ?, body = ?, cover = ?, tags = ?, source_label = ?, source_url = ?", t.title, t.body, t.cover, t.tags, link?.label ?? null, link?.url ?? null, t.warning, JSON.stringify({ ...before, ...now } satisfies Prev));
    }
    usd = r.usd;
    if (!saved.meta.changes) { await say(d, "Пока я менял пост, решение по нему уже приняли. Правку не применяю."); return; }
    if (r.note) await say(d, r.note);
    await showNew(env, d);
  } catch (e) {
    if (e instanceof AskError) usd += e.usd;
    note = String((e as Error).message ?? e).slice(0, 300);
    // Пост сохранён, а показать не вышло: его покажет ближайший запуск по часам.
    if (!(e instanceof SiteError)) await say(d, "Не получилось изменить пост, он остался прежним. Попробуйте написать правку ещё раз.").catch(() => {});
  } finally {
    await endRun(env, run, { found: 0, made: 0, usd, note }, d.now());
  }
}
