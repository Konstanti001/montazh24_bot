import { Hono, type Context } from "hono";
import { validateInitData } from "../../worker/src/lib/initData.ts";
import { connectChannel, getChannel, telegram, UserError } from "./channel.ts";
import { getPost, getSetting, lastRun, listPosts, movePost, setSetting, spentSince, type PostRow } from "./db.ts";
import type { Env } from "./env.ts";
import { BODY_MAX, renderHtml, RUBRICS, TITLE_MAX } from "./post.ts";
import { publish, realDeps, settle, story, tick } from "./tick.ts";

const app = new Hono<{ Bindings: Env }>();

/** Страница открыта только Mi: подпись Telegram проверяется ключом бота канала, номер человека сверяется с владельцем. */
app.use("/api/*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  if (!c.env.NEWS_BOT_TOKEN) return c.json({ error: "Бот канала пока не подключён" }, 503);
  const user = await validateInitData(c.req.header("X-Init-Data") ?? "", c.env.NEWS_BOT_TOKEN);
  if (!user) return c.json({ error: "Откройте страницу заново из бота" }, 401);
  if (String(user.id) !== c.env.OWNER_TG_ID) return c.json({ error: "Эта страница только для владельца канала" }, 403);
  await next();
});
app.onError((e, c) => {
  if (e instanceof UserError) return c.json({ error: e.message }, 400);
  console.log("error:", e.message);
  return c.json({ error: "Что-то сломалось. Попробуйте ещё раз." }, 500);
});

const card = (p: PostRow) => ({
  id: p.id, rubric: RUBRICS[p.rubric], title: p.title, body: p.body, status: p.status, warning: p.warning, sourceLabel: p.source_label, sourceUrl: p.source_url, url: p.url,
  at: p.published_at ?? p.created_at,
  html: renderHtml({ title: p.title, body: p.body, sourceLabel: p.source_label, sourceUrl: p.source_url }),
});

async function state(env: Env) {
  const now = new Date();
  const [channel, auto, want, drafts, done, run, usd] = await Promise.all([
    getChannel(env), getSetting(env, "auto"), getSetting(env, "want"), listPosts(env, ["draft", "publishing", "unsure"], 30), listPosts(env, ["published"], 15), lastRun(env),
    spentSince(env, Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
  ]);
  return { channel, auto: auto === "1", searching: want === "1" || !!(run && !run.ended_at && Date.now() - run.started_at < 900_000), drafts: drafts.map(card), done: done.map(card), run, usd };
}

app.get("/api/state", async (c) => {
  if (!(await getSetting(c.env, "opened"))) await setSetting(c.env, "opened", String(Date.now()));
  return c.json(await state(c.env));
});

const json = async (c: Context<{ Bindings: Env }>) => (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v.replace(/\r/g, "").trim() : "");
const id = (c: Context) => { const n = Number(c.req.param("id")); if (!Number.isInteger(n) || n < 1) throw new UserError("Такого поста нет"); return n; };

app.post("/api/posts/:id/save", async (c) => {
  const b = await json(c), title = str(b.title), body = str(b.body), n = id(c);
  if (!title || !body) throw new UserError("Заголовок и текст не должны быть пустыми");
  if (title.length > TITLE_MAX) throw new UserError(`Заголовок длиннее ${TITLE_MAX} знаков`);
  if (body.length > BODY_MAX) throw new UserError(`Текст длиннее ${BODY_MAX} знаков`);
  // Mi прочитал и поправил сам: замечание редактора снято.
  const r = await c.env.DB.prepare("UPDATE posts SET title = ?, body = ?, edited = 1, warning = NULL WHERE id = ? AND status = 'draft'").bind(title, body, n).run();
  if (!r.meta.changes) throw new UserError("Этот пост уже не на проверке");
  return c.json(card((await getPost(c.env, n))!));
});
app.post("/api/posts/:id/publish", async (c) => c.json(card(await publish(c.env, realDeps(c.env), id(c)))));
app.post("/api/posts/:id/reject", async (c) => {
  const n = id(c);
  if (!(await movePost(c.env, n, "draft", "rejected"))) throw new UserError("Этот пост уже не на проверке");
  return c.json({ ok: true });
});
app.post("/api/posts/:id/restore", async (c) => {
  if (!(await movePost(c.env, id(c), "rejected", "draft"))) throw new UserError("Этот пост уже не вернуть");
  return c.json({ ok: true });
});
app.post("/api/posts/:id/settle", async (c) => { await settle(c.env, id(c), (await json(c)).out === true, Date.now()); return c.json({ ok: true }); });
app.post("/api/channel", async (c) => c.json(await connectChannel(c.env, telegram(c.env)!, str((await json(c)).ref))));
app.post("/api/auto", async (c) => {
  const on = (await json(c)).on === true;
  if (on && !(await getChannel(c.env))) throw new UserError("Сначала подключите канал");
  await setSetting(c.env, "auto", on ? "1" : "0");
  return c.json({ auto: on });
});
app.post("/api/collect", async (c) => { await setSetting(c.env, "want", "1"); return c.json({ ok: true }); });
app.post("/api/story", async (c) => {
  const words = str((await json(c)).text);
  if (words.length < 40) throw new UserError("Расскажите чуть подробнее: что было, что сделали, что получилось");
  const n = await story(c.env, realDeps(c.env), words.slice(0, 8000));
  return c.json(card((await getPost(c.env, n))!));
});
app.all("/api/*", (c) => c.json({ error: "Нет такого адреса" }, 404));

export default {
  fetch: app.fetch,
  async scheduled(_e: ScheduledController, env: Env) {
    const did = await tick(env, realDeps(env));
    if (did.length) console.log("tick:", did.join(","));
  },
} satisfies ExportedHandler<Env>;
