import { Hono } from "hono";
import { PRESETS, mergeUiPrefs, getPreset, parseBrandbook, parseTextStyle, patchBrandbook, BrandbookError, STOCK_SOURCES, type Brandbook } from "@montazher/shared";
import type { Env } from "../env.ts";
import { createProject, getJob, isAdmin, isOwner, quota, readUiPrefs, SOURCE_KEEP_MS, upsertUser, type UserRow } from "../lib/db.ts";
import { CLIENT_STEPS, logEvent, type Step } from "../lib/events.ts";
import { admin } from "./admin.ts";
import { validateInitData } from "../lib/initData.ts";
import { createJob, QuotaError, SourceGoneError, sendResultCopy, stockKeys } from "../lib/jobs.ts";
import { cancelJob, JOB_CANCELLED } from "../lib/job-cancel.ts";
import { jobFileInfo, jobFileName } from "../lib/download.ts";
import { brandbookFromDescription } from "../lib/llm.ts";
import { deleteTrack, finishUpload as finishMusicUpload, listMusic, MusicError, startUpload as startMusicUpload, useTrack } from "../lib/music.ts";
import { deleteProject, getProject, listProjects, ProjectError, renameProject } from "../lib/projects.ts";
import { deleteLogo, logoInfo, logoSource, logoUpload, resetLogoPlace, saveLogoPrefs } from "../lib/logo.ts";
import { deletePhoto, finishPhotoUpload, listPhotos, MAX_POSTER_BYTES, PhotoError, savePoster, saveStockPhoto, startPhotoUpload } from "../lib/photos.ts";
import { keys, presign } from "../lib/r2.ts";
import { getTexts, retranslate, saveTexts, TextsError } from "../lib/texts.ts";
import { textReelsEnabled } from "../lib/textreels.ts";
import { addMyLook, clearTextStyle, deleteMyLook, fontsAnswer, getTextStyle, listMyLooks, resetQuranLook, resetVoiceAndPrefs, saveTextStyle, updateMyLook, withTextStyle } from "../lib/textstyle.ts";
import { textReels } from "./text-reels.ts";
import { quran } from "./quran.ts";
import { quranEnabled } from "../lib/quran.ts";
import { quotesAllowed } from "../lib/tafsir-quotes.ts";
import { factory } from "../factory/api.ts";
import { publish } from "./publish.ts";
import { library } from "./library.ts";
import { publishEnabled } from "../lib/publish.ts";
import { renewWebPass, webOwner } from "../lib/webpass.ts";

type Ctx = { Bindings: Env; Variables: { user: UserRow } };
const MAX_UPLOAD_BYTES = 1024 * 1024 * 1024;

export const api = new Hono<Ctx>();

// Every API call carries Telegram initData; we trust only the user id inside it.
api.use("*", async (c, next) => {
  const initData = c.req.header("X-Telegram-Init-Data") ?? "";
  // Без Telegram (компьютер, ярлык на экране «Домой»): вместо initData приходит пропуск владельца, выданный по ссылке
  // из бота (кнопка «Ярлык на экран «Домой»» под /start, «Ссылка для браузера» в /zavod). См. lib/webpass.ts.
  const webUser = await webOwner(c.env, initData);
  const tgUser = webUser ? null : await validateInitData(initData, c.env.TELEGRAM_BOT_TOKEN);
  if (!webUser && !tgUser) return c.json({ error: "unauthorized" }, 401);
  const user = webUser ?? await upsertUser(c.env, tgUser!);
  if (user.blocked) {
    await logEvent(c.env, user.id, "blocked", { ok: false, detail: { via: "app" } });
    return c.json({ error: "blocked" }, 403);
  }
  c.set("user", user);
  await next();
});

api.route("/admin", admin);
api.route("/text-reels", textReels);
api.route("/quran", quran);
api.route("/factory", factory);
api.route("/publish", publish);
api.route("/library", library);

api.onError((e, c) => {
  if (e instanceof BrandbookError) return c.json({ error: "invalid_brandbook", detail: e.message }, 400);
  if (e instanceof QuotaError) return c.json({ error: "no_quota", detail: e.message }, 402);
  if (e instanceof SourceGoneError) return c.json({ error: "source_expired" }, 410);
  if (e instanceof TextsError) return c.json({ error: e.code }, e.status);
  if (e instanceof MusicError) return c.json({ error: e.code }, e.status);
  if (e instanceof PhotoError) return c.json({ error: e.code }, e.status);
  if (e instanceof ProjectError) return c.json({ error: e.code }, e.status);
  console.error(e);
  return c.json({ error: "internal" }, 500);
});

/** Пропуск без Telegram старше суток меняется на свежий: ярлык, который открывают, не просит входить заново. */
api.post("/web-pass", async (c) => c.json({ pass: await renewWebPass(c.env, c.req.header("X-Telegram-Init-Data") ?? "") }));

api.get("/ui-prefs", async (c) => c.json(await readUiPrefs(c.env, c.get("user").id)));
/** A partial save: the page sends only its own part. */
api.put("/ui-prefs", async (c) => {
  const user = c.get("user");
  const prefs = mergeUiPrefs(await readUiPrefs(c.env, user.id), await c.req.json().catch(() => null));
  await c.env.DB.prepare(`UPDATE users SET ui_prefs = ? WHERE id = ?`).bind(JSON.stringify(prefs), user.id).run();
  return c.json(prefs);
});

api.get("/me", async (c) => {
  const u = c.get("user");
  return c.json({
    id: u.id, firstName: u.first_name, quota: quota(c.env, u), isAdmin: isAdmin(c.env, u.id), broll: Boolean(c.env.PIXABAY_API_KEY || c.env.PEXELS_API_KEY), stockSources: stockKeys(c.env), voices: Boolean(c.env.OPENAI_API_KEY),
    textReels: textReelsEnabled(c.env, u.id), quran: quranEnabled(c.env, u.id),
    // «Видео → Reels» (Mi 2026-12-25: «открыть для администратора, для меня»): плитка на главной, только владельцу.
    videoReels: isOwner(c.env, u.id),
    // «Контент-завод» (Mi 2026-12-20: «должна быть интеграция в боте»): плитка на главной, только владельцу.
    factory: isOwner(c.env, u.id),
    // «Настройки → Публикации» (Mi 2026-12-22): соцсети и очередь, там же, где открыта публикация.
    publish: publishEnabled(c.env, u.id),
    // «Настройки → QR-код» (Mi 2026-12-21): там же, где QR-код в роликах Корана (где открыты «Цитаты»).
    qr: Boolean(quotesAllowed(c.env, u) && c.env.ANTHROPIC_API_KEY),
  });
});

/** The Mini App reports a few steps about itself (for the admin's funnel). */
api.post("/track", async (c) => {
  const { step, detail } = await c.req.json<{ step?: string; detail?: unknown }>().catch(() => ({ step: undefined, detail: undefined }));
  // Шаги страницы с телефона владельца (Mi 2026-12-20: белый экран при выборе чтеца на iPhone, на стенде не повторяется).
  if (step === "client_trace") {
    if (!isOwner(c.env, c.get("user").id)) return c.json({ error: "forbidden" }, 403);
    await logEvent(c.env, c.get("user").id, "client_trace", { detail: { t: String(detail ?? "").slice(0, 1500) } });
    return c.json({ ok: true });
  }
  if (!step || !CLIENT_STEPS.has(step)) return c.json({ error: "bad_step" }, 400);
  await logEvent(c.env, c.get("user").id, step as Step);
  return c.json({ ok: true });
});

api.get("/presets", (c) => c.json(PRESETS.map(({ id, title, description, emoji, brandbook }) => ({ id, title, description, emoji, brandbook }))));

/** Subtitle fonts and ready-made text looks, for the subtitle settings. */
api.get("/fonts", async (c) => c.json(await fontsAnswer(c.env)));

/** «Мои стили»: the user's own named looks. */
api.get("/text-presets", async (c) => c.json(await listMyLooks(c.env, c.get("user").id)));
api.post("/text-presets", async (c) => {
  const body = await c.req.json<{ name?: string; style?: unknown }>().catch(() => ({}) as { name?: string; style?: unknown });
  const style = parseTextStyle(body.style);
  if (!style) return c.json({ error: "bad_style" }, 400);
  return c.json(await addMyLook(c.env, c.get("user").id, String(body.name ?? ""), style));
});
/** Edit a saved look: rename it and/or put the edited style in it. */
api.put("/text-presets/:id", async (c) => {
  const body = await c.req.json<{ name?: string; style?: unknown }>().catch(() => ({}) as { name?: string; style?: unknown });
  const style = body.style === undefined ? undefined : parseTextStyle(body.style);
  if (style === null) return c.json({ error: "bad_style" }, 400);
  return c.json(await updateMyLook(c.env, c.get("user").id, c.req.param("id"), { name: body.name === undefined ? undefined : String(body.name), style }));
});
api.delete("/text-presets/:id", async (c) => c.json(await deleteMyLook(c.env, c.get("user").id, c.req.param("id"))));

/** The user's subtitle look: the same in every scenario until they change it. */
api.get("/text-style", async (c) => c.json({ style: await getTextStyle(c.env, c.get("user").id) }));
api.put("/text-style", async (c) => {
  const style = parseTextStyle((await c.req.json<{ style?: unknown }>().catch(() => ({ style: undefined }))).style);
  if (!style) return c.json({ error: "bad_style" }, 400);
  await saveTextStyle(c.env, c.get("user").id, style);
  return c.json({ style });
});

/**
 * «Настройки → Сбросить настройки» (Mi 2026-12-12: «сбрасывалось всё, и голос, и текст»): the look of the text is
 * «Стандартный» again (also on the Quran page), the logo returns to its standard place, the narrator's voice and the
 * other settings of «Настройки» go back to their defaults. The user's music, logo picture, own voices and saved styles stay.
 */
api.post("/reset-style", async (c) => {
  const user = c.get("user");
  await clearTextStyle(c.env, user.id);
  await resetQuranLook(c.env, user.id);
  await resetLogoPlace(c.env, user.id);
  await resetVoiceAndPrefs(c.env, user.id);
  await logEvent(c.env, user.id, "reset_style", {});
  return c.json({ style: null, looks: await listMyLooks(c.env, user.id), logo: await logoInfo(c.env, user.id), ui: await readUiPrefs(c.env, user.id) });
});

api.get("/brandbooks", async (c) => {
  const rows = await c.env.DB.prepare(`SELECT id, name, config, updated_at FROM brandbooks WHERE user_id = ? ORDER BY updated_at DESC`).bind(c.get("user").id).all<{ id: string; name: string; config: string; updated_at: number }>();
  return c.json(rows.results.map((r) => ({ id: r.id, name: r.name, brandbook: JSON.parse(r.config), updatedAt: r.updated_at })));
});

api.post("/brandbooks", async (c) => {
  const body = await c.req.json<{ brandbook: unknown }>();
  const b = parseBrandbook(body.brandbook);
  const id = crypto.randomUUID();
  const now = Date.now();
  await c.env.DB.prepare(`INSERT INTO brandbooks (id, user_id, name, config, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`).bind(id, c.get("user").id, b.name, JSON.stringify(b), now, now).run();
  return c.json({ id, brandbook: b });
});

api.put("/brandbooks/:id", async (c) => {
  const b = parseBrandbook((await c.req.json<{ brandbook: unknown }>()).brandbook);
  const r = await c.env.DB.prepare(`UPDATE brandbooks SET name = ?, config = ?, updated_at = ? WHERE id = ? AND user_id = ?`).bind(b.name, JSON.stringify(b), Date.now(), c.req.param("id"), c.get("user").id).run();
  return r.meta.changes ? c.json({ id: c.req.param("id"), brandbook: b }) : c.json({ error: "not_found" }, 404);
});

api.delete("/brandbooks/:id", async (c) => {
  await c.env.DB.prepare(`DELETE FROM brandbooks WHERE id = ? AND user_id = ?`).bind(c.req.param("id"), c.get("user").id).run();
  return c.json({ ok: true });
});

/** "Describe the style in words" -> a brandbook made by the LLM (not saved until the user saves it). */
api.post("/brandbooks/generate", async (c) => {
  const { description } = await c.req.json<{ description: string }>();
  if (!description || description.length > 2000) return c.json({ error: "bad_description" }, 400);
  return c.json({ brandbook: await brandbookFromDescription(c.env, description) });
});

/** Step 1 of an upload: get a direct-to-R2 upload URL for the source video. */
api.post("/uploads", async (c) => {
  const { size, title } = await c.req.json<{ size: number; title?: string }>();
  if (!Number.isFinite(size) || size <= 0 || size > MAX_UPLOAD_BYTES) return c.json({ error: "bad_size", maxBytes: MAX_UPLOAD_BYTES }, 400);
  const user = c.get("user");
  if (quota(c.env, user).total <= 0) {
    await logEvent(c.env, user.id, "no_quota", { ok: false, detail: { via: "app" } });
    return c.json({ error: "no_quota" }, 402);
  }
  const projectId = crypto.randomUUID();
  const key = keys.source(user.id, projectId);
  await createProject(c.env, user.id, projectId, key, { title, bytes: size });
  await logEvent(c.env, user.id, "upload", { projectId, detail: { via: "app", bytes: size } });
  return c.json({ projectId, uploadUrl: await presign(c.env, key, "PUT", 3600) });
});

/** «Моя музыка»: the user's tracks, the last used first. */
api.get("/music", async (c) => c.json(await listMusic(c.env, c.get("user").id)));

/** Upload a new track: the app sends it straight to storage, then calls /music/:id/done. */
api.post("/music", async (c) => {
  const { size } = await c.req.json<{ size?: number }>().catch(() => ({ size: undefined }));
  return c.json(await startMusicUpload(c.env, c.get("user").id, size));
});

api.post("/music/:id/done", async (c) => {
  const { name, durationSec } = await c.req.json<{ name?: string; durationSec?: number }>().catch(() => ({ name: undefined, durationSec: undefined }));
  return c.json(await finishMusicUpload(c.env, c.get("user").id, c.req.param("id"), name, durationSec));
});

api.delete("/music/:id", async (c) => {
  await deleteTrack(c.env, c.get("user").id, c.req.param("id"));
  return c.json({ ok: true });
});

// «Мои фото»: photos and clips kept in the profile (uploaded, or saved from the stock preview) to use in any reel.
api.get("/photos", async (c) => c.json({ photos: await listPhotos(c.env, c.get("user").id) }));
api.post("/photos", async (c) => c.json(await startPhotoUpload(c.env, c.get("user").id, await c.req.json().catch(() => ({})))));
api.post("/photos/save-stock", async (c) => c.json(await saveStockPhoto(c.env, c.get("user").id, await c.req.json().catch(() => ({})))));
api.post("/photos/:id/done", async (c) => c.json(await finishPhotoUpload(c.env, c.get("user").id, c.req.param("id"))));
api.put("/photos/:id/poster", async (c) => {
  if (Number(c.req.header("content-length") ?? 0) > MAX_POSTER_BYTES) return c.json({ error: "bad_size" }, 400);
  return c.json(await savePoster(c.env, c.get("user").id, c.req.param("id"), await c.req.arrayBuffer()));
});
api.delete("/photos/:id", async (c) => c.json(await deletePhoto(c.env, c.get("user").id, c.req.param("id"))));

// «Настройки → Логотип»: one logo per user, uploaded once, switched on or off for every new video.
api.get("/logo", async (c) => c.json(await logoInfo(c.env, c.get("user").id)));
api.get("/logo/src", async (c) => {
  const src = await logoSource(c.env, c.get("user").id);
  return src ? c.json(src) : c.json({ error: "no_logo" }, 404);
});
api.post("/logo", async (c) => {
  const body = await c.req.json<{ kind?: string }>().catch(() => null);
  return c.json({ uploadUrl: await logoUpload(c.env, c.get("user").id, body?.kind) });
});
api.put("/logo", async (c) => {
  const user = c.get("user");
  try {
    const prefs = await saveLogoPrefs(c.env, user.id, await c.req.json().catch(() => null));
    await logEvent(c.env, user.id, "logo_prefs", { detail: { enabled: prefs.enabled, corner: prefs.corner } });
    return c.json(await logoInfo(c.env, user.id));
  } catch (e) {
    if (e instanceof BrandbookError) return c.json({ error: "bad_logo", detail: e.message.slice(0, 200) }, 400);
    throw e;
  }
});
api.delete("/logo", async (c) => {
  await deleteLogo(c.env, c.get("user").id);
  return c.json(await logoInfo(c.env, c.get("user").id));
});

/** Step 2: start the render with a preset, a saved brandbook, or a custom one. */
api.post("/projects/:id/render", async (c) => {
  const user = c.get("user");
  const body = await c.req.json<{
    presetId?: string; brandbookId?: string; brandbook?: unknown; titleText?: string; format?: string; loop?: boolean; rerender?: boolean;
    myMusic?: { trackId?: string; startSec?: number; endSec?: number } | null; cleanVoice?: boolean;
    extras?: { emoji?: boolean; sfx?: boolean; broll?: boolean; brollSource?: string };
    speech?: { language?: string; translate?: boolean; translateTo?: string; voice?: string };
    look?: { color?: string; autoLight?: boolean; transitions?: string; face?: boolean; background?: string; backgroundColor?: string };
    motion?: { enabled?: boolean; density?: string; palette?: { primary?: string; accent?: string; background?: string; text?: string }; brief?: string };
    subtitles?: { enabled?: boolean; positionY?: number; sizePx?: number };
    /** The subtitle look from the font panel; saved for the user. */
    textStyle?: unknown;
    cuts?: { removePauses?: boolean; method?: string; minPauseMs?: number; keepPaddingMs?: number; silenceThresholdDb?: number };
  }>();
  const projectId = c.req.param("id");
  const project = await c.env.DB.prepare(`SELECT source_key, source_deleted FROM projects WHERE id = ? AND user_id = ?`).bind(projectId, user.id).first<{ source_key: string; source_deleted: number }>();
  if (!project) return c.json({ error: "not_found" }, 404);
  if (project.source_deleted) return c.json({ error: "source_expired" }, 410);
  if (!(await c.env.BUCKET.head(project.source_key))) return c.json({ error: "source_not_uploaded" }, 409);

  let myMusic: { trackId: "mine"; myTrackId: string; startSec: number; endSec: number } | undefined;
  if (body.myMusic) {
    const startSec = Math.min(1200, Math.max(0, Number(body.myMusic.startSec) || 0));
    const endSec = Math.min(1200, Math.max(0, Number(body.myMusic.endSec) || 0));
    const myTrackId = await useTrack(c.env, user.id, typeof body.myMusic.trackId === "string" ? body.myMusic.trackId : undefined, startSec, endSec);
    myMusic = { trackId: "mine", myTrackId, startSec, endSec };
  }

  let b: Brandbook;
  if (body.presetId) {
    const p = getPreset(body.presetId);
    if (!p) return c.json({ error: "unknown_preset" }, 400);
    b = p.brandbook;
  } else if (body.brandbookId) {
    const row = await c.env.DB.prepare(`SELECT config FROM brandbooks WHERE id = ? AND user_id = ?`).bind(body.brandbookId, user.id).first<{ config: string }>();
    if (!row) return c.json({ error: "not_found" }, 404);
    b = parseBrandbook(JSON.parse(row.config));
  } else {
    b = parseBrandbook(body.brandbook ?? {});
  }
  b = await withTextStyle(c.env, user.id, b, body.textStyle);
  b = patchBrandbook(b, {
    ...(body.format ? { format: body.format } : {}),
    ...(body.loop !== undefined ? { loop: Boolean(body.loop) } : {}),
    overlay: { titleCard: { text: (body.titleText ?? "").slice(0, 80) } }, // the logo comes from «Настройки → Логотип»
    audio: {
      cleanVoice: Boolean(body.cleanVoice),
      // Music off: a style that came from an older video must not bring its track back.
      ...(myMusic ? { music: myMusic } : b.audio.music.trackId === "mine" ? { music: { trackId: "none" } } : {}),
    },
    ...(body.look ? { look: { color: body.look.color, autoLight: Boolean(body.look.autoLight), transitions: body.look.transitions,
      face: Boolean(body.look.face), background: body.look.background, backgroundColor: body.look.backgroundColor } } : {}),
    ...(body.speech ? { speech: { language: body.speech.language, translate: Boolean(body.speech.translate), translateTo: body.speech.translateTo,
      voice: c.env.OPENAI_API_KEY && body.speech.translate ? body.speech.voice : "none" } } : {}),
    ...(body.motion ? { motion: { enabled: Boolean(body.motion.enabled), density: body.motion.density, brief: String(body.motion.brief ?? "").slice(0, 2000),
      ...(body.motion.palette ? { palette: body.motion.palette } : {}) } } : {}),
    ...(body.extras ? { extras: { emoji: Boolean(body.extras.emoji), sfx: Boolean(body.extras.sfx), broll: Boolean(body.extras.broll) && Boolean(c.env.PIXABAY_API_KEY || c.env.PEXELS_API_KEY),
      ...(typeof body.extras.brollSource === "string" && Object.hasOwn(STOCK_SOURCES, body.extras.brollSource) ? { brollSource: body.extras.brollSource } : {}) } } : {}),
    ...(body.subtitles ? { subtitles: subtitlesPatch(body.subtitles) } : {}),
    ...(body.cuts ? { cuts: cutsPatch(body.cuts) } : {}),
  });
  const jobId = await createJob(c.env, { userId: user.id, projectId, brandbook: b, chatId: user.id,
    ...(body.rerender ? { edit: true, editKind: "пересборка в приложении" } : {}) });
  return c.json({ jobId });
});

/** «Мои проекты»: one line per video, with its newest version. */
api.get("/projects", async (c) => c.json(await listProjects(c.env, c.get("user").id)));
api.get("/projects/:id", async (c) => c.json(await getProject(c.env, c.get("user").id, c.req.param("id"))));
api.put("/projects/:id", async (c) => {
  const { title } = await c.req.json<{ title?: string }>().catch(() => ({ title: undefined }));
  return c.json(await renameProject(c.env, c.get("user").id, c.req.param("id"), title));
});
api.delete("/projects/:id", async (c) => {
  const user = c.get("user");
  const r = await deleteProject(c.env, user.id, c.req.param("id"));
  await logEvent(c.env, user.id, "project_delete", { projectId: c.req.param("id"), detail: { files: r.files } });
  return c.json({ ok: true });
});

/** The video's transcript and translation, line by line, for the text editor. */
api.get("/projects/:id/texts", async (c) => c.json(await getTexts(c.env, c.get("user").id, c.req.param("id"), c.req.query("to"))));

/** Save the corrected transcript (and translation). Timing of the words is kept; nothing is paid for. */
api.put("/projects/:id/texts", async (c) => {
  const body = await c.req.json<{ to?: string; count?: number; texts?: unknown; tr?: unknown }>().catch(() => ({}));
  return c.json(await saveTexts(c.env, c.get("user").id, c.req.param("id"), body));
});

/** Translate the saved (corrected) transcript again: one model call. */
api.post("/projects/:id/translate", async (c) => {
  const { to } = await c.req.json<{ to?: string }>().catch(() => ({ to: undefined }));
  try {
    return c.json(await retranslate(c.env, c.get("user").id, c.req.param("id"), to));
  } catch (e) {
    if (e instanceof TextsError) throw e;
    console.error("retranslate failed", e);
    return c.json({ error: "translate_failed" }, 502);
  }
});

/** Subtitle switch, place and size from the app, clamped to the brandbook ranges. */
function subtitlesPatch(x: { enabled?: boolean; positionY?: number; sizePx?: number }) {
  const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined);
  const size = num(x.sizePx, 36, 140);
  return { enabled: Boolean(x.enabled), positionY: num(x.positionY, 0.1, 0.95), sizePx: size === undefined ? undefined : Math.round(size) };
}

/** Pause-cutting settings from the app, clamped to the brandbook ranges. Missing numbers keep the style's values. */
function cutsPatch(x: { removePauses?: boolean; method?: string; minPauseMs?: number; keepPaddingMs?: number; silenceThresholdDb?: number }) {
  const int = (v: unknown, lo: number, hi: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : undefined;
  return {
    removePauses: Boolean(x.removePauses),
    ...(x.method === "words" || x.method === "volume" ? { method: x.method } : {}),
    minPauseMs: int(x.minPauseMs, 150, 3000),
    keepPaddingMs: int(x.keepPaddingMs, 0, 500),
    silenceThresholdDb: int(x.silenceThresholdDb, -60, -20),
  };
}

api.get("/jobs", async (c) => {
  const rows = await c.env.DB.prepare(
    `SELECT j.id, j.status, j.error, j.duration_sec, j.output_bytes, j.created_at, json_extract(j.brandbook, '$.format') AS format,
            p.title, p.source_bytes, p.source_duration, j.project_id,
            CASE WHEN p.source_deleted = 0 AND p.created_at > ? THEN 1 ELSE 0 END AS source_ok
       FROM jobs j JOIN projects p ON p.id = j.project_id
      WHERE j.user_id = ? AND (j.output_key IS NULL OR j.output_key NOT LIKE '%.mp3') ORDER BY j.created_at DESC LIMIT 20`,
  ).bind(Date.now() - SOURCE_KEEP_MS, c.get("user").id).all();
  return c.json(rows.results);
});

/** A link that saves the finished file on the phone (Telegram's «Скачать файл» dialog), under a readable name. */
api.get("/jobs/:id/download", async (c) => {
  const job = await getJob(c.env, c.req.param("id"));
  if (!job || job.user_id !== c.get("user").id || job.status !== "done" || !job.output_key) return c.json({ error: "not_found" }, 404);
  const fileName = await jobFileName(c.env, job);
  return c.json({ url: await presign(c.env, job.output_key, "GET", 3600, { download: fileName }), fileName, file: await jobFileInfo(c.env, job) });
});

/** «Отправить в чат»: the bot sends the finished file again, to save it from the chat into the gallery. */
api.post("/jobs/:id/send", async (c) => {
  const user = c.get("user");
  const job = await getJob(c.env, c.req.param("id"));
  if (!job || job.user_id !== user.id || job.status !== "done" || !job.output_key) return c.json({ error: "not_found" }, 404);
  try {
    return c.json({ ok: true, asFile: await sendResultCopy(c.env, job, user.id) });
  } catch {
    return c.json({ error: "send_failed" }, 502);
  }
});

/** «Отменить сборку»: ролик ещё не готов — сборка останавливается, попытка возвращается (Mi 2026-12-21). */
api.post("/jobs/:id/cancel", async (c) => {
  const job = await getJob(c.env, c.req.param("id"));
  if (!job || job.user_id !== c.get("user").id) return c.json({ error: "not_found" }, 404);
  return c.json(await cancelJob(c.env, job));
});

/** Only the settings of a video, for "Пересобрать": one quick database read, no storage calls. */
api.get("/jobs/:id/settings", async (c) => {
  const row = await c.env.DB.prepare(`SELECT brandbook FROM jobs WHERE id = ? AND user_id = ?`).bind(c.req.param("id"), c.get("user").id).first<{ brandbook: string }>();
  if (!row) return c.json({ error: "not_found" }, 404);
  return c.json({ brandbook: JSON.parse(row.brandbook) });
});

api.get("/jobs/:id", async (c) => {
  const job = await getJob(c.env, c.req.param("id"));
  if (!job || job.user_id !== c.get("user").id) return c.json({ error: "not_found" }, 404);
  const downloadUrl = job.status === "done" && job.output_key ? await presign(c.env, job.output_key, "GET", 24 * 3600) : null;
  const project = await c.env.DB.prepare(`SELECT source_key FROM projects WHERE id = ?`).bind(job.project_id).first<{ source_key: string }>();
  const sourceUrl = project && (await c.env.BUCKET.head(project.source_key)) ? await presign(c.env, project.source_key, "GET", 24 * 3600) : null;
  // Отменённая сборка («Отменить сборку») — не ошибка: у неё свой статус.
  const cancelled = job.status === "error" && job.error === JOB_CANCELLED;
  return c.json({ id: job.id, status: cancelled ? "cancelled" : job.status, progress: job.progress ?? null, error: job.status === "error" && !cancelled ? "render_failed" : null,
    // Why it failed: only admins see it on the page (Mi 2026-12-12, «Ошибка 😔» without a reason).
    errorDetail: job.status === "error" && !cancelled && isAdmin(c.env, c.get("user").id) ? job.error ?? null : null, durationSec: job.duration_sec, downloadUrl, sourceUrl,
    file: await jobFileInfo(c.env, job), brandbook: JSON.parse(job.brandbook),
    // How long the build took, from «Собрать» to the finished file: only admins see it (Mi's statistics).
    buildSec: job.status === "done" && isAdmin(c.env, c.get("user").id) ? Math.max(0, Math.round((job.updated_at - job.created_at) / 1000)) : null });
});
