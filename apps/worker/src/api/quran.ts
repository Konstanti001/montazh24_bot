import { Hono } from "hono";
import {
  checkRanges, MAX_QURAN_AYAHS, parseTextReelSpec, patchBrandbook, QURAN_RECITERS, QURAN_TAFSIRS, QURAN_TRANSLATIONS, quranEstimateSec,
  SHOT_TRANSITIONS, STOCK_THEMES, SURAH_AYAHS, SURAH_NAMES, PHOTO_MOTIONS,
  type Brandbook, type QuranAyah, type QuranTafsir, type QuranTranslation, type TextReelSpec, type TextStyle,
} from "@montazher/shared";
import type { Env } from "../env.ts";
import { cleanTitle, consumeRender, isAdmin, type UserRow } from "../lib/db.ts";
import { logEvent } from "../lib/events.ts";
import { fetchAyahs, fetchTafsir, qfCheck, qfConfigured, QuranError, quranEnabled } from "../lib/quran.ts";
import { keys } from "../lib/r2.ts";
import { Telegram } from "../lib/telegram.ts";
import { getTextStyle, listMyLooks } from "../lib/textstyle.ts";
import { textBrandbook } from "./text-reels.ts";

type Ctx = { Bindings: Env; Variables: { user: UserRow } };

/**
 * «Коран → Reels» (trial). The ayahs, translations and tafsirs come from the source as they are;
 * nothing here writes or changes them. The job is a text reel whose voice is the reciter.
 */
export const quran = new Hono<Ctx>();

quran.use("*", async (c, next) => {
  if (!quranEnabled(c.env, c.get("user").id)) return c.json({ error: "not_enabled" }, 403);
  await next();
});

quran.onError((e, c) => {
  if (e instanceof QuranError) return c.json({ error: e.code, detail: e.message !== e.code ? e.message : undefined }, e.status);
  console.error("quran", e);
  return c.json({ error: "internal", detail: String((e as Error).message ?? e).slice(0, 300) }, 500);
});

quran.get("/config", async (c) => {
  const user = c.get("user");
  const looks = await listMyLooks(c.env, user.id);
  return c.json({
    surahs: SURAH_NAMES.map((name, i) => ({ n: i + 1, name, ayahs: SURAH_AYAHS[i] })),
    reciters: Object.entries(QURAN_RECITERS).map(([id, title]) => ({ id, title })),
    translations: Object.entries(QURAN_TRANSLATIONS).map(([id, t]) => ({ id, title: t.title, lang: t.lang })),
    tafsirs: Object.entries(QURAN_TAFSIRS).map(([id, t]) => ({ id, title: t.title, lang: t.lang })),
    themes: Object.entries(STOCK_THEMES).map(([id, t]) => ({ id, title: t.title })),
    motions: Object.entries(PHOTO_MOTIONS).map(([id, title]) => ({ id, title })),
    transitions: Object.entries(SHOT_TRANSITIONS).map(([id, title]) => ({ id, title })),
    looks: looks.map((l) => ({ id: l.id, name: l.name })),
    maxAyahs: MAX_QURAN_AYAHS,
    stock: Boolean(c.env.PIXABAY_API_KEY || c.env.PEXELS_API_KEY),
    isAdmin: isAdmin(c.env, user.id),
    qf: qfConfigured(c.env),
  });
});

function readChoice(b: { ranges?: unknown; translation?: unknown; basmala?: unknown }) {
  const r = checkRanges(b.ranges);
  if (!r.ok) throw new QuranError("bad_ranges", 400, r.error);
  const translation = (typeof b.translation === "string" && b.translation in QURAN_TRANSLATIONS ? b.translation : "ru.kuliev") as QuranTranslation;
  return { ranges: r.ranges, translation, basmala: b.basmala === true };
}

/** The chosen ayahs with their translation, to read before building. */
quran.post("/ayahs", async (c) => {
  const b = await c.req.json<{ ranges?: unknown; translation?: unknown; basmala?: unknown }>().catch(() => ({}));
  const ch = readChoice(b);
  const ayahs = await fetchAyahs(ch.ranges, ch.translation, ch.basmala);
  return c.json({ ayahs, estSec: Math.round(quranEstimateSec(ayahs)) });
});

/** One tafsir for one ayah. */
quran.get("/tafsir", async (c) => {
  const slug = c.req.query("slug") ?? "";
  const m = (c.req.query("key") ?? "").match(/^(\d{1,3}):(\d{1,3})$/);
  if (!(slug in QURAN_TAFSIRS) || !m) return c.json({ error: "bad_request" }, 400);
  const s = Number(m[1]), a = Number(m[2]);
  if (s < 1 || s > 114 || a < 1 || a > SURAH_AYAHS[s - 1]!) return c.json({ error: "bad_request" }, 400);
  const text = await fetchTafsir(slug as QuranTafsir, s, a);
  return c.json({ key: `${s}:${a}`, slug, title: QURAN_TAFSIRS[slug as QuranTafsir].title, lang: QURAN_TAFSIRS[slug as QuranTafsir].lang, text });
});

/** Admin: does the Quran.Foundation key work? */
quran.get("/qf-check", async (c) => {
  if (!isAdmin(c.env, c.get("user").id)) return c.json({ error: "forbidden" }, 403);
  if (!qfConfigured(c.env)) return c.json({ ok: false, detail: "Ключ не добавлен (QF_CLIENT_ID, QF_CLIENT_SECRET)" });
  return c.json(await qfCheck(c.env));
});

/** «Собрать»: one render is charged as for a video (admins: free); the job goes to the queue. */
quran.post("/render", async (c) => {
  const user = c.get("user");
  const body = await c.req.json<{
    ranges?: unknown; translation?: unknown; basmala?: unknown; reciter?: unknown; output?: unknown; title?: unknown;
    visuals?: { stock?: boolean; themes?: unknown; query?: unknown; noPeople?: boolean; motion?: unknown; transition?: unknown; shotSec?: unknown };
    format?: string; titleText?: string; useLogo?: boolean; color?: string; lookId?: unknown;
    subtitles?: { enabled?: boolean; positionY?: number };
  }>().catch(() => ({} as never));
  const ch = readChoice(body);
  const reciter = typeof body.reciter === "string" && body.reciter in QURAN_RECITERS ? body.reciter : "ar.alafasy";
  const ayahs = await fetchAyahs(ch.ranges, ch.translation, ch.basmala);
  const output = body.output === "mp3" ? "mp3" : "reel";
  const name = cleanTitle(body.title) ?? quranTitle(ayahs);
  const v = body.visuals ?? {};
  let spec: TextReelSpec;
  try {
    spec = parseTextReelSpec({
      // The text is kept for the job list and the title; the reciter's audio is what is heard.
      text: ayahs.map((a) => a.ar).join("\n").slice(0, 60_000),
      output, language: "ar", arabicApart: false,
      voice: { provider: "openai", id: "alloy" }, // not used: the reciter is the voice
      title: name.slice(0, 80),
      visuals: {
        own: false, stock: v.stock !== false, themes: Array.isArray(v.themes) ? v.themes.slice(0, 6) : ["nature", "sky"],
        query: typeof v.query === "string" ? v.query.slice(0, 80) : "", noPeople: v.noPeople !== false,
        motion: v.motion ?? "mix", transition: v.transition ?? "fade", shotSec: Number(v.shotSec) || 5, shuffle: false,
      },
      quran: { reciter, translation: ch.translation, basmala: ch.basmala, ranges: ch.ranges, ayahs },
    });
  } catch (e) {
    return c.json({ error: "bad_spec", detail: String((e as Error).message).slice(0, 300) }, 400);
  }
  const style = await lookFor(c.env, user.id, body.lookId);
  const brandbook = quranBrandbook(textBrandbook({ format: body.format, titleText: body.titleText, useLogo: body.useLogo, color: body.color, subtitles: body.subtitles }, spec, style), ch.translation);

  const paidWith = await consumeRender(c.env, user.id);
  if (!paidWith) {
    await logEvent(c.env, user.id, "no_quota", { ok: false, detail: { via: "quran" } });
    return c.json({ error: "no_quota" }, 402);
  }
  // The made video (recitation + pictures) is small and already a working copy, so it is never replaced.
  const projectId = crypto.randomUUID();
  await c.env.DB.prepare(`INSERT INTO projects (id, user_id, source_key, title, kind, source_compact, created_at) VALUES (?, ?, ?, ?, 'quran', 1, ?)`)
    .bind(projectId, user.id, keys.source(user.id, projectId), name, Date.now()).run();
  const jobId = crypto.randomUUID();
  const now = Date.now();
  const m = await Telegram.from(c.env).sendMessage(user.id, "⏳ В очереди: собираю чтение аятов…").catch(() => null);
  await c.env.DB.prepare(
    `INSERT INTO jobs (id, project_id, user_id, chat_id, status, brandbook, paid_with, status_message_id, output_key, text_spec, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'queued', ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(jobId, projectId, user.id, user.id, JSON.stringify(brandbook), paidWith, m?.message_id ?? null,
    output === "mp3" ? keys.outputMp3(user.id, jobId) : null, JSON.stringify(spec), now, now).run();
  await c.env.RENDER_QUEUE.send({ jobId });
  await logEvent(c.env, user.id, "render_start", { projectId, jobId, detail: { via: "quran", output, reciter, ayahs: ayahs.length, translation: ch.translation } });
  return c.json({ jobId, projectId, estSec: Math.round(quranEstimateSec(ayahs)) });
});

/** «2:255» or «2:1–5» or «2:1–5 +1» for several fragments. */
export function quranTitle(ayahs: QuranAyah[]): string {
  const real = ayahs.filter((a, i) => !(i === 0 && a.key === "1:1" && ayahs.length > 1 && ayahs[1]!.key !== "1:2"));
  const first = real[0]!, last = real[real.length - 1]!;
  const [s1] = first.key.split(":");
  const [s2, a2] = last.key.split(":");
  const range = first.key === last.key ? first.key : s1 === s2 ? `${first.key}–${a2}` : `${first.key} – ${last.key}`;
  return `Коран ${range}`;
}

/** A saved look of «Мои стили» (for example one named «Коран»), or the user's usual look. Nothing is saved here. */
async function lookFor(env: Env, userId: number, lookId: unknown): Promise<TextStyle | null> {
  if (typeof lookId === "string" && lookId) {
    const look = (await listMyLooks(env, userId)).find((l) => l.id === lookId);
    if (look) return look.style;
  }
  return getTextStyle(env, userId);
}

/**
 * The style of a Quran reel on top of the text reel style: the ayah is shown in parts (one part at a time,
 * no word highlight, since the timing is per ayah), no capitals, no AI extras; the translation comes ready.
 */
export function quranBrandbook(b: Brandbook, translation: QuranTranslation): Brandbook {
  return patchBrandbook(b, {
    name: "Коран → Reels",
    speech: { language: "ar", translate: false, voice: "none", ...(QURAN_TRANSLATIONS[translation].lang ? { translateTo: QURAN_TRANSLATIONS[translation].lang } : {}) },
    subtitles: { wordsOnScreen: 1, popActiveWord: false, activeWordColor: b.subtitles.color, uppercase: false },
    extras: { emoji: false, sfx: false, broll: false },
    motion: { enabled: false },
    audio: { music: { trackId: "none" }, cleanVoice: false },
  });
}
