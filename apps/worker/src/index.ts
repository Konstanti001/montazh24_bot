import { taggedResponse } from "./lib/own-meta.ts";
import { recMp3Response } from "./lib/rec-mp3.ts";
import { Hono, type Context } from "hono";
import type { RenderCallback, Word } from "@montazher/shared";
import type { Env, RenderMessage } from "./env.ts";
import { api } from "./api/routes.ts";
import { handleUpdate } from "./bot/handlers.ts";
import { safeEqual } from "./lib/crypto.ts";
import { deleteOldSources, getJob, isOwner } from "./lib/db.ts";
import { factoryTick, runFactoryMessage } from "./factory/engine.ts";
import { webPassFromLink } from "./lib/webpass.ts";
import { handleAlignCallback, kickAlign, runAlignMessage, type AlignCallback } from "./lib/own-reciters.ts";
import { handleRecCallback, kickRecordings, runRecMessage, type RecCallback } from "./lib/recordings.ts";
import { sendTrends } from "./lib/yt-trends.ts";
import { kickLibrary, runLibraryMessage } from "./lib/tafsir-library.ts";
import { elevenBillTick } from "./lib/eleven-plan.ts";
import { dalilPage, loadDalil } from "./lib/dalil.ts";
import { finishOAuth, oauthPage, platformFromCode, pubFileResponse, runPublication } from "./lib/publish.ts";
import { afterPublication, publishTick, runRelease } from "./lib/publish-queue.ts";
import { tellTrial } from "./lib/publish-trial.ts";
import { renameTick, runRenames } from "./lib/publish-rename.ts";
import { dispatchJob, failJob, handleBrollRequest, handleTranslateRequest, handleCallback, handleEmojiRequest, handleMotionRequest } from "./lib/jobs.ts";

export { MediaEngine } from "./container.ts";

/** «Свои чтецы»: the alignment line is looked at every 10 minutes (the same line as in wrangler.jsonc). */
const ALIGN_CRON = "*/10 * * * *";
/** «Что залетает»: Mondays 06:00 UTC the owner gets the week's most watched Quran Shorts (the line in wrangler.jsonc). */
const TRENDS_CRON = "0 6 * * 1";

const app = new Hono<{ Bindings: Env }>();

app.get("/", (c) => c.redirect("/app/"));
app.get("/health", (c) => c.json({ ok: true }));

// Telegram webhook. Telegram sends our secret in a header; anything else is rejected.
app.post("/tg/webhook", async (c) => {
  if (!safeEqual(c.req.header("X-Telegram-Bot-Api-Secret-Token") ?? "", c.env.TELEGRAM_WEBHOOK_SECRET)) return c.text("forbidden", 403);
  const update = await c.req.json();
  // Answer Telegram at once; work continues in the background.
  c.executionCtx.waitUntil(handleUpdate(c.env, update).catch((e) => console.error("update failed", e)));
  return c.text("ok");
});

// Progress and results from the media container.
app.post("/internal/jobs/:id/callback", async (c) =>
  handleCallback(c.env, c.req.param("id"), c.req.header("X-Callback-Token") ?? "", await c.req.json<RenderCallback>()),
);

// The container asks for emoji over key words.
app.post("/internal/jobs/:id/emoji", async (c) =>
  handleEmojiRequest(c.env, c.req.param("id"), c.req.header("X-Callback-Token") ?? "", await c.req.json<{ words?: Word[] }>()),
);

app.post("/internal/jobs/:id/broll", async (c) =>
  handleBrollRequest(c.env, c.req.param("id"), c.req.header("X-Callback-Token") ?? "", await c.req.json<{ words?: Word[] }>()),
);

// The container asks for the motion graphics plan.
app.post("/internal/jobs/:id/motion", async (c) =>
  handleMotionRequest(c.env, c.req.param("id"), c.req.header("X-Callback-Token") ?? "", await c.req.json<{ words?: Word[] }>()),
);

app.post("/internal/jobs/:id/translate", async (c) =>
  handleTranslateRequest(c.env, c.req.param("id"), c.req.header("X-Callback-Token") ?? "", await c.req.json<{ words?: Word[]; to?: string }>()),
);

// «Свои чтецы»: how the alignment of a surah goes, from the container.
app.post("/internal/align/:id/callback", async (c) =>
  handleAlignCallback(c.env, c.req.param("id"), c.req.header("X-Callback-Token") ?? "", await c.req.json<AlignCallback>(), (p) => c.executionCtx.waitUntil(p)),
);
// «Своя запись»: how the search and the cut of a user's recording go; the answer to «found» is what to cut.
app.post("/internal/rec/:id/callback", async (c) =>
  handleRecCallback(c.env, c.req.param("id"), c.req.header("X-Callback-Token") ?? "", await c.req.json<RecCallback>()),
);
// The sign-in to YouTube, Instagram, Pinterest comes back here (see lib/publish.ts).
app.get("/oauth/:platform/callback", async (c) => {
  const p = platformFromCode(c.req.param("platform"));
  if (!p) return c.text("not found", 404);
  const r = await finishOAuth(c.env, p, { code: c.req.query("code"), state: c.req.query("state"), error: c.req.query("error") });
  return c.html(oauthPage(r.ok, r.text, r.back), r.ok ? 200 : 400);
});
// Instagram downloads the reel by this address itself (signed, three hours; GET, HEAD and parts of the file).
app.on(["GET", "HEAD"], "/dl/pub/:id/video.mp4", (c) =>
  pubFileResponse(c.env, { method: c.req.method, range: c.req.header("Range") ?? null }, c.req.param("id"), Number(c.req.query("e")), c.req.query("s") ?? ""));

// «Паспорт ролика» (Mi 2026-12-19): the page of a reel's sources, open to anyone with the link (QR code → bot → here).
app.get("/d/:id", async (c) => {
  const doc = await loadDalil(c.env, c.req.param("id"));
  if (!doc) return c.html(oauthPage(false, "Страница источников не найдена. Проверьте ссылку или QR-код."), 404);
  return c.html(dalilPage(doc), 200, {
    // Asked again every time: the page is drawn by the current code, so a release changes it (Mi 2026-12-24 kept seeing
    // the page without the Arabic source line for an hour after its release, while it was «max-age=3600»).
    "Cache-Control": "no-cache",
    "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline' https://telegram.org; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors *",
    "Referrer-Policy": "no-referrer",
  });
});

// Вход без Telegram (компьютер, ярлык на экране «Домой»): ссылка из бота меняется на пропуск для браузера. Без initData,
// поэтому не под /api. /factory-login — прежний адрес той же двери (его зовут уже открытые страницы завода).
const webLogin = async (c: Context<{ Bindings: Env }>) => {
  const b = await c.req.json<{ k?: unknown }>().catch(() => ({} as never));
  const r = typeof b.k === "string" ? await webPassFromLink(c.env, b.k) : null;
  if (!r || !isOwner(c.env, r.uid)) return c.json({ error: "bad_link" }, 403);
  return c.json({ pass: r.pass });
};
app.post("/web-login", webLogin);
app.post("/factory-login", webLogin);
// «Скачать MP3 с данными» своего чтеца (Mi 2026-12-20): ссылку подписывает админка, телефон открывает её без initData.
app.get("/dl/own/:rid/:surah", (c) =>
  taggedResponse(c.env, c.req.param("rid"), Number(c.req.param("surah")), Number(c.req.query("e")), c.req.query("s") ?? "", (p) => c.executionCtx.waitUntil(p)));
// «Скачать MP3» своей записи с нашими тегами (Mi 2026-12-23).
app.get("/dl/rec/:id", (c) => recMp3Response(c.env, c.req.param("id"), Number(c.req.query("e")), c.req.query("s") ?? "", (p) => c.executionCtx.waitUntil(p)));
app.route("/api", api);

export default {
  fetch: app.fetch,

  /** Daily: sources are kept 30 days for re-renders, then removed. */
  async scheduled(event: ScheduledController, env: Env) {
    // Every 10 minutes: a surah whose alignment was cut off by a deploy goes back in line, and the line moves on.
    await kickAlign(env).catch((e) => console.error("align kick", e));
    await kickRecordings(env).catch((e) => console.error("rec kick", e));
    await factoryTick(env).catch((e) => console.error("factory tick", e));
    // «Публикации»: the reels whose time comes in the next ten minutes go out.
    if (event.cron === ALIGN_CRON) await publishTick(env).catch((e) => console.error("publish tick", e));
    if (event.cron === ALIGN_CRON) await renameTick(env).catch((e) => console.error("rename tick", e));
    // «Библиотека тафсиров»: наполняется сама, пока есть чем.
    if (event.cron === ALIGN_CRON) await kickLibrary(env).catch((e) => console.error("library kick", e));
    // ElevenLabs: за три дня до списания владельцу приходит напоминание (раз в день, внутри своя проверка часа).
    if (event.cron === ALIGN_CRON) await elevenBillTick(env).catch((e) => console.error("eleven bill", e));
    if (event.cron === ALIGN_CRON) return;
    if (event.cron === TRENDS_CRON) return sendTrends(env).catch((e) => console.error("trends", e));
    const n = await deleteOldSources(env);
    if (n) console.log(`old sources removed: ${n}`);
  },

  async queue(batch: MessageBatch<RenderMessage>, env: Env) {
    for (const msg of batch.messages) {
      if (msg.body.factory !== undefined) {
        // «Контент-завод»: a step that failed counts its own tries and puts itself back in line.
        await runFactoryMessage(env, msg.body.factory).catch((e) => console.error("factory crashed", e));
        msg.ack();
        continue;
      }
      if (msg.body.lib !== undefined) {
        await runLibraryMessage(env).catch((e) => console.error("library crashed", e));
        msg.ack();
        continue;
      }
      if (msg.body.rec !== undefined) {
        await runRecMessage(env, msg.body.rec).catch((e) => console.error("rec crashed", e));
        msg.ack();
        continue;
      }
      if (msg.body.align) {
        await runAlignMessage(env, msg.body.align).catch((e) => console.error("align crashed", e));
        msg.ack();
        continue;
      }
      if (msg.body.publishId !== undefined) {
        // An upload is tried once: a retry could post the same video twice. The outcome goes to the chat.
        await runPublication(env, msg.body.publishId).catch((e) => console.error("publish crashed", e));
        await afterPublication(env, msg.body.publishId).catch((e) => console.error("publish outcome", e));
        await tellTrial(env, msg.body.publishId).catch((e) => console.error("trial outcome", e));
        msg.ack();
        continue;
      }
      if (msg.body.release !== undefined) {
        await runRelease(env, msg.body.release).catch((e) => console.error("release crashed", e));
        msg.ack();
        continue;
      }
      if (msg.body.rename !== undefined) {
        // What is not done yet stays marked in the database: the next turn of the clock goes on with it.
        await runRenames(env, msg.body.rename).catch((e) => console.error("rename crashed", e));
        msg.ack();
        continue;
      }
      try {
        await dispatchJob(env, msg.body.jobId);
        msg.ack();
      } catch (e) {
        console.error("dispatch failed", msg.body.jobId, e);
        if (msg.attempts >= 3) {
          const job = await getJob(env, msg.body.jobId);
          if (job) await failJob(env, job, String(e));
          msg.ack();
        } else msg.retry({ delaySeconds: 15 * msg.attempts });
      }
    }
  },
} satisfies ExportedHandler<Env, RenderMessage>;
