/**
 * «Пробный ролик» (Mi 2026-12-24: «отправить пробный ролик… к примеру, по закрытой ссылке»). Первый ролик треда «Коран по
 * темам» собирается до запуска серии и приходит в чат. Отправляет его только владелец: на странице треда он тумблерами
 * выбирает площадки и нажимает «Опубликовать» (Mi 2026-12-24: «эти тумблеры поставить… в YouTube, в Instagram, Pinterest,
 * Telegram, чтобы проверить, как это публикуется»). На YouTube пробный всегда с доступом «по ссылке»: в ленте
 * подписчиков, на вкладках канала и в поиске такого видео нет (support.google.com/youtube/answer/157177). У Telegram-канала
 * и Instagram закрытого показа нет, там его видят, и страница говорит об этом до нажатия.
 *
 * Когда загрузки закончились, в чат приходит один отчёт: ссылка на каждую площадку и напротив «Удалить» («посмотрел,
 * опубликовалось, всё нормально, проверил, удалил»). То же стоит на странице треда.
 *
 * Пробная публикация — строка `publications` с id треда в `trial`, на площадку своя. Первую ставит сборка (`draft`: ролик
 * ждёт), остальные — нажатие «Опубликовать». Выходом они не считаются: очередь, «Вышло» и «Готовые» их не видят, ту же
 * тему тред потом выпускает для всех как обычно. Удалённая остаётся строкой `deleted`.
 */
import { platformIssue } from "@montazher/shared";
import type { Env } from "../env.ts";
import type { JobRow } from "./db.ts";
import { CHANNEL_DELETE_MS } from "./publish-channel.ts";
import {
  APPS, canEdit, connectKeyboard, connectLink, getPublication, liveAccount, listAccounts, markReauth, newPubId, PLATFORM_ICONS, PLATFORM_NAMES, PLATFORMS, platformReady, PublishError, publishRows,
  stillOut, takeDown, threadUrl, trialSend, type AccountRow, type Platform, type PublicationRow,
} from "./publish.ts";
import { escapeHtml, Telegram, type InlineButton, type InlineKeyboard } from "./telegram.ts";

// ---------- the reel ----------

/** The reel of a thread's trial has been sent to be built: its upload waits for the owner's button. */
export async function addTrial(env: Env, uid: number, jobId: string, thread: string, now = Date.now()): Promise<void> {
  await env.DB.prepare(`INSERT INTO publications (id, user_id, job_id, chat_id, platform, status, privacy, trial, created_at, updated_at) VALUES (?, ?, ?, ?, 'youtube', 'draft', 'unlisted', ?, ?, ?)`)
    .bind(newPubId(), uid, jobId, uid, thread, now, now).run();
}

/**
 * The newest trial upload of this reel, or null for a usual one. The reel was built again in the same project: the uploads
 * that have not begun take the new version, the ones that have stay with theirs, and the new version waits for its own.
 */
export async function trialOf(env: Env, job: Pick<JobRow, "id" | "project_id">, now = Date.now()): Promise<PublicationRow | null> {
  const last = () => env.DB.prepare(`SELECT b.* FROM publications b JOIN jobs j ON j.id = b.job_id WHERE j.project_id = ? AND b.trial IS NOT NULL ORDER BY b.created_at DESC, b.rowid DESC LIMIT 1`)
    .bind(job.project_id).first<PublicationRow>();
  const pub = await last();
  if (!pub || pub.job_id === job.id) return pub;
  const moved = await env.DB.prepare(`UPDATE publications SET job_id = ?, status = 'draft', error = NULL, report = NULL, updated_at = ? WHERE trial = ? AND job_id = ? AND status IN ('draft', 'error')`).bind(job.id, now, pub.trial, pub.job_id).run();
  if (!moved.meta.changes) await addTrial(env, pub.user_id, job.id, pub.trial!, now);
  return last();
}

/** The words under a trial reel in the chat. */
export const TRIAL_LINE = "📣 Это пробный ролик. Посмотрите его и нажмите «Отправить пробный»: там выберете, на какие площадки его опубликовать.";
/** Telegram takes a file of up to 50 MB from a bot: a bigger trial comes as a message, and plays on the page of its thread. */
export const TRIAL_BIG = "Файл больше 50 МБ, в чат он не помещается. Посмотреть его можно в треде: кнопка «Открыть тред», строка «Пробный ролик». Или скачайте по ссылке (действует 7 дней):";
/** The buttons under a finished reel: a trial has its own two, any other goes to the platforms. */
export async function reelRows(env: Env, job: Pick<JobRow, "id" | "project_id" | "user_id">, chatId: number): Promise<{ rows: InlineKeyboard; trial: boolean }> {
  const pub = await trialOf(env, job);
  if (!pub) return { rows: publishRows(env, job.user_id, job.id, chatId), trial: false };
  // Telegram takes a button of the Mini App only in a private chat.
  return { rows: chatId > 0 ? [[trialSend(env, pub.trial!)], [openThread(env, pub.trial!)]] : [], trial: true };
}
const openThread = (env: Env, thread: string): InlineButton => ({ text: "🎬 Открыть тред", web_app: { url: threadUrl(env, thread) } });

// ---------- where it may go and where it is ----------

/** A finished trial reel and what decides which platforms will take it. */
export interface TrialJob { id: string; sec: number | null; bytes: number | null; format: string | null }
/** A platform before «Опубликовать»: which account, and what stands in the way. */
export interface TrialPlace {
  id: Platform;
  /** «@basair_tafsir» or the account's name. */
  who: string | null;
  /** «keys»: the owner has not put the app's keys in yet; «reauth»: the platform wants a new sign-in. */
  state: "ok" | "off" | "keys" | "reauth";
  /** Why the platform will not take this very file. */
  issue: string | null;
  /** Pinterest's trial access: only the owner sees the Pin. */
  sandbox?: true;
}
/** An upload of the trial for the page of its thread. */
export interface TrialPost {
  id: string; platform: Platform; state: "sending" | "done" | "error"; url: string | null; error: string | null;
  /** «Удалить»: at once, after one more sign-in, or only on the platform itself. */
  del: "yes" | "signin" | "hand" | null;
  /** An earlier version of the reel: it is still out there and can still be deleted. */
  old: boolean;
}
const LIVE = `status IN ('queued', 'uploading', 'done', 'error')`;
const nick = (a: AccountRow) => (a.handle ? (a.handle.startsWith("@") ? a.handle : `@${a.handle}`) : a.account_name);
const placeOf = (env: Env, id: Platform, a: AccountRow | undefined, job: TrialJob | null): TrialPlace => ({
  id, who: a ? nick(a) : null, state: !platformReady(env, id) ? "keys" : !a ? "off" : a.error ? "reauth" : "ok", issue: job && platformIssue(id, job),
  ...(id === "pinterest" && APPS.pinterest.trial ? { sandbox: true as const } : {}),
});
function delOf(pub: PublicationRow, acc: AccountRow | undefined, now: number): TrialPost["del"] {
  if (pub.status !== "done") return null;
  if (pub.platform === "instagram") return "hand";
  if (pub.platform === "telegram") return now - pub.updated_at < CHANNEL_DELETE_MS ? "yes" : "hand";
  if (pub.platform === "youtube") return canEdit(acc) ? "yes" : "signin";
  return acc && !acc.error ? "yes" : "signin";
}
/** Everything the thread's trial has out there, and (`full`: for the page of the thread) where the reel may still go. `job`: its newest version. */
export async function trialOut(env: Env, uid: number, thread: string, job: TrialJob | null, full: boolean, now = Date.now()): Promise<{ posts: TrialPost[]; to: TrialPlace[] }> {
  const [rows, accounts] = await Promise.all([
    env.DB.prepare(`SELECT * FROM publications WHERE user_id = ? AND trial = ? AND ${LIVE} ORDER BY created_at, rowid`).bind(uid, thread).all<PublicationRow>().then((r) => r.results),
    full ? listAccounts(env, uid) : [],
  ]);
  const acc = (p: Platform) => accounts.find((a) => a.platform === p);
  const posts = rows.map((x): TrialPost => ({
    id: x.id, platform: x.platform, state: x.status === "done" || x.status === "error" ? x.status : "sending", url: x.url, error: x.error, del: delOf(x, acc(x.platform), now), old: x.job_id !== job?.id,
  // An earlier version that did not go up is nobody's concern any more.
  })).filter((x) => !(x.old && x.state === "error"));
  posts.sort((a, b) => Number(a.old) - Number(b.old) || PLATFORMS.indexOf(a.platform) - PLATFORMS.indexOf(b.platform));
  return { posts, to: full ? PLATFORMS.map((p) => placeOf(env, p, acc(p), job)) : [] };
}

/** Why a press did nothing: for the page, `detail` is what the person reads; `url`: the sign-in that helps. */
export interface TrialNo { error: string; detail: string; url?: string }
/** «Опубликовать»: one upload per platform. A platform where this version is already, or is on its way to, gets no second one. */
export async function sendTrialTo(env: Env, uid: number, thread: string, job: TrialJob, to: readonly Platform[], now = Date.now()): Promise<TrialNo | null> {
  const accounts = await listAccounts(env, uid), list = PLATFORMS.filter((p) => to.includes(p));
  for (const p of list) {
    const x = placeOf(env, p, accounts.find((a) => a.platform === p), job);
    if (x.state !== "ok") return { error: "no_account", detail: `${PLATFORM_NAMES[p]} не подключён. Войдите в него в «Публикациях».` };
    if (x.issue) return { error: "bad_reel", detail: `${x.issue}.` };
  }
  for (const p of list) {
    const privacy = p === "youtube" ? "unlisted" : "public", board = p === "pinterest" ? accounts.find((a) => a.platform === p)!.board_id : null;
    const was = await env.DB.prepare(`SELECT id, report FROM publications WHERE trial = ? AND job_id = ? AND platform = ? AND status IN ('draft', 'error') ORDER BY created_at DESC LIMIT 1`).bind(thread, job.id, p).first<{ id: string; report: number | null }>();
    const id = was?.id ?? newPubId();
    const r = was
      ? await env.DB.prepare(`UPDATE publications SET status = 'queued', privacy = ?, board_id = ?, error = NULL, report = NULL, updated_at = ? WHERE id = ? AND status IN ('draft', 'error')`).bind(privacy, board, now, id).run()
      : await env.DB.prepare(`INSERT INTO publications (id, user_id, job_id, chat_id, platform, status, privacy, board_id, trial, created_at, updated_at)
          SELECT ?, ?, ?, ?, ?, 'queued', ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM publications WHERE trial = ? AND job_id = ? AND platform = ? AND ${LIVE})`)
        .bind(id, uid, job.id, uid, p, privacy, board, thread, now, now, thread, job.id, p).run();
    if (!r.meta.changes) continue;
    await env.RENDER_QUEUE.send({ publishId: id });
    // The report that told of its failure: a new one comes when this try ends.
    if (was?.report) await showReport(env, uid, was.report, { empty: again(p) });
  }
  return null;
}

/** «Удалить». Null: the reel is off the platform (or was already). Only a trial, and only by its owner. */
export async function deleteTrial(env: Env, uid: number, pubId: string, web = false, f: typeof fetch = fetch): Promise<TrialNo | null> {
  const pub = await getPublication(env, pubId);
  if (!pub?.trial || pub.user_id !== uid) return { error: "not_found", detail: "Публикация не найдена." };
  if (pub.status === "deleted") return null;
  if (pub.status !== "done" || !pub.remote_id) return { error: "not_out", detail: "Ролика на этой площадке нет." };
  const signIn = async (): Promise<TrialNo> => ({
    error: "signin", url: await connectLink(env, uid, pub.platform, { pub: pub.id, web }),
    detail: pub.platform === "youtube" ? "Чтобы бот мог удалять ролики с YouTube, войдите в тот же канал ещё раз и оставьте все галочки." : `Чтобы удалить ролик, войдите в ${PLATFORM_NAMES[pub.platform]} ещё раз.`,
  });
  const acc = await liveAccount(env, uid, pub.platform);
  if (pub.platform === "youtube" ? !canEdit(acc) : pub.platform === "pinterest" && !acc) return signIn();
  try { await takeDown(env, pub, acc, f); } catch (e) {
    if (!(e instanceof PublishError)) throw e;
    if (e.code === "reauth") await markReauth(env, uid, pub.platform);
    return e.code === "reauth" || e.code === "right" ? signIn() : { error: "failed", detail: e.userText };
  }
  await trialGone(env, pub);
  return null;
}
/** The post is not on its platform any more: it leaves the page of the thread, and the report in the chat says so. */
export async function trialGone(env: Env, pub: PublicationRow): Promise<void> {
  await env.DB.prepare(`UPDATE publications SET status = 'deleted', updated_at = ? WHERE id = ? AND status = 'done'`).bind(Date.now(), pub.id).run();
  if (pub.report) await showReport(env, pub.user_id, pub.report);
}

const LOOK_MS = 60_000, FRESH_MS = 2 * 60_000;
/** When each post was last looked for (this copy of the worker): the page of the thread asks far more often than needed. */
const looked = new Map<string, number>();
/**
 * The person may delete a trial on the platform itself, on Instagram there is no other way: then it leaves the page and the
 * report too, and the reel may be sent there again. Goes on behind the answer to the page; a platform that does not
 * answer changes nothing.
 */
export async function lookTrial(env: Env, uid: number, thread: string, now = Date.now(), f: typeof fetch = fetch): Promise<void> {
  const rows = (await env.DB.prepare(`SELECT * FROM publications WHERE user_id = ? AND trial = ? AND status = 'done' AND platform != 'telegram' AND updated_at < ?`).bind(uid, thread, now - FRESH_MS).all<PublicationRow>()).results
    .filter((x) => (looked.get(x.id) ?? 0) < now - LOOK_MS);
  for (const x of rows) {
    looked.set(x.id, now);
    const acc = await liveAccount(env, uid, x.platform);
    if (acc && !(await stillOut(env, x, acc, f).catch((e) => { console.error("trial: look", x.id, e); return true; }))) await trialGone(env, x);
  }
}

// ---------- the report in the chat ----------

/** Who sees the trial on each platform. */
const SEEN: Record<Platform, string> = {
  youtube: "открывается только по ссылке, первые минуты YouTube обрабатывает видео", telegram: "его видят подписчики канала", instagram: "его видят все, удалить можно только в самом Instagram",
  pinterest: APPS.pinterest.trial ? "пробный режим Pinterest, пин видите только вы" : "его видят все",
};
const again = (p: Platform) => `⏳ Отправляю пробный ролик ещё раз: ${PLATFORM_NAMES[p]}. Отчёт придёт новым сообщением.`;
/** `ask`: the upload whose «Удалить» has been pressed: its row asks once more, with «Оставить» under the same finger. */
async function reportOf(env: Env, rows: PublicationRow[], ask?: string): Promise<{ text: string; keyboard: InlineKeyboard }> {
  const list = PLATFORMS.flatMap((p) => rows.filter((x) => x.platform === p)), is = (s: string) => (x: PublicationRow) => x.status === s;
  const lines: string[] = [], keyboard: InlineKeyboard = [];
  for (const x of list) {
    const name = PLATFORM_NAMES[x.platform], icon = PLATFORM_ICONS[x.platform];
    if (x.status === "deleted") lines.push(`🗑 ${name}: удалён`);
    else if (x.status === "done") {
      lines.push(`${icon} ${x.url ? `<a href="${escapeHtml(x.url)}">${name}</a>` : name}: ${SEEN[x.platform]}`);
      const row: InlineKeyboard[number] = ask === x.id ? [{ text: "❗️ Точно удалить", callback_data: `pt:${x.id}:yes` }, { text: "Оставить", callback_data: `pt:${x.id}:no` }]
        : [...(x.url ? [{ text: `${icon} ${name}`, url: x.url }] : []), ...(x.platform === "instagram" ? [] : [{ text: "🗑 Удалить", callback_data: `pt:${x.id}:del` }])];
      if (row.length) keyboard.push(row);
    } else {
      lines.push(`😔 ${name}: ${escapeHtml(x.error ?? "не получилось")}`);
      keyboard.push(...((await liveAccount(env, x.user_id, x.platform)) ? [[{ text: `🔁 Повторить: ${name}`, callback_data: `pt:${x.id}:again` }]] : await connectKeyboard(env, x.user_id, x.platform, x.id)));
    }
  }
  const head = list.some(is("done")) ? "✅ <b>Пробный ролик опубликован</b>" : list.every(is("deleted")) ? "🗑 <b>Пробный ролик удалён</b>" : list.some(is("deleted")) ? "<b>Пробный ролик</b>" : "😔 <b>Пробный ролик не опубликовался</b>";
  const tip = list.some((x) => x.status === "done" && x.platform !== "instagram") ? "\n\nПроверили, и он больше не нужен? «Удалить» стоит напротив площадки. Понравился? Откройте тред и запустите его." : "";
  if (list[0] && list[0].chat_id > 0) keyboard.push([openThread(env, list[0].trial!)]);
  return { text: `${head}\n\n${lines.join("\n")}${tip}`, keyboard };
}
/** The report `message` as things stand now; `empty`: what it says when none of its uploads are left in it. */
async function showReport(env: Env, uid: number, message: number, o: { ask?: string; empty?: string } = {}): Promise<void> {
  const rows = (await env.DB.prepare(`SELECT * FROM publications WHERE user_id = ? AND report = ? ORDER BY created_at, rowid`).bind(uid, message).all<PublicationRow>()).results;
  if (!rows.length) return void (o.empty && await Telegram.from(env).editMessage(uid, message, o.empty));
  const r = await reportOf(env, rows, o.ask);
  await Telegram.from(env).editMessage(rows[0]!.chat_id, message, r.text, r.keyboard);
}
/** An upload of a trial has ended. When it was the last one on its way, the chat gets one report about them all. */
export async function tellTrial(env: Env, pubId: string): Promise<void> {
  const pub = await getPublication(env, pubId);
  if (!pub?.trial || (pub.status !== "done" && pub.status !== "error")) return;
  // Uploads end side by side: the one that finds nobody on the way takes them all, the others find nothing left to tell.
  const mine = (await env.DB.prepare(`UPDATE publications SET report = 0 WHERE trial = ? AND job_id = ? AND report IS NULL AND status IN ('done', 'error')
      AND NOT EXISTS (SELECT 1 FROM publications x WHERE x.trial = publications.trial AND x.job_id = publications.job_id AND x.status IN ('queued', 'uploading')) RETURNING *`)
    .bind(pub.trial, pub.job_id).all<PublicationRow>()).results;
  if (!mine.length) return;
  const r = await reportOf(env, mine);
  try {
    const m = await Telegram.from(env).sendMessage(pub.chat_id, r.text, r.keyboard);
    await reported(env, mine, m.message_id);
  } catch (e) {
    // The chat did not take it: the clock tries again (`rescue` in `publish-queue.ts`).
    console.error("trial report", e);
    await reported(env, mine, null);
  }
}
const reported = (env: Env, rows: PublicationRow[], message: number | null) =>
  env.DB.prepare(`UPDATE publications SET report = ? WHERE id IN (SELECT value FROM json_each(?))`).bind(message, JSON.stringify(rows.map((x) => x.id))).run();

/** The buttons of the report: `del` asks once more, `yes` deletes, `no` leaves it, `again` sends a failed one anew. Returns what the press answers. */
export async function onTrialButton(env: Env, uid: number, message: number, pubId: string, opt: string, f: typeof fetch = fetch): Promise<{ text?: string; alert?: boolean }> {
  const pub = await getPublication(env, pubId);
  if (!pub?.trial || pub.user_id !== uid) return { text: "Публикация не найдена" };
  const tg = Telegram.from(env), name = PLATFORM_NAMES[pub.platform];
  if (opt === "again") {
    if (!(await liveAccount(env, uid, pub.platform))) {
      await tg.sendMessage(pub.chat_id, `Аккаунт ${name} не подключён.`, await connectKeyboard(env, uid, pub.platform, pub.id));
      return {};
    }
    const r = await env.DB.prepare(`UPDATE publications SET status = 'queued', error = NULL, report = NULL, updated_at = ? WHERE id = ? AND status IN ('draft', 'error')`).bind(Date.now(), pub.id).run();
    if (r.meta.changes) await env.RENDER_QUEUE.send({ publishId: pub.id });
    await showReport(env, uid, message, { empty: again(pub.platform) });
    return { text: r.meta.changes ? "Отправляю…" : "Уже отправлено" };
  }
  if (opt === "del" && pub.status === "done") {
    // One more sign-in is needed: say so at once, not after the question.
    if (delOf(pub, (await liveAccount(env, uid, pub.platform)) ?? undefined, Date.now()) !== "signin") {
      await showReport(env, uid, message, { ask: pub.id });
      return { text: `Удалить из ${name}?` };
    }
    opt = "yes";
  }
  if (opt === "yes") {
    const no = await deleteTrial(env, uid, pub.id, false, f);
    if (no?.url) {
      await tg.sendMessage(pub.chat_id, escapeHtml(no.detail), [[{ text: `🔑 Войти в ${name}`, url: no.url }]]);
      return {};
    }
    if (pub.report !== message && !no) await tg.editMessage(pub.chat_id, message, `🗑 Пробный ролик удалён из ${name}.`);
    else await showReport(env, uid, message);
    return no ? { text: no.detail, alert: true } : { text: `Удалён из ${name}` };
  }
  await showReport(env, uid, message);
  return opt === "del" ? { text: "Уже удалён" } : {};
}
