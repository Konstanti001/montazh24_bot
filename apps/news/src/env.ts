export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  PUBLIC_URL: string;
  OWNER_TG_ID: string;
  /** Бот канала: пишет черновики Mi и посты в канал. Только отправляет, входящих сообщений не читает. */
  NEWS_BOT_TOKEN?: string;
  ANTHROPIC_API_KEY?: string;
  CLAUDE_MODEL?: string;
}
