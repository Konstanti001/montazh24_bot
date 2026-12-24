// Чтец получил имя, когда его ролики уже вышли (Mi 2026-12-24: «чтобы описание менялось»). Главное: в описании меняется
// только имя чтеца, а всё остальное, в том числе правки владельца, остаётся знак в знак; без нажатия не меняется ничего.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { publish } from "../src/api/publish.ts";
import { quranPost } from "../src/lib/publish-caption.ts";
import { enqueue, syncQueue } from "../src/lib/publish-queue.ts";
import { applyEdit, moveEntities, ownWords, reciterEdit } from "../src/lib/publish-reciter.ts";
import { editYouTube, renameTick, runRenames } from "../src/lib/publish-rename.ts";
import { OWNER_TEMPLATE } from "../src/lib/publish-template.ts";
import { canEdit, finishOAuth, saveAccount, signState } from "../src/lib/publish.ts";

const UID = 100, RECITER = "own.neizvestnyy2", NAME = "Мухаммад аль-Лухайдан";
const spec = (o: Record<string, unknown> = {}) => JSON.stringify({ quran: {
  reciter: RECITER, reciterTitle: { ru: "Неизвестный исполнитель 2" }, ayahs: [{ key: "94:5", n: 6095, ar: "x", tr: "" }, { key: "94:6", n: 6096, ar: "x", tr: "" }], ...o,
} });
const text = (name: string, o: Record<string, unknown> = {}) => quranPost({ text_spec: spec(o), reciter_now: name }, "yt", OWNER_TEMPLATE)!.description;
/** Описание после правки: из `live`, где чтеца звали `from`, в `to`. */
function change(live: string, from: string, to: string, o: Record<string, unknown> = {}): string | null {
  const e = reciterEdit(live, { from, to, old: text(from, o), next: text(to, o) });
  return e === "same" ? live : e && applyEdit(live, e);
}

// ---------- текст ----------

test("имени не было: строка чтеца встаёт на своё место из шаблона, правки владельца целы", () => {
  assert.doesNotMatch(text(""), /Чтец/);
  assert.match(text(NAME), new RegExp(`^Чтец: ${NAME}$`, "m"));
  assert.equal(change(text(""), "", NAME), text(NAME));
  // Дописали своё сверху и снизу и поправили чужую строку.
  const mine = `Моё вступление.\n\n${text("")}\n\nP. S. Спасибо`;
  assert.equal(change(mine, "", NAME), `Моё вступление.\n\n${text(NAME)}\n\nP. S. Спасибо`);
  // То же с тафсиром: в тексте другие строки вокруг.
  const o = { books: ["Ибн Касир"], tafsir: { slug: "ar-tafsir-ibn-kathir", text: "Аллах сообщил, что вместе с тягостью приходит облегчение, и подтвердил это ещё раз." } };
  assert.equal(change(text("", o), "", NAME, o), text(NAME, o));
});

test("было другое имя: меняется только оно, и туда и обратно", () => {
  assert.equal(change(text("Абу Бакр"), "Абу Бакр", NAME), text(NAME));
  assert.equal(change(text(NAME), NAME, ""), text(""));
  // Строку владелец переписал по-своему.
  assert.equal(change("Начало\n🎙 Читает Абу Бакр, запись 2020 года\nКонец", "Абу Бакр", NAME), `Начало\n🎙 Читает ${NAME}, запись 2020 года\nКонец`);
  assert.equal(change("Чтец: неизвестен\nКонец", "", NAME), `Чтец: ${NAME}\nКонец`);
});

test("тот же человек в тафсире не тронут, а без строки чтеца бот не гадает", () => {
  const live = "Абу Бакр читает этот аят и плачет.\nСказал Абу Бакр: «…»\n\nЧтец: Абу Бакр\n#Коран";
  assert.equal(change(live, "Абу Бакр", NAME), live.replace("Чтец: Абу Бакр", `Чтец: ${NAME}`));
  assert.equal(change("Абу Бакр читает этот аят и плачет.\nСказал Абу Бакр: «…»", "Абу Бакр", NAME), null);
  assert.equal(change("Совсем другой текст", "", NAME), null);
  assert.equal(change("Чтец: Абу Бакруддин", "Абу Бакр", NAME), null);
});

test("имя уже стоит: повтор ничего не меняет", () => {
  const e = (live: string, from: string) => reciterEdit(live, { from, to: NAME, old: text(from), next: text(NAME) });
  assert.equal(e(text(NAME), ""), "same");
  assert.equal(e(`Чтец — ${NAME}, да сохранит его Аллах`, "Абу Бакр"), "same");
  // Новое имя содержит прежнее: второй раз не удваивается.
  const once = change(text("Мухаммад"), "Мухаммад", NAME)!;
  assert.equal(once, text(NAME));
  assert.equal(e(once, "Мухаммад"), "same");
});

test("разметка подписи в Telegram сдвигается вместе с текстом", () => {
  const live = "жир Чтец: Аб ссылка", e = { at: 10, del: 2, ins: "Абвгд" };
  assert.equal(applyEdit(live, e), "жир Чтец: Абвгд ссылка");
  assert.deepEqual(moveEntities([{ type: "bold", offset: 0, length: 3 }, { type: "italic", offset: 4, length: 8 }, { type: "text_link", offset: 13, length: 6, url: "u" }], e),
    [{ type: "bold", offset: 0, length: 3 }, { type: "italic", offset: 4, length: 11 }, { type: "text_link", offset: 16, length: 6, url: "u" }]);
});

test("ролик ещё не вышел: имя в правленом тексте владельца тоже новое", () => {
  const job = { text_spec: spec({ reciterTitle: { ru: "Абу Бакр" } }), description: "Мой текст\nЧтец: Абу Бакр", reciter_now: NAME };
  assert.equal(ownWords(job), `Мой текст\nЧтец: ${NAME}`);
  assert.equal(ownWords({ ...job, description: "Без чтеца" }), "Без чтеца");
  assert.equal(ownWords({ ...job, description: null }), null);
});

// ---------- YouTube ----------

test("YouTube: назад уходит весь snippet, иначе YouTube стёр бы теги и язык", async () => {
  let sent: any = null;
  const snippet = { title: "Т", description: "Чтец: А", categoryId: "27", tags: ["коран"], defaultLanguage: "ru", defaultAudioLanguage: "ar" };
  const f = (async (_u: string, init: RequestInit) => { if (init.method === "PUT") { sent = JSON.parse(String(init.body)); return Response.json({}); } return Response.json({ items: [{ snippet: { ...snippet, channelId: "UC1" } }] }); }) as typeof fetch;
  assert.equal(await editYouTube("t", "v1", (s) => ({ at: s.length - 1, del: 1, ins: "Б" }), f), "ok");
  assert.deepEqual(sent, { id: "v1", snippet: { ...snippet, description: "Чтец: Б" } });
  assert.equal(await editYouTube("t", "v1", () => "same", (async () => Response.json({ items: [{ snippet }] })) as typeof fetch), "same");
  assert.equal(await editYouTube("t", "v1", () => null, (async () => Response.json({ items: [] })) as typeof fetch), "gone");
});

// ---------- целиком ----------

const EDIT = "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/youtube.force-ssl";
function setup(upTo = "9999") {
  const db = new DatabaseSync(":memory:"), dir = new URL("../migrations/", import.meta.url);
  const apply = (from: string, to: string) => { for (const f of readdirSync(dir).sort()) if (f >= from && f < to) db.exec(readFileSync(new URL(f, dir), "utf8")); };
  apply("", upTo);
  const stmt = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    async all() { return { results: db.prepare(sql).all(...(args as never[])) }; },
    async first() { return db.prepare(sql).get(...(args as never[])) ?? null; },
    async run() { const r = db.prepare(sql).run(...(args as never[])); return { meta: { changes: Number(r.changes) } }; },
  });
  const now = Date.now();
  db.prepare(`INSERT INTO users (id, period_start, credits, created_at) VALUES (?, ?, 3, ?)`).run(UID, now, now);
  db.prepare(`INSERT INTO own_reciters (id, name_ru, created_by, created_at) VALUES (?, 'Неизвестный исполнитель 2', ?, ?)`).run(RECITER, UID, now);
  const sent: any[] = [];
  const env: any = {
    DB: { prepare: (sql: string) => stmt(sql), async batch(list: { run(): Promise<unknown> }[]) { const out = []; for (const x of list) out.push(await x.run()); return out; } },
    ADMIN_IDS: String(UID), OWNER_ID: String(UID), TELEGRAM_BOT_TOKEN: "77:x", INTERNAL_SECRET: "secret", PUBLIC_URL: "https://bot.example", GOOGLE_CLIENT_ID: "gid", GOOGLE_CLIENT_SECRET: "gsec",
    R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET: "b", RENDER_QUEUE: { send: async (m: any) => void sent.push(m) },
  };
  const app = new Hono<any>();
  app.use("*", async (c, next) => { c.set("user", { id: UID }); await next(); });
  app.route("/publish", publish);
  const json = async (path = "", body?: unknown, method = body === undefined ? "GET" : "POST") => {
    const r = await app.request(`/publish${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { "Content-Type": "application/json" } }, env);
    assert.equal(r.status, 200, `${path}: ${await r.clone().text()}`); return (await r.json()) as any;
  };
  const job = (id: string, o: Record<string, unknown> = {}) => {
    db.prepare(`INSERT INTO projects (id, user_id, source_key, title, created_at) VALUES (?, ?, 'k', 'Коран', ?)`).run(`p-${id}`, UID, now);
    db.prepare(`INSERT INTO jobs (id, project_id, user_id, chat_id, status, brandbook, paid_with, output_key, output_bytes, duration_sec, text_spec, created_at, updated_at) VALUES (?, ?, ?, ?, 'done', '{"format":"9:16"}', 'plan', 'o', 1000, 60, ?, ?, ?)`).run(id, `p-${id}`, UID, UID, spec(o), now, now);
  };
  let at = now - 1e6;
  const out = (jobId: string, platform: string, remote: string) => db.prepare(`INSERT INTO publications (id, user_id, job_id, chat_id, platform, status, url, remote_id, privacy, reciter_id, reciter_name, account_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'done', 'https://x', ?, 'public', ?, '', ?, ?, ?)`)
    .run(`${jobId}-${platform}`, UID, jobId, UID, platform, remote, RECITER, platform === "telegram" ? "-1001" : "UC1", ++at, at);
  const rename = (name: string) => db.prepare(`UPDATE own_reciters SET name_ru = ? WHERE id = ?`).run(name, RECITER);
  const youtube = (scope?: string) => saveAccount(env, UID, "youtube", { access: "a", refresh: "r", expiresIn: 3600, scope }, { name: "Басаир", handle: "@b", remoteId: "UC1" });
  const row = (id: string) => ({ ...db.prepare(`SELECT reciter_name AS name, rename_state AS state, rename_note AS note, rename_at AS at FROM publications WHERE id = ?`).get(id) }) as { name: string; state: string | null; note: string | null; at: number };
  return { db, env, sent, json, job, out, rename, youtube, row, apply };
}
/** Площадки понарошку: описания лежат в `live`, Telegram отвечает по методу. */
async function web<T>(live: Record<string, string>, fn: (log: { tg: any[]; put: any[] }) => Promise<T>, fail?: (url: string, init: RequestInit) => Response | null): Promise<{ tg: any[]; put: any[] }> {
  const log = { tg: [] as any[], put: [] as any[] }, real = globalThis.fetch;
  globalThis.fetch = (async (input: any, init: RequestInit = {}) => {
    const url = String(input?.url ?? input), no = fail?.(url, init);
    if (no) return no;
    if (url.includes("api.telegram.org")) {
      const method = url.split("/").pop()!, body = JSON.parse(String(init.body));
      log.tg.push({ method, ...body });
      if (method === "forwardMessage") return Response.json({ ok: true, result: { message_id: 900, caption: live[`tg${body.message_id}`], caption_entities: [{ type: "bold", offset: 0, length: 3 }] } });
      if (method === "editMessageCaption") live[`tg${body.message_id}`] = body.caption;
      return Response.json({ ok: true, result: true });
    }
    if (url.includes("/youtube/v3/videos")) {
      if (init.method === "PUT") { const b = JSON.parse(String(init.body)); log.put.push(b); live[b.id] = b.snippet.description; return Response.json({}); }
      const id = new URL(url).searchParams.get("id")!;
      return Response.json({ items: id in live ? [{ snippet: { title: "Т", description: live[id], categoryId: "27" } }] : [] });
    }
    if (url.includes("/youtube/v3/channels")) return Response.json({ items: [{ id: "UC1", snippet: { title: "Басаир", customUrl: "@b" } }] });
    if (url.includes("oauth2.googleapis.com")) return Response.json({ access_token: "n", refresh_token: "r2", expires_in: 3600, scope: EDIT });
    throw new Error(`unexpected ${url}`);
  }) as typeof fetch;
  try { await fn(log); } finally { globalThis.fetch = real; }
  return log;
}
const said = (log: { tg: any[] }) => log.tg.filter((x) => x.method === "sendMessage").map((x) => x.text);

test("неизвестный чтец получил имя: сколько роликов изменится, одно нажатие, имя стоит на YouTube и в Telegram", async () => {
  const s = setup();
  await s.youtube(EDIT);
  s.job("a"); s.job("b"); s.job("m", { reciter: "ar.alafasy" });
  s.out("a", "youtube", "va"); s.out("a", "telegram", "7"); s.out("b", "youtube", "vb"); s.out("b", "instagram", "18");
  // «Пробный ролик» по закрытой ссылке вышедшим не считается: про него бот не спрашивает.
  s.job("t"); s.out("t", "youtube", "vt"); s.db.prepare(`UPDATE publications SET trial = 'cy' WHERE remote_id = 'vt'`).run();
  assert.deepEqual((await s.json("/renames")).renames, []);
  s.rename(NAME);
  const [g] = (await s.json("")).renames;
  assert.deepEqual({ ...g }, { reciter: RECITER, to: NAME, from: [""], reels: 2, fresh: { youtube: 2, telegram: 1, instagram: 1 }, wait: {}, left: [] });
  assert.equal(s.sent.length, 0);
  // Ничего не меняется, пока не нажали.
  assert.deepEqual((await web({}, () => runRenames(s.env, UID))).put, []);
  await s.json("/renames", { reciter: RECITER, what: "go" });
  assert.deepEqual(s.sent, [{ rename: UID }]);
  const live: Record<string, string> = { va: text(""), vb: `Своё.\n\n${text("")}`, tg7: "Пост\n\nЧтец: неизвестен" };
  const log = await web(live, () => runRenames(s.env, UID));
  assert.equal(live.va, text(NAME));
  assert.equal(live.vb, `Своё.\n\n${text(NAME)}`);
  assert.equal(live.tg7, `Пост\n\nЧтец: ${NAME}`);
  // Копия поста уходит без звука владельцу и сразу стирается.
  assert.deepEqual(log.tg.slice(0, 3).map((x) => [x.method, x.chat_id]), [["forwardMessage", UID], ["deleteMessage", UID], ["editMessageCaption", -1001]]);
  assert.equal(log.tg[0].disable_notification, true);
  assert.deepEqual(log.tg[2].caption_entities, [{ type: "bold", offset: 0, length: 3 }]);
  // Один итог в чат: что исправлено и что осталось руками.
  const [msg, ...more] = said(log);
  assert.equal(more.length, 0);
  assert.match(msg, new RegExp(`«${NAME}». Исправлено: YouTube 2, Telegram 1`));
  assert.match(msg, /Instagram 1: здесь боту менять подпись нельзя/);
  const [left] = (await s.json("/renames")).renames;
  assert.deepEqual([left.reels, left.left.map((x: any) => x.id)], [0, ["b-instagram"]]);
  await s.json("/renames/b-instagram/done", {});
  assert.deepEqual((await s.json("/renames")).renames, []);
  // Ещё раз: ни правок, ни сообщений.
  const again = await web(live, () => runRenames(s.env, UID));
  assert.deepEqual([again.put.length, again.tg.length], [0, 0]);
});

test("у YouTube нет права: описания ждут, вход заново всё продолжает", async () => {
  const s = setup();
  await s.youtube();
  s.job("a"); s.out("a", "youtube", "va"); s.rename(NAME);
  assert.equal((await s.json("/renames")).edit, false);
  await s.json("/renames", { reciter: RECITER, what: "go" });
  const live = { va: text("") };
  assert.equal((await web(live, () => runRenames(s.env, UID))).put.length, 0);
  assert.equal(s.row("a-youtube").state, "wait");
  assert.deepEqual((await s.json("/renames")).renames[0].wait, { youtube: 1 });
  s.sent.length = 0;
  await web(live, async () => { await assert.equal((await finishOAuth(s.env, "youtube", { code: "c", state: await signState("secret", { u: UID, p: "youtube", exp: Date.now() + 6e4 }) })).ok, true); });
  assert.ok(s.sent.some((m) => m.rename === UID), JSON.stringify(s.sent));
  await web(live, () => runRenames(s.env, UID));
  assert.equal(live.va, text(NAME));
  assert.deepEqual([s.row("a-youtube").name, s.row("a-youtube").state], [NAME, null]);
});

test("право менять описания есть только у того, кто его дал", () => {
  assert.equal(canEdit(null), false);
  assert.equal(canEdit({ scope: null } as never), false);
  assert.equal(canEdit({ scope: "https://www.googleapis.com/auth/youtube.upload" } as never), false);
  assert.equal(canEdit({ scope: EDIT } as never), true);
});

test("дневная норма Google кончилась: остальное ждёт и продолжается само", async () => {
  const s = setup();
  await s.youtube(EDIT);
  for (const id of ["a", "b", "c"]) { s.job(id); s.out(id, "youtube", `v${id}`); }
  s.rename(NAME);
  await s.json("/renames", { reciter: RECITER, what: "go" });
  const live = { va: text(""), vb: text(""), vc: text("") };
  let puts = 0;
  const log = await web(live, () => runRenames(s.env, UID), (url, init) => (init.method === "PUT" && url.includes("youtube") && ++puts > 1 ? Response.json({ error: { errors: [{ reason: "quotaExceeded" }] } }, { status: 403 }) : null));
  assert.equal(puts, 2);
  assert.deepEqual(["a", "b", "c"].map((x) => s.row(`${x}-youtube`).state), [null, "wait", "wait"]);
  assert.match(said(log)[0], /осталось 2: дневная норма Google закончилась/);
  // Часы: пока рано — тихо, потом задача в очередь.
  s.sent.length = 0;
  await renameTick(s.env); assert.equal(s.sent.length, 0);
  await renameTick(s.env, Date.now() + 4 * 3_600_000); assert.deepEqual(s.sent, [{ rename: UID }]);
});

test("строки с чтецом нет или ролик удалён: бот не портит текст и говорит об этом", async () => {
  const s = setup();
  await s.youtube(EDIT);
  s.job("a"); s.out("a", "youtube", "va"); s.job("b"); s.out("b", "youtube", "vb");
  s.rename(NAME);
  await s.json("/renames", { reciter: RECITER, what: "go" });
  const live = { va: "Мой собственный текст." };
  const log = await web(live, () => runRenames(s.env, UID));
  assert.equal(live.va, "Мой собственный текст.");
  assert.equal(log.put.length, 0);
  assert.match(said(log)[0], /уже нет на площадке: 1[\s\S]*Не получилось: YouTube 1/);
  const [g] = (await s.json("/renames")).renames;
  assert.match(g.left[0].note, /не нашлось строки с чтецом/);
  // «Пусть бот попробует ещё раз»: строку вписали, имя уже на месте.
  live.va = `Чтец: ${NAME}`;
  await s.json("/renames", { reciter: RECITER, what: "again" });
  await web(live, () => runRenames(s.env, UID));
  assert.deepEqual((await s.json("/renames")).renames, []);
});

test("«Не менять» убирает вопрос до следующего имени; второе переименование до правки спрашивает заново", async () => {
  const s = setup();
  s.job("a"); s.out("a", "telegram", "7"); s.rename("Абу Бакр");
  await s.json("/renames", { reciter: RECITER, what: "skip" });
  assert.deepEqual((await s.json("/renames")).renames, []);
  s.rename(NAME);
  assert.equal((await s.json("/renames")).renames[0].reels, 1);
  await s.json("/renames", { reciter: RECITER, what: "go" });
  s.rename("Абу Бакр");
  const log = await web({ tg7: text("") }, () => runRenames(s.env, UID));
  assert.equal(log.tg.length, 0);
  assert.equal((await s.json("/renames")).renames[0].to, "Абу Бакр");
  // Вернули безымянное: в описании и так пусто, спрашивать не о чем.
  s.rename("Неизвестный исполнитель 2");
  assert.deepEqual((await s.json("/renames")).renames, []);
});

test("ролик в очереди выйдет уже с новым именем", async () => {
  const s = setup();
  s.job("a"); await enqueue(s.env, UID, "a"); s.rename(NAME);
  await syncQueue(s.env, UID);
  const d = await s.json("");
  assert.match(d.queue[0].text, new RegExp(`Чтец: ${NAME}`));
  assert.deepEqual(d.renames, []);
});

test("ролики, вышедшие до этой правки, тоже найдутся", () => {
  const s = setup("0046");
  const now = Date.now();
  s.job("a"); s.job("b", { reciter: "ar.alafasy" }); s.job("c", { reciterTitle: { ru: "Абу Бакр" } }); s.job("d", { read: "tr" });
  s.db.prepare(`INSERT INTO social_accounts (user_id, platform, remote_id, refresh_enc, created_at, updated_at) VALUES (?, 'telegram', '-1001', '', ?, ?)`).run(UID, now, now);
  for (const id of ["a", "b", "c", "d"]) s.db.prepare(`INSERT INTO publications (id, user_id, job_id, chat_id, platform, status, privacy, created_at, updated_at) VALUES (?, ?, ?, ?, 'telegram', 'done', 'public', ?, ?)`).run(id, UID, id, UID, now, now);
  s.apply("0046", "9999");
  assert.deepEqual(s.db.prepare(`SELECT id, reciter_id AS r, reciter_name AS n, account_id AS acc FROM publications ORDER BY id`).all().map((x: any) => [x.id, x.r, x.r && x.n, x.acc]),
    [["a", RECITER, "", "-1001"], ["b", null, null, "-1001"], ["c", RECITER, "Абу Бакр", "-1001"], ["d", null, null, "-1001"]]);
});
