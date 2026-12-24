import type { Edit } from "./chat.ts";

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  /** Внутренний вход сайта Mi (воркер lichnyi-brend, src/kanal.js): бот и его ключ живут там, сюда ключ не попадает. */
  SITE: Fetcher;
  /** Правки постов словами Mi: нейросеть думает дольше, чем Telegram ждёт ответа на нажатие. */
  EDITS: Queue<Edit>;
  PUBLIC_URL: string;
  /** Адрес канала: подключается сам, когда бот стал в нём администратором. */
  CHANNEL?: string;
  ANTHROPIC_API_KEY?: string;
  CLAUDE_MODEL?: string;
}
