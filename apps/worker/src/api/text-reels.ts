import { numberProject, projectNo } from "../lib/drafts.ts";
import { listMusic, useTrack } from "../lib/music.ts";
import { Hono } from "hono";
import {
  ELEVEN_DEFAULT, ELEVEN_MODELS, elevenTakesSpeed, restSpeed, estimateSeconds, FREE_MP3_SEC, FREE_REEL_SEC, getPreset, MAX_MP3_SEC, parseBrandbook, parseTextReelSpec, patchBrandbook, PHOTO_MOTIONS,
  READING_STYLES, REEL_SECONDS, SHOT_TRANSITIONS, STOCK_THEMES, ttsErrorText, ttsPiece, VoiceRefSchema, parseVoicePrefs, type VoicePrefs, type ApiTtsProvider, type ElevenModel, type Brandbook, type TextReelSpec, type TextStyle,
} from "@montazher/shared";
import type { Env } from "../env.ts";
import { cleanTitle, consumeRender, isAdmin, type UserRow } from "../lib/db.ts";
import { logEvent } from "../lib/events.ts";
import { keys, presign } from "../lib/r2.ts";
import { Telegram } from "../lib/telegram.ts";
import { quranEnabled } from "../lib/quran.ts";
import { textStyleFor } from "../lib/textstyle.ts";
import { addLibraryVoice, cloneHelp, elevenAllowed, elevenLibrary, forgetElevenVoices, LIB_ID, ownVoiceIds, usesEleven, refreshTraining, shortenText, standardVoicePrefs, textReelsEnabled, TextReelError, ttsKeys, voiceCatalog } from "../lib/textreels.ts";

type Ctx = { Bindings: Env; Variables: { user: UserRow } };

/** «Текст в Reels» (trial). Separate routes, so a mistake here cannot break the usual video editing. */
export const textReels = new Hono<Ctx>();

const MAX_MEDIA_BYTES = { image: 40 * 1024 * 1024, video: 400 * 1024 * 1024 } as const;
const MAX_MEDIA_PER_PROJECT = 40;

/** The voice settings also serve «Коран → Reels» (the narrator of the tafsir). */
const VOICE_PATHS = /\/text-reels\/(config|preview|voice-prefs|voices)(\/|$)/;

textReels.use("*", async (c, next) => {
  const id = c.get("user").id;
  if (!textReelsEnabled(c.env, id) && !(quranEnabled(c.env, id) && VOICE_PATHS.test(c.req.path))) return c.json({ error: "not_enabled" }, 403);
  await next();
});

textReels.onError((e, c) => {
  if (e instanceof TextReelError) return c.json({ error: e.code }, e.status);
  console.error("text-reels", e);
  return c.json({ error: "internal", detail: String((e as Error).message ?? e).slice(0, 300) }, 500);
});

/** Everything the page needs to draw its choices. */
textReels.get("/config", async (c) => {
  const user = c.get("user");
  await refreshTraining(c.env, user.id).catch(() => undefined);
  let [catalog, [music], prefs] = await Promise.all([voiceCatalog(c.env, user.id), listMusic(c.env, user.id), loadVoicePrefs(c.env, user.id)]);
  // The chosen voice was added a moment ago and this Worker still remembers the older list: ask ElevenLabs again.
  const chosen = [prefs.voice, prefs.arabicVoice].filter((v) => v?.provider === "elevenlabs");
  if (catalog.providers.elevenlabs && !catalog.elevenError && chosen.some((v) => !catalog.voices.some((x) => x.provider === "elevenlabs" && x.id === v!.id))) {
    forgetElevenVoices();
    catalog = await voiceCatalog(c.env, user.id);
  }
  return c.json({
    ...catalog,
    isAdmin: isAdmin(c.env, user.id),
    styles: Object.entries(READING_STYLES).map(([id, s]) => ({ id, title: s.title })),
    elevenModels: Object.entries(ELEVEN_MODELS).map(([id, title]) => ({ id, title })),
    themes: Object.entries(STOCK_THEMES).map(([id, t]) => ({ id, title: t.title })),
    motions: Object.entries(PHOTO_MOTIONS).map(([id, title]) => ({ id, title })),
    transitions: Object.entries(SHOT_TRANSITIONS).map(([id, title]) => ({ id, title })),
    reelSeconds: REEL_SECONDS.map((s) => ({ sec: s, paid: s > FREE_REEL_SEC })),
    limits: { freeReelSec: FREE_REEL_SEC, freeMp3Sec: FREE_MP3_SEC, maxMp3Sec: MAX_MP3_SEC },
    stock: Boolean(c.env.PIXABAY_API_KEY || c.env.PEXELS_API_KEY),
    stockSources: { pixabay: Boolean(c.env.PIXABAY_API_KEY), pexels: Boolean(c.env.PEXELS_API_KEY) },
    canShorten: Boolean(c.env.ANTHROPIC_API_KEY),
    music: music ? { id: music.id, name: music.name, url: music.url } : null,
    prefs,
  });
});

/** «Настройки → Голос»: the voice settings the user set once. */
export async function loadVoicePrefs(env: Env, userId: number): Promise<VoicePrefs & { saved: boolean }> {
  const row = await env.DB.prepare(`SELECT voice_prefs FROM users WHERE id = ?`).bind(userId).first<{ voice_prefs: string | null }>();
  // Never set: the standard narrator, as if chosen (when the bot has that voice).
  if (!row?.voice_prefs) {
    const std = await standardVoicePrefs(env, userId).catch(() => parseVoicePrefs(null));
    return { ...std, saved: std.voice !== null };
  }
  try { return { ...parseVoicePrefs(JSON.parse(row.voice_prefs)), saved: true }; } catch { return { ...parseVoicePrefs(null), saved: false }; }
}

textReels.get("/voice-prefs", async (c) => c.json(await loadVoicePrefs(c.env, c.get("user").id)));

textReels.put("/voice-prefs", async (c) => {
  const user = c.get("user");
  const body = await c.req.json().catch(() => null);
  let prefs: VoicePrefs;
  try { prefs = parseVoicePrefs(body, true); } catch (e) { return c.json({ error: "bad_prefs", detail: String((e as Error).message).slice(0, 200) }, 400); }
  if (usesEleven(prefs.voice, prefs.arabicVoice) && !elevenAllowed(c.env, user.id)) throw new TextReelError("eleven_closed", 403);
  // An own voice must be one of this user's voices.
  for (const v of [prefs.voice, prefs.arabicVoice]) {
    if (v?.provider !== "own") continue;
    const mine = await c.env.DB.prepare(`SELECT id FROM voices WHERE id = ? AND user_id = ? AND status != 'deleted'`).bind(v.id, user.id).first();
    if (!mine) return c.json({ error: "bad_prefs", detail: "voice" }, 400);
  }
  await c.env.DB.prepare(`UPDATE users SET voice_prefs = ? WHERE id = ?`).bind(JSON.stringify(prefs), user.id).run();
  await logEvent(c.env, user.id, "voice_prefs", { detail: { provider: prefs.voice?.provider ?? null } });
  return c.json({ ...prefs, saved: true });
});

function safeName(v?: string) {
  try { return (v ? decodeURIComponent(v) : "Мой трек").slice(0, 80); } catch { return "Мой трек"; }
}

/** Step 1: the text. «Как есть» only counts the length; «Сократить» asks the model and returns a draft to check. */
textReels.post("/prepare", async (c) => {
  const b = await c.req.json<{ text?: string; mode?: string; task?: string; targetSec?: number; language?: string; speed?: number }>().catch(() => ({} as never));
  const text = String(b.text ?? "").trim();
  if (!text) return c.json({ error: "empty" }, 400);
  if (text.length > 60_000) return c.json({ error: "too_long" }, 400);
  const targetSec = Math.min(MAX_MP3_SEC, Math.max(5, Number(b.targetSec) || 60));
  const language = ["ru", "ar", "en"].includes(String(b.language)) ? String(b.language) : "ru";
  let out = text;
  if (b.mode === "shorten") {
    if (!c.env.ANTHROPIC_API_KEY) return c.json({ error: "no_ai" }, 409);
    out = await shortenText(c.env, text, String(b.task ?? ""), targetSec, language);
    await logEvent(c.env, c.get("user").id, "text_prepare", { detail: { chars: text.length, out: out.length, targetSec } });
  }
  return c.json({ text: out, estSec: estimateSeconds(out, Number(b.speed) || 1) });
});

/**
 * Listen to a voice before choosing it: a short phrase, kept in storage so the same preview is paid for once.
 * The store is shared by all users (просьба Mi 2026-12-12: образец, раз прослушанный, больше не заказываем у сервиса);
 * the key holds only what changes the sound (see previewKeyParts).
 */
textReels.post("/preview", async (c) => {
  const b = await c.req.json<{ voice?: unknown; style?: string; elevenModel?: string; language?: string; text?: string; speed?: number }>().catch(() => ({} as never));
  const voice = VoiceRefSchema.parse(b.voice);
  if (usesEleven(voice) && !elevenAllowed(c.env, c.get("user").id)) throw new TextReelError("eleven_closed", 403);
  const style = (b.style && b.style in READING_STYLES ? b.style : "calm") as keyof typeof READING_STYLES;
  const model = (b.elevenModel && b.elevenModel in ELEVEN_MODELS ? b.elevenModel : ELEVEN_DEFAULT) as keyof typeof ELEVEN_MODELS;
  const sample = String(b.text ?? "").trim().slice(0, 220) || SAMPLE[(b.language as keyof typeof SAMPLE) ?? "ru"] || SAMPLE.ru;
  const speed = previewSpeed(b.speed);
  const hash = await sha(previewKeyParts(voice.provider, voice.id, style, model, speed, sample));
  const key = keys.voicePreview(hash);
  if (!(await c.env.BUCKET.head(key))) {
    let provider = voice.provider as ApiTtsProvider;
    let id = voice.id;
    if (voice.provider === "own") {
      const spec = { voice, arabicVoice: null } as unknown as TextReelSpec;
      id = (await ownVoiceIds(c.env, c.get("user").id, spec))[voice.id]!;
      provider = "elevenlabs";
    }
    try {
      const out = await ttsPiece(provider, id, sample, { style, speed, elevenModel: model, arabic: /[؀-ۿ]/.test(sample), keys: ttsKeys(c.env), signal: AbortSignal.timeout(60_000) });
      await c.env.BUCKET.put(key, out.audio, { httpMetadata: { contentType: out.format === "wav" ? "audio/wav" : "audio/mpeg" } });
    } catch (e) {
      console.error("preview failed", e);
      return c.json({ error: "preview_failed", detail: ttsErrorText(provider, e).slice(0, 200) }, 502);
    }
  }
  // The speed the service did not do itself is done by the player, as in the reel.
  return c.json({ url: await presign(c.env, key, "GET", 3600), rate: restSpeed(usesEleven(voice) ? "elevenlabs" : (voice.provider as ApiTtsProvider), model, speed) });
});

/** Preview speed: the settings slider (0.7–1.3, step 0.05); anything else is 1. */
export function previewSpeed(x: unknown): number {
  const n = Number(x);
  return Number.isFinite(n) && n > 0 ? Math.round(Math.min(1.3, Math.max(0.7, n)) * 20) / 20 : 1;
}

/**
 * What makes two previews sound the same: the ElevenLabs model only matters for ElevenLabs and own voices,
 * the reading manner not for Google (Chirp 3 HD takes no style), the speed not for ElevenLabs v3/v4. So switching the model does not re-order a Gemini sample.
 */
export function previewKeyParts(provider: string, id: string, style: string, model: string, speed: number, sample: string): string {
  const eleven = provider === "elevenlabs" || provider === "own";
  return `${provider}|${id}|${provider === "google" ? "-" : style}|${eleven ? model : "-"}|${(eleven && !elevenTakesSpeed(model as ElevenModel) ? 1 : speed).toFixed(2)}|${sample}`;
}

const SAMPLE = {
  ru: "Пророк, мир ему и благословение, сказал: «Лучший из вас тот, кто изучает Коран и обучает ему других».",
  ar: "قال رسول الله صلى الله عليه وسلم: خيركم من تعلم القرآن وعلمه.",
  en: "The Prophet, peace be upon him, said: the best of you are those who learn the Quran and teach it.",
};

async function sha(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].slice(0, 16).map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** A text project (made at the first picture or at «Собрать»). */
async function ensureProject(env: Env, userId: number, projectId: string | undefined, title?: string): Promise<string> {
  if (projectId) {
    const p = await env.DB.prepare(`SELECT id FROM projects WHERE id = ? AND user_id = ? AND kind = 'text'`).bind(projectId, userId).first();
    if (!p) throw new TextReelError("not_found", 404);
    if (title) await env.DB.prepare(`UPDATE projects SET title = ? WHERE id = ?`).bind(cleanTitle(title), projectId).run();
    return projectId;
  }
  const id = crypto.randomUUID();
  // The made video (voice + pictures) is small and already a working copy, so it is never replaced.
  await env.DB.prepare(`INSERT INTO projects (id, user_id, source_key, title, kind, source_compact, created_at) VALUES (?, ?, ?, ?, 'text', 1, ?)`)
    .bind(id, userId, keys.source(userId, id), cleanTitle(title), Date.now()).run();
  return id;
}

const MAX_DRAFT_BYTES = 200_000;

/**
 * «Сохранить черновик»: everything on the page (text, voice, pictures already uploaded, music choice) is kept on the project,
 * so it can be finished and built later. Nothing is charged. The draft is only page settings, never sent to FFmpeg.
 */
textReels.put("/draft", async (c) => {
  const user = c.get("user");
  const b = await c.req.json<{ projectId?: string; title?: string; form?: unknown }>().catch(() => ({} as never));
  if (!b.form || typeof b.form !== "object" || Array.isArray(b.form)) return c.json({ error: "bad_draft" }, 400);
  const json = JSON.stringify(b.form);
  if (json.length > MAX_DRAFT_BYTES) return c.json({ error: "too_long" }, 400);
  const projectId = await ensureProject(c.env, user.id, b.projectId, b.title);
  const now = Date.now();
  await c.env.DB.prepare(`UPDATE projects SET draft = ?, draft_at = ? WHERE id = ? AND user_id = ?`).bind(json, now, projectId, user.id).run();
  return c.json({ projectId, savedAt: now });
});

/** A text project for the page: its draft (if saved), its newest version and its pictures. */
textReels.get("/projects/:id", async (c) => {
  const user = c.get("user");
  const p = await c.env.DB.prepare(`SELECT id, title, draft, draft_at FROM projects WHERE id = ? AND user_id = ? AND kind = 'text'`)
    .bind(c.req.param("id"), user.id).first<{ id: string; title: string | null; draft: string | null; draft_at: number | null }>();
  if (!p) return c.json({ error: "not_found" }, 404);
  const last = await c.env.DB.prepare(`SELECT id FROM jobs WHERE project_id = ? AND text_spec IS NOT NULL ORDER BY created_at DESC LIMIT 1`).bind(p.id).first<{ id: string }>();
  let draft: unknown = null;
  try { draft = p.draft ? JSON.parse(p.draft) : null; } catch {}
  return c.json({ id: p.id, title: p.title, draft, draftAt: p.draft_at, lastJobId: last?.id ?? null });
});

/** Upload one own photo or video: the app sends the file straight to storage. */
textReels.post("/media", async (c) => {
  const user = c.get("user");
  const b = await c.req.json<{ projectId?: string; size?: number; type?: string; name?: string }>().catch(() => ({} as never));
  const type = b.type === "video" ? "video" : b.type === "image" ? "image" : null;
  if (!type) return c.json({ error: "bad_type" }, 400);
  const size = Number(b.size);
  if (!(size > 0) || size > MAX_MEDIA_BYTES[type]) return c.json({ error: "bad_size", maxBytes: MAX_MEDIA_BYTES[type] }, 400);
  const projectId = await ensureProject(c.env, user.id, b.projectId);
  const n = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM text_media WHERE project_id = ?`).bind(projectId).first<{ n: number }>();
  if ((n?.n ?? 0) >= MAX_MEDIA_PER_PROJECT) return c.json({ error: "too_many_media" }, 400);
  const id = crypto.randomUUID();
  const key = keys.textMedia(user.id, projectId, id);
  await c.env.DB.prepare(`INSERT INTO text_media (id, project_id, user_id, key, type, name, bytes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id, projectId, user.id, key, type, String(b.name ?? "").slice(0, 80) || null, Math.round(size), Date.now()).run();
  return c.json({ projectId, id, uploadUrl: await presign(c.env, key, "PUT", 3600) });
});

textReels.get("/projects/:id/media", async (c) => {
  const rows = await c.env.DB.prepare(`SELECT id, key, type, name, bytes FROM text_media WHERE project_id = ? AND user_id = ? ORDER BY created_at`)
    .bind(c.req.param("id"), c.get("user").id).all<{ id: string; key: string; type: string; name: string | null; bytes: number }>();
  const out = [];
  for (const r of rows.results ?? []) out.push({ id: r.id, type: r.type, name: r.name, bytes: r.bytes, url: await presign(c.env, r.key, "GET", 3600) });
  return c.json(out);
});

textReels.delete("/media/:id", async (c) => {
  const row = await c.env.DB.prepare(`SELECT key FROM text_media WHERE id = ? AND user_id = ?`).bind(c.req.param("id"), c.get("user").id).first<{ key: string }>();
  if (row) {
    await c.env.BUCKET.delete(row.key);
    await c.env.DB.prepare(`DELETE FROM text_media WHERE id = ?`).bind(c.req.param("id")).run();
  }
  return c.json({ ok: true });
});

/** «Собрать»: one render is charged as for a video (admins: free); the job goes to the queue. */
textReels.post("/render", async (c) => {
  const user = c.get("user");
  const body = await c.req.json<{
    projectId?: string; title?: string; spec?: unknown; presetId?: string; format?: string; titleText?: string;
    subtitles?: { enabled?: boolean; positionY?: number; sizePx?: number };
    music?: { on?: boolean; trackId?: string; startSec?: number; endSec?: number; levelLufs?: number };
    motion?: boolean; emoji?: boolean; color?: string;
    /** The subtitle look from the font panel; saved for the user. */
    textStyle?: unknown;
  }>();
  let spec: TextReelSpec;
  try { spec = parseTextReelSpec(body.spec); } catch (e) { return c.json({ error: "bad_spec", detail: String((e as Error).message).slice(0, 300) }, 400); }
  const est = estimateSeconds(spec.text, spec.speed, spec.pauseSec);
  if (est > MAX_MP3_SEC) return c.json({ error: "too_long" }, 400);
  // Paid limits are only marked for now: everything is free during the trial.
  if (usesEleven(spec.voice, spec.arabicVoice)) await ownVoiceIds(c.env, user.id, spec);

  // «Моя музыка»: the newest track of the collection (or the one the page names), remembered for this video.
  const myTrackId = body.music?.on
    ? await useTrack(c.env, user.id, typeof body.music.trackId === "string" ? body.music.trackId : undefined, Number(body.music.startSec) || 0, Number(body.music.endSec) || 0).catch(() => undefined)
    : undefined;
  const brandbook = textBrandbook({ ...body, music: body.music && { ...body.music, on: Boolean(body.music.on && myTrackId), trackId: myTrackId } }, spec,
    await textStyleFor(c.env, user.id, body.textStyle));
  const projectId = await ensureProject(c.env, user.id, body.projectId, body.title);
  const paidWith = await consumeRender(c.env, user.id);
  if (!paidWith) {
    await logEvent(c.env, user.id, "no_quota", { ok: false, projectId, detail: { via: "text_reels" } });
    return c.json({ error: "no_quota" }, 402);
  }
  const jobId = crypto.randomUUID();
  const now = Date.now();
  const m = await Telegram.from(c.env).sendMessage(user.id, "⏳ В очереди на озвучку…").catch(() => null);
  await c.env.DB.prepare(
    `INSERT INTO jobs (id, project_id, user_id, chat_id, status, brandbook, paid_with, status_message_id, output_key, text_spec, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'queued', ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(jobId, projectId, user.id, user.id, JSON.stringify(brandbook), paidWith, m?.message_id ?? null,
    spec.output === "mp3" ? keys.outputMp3(user.id, jobId) : null, JSON.stringify(spec), now, now).run();
  const num = await numberProject(c.env, user.id, "text", projectId);
  // The built version now holds these settings, so the draft is done.
  await c.env.DB.prepare(`UPDATE projects SET draft = NULL, draft_at = NULL WHERE id = ?`).bind(projectId).run();
  await c.env.RENDER_QUEUE.send({ jobId });
  await logEvent(c.env, user.id, "render_start", { projectId, jobId, detail: { via: "text_reels", output: spec.output, voice: `${spec.voice.provider}:${spec.voice.id}`, estSec: est } });
  return c.json({ jobId, projectId, no: projectNo(num, "text"), estSec: est });
});

/** The style of a text reel: a preset's subtitles, with what the page chose. No pause cutting, no camera zoom: the pictures move by themselves. */
export function textBrandbook(body: {
  presetId?: string; format?: string; titleText?: string;
  subtitles?: { enabled?: boolean; positionY?: number; sizePx?: number };
  music?: { on?: boolean; trackId?: string; startSec?: number; endSec?: number; levelLufs?: number }; motion?: boolean; emoji?: boolean; color?: string;
}, spec: TextReelSpec, style?: TextStyle | null): Brandbook {
  const preset = (body.presetId && getPreset(body.presetId)?.brandbook) || parseBrandbook({});
  // The user's own subtitle look wins over the preset's.
  const base = style ? patchBrandbook(preset, { subtitles: style }) : preset;
  const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined);
  const music = body.music?.on
    ? { trackId: "mine", ...(body.music.trackId ? { myTrackId: body.music.trackId } : {}), mode: "ducking", startSec: num(body.music.startSec, 0, 1200) ?? 0, endSec: num(body.music.endSec, 0, 1200) ?? 0, levelLufs: num(body.music.levelLufs, -40, -14) ?? -24 }
    : { trackId: "none" };
  if (music.trackId === "mine" && (music as { endSec: number }).endSec > 0 && (music as { endSec: number }).endSec - (music as { startSec: number }).startSec < 1) (music as { endSec: number }).endSec = 0;
  const pos = num(body.subtitles?.positionY, 0.1, 0.95);
  const size = num(body.subtitles?.sizePx, 36, 140);
  return patchBrandbook(base, {
    name: "Текст в Reels",
    ...(body.format ? { format: body.format } : {}),
    cuts: { removePauses: false, zoom: { mode: "none" } },
    speech: { language: spec.language, translate: false, voice: "none" },
    subtitles: { enabled: body.subtitles?.enabled !== false, ...(pos !== undefined ? { positionY: pos } : {}), ...(size !== undefined ? { sizePx: Math.round(size) } : {}),
      // Arabic has no capital letters, and uppercase Russian next to Arabic reads badly.
      ...(spec.language === "ar" ? { uppercase: false } : {}) },
    audio: { music, cleanVoice: false },
    overlay: { titleCard: { text: String(body.titleText ?? "").slice(0, 80) } }, // the logo comes from «Настройки → Логотип»
    extras: { emoji: Boolean(body.emoji), sfx: false, broll: false },
    motion: { enabled: Boolean(body.motion) },
    look: { color: ["none", "warm", "cool", "cinema", "vivid", "bw", "vintage"].includes(String(body.color)) ? body.color : "none", background: "none", face: false, transitions: "none" },
  });
}

/** The user's text reels and MP3s, newest first. */
textReels.get("/jobs", async (c) => {
  const rows = await c.env.DB.prepare(
    `SELECT j.id, j.status, j.error, j.duration_sec, j.output_bytes, j.output_key, j.created_at, j.project_id, p.title, json_extract(j.text_spec, '$.output') AS output
       FROM jobs j JOIN projects p ON p.id = j.project_id
      WHERE j.user_id = ? AND j.text_spec IS NOT NULL AND json_extract(j.text_spec, '$.quran') IS NULL ORDER BY j.created_at DESC LIMIT 30`,
  ).bind(c.get("user").id).all<{ id: string; status: string; output_key: string | null; [k: string]: unknown }>();
  const out = [];
  for (const r of rows.results ?? []) {
    const key = r.status === "done" ? r.output_key ?? keys.output(c.get("user").id, r.id) : null;
    out.push({ ...r, output_key: undefined, url: key ? await presign(c.env, key, "GET", 24 * 3600) : null });
  }
  return c.json(out);
});

/** The settings a text job was made with, to make it again with changes. */
textReels.get("/jobs/:id", async (c) => {
  const row = await c.env.DB.prepare(`SELECT text_spec, brandbook, project_id FROM jobs WHERE id = ? AND user_id = ? AND text_spec IS NOT NULL`)
    .bind(c.req.param("id"), c.get("user").id).first<{ text_spec: string; brandbook: string; project_id: string }>();
  if (!row) return c.json({ error: "not_found" }, 404);
  return c.json({ spec: JSON.parse(row.text_spec), brandbook: JSON.parse(row.brandbook), projectId: row.project_id });
});

/** «Найти голос в ElevenLabs»: Russian or Arabic voices of the library, their samples and «Добавить». */
textReels.get("/voices/library", async (c) => {
  if (!elevenAllowed(c.env, c.get("user").id)) throw new TextReelError("eleven_closed", 403);
  if (!c.env.ELEVENLABS_API_KEY) return c.json({ error: "no_eleven", detail: "Ключ ElevenLabs ещё не добавлен." }, 409);
  const q = c.req.query();
  try {
    return c.json(await elevenLibrary(c.env, {
      lang: q.lang === "ar" ? "ar" : "ru", gender: q.gender === "female" ? "female" : "male", calm: q.calm === "1", search: String(q.search ?? "").trim().slice(0, 60),
      page: Math.min(200, Math.max(0, Math.floor(Number(q.page)) || 0)),
    }));
  } catch (e) {
    console.error("eleven library", e);
    return c.json({ error: "library_failed", detail: ttsErrorText("elevenlabs", e).slice(0, 200) }, 502);
  }
});

textReels.post("/voices/library", async (c) => {
  if (!elevenAllowed(c.env, c.get("user").id)) throw new TextReelError("eleven_closed", 403);
  if (!c.env.ELEVENLABS_API_KEY) return c.json({ error: "no_eleven", detail: "Ключ ElevenLabs ещё не добавлен." }, 409);
  const b = await c.req.json<{ id?: unknown; owner?: unknown; name?: unknown }>().catch(() => ({} as never));
  if (!LIB_ID.test(String(b.id ?? "")) || !LIB_ID.test(String(b.owner ?? ""))) return c.json({ error: "bad_request" }, 400);
  try {
    return c.json({ id: await addLibraryVoice(c.env, String(b.owner), String(b.id), cleanTitle(typeof b.name === "string" ? b.name : undefined) ?? "Голос") });
  } catch (e) {
    console.error("eleven add", e);
    return c.json({ error: "library_failed", detail: ttsErrorText("elevenlabs", e).slice(0, 200) }, 502);
  }
});

/** Start recording an own voice: the bot asks for voice messages. */
textReels.post("/voices", async (c) => {
  const user = c.get("user");
  if (!elevenAllowed(c.env, user.id)) throw new TextReelError("eleven_closed", 403);
  const b = await c.req.json<{ name?: string; kind?: string }>().catch(() => ({} as never));
  const kind = b.kind === "pro" ? "pro" : "quick";
  const name = cleanTitle(b.name) ?? "Мой голос";
  await c.env.DB.prepare(`UPDATE voices SET status = 'deleted', updated_at = ? WHERE user_id = ? AND status = 'recording'`).bind(Date.now(), user.id).run();
  const id = crypto.randomUUID();
  await c.env.DB.prepare(`INSERT INTO voices (id, user_id, name, kind, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'recording', ?, ?)`)
    .bind(id, user.id, name, kind, Date.now(), Date.now()).run();
  await Telegram.from(c.env).sendMessage(user.id, cloneHelp(kind), [[{ text: "✖️ Отменить", callback_data: `vc:${id}:no` }]]);
  await logEvent(c.env, user.id, "voice_clone_start", { detail: { kind } });
  return c.json({ id, kind });
});

textReels.delete("/voices/:id", async (c) => {
  const user = c.get("user");
  const v = await c.env.DB.prepare(`SELECT provider_voice_id FROM voices WHERE id = ? AND user_id = ?`).bind(c.req.param("id"), user.id).first<{ provider_voice_id: string | null }>();
  if (!v) return c.json({ ok: true });
  if (v.provider_voice_id && c.env.ELEVENLABS_API_KEY) {
    await fetch(`https://api.elevenlabs.io/v1/voices/${encodeURIComponent(v.provider_voice_id)}`, { method: "DELETE", headers: { "xi-api-key": c.env.ELEVENLABS_API_KEY } }).catch(() => undefined);
  }
  await c.env.DB.prepare(`UPDATE voices SET status = 'deleted', updated_at = ? WHERE id = ?`).bind(Date.now(), c.req.param("id")).run();
  return c.json({ ok: true });
});
