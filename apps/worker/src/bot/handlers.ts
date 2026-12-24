import { PRESETS, applyMotionEdit, dalilFromStart, startSource, applyQuickEdit, getPreset, isMotionEdit, isQuickEdit, parseBrandbook } from "@montazher/shared";
import type { Env } from "../env.ts";
import { createProject, getJob, isAdmin, isOwner, lastDoneJob, quota, upsertUser } from "../lib/db.ts";
import { logEvent } from "../lib/events.ts";
import { sendDalil } from "../lib/dalil.ts";
import { createJob, jobTimeline, QuotaError, SourceGoneError } from "../lib/jobs.ts";
import { withTextStyle } from "../lib/textstyle.ts";
import { editBrandbookWithText } from "../lib/llm.ts";
import { editWithMotion } from "../lib/ai-director.ts";
import { keys } from "../lib/r2.ts";
import { addTrack, musicName } from "../lib/music.ts";
import { escapeHtml, Telegram, TG_DOWNLOAD_LIMIT, type InlineKeyboard } from "../lib/telegram.ts";
import { quranEnabled } from "../lib/quran.ts";
import { addVoiceSample, finishClone, recordingVoice, textReelsEnabled } from "../lib/textreels.ts";
import { disconnect, onPublishChoice, platformFromCode, PLATFORM_NAMES, sendAccounts, startPublish } from "../lib/publish.ts";
import { onTrialButton } from "../lib/publish-trial.ts";
import { sendTrends } from "../lib/yt-trends.ts";
import { zavodMessage, zavodWebMessage } from "../factory/web.ts";
import { appWebButton, appWebMessage, webLinkTo } from "../lib/webpass.ts";
import { moreButtonData, pickRandomTheme, searchSounds, soundQuery, SOUND_THEMES } from "../lib/sounds.ts";

interface TgFrom { id: number; username?: string; first_name?: string; language_code?: string }
interface TgMessage {
  message_id: number;
  chat: { id: number; type: string };
  from?: TgFrom;
  text?: string;
  caption?: string;
  video?: { file_id: string; file_size?: number; file_name?: string };
  document?: { file_id: string; file_size?: number; mime_type?: string; file_name?: string };
  audio?: { file_id: string; file_size?: number; file_name?: string; title?: string; performer?: string; duration?: number; mime_type?: string };
  voice?: { file_id: string; file_size?: number; duration?: number; mime_type?: string };
}
interface TgUpdate {
  message?: TgMessage;
  callback_query?: { id: string; from: TgFrom; data?: string; message?: { message_id: number; chat: { id: number } } };
}

const BLOCKED = "Доступ к боту закрыт. Если это ошибка, напишите администратору.";
const NO_QUOTA = "Бесплатные ролики закончились. Тарифы скоро появятся прямо в боте 🙌";

export async function handleUpdate(env: Env, update: TgUpdate): Promise<void> {
  if (update.callback_query) return onCallback(env, update.callback_query);
  const msg = update.message;
  if (!msg?.from || msg.chat.type !== "private") return;
  const tg = Telegram.from(env);
  const user = await upsertUser(env, msg.from);
  if (user.blocked) {
    await logEvent(env, user.id, "blocked", { ok: false });
    await tg.sendMessage(msg.chat.id, BLOCKED);
    return;
  }

  if (msg.text?.startsWith("/start")) {
    await logEvent(env, user.id, "start", { detail: { payload: msg.text.slice(7, 70) || undefined } });
    // «Паспорт ролика» (Mi 2026-12-19): the QR code in a reel or the link in its description opens the reel's sources.
    const dalil = dalilFromStart(msg.text);
    if (dalil) {
      await sendDalil(env, msg.chat.id, dalil);
      return;
    }
    const q = quota(env, user);
    // Пришли по QR-коду «Создай свой ролик» или по ссылке из описания ролика (Mi 2026-12-21): сразу вход в Коран.
    const src = startSource(msg.text.slice(7, 70));
    if (src && src !== "other" && src !== "qr_sources" && quranEnabled(env, user.id)) {
      await tg.sendMessage(
        msg.chat.id,
        `Здравствуйте! Здесь можно собрать такой же ролик с аятами: выберите аяты, чтеца и вид, бот смонтирует сам.\n\n` +
          (q.unlimited ? `Доступно роликов: <b>без ограничений</b> ♾` : `Доступно роликов: <b>${q.total}</b>`),
        [[{ text: "📖 Создать ролик с аятами", web_app: { url: `${env.PUBLIC_URL}/app/quran/` } }]],
      );
      return;
    }
    await tg.sendMessage(
      msg.chat.id,
      `Привет! Я монтирую короткие вертикальные ролики: вырезаю паузы, делаю субтитры, наезды и музыку.\n\n` +
        `Откройте приложение, чтобы выбрать стиль и загрузить видео, или просто пришлите видео сюда (до 20 МБ).\n\n` +
        (q.unlimited ? `Доступно роликов: <b>без ограничений</b> ♾` : `Доступно роликов: <b>${q.total}</b>`),
      // Владельцу ещё ссылка на всё приложение для ярлыка на экране «Домой» (Mi 2026-12-21).
      isOwner(env, user.id) ? [...openAppKeyboard(env), [appWebButton]] : openAppKeyboard(env),
    );
    return;
  }
  if (msg.text?.startsWith("/admin") && isAdmin(env, user.id)) {
    await tg.sendMessage(msg.chat.id, "Админка: статистика, пользователи и ошибки.", [[{ text: "📊 Открыть админку", web_app: { url: `${env.PUBLIC_URL}/admin/` } }]]);
    return;
  }
  if (msg.text?.startsWith("/quran") && quranEnabled(env, user.id)) {
    await tg.sendMessage(msg.chat.id, "📖 <b>Коран → Reels</b> (проба): аяты, чтец, перевод смыслов и тафсир.", [[{ text: "📖 Открыть «Коран → Reels»", web_app: { url: `${env.PUBLIC_URL}/app/quran/` } }]]);
    return;
  }
  if (msg.text?.startsWith("/text") && textReelsEnabled(env, user.id)) {
    await tg.sendMessage(msg.chat.id, "🎙 <b>Текст в Reels</b> (проба): озвучка текста и готовый ролик или MP3.", [[{ text: "🎙 Открыть «Текст в Reels»", web_app: { url: `${env.PUBLIC_URL}/app/text/` } }]]);
    return;
  }
  if (/^\/sounds?(@\w+)?(\s|$)/.test(msg.text ?? "") && isAdmin(env, user.id)) {
    const words = msg.text!.replace(/^\/sounds?(@\w+)?/, "").trim();
    await sendSounds(env, msg.chat.id, words || null, 1);
    return;
  }
  if (/^\/trends(@\w+)?(\s|$)/.test(msg.text ?? "") && (isOwner(env, user.id) || isAdmin(env, user.id))) {
    await tg.sendMessage(msg.chat.id, "📈 Собираю, что залетает на YouTube за неделю. Это займёт около минуты.");
    await sendTrends(env, [msg.chat.id]);
    return;
  }
  // «Контент-завод» (Mi 2026-12-19): только владельцу. Кнопка открывает циклы в Telegram, ссылка — в браузере компьютера.
  if (/^\/zavod(@\w+)?(\s|$)/.test(msg.text ?? "") && isOwner(env, user.id)) {
    // Mi 2026-12-20: главный вход — внутри бота (кнопка и плитка на главной); браузер — запасной и для ярлыка.
    const z = zavodMessage(env);
    await tg.sendMessage(msg.chat.id, z.text, z.keyboard);
    return;
  }
  if (/^\/accounts(@\w+)?(\s|$)/.test(msg.text ?? "")) {
    await sendAccounts(env, user.id, msg.chat.id);
    return;
  }
  if (msg.text?.startsWith("/balance")) {
    const q = quota(env, user);
    await tg.sendMessage(msg.chat.id, q.unlimited ? `Вы владелец бота: ролики без ограничений ♾\nВаш Telegram ID: ${user.id}` : `Тариф: <b>${q.plan}</b>\nОсталось по тарифу: ${q.planLeft}\nРазовые ролики: ${q.credits}\nВаш Telegram ID: ${user.id}`);
    return;
  }

  // «Текст в Reels»: while an own voice is being recorded, voice messages (and audio files) are its samples.
  if (msg.voice || msg.audio) {
    const sample = msg.voice ?? msg.audio!;
    if (msg.voice || (await recordingVoice(env, user.id))) {
      if ((sample.file_size ?? 0) > TG_DOWNLOAD_LIMIT) {
        await tg.sendMessage(msg.chat.id, "Запись больше 20 МБ, бот не может её принять. Разбейте на части покороче.");
        return;
      }
      if (await addVoiceSample(env, user.id, msg.chat.id, sample)) return;
      if (msg.voice) {
        await tg.sendMessage(msg.chat.id, textReelsEnabled(env, user.id)
          ? "Чтобы записать свой голос, откройте «Текст в Reels» → «Свой голос» и нажмите «Записать голос»."
          : "Пришлите видео или откройте приложение, чтобы начать.", openAppKeyboard(env));
        return;
      }
    }
  }

  const file = msg.video ?? (msg.document?.mime_type?.startsWith("video/") ? msg.document : undefined);
  if (file) return onVideo(env, msg, file);
  const track = msg.audio ?? (msg.document && isAudioDocument(msg.document) ? msg.document : undefined);
  if (track) return onMusic(env, msg, track);

  if (msg.text) return onTextEdit(env, msg);
}

/** Audio sent as a file: some apps mark MP3s as application/octet-stream, so the extension counts too. */
function isAudioDocument(d: { mime_type?: string; file_name?: string }): boolean {
  return Boolean(d.mime_type?.startsWith("audio/") || /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|wma|aiff?|amr)$/i.test(d.file_name ?? ""));
}

function openAppKeyboard(env: Env): InlineKeyboard {
  return [[{ text: "🎬 Открыть монтажёр", web_app: { url: `${env.PUBLIC_URL}/app/` } }]];
}

async function onVideo(env: Env, msg: TgMessage, file: { file_id: string; file_size?: number; file_name?: string }) {
  const tg = Telegram.from(env);
  if ((file.file_size ?? 0) > TG_DOWNLOAD_LIMIT) {
    await logEvent(env, msg.from!.id, "upload_too_big", { ok: false, detail: { via: "bot", bytes: file.file_size } });
    await tg.sendMessage(msg.chat.id, "Видео больше 20 МБ, бот не может его принять. Загрузите его через приложение, там ограничений почти нет.", openAppKeyboard(env));
    return;
  }
  const info = await tg.getFile(file.file_id);
  if (!info.file_path) throw new Error("no file_path");
  const res = await fetch(tg.fileUrl(info.file_path));
  if (!res.ok || !res.body) throw new Error(`download ${res.status}`);
  const projectId = crypto.randomUUID();
  const key = keys.source(msg.from!.id, projectId);
  await env.BUCKET.put(key, res.body, { httpMetadata: { contentType: "video/mp4" } });
  await createProject(env, msg.from!.id, projectId, key, { title: msg.caption ?? file.file_name?.replace(/\.[^.]+$/, ""), bytes: file.file_size });
  await logEvent(env, msg.from!.id, "upload", { projectId, detail: { via: "bot", bytes: file.file_size ?? null } });
  const keyboard: InlineKeyboard = PRESETS.map((p) => [{ text: `${p.emoji} ${p.title}`, callback_data: `p:${projectId}:${p.id}` }]);
  await tg.sendMessage(msg.chat.id, "Видео получил! Выберите стиль монтажа:", keyboard);
}

/** A track sent to the bot becomes the user's own music for the Mini App. */
async function onMusic(env: Env, msg: TgMessage, file: NonNullable<TgMessage["audio"]>) {
  const tg = Telegram.from(env);
  if ((file.file_size ?? 0) > TG_DOWNLOAD_LIMIT) {
    await tg.sendMessage(msg.chat.id, "Трек больше 20 МБ, бот не может его принять. Загрузите его в приложении.", openAppKeyboard(env));
    return;
  }
  const info = await tg.getFile(file.file_id);
  if (!info.file_path) throw new Error("no file_path");
  const res = await fetch(tg.fileUrl(info.file_path));
  if (!res.ok || !res.body) throw new Error(`download ${res.status}`);
  const name = musicName([file.performer, file.title].filter(Boolean).join(" — ") || file.file_name?.replace(/\.[^.]+$/, ""));
  const id = crypto.randomUUID();
  const key = keys.myMusic(msg.from!.id, id);
  await env.BUCKET.put(key, res.body, { httpMetadata: { contentType: "audio/mpeg" } });
  await addTrack(env, msg.from!.id, id, key, name, file.file_size ?? null, file.duration ?? null);
  await tg.sendMessage(
    msg.chat.id,
    `🎵 Трек «${escapeHtml(name)}» добавлен в вашу подборку музыки.\n\nВ приложении он будет в списке «Фоновая музыка». Там же можно выбрать, с какой секунды начать и на какой закончить.`,
    openAppKeyboard(env),
  );
}

async function onCallback(env: Env, cq: NonNullable<TgUpdate["callback_query"]>) {
  const tg = Telegram.from(env);
  const chatId = cq.message?.chat.id;
  const [kind, id, arg] = (cq.data ?? "").split(":");
  if (!chatId || !id || !arg) return void tg.answerCallback(cq.id);
  const user = await upsertUser(env, cq.from);
  if (user.blocked) {
    await tg.answerCallback(cq.id, BLOCKED);
    return;
  }
  try {
    if (kind === "pub" || kind === "pc" || kind === "ac") return void (await onPublishCallback(env, cq.id, cq.from.id, chatId, kind, id, arg));
    if (kind === "pt") {
      // Отчёт о пробном ролике: «Удалить» напротив каждой площадки и «Повторить» (`publish-trial.ts`).
      const r = await onTrialButton(env, cq.from.id, cq.message!.message_id, id, arg);
      await tg.answerCallback(cq.id, r.text, r.alert);
      return;
    }
    if (kind === "aw") {
      // «Ярлык на экран «Домой»»: ссылка на всё приложение отдельным сообщением, только владельцу.
      await tg.answerCallback(cq.id);
      const text = await appWebMessage(env, cq.from.id);
      if (text) await tg.sendMessage(chatId, text);
      return;
    }
    if (kind === "fz") {
      // «Контент-завод»: ссылка для браузера отдельным сообщением, только владельцу.
      await tg.answerCallback(cq.id);
      const text = await zavodWebMessage(env, cq.from.id);
      if (text) await tg.sendMessage(chatId, text);
      return;
    }
    if (kind === "sx") {
      // «Ещё звуки» под пробным поиском Freesound (только админы).
      await tg.answerCallback(cq.id);
      if (!isAdmin(env, cq.from.id)) return;
      const page = Number(arg) || 1;
      if (id === "*") await sendSounds(env, chatId, null, 1);
      else await sendSounds(env, chatId, id, page, true);
      return;
    }
    if (kind === "vc") {
      // «Текст в Reels»: create or cancel an own voice.
      await tg.answerCallback(cq.id);
      if (arg === "go") await finishClone(env, cq.from.id, chatId, id);
      else if (arg === "no") {
        await env.DB.prepare(`UPDATE voices SET status = 'deleted', updated_at = ? WHERE id = ? AND user_id = ? AND status = 'recording'`).bind(Date.now(), id, cq.from.id).run();
        await tg.sendMessage(chatId, "Запись голоса отменена.");
      }
      return;
    }
    if (kind === "p") {
      const preset = getPreset(arg);
      if (!preset) return void tg.answerCallback(cq.id, "Стиль не найден");
      await createJob(env, { userId: cq.from.id, projectId: id, brandbook: await withTextStyle(env, cq.from.id, preset.brandbook), chatId });
      await tg.answerCallback(cq.id, `Стиль «${preset.title}»`);
    } else if (kind === "e" && isMotionEdit(arg) && arg !== "music_down") {
      const job = await getJob(env, id);
      if (!job || job.user_id !== cq.from.id) return void tg.answerCallback(cq.id);
      if (arg === "motion_text") {
        await tg.answerCallback(cq.id);
        await tg.sendMessage(chatId, "Напишите, что поменять в графике, обычными словами. Например: «поменяй цифру на графике на 150%», «в списке второй пункт: Делегируйте рутину», «убери карточку с именем».");
        return;
      }
      const brandbook = applyMotionEdit(parseBrandbook(JSON.parse(job.brandbook)), arg);
      // New colours: the same plan is drawn again. More dynamics: a new, denser plan is made.
      const motion = arg === "motion_colors" ? jobTimeline(job.motion) : null;
      await createJob(env, { userId: cq.from.id, projectId: job.project_id, brandbook, chatId, edit: true, editKind: `кнопка: ${arg}`, motion });
      await tg.answerCallback(cq.id, arg === "motion_colors" ? "Меняю цвета…" : "Добавляю динамики…");
    } else if (kind === "e" && isQuickEdit(arg)) {
      const job = await getJob(env, id);
      if (!job || job.user_id !== cq.from.id) return void tg.answerCallback(cq.id);
      const brandbook = applyQuickEdit(parseBrandbook(JSON.parse(job.brandbook)), arg);
      await createJob(env, { userId: cq.from.id, projectId: job.project_id, brandbook, chatId, edit: true, editKind: `кнопка: ${arg}` });
      await tg.answerCallback(cq.id, "Переделываю…");
    } else {
      await tg.answerCallback(cq.id);
    }
  } catch (e) {
    if (e instanceof QuotaError) {
      await tg.answerCallback(cq.id);
      await tg.sendMessage(chatId, NO_QUOTA);
    } else if (e instanceof SourceGoneError) {
      await tg.answerCallback(cq.id);
      await tg.sendMessage(chatId, SOURCE_GONE);
    } else throw e;
  }
}

/** Публикация в YouTube / Pinterest: `pub:<job>:<yt|pin>` под роликом, `pc:<pub>:<выбор>`, `ac:<yt|pin>:off` в /accounts. */
async function onPublishCallback(env: Env, cqId: string, userId: number, chatId: number, kind: string, id: string, arg: string) {
  const tg = Telegram.from(env);
  if (kind === "pub") {
    const p = platformFromCode(arg);
    const job = p ? await getJob(env, id) : null;
    if (!p || !job) return void tg.answerCallback(cqId, "Ролик не найден");
    await tg.answerCallback(cqId, await startPublish(env, userId, chatId, job, p));
    return;
  }
  if (kind === "pc") {
    await tg.answerCallback(cqId, await onPublishChoice(env, userId, id, arg));
    return;
  }
  if (id === "web") {
    // «Публикации» с компьютера: ссылка отдельным сообщением, только владельцу (как у «Контент-завода»).
    await tg.answerCallback(cqId);
    if (isOwner(env, userId)) await tg.sendMessage(chatId, `Ссылка на «Публикации» для браузера. Действует 10 минут, потом браузер запомнит вход на 30 дней.\n\n${await webLinkTo(env, userId, "/app/publish/")}`);
    return;
  }
  const p = platformFromCode(id);
  if (!p || arg !== "off") return void tg.answerCallback(cqId);
  const ok = await disconnect(env, userId, p);
  await tg.answerCallback(cqId, ok ? `${PLATFORM_NAMES[p]} отключён` : "Уже отключён");
  if (ok) await tg.sendMessage(chatId, `${PLATFORM_NAMES[p]} отключён: бот забыл доступ к аккаунту.`);
}

/**
 * Пробный поиск звуков (админы): `/sounds дождь` присылает 5 звуков CC0 с Freesound, `/sounds` без слов — случайная тема.
 * `ready` = запрос уже переведён (пришёл из кнопки «Ещё»).
 */
async function sendSounds(env: Env, chatId: number, text: string | null, page: number, ready = false) {
  const tg = Telegram.from(env);
  if (!env.FREESOUND_API_KEY) {
    await tg.sendMessage(chatId, "Поиск звуков ещё не подключён: нужен ключ Freesound в секрете <code>FREESOUND_API_KEY</code>.");
    return;
  }
  const theme = text ? null : pickRandomTheme();
  const query = theme ? theme.en : ready ? text! : soundQuery(text!);
  if (!query) {
    await tg.sendMessage(chatId, "Напишите, какой звук найти, например: <code>/sounds дождь</code>.");
    return;
  }
  const label = theme ? theme.ru : SOUND_THEMES.find((t) => t.en === query)?.ru ?? query;
  let found;
  try {
    found = await searchSounds(env, query, page);
  } catch (e) {
    console.error("freesound", e);
    await tg.sendMessage(chatId, "Freesound сейчас не ответил. Попробуйте ещё раз через минуту.");
    return;
  }
  if (!found.sounds.length) {
    await tg.sendMessage(chatId, page > 1 ? `Больше звуков «${escapeHtml(label)}» нет.` : `По запросу «${escapeHtml(label)}» ничего не нашлось. Попробуйте другое слово, можно по-английски.`,
      [[{ text: "🎲 Случайная тема", callback_data: "sx:*:1" }]]);
    return;
  }
  await tg.sendMessage(chatId, `🔊 <b>${escapeHtml(label)}</b>${page > 1 ? `, страница ${page}` : ""}: звуки CC0 с Freesound (всего найдено ${found.total}).`);
  for (const s of found.sounds) {
    try {
      const res = await fetch(s.mp3);
      if (!res.ok) continue;
      const mins = `${Math.floor(s.duration / 60)}:${String(Math.round(s.duration % 60)).padStart(2, "0")}`;
      await tg.sendAudio(chatId, await res.blob(), `${escapeHtml(s.name)} · ${mins} · <a href="${escapeHtml(s.page)}">Freesound</a>`, { title: s.name, performer: s.user, duration: s.duration });
    } catch (e) {
      console.error("sound send", s.id, e);
    }
  }
  const keyboard: InlineKeyboard = [[{ text: "➕ Ещё 5", callback_data: moreButtonData(query, page + 1) }, { text: "🎲 Случайная тема", callback_data: "sx:*:1" }]];
  await tg.sendMessage(chatId, "Ещё звуки этой темы или другая тема? Можно написать свой запрос: <code>/sounds море</code>.", keyboard);
}

const SOURCE_GONE = "Исходное видео хранится 30 дней и уже удалено. Пришлите его заново, чтобы переделать ролик.";

/** Plain text after a finished video = a correction in the user's own words. */
async function onTextEdit(env: Env, msg: TgMessage) {
  const tg = Telegram.from(env);
  const last = await lastDoneJob(env, msg.from!.id);
  if (!last) {
    await tg.sendMessage(msg.chat.id, "Пришлите видео или откройте приложение, чтобы начать.", openAppKeyboard(env));
    return;
  }
  try {
    const current = parseBrandbook(JSON.parse(last.brandbook));
    const timeline = current.motion.enabled ? jobTimeline(last.motion) : null;
    // A video with graphics: the edit may change the style and/or only the scenes it names.
    const edited = timeline?.scenes.length
      ? await editWithMotion(env, current, timeline, msg.text!)
      : { brandbook: await editBrandbookWithText(env, current, msg.text!), timeline: undefined };
    await createJob(env, { userId: msg.from!.id, projectId: last.project_id, brandbook: edited.brandbook, chatId: msg.chat.id, edit: true,
      editKind: `словами: ${msg.text!.slice(0, 200)}`, ...(edited.timeline !== undefined ? { motion: edited.timeline } : {}) });
  } catch (e) {
    if (e instanceof QuotaError) await tg.sendMessage(msg.chat.id, NO_QUOTA);
    else if (e instanceof SourceGoneError) await tg.sendMessage(msg.chat.id, SOURCE_GONE);
    else {
      await logEvent(env, msg.from!.id, "edit_failed", { ok: false, projectId: last.project_id, detail: { text: msg.text!.slice(0, 200) } });
      await tg.sendMessage(msg.chat.id, "Не понял правку 🤔 Попробуйте сказать иначе, например: «сделай субтитры красными и музыку тише».");
    }
  }
}

