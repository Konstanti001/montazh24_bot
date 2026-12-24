import { numberProject } from "./drafts.ts";
import { applyLogo } from "./logo.ts";
import { getContainer } from "@cloudflare/containers";
import { cleanTimeline, defaultTarget, guessLang, MOTION_EDITS, phraseRanges, QUICK_EDITS, frameSize, parseBrandbook, timelineFits, type MotionTimeline, type Lang, type Phrase, type Brandbook, type BrollClip, type EmojiPick, type RenderCallback, type RenderRequest, type Word, isStockUrl, resolveStockSource, shouldRestartJob, buildId3, stripId3 } from "@montazher/shared";
import { quranCaption } from "./quran.ts";
import { quranMp3Meta } from "./own-meta.ts";
import { recMp3Meta } from "./rec-mp3.ts";
import type { Env } from "../env.ts";
import { callbackToken, safeEqual } from "./crypto.ts";
import { jobFileName } from "./download.ts";
import { reelRows, TRIAL_BIG, TRIAL_LINE } from "./publish-trial.ts";
import { jobGone, queueLine } from "./publish-queue.ts";
import { consumeEdit, consumeRender, getJob, getProject, refundRender, type JobRow } from "./db.ts";
import { logEvent } from "./events.ts";
import { findBroll } from "./broll.ts";
import { directMotion } from "./ai-director.ts";
import { pickEmoji, translateLines } from "./llm.ts";
import { musicKeyFor } from "./music.ts";
import { keys, presign } from "./r2.ts";
import { escapeHtml, Telegram, TG_UPLOAD_LIMIT, type InlineKeyboard } from "./telegram.ts";
import { dispatchTextJob } from "./textreel-dispatch.ts";
import { appendSteps, cleanSteps, markAccepted } from "./job-steps.ts";

export class QuotaError extends Error {}

/** Which stock keys are set. */
export const stockKeys = (env: Env) => ({ pixabay: Boolean(env.PIXABAY_API_KEY), pexels: Boolean(env.PEXELS_API_KEY) });
/** The source was removed after the keep period, so the video can't be re-made without a new upload. */
export class SourceGoneError extends Error {}

const STATUS_TEXT: Record<string, string> = {
  queued: "⏳ В очереди на монтаж…",
  starting: "⚙️ Запускаю монтаж…",
  voicing: "🎙 Озвучиваю текст…",
  transcribing: "📝 Расшифровываю речь…",
  rendering: "🎬 Монтирую ролик…",
  uploading: "📤 Почти готово…",
};

/**
 * Create a render job and put it in the queue.
 * `edit: true` = a re-render of an existing project (free up to a limit), otherwise one render is charged.
 */
export async function createJob(
  env: Env,
  opts: {
    userId: number; projectId: string; brandbook: Brandbook; chatId?: number; edit?: boolean; editKind?: string;
    /** Motion timeline to draw (an edited one); null = plan a new one; left out = reuse the project's last one if it fits. */
    motion?: MotionTimeline | null;
  },
): Promise<string> {
  const project = await getProject(env, opts.projectId);
  if (!project || project.user_id !== opts.userId) throw new Error("project not found");
  if (project.source_deleted) throw new SourceGoneError("Исходник удалён");

  let paidWith: string | null = null;
  if (opts.edit && (await consumeEdit(env, project.id, opts.userId))) paidWith = "edit";
  if (!paidWith) paidWith = await consumeRender(env, opts.userId);
  if (!paidWith) {
    await logEvent(env, opts.userId, "no_quota", { ok: false, projectId: project.id });
    throw new QuotaError("Лимит роликов закончился");
  }

  const motion = opts.brandbook.motion.enabled
    ? opts.motion !== undefined ? opts.motion : await lastTimeline(env, project.id, opts.brandbook)
    : null;

  const jobId = crypto.randomUUID();
  const now = Date.now();
  let statusMessageId: number | null = null;
  if (opts.chatId) {
    const m = await Telegram.from(env).sendMessage(opts.chatId, STATUS_TEXT.queued!).catch(() => null);
    statusMessageId = m?.message_id ?? null;
  }
  await env.DB.prepare(
    `INSERT INTO jobs (id, project_id, user_id, chat_id, status, brandbook, paid_with, status_message_id, motion, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'queued', ?, ?, ?, ?, ?, ?)`,
  )
    .bind(jobId, project.id, opts.userId, opts.chatId ?? null, JSON.stringify(opts.brandbook), paidWith, statusMessageId, motion ? JSON.stringify(motion) : null, now, now)
    .run();
  // The first build gives the project its number (М001…); later builds keep it.
  await numberProject(env, opts.userId, project.kind || "video", project.id);
  await env.RENDER_QUEUE.send({ jobId });
  await logEvent(env, opts.userId, opts.edit ? "edit" : "render_start", {
    projectId: project.id,
    jobId,
    detail: { style: opts.brandbook.name, ...(opts.editKind ? { kind: opts.editKind } : {}) },
  });
  return jobId;
}

/** The newest timeline planned for this video, if it was made for the same density and brief (no new model call then). */
async function lastTimeline(env: Env, projectId: string, b: Brandbook): Promise<MotionTimeline | null> {
  const row = await env.DB.prepare(`SELECT motion FROM jobs WHERE project_id = ? AND motion IS NOT NULL ORDER BY created_at DESC LIMIT 1`)
    .bind(projectId).first<{ motion: string }>();
  const t = row ? jobTimeline(row.motion) : null;
  return timelineFits(t, b.motion) ? t : null;
}

/** A job's stored timeline, checked again (storage is never trusted blindly). */
export function jobTimeline(json: string | null): MotionTimeline | null {
  if (!json) return null;
  try { return cleanTimeline(JSON.parse(json)); } catch { return null; }
}

/** Queue consumer: hand one job to a media container. Throws to let the queue retry. */
export async function dispatchJob(env: Env, jobId: string): Promise<void> {
  const job = await getJob(env, jobId);
  if (!job || job.status !== "queued") return; // already handled
  const startedAt = Date.now();
  const project = await getProject(env, job.project_id);
  if (!project) return failJob(env, job, "Исходное видео не найдено");
  // «Текст в Reels» jobs go their own way; nothing below changes for filmed videos.
  if (job.text_spec) return dispatchTextJob(env, job, project, startedAt);
  const brandbook = parseBrandbook(JSON.parse(job.brandbook));

  let words: Word[] | undefined;
  if (project.transcript_key) {
    // A transcript is reused only if it was made for the same speech language (old ones are Russian).
    const obj = await env.BUCKET.get(project.transcript_key);
    if (obj && (obj.customMetadata?.lang ?? "ru") === brandbook.speech.language) words = (await obj.json()) as Word[];
  }
  let emoji: EmojiPick[] | undefined;
  if (brandbook.extras.emoji) {
    const obj = await env.BUCKET.get(keys.emoji(job.user_id, project.id));
    if (obj) emoji = (await obj.json()) as EmojiPick[];
  }
  let broll: BrollClip[] | undefined;
  const brollSource = resolveStockSource(brandbook.extras.brollSource, stockKeys(env));
  if (brandbook.extras.broll && brollSource) {
    // Picks already made for this source video and stock source are reused: no new model call or search.
    const obj = await env.BUCKET.get(keys.broll(job.user_id, project.id, brollSource));
    if (obj) broll = (await obj.json()) as BrollClip[];
  }
  const musicKey = await musicKeyFor(env, job.user_id, brandbook.audio.music);
  const hasMusic = musicKey ? Boolean(await env.BUCKET.head(musicKey)) : false;
  // The logo follows «Настройки → Логотип» as it is now, whatever the job was started with.
  const logoUrl = await applyLogo(env, job.user_id, brandbook);

  let dubCacheGetUrl: string | undefined;
  let dubCachePutUrl: string | undefined;
  if (brandbook.speech.translate && brandbook.speech.voice !== "none") {
    const dubKey = keys.dubs(job.user_id, project.id, `${brandbook.speech.language}-${brandbook.speech.translateTo}`, brandbook.speech.voice);
    if (await env.BUCKET.head(dubKey)) dubCacheGetUrl = await presign(env, dubKey, "GET", 6 * 3600);
    dubCachePutUrl = await presign(env, dubKey, "PUT", 6 * 3600);
  }

  const req: RenderRequest = {
    dubCacheGetUrl,
    dubCachePutUrl,
    jobId: job.id,
    sourceUrl: await presign(env, project.source_key, "GET", 6 * 3600),
    outputUploadUrl: await presign(env, keys.output(job.user_id, job.id), "PUT", 6 * 3600),
    sourceUploadUrl: project.source_compact ? undefined : await presign(env, project.source_key, "PUT", 6 * 3600),
    musicUrl: hasMusic ? await presign(env, musicKey!, "GET", 6 * 3600) : undefined,
    logoUrl,
    words,
    emoji,
    broll,
    motion: brandbook.motion.enabled ? jobTimeline(job.motion) ?? undefined : undefined,
    language: brandbook.speech.language === "auto" ? undefined : brandbook.speech.language,
    brandbook,
    callbackUrl: `${env.PUBLIC_URL}/internal/jobs/${job.id}/callback`,
    callbackToken: await callbackToken(env.INTERNAL_SECRET, job.id),
  };

  const container = getContainer(env.MEDIA_ENGINE, job.id);
  const sentAt = Date.now();
  const res = await container.fetch(
    new Request("http://media-engine/render", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.INTERNAL_SECRET}` },
      body: JSON.stringify(req),
    }),
  );
  if (res.status !== 202) throw new Error(`container refused job: ${res.status} ${await res.text()}`);
  await markAccepted(env, job.id, startedAt, sentAt).catch((e) => console.error("start times not saved", job.id, e));
  await setStatus(env, job, "starting");
}

/**
 * The container asks for emoji once it has the words. Picks are saved per source video,
 * so edits of the same video reuse them without another model call.
 */
export async function handleEmojiRequest(env: Env, jobId: string, token: string, body: { words?: Word[] }): Promise<Response> {
  if (!safeEqual(token, await callbackToken(env.INTERNAL_SECRET, jobId))) return new Response("forbidden", { status: 403 });
  const job = await getJob(env, jobId);
  if (!job) return new Response("not found", { status: 404 });
  const key = keys.emoji(job.user_id, job.project_id);
  const cached = await env.BUCKET.get(key);
  if (cached) return Response.json({ emoji: await cached.json() });
  const words = Array.isArray(body.words) ? body.words.slice(0, 5000) : [];
  let emoji: EmojiPick[] = [];
  try {
    emoji = await pickEmoji(env, words);
  } catch (e) {
    console.error("emoji pick failed", jobId, e); // the video is still made, just without emoji
    return Response.json({ emoji: [] });
  }
  await env.BUCKET.put(key, JSON.stringify(emoji), { httpMetadata: { contentType: "application/json" } });
  return Response.json({ emoji });
}

/**
 * The container asks for the motion graphics plan once it has the words. The plan is kept on the job in D1,
 * so edits change only the scenes they name and render again without a new plan.
 */
export async function handleMotionRequest(env: Env, jobId: string, token: string, body: { words?: Word[] }): Promise<Response> {
  if (!safeEqual(token, await callbackToken(env.INTERNAL_SECRET, jobId))) return new Response("forbidden", { status: 403 });
  const job = await getJob(env, jobId);
  if (!job) return new Response("not found", { status: 404 });
  const kept = jobTimeline(job.motion);
  if (kept) return Response.json({ motion: kept });
  const brandbook = parseBrandbook(JSON.parse(job.brandbook));
  const words = Array.isArray(body.words) ? body.words.slice(0, 5000) : [];
  let motion: MotionTimeline;
  try {
    motion = await directMotion(env, words, brandbook);
  } catch (e) {
    console.error("motion plan failed", jobId, e); // the video is still made, just without graphics
    return Response.json({ motion: { version: 1, density: brandbook.motion.density, brief: brandbook.motion.brief, scenes: [] } });
  }
  await env.DB.prepare(`UPDATE jobs SET motion = ? WHERE id = ?`).bind(JSON.stringify(motion), job.id).run();
  return Response.json({ motion });
}

/** Target language for a translation: the chosen one, or the default pair for the detected speech language. */
export function translationTarget(to: string, words: Word[]): Lang {
  if (to === "ru" || to === "ar" || to === "en") return to;
  return defaultTarget(guessLang(words));
}

/** The container asks for the translation line once it has the words. Saved per source video and language. */
export async function handleTranslateRequest(env: Env, jobId: string, token: string, body: { words?: Word[]; to?: string }): Promise<Response> {
  if (!safeEqual(token, await callbackToken(env.INTERNAL_SECRET, jobId))) return new Response("forbidden", { status: 403 });
  const job = await getJob(env, jobId);
  if (!job) return new Response("not found", { status: 404 });
  const words = Array.isArray(body.words) ? body.words.slice(0, 5000) : [];
  const to = translationTarget(body.to ?? "auto", words);
  const key = keys.translation(job.user_id, job.project_id, to);
  const cached = await env.BUCKET.get(key);
  if (cached) return Response.json({ to, phrases: await cached.json() });
  const ranges = phraseRanges(words);
  let phrases: Phrase[] = [];
  try {
    const texts = await translateLines(env, ranges.map(([a, b]) => words.slice(a, b + 1).map((w) => w.w).join(" ")), to);
    phrases = ranges.map(([i0, i1], k) => ({ i0, i1, text: texts[k]! }));
  } catch (e) {
    console.error("translation failed", jobId, e); // the video is still made, just without the second line
    return Response.json({ to, phrases: [] });
  }
  await env.BUCKET.put(key, JSON.stringify(phrases), { httpMetadata: { contentType: "application/json" } });
  return Response.json({ to, phrases });
}

/** The container asks for stock video inserts once it has the words. Saved per source video, like emoji. */
export async function handleBrollRequest(env: Env, jobId: string, token: string, body: { words?: Word[] }): Promise<Response> {
  if (!safeEqual(token, await callbackToken(env.INTERNAL_SECRET, jobId))) return new Response("forbidden", { status: 403 });
  const job = await getJob(env, jobId);
  if (!job) return new Response("not found", { status: 404 });
  const source = resolveStockSource(parseBrandbook(JSON.parse(job.brandbook)).extras.brollSource, stockKeys(env));
  if (!source) return Response.json({ broll: [] });
  const key = keys.broll(job.user_id, job.project_id, source);
  const cached = await env.BUCKET.get(key);
  if (cached) return Response.json({ broll: await cached.json() });
  let broll: BrollClip[] = [];
  try {
    broll = (await findBroll(env, Array.isArray(body.words) ? body.words.slice(0, 5000) : [], source)).filter((c) => isStockUrl(c.url));
  } catch (e) {
    console.error("broll failed", jobId, e); // the video is still made, just without inserts
    return Response.json({ broll: [] });
  }
  await env.BUCKET.put(key, JSON.stringify(broll), { httpMetadata: { contentType: "application/json" } });
  return Response.json({ broll });
}

/** Media container reports progress or the result. */
export async function handleCallback(env: Env, jobId: string, token: string, body: RenderCallback): Promise<Response> {
  if (!safeEqual(token, await callbackToken(env.INTERNAL_SECRET, jobId))) return new Response("forbidden", { status: 403 });
  const job = await getJob(env, jobId);
  if (!job) return new Response("not found", { status: 404 });
  if (job.status === "done" || job.status === "error") return new Response("ok");

  if (body.words?.length) {
    const key = keys.transcript(job.user_id, job.project_id);
    await env.BUCKET.put(key, JSON.stringify(body.words), { httpMetadata: { contentType: "application/json" }, customMetadata: { lang: parseBrandbook(JSON.parse(job.brandbook)).speech.language } });
    await env.DB.prepare(`UPDATE projects SET transcript_key = ? WHERE id = ?`).bind(key, job.project_id).run();
  }

  if (body.status === "done" || body.status === "error") await appendSteps(env, job.id, cleanSteps(body.steps)).catch((e) => console.error("steps not saved", job.id, e));
  if (body.status === "done") {
    // An MP3 from «Текст в Reels» already has its own output key.
    const outKey = job.output_key ?? keys.output(job.user_id, job.id);
    await env.DB.prepare(`UPDATE jobs SET status = 'done', output_key = ?, output_bytes = ?, duration_sec = ?, updated_at = ? WHERE id = ?`)
      .bind(outKey, body.outputBytes ?? null, body.durationSec ?? null, Date.now(), job.id)
      .run();
    if (Number(body.sourceCompactBytes) > 0) await env.DB.prepare(`UPDATE projects SET source_compact = 1 WHERE id = ?`).bind(job.project_id).run();
    const srcDur = Number(body.sourceDurationSec);
    if (srcDur > 0 && srcDur < 24 * 3600) await env.DB.prepare(`UPDATE projects SET source_duration = ? WHERE id = ?`).bind(srcDur, job.project_id).run();
    await logEvent(env, job.user_id, "done", { projectId: job.project_id, jobId: job.id, detail: { durationSec: body.durationSec ?? null, bytes: body.outputBytes ?? null } });
    try {
      await deliverResult(env, { ...job, output_key: outKey, output_bytes: body.outputBytes ?? null, duration_sec: body.durationSec ?? job.duration_sec });
    } catch (e) {
      console.error("deliver failed", job.id, e); // the video stays available in the Mini App
    }
  } else if (body.status === "error") {
    if (await restartInterrupted(env, job, body)) return new Response("ok");
    await failJob(env, job, body.error ?? "unknown error");
  } else if (body.progress !== undefined) {
    await setProgress(env, job.id, body.progress);
  } else {
    await setStatus(env, job, body.status);
  }
  return new Response("ok");
}

/** News of the work done come every few seconds: only forward (one may be late), and the message in the chat is left alone. */
async function setProgress(env: Env, jobId: string, done: number): Promise<void> {
  if (!(done > 0 && done <= 1)) return;
  await env.DB.prepare(`UPDATE jobs SET progress = ?, updated_at = ? WHERE id = ? AND COALESCE(progress, 0) < ? AND status NOT IN ('done', 'error')`)
    .bind(done, Date.now(), jobId, done).run();
}

/**
 * A render cut off by a deploy (the container restarts) goes back to the queue once, a minute later, when the new
 * container is up. The counter is raised in the same UPDATE that checks it, so a second cut-off fails as usual.
 */
async function restartInterrupted(env: Env, job: JobRow, body: RenderCallback): Promise<boolean> {
  if (!shouldRestartJob(body.interrupted, job.restarts)) return false;
  const r = await env.DB.prepare(`UPDATE jobs SET status = 'queued', restarts = restarts + 1, progress = NULL, updated_at = ? WHERE id = ? AND restarts < 1 AND status NOT IN ('done', 'error')`)
    .bind(Date.now(), job.id).run();
  if (!r.meta.changes) return false;
  await env.RENDER_QUEUE.send({ jobId: job.id }, { delaySeconds: 60 });
  await logEvent(env, job.user_id, "restart", { projectId: job.project_id, jobId: job.id, detail: { stage: job.status, error: (body.error ?? "").slice(0, 300) } });
  return true;
}

async function setStatus(env: Env, job: JobRow, status: string) {
  await env.DB.prepare(`UPDATE jobs SET status = ?, updated_at = ? WHERE id = ?`).bind(status, Date.now(), job.id).run();
  if (job.chat_id && job.status_message_id && STATUS_TEXT[status]) {
    await Telegram.from(env).editMessage(job.chat_id, job.status_message_id, STATUS_TEXT[status]!);
  }
}

export async function failJob(env: Env, job: JobRow, error: string): Promise<void> {
  await env.DB.prepare(`UPDATE jobs SET status = 'error', error = ?, updated_at = ? WHERE id = ?`).bind(error.slice(0, 1000), Date.now(), job.id).run();
  await refundRender(env, job);
  await jobGone(env, job.id);
  await logEvent(env, job.user_id, "error", { ok: false, projectId: job.project_id, jobId: job.id, detail: { stage: job.status, error: error.slice(0, 300) } });
  if (job.chat_id) {
    await Telegram.from(env)
      .sendMessage(job.chat_id, "😔 Не получилось смонтировать ролик. Попытка не списана, попробуйте ещё раз или пришлите другое видео.")
      .catch(() => undefined);
  }
}

export function quickEditKeyboard(jobId: string, withMotion = false): InlineKeyboard {
  // With graphics, "music quieter" is already in the graphics row.
  const ids = (Object.keys(QUICK_EDITS) as (keyof typeof QUICK_EDITS)[]).filter((id) => !(withMotion && id === "music_down"));
  const rows: InlineKeyboard = [];
  if (withMotion) {
    const m = Object.keys(MOTION_EDITS) as (keyof typeof MOTION_EDITS)[];
    for (let i = 0; i < m.length; i += 2) rows.push(m.slice(i, i + 2).map((id) => ({ text: MOTION_EDITS[id], callback_data: `e:${jobId}:${id}` })));
  }
  for (let i = 0; i < ids.length; i += 2) {
    rows.push(ids.slice(i, i + 2).map((id) => ({ text: QUICK_EDITS[id], callback_data: `e:${jobId}:${id}` })));
  }
  return rows;
}

/**
 * «Отправить в чат» from the Mini App: the finished file once more as a bot message, where the phone's
 * «Сохранить в галерею» works. Returns false when the file is too big for Telegram (a link is sent instead).
 */
export async function sendResultCopy(env: Env, job: JobRow, chatId: number): Promise<boolean> {
  if (!job.output_key) return false;
  const tg = Telegram.from(env);
  const fileName = await jobFileName(env, job);
  const isMp3 = job.output_key.endsWith(".mp3");
  const obj = (job.output_bytes ?? 0) < TG_UPLOAD_LIMIT ? await env.BUCKET.get(job.output_key) : null;
  if (!obj || obj.size >= TG_UPLOAD_LIMIT) {
    const url = await presign(env, job.output_key, "GET", 7 * 24 * 3600, { download: fileName });
    await tg.sendMessage(chatId, `Файл больше 50 МБ, Telegram не принимает его сообщением. Вот ссылка для скачивания (7 дней):\n<a href="${escapeHtml(url)}">${escapeHtml(fileName)}</a>`);
    return false;
  }
  const blob = new Blob([await obj.arrayBuffer()], { type: isMp3 ? "audio/mpeg" : "video/mp4" });
  if (isMp3) {
    await tg.sendAudio(chatId, blob, "🎧 Ваша озвучка.", { title: fileName.replace(/\.mp3$/, ""), performer: "ИИ-монтажёр", duration: job.duration_sec ?? undefined });
  } else {
    const { w, h } = frameSize(parseBrandbook(JSON.parse(job.brandbook)));
    const { rows: pub } = await reelRows(env, job, chatId);
    await tg.sendVideo(chatId, blob, "🎬 Ваш ролик. Чтобы сохранить в галерею: нажмите на видео, затем ⋯ → «Сохранить видео».", pub.length ? pub : undefined,
      { width: w, height: h, duration: job.duration_sec ?? undefined, fileName });
  }
  return true;
}

async function deliverResult(env: Env, job: JobRow): Promise<void> {
  if (!job.chat_id || !job.output_key) return;
  const tg = Telegram.from(env);
  if (job.status_message_id) await tg.editMessage(job.chat_id, job.status_message_id, "✅ Готово!");
  if (job.output_key.endsWith(".mp3")) {
    // «Текст в Reels», audio only.
    const obj = (job.output_bytes ?? 0) < TG_UPLOAD_LIMIT ? await env.BUCKET.get(job.output_key) : null;
    const project = await env.DB.prepare(`SELECT title FROM projects WHERE id = ?`).bind(job.project_id).first<{ title: string | null }>();
    if (obj) {
      let bytes: Uint8Array = new Uint8Array(await obj.arrayBuffer());
      let meta: { title: string; performer: string; thumbnail?: Blob } = { title: project?.title ?? "Озвучка", performer: "ИИ-монтажёр" };
      // Свой чтец (Mi 2026-12-20): в MP3 его данные из админки — название суры, кто читает, обложка.
      const own = await ownQuranMp3(env, job).catch((e) => { console.error("own mp3 meta", e); return null; });
      if (own) {
        bytes = concatBytes(buildId3({ title: own.title, artist: own.artist, album: own.album, albumArtist: own.artist, picture: own.cover }), stripId3(bytes));
        meta = { title: own.title, performer: own.artist, ...(own.thumb ? { thumbnail: new Blob([own.thumb], { type: "image/jpeg" }) } : {}) };
      }
      await tg.sendAudio(job.chat_id, new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "audio/mpeg" }), quranCaption(job) ?? "🎧 Озвучка готова.", { ...meta, duration: job.duration_sec ?? undefined });
    } else {
      const url = await presign(env, job.output_key, "GET", 7 * 24 * 3600);
      await tg.sendMessage(job.chat_id, `🎧 Озвучка готова. Файл больше 50 МБ, вот ссылка (7 дней):\n<a href="${escapeHtml(url)}">Скачать MP3</a>`);
    }
    return;
  }
  const brandbook = parseBrandbook(JSON.parse(job.brandbook));
  const quran = quranCaption(job);
  const withMotion = brandbook.motion.enabled && Boolean(jobTimeline(job.motion)?.scenes.length);
  const text = quran ?? (withMotion
    ? "Ваш ролик готов. Нажмите кнопку для быстрой правки или напишите, что поменять, обычными словами, например: «поменяй цифру на графике на 150% и сделай фон синим»."
    : "Ваш ролик готов. Нажмите кнопку для быстрой правки или напишите, что поменять, обычными словами.");
  // A Quran reel is changed on its page (the quick edits would rebuild it without the translation line).
  const { rows: pub, trial } = await reelRows(env, job, job.chat_id);
  // The reel waits in the publishing queue: when and where it goes out (Mi 2026-12-22). A trial is not there: it waits for its button.
  const line = trial ? TRIAL_LINE : await queueLine(env, job);
  const caption = line ? `${text}\n\n${line}` : text;
  const keyboard = quran ? (pub.length ? pub : undefined) : [...pub, ...quickEditKeyboard(job.id, withMotion)];
  const obj = (job.output_bytes ?? 0) < TG_UPLOAD_LIMIT ? await env.BUCKET.get(job.output_key) : null;
  if (obj) {
    const blob = new Blob([await obj.arrayBuffer()], { type: "video/mp4" });
    const { w, h } = frameSize(brandbook);
    await tg.sendVideo(job.chat_id, blob, caption, keyboard, { width: w, height: h, duration: job.duration_sec ?? undefined, fileName: await jobFileName(env, job) });
  } else {
    const url = await presign(env, job.output_key, "GET", 7 * 24 * 3600);
    // A trial is watched in its thread, whatever its size (Mi 2026-12-24: «больше 50 мегабайт… в бот они уже не уйдут»).
    const why = trial ? TRIAL_BIG : "Файл больше 50 МБ, поэтому вот ссылка (действует 7 дней):";
    await tg.sendMessage(job.chat_id, `${caption}\n\n${why}\n<a href="${escapeHtml(url)}">Скачать ролик</a>`, keyboard);
  }
}


/** The own reciter's data for the MP3 of a Quran reel (null for the other reciters and for other MP3s). */
async function ownQuranMp3(env: Env, job: Pick<JobRow, "text_spec">): ReturnType<typeof quranMp3Meta> {
  const q = job.text_spec ? (JSON.parse(job.text_spec) as { quran?: { reciter?: string; ayahs?: { key: string }[] } }).quran : undefined;
  const keys = (q?.ayahs ?? []).map((a) => a.key);
  // Своя запись: наши теги (Mi 2026-12-23), чтец из загруженных целыми сурами — данные из админки.
  return (await recMp3Meta(env, q?.reciter, keys)) ?? quranMp3Meta(env, q?.reciter, keys);
}

function concatBytes(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length);
  out.set(a); out.set(b, a.length);
  return out;
}
