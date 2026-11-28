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
  /** Pixabay API key for stock video inserts (optional; without it the inserts are off). */
  PIXABAY_API_KEY?: string;
  /** OpenAI key for voice-over (text-to-speech). Optional; without it the voice choice is hidden. */
  OPENAI_API_KEY?: string;
}

export interface RenderMessage {
  jobId: string;
}
