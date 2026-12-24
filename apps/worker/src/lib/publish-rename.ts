/**
 * Новое имя чтеца в описаниях вышедших роликов (Mi 2026-12-24: «если мы уже опубликуем какое-то количество роликов, а я
 * потом узнаю…», «чтобы описание менялось»). Публикация помнит, с каким именем вышла (`reciter_name`); чтеца
 * переименовали — имя здесь и там разошлось, «Публикации» и «Чтецы» показывают, в скольких роликах, и спрашивают одним
 * нажатием. Дальше бот читает описание с площадки и меняет в нём только имя (`publish-reciter.ts`).
 *
 * YouTube отдаёт и принимает описание (videos.list → videos.update, нужно право `YT_EDIT`), Telegram принимает новую
 * подпись. Instagram после выхода меняет только комментарии вкл/выкл, у Pinterest правка пинов закрыта («pin_edit»):
 * там остаётся ссылка и готовая строка (проверено 2026-12-24, developers.facebook.com → IG Media, «Updating»).
 */
import { isShorts } from "@montazher/shared";
import type { Env } from "../env.ts";
import { renameDalil } from "./dalil.ts";
import { JOB_POST, ownReciterOf, quranPost, reciterNow, shownReciter, underTitle, wordLinks } from "./publish-caption.ts";
import { itemTexts } from "./publish-queue.ts";
import { applyEdit, moveEntities, reciterEdit, type Edit } from "./publish-reciter.ts";
import { templateOf, type PostTemplate } from "./publish-template.ts";
import {
  accessToken, canEdit, channelOf, getAccount, markReauth, panelUrl, PLATFORM_LINKS, PLATFORM_NAMES, PLATFORMS, postTexts, PublishError, ytError,
  type Platform, type PublicationRow,
} from "./publish.ts";
import { escapeHtml, Telegram } from "./telegram.ts";

type Fetch = typeof fetch;
/** Where the bot can change the text itself. */
export const EDITABLE: readonly Platform[] = ["youtube", "telegram"];
const MIN = 60_000, HOUR = 60 * MIN;
/** Posts in one go: a change takes a second or two, a message of the queue lives 15 minutes. */
const BATCH = 60;

// ---------- where the name is another one ----------

interface StaleRow {
  id: string; job_id: string; platform: Platform; url: string | null; reciter_id: string; reciter_name: string; rename_state: string | null; rename_note: string | null;
  /** The name to be shown now. */
  to: string;
}
/** The posts that are out with a name the reciter does not have any more (a trial reel is not out). A name put in by an answer about an older one asks again. */
async function stale(env: Env, uid: number): Promise<StaleRow[]> {
  const rows = (await env.DB.prepare(
    `SELECT b.id, b.job_id, b.platform, b.url, b.reciter_id, b.reciter_name, b.rename_to, b.rename_state, b.rename_note, ${reciterNow("b.reciter_id")} AS now
       FROM publications b WHERE b.user_id = ? AND b.status = 'done' AND b.trial IS NULL AND b.reciter_id IS NOT NULL ORDER BY b.created_at`,
  ).bind(uid).all<Omit<StaleRow, "to"> & { rename_to: string | null; now: string | null }>()).results;
  return rows.flatMap(({ now, rename_to, ...r }) => {
    const to = now === null ? r.reciter_name : shownReciter(now);
    return to === r.reciter_name ? [] : [{ ...r, to, ...(rename_to === to ? {} : { rename_state: null, rename_note: null }) }];
  });
}

export interface RenameGroup {
  reciter: string; to: string; /** The names that stand there now; «»: none. */ from: string[];
  /** Not answered yet: how many reels, how many posts on each platform. */
  reels: number; fresh: Partial<Record<Platform, number>>;
  /** Being changed. */
  wait: Partial<Record<Platform, number>>;
  /** Only by hand: the platform does not let the bot, or it did not work (`note`). */
  left: { id: string; platform: Platform; url: string | null; title: string; note: string | null }[];
}
/** What the pages show, by reciter. */
export async function renamesOf(env: Env, uid: number): Promise<RenameGroup[]> {
  const by = new Map<string, StaleRow[]>();
  for (const r of await stale(env, uid)) if (r.rename_state !== "skip") by.set(r.reciter_id, [...(by.get(r.reciter_id) ?? []), r]);
  const count = (list: StaleRow[]) => Object.fromEntries(PLATFORMS.flatMap((p) => { const n = list.filter((r) => r.platform === p).length; return n ? [[p, n]] : []; }));
  return Promise.all([...by].map(async ([reciter, list]) => {
    const fresh = list.filter((r) => !r.rename_state), left = list.filter((r) => r.rename_state === "left" || r.rename_state === "bad");
    const titles = left.length ? new Map((await env.DB.prepare(
      `SELECT j.id, j.text_spec, p.title AS project_title, ${JOB_POST}, (SELECT q.title FROM publish_queue q WHERE q.job_id = j.id AND q.status = 'out' ORDER BY q.updated_at DESC LIMIT 1) AS title
         FROM jobs j LEFT JOIN projects p ON p.id = j.project_id WHERE j.id IN (SELECT value FROM json_each(?))`,
    ).bind(JSON.stringify([...new Set(left.map((r) => r.job_id))])).all<{ id: string; text_spec: string | null; project_title: string | null; title: string | null; reciter_now: string | null; thread_now: string | null }>()).results.map((j) => [j.id, itemTexts(j).title])) : null;
    return {
      reciter, to: list[0]!.to, from: [...new Set((fresh.length ? fresh : list).map((r) => r.reciter_name))], reels: new Set(fresh.map((r) => r.job_id)).size, fresh: count(fresh),
      wait: count(list.filter((r) => r.rename_state === "wait")),
      left: left.map((r) => ({ id: r.id, platform: r.platform, url: r.url, title: titles?.get(r.job_id) ?? "Ролик", note: r.rename_note })),
    };
  }));
}

// ---------- the answer ----------

/**
 * «Обновить» (`go`: everything not answered yet; `again`: what did not work) or «Не менять» (`skip`: this name is not
 * asked about any more).
 */
export async function answerRenames(env: Env, uid: number, reciter: string, what: "go" | "again" | "skip", now = Date.now()): Promise<void> {
  const list = (await stale(env, uid)).filter((r) => r.reciter_id === reciter && (
    what === "go" ? !r.rename_state : what === "again" ? r.rename_state === "left" && EDITABLE.includes(r.platform) : r.rename_state !== "wait"));
  if (!list.length) return;
  await env.DB.prepare(`UPDATE publications SET rename_to = ?, rename_state = ?, rename_note = NULL, rename_at = ? WHERE id IN (SELECT value FROM json_each(?))`)
    .bind(list[0]!.to, what === "skip" ? "skip" : "wait", now, JSON.stringify(list.map((r) => r.id))).run();
  if (what !== "skip") await env.RENDER_QUEUE.send({ rename: uid });
}
/** The person has put the name in by hand. */
export const renamedByHand = (env: Env, uid: number, id: string) =>
  env.DB.prepare(`UPDATE publications SET reciter_name = rename_to, rename_state = NULL, rename_note = NULL WHERE id = ? AND user_id = ? AND rename_state IN ('left', 'bad')`).bind(id, uid).run();

// ---------- the change on a platform ----------

type Make = (live: string) => Edit | "same" | null;
/** «gone»: the post is not there any more; null: the place for the name was not found. */
type Outcome = "ok" | "same" | "gone" | null;

/** Reads the description and gives it back with the name changed. The rest of the snippet goes along as it is: what is left out, YouTube erases. */
export async function editYouTube(access: string, id: string, make: Make, f: Fetch = fetch): Promise<Outcome> {
  const auth = { Authorization: `Bearer ${access}` };
  const got = await f(`https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${encodeURIComponent(id)}`, { headers: auth });
  if (!got.ok) throw await ytError(got);
  const s = ((await got.json()) as { items?: { snippet?: { title: string; description?: string; categoryId: string; tags?: string[]; defaultLanguage?: string; defaultAudioLanguage?: string } }[] }).items?.[0]?.snippet;
  if (!s) return "gone";
  const text = s.description ?? "", e = make(text);
  if (!e || e === "same") return e;
  const description = applyEdit(text, e);
  if (description.length > 5000) throw new PublishError("С именем описание длиннее 5000 знаков.");
  const put = await f("https://www.googleapis.com/youtube/v3/videos?part=snippet", {
    method: "PUT", headers: { ...auth, "Content-Type": "application/json; charset=UTF-8" },
    body: JSON.stringify({ id, snippet: { title: s.title, description, categoryId: s.categoryId, tags: s.tags, defaultLanguage: s.defaultLanguage, defaultAudioLanguage: s.defaultAudioLanguage } }),
  });
  if (!put.ok) throw await ytError(put);
  return "ok";
}

interface Entity { type: string; offset: number; length: number }
/**
 * A bot cannot ask Telegram for the text of a post, not even of its own. A forwarded copy has it, with the changes made
 * by hand: it goes to the owner's chat without a sound and is deleted at once.
 */
export async function editChannelPost(tg: Telegram, owner: number, chat: number, messageId: number, make: Make): Promise<Outcome> {
  const copy = await tg.call<{ message_id: number; caption?: string; caption_entities?: Entity[]; show_caption_above_media?: boolean }>("forwardMessage",
    { chat_id: owner, from_chat_id: chat, message_id: messageId, disable_notification: true });
  await tg.call("deleteMessage", { chat_id: owner, message_id: copy.message_id }).catch((e) => console.error("rename: copy", e));
  const text = copy.caption ?? "", e = make(text);
  if (!e || e === "same") return e;
  const caption = applyEdit(text, e);
  if (caption.length > 1024) throw new PublishError("С именем подпись длиннее 1024 знаков, столько Telegram не принимает.");
  await tg.call("editMessageCaption", {
    chat_id: chat, message_id: messageId, caption, caption_entities: moveEntities(copy.caption_entities ?? [], e), ...(copy.show_caption_above_media ? { show_caption_above_media: true } : {}),
  });
  return "ok";
}
/** What Telegram's refusal means. */
function telegramWhy(why: string): "gone" | "same" | { later: number } | string {
  const wait = /retry after (\d+)/i.exec(why);
  if (wait) return { later: Number(wait[1]) };
  if (/message is not modified/i.test(why)) return "same";
  if (/message (?:to (?:forward|edit) )?not found|message_id_invalid/i.test(why)) return "gone";
  if (/protected|can't be forwarded/i.test(why)) return "В канале запрещено копирование, поэтому бот не может прочитать подпись.";
  if (/chat not found|kicked|not a member|rights|administrator/i.test(why)) return "Бот больше не администратор этого канала.";
  return `Telegram не принял подпись: ${why.replace(/^.*?: /, "").slice(0, 120)}`;
}

// ---------- the engine ----------

type Job = { text_spec: string | null; project_title: string | null; duration_sec: number | null; format: string | null; reciter_now: string | null; thread_now: string | null };
/** The description as the platform shows it, with this name for the reciter: `reciterEdit` finds the reciter's line by it. */
function shownWith(name: string, job: Job, p: Platform, tpl: PostTemplate, channel: string | null): string {
  const t = postTexts(job.project_title, quranPost({ ...job, reciter_now: name }, PLATFORM_LINKS[p], tpl), p, { short: isShorts(job.duration_sec, job.format), channel });
  // In a channel the links are words: without the tags the text is the one people see.
  return p === "telegram" ? wordLinks(escapeHtml(underTitle(t))).replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&") : t.description;
}

/** Changes the descriptions this person has said «Обновить» to. Repeating it is safe: a post that has the name already is left as it is. */
export async function runRenames(env: Env, uid: number, f: Fetch = fetch): Promise<void> {
  const start = Date.now();
  const rows = (await env.DB.prepare(
    `SELECT b.*, j.text_spec, j.duration_sec, json_extract(j.brandbook, '$.format') AS format, p.title AS project_title, ${JOB_POST}
       FROM publications b JOIN jobs j ON j.id = b.job_id LEFT JOIN projects p ON p.id = j.project_id
      WHERE b.user_id = ? AND b.rename_state = 'wait' AND COALESCE(b.rename_at, 0) <= ? ORDER BY b.created_at LIMIT ?`,
  ).bind(uid, start, BATCH + 1).all<PublicationRow & Job & { rename_to: string }>()).results;
  if (!rows.length) return;
  const tpl = await templateOf(env, uid), tg = Telegram.from(env);
  const set = (id: string, sql: string, ...v: unknown[]) => env.DB.prepare(`UPDATE publications SET ${sql} WHERE id = ? AND rename_state = 'wait'`).bind(...v, id).run();
  /** The platform does not take changes now: its posts wait until this time. */
  const hold: Partial<Record<Platform, number>> = {};
  let access = "", same = 0, gone = 0;
  if (rows.some((r) => r.platform === "youtube")) {
    // Without the right the posts wait for the sign-in, which sends them on (`finishOAuth`).
    const acc = await getAccount(env, uid, "youtube");
    if (!acc || !canEdit(acc)) hold.youtube = start + 6 * HOUR;
    else try { access = await accessToken(env, acc, f); } catch (e) {
      if (e instanceof PublishError && e.code === "reauth") await markReauth(env, uid, "youtube");
      hold.youtube = start + HOUR;
    }
  }
  const sources = new Set<string>();
  for (const r of rows.slice(0, BATCH)) {
    if (hold[r.platform]) { await set(r.id, "rename_at = ?", hold[r.platform]); continue; }
    // Two turns at once (the queue's message and the clock): each post is taken by one of them.
    if (!(await env.DB.prepare(`UPDATE publications SET rename_at = ? WHERE id = ? AND rename_state = 'wait' AND COALESCE(rename_at, 0) <= ?`).bind(Date.now() + 10 * MIN, r.id, start).run()).meta.changes) continue;
    const to = ownReciterOf(r)?.now ?? "";
    // Renamed once more after the answer: that is another question.
    if (to !== r.rename_to) { await set(r.id, "rename_state = NULL"); continue; }
    if (!sources.has(r.job_id)) { sources.add(r.job_id); await renameDalil(env, r).catch((e) => console.error("sources: reciter", e)); }
    if (!EDITABLE.includes(r.platform)) { await set(r.id, "rename_state = 'bad'"); continue; }
    const from = r.reciter_name ?? "", channel = r.platform === "telegram" ? null : await channelOf(env, r);
    const make: Make = (live) => reciterEdit(live, { from, to, old: shownWith(from, r, r.platform, tpl, channel), next: shownWith(to, r, r.platform, tpl, channel) });
    let done: Outcome = null, note = "В описании не нашлось строки с чтецом: наверное, текст вы меняли сами.";
    try {
      done = r.platform === "youtube" ? await editYouTube(access, r.remote_id ?? "", make, f) : await editChannelPost(tg, uid, Number(r.account_id), Number(r.remote_id), make);
    } catch (e) {
      const err = e instanceof PublishError ? e : null;
      if (r.platform === "youtube" && err && ["quotaExceeded", "rateLimitExceeded", "insufficientPermissions", "reauth"].includes(err.code)) {
        if (err.code === "reauth") await markReauth(env, uid, "youtube");
        if (err.code === "insufficientPermissions") await env.DB.prepare(`UPDATE social_accounts SET scope = NULL WHERE user_id = ? AND platform = 'youtube'`).bind(uid).run();
        // 10 000 units a day, a change takes 51: about 190 posts. The count starts anew at midnight in California.
        hold.youtube = Date.now() + (err.code === "rateLimitExceeded" ? 10 * MIN : 3 * HOUR);
        await set(r.id, "rename_at = ?", hold.youtube);
        continue;
      }
      if (err) note = err.code === "forbidden" ? "YouTube не дал менять этот ролик: он вышел на другом канале." : err.userText;
      else {
        const why = r.platform === "telegram" ? telegramWhy(String((e as Error)?.message ?? e)) : "YouTube не ответил.";
        if (typeof why === "object") { hold.telegram = Date.now() + (why.later + 1) * 1000; await set(r.id, "rename_at = ?", hold.telegram); continue; }
        if (why === "gone" || why === "same") done = why; else note = why;
      }
      if (!done) console.error("rename failed", r.id, e);
    }
    if (!done) await set(r.id, "rename_state = 'bad', rename_note = ?", note.slice(0, 300));
    else if (done === "gone") { gone++; await set(r.id, "rename_state = 'skip'"); }
    else { if (done === "same") same++; await set(r.id, `reciter_name = ?, rename_note = NULL, rename_state = ${done === "ok" ? "'ok'" : "NULL"}`, to); }
  }
  // More posts, or Telegram asked for a pause of some seconds: the rest goes in the next turn, and the summary with it.
  if (hold.telegram || rows.length > BATCH) return void (await env.RENDER_QUEUE.send({ rename: uid }, { delaySeconds: hold.telegram ? Math.min(900, Math.ceil((hold.telegram - Date.now()) / 1000) + 1) : 0 }));
  await tell(env, uid, { same, gone, quota: Boolean(access && hold.youtube) });
}

const list = (rows: { platform: Platform }[]) => PLATFORMS.flatMap((p) => { const n = rows.filter((r) => r.platform === p).length; return n ? [`${PLATFORM_NAMES[p]} ${n}`] : []; }).join(", ");
/** One message in the chat about all that was done. */
async function tell(env: Env, uid: number, o: { same: number; gone: number; quota: boolean }): Promise<void> {
  const rows = (await env.DB.prepare(`SELECT id, platform, rename_state AS state, rename_to AS name FROM publications WHERE user_id = ? AND rename_state IN ('ok', 'bad')`)
    .bind(uid).all<{ id: string; platform: Platform; state: string; name: string }>()).results;
  const mine: typeof rows = [];
  for (const r of rows) {
    if ((await env.DB.prepare(`UPDATE publications SET rename_state = CASE rename_state WHEN 'bad' THEN 'left' END WHERE id = ? AND rename_state IN ('ok', 'bad')`).bind(r.id).run()).meta.changes) mine.push(r);
  }
  if (!mine.length && !o.same && !o.gone) return;
  const ok = mine.filter((r) => r.state === "ok"), bad = mine.filter((r) => r.state === "bad");
  const failed = bad.filter((r) => EDITABLE.includes(r.platform)), hand = bad.filter((r) => !EDITABLE.includes(r.platform));
  const names = [...new Set(ok.map((r) => r.name))].map((n) => (n ? `«${escapeHtml(n)}»` : "без имени")).join(", ");
  const waits = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM publications WHERE user_id = ? AND platform = 'youtube' AND rename_state = 'wait'`).bind(uid).first<{ n: number }>())?.n ?? 0;
  const lines = [
    ok.length ? `✅ Чтец в описаниях вышедших роликов теперь ${names}. Исправлено: ${list(ok)}.` : "",
    o.same ? `Уже было как надо: ${o.same}.` : "",
    o.gone ? `Роликов уже нет на площадке: ${o.gone}.` : "",
    waits ? (o.quota ? `На YouTube осталось ${waits}: дневная норма Google закончилась, продолжу сам.` : `YouTube (${waits}) ждёт вашего разрешения менять описания: кнопка в «Публикациях».`) : "",
    failed.length ? `😔 Не получилось: ${list(failed)}. Причины и ссылки в «Публикациях».` : "",
    hand.length ? `✍️ ${list(hand)}: здесь боту менять подпись нельзя. Ссылки и готовая строка в «Публикациях».` : "",
  ].filter(Boolean);
  await Telegram.from(env).sendMessage(uid, lines.join("\n"), [[{ text: "📣 Публикации", web_app: { url: panelUrl(env) } }]]).catch((e) => console.error("rename summary", e));
}

/** Every 10 minutes: what a cut-off turn left, and the posts whose time to wait is over. */
export async function renameTick(env: Env, now = Date.now()): Promise<void> {
  const users = (await env.DB.prepare(`SELECT DISTINCT user_id FROM publications WHERE rename_state = 'wait' AND COALESCE(rename_at, 0) < ?`).bind(now - 5 * MIN).all<{ user_id: number }>()).results;
  for (const u of users) await env.RENDER_QUEUE.send({ rename: u.user_id });
}
