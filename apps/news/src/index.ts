import { Hono, type Context } from "hono";
import { connectChannel, site, SiteError, UserError, type Who } from "./channel.ts";
import { applyEdit, onButton, onText, showNew, sync, type Edit } from "./chat.ts";
import { getPost, getSetting, lastRun, listPosts, movePost, setSetting, spentSince, type PostRow } from "./db.ts";
import type { Env } from "./env.ts";
import { cardKey, cardSvg, lookOf, postSvg } from "./card.ts";
import { BODY_MAX, cleanOpinion, OPINION_MAX, RUBRICS, TITLE_MAX } from "./post.ts";
import { ensureChannel, publish, realDeps, settle, story, tick } from "./tick.ts";

type App = { Bindings: Env; Variables: { who: Who } };
const app = new Hono<App>();

/** Страница открыта только владельцу бота сайта: подпись Telegram проверяет сайт, там же записано, кто владелец. */
app.use("/api/*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  const who = await site(c.env)("who", { initData: c.req.header("X-Init-Data") ?? "" });
  if (!who.person) return c.json({ error: "Откройте страницу заново из бота" }, 401);
  if (who.person !== who.owner) return c.json({ error: "Эта страница только для владельца канала" }, 403);
  c.set("who", who);
  await next();
});
app.onError((e, c) => {
  if (e instanceof UserError) return c.json({ error: e.message }, 400);
  console.log("error:", e.message);
  if (e instanceof SiteError) return c.json({ error: "Бот не отвечает. Попробуйте через минуту." }, 503);
  return c.json({ error: "Что-то сломалось. Попробуйте ещё раз." }, 500);
});

/**
 * Картинка к посту. Адрес открыт (её забирает Telegram), но подобрать его нельзя: в нём отпечаток вида и заголовка.
 * `sample` это проба для выпуска: рисуется ли картинка вообще.
 */
app.get("/card/:file", async (c) => {
  const m = /^(\d+)-([0-9a-f]{16})\.png$/.exec(c.req.param("file")), p = m && await getPost(c.env, Number(m[1]));
  const svg = p && await cardKey(p) === m![2] ? postSvg(p) : c.req.param("file") === "sample.png" ? cardSvg("news", "Проверка картинки") : null;
  if (!svg) return c.text("Нет такой картинки", 404);
  const [{ renderPng }, { FILES }] = await Promise.all([import("./render.ts"), import("./files.ts")]);
  return new Response(await renderPng(svg, FILES), { headers: { "content-type": "image/png", "cache-control": "public, max-age=31536000, immutable" } });
});

const card = async (env: Env, p: PostRow) => ({
  id: p.id, rubric: RUBRICS[p.rubric], title: p.title, body: p.body, opinion: p.opinion ?? "", status: p.status, warning: p.warning, sourceLabel: p.source_label, sourceUrl: p.source_url, url: p.url,
  at: p.published_at ?? p.created_at,
  html: (await lookOf(env, p)).rich,
});

async function state(env: Env, who: Who) {
  const now = new Date();
  const [{ channel }, auto, want, drafts, done, run, usd] = await Promise.all([
    ensureChannel(env, site(env), who), getSetting(env, "auto"), getSetting(env, "want"), listPosts(env, ["draft", "publishing", "unsure"], 30), listPosts(env, ["published"], 15), lastRun(env),
    spentSince(env, Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
  ]);
  return { channel, auto: auto === "1", searching: want === "1" || !!(run && !run.ended_at && Date.now() - run.started_at < 900_000), drafts: await Promise.all(drafts.map((p) => card(env, p))), done: done.map((p) => ({ title: p.title, url: p.url, at: p.published_at ?? p.created_at })), run, usd };
}

app.get("/api/state", async (c) => c.json(await state(c.env, c.get("who"))));

const json = async (c: Context<App>) => (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v.replace(/\r/g, "").trim() : "");
const id = (c: Context) => { const n = Number(c.req.param("id")); if (!Number.isInteger(n) || n < 1) throw new UserError("Такого поста нет"); return n; };

app.post("/api/posts/:id/save", async (c) => {
  const b = await json(c), title = str(b.title), body = str(b.body), opinion = cleanOpinion(str(b.opinion)), n = id(c);
  if (!title || !body) throw new UserError("Заголовок и текст не должны быть пустыми");
  if (title.length > TITLE_MAX) throw new UserError(`Заголовок длиннее ${TITLE_MAX} знаков`);
  if (body.length > BODY_MAX) throw new UserError(`Текст длиннее ${BODY_MAX} знаков`);
  if (opinion.length > OPINION_MAX) throw new UserError(`Мнение длиннее ${OPINION_MAX} знаков`);
  // Mi прочитал и поправил сам: замечание редактора снято. Заголовок другой: на картинке теперь он. В чат придёт новая версия.
  const r = await c.env.DB.prepare("UPDATE posts SET cover = CASE WHEN title = ?1 THEN cover END, title = ?1, body = ?2, opinion = ?3, edited = 1, warning = NULL, chat_message = -ABS(chat_message) WHERE id = ?4 AND status = 'draft'").bind(title, body, opinion || null, n).run();
  if (!r.meta.changes) throw new UserError("Этот пост уже не на проверке");
  await showNew(c.env, realDeps(c.env)).catch((e: Error) => console.log("show:", e.message));
  return c.json(await card(c.env, (await getPost(c.env, n))!));
});
app.post("/api/posts/:id/publish", async (c) => {
  const n = id(c), d = realDeps(c.env);
  try { await publish(c.env, d, n); return c.json({ ok: true }); } finally { await sync(c.env, d, n); }
});
app.post("/api/posts/:id/reject", async (c) => {
  const n = id(c);
  if (!(await movePost(c.env, n, "draft", "rejected"))) throw new UserError("Этот пост уже не на проверке");
  await sync(c.env, realDeps(c.env), n);
  return c.json({ ok: true });
});
app.post("/api/posts/:id/restore", async (c) => {
  const n = id(c);
  if (!(await movePost(c.env, n, "rejected", "draft"))) throw new UserError("Этот пост уже не вернуть");
  await sync(c.env, realDeps(c.env), n);
  return c.json({ ok: true });
});
app.post("/api/posts/:id/settle", async (c) => {
  const n = id(c);
  await settle(c.env, n, (await json(c)).out === true, Date.now());
  await sync(c.env, realDeps(c.env), n);
  return c.json({ ok: true });
});
app.post("/api/channel", async (c) => c.json(await connectChannel(site(c.env), str((await json(c)).ref))));
app.post("/api/auto", async (c) => {
  const on = (await json(c)).on === true;
  if (on && !c.get("who").channel) throw new UserError("Сначала подключите канал");
  await setSetting(c.env, "auto", on ? "1" : "0");
  return c.json({ auto: on });
});
app.post("/api/collect", async (c) => { await setSetting(c.env, "want", "1"); return c.json({ ok: true }); });
app.post("/api/story", async (c) => {
  const words = str((await json(c)).text);
  if (words.length < 40) throw new UserError("Расскажите чуть подробнее: что было, что сделали, что получилось");
  const n = await story(c.env, realDeps(c.env), words.slice(0, 8000));
  return c.json(await card(c.env, (await getPost(c.env, n))!));
});
app.all("/api/*", (c) => c.json({ error: "Нет такого адреса" }, 404));

/**
 * Вход для сайта: нажатия кнопок под постами и слова Mi, которые не были ответом клиенту. С улицы не открывается
 * (service binding), а что пишет именно владелец, проверил сайт.
 */
export const Chat = {
  async fetch(req: Request, env: Env): Promise<Response> {
    const b = (await req.json()) as { action?: string; data?: string; message?: number; reply_to?: number; text?: string }, d = realDeps(env);
    if (b.action === "button") return Response.json({ text: await onButton(env, d, String(b.data), Number(b.message)) });
    if (b.action === "text") return Response.json({ handled: await onText(env, d, Number(b.reply_to) || 0, String(b.text ?? "")) });
    return Response.json({ error: "action" }, { status: 400 });
  },
};

export default {
  fetch: app.fetch,
  async queue(batch: MessageBatch<Edit>, env: Env) {
    for (const m of batch.messages) await applyEdit(env, realDeps(env), m.body);
  },
  async scheduled(_e: ScheduledController, env: Env) {
    const did = await tick(env, realDeps(env));
    if (did.length) console.log("tick:", did.join(","));
  },
} satisfies ExportedHandler<Env, Edit>;
