import type { Env } from "../env.ts";

export type InlineButton = { text: string; callback_data?: string; web_app?: { url: string }; url?: string };
export type InlineKeyboard = InlineButton[][];

export class Telegram {
  private token: string;
  constructor(token: string) {
    this.token = token;
  }

  static from(env: Env) {
    return new Telegram(env.TELEGRAM_BOT_TOKEN);
  }

  async call<T = unknown>(method: string, body: Record<string, unknown> | FormData): Promise<T> {
    const isForm = body instanceof FormData;
    const res = await fetch(`https://api.telegram.org/bot${this.token}/${method}`, {
      method: "POST",
      headers: isForm ? undefined : { "Content-Type": "application/json" },
      body: isForm ? body : JSON.stringify(body),
    });
    const j = (await res.json()) as { ok: boolean; result: T; description?: string };
    if (!j.ok) throw new Error(`Telegram ${method}: ${j.description}`);
    return j.result;
  }

  sendMessage(chatId: number, text: string, keyboard?: InlineKeyboard) {
    return this.call<{ message_id: number }>("sendMessage", {
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
    });
  }

  /**
   * Bot API 10.1 «rich messages» (June 2026): headings, lists, quotes and a divider in one message. The content is HTML
   * of its own kind (https://core.telegram.org/bots/api/rich-messages), the keyboard is the usual one. A refusal throws,
   * so the caller keeps an ordinary message to send instead.
   */
  sendRichMessage(chatId: number, html: string, keyboard?: InlineKeyboard) {
    return this.call<{ message_id: number }>("sendRichMessage", {
      chat_id: chatId,
      rich_message: { html },
      ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
    });
  }

  /** Without `keyboard` the message loses its buttons. */
  editMessage(chatId: number, messageId: number, text: string, keyboard?: InlineKeyboard) {
    return this.call("editMessageText", {
      chat_id: chatId, message_id: messageId, text, parse_mode: "HTML",
      ...(keyboard ? { link_preview_options: { is_disabled: true }, reply_markup: { inline_keyboard: keyboard } } : {}),
    }).catch(() => undefined);
  }

  /** `alert`: a window the person closes, for what must be read; without it the text shows for a moment. At most 200 characters. */
  answerCallback(id: string, text?: string, alert = false) {
    return this.call("answerCallbackQuery", { callback_query_id: id, ...(text ? { text: text.slice(0, 200), ...(alert ? { show_alert: true } : {}) } : {}) }).catch(() => undefined);
  }

  /** Size and length let Telegram show the video in its real shape instead of a square with black bars. */
  async sendVideo(chatId: number, video: Blob, caption: string, keyboard?: InlineKeyboard, meta: { width?: number; height?: number; duration?: number; fileName?: string; /** No sound on the phones. */ quiet?: boolean } = {}) {
    const form = new FormData();
    form.set("chat_id", String(chatId));
    if (meta.quiet) form.set("disable_notification", "true");
    form.set("video", video, meta.fileName ?? "video.mp4");
    form.set("caption", caption);
    form.set("parse_mode", "HTML");
    form.set("supports_streaming", "true");
    if (meta.width && meta.height) { form.set("width", String(meta.width)); form.set("height", String(meta.height)); }
    if (meta.duration && meta.duration > 0) form.set("duration", String(Math.round(meta.duration)));
    if (keyboard) form.set("reply_markup", JSON.stringify({ inline_keyboard: keyboard }));
    return this.call("sendVideo", form);
  }

  sendAudio(chatId: number, audio: Blob, caption: string, meta: { title?: string; performer?: string; duration?: number; thumbnail?: Blob } = {}) {
    const form = new FormData();
    form.set("chat_id", String(chatId));
    form.set("audio", audio, `${(meta.title ?? "audio").replace(/[\\/:*?"<>|]/g, " ").slice(0, 60)}.mp3`);
    form.set("caption", caption);
    form.set("parse_mode", "HTML");
    if (meta.title) form.set("title", meta.title.slice(0, 64));
    if (meta.performer) form.set("performer", meta.performer.slice(0, 64));
    if (meta.duration && meta.duration > 0) form.set("duration", String(Math.round(meta.duration)));
    // A small JPEG (≤320 px, <200 KB) Telegram shows as the cover in the player.
    if (meta.thumbnail) form.set("thumbnail", meta.thumbnail, "cover.jpg");
    return this.call("sendAudio", form);
  }

  getFile(fileId: string) {
    return this.call<{ file_path?: string; file_size?: number }>("getFile", { file_id: fileId });
  }

  fileUrl(path: string) {
    return `https://api.telegram.org/file/bot${this.token}/${path}`;
  }
}

/** Bot API limits: bots download files up to 20 MB and upload up to 50 MB. */
export const TG_DOWNLOAD_LIMIT = 20 * 1024 * 1024;
export const TG_UPLOAD_LIMIT = 50 * 1024 * 1024;

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
