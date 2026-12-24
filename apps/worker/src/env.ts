import type { MediaEngine } from "./container.ts";

export interface Env {
  DB: D1Database;
  BUCKET: R2Bucket;
  RENDER_QUEUE: Queue<RenderMessage>;
  MEDIA_ENGINE: DurableObjectNamespace<MediaEngine>;
  ASSETS: Fetcher;

  PUBLIC_URL: string;
  R2_BUCKET_NAME: string;
  STT_PROVIDER: string;
  CLAUDE_MODEL: string;
  DEFAULT_LANGUAGE: string;
  FREE_TRIAL_RENDERS: string;

  TELEGRAM_BOT_TOKEN: string;
  TELEGRAM_WEBHOOK_SECRET: string;
  INTERNAL_SECRET: string;
  R2_ACCOUNT_ID: string;
  R2_ACCESS_KEY_ID: string;
  R2_SECRET_ACCESS_KEY: string;
  STT_API_KEY: string;
  ANTHROPIC_API_KEY: string;
  /** Comma-separated Telegram user ids with unlimited renders (the owner). */
  ADMIN_IDS?: string;
  /** The tafsir library (classical tafsirs, hadiths to the ayah, AI translation): unset = only the owner (first of
   *  ADMIN_IDS), "admins" = the admins, "all" = everyone with the tafsir page. */
  /** The owner alone (the first /start), set by cf-deploy.sh: sections open only to Mi. */
  OWNER_ID?: string;
  TAFSIR_LIB?: string;
  /** Pixabay API key for stock video inserts (optional; without it the inserts are off). */
  PIXABAY_API_KEY?: string;
  /** Pexels API key: a second stock source to compare with Pixabay (optional). */
  PEXELS_API_KEY?: string;
  /** OpenAI key for voice-over (text-to-speech). Optional; without it the voice choice is hidden. */
  OPENAI_API_KEY?: string;
  /** ElevenLabs key: premium voices and own-voice cloning in «Текст в Reels». Optional. */
  ELEVENLABS_API_KEY?: string;
  /** "all" opens the ElevenLabs voices and own-voice cloning to everyone; otherwise only admins (they cost money). */
  ELEVEN_VOICES?: string;
  /** Google Gemini key: Gemini voices in «Текст в Reels». Optional. */
  GEMINI_API_KEY?: string;
  GEMINI_TTS_MODEL?: string;
  /** Google Cloud Text-to-Speech key (Chirp 3 HD voices, free up to 1M characters a month). Optional. */
  GOOGLE_TTS_API_KEY?: string;
  /** "all" opens «Текст в Reels» to everyone; otherwise only admins see it (trial). */
  TEXT_REELS?: string;
  /** «Коран → Reels» is open to everyone; "admins" closes it back to admins only. */
  QURAN_REELS?: string;
  /** «Цитаты из тафсиров» (in development): only the owner; "admins" opens it to admins, "extras" to everyone with the Quran extras. */
  TAFSIR_QUOTES?: string;
  /** Quran.Foundation Content API (optional): client credentials from dev-console.quran.foundation. */
  QF_CLIENT_ID?: string;
  QF_CLIENT_SECRET?: string;
  /** Freesound API key: trial sound search for admins (`/sounds`). The free key is non-commercial only. */
  FREESOUND_API_KEY?: string;
  /** Публикация в соцсети: "all" открывает всем; иначе только админам (проба). */
  PUBLISH?: string;
  /** Google Cloud OAuth client (YouTube Data API v3): publishing finished videos to YouTube Shorts. */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** The secret key of the Pinterest app (its id is in `APPS`): publishing video Pins. */
  PINTEREST_APP_SECRET?: string;
  /** The secret key of the Meta app (its id is in `APPS`): publishing reels to a professional Instagram account. */
  INSTAGRAM_APP_SECRET?: string;
  /** YouTube Data API v3 key (open search): the weekly «Что залетает» report of Quran Shorts, `/trends`. */
  YOUTUBE_API_KEY?: string;
  /** «Своя запись» в Коране: "all" открывает всем; иначе только админам (проба, Mi 2026-12-16). */
  QURAN_OWN_REC?: string;
  /** «Аяты по темам»: "all" открывает раздел всем (им видны записи коллекции с галочкой «Показывать всем»); иначе админам. */
  QURAN_THEMES?: string;
}

/** The queue carries render jobs and, since 2026-12-15, uploads to YouTube / Pinterest. */
export type RenderMessage =
  | { jobId: string; publishId?: undefined; align?: undefined; rec?: undefined; factory?: undefined; release?: undefined; lib?: undefined; rename?: undefined }
  | { publishId: string; jobId?: undefined; align?: undefined; rec?: undefined; factory?: undefined; release?: undefined; lib?: undefined; rename?: undefined }
  /** «Свои чтецы»: hand one surah to the container to be cut into ayahs (it is already marked «aligning»). */
  | { align: { rid: string; surah: number }; jobId?: undefined; publishId?: undefined; rec?: undefined; factory?: undefined; release?: undefined; lib?: undefined; rename?: undefined }
  /** «Своя запись»: hand a user's recording to the container (search for its ayahs, then cut). */
  | { rec: string; jobId?: undefined; publishId?: undefined; align?: undefined; factory?: undefined; release?: undefined; lib?: undefined; rename?: undefined }
  /** «Контент-завод»: one step of preparing a post of a cycle (its id). */
  | { factory: string; jobId?: undefined; publishId?: undefined; align?: undefined; rec?: undefined; release?: undefined; lib?: undefined; rename?: undefined }
  /** «Публикации»: the time of this line of the publishing queue has come (`publish-queue.ts`). */
  | { release: string; jobId?: undefined; publishId?: undefined; align?: undefined; rec?: undefined; factory?: undefined; lib?: undefined; rename?: undefined }
  /** «Библиотека тафсиров»: the next step of filling it with what is translated already (`tafsir-library.ts`). */
  | { lib: "fill"; jobId?: undefined; publishId?: undefined; align?: undefined; rec?: undefined; factory?: undefined; release?: undefined; rename?: undefined }
  /** «Публикации»: put the new name of a reciter into the descriptions of this person's reels that are out (`publish-rename.ts`). */
  | { rename: number; jobId?: undefined; publishId?: undefined; align?: undefined; rec?: undefined; factory?: undefined; release?: undefined; lib?: undefined };
