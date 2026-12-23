import type { Env } from "../env.ts";

/** Steps of the user's path that the admin panel shows. */
export type Step =
  | "start" // pressed /start in the bot
  | "open_app" // opened the Mini App
  | "upload" // sent a video (bot) or asked for an upload link (Mini App)
  | "upload_too_big" // sent the bot a file over 20 MB
  | "render_start" // a render was charged and queued
  | "edit" // a re-render after a quick edit or an edit in words
  | "edit_failed" // the edit in words was not understood
  | "done" // the finished video is ready
  | "error" // the render failed
  | "restart" // a render cut off by a deploy was started again (once)
  | "cancel" // the user pressed «Отменить сборку» while the reel was being built (Mi 2026-12-21)
  | "no_quota" // tried to make a video with no renders left
  | "blocked" // a blocked user tried to use the bot
  | "text_prepare" // «Текст в Reels»: the model shortened a text
  | "voice_clone_start" // «Текст в Reels»: started recording an own voice
  | "voice_prefs" // «Настройки → Голос»: saved the voice settings
  | "quran_tafsir_summary" // «Коран → Reels»: the model made a tafsir summary
  | "quran_tafsir_translate" // «Коран → Reels»: the model translated an Arabic tafsir into Russian (Mi only, 2026-12-19)
  | "tafsir_library_translate" // «Библиотека тафсиров»: one Arabic passage translated by its button (Mi only)
  | "quran_tafsir_quotes" // «Коран → Reels»: the model chose passages of a tafsir («Цитаты из тафсиров»)
  | "quran_analysis" // «Коран → Reels»: the model wrote the language analysis of an ayah («Языковой разбор»)
  | "quran_analysis_prompt" // «Коран → Reels»: the user saved their own prompt of the language analysis
  | "quran_tafsir_say" // «Коран → Reels»: the AI prepared a tafsir text for the narrator (stress, tones)
  | "quran_tafsir_voice" // «Коран → Reels»: listened to the voiced tafsir
  | "quran_translation_voice" // «Коран → Reels»: listened to the translation read by the narrator
  | "logo_prefs" // «Настройки → Логотип»: switched or moved the logo
  | "reset_style" // «Настройки → Сбросить настройки»: the standard look of the text and the logo place are back
  | "project_delete" // deleted a project in «Мои проекты»
  | "client_trace"; // the owner's Mini App: its last steps before a freeze (Mi 2026-12-20: white screen on iPhone)

/** Steps a Mini App page may report about itself. Everything else is logged by the server only. */
export const CLIENT_STEPS: ReadonlySet<string> = new Set(["open_app"]);

/** Steps of the funnel, in order, with the words the admin sees. */
export const FUNNEL: { step: Step; label: string }[] = [
  { step: "start", label: "Нажали /start" },
  { step: "open_app", label: "Открыли Mini App" },
  { step: "upload", label: "Загрузили видео" },
  { step: "render_start", label: "Монтаж начался" },
  { step: "done", label: "Получили ролик" },
  { step: "edit", label: "Сделали правку" },
];

export const STEP_LABELS: Record<Step, string> = {
  start: "Нажал /start",
  open_app: "Открыл Mini App",
  upload: "Загрузил видео",
  upload_too_big: "Прислал видео больше 20 МБ",
  render_start: "Монтаж начался",
  edit: "Правка",
  edit_failed: "Правка словами не понята",
  done: "Получил ролик",
  error: "Ошибка монтажа",
  restart: "Сборку оборвал выпуск, запущена заново",
  cancel: "Отменил сборку",
  no_quota: "Закончились ролики",
  blocked: "Заблокирован, получил отказ",
  text_prepare: "Текст в Reels: сократил текст",
  voice_clone_start: "Текст в Reels: начал запись своего голоса",
  voice_prefs: "Настройки: сохранил голос",
  quran_tafsir_summary: "Коран: выжимка тафсира",
  quran_tafsir_translate: "Коран: перевод тафсира нейросетью",
  tafsir_library_translate: "Библиотека тафсиров: перевод места",
  quran_tafsir_quotes: "Коран: цитаты из тафсира",
  quran_analysis: "Коран: языковой разбор аята",
  quran_analysis_prompt: "Коран: свой промпт разбора",
  quran_tafsir_say: "Коран: текст подготовлен для диктора",
  quran_tafsir_voice: "Коран: прослушал тафсир",
  quran_translation_voice: "Коран: прослушал перевод голосом",
  logo_prefs: "Настройки: логотип",
  reset_style: "Настройки: сброс вида текста",
  project_delete: "Удалил проект",
  client_trace: "Шаг страницы (отладка)",
};

/** Job statuses, as the step on which an error happened. */
export const STAGE_LABELS: Record<string, string> = {
  queued: "Очередь",
  starting: "Запуск контейнера",
  voicing: "Озвучка текста",
  transcribing: "Распознавание речи",
  rendering: "Сборка видео",
  uploading: "Загрузка результата",
};

export interface EventOpts {
  ok?: boolean;
  detail?: Record<string, unknown>;
  projectId?: string | null;
  jobId?: string | null;
}

/** Write one step to the log. Logging never breaks the user's path, so errors are only printed. */
export async function logEvent(env: Pick<Env, "DB">, userId: number, step: Step, opts: EventOpts = {}): Promise<void> {
  try {
    const detail = opts.detail ? JSON.stringify(opts.detail).slice(0, 2000) : null;
    await env.DB.prepare(`INSERT INTO events (user_id, step, ok, detail, project_id, job_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(userId, step, opts.ok === false ? 0 : 1, detail, opts.projectId ?? null, opts.jobId ?? null, Date.now())
      .run();
  } catch (e) {
    console.error("logEvent failed", step, e);
  }
}

/** Rough cost of the work, in US dollars, from the measured video minutes and the number of edits in words. */
export const COST = { perVideoMinute: 0.02, perTextEdit: 0.04 };
export function estimateCostUsd(videoMinutes: number, textEdits: number): number {
  return Math.round((videoMinutes * COST.perVideoMinute + textEdits * COST.perTextEdit) * 100) / 100;
}
