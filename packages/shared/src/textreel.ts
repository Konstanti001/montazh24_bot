import { z } from "zod";
import type { Word } from "./jobs.ts";
import { EVERY_MAX } from "./shot-every.ts";
import { isStockUrl, STOCK_SOURCE_IDS } from "./stock.ts";
import { PlacedFrameSchema, REEL_PLACED, RefusedSchema } from "./placed-frames.ts";
import { QuranPartSchema } from "./quran.ts";
import { hasMarks, holdTones, plainSay, serviceText, splitPauses } from "./say.ts";

/**
 * «Текст в Reels»: a text is voiced, and either a vertical video is built around the voice
 * (own photos and videos, stock shots, subtitles, music) or only an MP3 is made.
 * Everything here is a closed list or a clamped number, so nothing typed by a user reaches FFmpeg as a command.
 */

export const TTS_PROVIDERS = ["openai", "elevenlabs", "gemini", "google", "own"] as const;
export type TtsProvider = (typeof TTS_PROVIDERS)[number];
/** A service that voices the text itself (own voices are ElevenLabs clones). */
export type ApiTtsProvider = Exclude<TtsProvider, "own">;

/** How the text is read. Each provider gets its own way of saying it (prompt, settings or style line). */
export const READING_STYLES = {
  calm: { title: "Спокойно", en: "Calm, unhurried and even, with natural pauses between sentences." },
  soft: { title: "Мягко и тепло", en: "Soft, warm and gentle, like talking to a close person." },
  solemn: { title: "Торжественно", en: "Solemn and respectful, slow and clear, like reading an important religious text." },
  announcer: { title: "Как диктор", en: "Like a professional news announcer: clear, confident, even pace." },
  story: { title: "Как рассказчик", en: "Like a storyteller: expressive, engaging, with emotion where the text calls for it." },
  lively: { title: "Бодро", en: "Lively and energetic, upbeat, a little faster than usual." },
} as const;
export type ReadingStyle = keyof typeof READING_STYLES;
export const READING_STYLE_IDS = Object.keys(READING_STYLES) as [ReadingStyle, ...ReadingStyle[]];

/** ElevenLabs voice settings for each reading style. */
export const ELEVEN_STYLE: Record<ReadingStyle, { stability: number; similarity_boost: number; style: number }> = {
  calm: { stability: 0.7, similarity_boost: 0.8, style: 0 },
  soft: { stability: 0.6, similarity_boost: 0.8, style: 0.15 },
  solemn: { stability: 0.75, similarity_boost: 0.8, style: 0.25 },
  announcer: { stability: 0.8, similarity_boost: 0.8, style: 0 },
  story: { stability: 0.4, similarity_boost: 0.8, style: 0.45 },
  lively: { stability: 0.35, similarity_boost: 0.8, style: 0.55 },
};

/** ElevenLabs models, the best one first (elevenlabs.io/docs/overview/models, checked 2026-12-22). */
export const ELEVEN_MODELS = {
  eleven_v4: "v4: самая качественная",
  eleven_v4_turbo: "v4 Turbo: в 2 раза дешевле",
  eleven_v3: "v3: прошлое поколение, выразительная",
  eleven_multilingual_v2: "Multilingual v2: прошлое поколение, ровная",
  eleven_flash_v2_5: "Flash v2.5: прошлое поколение, в 2 раза дешевле",
} as const;
export type ElevenModel = keyof typeof ELEVEN_MODELS;
export const ELEVEN_MODEL_IDS = Object.keys(ELEVEN_MODELS) as [ElevenModel, ...ElevenModel[]];
export const ELEVEN_DEFAULT: ElevenModel = "eleven_v4";

/** Only the second generation has the speed (and style) settings: v3 and v4 always read at their own pace. */
export const elevenTakesSpeed = (m: ElevenModel) => m === "eleven_multilingual_v2" || m === "eleven_flash_v2_5";

/** v3 and v4 take a tone in square brackets («[indignant]»); any other voice would read it aloud (see say.ts). */
export const elevenTakesTones = (m: ElevenModel) => !elevenTakesSpeed(m);
/** A tone is heard only when the voice may leave its even reading (elevenlabs.io: a high stability ignores the tags). */
const TONE_STABILITY = 0.5;

/** What each model accepts: v4 has stability and similarity, v3 only stability in three steps, v2 everything. */
export function elevenSettings(m: ElevenModel, style: ReadingStyle, speed: number, tone = false): Record<string, number | boolean> {
  const s = tone ? { ...ELEVEN_STYLE[style], stability: Math.min(TONE_STABILITY, ELEVEN_STYLE[style].stability) } : ELEVEN_STYLE[style];
  if (m === "eleven_v3") return { stability: Math.round(s.stability * 2) / 2 };
  if (!elevenTakesSpeed(m)) return { stability: s.stability, similarity_boost: s.similarity_boost };
  return { ...s, use_speaker_boost: true, speed: ownSpeed("elevenlabs", m, speed) };
}

/** The part of the chosen speed the service reads at by itself (1 = it knows nothing about speed). */
export function ownSpeed(provider: ApiTtsProvider, m: ElevenModel, speed: number): number {
  if (provider === "google") return Math.min(2, Math.max(0.5, speed));
  if (provider === "elevenlabs" && elevenTakesSpeed(m)) return Math.min(1.2, Math.max(0.7, speed));
  return 1;
}

/** What is left for us: the player on the page (playbackRate) and the reel (atempo) speed the voice up by this much. */
export function restSpeed(provider: ApiTtsProvider, m: ElevenModel, speed: number): number {
  const r = Math.round((speed / ownSpeed(provider, m, speed)) * 1000) / 1000;
  return Math.abs(r - 1) < 0.01 ? 1 : r;
}

/** Requests at once: ElevenLabs Starter allows three (v4, v3, Multilingual). */
export const ttsParallel = (provider: ApiTtsProvider) => (provider === "elevenlabs" ? 3 : 4);

export interface VoiceInfo {
  provider: TtsProvider;
  id: string;
  name: string;
  gender: "male" | "female" | "neutral";
  note?: string;
  /** Costs more than about a cent per run: will be a paid option once payments are on. */
  paid: boolean;
}

/** OpenAI voices (gpt-4o-mini-tts). Genders are how the voices sound; OpenAI does not label them. */
export const OPENAI_VOICES: VoiceInfo[] = [
  ["marin", "Марин", "female", "лучшее качество у OpenAI"], ["cedar", "Сидар", "male", "лучшее качество у OpenAI"],
  ["onyx", "Оникс", "male", "низкий"], ["echo", "Эхо", "male", "спокойный"], ["ash", "Эш", "male", "уверенный"],
  ["ballad", "Баллад", "male", "мягкий"], ["verse", "Верс", "male", "живой"], ["fable", "Фейбл", "male", "рассказчик"],
  ["coral", "Корал", "female", "тёплый"], ["nova", "Нова", "female", "бодрый"], ["shimmer", "Шиммер", "female", "мягкий"],
  ["sage", "Сейдж", "female", "спокойный"], ["alloy", "Эллой", "neutral", "нейтральный"],
].map(([id, name, gender, note]) => ({ provider: "openai", id: id!, name: name!, gender: gender as VoiceInfo["gender"], note, paid: false }));

/** Gemini prebuilt voices with Google's own short description. */
export const GEMINI_VOICES: VoiceInfo[] = [
  ["Kore", "female", "твёрдый"], ["Zephyr", "female", "яркий"], ["Leda", "female", "молодой"], ["Aoede", "female", "лёгкий"],
  ["Callirrhoe", "female", "непринуждённый"], ["Autonoe", "female", "яркий"], ["Despina", "female", "плавный"],
  ["Erinome", "female", "чёткий"], ["Laomedeia", "female", "бодрый"], ["Achernar", "female", "мягкий"],
  ["Gacrux", "female", "зрелый"], ["Pulcherrima", "female", "уверенный"], ["Vindemiatrix", "female", "нежный"],
  ["Sulafat", "female", "тёплый"],
  ["Charon", "male", "дикторский"], ["Puck", "male", "бодрый"], ["Fenrir", "male", "эмоциональный"], ["Orus", "male", "твёрдый"],
  ["Enceladus", "male", "с придыханием"], ["Iapetus", "male", "чёткий"], ["Umbriel", "male", "непринуждённый"],
  ["Algieba", "male", "плавный"], ["Algenib", "male", "с хрипотцой"], ["Rasalgethi", "male", "дикторский"],
  ["Alnilam", "male", "твёрдый"], ["Schedar", "male", "ровный"], ["Achird", "male", "дружелюбный"],
  ["Zubenelgenubi", "male", "простой"], ["Sadachbia", "male", "живой"], ["Sadaltager", "male", "знающий"],
].map(([id, gender, note]) => ({ provider: "gemini", id: id!, name: id!, gender: gender as VoiceInfo["gender"], note, paid: false }));

/**
 * Google Cloud Text-to-Speech, Chirp 3 HD (выбор Mi 2026-12-12: бесплатный диктор). The same 30 voices as Gemini,
 * each speaks Russian, Arabic and English; the first 1 million characters a month are free, then $30 per million.
 * The id is the bare voice name; the language part of Google's name is chosen by the text (see googleVoiceName).
 */
export const GOOGLE_VOICES: VoiceInfo[] = GEMINI_VOICES.map((v) => ({ ...v, provider: "google", note: v.note ? `${v.note}, бесплатно` : "бесплатно" }));

/** Google's full voice name and language for a piece of text: Arabic, Russian (any Cyrillic) or English. */
export function googleVoiceName(id: string, text: string, arabic: boolean): { languageCode: string; name: string } {
  const languageCode = arabic || /[\u0600-\u06FF]/.test(text) ? "ar-XA" : /[\u0400-\u04FF]/.test(text) ? "ru-RU" : "en-US";
  return { languageCode, name: `${languageCode}-Chirp3-HD-${id}` };
}

export const VoiceRefSchema = z.object({
  provider: z.enum(TTS_PROVIDERS),
  /** OpenAI/Gemini voice name, ElevenLabs voice_id, or the id of the user's own voice. */
  id: z.string().regex(/^[\w-]{1,64}$/),
});
export type VoiceRef = z.infer<typeof VoiceRefSchema>;

/** Reels lengths. Longer ones are marked as paid for later. */
export const REEL_SECONDS = [15, 30, 60, 90, 120, 180] as const;
export const FREE_REEL_SEC = 90;
export const FREE_MP3_SEC = 600;
export const MAX_MP3_SEC = 3600;

export const PHOTO_MOTIONS = {
  /** Wide photo: the camera pans across its whole width, left to right; other photos zoom in and out in turn. */
  auto: "Авто: панорама или наезд",
  mix: "Микс: разные движения",
  zoomin: "Плавное приближение",
  zoomout: "Плавное отдаление",
  pan: "Панорама",
  flyin: "Прилёт с разных сторон",
  fall: "Падающие карточки",
  none: "Без движения",
} as const;
export type PhotoMotion = keyof typeof PHOTO_MOTIONS;

/** Transitions between shots; ids are FFmpeg xfade names (cut = no transition). */
export const SHOT_TRANSITIONS = {
  mix: "Микс: разные переходы",
  fade: "Растворение",
  wipeleft: "Шторка",
  slideleft: "Перелистывание",
  hblur: "Размытие",
  zoomin: "Наезд",
  circleopen: "Круг",
  fadeblack: "Через чёрный",
  /** Not xfade names: a dissolve with a light haze (fog) or a short warm flash (flash) over it. */
  fog: "Из тумана",
  flash: "Вспышка света",
  cut: "Без перехода",
} as const;
export type ShotTransition = keyof typeof SHOT_TRANSITIONS;
/** The calm ones offered in «Коран → Reels» (Mi 2026-12-12), in this order. */
export const QURAN_TRANSITIONS = ["fade", "fadeblack", "fog", "flash", "hblur", "cut"] as const satisfies readonly ShotTransition[];

/**
 * «Вид кадра»: a colour grade of the pictures only (the text keeps its colours), mixed in by `gradeAmt` %.
 * With a vignette (dark edges) and film grain, see the media engine's lookChain.
 */
export const PICTURE_GRADES = {
  none: "Как есть",
  cinema: "Кино",
  warm: "Тёплый вечер",
  night: "Ночь",
  bw: "Чёрно-белое",
} as const;
export type PictureGrade = keyof typeof PICTURE_GRADES;

/**
 * A stock clip shorter than its shot is slowed down (up to SLOW_MAX times) instead of jumping back to the start.
 * A clip filmed at 50–60 frames a second slows down twice with its own frames; beyond that the missing frames are
 * made by FFmpeg: «Плавно» blends neighbours (fast), «Дорисовка» draws them from the motion (slow, see minterpolate).
 * Whatever is still left after the slowest speed is filled by playing the clip back and forth.
 */
export const SLOW_MOTIONS = {
  // Названия Mi 2026-12-14 (старые «Плавно / Дорисовка кадров / Без замедления» были непонятны).
  blend: "Замедлить",
  flow: "Замедлить чётче (собирается дольше)",
  off: "Повторять с начала",
} as const;
export type SlowMotion = keyof typeof SLOW_MOTIONS;
export const SLOW_MAX = 3;

/**
 * «По длине видео» (просьба Mi 2026-12-12): each clip plays at normal speed for its own length; extra time is
 * cut from the longest clips, so nothing is sped up or slowed down when the clips are long enough.
 * «По аятам» (Коран): a new shot at each ayah, long ayahs and the tafsir split by sentences; outside the Quran
 * it works as «По длине видео». «Обрезать последний»: own lengths in order, the last clip that fits loses its tail.
 * «Поровну»: every shot gets the same share of the reel (long clips are cut to it, short ones slow down).
 * «Каждые несколько секунд»: a new shot every `shotSec` seconds (`everyStarts`).
 */
// Названия говорят, что будет с видео (Mi 2026-12-13: «По длине видео» и «Обрезать последний» были непонятны).
export const SHOT_FITS = {
  // Названия Mi 2026-12-14, под меню серая строка о выбранном пункте (FIT_HINTS на странице Корана).
  ayah: "С каждым аятом",
  // Mi 2026-12-26: кадр держится столько секунд, сколько поставил человек (`shotSec`), что бы ни читалось.
  every: "Каждые несколько секунд",
  last: "Видео целиком, друг за другом",
  length: "Друг за другом, длинные подрезать",
  equal: "Всем видео поровну",
} as const;
export type ShotFit = keyof typeof SHOT_FITS;

/** Stock themes. Queries go to Pixabay and Pexels; the category is Pixabay's own (Pexels has none). */
export const STOCK_THEMES = {
  nature: { title: "Природа", q: "nature landscape", category: "nature" },
  mosque: { title: "Мечети", q: "mosque", category: "religion" },
  quran: { title: "Коран и книги", q: "quran book", category: "religion" },
  sky: { title: "Небо и облака", q: "sky clouds", category: "nature" },
  night: { title: "Ночь и звёзды", q: "night sky stars", category: "nature" },
  sea: { title: "Море", q: "sea waves", category: "nature" },
  desert: { title: "Пустыня", q: "desert dunes", category: "nature" },
  mountains: { title: "Горы", q: "mountains", category: "nature" },
  city: { title: "Города", q: "city skyline", category: "places" },
  flowers: { title: "Цветы", q: "flowers", category: "nature" },
  rain: { title: "Дождь", q: "rain drops", category: "nature" },
} as const;
export type StockTheme = keyof typeof STOCK_THEMES;

export const TextReelSpecSchema = z.object({
  /** The final text to voice (already shortened and checked by the user). */
  text: z.string().min(1).max(60_000),
  output: z.enum(["reel", "mp3"]).default("reel"),
  /** Length the user picked for a reel (seconds): a target for shortening and a guard against very long reels. */
  targetSec: z.number().int().min(5).max(MAX_MP3_SEC).default(60),
  language: z.enum(["ru", "ar", "en"]).default("ru"),
  /** Arabic pieces inside a Russian or English text are voiced on their own, so they are read in Arabic. */
  arabicApart: z.boolean().default(true),
  voice: VoiceRefSchema,
  /** Another voice for the Arabic pieces (for example a reciter-like voice), or the same one. */
  arabicVoice: VoiceRefSchema.nullable().default(null),
  style: z.enum(READING_STYLE_IDS).default("calm"),
  speed: z.number().min(0.7).max(1.3).default(1),
  elevenModel: z.enum(ELEVEN_MODEL_IDS).default(ELEVEN_DEFAULT),
  /** Pause after each sentence, seconds. */
  pauseSec: z.number().min(0).max(2).default(0.35),
  visuals: z.object({
    /** R2 keys of the user's own photos and videos for this project (checked by the Worker). */
    own: z.boolean().default(true),
    stock: z.boolean().default(false),
    themes: z.array(z.enum(Object.keys(STOCK_THEMES) as [StockTheme, ...StockTheme[]])).max(6).default([]),
    /** Where stock shots come from: Pixabay, Pexels or both in turn. */
    source: z.enum(STOCK_SOURCE_IDS).default("pixabay"),
    /** Extra stock search words (English works best on Pixabay and Pexels). */
    query: z.string().max(80).default(""),
    /** Drop stock shots tagged with people. */
    noPeople: z.boolean().default(true),
    /**
     * «По смыслу аятов» (Mi 2026-12-20: «если про горы, то горы; про пчёл — пчелу»): with nothing picked, each ayah (and
     * each sentence of the tafsir) gets its own stock shot, found by English words for what it speaks of. `query` is
     * then only the fallback when nothing is found. Quran only.
     */
    meaning: z.boolean().default(false),
    /** By meaning, with the person's own hand (Mi 2026-12-24): the frames that stand at their places, and the stock frames turned down. */
    placed: z.array(PlacedFrameSchema).max(REEL_PLACED).default([]),
    refused: RefusedSchema.default([]),
    /**
     * A reel of a thread, by meaning: which thread, so the reel does not take a frame its other reels have (`threadTaken`).
     * The frames it took itself are written beside it when it is built (`visuals.shots`, their numbers).
     */
    thread: z.string().max(64).optional(),
    motion: z.enum(Object.keys(PHOTO_MOTIONS) as [PhotoMotion, ...PhotoMotion[]]).default("mix"),
    transition: z.enum(Object.keys(SHOT_TRANSITIONS) as [ShotTransition, ...ShotTransition[]]).default("mix"),
    /** «Вид кадра»: colour grade of the pictures, its strength, dark edges and film grain. */
    grade: z.enum(Object.keys(PICTURE_GRADES) as [PictureGrade, ...PictureGrade[]]).default("none"),
    gradeAmt: z.number().int().min(0).max(200).default(60),
    vignette: z.number().int().min(0).max(100).default(0),
    grain: z.boolean().default(false),
    /** «Затемнить фон»: the pictures darker by this many %, so light text reads on any photo. */
    dim: z.number().int().min(0).max(80).default(0),
    /** A new shot every N seconds. */
    shotSec: z.number().min(1.5).max(EVERY_MAX).default(4),
    /** Shots in the order uploaded, or shuffled. */
    shuffle: z.boolean().default(false),
    /** How a clip shorter than its shot fills the time, see SLOW_MOTIONS. */
    slowmo: z.enum(Object.keys(SLOW_MOTIONS) as [SlowMotion, ...SlowMotion[]]).default("blend"),
    /** How long each shot is: equal parts of the reel, or each clip its own length (see SHOT_FITS). */
    fit: z.enum(Object.keys(SHOT_FITS) as [ShotFit, ...ShotFit[]]).default("equal"),
    /** Stock shots the user picked from a preview: only these are used (Pixabay or Pexels CDN files). */
    /** Or a photo from «Мои фото» by its id (the Worker checks the owner). */
    picked: z.array(z.union([
      z.object({ url: z.string().max(600).refine(isStockUrl, "not a stock url"), type: z.enum(["image", "video"]) }),
      z.object({ photo: z.string().uuid(), type: z.enum(["image", "video"]) }),
    ])).max(40).default([]),
    /** A reel of a thread: how many stock frames of the same topic its earlier reels took (`takeFrames`), so it goes on from there. */
    skip: z.number().int().min(0).max(100_000).default(0),
    /** Pick the shot length from the reel length and the number of shots, so every shot is seen once. */
    autoShot: z.boolean().default(false),
  }).default({ picked: [], skip: 0, autoShot: false, own: true, stock: false, source: "pixabay", themes: [], query: "", noPeople: true, meaning: false, placed: [], refused: [], motion: "mix", transition: "mix", grade: "none", gradeAmt: 60, vignette: 0, grain: false, dim: 0, shotSec: 4, shuffle: false, slowmo: "blend", fit: "equal" }),
  /** MP3: title written into the file. */
  title: z.string().max(80).default(""),
  /** «Коран → Reels»: ayahs and a reciter instead of a voiced text (the voice above is then not used). */
  quran: QuranPartSchema.optional(),
});
export type TextReelSpec = z.infer<typeof TextReelSpecSchema>;

/**
 * «Настройки → Голос»: the voice a user set once. Every new text reel starts with it; a draft or an earlier
 * version may still use its own voice. Same limits as the spec, so a saved choice always passes it.
 */
export const VoicePrefsSchema = z.object({
  voice: VoiceRefSchema.nullable().default(null),
  arabicVoice: VoiceRefSchema.nullable().default(null),
  style: z.enum(READING_STYLE_IDS).default("calm"),
  speed: z.number().min(0.7).max(1.3).default(1),
  pauseSec: z.number().min(0).max(2).default(0.35),
  elevenModel: z.enum(ELEVEN_MODEL_IDS).default(ELEVEN_DEFAULT),
  /** The phrase voices read when listened to; empty means the standard phrase for the language. */
  previewText: z.string().max(220).default(""),
});
export type VoicePrefs = z.infer<typeof VoicePrefsSchema>;

/**
 * The narrator a new user starts with and gets back with «Сбросить настройки» (Mi 2026-12-12: «Сидор, скорость
 * максимальная, темп спокойно, пауза 0.25»). The voice is looked up by its name among the voices the bot can use.
 */
export const STANDARD_VOICE = { style: "calm", speed: 1.3, pauseSec: 0.25 } as const;
export const STANDARD_VOICE_NAME = /^(сидор|sidor)\b/i;

/** Saved voice settings, or the defaults when nothing (or something broken) is saved. Throws only with `strict`. */
export function parseVoicePrefs(input: unknown, strict = false): VoicePrefs {
  const r = VoicePrefsSchema.safeParse(input ?? {});
  if (r.success) return { ...r.data, previewText: r.data.previewText.trim() };
  if (strict) throw new Error(r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  return VoicePrefsSchema.parse({});
}

export function parseTextReelSpec(input: unknown): TextReelSpec {
  const r = TextReelSpecSchema.safeParse(input);
  if (!r.success) throw new Error(r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  return r.data;
}

/** One picture or clip for the video: a presigned or stock https URL. */
export interface TextReelMedia {
  url: string;
  type: "image" | "video";
  /** A small picture of it, for a preview on the page (never sent to the container). */
  thumb?: string;
  /** Clip length in seconds and frames a second, as the stock service reports them (for the gallery only). */
  dur?: number;
  fps?: number;
  /**
   * «По смыслу аятов»: the piece of the reading this shot was found for — ayah i of `spec.quran.ayahs` is i, sentence k
   * of the tafsir is `ayahs.length + k`. With «С каждым аятом» the container puts it under that very piece.
   */
  beat?: number;
  /** The words it was found by (for the page). */
  q?: string;
  /** The number of a stock frame in its service, when its link does not tell it (`frameId`). */
  id?: string;
  /** The place it stands at (`ayahPlaces`), and the photo of «Мои фото» it is: for the page. */
  at?: string;
  photo?: string;
}

/** What the Worker sends to the container for a text job. */
export interface TextReelRequest {
  jobId: string;
  spec: TextReelSpec;
  /** Brandbook used for the reel (subtitles, music, logo, graphics). Not used for MP3. */
  brandbook: unknown;
  /** ElevenLabs voice_id for each "own" voice in the spec (looked up by the Worker). */
  ownVoices?: Record<string, string>;
  /** Quran tafsir read by the user: their recording. */
  tafsirAudioUrl?: string;
  /**
   * Quran tafsir by the narrator voice: pieces the user already listened to on the page, by piece number
   * (same split as `tafsirPieces`); the container voices only the rest, so the reel says what was heard.
   */
  tafsirCache?: ({ audio: string; align?: string } | null)[];
  /** Quran «Начать с аузу»: the reciter's isti'adha from the shared base (absent: the reel starts with the ayahs). */
  istiadhaAudio?: string;
  /** Quran: the reciter's file of each ayah from the shared base (null: the container fetches it from the source). */
  ayahAudio?: (string | null)[];
  /**
   * Quran word highlight: per ayah, the Quran.Foundation file of that ayah and its word segments (null: the ayah
   * goes as before, without the highlight). The container plays this file, so the word times fit the sound.
   */
  ayahWords?: ({ audio: string; segs: number[][] } | null)[];
  /**
   * Quran, own reciters: `ayahJoin[i]` when the reciter read ayah i on into ayah i + 1 without a stop (found when his
   * surah was cut). The reel keeps them together: one block, one frame, no pause, the translations after both.
   */
  ayahJoin?: boolean[];
  /** Quran translation read by the narrator: per ayah, the pieces already voiced (same split as `tafsirPieces`). */
  trCache?: ({ audio: string; align?: string } | null)[][];
  media: TextReelMedia[];
  outputUploadUrl: string;
  /** Where the made video (voice + pictures, before subtitles) is kept, so the normal "Пересобрать" works on it. */
  sourceUploadUrl?: string;
  musicUrl?: string;
  logoUrl?: string;
  callbackUrl: string;
  callbackToken: string;
}

// ---------- text ----------

const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;
export const hasArabic = (s: string) => ARABIC.test(s);

/** Sentences, then pieces of at most `max` characters (split at commas or spaces when a sentence is long). */
export function splitSentences(text: string, max = 280): string[] {
  const clean = text.replace(/\r/g, "").replace(/[ \t]+/g, " ");
  const raw = clean.split(/(?<=[.!?…؟۔])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  const out: string[] = [];
  for (const s of raw) {
    if (s.length <= max) { out.push(s); continue; }
    let rest = s;
    while (rest.length > max) {
      let cut = Math.max(rest.lastIndexOf(", ", max), rest.lastIndexOf("، ", max), rest.lastIndexOf("; ", max));
      if (cut < max / 3) cut = rest.lastIndexOf(" ", max);
      if (cut < max / 3) cut = max;
      out.push(rest.slice(0, cut + 1).trim());
      rest = rest.slice(cut + 1).trim();
    }
    if (rest) out.push(rest);
  }
  return out;
}

/** A piece of text to voice in one request, and whether it is Arabic. */
export interface Piece { text: string; arabic: boolean; /** pause after it, seconds */ pause: number }

/**
 * Split a text into pieces to voice. With `arabicApart`, Arabic runs inside a Russian/English sentence
 * become their own pieces (read in Arabic, maybe by another voice); words keep their order.
 */
export function textPieces(text: string, opts: PieceOpts): Piece[] {
  // The honorific sign is a single glyph that voices skip: it is written out so it is read.
  const full = text.replace(/\uFDFA/g, " صلى الله عليه وسلم ");
  return hasMarks(full) ? markedPieces(full, opts) : splitSentences(full).flatMap((s) => sentencePieces(s, opts));
}
interface PieceOpts { arabicApart: boolean; pauseSec: number; language: string }

function sentencePieces(s: string, opts: PieceOpts): Piece[] {
  if (!opts.arabicApart || opts.language === "ar" || !hasArabic(s)) {
    return [{ text: s, arabic: opts.language === "ar" || (hasArabic(s) && !/[A-Za-zА-Яа-яЁё]/.test(s)), pause: opts.pauseSec }];
  }
  // Runs of words by script; punctuation and numbers stay with the run they are in.
  const runs: { text: string; arabic: boolean }[] = [];
  for (const w of s.split(/\s+/).filter(Boolean)) {
    const ar = hasArabic(w) ? true : /[A-Za-zА-Яа-яЁё]/.test(w) ? false : null;
    const last = runs[runs.length - 1];
    if (last && (ar === null || ar === last.arabic)) last.text += " " + w;
    else runs.push({ text: w, arabic: ar ?? false });
  }
  return runs.map((r, i) => ({ text: r.text, arabic: r.arabic, pause: i === runs.length - 1 ? opts.pauseSec : 0.15 }));
}

/**
 * A text with tones and pauses («Текст для диктора», say.ts). A pause is silence after its piece. Every piece is voiced by
 * its own request, so a tone is repeated in each piece of its sentence (a long sentence is cut, an Arabic word stands
 * apart); the Arabic pieces inside a Russian sentence are read without it.
 */
function markedPieces(text: string, opts: PieceOpts): Piece[] {
  const out: Piece[] = [];
  for (const part of splitPauses(text)) {
    const held = holdTones(part.text);
    let tone = "";
    for (const s of splitSentences(held.text)) {
      for (const p of sentencePieces(s, opts)) {
        const ws: string[] = [];
        let first = "";
        for (const w of p.text.split(/\s+/).filter(Boolean)) {
          if (!held.is(w)) { if (!ws.length) first = tone; ws.push(w); continue; }
          tone = held.back(w);
          if (ws.length && !(p.arabic && opts.language !== "ar")) ws.push(tone);
        }
        while (ws.length && ws[ws.length - 1] === tone) ws.pop();
        if (!ws.some((w) => /[\p{L}\p{N}]/u.test(w))) continue;
        if (first && !(p.arabic && opts.language !== "ar")) ws.unshift(first);
        out.push({ ...p, text: ws.join(" ") });
      }
      // The tone ends with its sentence.
      if (/[.!?…؟۔]["»”)]*$/.test(s.split(/\s+/).filter((w) => w && !held.is(w)).join(" "))) tone = "";
    }
    if (part.pause && out.length) out[out.length - 1]!.pause += part.pause;
  }
  return out;
}

/** The pieces a Quran tafsir is voiced in: the same split on the page preview (Worker) and in the container. */
export function tafsirPieces(text: string, language: string, pauseSec: number): Piece[] {
  return textPieces(text, { arabicApart: language !== "ar", pauseSec, language });
}

/** Rough reading time, seconds: about 14 characters a second in Russian/English, 11 in Arabic. */
export function estimateSeconds(text: string, speed = 1, pauseSec = 0.35): number {
  let sec = 0;
  for (const s of splitSentences(text)) {
    const ar = (s.match(new RegExp(ARABIC.source, "g")) ?? []).length;
    sec += ar / 11 + (s.length - ar) / 14 + pauseSec;
  }
  return Math.round((sec / speed) * 10) / 10;
}

/** Words of a piece with times spread over its audio by length (for voices that give no timings). */
export function spreadWords(text: string, start: number, dur: number): Word[] {
  const ws = text.split(/\s+/).filter(Boolean);
  if (!ws.length || !(dur > 0)) return [];
  const weight = ws.map((w) => Math.max(1, w.replace(/[^\p{L}\p{N}]/gu, "").length) + 1.5);
  const total = weight.reduce((a, b) => a + b, 0);
  const out: Word[] = [];
  let t = start;
  ws.forEach((w, i) => {
    const d = (dur * weight[i]!) / total;
    out.push({ w, start: round3(t), end: round3(t + d * 0.92) });
    t += d;
  });
  return out;
}

/** Words from ElevenLabs character timings: a word runs from its first character's start to its last character's end. */
export function wordsFromAlignment(a: { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] }, offset = 0): Word[] {
  const out: Word[] = [];
  let cur: { w: string; start: number; end: number } | null = null;
  for (let i = 0; i < a.characters.length; i++) {
    const ch = a.characters[i] ?? "";
    const s = a.character_start_times_seconds[i] ?? 0;
    const e = a.character_end_times_seconds[i] ?? s;
    if (/\s/.test(ch)) {
      if (cur) { out.push(cur); cur = null; }
      continue;
    }
    if (!cur) cur = { w: ch, start: s, end: e };
    else { cur.w += ch; cur.end = e; }
  }
  if (cur) out.push(cur);
  return out.map((w) => ({ w: w.w, start: round3(w.start + offset), end: round3(Math.max(w.end, w.start + 0.05) + offset) }));
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;

/**
 * The words of a voiced piece as they are shown: without tones and stress marks. The times come from ElevenLabs when it
 * gives them (whether it counts the characters of a tone is not documented, so both ways fit), or are spread by length.
 */
export function pieceWords(text: string, a: TtsOut["alignment"] | undefined, start: number, dur: number): Word[] {
  const shown = plainSay(text);
  if (!a?.characters?.length) return spreadWords(shown, start, dur);
  if (shown === text && !text.includes("[")) return wordsFromAlignment(a);
  let inside = false;
  const keep = a.characters.map((ch, i) => {
    if (ch === "[" && a.characters.indexOf("]", i) > 0) { inside = true; return false; }
    if (ch === "]" && inside) { inside = false; return false; }
    return !inside;
  });
  const pick = <T>(xs: T[]) => xs.filter((_, i) => keep[i]);
  const all = wordsFromAlignment(a);
  const heard = wordsFromAlignment({ characters: pick(a.characters), character_start_times_seconds: pick(a.character_start_times_seconds), character_end_times_seconds: pick(a.character_end_times_seconds) });
  const own = shown.split(/\s+/).filter(Boolean);
  const fit = [heard, all].find((ws) => ws.length === own.length);
  return fit ? fit.map((w, i) => ({ ...w, w: own[i]! })) : heard.map((w) => ({ ...w, w: plainSay(w.w) })).filter((w) => w.w);
}

// ---------- provider calls (used by the Worker for previews and by the container) ----------

export interface TtsKeys { openai?: string; elevenlabs?: string; gemini?: string; geminiModel?: string; google?: string }

export interface TtsOut {
  audio: Uint8Array;
  /** "mp3" or "wav" */
  format: "mp3" | "wav";
  /** ElevenLabs only: character timings. */
  alignment?: { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] };
}

/** Voice one piece of text. `voiceId` is the provider's own id (own voices are ElevenLabs ids by now). */
export async function ttsPiece(
  provider: ApiTtsProvider,
  voiceId: string,
  text: string,
  o: { style: ReadingStyle; speed: number; elevenModel: ElevenModel; arabic: boolean; keys: TtsKeys; signal?: AbortSignal },
): Promise<TtsOut> {
  // Tones of «Текст для диктора»: an English word in brackets for ElevenLabs v3 and v4, nothing for the other voices.
  const tones = provider === "elevenlabs" && elevenTakesTones(o.elevenModel);
  const toned = tones && hasMarks(text);
  text = serviceText(text, tones);
  const how = READING_STYLES[o.style].en + (o.arabic ? " The text is Arabic: read it in correct Classical Arabic pronunciation." : "");
  if (provider === "openai") {
    if (!o.keys.openai) throw new Error("OPENAI_API_KEY is not set");
    const res = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: { Authorization: `Bearer ${o.keys.openai}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "gpt-4o-mini-tts", voice: voiceId, input: text.slice(0, 3800), instructions: how, response_format: "mp3" }),
      signal: o.signal,
    });
    if (!res.ok) throw new Error(`OpenAI TTS ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return { audio: new Uint8Array(await res.arrayBuffer()), format: "mp3" };
  }
  if (provider === "elevenlabs") {
    if (!o.keys.elevenlabs) throw new Error("ELEVENLABS_API_KEY is not set");
    const say = (settings: boolean) => fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { "xi-api-key": o.keys.elevenlabs!, "Content-Type": "application/json" },
      body: JSON.stringify({
        text: text.slice(0, 4800),
        model_id: o.elevenModel,
        ...(settings ? { voice_settings: elevenSettings(o.elevenModel, o.style, o.speed, toned) } : {}),
        // Multilingual v2 does not take a language.
        ...(o.elevenModel !== "eleven_multilingual_v2" && o.arabic ? { language_code: "ar" } : {}),
      }),
      signal: o.signal,
    });
    let settings = true;
    for (let attempt = 0; ; attempt++) {
      const res = await say(settings);
      if (res.ok) {
        const j = (await res.json()) as { audio_base64?: string; alignment?: TtsOut["alignment"] | null };
        if (!j.audio_base64) throw new Error("ElevenLabs: no audio");
        return { audio: b64(j.audio_base64), format: "mp3", alignment: j.alignment ?? undefined };
      }
      const why = (await res.text()).slice(0, 300);
      // A model that refuses our settings still reads with the voice's own ones.
      if (settings && (res.status === 400 || res.status === 422) && /voice.?settings|stability/i.test(why)) { settings = false; continue; }
      // Too many requests at once (the plan's limit) or a busy service: wait a little and ask again.
      if (res.status === 429 && attempt < 4 && /concurrent|busy/i.test(why)) { await pauseMs(ELEVEN_WAIT_MS * (attempt + 1), o.signal); continue; }
      throw new Error(`ElevenLabs ${res.status}: ${why}`);
    }
  }
  if (provider === "google") {
    if (!o.keys.google) throw new Error("GOOGLE_TTS_API_KEY is not set");
    // Chirp 3 HD takes no reading-style prompt: the style comes from the voice itself, the speed from speakingRate.
    // One request holds at most 5000 bytes; Cyrillic and Arabic letters are 2 bytes each.
    const voice = googleVoiceName(voiceId, text, o.arabic);
    const res = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
      method: "POST",
      headers: { "x-goog-api-key": o.keys.google, "Content-Type": "application/json" },
      body: JSON.stringify({
        input: { text: text.slice(0, 2400) },
        voice,
        audioConfig: { audioEncoding: "MP3", sampleRateHertz: 44100, speakingRate: ownSpeed("google", o.elevenModel, o.speed) },
      }),
      signal: o.signal,
    });
    if (!res.ok) throw new Error(`Google TTS ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const j = (await res.json()) as { audioContent?: string };
    if (!j.audioContent) throw new Error("Google TTS: no audio");
    return { audio: b64(j.audioContent), format: "mp3" };
  }
  if (!o.keys.gemini) throw new Error("GEMINI_API_KEY is not set");
  const model = o.keys.geminiModel || "gemini-3.8-flash-tts";
  // The Interactions API first; when it hangs or refuses, the long-standing generateContent call with the same voice.
  let first: unknown;
  try {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: { "x-goog-api-key": o.keys.gemini, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        input: [{ type: "user_input", content: [{ type: "text", text: text.slice(0, 3800), annotations: [{ type: "speech_metadata", style: how }] }] }],
        response_format: { type: "audio", mime_type: "audio/wav" },
        generation_config: { speech_config: [{ voice: voiceId }] },
      }),
      signal: anySignal(o.signal, GEMINI_FIRST_TRY_MS),
    });
    if (!res.ok) throw new Error(`Gemini TTS ${res.status}: ${(await res.text()).slice(0, 800)}`);
    const data = findAudioData(await res.json());
    if (!data) throw new Error("Gemini TTS: no audio in reply");
    return { audio: b64(data), format: "wav" };
  } catch (e) {
    if (o.signal?.aborted) throw e;
    first = e;
  }
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": o.keys.gemini, "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: `${how}\n\n${text.slice(0, 3800)}` }] }],
      generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voiceId } } } },
    }),
    signal: o.signal,
  });
  if (!res.ok) throw new Error(`Gemini TTS ${res.status}: ${(await res.text()).slice(0, 800)} (до этого: ${errText(first)})`);
  const found = findAudio(await res.json());
  if (!found) throw new Error(`Gemini TTS: no audio in reply (до этого: ${errText(first)})`);
  const bytes = b64(found.data);
  // generateContent gives raw 16-bit PCM ("audio/L16;rate=24000"); a WAV header makes it a normal file.
  if (/wav/i.test(found.mime) || (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46)) return { audio: bytes, format: "wav" };
  const rate = Number(/rate=(\d+)/.exec(found.mime)?.[1]) || 24000;
  return { audio: pcmToWav(bytes, rate), format: "wav" };
}

const ELEVEN_WAIT_MS = 1200;

/** Wait, unless the caller gives up first. */
function pauseMs(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((ok, no) => {
    if (signal?.aborted) return no(signal.reason);
    const t = setTimeout(() => { signal?.removeEventListener("abort", stop); ok(); }, ms);
    const stop = () => { clearTimeout(t); no(signal!.reason); };
    signal?.addEventListener("abort", stop, { once: true });
  });
}

/** How long the first Gemini call may take before the second way is tried. */
export const GEMINI_FIRST_TRY_MS = 45_000;

/** The caller's signal, or a shorter own timeout, whichever ends first. */
function anySignal(outer: AbortSignal | undefined, ms: number): AbortSignal {
  const own = AbortSignal.timeout(ms);
  return outer ? AbortSignal.any([outer, own]) : own;
}

function errText(e: unknown): string {
  const err = e as { name?: string; message?: string } | undefined;
  if (err?.name === "TimeoutError" || err?.name === "AbortError") return "нет ответа";
  return String(err?.message ?? e).slice(0, 120);
}

/** 16-bit mono PCM in a WAV file. */
export function pcmToWav(pcm: Uint8Array, rate: number): Uint8Array {
  const out = new Uint8Array(44 + pcm.length);
  const v = new DataView(out.buffer);
  const str = (at: number, s: string) => { for (let i = 0; i < s.length; i++) out[at + i] = s.charCodeAt(i); };
  str(0, "RIFF"); v.setUint32(4, 36 + pcm.length, true); str(8, "WAVE");
  str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, "data"); v.setUint32(40, pcm.length, true);
  out.set(pcm, 44);
  return out;
}

/** Like findAudioData, with the mime type next to the data. */
function findAudio(x: unknown, depth = 0): { data: string; mime: string } | null {
  if (!x || typeof x !== "object" || depth > 8) return null;
  const o = x as Record<string, unknown>;
  const mime = String(o.mime_type ?? o.mimeType ?? "");
  if (typeof o.data === "string" && o.data.length > 100 && (!mime || mime.startsWith("audio"))) return { data: o.data, mime };
  for (const v of Object.values(o)) {
    const r = Array.isArray(v) ? v.map((i) => findAudio(i, depth + 1)).find(Boolean) ?? null : findAudio(v, depth + 1);
    if (r) return r;
  }
  return null;
}

/** ElevenLabs refusals in plain words (codes: elevenlabs.io/docs/eleven-api/resources/errors); null for anything else. */
export function elevenErrorText(msg: string): string | null {
  if (/permission/i.test(msg)) return "Ключу ElevenLabs не хватает разрешений. Включите ему на сайте Text to Speech и Voices";
  if (/insufficient_credits|quota_exceeded|payment_required|ElevenLabs(?: voices)? 402/i.test(msg) && !/paid_plan|subscription/i.test(msg)) return "Знаки ElevenLabs на этот месяц закончились. Докупите их на сайте или выберите голос другого сервиса";
  if (/subscription_required|paid_plan|voice_access_denied|free users/i.test(msg)) return "Этот голос ElevenLabs работает только на платном тарифе (Starter и выше)";
  if (/invalid_api_key|ElevenLabs(?: voices)? 401/i.test(msg)) return "Ключ ElevenLabs не подошёл. Проверьте, что он скопирован целиком и не удалён на сайте";
  if (/voice_not_found/i.test(msg)) return "Этого голоса больше нет в вашем ElevenLabs. Выберите другой";
  return null;
}

/** A readable reason when a voice call fails: which service, and «no answer» instead of an English abort message. */
export function ttsErrorText(provider: string, e: unknown): string {
  const name = provider === "openai" ? "OpenAI" : provider === "elevenlabs" ? "ElevenLabs" : provider === "gemini" ? "Gemini" : provider === "google" ? "Google" : provider;
  const err = e as { name?: string; message?: string } | undefined;
  if (err?.name === "TimeoutError" || err?.name === "AbortError" || /aborted due to timeout/i.test(String(err?.message)))
    return `Голос ${name} не ответил вовремя. Попробуйте ещё раз или выберите голос другого сервиса`;
  if (provider === "elevenlabs" || provider === "own") {
    const el = elevenErrorText(String(err?.message ?? e));
    if (el) return el;
  }
  // 429 / RESOURCE_EXHAUSTED: the service's limit (the free Gemini tier allows only a few voicings a minute and a day).
  const msg = String(err?.message ?? e);
  if (/\b429\b|RESOURCE_EXHAUSTED|quota|rate.?limit/i.test(msg)) {
    if (/per.?day|daily|PerDay/i.test(msg)) return `Закончился дневной лимит ${name}. Попробуйте завтра или выберите голос другого сервиса`;
    return `Лимит ${name}: слишком много озвучек подряд. Подождите минуту и попробуйте снова. Уже прослушанные образцы играют без лимита`;
  }
  return String(err?.message ?? e).slice(0, 400);
}

/** The first base64 audio blob anywhere in a Gemini reply (the reply shape differs between API versions). */
export function findAudioData(x: unknown, depth = 0): string | null {
  if (!x || typeof x !== "object" || depth > 8) return null;
  const o = x as Record<string, unknown>;
  const mime = String(o.mime_type ?? o.mimeType ?? "");
  if (typeof o.data === "string" && o.data.length > 100 && (!mime || mime.startsWith("audio"))) return o.data;
  for (const v of Object.values(o)) {
    const r = Array.isArray(v) ? v.map((i) => findAudioData(i, depth + 1)).find(Boolean) ?? null : findAudioData(v, depth + 1);
    if (r) return r;
  }
  return null;
}

function b64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
