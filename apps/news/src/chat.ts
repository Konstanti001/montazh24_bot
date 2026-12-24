/** Проверка постов в чате Mi с ботом сайта: пост показан так же, как выйдет в канале, под ним кнопки, правки словами. */
import { messageUrl, SiteError, UserError, type Button } from "./channel.ts";
import { endRun, getPost, getSetting, movePost, setSetting, startRun, type PostRow } from "./db.ts";
import type { Env } from "./env.ts";
import { AskError } from "./llm.ts";
import { escapeHtml, renderHtml } from "./post.ts";
import { publish, settle, type Deps } from "./tick.ts";
import { rewritePost } from "./write.ts";

/** Правка словами: разбирает очередь, потому что нейросеть думает дольше, чем Telegram ждёт ответа. */
export interface Edit { post: number; words: string }
/** Прошлая версия поста: для «верни как было». */
interface Prev { title: string; body: string; source: { label: string | null; url: string } | null }
/** Столько после «Изменить пост» и каждой правки слова Mi без ответа на сообщение относятся к тому же посту. */
const EDIT_WAITS = 30 * 60_000;

const html = (p: PostRow) => renderHtml({ title: p.title, body: p.body, sourceLabel: p.source_label, sourceUrl: p.source_url });
const say = (d: Deps, text: string) => d.site("message", { html: escapeHtml(text) });

function keys(p: PostRow): Button[][] {
  switch (p.status) {
    case "draft": return [[{ text: "Опубликовать", data: `post:pub:${p.id}`, style: "primary" }], [{ text: "Изменить пост", data: `post:edit:${p.id}` }, { text: "Не надо", data: `post:no:${p.id}` }]];
    case "rejected": return [[{ text: "Вернуть пост", data: `post:back:${p.id}` }]];
    case "unsure": return [[{ text: "Пост вышел", data: `post:out:${p.id}` }, { text: "Поста нет", data: `post:in:${p.id}` }]];
    case "published": return p.url ? [[{ text: "Открыть в канале", url: p.url }]] : [];
    default: return [];
  }
}

/** Кнопки под постом в чате после любого решения, и на странице тоже. Не вышло: не беда, решение уже записано. */
export async function sync(env: Env, d: Deps, id: number, withText = false): Promise<void> {
  const p = await getPost(env, id);
  if (!p?.chat_message) return;
  await d.site("edit", { message: p.chat_message, buttons: keys(p), ...(withText ? { html: html(p) } : {}) }).catch((e: Error) => console.log("sync:", e.message));
}

/** Показать пост. Замечание идёт отдельным сообщением перед ним: сам пост выглядит точно как в канале. */
async function show(env: Env, d: Deps, p: PostRow): Promise<void> {
  if (p.warning) await say(d, `Проверьте следующий пост перед публикацией:\n${p.warning}`);
  const { message } = await d.site("message", { html: html(p), buttons: keys(p) });
  await env.DB.prepare("UPDATE posts SET chat_message = ? WHERE id = ?").bind(message, p.id).run();
}

/** Все посты на проверке, которых Mi в чате ещё не видел. Каждый показываем один раз, даже если два запуска совпали. */
export async function showNew(env: Env, d: Deps): Promise<number> {
  if (!(await getSetting(env, "greeted"))) return 0;
  const { results } = await env.DB.prepare("SELECT * FROM posts WHERE status = 'draft' AND chat_message IS NULL ORDER BY id LIMIT 10").all<PostRow>();
  let shown = 0;
  for (const p of results) {
    if (!(await env.DB.prepare("UPDATE posts SET chat_message = 0 WHERE id = ? AND chat_message IS NULL").bind(p.id).run()).meta.changes) continue;
    try { await show(env, d, p); shown++; } catch (e) {
      await env.DB.prepare("UPDATE posts SET chat_message = NULL WHERE id = ? AND chat_message = 0").bind(p.id).run();
      throw e;
    }
  }
  return shown;
}

// ---------- нажатия и слова Mi (их присылает сайт) ----------

/** Нажата кнопка под постом. Возвращает короткую подсказку, она мелькнёт на экране; важное говорим сообщением. */
export async function onButton(env: Env, d: Deps, data: string, message: number): Promise<string> {
  const m = /^post:(pub|edit|no|back|out|in):(\d+)$/.exec(data), post = m && await getPost(env, Number(m[2]));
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
    if (m[1] === "edit") {
      if (post.status !== "draft") return "Этот пост уже не на проверке";
      const ask = await d.site("message", { html: `Что изменить в посте «${escapeHtml(post.title)}»? Напишите своими словами, например: «короче» или «убери последний абзац». Можно прислать и свой готовый текст.`, ask: "Что изменить" });
      await setSetting(env, `ask:${ask.message}`, String(id));
      await setSetting(env, "editing", `${id}|${d.now()}`);
    }
  } catch (e) {
    if (!(e instanceof UserError)) throw e;
    await say(d, e.message);
  }
  if (m[1] !== "edit") await sync(env, d, id);
  return done;
}

/** Mi написал боту. true: это правка поста, сайту отвечать не нужно. */
export async function onText(env: Env, d: Deps, replyTo: number, text: string): Promise<boolean> {
  let id = 0;
  if (replyTo) id = Number(await getSetting(env, `ask:${replyTo}`)) || (await env.DB.prepare("SELECT id FROM posts WHERE chat_message = ?").bind(replyTo).first<{ id: number }>())?.id || 0;
  else {
    const [post, at] = ((await getSetting(env, "editing")) ?? "").split("|").map(Number);
    if (post && d.now() - (at ?? 0) < EDIT_WAITS) id = post;
  }
  const post = id ? await getPost(env, id) : null;
  if (!post) return false;
  if (post.status !== "draft") { await say(d, post.status === "published" ? "Этот пост уже в канале. Поправить его можно прямо там." : "Этот пост уже не на проверке."); return true; }
  if (!text.trim()) { await say(d, "Пока понимаю только текст. Напишите правку словами: на телефоне её можно надиктовать кнопкой микрофона на клавиатуре."); return true; }
  await env.EDITS.send({ post: id, words: text.trim().slice(0, 4000) });
  await setSetting(env, "editing", `${id}|${d.now()}`);
  await say(d, "Меняю пост. Новая версия придёт сюда, обычно за минуту.");
  return true;
}

/** Очередь дошла до правки: нейросеть переделывает пост, новая версия приходит с теми же кнопками. */
export async function applyEdit(env: Env, d: Deps, { post: id, words }: Edit): Promise<void> {
  const old = await getPost(env, id);
  if (!old || old.status !== "draft") { await say(d, "Пост уже не на проверке, правку не применяю."); return; }
  const start = d.now(), run = await startRun(env, "edit", start);
  let usd = 0, note: string | null = null;
  try {
    if (!d.ask) throw new Error("Нет ключа нейросети");
    const item = old.item_id ? await env.DB.prepare("SELECT title, text FROM items WHERE id = ?").bind(old.item_id).first<{ title: string; text: string }>() : null;
    const before = old.prev ? JSON.parse(old.prev) as Prev : null;
    // Убранную ссылку на источник помним, чтобы Mi мог её вернуть.
    const source = old.source_url ? { label: old.source_label, url: old.source_url } : before?.source ?? null;
    const r = await rewritePost(d.ask, old, words, item ? `${item.title}\n${item.text}` : "", before, source && (old.source_url ? "есть" : "убрана"));
    usd = r.usd;
    const link = r.source ? source : null, prev: Prev = { title: old.title, body: old.body, source };
    const saved = await env.DB.prepare("UPDATE posts SET title = ?, body = ?, warning = ?, source_label = ?, source_url = ?, prev = ?, edited = 1, chat_message = NULL WHERE id = ? AND status = 'draft'")
      .bind(r.title, r.body, r.warning, link?.label ?? null, link?.url ?? null, JSON.stringify(prev), id).run();
    if (!saved.meta.changes) { await say(d, "Пока я менял пост, решение по нему уже приняли. Правку не применяю."); return; }
    if (old.chat_message) await d.site("edit", { message: old.chat_message, buttons: [] }).catch(() => {});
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
